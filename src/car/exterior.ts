import * as THREE from 'three';
import type { CarSpec } from './models';
import { CHROME, GAP, Paint, PLASTIC, RUBBER, circle, curve, mirror, shape, type Finish, type Pt, type View } from './paint';
import { Parts, Shell, block, rod } from './shell';
import { buildWheel } from './wheel';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const HOUSING: Finish = { c: '#0a0b0d', r: 0.07 };
const DRL: Finish = { c: '#f4f8ff', r: 0.1, glow: 1 };

/** 그림 그리는 동안 쓰는 도구 묶음 */
interface Kit { p: Paint; s: Shell; spec: CarSpec; body: Finish; hits: Lookup }
type Lookup = (from: THREE.Vector3, dir: THREE.Vector3) => { at: THREE.Vector3; n: THREE.Vector3 };

/** 옆 유리: 검은 고무 테두리 → 유리. 유리 안에는 어둑한 실내와 머리받침이 비친다. */
function sideWindows(k: Kit, panes: [Pt, Pt][], lift = 0.035, trim: Finish = RUBBER, drop = 0.95): void {
  const { p, s } = k;
  const y0 = s.belt(0) + lift;
  const glass: Finish = { c: p.gradient([0, y0], [0, s.height - 0.05], [0, '#0a0c0d'], [0.45, '#12171a'], [1, '#1f282d']), r: 0.035 };
  p.view('side');
  const paths = panes.map(([a, b]) => shape(s.sideGlass(a, b, lift, drop), 0.012));
  for (const q of paths) p.line(q, 0.05, trim);
  for (const q of paths) p.line(q, 0.026, RUBBER);
  for (const q of paths) {
    p.fill(q, glass);
    p.clip(q, () => {
      for (const z of [k.spec.seatZ + 0.42, k.spec.seatZ + 1.22]) {
        if (z > s.b.rear - 0.7) continue;
        const f: Finish = { c: '#060708', r: 0.035 };
        p.fill(shape([[z - 0.06, y0 + 0.16], [z + 0.08, y0 + 0.16], [z + 0.12, y0 + 0.31], [z + 0.02, y0 + 0.33]], 0.03), f);
        p.fill(shape([[z - 0.14, y0 - 0.1], [z + 0.12, y0 - 0.1], [z + 0.1, y0 + 0.13], [z - 0.03, y0 + 0.15]], 0.05), f);
      }
    });
  }
}

/** 앞·뒤 유리. 가장자리에 검은 띠를 두르고 안은 하늘을 비추는 짙은 유리로 칠한다. */
function endGlass(k: Kit, end: 0 | 1, y0: number, y1: number, u: number, view: 'top' | 'front' | 'rear', trim: Finish = RUBBER): void {
  const { p, s } = k;
  p.view(view);
  const pts = s.endGlass(end, y0, y1, u, view);
  const q = shape(pts, 0.03);
  p.line(q, 0.045, trim);
  p.line(q, 0.02, RUBBER);
  p.fill(q, { c: '#0f1418', r: 0.035 });
  if (end === 1) p.clip(q, () => {
    // 열선
    const [a, b] = view === 'top' ? [Math.min(...pts.map((t) => t[0])), Math.max(...pts.map((t) => t[0]))] : [Math.min(...pts.map((t) => t[1])), Math.max(...pts.map((t) => t[1]))];
    for (let i = 1; i < 9; i++) {
      const t = a + ((b - a) * i) / 9;
      p.line(curve(view === 'top' ? [[t, -1], [t, 1]] : [[-1, t], [1, t]]), 0.003, { c: '#2a2522', r: 0.1 });
    }
  });
}

/** 번호판: 흰 바탕에 검은 글자 */
function plate(k: Kit, view: 'front' | 'rear', y: number, w = 0.46, h = 0.11): void {
  const { p } = k;
  p.view(view);
  const box = (d: number): Path2D => shape([[-w / 2 - d, y - h / 2 - d], [w / 2 + d, y - h / 2 - d], [w / 2 + d, y + h / 2 + d], [-w / 2 - d, y + h / 2 + d]], 0.012);
  p.fill(box(0.012), PLASTIC);
  p.fill(box(0), { c: '#e9e9e4', r: 0.45, h: 0.7 });
  p.text('CRZ 2026', 0, y - 0.004, h * 0.72, { c: '#15161a', r: 0.5 }, '700', view === 'front');
}

/** 동그란 전조등: 크롬 링, 반사경, 유리알 */
function roundLamp(k: Kit, out: Parts, x: number, y: number, r: number, end: 1 | -1 = -1): void {
  const hit = k.hits(V(x, y, end * 5), V(0, 0, -end));
  const ring = (pts: Pt[]): THREE.BufferGeometry => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 40).rotateX(end * Math.PI / 2).translate(x, y, hit.at.z - end * 0.012);
  out.pair(() => ring([[r + 0.022, -0.03], [r + 0.022, 0.012], [r + 0.012, 0.03], [r, 0.032], [r - 0.004, 0.02]]), 'chrome');
  // 세로 홈이 있는 볼록한 유리
  out.pair(() => {
    const g = ring(Array.from({ length: 9 }, (_, i): Pt => { const t = 1 - i / 8; return [r * t, 0.02 + 0.03 * (1 - t * t)]; }));
    return g;
  }, end < 0 ? 'bowl' : 'red', (v) => { const d = Math.hypot(v.x - x, v.y - y) / r; return end < 0 ? 0.55 + 0.45 * Math.abs(Math.sin(d * 7)) : 1; });
  if (end < 0) out.pair(() => ring([[r * 0.42, 0.045], [r * 0.3, 0.052], [0, 0.054]]), 'lamp');
}

/** 차체를 높이 y에서 자른 테두리 (오른쪽 앞 가운데 → 옆). 범퍼와 몰딩이 이 선을 따라간다. */
function outline(k: Kit, y: number, end: 1 | -1, back: number, gap: number): THREE.Vector3[] {
  const pts: THREE.Vector3[] = [];
  const zEnd = end < 0 ? k.s.b.front : k.s.b.rear;
  const w = k.spec.width / 2;
  const cx = w - 0.45;
  const cz = zEnd - end * 0.62;
  // 앞은 정면에서, 모서리는 부채꼴로, 옆은 옆에서 더듬는다
  const probe = (from: THREE.Vector3, dir: THREE.Vector3): void => {
    const h = k.hits(from, dir);
    if (h.at.lengthSq() > 0) pts.push(h.at.clone().addScaledVector(h.n.setY(0).normalize(), gap));
  };
  for (let i = 0; i <= 8; i++) probe(V((cx * i) / 8, y, zEnd + end * 3), V(0, 0, -end));
  for (let i = 1; i <= 12; i++) { const a = (i / 13) * (Math.PI / 2); const d = V(-Math.sin(a), 0, -end * Math.cos(a)); probe(V(cx, y, cz).addScaledVector(d, -4), d); }
  for (let i = 0; i <= 5; i++) { const z = cz - end * (back * i) / 5; probe(V(5, y, z), V(-1, 0, 0)); }
  return pts;
}
const both = (half: THREE.Vector3[]): THREE.Vector3[] => [...half.slice(1).reverse().map((v) => V(-v.x, v.y, v.z)), ...half];

function mirrors(k: Kit, out: Parts, z: number, shell: 'paint' | 'chrome' | 'plastic', size = 1, round = false): void {
  const { s, spec } = k;
  const y = s.belt(z) + 0.1;
  const x = spec.width / 2 + 0.05;
  if (round) {
    out.pair(() => rod([V(x - 0.12, y - 0.12, z + 0.02), V(x - 0.04, y - 0.05, z), V(x + 0.01, y, z)], 0.008), 'chrome');
    out.pair(() => new THREE.SphereGeometry(0.075, 20, 12).scale(1, 1, 0.45).translate(x + 0.03, y + 0.03, z), 'chrome');
    out.pair(() => new THREE.CircleGeometry(0.066, 24).translate(x + 0.03, y + 0.03, z + 0.035), 'mirror');
    return;
  }
  const w = 0.2 * size;
  const h = 0.135 * size;
  const at = (g: THREE.BufferGeometry): THREE.BufferGeometry => g.rotateY(-0.16).translate(x + 0.06, y + 0.02, z);
  out.pair(() => at(block(w, h, 0.11, 0.05, 4)), shell);
  out.pair(() => at(block(w * 0.98, 0.022, 0.112, 0.01, 2).translate(0, -h * 0.42, 0)), 'plastic');
  out.pair(() => at(block(w * 0.86, h * 0.78, 0.01, 0.004, 2).translate(0, 0.002, 0.053)), 'mirror');
  out.pair(() => rod([V(x - 0.13, y - 0.06, z), V(x - 0.02, y - 0.03, z)], 0.03, 0.014), 'plastic');
}

function handles(k: Kit, out: Parts, y: number, zs: number[], kind: 'chrome' | 'paint' | 'plastic'): void {
  for (const z of zs) {
    const a = k.hits(V(5, y, z - 0.08), V(-1, 0, 0)).at.x;
    k.p.view('side').fill(shape([[z - 0.075, y - 0.018], [z + 0.045, y - 0.018], [z + 0.045, y + 0.028], [z - 0.075, y + 0.028]], 0.02), { c: '#08090a', r: 0.5, h: 0.1 });
    out.pair(() => rod([V(a, y, z - 0.1), V(a + 0.03, y + 0.003, z - 0.075), V(a + 0.036, y + 0.004, z), V(a + 0.03, y + 0.003, z + 0.055), V(a, y, z + 0.08)], 0.009, 0.013), kind);
  }
}

function wipers(k: Kit, out: Parts, y: number, u: number): void {
  const { s } = k;
  for (const [x0, x1] of [[-u, -0.02], [-0.02, u - 0.04]]) {
    const pts = Array.from({ length: 8 }, (_, i) => {
      const t = i / 7;
      const h = k.hits(V(THREE.MathUtils.lerp(x0, x1, t), y + 0.03 + t * 0.05, -6), V(0, 0, 1));
      return h.at.addScaledVector(h.n, 0.012);
    });
    out.add(rod(pts, 0.005, 0.007), 'plastic');
    out.add(rod([V(x0 + 0.12, y - 0.03, s.b.front * 0 + pts[0].z - 0.06), pts[3].clone().add(V(0, 0.006, -0.012))], 0.006), 'plastic');
  }
}

/** 바퀴집 테두리 몰딩 */
function archTrim(k: Kit, out: Parts, wide: number): void {
  const { b } = k.s;
  for (const a of b.axles) {
    const pts = Array.from({ length: 29 }, (_, i) => {
      const f = -0.12 + (i / 28) * (Math.PI + 0.24);
      const [z, y] = [a - Math.cos(f) * (b.arch + wide * 0.5), b.wheelR + Math.sin(f) * (b.arch + wide * 0.5)];
      const h = k.hits(V(5, Math.max(y, b.bottom + 0.03), z), V(-1, 0, 0));
      return V(h.at.x + 0.012, y, z);
    });
    out.pair(() => rod(pts, wide * 0.55, 0.028, V(1, 0, 0), 10, 3), 'plastic');
  }
}

const horizontalBars = (p: Paint, area: Path2D, y0: number, y1: number, step: number, f: Finish, w: number): void =>
  p.clip(area, () => { for (let y = y0; y <= y1; y += step) p.line(curve([[-1, y], [1, y]]), w, f); });

/** 벌집 무늬 그물. s는 육각형 한 변(m), wide는 가로로 늘린 비율 */
function honeycomb(p: Paint, area: Path2D, [x0, x1]: Pt, [y0, y1]: Pt, s: number, wide = 1): void {
  p.fill(area, { c: '#060607', r: 0.55, h: 0 });
  p.clip(area, () => {
    const dx = s * 1.5 * wide;
    const dy = s * Math.sqrt(3);
    for (let i = 0; x0 + i * dx < x1 + dx; i++) for (let y = y0 + (i % 2) * dy * 0.5; y < y1 + dy; y += dy) {
      const x = x0 + i * dx;
      const hex = Array.from({ length: 6 }, (_, k): Pt => [x + s * wide * Math.cos((k * Math.PI) / 3), y + s * Math.sin((k * Math.PI) / 3)]);
      p.line(shape(hex, 0), 0.006, { c: '#232427', r: 0.4, h: 0.7 });
    }
  });
}

/** 앞면에 그린 윤곽을 따라 도장색 테를 세운다. 구멍 둘레가 도드라져 깊이가 생긴다. */
function rim(k: Kit, out: Parts, pts: Pt[], r: number, kind: 'paint' | 'plastic'): void {
  const path: THREE.Vector3[] = [];
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length];
    for (let j = 0; j < 6; j++) path.push(k.hits(V(THREE.MathUtils.lerp(a[0], b[0], j / 6), THREE.MathUtils.lerp(a[1], b[1], j / 6), -5), V(0, 0, 1)).at);
  });
  const g = new THREE.CatmullRomCurve3(path, true).getSpacedPoints(64);
  out.pair(() => rod(g, r * 1.5, r, V(0, 0, -1), 8), kind);
}

/** 앞유리와 뒷유리 사이의 지붕판 */
function roofPanel(k: Kit, y0: number, y1: number, u: number, f: Finish): void {
  const [a, b] = [k.s.sAt(y0, 0), k.s.sAt(y1, 1)];
  const t = 1 + Math.acos(u ** 1.8) / (Math.PI / 2);
  const edge = Array.from({ length: 21 }, (_, i): Pt => { const q = k.s.cabinPoint(THREE.MathUtils.lerp(a, b, i / 20), t); return [q.z, q.x]; });
  k.p.view('top').fill(shape([[edge[0][0], -0.1], ...edge, [edge[20][0], -0.1]], 0.01), f);
}

/** 지붕 뒤쪽의 상어 지느러미 안테나 */
function fin(k: Kit, out: Parts, z: number, kind: 'paint' | 'plastic'): void {
  const y = k.s.roof(z);
  out.add(rod([V(0, y - 0.005, z - 0.1), V(0, y + 0.02, z - 0.03), V(0, y + 0.045, z + 0.05), V(0, y + 0.005, z + 0.075)], 0.018, 0.022), kind);
}

/** 하단 어두운 몰딩: 앞·옆·뒤가 같은 높이로 이어진다 */
function sill(k: Kit, y: number, f: Finish = PLASTIC): void {
  for (const v of ['side', 'front', 'rear'] as const) k.p.view(v).fill(shape([[-3, -1], [3, -1], [3, y], [-3, y]], 0), f);
}
/** 옆면 아래로 갈수록 가라앉는 그늘 */
function shadeSide(k: Kit, views: View[] = ['side']): void {
  const { p, s } = k;
  const g = p.gradient([0, s.b.bottom], [0, s.b.bottom + 0.3], [0, 'rgba(0,0,0,0.5)'], [1, 'rgba(0,0,0,0)']);
  for (const v of views) p.view(v).shade(shape([[-3, 0], [3, 0], [3, s.b.bottom + 0.3], [-3, s.b.bottom + 0.3]], 0), g);
}

type Style = (k: Kit, out: Parts) => void;

/** 머플러 끝: 속이 빈 크롬 관 */
function pipe(out: Parts, x: number, y: number, z: number, r: number): void {
  const pts: Pt[] = [[r * 0.9, -0.2], [r, -0.18], [r, 0], [r * 0.94, 0.004], [r * 0.86, 0], [r * 0.84, -0.12]];
  out.add(new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 24).rotateX(Math.PI / 2).translate(x, y, z), 'chrome');
  out.add(new THREE.CircleGeometry(r * 0.86, 20).translate(x, y, z - 0.03), 'under');
}

const classic: Style = (k, out) => {
  const { p } = k;
  shadeSide(k);
  sill(k, 0.3);
  // 문: 앞문, 뒷문
  p.view('side');
  p.gap([-0.72, 0.93], [-0.76, 0.6], [-0.74, 0.31], [0.28, 0.31], [0.28, 0.95]);
  p.gap([0.28, 0.31], [0.86, 0.31], [0.92, 0.5], [1.06, 0.78], [1.08, 0.95]);
  p.gap([-3, 0.3], [3, 0.3]);
  sideWindows(k, [[[-0.9, -0.9], [0.24, 0.24]], [[0.32, 0.32], [0.98, 1.1]]], 0.03, CHROME, 0.9);
  p.fill(circle(1.62, 0.72, 0.07), { c: '#000', r: 0.6, h: 0 });
  p.fill(circle(1.62, 0.72, 0.064), k.body);
  // 보닛과 트렁크
  p.view('top');
  p.gap([-0.76, 0], [-0.8, 0.6], [-1.3, 0.62], [-1.98, 0.5], [-2.04, 0]);
  p.gap([1.46, 0], [1.48, 0.58], [2.05, 0.6]);
  p.fill(shape([[-0.79, -0.1], [-0.79, 0.56], [-0.7, 0.56], [-0.7, -0.1]], 0.01), PLASTIC);
  endGlass(k, 0, 1.0, 1.345, 0.9, 'top', CHROME);
  endGlass(k, 1, 1.02, 1.335, 0.88, 'top', CHROME);
  // 앞: 가로 크롬 그릴
  p.view('front');
  const grille = shape([[-0.44, 0.58], [0.44, 0.58], [0.47, 0.74], [-0.47, 0.74]], 0.03);
  p.line(grille, 0.035, CHROME);
  p.fill(grille, { c: '#08090a', r: 0.5, h: 0.1 });
  horizontalBars(p, grille, 0.6, 0.74, 0.022, { ...CHROME, h: 0.9 }, 0.008);
  p.line(curve([[0, 0.58], [0, 0.74]]), 0.03, CHROME);
  p.gap([-1, 0.5], [1, 0.5]);
  for (const x of [-0.6, 0.6]) p.fill(shape([[x - 0.1, 0.53], [x + 0.1, 0.53], [x + 0.1, 0.56], [x - 0.1, 0.56]], 0.012), { c: '#c56a14', r: 0.1, glow: 0.1 });
  plate(k, 'front', 0.36, 0.4, 0.1);
  p.view('rear');
  p.gap([-0.62, 0.9], [-0.6, 0.56], [0.6, 0.56], [0.62, 0.9]);
  for (const f of [1, -1]) {
    const lamp = shape([[0.64 * f, 0.6], [0.77 * f, 0.6], [0.77 * f, 0.84], [0.64 * f, 0.84]], 0.03);
    p.line(lamp, 0.03, CHROME);
    p.fill(lamp, { c: '#7d0b09', r: 0.07, glow: 0.7 });
    p.clip(lamp, () => p.fill(shape([[0.5 * f, 0.77], [0.9 * f, 0.77], [0.9 * f, 0.9], [0.5 * f, 0.9]], 0), { c: '#c25c12', r: 0.07, glow: 0.1 }));
    p.clip(lamp, () => p.fill(shape([[0.5 * f, 0.58], [0.9 * f, 0.58], [0.9 * f, 0.655], [0.5 * f, 0.655]], 0), { c: '#d9dbdc', r: 0.07 }));
  }
  plate(k, 'rear', 0.66, 0.44, 0.105);
  p.view('rear').text('Cruiz', 0.4, 0.77, 0.06, CHROME, 'italic 700');

  roundLamp(k, out, 0.62, 0.68, 0.095);
  // 크롬 범퍼와 옆 몰딩
  for (const [end, y] of [[-1, 0.45], [1, 0.47]] as const) {
    const path = both(outline(k, y, end, 0.05, 0.05));
    out.add(rod(path, 0.03, 0.055, undefined, 14, 2.6), 'chrome');
    out.pair(() => block(0.05, 0.16, 0.05, 0.02).translate(0.42, y, path[path.length >> 1].z + end * 0.03), 'chrome');
  }
  belt(k, out, 0.7, -1.9, 1.86, 0.008, 'chrome', 0.014);
  gutter(k, out, 'chrome');
  handles(k, out, 0.8, [0.14, 0.92], 'chrome');
  mirrors(k, out, -0.62, 'chrome', 1, true);
  wipers(k, out, 0.99, 0.55);
  pipe(out, 0.5, 0.235, 2.08, 0.022);
};

/** 옆면을 따라 앞뒤로 달리는 가는 크롬 띠 */
function belt(k: Kit, out: Parts, y: number, z0: number, z1: number, r: number, kind: 'chrome' | 'plastic' = 'chrome', h = r): void {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 60; i++) {
    const hit = k.hits(V(5, y, z0 + ((z1 - z0) * i) / 60), V(-1, 0, 0));
    pts.push(hit.at.clone().add(V(r * 0.7, 0, 0)));
  }
  out.pair(() => rod(pts, r, h), kind);
}
/** 지붕 빗물받이 */
function gutter(k: Kit, out: Parts, kind: 'chrome' | 'paint' | 'upper', from = 0.06, to = 0.94): void {
  const pts = Array.from({ length: 60 }, (_, i) => k.s.cabinPoint(from + ((to - from) * i) / 59, 1.02).add(V(0.004, 0, 0)));
  out.pair(() => rod(pts, 0.009, 0.007), kind);
}

/** 8세대 골프 GTI 오마주: 얇은 눈매를 잇는 빨간 줄, 넓은 벌집 그릴, 두꺼운 뒤 기둥 */
const hatch: Style = (k, out) => {
  const { p } = k;
  const RED: Finish = { c: '#d3121a', r: 0.25 };
  shadeSide(k, ['side', 'front', 'rear']);
  sill(k, 0.24);
  p.view('side');
  // 옆면을 가로지르는 접힌 선: 위는 밝고 아래는 그늘
  p.shade(shape([[-1.6, 0.785], [0, 0.81], [1.75, 0.825], [1.0, 0.72], [-0.9, 0.7]], 0.01), p.gradient([0, 0.83], [0, 0.7], [0, 'rgba(0,0,0,0.3)'], [1, 'rgba(0,0,0,0)']));
  p.gap([-0.72, 0.97], [-0.8, 0.6], [-0.78, 0.3], [0.25, 0.3], [0.25, 1.01]);
  p.gap([0.25, 0.3], [0.84, 0.3], [0.94, 0.52], [1.02, 0.78], [1.04, 1.02]);
  p.gap([-1.76, 0.82], [-1.7, 0.55], [-1.66, 0.44]);
  p.gap([1.8, 0.8], [1.74, 0.5]);
  sideWindows(k, [[[-0.76, -0.88], [0.21, 0.23]], [[0.27, 0.29], [0.86, 0.98]], [[0.9, 1.02], [1.04, 1.34]]], 0.03);
  // 앞 펜더의 빨간 장식
  p.fill(shape([[-0.98, 0.80], [-0.8, 0.805], [-0.82, 0.785], [-0.98, 0.78]], 0.004), CHROME);
  p.line(curve([[-0.97, 0.79], [-0.83, 0.794]]), 0.007, RED);
  p.view('top');
  p.gap([-1.0, 0], [-1.0, 0.64], [-1.45, 0.68], [-1.86, 0.58], [-1.98, 0.4], [-2.02, 0]);
  p.fill(shape([[-1.04, -0.1], [-1.04, 0.64], [-0.92, 0.64], [-0.92, -0.1]], 0.01), PLASTIC);
  endGlass(k, 0, 1.05, 1.39, 0.93, 'top');
  endGlass(k, 1, 1.09, 1.29, 0.86, 'rear');
  // 앞: 전조등 사이를 잇는 가는 그릴과 빨간 줄
  p.view('front');
  const slot = shape([[-0.5, 0.672], [0.5, 0.672], [0.5, 0.735], [-0.5, 0.735]], 0.012);
  p.fill(slot, { c: '#08090a', r: 0.4, h: 0.1 });
  for (const f of [1, -1]) {
    const m = (q: Pt[]): Pt[] => (f > 0 ? q : mirror(q));
    const lamp = shape(m([[0.41, 0.665], [0.6, 0.625], [0.83, 0.655], [0.86, 0.74], [0.66, 0.745], [0.41, 0.735]]), 0.02);
    headlamp(p, lamp, [[0.6 * f, 0.685], [0.72 * f, 0.697]], 0.032, m([[0.44, 0.672], [0.6, 0.64], [0.8, 0.666], [0.84, 0.73]]));
    p.line(curve(m([[0.075, 0.686], [0.42, 0.686]])), 0.008, DRL);
    p.line(curve(m([[0.07, 0.722], [0.42, 0.722], [0.64, 0.732]])), 0.013, RED);
  }
  p.fill(circle(0, 0.7, 0.062), CHROME);
  p.fill(circle(0, 0.7, 0.053), HOUSING);
  p.text('C', 0, 0.698, 0.082, CHROME, '700', true);
  // 범퍼를 가득 채운 벌집 흡입구와 옆을 감싼 검은 테
  const lower: Pt[] = [[-0.68, 0.265], [0.68, 0.265], [0.77, 0.33], [0.72, 0.455], [0.5, 0.465], [-0.5, 0.465], [-0.72, 0.455], [-0.77, 0.33]];
  honeycomb(p, shape(lower, 0.03), [-0.8, 0.8], [0.25, 0.47], 0.026, 1.35);
  for (const f of [1, -1]) {
    p.line(curve([[0.58 * f, 0.492], [0.765 * f, 0.482], [0.83 * f, 0.34], [0.76 * f, 0.232]]), 0.028, HOUSING);
    // X자로 놓인 안개등 다섯 개
    for (const [dx, dy] of [[0, 0], [-0.062, 0.042], [0.062, 0.042], [-0.062, -0.042], [0.062, -0.042]]) {
      const [x, y] = [(0.61 + dx) * f, 0.36 + dy];
      p.fill(shape([[x - 0.03, y], [x - 0.015, y + 0.017], [x + 0.015, y + 0.017], [x + 0.03, y], [x + 0.015, y - 0.017], [x - 0.015, y - 0.017]], 0.003), { c: '#d5dce2', r: 0.1, glow: 0.8 });
    }
  }
  plate(k, 'front', 0.5);
  // 뒤
  p.view('rear');
  p.gap([-0.7, 1.02], [-0.7, 0.72], [-0.64, 0.625], [0.64, 0.625], [0.7, 0.72], [0.7, 1.02]);
  p.gap([-1, 0.545], [1, 0.545]);
  p.fill(shape([[-0.84, 0.1], [0.84, 0.1], [0.84, 0.23], [0.74, 0.345], [0.5, 0.345], [0.42, 0.315], [-0.42, 0.315], [-0.5, 0.345], [-0.74, 0.345], [-0.84, 0.23]], 0.03), PLASTIC);
  for (const f of [1, -1]) {
    const m = (q: Pt[]): Pt[] => (f > 0 ? q : mirror(q));
    const lamp = shape(m([[0.4, 0.925], [0.79, 0.935], [0.83, 0.8], [0.62, 0.8], [0.47, 0.855]]), 0.014);
    p.line(lamp, 0.012, GAP);
    p.fill(lamp, { c: '#2a0505', r: 0.06 });
    p.clip(lamp, () => {
      for (const q of [[[0.47, 0.9], [0.63, 0.905]], [[0.68, 0.905], [0.775, 0.905], [0.795, 0.83], [0.68, 0.83]], [[0.55, 0.862], [0.63, 0.848]]] as Pt[][]) {
        p.line(curve(m(q)), 0.036, { c: '#7c0a07', r: 0.06, glow: 0.35 });
        p.line(curve(m(q)), 0.018, { c: '#ff2a16', r: 0.06, glow: 1 });
      }
      p.line(curve(m([[0.655, 0.78], [0.655, 0.95]])), 0.007, GAP);
    });
    p.fill(shape(m([[0.47, 0.505], [0.74, 0.515], [0.74, 0.495], [0.47, 0.49]]), 0.006), { c: '#8a0c0a', r: 0.1, glow: 0.05 });
  }
  p.fill(circle(0, 0.86, 0.058), CHROME);
  p.fill(circle(0, 0.86, 0.049), HOUSING);
  p.text('C', 0, 0.858, 0.076, CHROME);
  p.text('CRUIZ', 0, 0.755, 0.045, CHROME);
  plate(k, 'rear', 0.435);
  // 지붕 끝 스포일러
  const lip = Array.from({ length: 17 }, (_, i) => { const x = -0.6 + (1.2 * i) / 16; const f = (x / 0.6) ** 2; return V(x, 1.365 - 0.045 * f, 1.62 - 0.07 * f); });
  out.add(rod(lip, 0.13, 0.018, V(0, 1, 0.16).normalize(), 16, 2.4), 'paint');
  out.add(block(0.26, 0.012, 0.01, 0.004).translate(0, 1.335, 1.748), 'red');
  out.add(rod([V(-0.02, 1.1, 1.905), V(0.12, 1.11, 1.895), V(0.3, 1.115, 1.87)], 0.008, 0.012), 'plastic');
  // 옆 치마와 앞 아랫입술
  out.pair(() => rod([V(0.86, 0.2, -0.9), V(0.885, 0.2, -0.1), V(0.865, 0.2, 0.94)], 0.035, 0.022, undefined, 10, 3), 'plastic');
  const chin = both(outline(k, 0.24, -1, 0.05, 0));
  out.add(rod(chin.map((v) => V(v.x, 0.2, v.z)), 0.03, 0.014, undefined, 10), 'plastic');
  handles(k, out, 0.875, [0.12, 0.92], 'paint');
  mirrors(k, out, -0.6, 'paint');
  wipers(k, out, 1.06, 0.6);
  for (const x of [-0.617, 0.617]) pipe(out, x, 0.24, 2.07, 0.05);
  fin(k, out, 1.22, 'paint');
};

/** 현대식 전조등: 검은 틀 안의 렌즈 알과 주간등 */
function headlamp(p: Paint, area: Path2D, eyes: Pt[], r: number, drl: Pt[]): void {
  p.line(area, 0.012, { ...GAP });
  p.fill(area, HOUSING);
  p.clip(area, () => {
    for (const [x, y] of eyes) {
      p.fill(circle(x, y, r * 1.25), { c: '#3b3f44', r: 0.15, m: 0.9 });
      p.fill(circle(x, y, r), { c: p.radial([x, y], r, [0, '#f2f6ff'], [0.35, '#9fb1c6'], [0.75, '#2c343d'], [1, '#0a0c0f']), r: 0.04, glow: 0.9 });
    }
    p.line(curve(drl), 0.018, DRL);
  });
}
const sports: Style = (k, out) => {
  const { p } = k;
  const BLACK: Finish = { c: '#0c0d0f', r: 0.22 };
  shadeSide(k, ['side', 'front', 'rear']);
  sill(k, 0.2);
  p.view('side');
  p.gap([-0.7, 0.98], [-0.74, 0.7], [-0.62, 0.26], [0.42, 0.26], [0.54, 0.5], [0.58, 1.01]);
  // 앞바퀴 뒤 통풍구
  const gill: Pt[] = [[-0.9, 0.81], [-0.86, 0.8], [-0.97, 0.645], [-1.075, 0.655], [-1.05, 0.72]];
  p.fill(shape(gill, 0.012), BLACK);
  p.line(curve([[-1.03, 0.69], [-0.89, 0.77]]), 0.014, { c: '#050506', r: 0.6, h: 0 });
  // 문 아래의 깊은 골과 뒷바퀴 위 어깨선
  p.shade(shape([[-1.1, 0.33], [-0.3, 0.4], [0.86, 0.53], [0.5, 0.34], [-0.4, 0.24]], 0.01), p.gradient([0, 0.52], [0, 0.26], [0, 'rgba(0,0,0,0.32)'], [1, 'rgba(0,0,0,0)']));
  p.shade(shape([[-0.86, 0.82], [0.8, 0.86], [1.85, 0.88], [0.9, 0.79], [-0.4, 0.77]], 0.01), p.gradient([0, 0.89], [0, 0.77], [0, 'rgba(0,0,0,0.2)'], [1, 'rgba(0,0,0,0)']));
  sideWindows(k, [[[-0.56, -0.7], [0.5, 0.52]], [[0.555, 0.575], [1.18, 1.42]]], 0.028);
  p.view('top');
  // 조개껍데기처럼 넓은 보닛
  p.gap([-0.78, 0], [-0.8, 0.66], [-1.2, 0.74], [-1.9, 0.7], [-2.14, 0.5], [-2.2, 0]);
  p.gap([1.86, 0], [1.88, 0.6], [2.4, 0.66]);
  p.fill(shape([[-0.82, -0.1], [-0.82, 0.6], [-0.68, 0.6], [-0.68, -0.1]], 0.01), PLASTIC);
  roofPanel(k, 1.3, 1.27, 0.9, { c: '#121316', r: 0.24 });
  endGlass(k, 0, 1.07, 1.335, 0.93, 'top');
  endGlass(k, 1, 1.08, 1.31, 0.84, 'top');
  // 앞: 번호판을 물고 바닥까지 내려오는 두 쪽 그릴
  p.view('front');
  const lobe: Pt[] = [[0.05, 0.635], [0.27, 0.655], [0.35, 0.61], [0.36, 0.5], [0.3, 0.255], [0.05, 0.245]];
  const hole: Pt[] = [[0.335, 0.345], [0.64, 0.335], [0.66, 0.29], [0.6, 0.2], [0.32, 0.2]];
  for (const f of [1, -1]) {
    const m = (q: Pt[]): Pt[] => (f > 0 ? q : mirror(q));
    const kidney = shape(m(lobe), 0.05);
    p.fill(kidney, { c: '#050506', r: 0.6, h: 0 });
    p.clip(kidney, () => { for (let y = 0.24; y < 0.66; y += 0.05) p.line(curve([[-0.5, y], [0.5, y]]), 0.02, { c: '#1c1e21', r: 0.25, h: 0.9 }); });
    honeycomb(p, shape(m(hole), 0.02), [-0.7, 0.7], [0.15, 0.36], 0.024);
    // 꺾인 주간등이 든 얇은 눈
    headlamp(p, shape(m([[0.44, 0.575], [0.6, 0.545], [0.82, 0.565], [0.87, 0.69], [0.72, 0.69], [0.5, 0.625]]), 0.014), [[0.625 * f, 0.612], [0.775 * f, 0.632]], 0.024,
      m([[0.555, 0.605], [0.575, 0.57], [0.655, 0.57], [0.69, 0.6]]));
    p.line(curve(m([[0.71, 0.6], [0.735, 0.575], [0.81, 0.582], [0.835, 0.66]])), 0.016, DRL);
    p.fill(shape(m([[0.845, 0.44], [0.875, 0.42], [0.87, 0.2], [0.83, 0.19]]), 0.01), { c: '#050506', r: 0.6, h: 0 });
  }
  p.fill(circle(0, 0.555, 0.012), PLASTIC);
  plate(k, 'front', 0.42, 0.5, 0.11);
  rim(k, out, lobe, 0.013, 'paint');
  // 번호판은 가운데 기둥 앞에 떠 있으므로 판을 따로 세우고 같은 그림을 입힌다
  const pz = k.hits(V(0, 0.42, -5), V(0, 0, 1)).at.z - 0.03;
  out.add(block(0.52, 0.13, 0.02, 0.006).translate(0, 0.42, pz + 0.012), 'plastic');
  out.sheet([-0.26, 0.26].map((x) => [0.355, 0.485].map((y) => V(x, y, pz))), () => 'front');
  // 뒤
  p.view('rear');
  p.gap([-0.69, 1.0], [-0.67, 0.78], [-0.56, 0.62], [-0.44, 0.585], [0.44, 0.585], [0.56, 0.62], [0.67, 0.78], [0.69, 1.0]);
  p.fill(shape([[-0.7, 0.1], [0.7, 0.1], [0.69, 0.32], [0.62, 0.385], [-0.62, 0.385], [-0.69, 0.32]], 0.02), BLACK);
  for (const f of [1, -1]) {
    const m = (q: Pt[]): Pt[] => (f > 0 ? q : mirror(q));
    p.fill(shape(m([[0.66, 0.12], [0.98, 0.12], [0.98, 0.285], [0.66, 0.25]]), 0.01), BLACK);
    // 안쪽으로 길게 뻗는 ㄴ자 후미등
    const lamp = shape(m([[0.37, 0.825], [0.62, 0.875], [0.86, 0.905], [0.88, 0.8], [0.84, 0.75], [0.62, 0.765], [0.5, 0.79]]), 0.014);
    p.line(lamp, 0.012, GAP);
    p.fill(lamp, { c: '#1c0a0b', r: 0.06 });
    p.clip(lamp, () => {
      const el: Pt[] = [[0.42, 0.814], [0.62, 0.795], [0.7, 0.778], [0.825, 0.782], [0.85, 0.88]];
      p.line(curve(m(el)), 0.05, { c: '#6e0907', r: 0.06, glow: 0.35 });
      p.line(curve(m(el.slice(1))), 0.024, { c: '#ff2413', r: 0.06, glow: 1 });
      p.line(curve(m(el.slice(0, 2))), 0.012, { c: '#ff2413', r: 0.06, glow: 1 });
    });
    p.fill(shape(m([[0.835, 0.3], [0.855, 0.3], [0.86, 0.54], [0.845, 0.52]]), 0.004), { c: '#5e0a09', r: 0.1, glow: 0.05 });
  }
  p.text('CRUIZ', 0, 0.875, 0.05, BLACK);
  plate(k, 'rear', 0.735, 0.5, 0.11);
  // 디퓨저 날개, 굵은 머플러 네 개, 앞 스플리터, 트렁크 끝 스포일러
  for (const x of [0.2, 0.575]) out.pair(() => block(0.014, 0.17, 0.22, 0.005).translate(x, 0.27, 2.26), 'plastic');
  for (const x of [0.33, 0.45]) for (const f of [1, -1]) pipe(out, x * f, 0.235, 2.3, 0.052);
  const split = both(outline(k, 0.22, -1, 0.1, 0));
  out.add(rod(split.map((v) => V(v.x, 0.175, v.z)), 0.055, 0.01, undefined, 10), 'plastic');
  const wing = Array.from({ length: 17 }, (_, i) => { const x = -0.72 + (1.44 * i) / 16; return V(x, 1.044 - 0.03 * (x / 0.72) ** 4, 2.28 - 0.08 * (x / 0.72) ** 2); });
  out.add(rod(wing, 0.06, 0.012, V(0, 1, 0.35).normalize(), 12), 'plastic');
  out.pair(() => rod([V(0.9, 0.18, -1.12), V(0.94, 0.18, -0.2), V(0.92, 0.18, 0.9)], 0.05, 0.02, undefined, 10, 3), 'plastic');
  handles(k, out, 0.855, [0.38], 'paint');
  mirrors(k, out, -0.5, 'plastic', 1);
  wipers(k, out, 1.09, 0.58);
  fin(k, out, 0.95, 'plastic');
};

const suv: Style = (k, out) => {
  const { p, s } = k;
  shadeSide(k);
  sill(k, 0.56);
  p.view('front').fill(shape([[-2, 0], [2, 0], [2, 0.67], [-2, 0.67]], 0), PLASTIC);
  p.view('rear').fill(shape([[-2, 0], [2, 0], [2, 0.67], [-2, 0.67]], 0), PLASTIC);
  p.view('side');
  p.gap([-0.78, 1.2], [-0.8, 0.9], [-0.76, 0.58], [0.2, 0.58], [0.2, 1.2]);
  p.gap([0.2, 0.58], [0.78, 0.58], [0.94, 0.84], [1.08, 1.0], [1.08, 1.2]);
  p.line(curve([[-1.9, 1.09], [2, 1.09]]), 0.012, { c: 'rgba(0,0,0,0.35)', r: 0.4, h: 0.3 });
  sideWindows(k, [[[-0.7, -0.82], [0.15, 0.15]], [[0.25, 0.25], [1.04, 1.04]], [[1.16, 1.16], [1.84, 1.84]]], 0.04, RUBBER, 0.86);
  for (const [a, b] of [[-3, -1.74], [1.7, 3]]) p.fill(shape([[a, 0], [b, 0], [b, 0.67], [a, 0.67]], 0), PLASTIC);
  // 펜더 통풍구
  const vent = shape([[-0.98, 0.93], [-0.86, 0.93], [-0.86, 1.05], [-0.98, 1.05]], 0.012);
  p.fill(vent, PLASTIC);
  p.clip(vent, () => { for (let y = 0.95; y < 1.05; y += 0.025) p.line(curve([[-1, y], [-0.8, y]]), 0.008, GAP); });
  p.view('top');
  p.gap([-0.86, 0], [-0.86, 0.72], [-1.82, 0.7], [-1.9, 0]);
  p.fill(shape([[-0.92, -0.1], [-0.92, 0.68], [-0.84, 0.68], [-0.84, -0.1]], 0.01), PLASTIC);
  p.shade(shape([[-1.05, 0.46], [-1.8, 0.44], [-1.8, 0.4], [-1.05, 0.42]], 0.01), 'rgba(0,0,0,0.3)');
  endGlass(k, 0, 1.3, 1.7, 0.92, 'front');
  endGlass(k, 1, 1.32, 1.7, 0.84, 'rear');
  // 앞: 검은 그릴판 안에 동그란 등
  p.view('front');
  const face = shape([[-0.84, 0.82], [0.84, 0.82], [0.84, 1.08], [-0.84, 1.08]], 0.05);
  p.line(face, 0.01, GAP);
  p.fill(face, { c: '#0e0f11', r: 0.4 });
  const slats = shape([[-0.42, 0.85], [0.42, 0.85], [0.42, 1.05], [-0.42, 1.05]], 0.02);
  p.fill(slats, { c: '#050506', r: 0.6, h: 0 });
  p.clip(slats, () => { for (let x = -0.36; x <= 0.37; x += 0.12) p.line(curve([[x, 0.8], [x, 1.1]]), 0.045, { c: '#1d1f22', r: 0.35, h: 0.8 }); });
  p.text('CRUIZ', 0, 1.12, 0.05, PLASTIC, '800', true);
  p.gap([-1, 0.79], [1, 0.79]);
  plate(k, 'front', 0.745, 0.42, 0.095);
  p.view('rear');
  p.gap([-0.72, 1.2], [-0.72, 0.8], [0.72, 0.8], [0.72, 1.2]);
  for (const f of [1, -1]) {
    const area = shape([[0.79 * f, 0.86], [0.93 * f, 0.86], [0.93 * f, 1.12], [0.79 * f, 1.12]], 0.02);
    p.line(area, 0.02, PLASTIC);
    p.fill(area, { c: '#3c0504', r: 0.06 });
    p.clip(area, () => {
      p.fill(shape([[0.8 * f, 1.03], [0.92 * f, 1.03], [0.92 * f, 1.11], [0.8 * f, 1.11]], 0.01), { c: '#c4550f', r: 0.08, glow: 0.08 });
      p.line(shape([[0.815 * f, 0.88], [0.905 * f, 0.88], [0.905 * f, 1.0], [0.815 * f, 1.0]], 0.02), 0.018, { c: '#ff2a16', r: 0.06, glow: 1 });
    });
  }
  plate(k, 'rear', 0.73, 0.42, 0.095);
  roundLamp(k, out, 0.62, 0.95, 0.1);
  // 플라스틱 범퍼, 스키드, 견인 고리
  for (const end of [-1, 1] as const) {
    const path = both(outline(k, 0.58, end, 0.02, 0.06));
    out.add(rod(path, 0.06, 0.085, undefined, 14, 4), 'plastic');
    out.add(block(0.8, 0.12, 0.06, 0.02).translate(0, 0.44, path[path.length >> 1].z - end * 0.02), 'alloy', 0.8);
    out.pair(() => new THREE.TorusGeometry(0.035, 0.011, 8, 16).rotateY(Math.PI / 2).translate(0.52, 0.5, path[path.length >> 1].z + end * 0.06), 'caliper');
  }
  archTrim(k, out, 0.075);
  // 발판과 지붕 짐받이
  out.pair(() => rod([V(0.94, 0.42, -0.82), V(1.0, 0.41, -0.72), V(1.0, 0.41, 0.72), V(0.94, 0.42, 0.82)], 0.05, 0.022, undefined, 10, 3), 'plastic');
  const ry = s.height + 0.055;
  const rx = 0.66;
  out.pair(() => rod([V(rx + 0.03, ry - 0.12, -0.35), V(rx, ry - 0.01, -0.28), V(rx, ry, -0.1), V(rx, ry, 1.6), V(rx, ry - 0.01, 1.72), V(rx + 0.03, ry - 0.12, 1.78)], 0.016), 'plastic');
  for (let z = -0.15; z < 1.7; z += 0.26) out.add(rod([V(-rx, ry - 0.012, z), V(0, ry - 0.008, z), V(rx, ry - 0.012, z)], 0.018, 0.009), 'plastic');
  // 뒷문에 단 예비 바퀴
  const spare = new Parts(p);
  const { r, width } = k.spec.wheel;
  buildWheel(spare, r * 0.94, width * 0.86, k.spec.wheel.rim * 0.94, 'offroad');
  const g = spare.build().rotateY(-Math.PI / 2).translate(0, 1.2, s.b.rear + 0.1);
  out.merge(g);
  handles(k, out, 1.03, [0.08, 0.96], 'plastic');
  mirrors(k, out, -0.62, 'plastic', 1.12);
  wipers(k, out, 1.33, 0.6);
};

const van: Style = (k, out) => {
  const { p } = k;
  const upper = k.spec.upper!;
  const cream: Finish = { c: upper, r: 0.3 };
  shadeSide(k);
  sill(k, 0.4);
  // 투톤: 허리선 위는 크림색. 앞에서는 가운데로 V자로 내려온다.
  p.view('side').fill(shape([[-3, 1.0], [3, 1.0], [3, 3], [-3, 3]], 0), cream);
  p.view('rear').fill(shape([[-3, 1.0], [3, 1.0], [3, 3], [-3, 3]], 0), cream);
  p.view('top').fill(shape([[-3, -1], [3, -1], [3, 2], [-3, 2]], 0), cream);
  p.view('front').fill(shape([[-3, 1.0], [-0.9, 1.0], [-0.62, 0.92], [-0.3, 0.72], [0, 0.52], [0.3, 0.72], [0.62, 0.92], [0.9, 1.0], [3, 1.0], [3, 3], [-3, 3]], 0.12), cream);
  p.view('side');
  p.gap([-1.74, 1.7], [-1.78, 1.0], [-1.72, 0.44], [-1.0, 0.44], [-0.88, 0.6], [-0.84, 1.0], [-0.84, 1.72]);
  p.gap([-0.78, 1.74], [-0.78, 0.42], [0.36, 0.42], [0.36, 1.74]);
  p.gap([0.36, 0.52], [1.9, 0.52]);
  for (let i = 0; i < 6; i++) p.line(curve([[1.42 + i * 0.045, 1.05], [1.42 + i * 0.045, 1.15]]), 0.014, GAP);
  sideWindows(k, [[[-1.66, -1.72], [-0.9, -0.9]], [[-0.72, -0.72], [0.3, 0.3]], [[0.42, 0.42], [1.3, 1.3]]], 0.17, CHROME, 0.84);
  endGlass(k, 0, 1.26, 1.72, 0.9, 'front', CHROME);
  endGlass(k, 1, 1.28, 1.7, 0.8, 'rear', CHROME);
  p.view('front');
  p.line(curve([[0, 1.24], [0, 1.74]]), 0.03, RUBBER);
  p.line(curve([[0, 1.24], [0, 1.74]]), 0.014, CHROME);
  // 앞 통풍 그릴
  const vent = shape([[-0.42, 1.07], [0.42, 1.07], [0.42, 1.15], [-0.42, 1.15]], 0.02);
  p.fill(vent, { c: '#0a0b0c', r: 0.5, h: 0 });
  horizontalBars(p, vent, 1.085, 1.15, 0.018, { ...cream, h: 0.8 }, 0.007);
  p.line(vent, 0.01, CHROME);
  for (const f of [1, -1]) {
    p.line(shape([[0.53 * f, 0.93], [0.67 * f, 0.93], [0.67 * f, 0.975], [0.53 * f, 0.975]], 0.015), 0.012, CHROME);
    p.fill(shape([[0.53 * f, 0.93], [0.67 * f, 0.93], [0.67 * f, 0.975], [0.53 * f, 0.975]], 0.015), { c: '#c56a14', r: 0.1, glow: 0.1 });
  }
  p.text('Cruiz', 0, 0.9, 0.13, { ...k.body, r: 0.2 }, 'italic 700', true);
  plate(k, 'front', 0.4, 0.4, 0.1);
  p.view('rear');
  p.gap([-0.62, 1.74], [-0.64, 1.02], [0.64, 1.02], [0.62, 1.74], [-0.62, 1.74]);
  p.gap([-0.52, 0.94], [-0.52, 0.56], [0.52, 0.56], [0.52, 0.94], [-0.52, 0.94]);
  for (const f of [1, -1]) {
    const lamp = shape([[0.64 * f, 0.68], [0.76 * f, 0.68], [0.76 * f, 0.93], [0.64 * f, 0.93]], 0.055);
    p.line(lamp, 0.028, CHROME);
    p.fill(lamp, { c: '#8a0d0a', r: 0.07, glow: 0.75 });
    p.clip(lamp, () => p.fill(shape([[0.5 * f, 0.86], [0.9 * f, 0.86], [0.9 * f, 1], [0.5 * f, 1]], 0), { c: '#c25c12', r: 0.07, glow: 0.1 }));
  }
  plate(k, 'rear', 0.75, 0.42, 0.1);
  p.view('rear').text('Cruiz', 0.32, 1.13, 0.075, CHROME, 'italic 700');

  roundLamp(k, out, 0.6, 0.74, 0.1);
  for (const end of [-1, 1] as const) {
    const path = both(outline(k, 0.5, end, 0.02, 0.05));
    out.add(rod(path, 0.028, 0.065, undefined, 14, 2.8), 'chrome');
    out.pair(() => block(0.05, 0.17, 0.05, 0.02).translate(0.44, 0.5, path[path.length >> 1].z + end * 0.03), 'chrome');
  }
  belt(k, out, 1.0, -1.72, 1.78, 0.008, 'chrome', 0.014);
  gutter(k, out, 'upper', 0.12, 0.88);
  handles(k, out, 0.93, [-0.96, -0.62], 'chrome');
  mirrors(k, out, -1.72, 'chrome', 1, true);
  wipers(k, out, 1.27, 0.56);
};

const STYLES: Record<CarSpec['id'], Style> = { classic, hatch, sports, suv, van };

export interface Exterior { body: THREE.BufferGeometry; wheel: THREE.BufferGeometry; material: THREE.MeshPhysicalMaterial; shell: Shell; lampY: number }

export function buildExterior(spec: CarSpec, glow: { value: number }): Exterior {
  const s = new Shell(spec.body, spec.cabin);
  const { b } = s;
  const paint: Finish = { c: spec.color, r: spec.metal ? 0.34 : 0.3, m: spec.metal };
  const p = new Paint(spec.length + 0.1, spec.width + 0.12, s.height + 0.03, paint, spec.upper ? { c: spec.upper, r: 0.3 } : paint);
  const parts = new Parts(p);

  // 차체 격자: 양 끝은 촘촘하게, 바퀴집 둘레는 원을 따라 나눈다
  const zs = new Set<number>();
  for (let i = 0; i <= 20; i++) {
    const e = (1 - Math.cos((i / 20) * (Math.PI / 2))) ** 1.6 * 0.55;
    zs.add(b.front + e); zs.add(b.rear - e);
  }
  for (const a of b.axles) for (let i = 0; i <= 28; i++) zs.add(a - Math.cos((i / 28) * Math.PI) * b.arch * (i === 0 || i === 28 ? 1.0005 : 1));
  for (let z = b.front + 0.55; z < b.rear - 0.55; z += 0.06) if (b.axles.every((a) => Math.abs(z - a) > b.arch + 0.02)) zs.add(z);
  const cols: number[] = [];
  for (let i = 0; i <= 18; i++) cols.push((i / 18) ** 1.35);
  for (let i = 1; i <= 16; i++) cols.push(1 + i / 16);
  const rows = [...zs].sort((x, y) => x - y).map((z) => {
    const right = cols.map((t) => s.bodyPoint(z, t));
    const half = [V(0, right[0].y, right[0].z), right[0].clone(), ...right];
    return [...half, ...half.slice(0, -1).reverse().map((v) => V(-v.x, v.y, v.z))];
  });
  const [c0, c1] = [spec.cabin.line[0][0], spec.cabin.line[spec.cabin.line.length - 1][0]];
  const cw = (b.width / 2) * spec.cabin.width;
  const inCabin = (c: THREE.Vector3): boolean => {
    const u = Math.abs(c.x) / cw;
    const wrap = 1 - (1 - Math.min(u, 1) ** s.c.bend) ** (1 / s.c.bend);
    return u < 0.94 && c.z > c0 + s.c.bow[0] * wrap + 0.13 && c.z < c1 - s.c.bow[1] * wrap - 0.13;
  };
  parts.sheet(rows, (n, c) => {
    if (n.y < -0.55) return 'under';
    // 캐빈에 덮이는 윗면은 만들지 않는다. 운전석에서 발밑이 보여야 한다.
    if (n.y > 0.5 && inCabin(c)) return null;
    const end = c.z < b.axles[0] - b.arch ? -n.z : c.z > b.axles[1] + b.arch ? n.z : 0;
    if (end > 0.32 && n.y < 0.82) return n.z < 0 ? 'front' : 'rear';
    return Math.abs(n.x) > 0.62 ? 'side' : n.y > 0.25 ? 'top' : 'under';
  });
  const cab = Array.from({ length: 101 }, (_, i) => {
    const right = cols.filter((_, j) => j < 1 || j > 2).map((t) => s.cabinPoint(i / 100, t));
    return [...right, ...right.slice(0, -1).reverse().map((v) => V(-v.x, v.y, v.z))];
  });
  const midZ = (c0 + c1) / 2;
  parts.sheet(cab, (n, c) => {
    const view = c.z < midZ ? spec.glassView[0] : spec.glassView[1];
    if (view !== 'top' && Math.abs(n.z) > 0.4 && n.y < 0.9) return view;
    if (Math.abs(n.x) > 0.62) return 'side';
    return 'top';
  });

  // 바퀴 사이를 막는 어두운 하부
  const inner = b.width - spec.wheel.width * 2 - 0.16;
  parts.add(new THREE.BoxGeometry(inner, 0.08, b.rear - b.front - 0.5).translate(0, b.bottom + 0.05, (b.front + b.rear) / 2), 'under');
  for (const a of b.axles) parts.add(new THREE.BoxGeometry(inner, 0.3, b.arch * 2).translate(0, b.bottom + 0.15, a), 'under');

  // 곡면 위의 점을 찾는 도구. 등화류와 몰딩이 면에 앉는 자리를 정한다.
  const probe = new THREE.Mesh(parts.build(), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const ray = new THREE.Raycaster();
  const hits: Lookup = (from, dir) => {
    ray.set(from, dir);
    const h = ray.intersectObject(probe)[0];
    return h ? { at: h.point, n: h.normal!.clone() } : { at: V(0, 0, 0), n: V(0, 1, 0) };
  };
  const kit: Kit = { p, s, spec, body: paint, hits };
  STYLES[spec.id](kit, parts);
  const lampY = { classic: 0.68, hatch: 0.72, sports: 0.64, suv: 0.95, van: 0.74 }[spec.id];
  probe.geometry.dispose();

  const wheel = new Parts(p);
  buildWheel(wheel, spec.wheel.r, spec.wheel.width, spec.wheel.rim, spec.wheel.style);
  return { body: parts.build(), wheel: wheel.build(), material: p.material(glow), shell: s, lampY };
}
