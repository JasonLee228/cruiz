import * as THREE from 'three';
import type { CarSpec } from './models';
import { CHROME, GAP, Paint, PLASTIC, RUBBER, circle, curve, mirror, shape, type Finish, type Pt, type View } from './paint';
import { Loft, Parts, Shell, block, rod, spline, type Frame } from './shell';
import { Sculpt } from './sculpt';
import type { Swatch } from './paint';
import { buildWheel } from './wheel';

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const HOUSING: Finish = { c: '#0a0b0d', r: 0.07 };

/** 그림 그리는 동안 쓰는 도구 묶음 */
interface Kit { p: Paint; s: Shell; spec: CarSpec; body: Finish; hits: Lookup; carved?: Sculpt }
/** 창 유리의 색과 진하기 */
const TINT = ['8,11,13', 0.68] as const;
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
    if (k.spec.clear) { p.cut(q, ...TINT); continue; }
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
  if (k.spec.clear) { p.cut(q, ...TINT); return; }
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
  const x = spec.width / 2 + (k.carved ? -0.09 : spec.clear ? -0.03 : 0.05);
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
  const foot = spec.clear ? k.hits(V(5, y - 0.07, z), V(-1, 0, 0)).at.x - 0.01 : x - 0.13;
  out.pair(() => rod([V(foot, y - 0.07, z), V(x + 0.01, y - 0.035, z)], 0.03, 0.014), 'plastic');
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
  well(k, out, 'front', [[0.41, 0.665], [0.6, 0.625], [0.83, 0.655], [0.86, 0.74], [0.66, 0.745], [0.41, 0.735]], { deep: 0.075, shrink: 0.03, wall: 'plastic', floor: 'gloss', edge: 'gloss', glass: ['190,205,215', 0.1] });
  for (const [x, y] of [[0.59, 0.69], [0.71, 0.702]]) projector(k, out, x, y, 0.027, 0.04);
  along(k, out, 'front', [[0.43, 0.677], [0.6, 0.642], [0.805, 0.668], [0.838, 0.725]], 0.018, 0.007, 0.007, 'drl');
  along(k, out, 'front', [[0.07, 0.686], [0.4, 0.686]], -0.002, 0.006, 0.004, 'drl');
  along(k, out, 'front', [[0.07, 0.726], [0.42, 0.726]], -0.003, 0.007, 0.006, 'caliper');
  along(k, out, 'front', [[0.42, 0.726], [0.64, 0.733]], 0.012, 0.006, 0.005, 'caliper');
  p.view('front');
  p.fill(circle(0, 0.7, 0.062), CHROME);
  p.fill(circle(0, 0.7, 0.053), HOUSING);
  p.text('C', 0, 0.698, 0.082, CHROME, '700', true);
  // 범퍼를 가득 채운 벌집 흡입구와 옆을 감싼 검은 테
  const lower: Pt[] = [[-0.68, 0.265], [0.68, 0.265], [0.77, 0.33], [0.72, 0.455], [0.5, 0.465], [-0.5, 0.465], [-0.72, 0.455], [-0.77, 0.33]];
  well(k, out, 'front', lower, { r: 0.03, deep: 0.13, shrink: 0.02, single: true });
  mesh3d(k, out, 'front', lower, 0.028, 1.35, 0.04, true);
  along(k, out, 'front', [[0.58, 0.495], [0.765, 0.484], [0.822, 0.34], [0.76, 0.245]], 0.002, 0.012, 0.013, 'gloss');
  // X자로 놓인 안개등 다섯 개
  for (const [dx, dy] of [[0, 0], [-0.062, 0.042], [0.062, 0.042], [-0.062, -0.042], [0.062, -0.042]]) {
    along(k, out, 'front', [[0.585 + dx, 0.36 + dy], [0.635 + dx, 0.36 + dy]], 0.03, 0.012, 0.015, 'drl');
  }
  plate3d(k, out, 'front', 0.505, 0.46, 0.11);
  // 뒤
  p.view('rear');
  p.gap([-0.7, 1.02], [-0.7, 0.72], [-0.64, 0.625], [0.64, 0.625], [0.7, 0.72], [0.7, 1.02]);
  p.gap([-1, 0.545], [1, 0.545]);
  p.fill(shape([[-0.84, 0.1], [0.84, 0.1], [0.84, 0.23], [0.74, 0.345], [0.5, 0.345], [0.42, 0.315], [-0.42, 0.315], [-0.5, 0.345], [-0.74, 0.345], [-0.84, 0.23]], 0.03), PLASTIC);
  for (const f of [1, -1]) {
    const m = (q: Pt[]): Pt[] => (f > 0 ? q : mirror(q));
    p.fill(shape(m([[0.47, 0.505], [0.74, 0.515], [0.74, 0.495], [0.47, 0.49]]), 0.006), { c: '#8a0c0a', r: 0.1, glow: 0.05 });
  }
  p.fill(circle(0, 0.86, 0.058), CHROME);
  p.fill(circle(0, 0.86, 0.049), HOUSING);
  p.text('C', 0, 0.858, 0.076, CHROME);
  p.text('CRUIZ', 0, 0.755, 0.045, CHROME);
  plate3d(k, out, 'rear', 0.435, 0.46, 0.11);
  // 후미등: 붉은 덮개 속에 빛나는 막대. 트렁크 문을 따라 둘로 나뉜다.
  const cover = { r: 0.014, deep: 0.06, shrink: 0.03, floor: 'gloss', edge: 'gloss', glass: ['80,5,6', 0.3] } as const;
  well(k, out, 'rear', [[0.4, 0.925], [0.645, 0.932], [0.645, 0.803], [0.62, 0.803], [0.47, 0.855]], cover);
  well(k, out, 'rear', [[0.658, 0.932], [0.79, 0.935], [0.83, 0.8], [0.658, 0.803]], cover);
  along(k, out, 'rear', [[0.45, 0.908], [0.63, 0.912]], 0.018, 0.008, 0.009, 'tail');
  along(k, out, 'rear', [[0.53, 0.865], [0.63, 0.85]], 0.018, 0.008, 0.009, 'tail');
  along(k, out, 'rear', [[0.675, 0.912], [0.775, 0.912], [0.8, 0.826], [0.675, 0.826]], 0.018, 0.008, 0.009, 'tail');
  calipers(k, out, 'caliper');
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

/** 겉면 좌표(줄 u, 칸 v)로 자리를 잡는 조각과 선. 둥근 모서리를 돌아도 면에 붙는다. 좌우 한 쌍. */
function patch(c: Sculpt, out: Parts, [u0, u1]: Pt, [v0, v1]: Pt, lift: number, kind: Swatch): void {
  const [nu, nv] = [Math.ceil((u1 - u0) * 7), Math.max(3, Math.ceil((v1 - v0) * 6))];
  out.pair(() => {
    const pts: THREE.Vector3[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      const edge = i === 0 || i === nu || j === 0 || j === nv;
      pts.push(c.lifted(THREE.MathUtils.lerp(u0, u1, i / nu), THREE.MathUtils.lerp(v0, v1, j / nv), edge ? -0.004 : lift));
      if (i < nu && j < nv) { const a = i * (nv + 1) + j; idx.push(a, a + 1, a + nv + 1, a + 1, a + nv + 2, a + nv + 1); }
    }
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }, kind);
}
function trace(c: Sculpt, out: Parts, uv: Pt[], lift: number, a: number, b: number, kind: Swatch): void {
  const path = uv.flatMap((q, i) => (i === 0 ? [q] : Array.from({ length: 8 }, (_, j): Pt => [0, 1].map((x) => THREE.MathUtils.lerp(uv[i - 1][x], q[x], (j + 1) / 8)) as Pt)));
  out.pair(() => rod(path.map(([u, v]) => c.lifted(u, v, lift)), a, b, c.normal(...path[path.length >> 1]), 8, 3), kind);
}
/** 옆에서 본 모양대로 자른 판. x에서 바깥으로 thick만큼 두껍다. 좌우 한 쌍. */
function blade(out: Parts, pts: Pt[], x: number, thick: number, kind: Swatch): void {
  const outline = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-z, y)));
  out.pair(() => new THREE.ExtrudeGeometry(outline, { depth: thick, bevelEnabled: true, bevelSize: 0.005, bevelThickness: 0.005, bevelSegments: 2 }).rotateY(Math.PI / 2).translate(x, 0, 0), kind);
}

/** 앞 펜더에 누운 둥근 눈: 면을 따라 뚫고, 어두운 그릇 속에 렌즈와 네 점 등을 넣은 뒤 유리로 덮는다 */
function roundEye(k: Kit, out: Parts, [x, y]: Pt, r: number): void {
  const at = onFace(k, 'front', [x, y]);
  const n = onFace(k, 'front', [x + 0.05, y]).sub(onFace(k, 'front', [x - 0.05, y])).cross(onFace(k, 'front', [x, y + 0.04]).sub(onFace(k, 'front', [x, y - 0.04]))).normalize();
  if (n.z > 0) n.negate();
  const e1 = V(1, 0, 0).addScaledVector(n, -n.x).normalize();
  const e2 = n.clone().cross(e1);
  const flat = (a: number, d: number): THREE.Vector3 => at.clone().addScaledVector(e1, Math.cos(a) * d).addScaledVector(e2, Math.sin(a) * d * 1.18);
  // 겉면이 휘어 내려간 만큼 속도 따라 내려가야 밖으로 비어져 나오지 않는다
  const sag = (a: number, d: number): number => { const q = flat(a, r); return Math.max(0, q.sub(onFace(k, 'front', [q.x, q.y])).dot(n)) * (d / r) ** 2; };
  const spot = (a: number, d: number, deep: number): THREE.Vector3 => flat(a, d).addScaledVector(n, -deep - sag(a, d));
  const N = 40;
  const angle = (i: number): number => (i / N) * Math.PI * 2;
  const edge = Array.from({ length: N }, (_, i): Pt => { const q = flat(angle(i), r); return [q.x, q.y]; });
  k.p.view('front');
  for (const q of [edge, mirror(edge)]) { k.p.line(shape(q, 0), 0.008, GAP); k.p.cut(shape(q, 0), '190,205,215', 0.08); }
  const rings = (list: (Pt | null)[]): (() => THREE.BufferGeometry) => () => {
    const pts = list.flatMap((q) => Array.from({ length: N + 1 }, (_, i) => (q ? spot(angle(i), ...q) : onFace(k, 'front', edge[i % N], -0.001))));
    const idx: number[] = [];
    for (let m = 0; m + 1 < list.length; m++) for (let i = 0; i < N; i++) { const o = m * (N + 1) + i; idx.push(o, o + 1, o + N + 1, o + 1, o + N + 2, o + N + 1); }
    return facing(new THREE.BufferGeometry().setFromPoints(pts), idx, () => n);
  };
  out.pair(rings([null, [r * 0.97, 0.022], [r * 0.9, 0.03]]), 'gloss');
  out.pair(rings([[r * 0.9, 0.03], [r * 0.86, 0.027], [r * 0.84, 0.034]]), 'chrome');
  out.pair(rings([[r * 0.84, 0.034], [r * 0.7, 0.062], [r * 0.45, 0.075], [0.0001, 0.078]]), 'plastic');
  out.pair(rings([[r * 0.44, 0.075], [r * 0.42, 0.04], [r * 0.38, 0.034], [r * 0.34, 0.038]]), 'gunmetal');
  out.pair(rings([[r * 0.34, 0.038], [r * 0.28, 0.03], [r * 0.16, 0.024], [0.0001, 0.022]]), 'mirror');
  for (const a of [0.25, 0.75, 1.25, 1.75]) out.pair(() => rod([-0.2, 0, 0.2].map((d) => spot(a * Math.PI + d, r * 0.62, 0.036)), 0.0085, 0.006, n, 8, 3), 'drl');
}

/** 992 세대 911 GT3 RS 오마주: 둥근 눈, 보닛의 두 콧구멍, 넓은 뒤 펜더, 백조 목 기둥에 매달린 큰 날개, 하나로 이어진 후미등 */
const sports: Style = (k, out) => {
  const { p, spec } = k;
  const c = k.carved!;
  const BLACK: Finish = { c: '#101113', r: 0.5 };
  const { arch, axles, wheelR } = spec.body;

  // 바퀴집 안쪽 벽은 문턱 아래로 내려오지 않는다
  const above = (g: THREE.BufferGeometry): THREE.BufferGeometry => { const q = g.attributes.position; for (let i = 0; i < q.count; i++) q.setY(i, Math.max(q.getY(i), 0.17)); return g; };
  // 앞뒤 아래의 검은 면은 옆으로도 조금 돌아온다
  sill(k, 0.235, BLACK);
  // 옆: 바퀴집, 창, 문틈, 흡입구, 붉은 띠
  p.view('side');
  p.fill(shape([[-2.5, 0.1], [-1.985, 0.1], [-2.0, 0.34], [-2.5, 0.38]], 0), BLACK);
  p.fill(shape([[2.5, 0.1], [2.06, 0.1], [2.1, 0.3], [2.13, 0.44], [2.5, 0.44]], 0), BLACK);
  p.fill(shape([[-0.66, 0.285], [0.74, 0.285], [0.74, 0.375], [-0.7, 0.375]], 0.004), { c: '#b3141c', r: 0.35 });
  p.gap([-0.55, 0.89], [-0.68, 0.84], [-0.745, 0.72], [-0.74, 0.45], [-0.7, 0.245], [0.17, 0.235], [0.33, 0.33], [0.47, 0.54], [0.53, 0.72], [0.5, 0.9]);
  const front: Pt[] = [[-0.53, 0.905], [-0.44, 0.985], [-0.3, 1.075], [-0.14, 1.145], [0.02, 1.182], [0.2, 1.193], [0.44, 1.178], [0.41, 0.91]];
  const rear: Pt[] = [[0.455, 0.912], [0.485, 1.172], [0.68, 1.135], [0.9, 1.065], [1.06, 0.99], [1.09, 0.958], [1.05, 0.938], [0.85, 0.925]];
  for (const q of [front, rear]) p.line(shape(q, 0.03), 0.046, { c: '#0b0c0d', r: 0.3 });
  p.fill(shape([front[7], front[6], rear[1], rear[0]], 0), { c: '#0b0c0d', r: 0.3 });
  for (const q of [front, rear]) p.cut(shape(q, 0.03), ...TINT);
  for (const a of axles) {
    p.cut(circle(a, wheelR, arch));
    out.pair(() => {
      const rim = (x: number): THREE.Vector3[] => Array.from({ length: 33 }, (_, i) => { const f = -0.45 + (i / 32) * (Math.PI + 0.9); return V(x, wheelR + Math.sin(f) * (arch + 0.01), a - Math.cos(f) * (arch + 0.01)); });
      const idx = Array.from({ length: 32 }, (_, i) => [i, i + 1, i + 33, i + 1, i + 34, i + 33]).flat();
      return facing(new THREE.BufferGeometry().setFromPoints([...rim(0.57), ...rim(0.93)]), idx, (v) => V(0, wheelR - v.y, a - v.z));
    }, 'under');
    out.pair(() => above(new THREE.CircleGeometry(arch + 0.01, 32).rotateY(Math.PI / 2).translate(0.57, wheelR, a)), 'under');
    out.pair(() => rod(Array.from({ length: 33 }, (_, i) => {
      const f = -0.45 + (i / 32) * (Math.PI + 0.9);
      const q = onFace(k, 'side', [a - Math.cos(f) * (arch + 0.004), Math.max(0.17, wheelR + Math.sin(f) * (arch + 0.004))], 0.004);
      return q;
    }), 0.012, 0.011, V(1, 0, 0), 8, 2.6), 'paint');
  }
  well(k, out, 'side', [[0.71, 0.795], [0.85, 0.82], [0.885, 0.785], [0.8, 0.66], [0.745, 0.565], [0.69, 0.55], [0.665, 0.59]], { r: 0.03, deep: 0.09, shrink: 0.1, wall: 'plastic', floor: 'under', edge: 'plastic' });
  // 띠 위의 글자. 양쪽에서 바로 읽히도록 따로 쓴다
  const letters: Pt[][] = [
    [[0.8, 0.82], [0.62, 1], [0.2, 1], [0, 0.8], [0, 0.2], [0.2, 0], [0.62, 0], [0.8, 0.18]],
    [[1.1, 0], [1.1, 1], [1.7, 1], [1.88, 0.85], [1.88, 0.62], [1.7, 0.48], [1.1, 0.48]], [[1.5, 0.48], [1.92, 0]],
    [[2.2, 1], [2.2, 0.2], [2.4, 0], [2.8, 0], [3, 0.2], [3, 1]], [[3.35, 0], [3.35, 1]],
    [[3.7, 1], [4.45, 1], [3.7, 0], [4.5, 0]],
  ];
  for (const f of [1, -1]) for (const line of letters) {
    const path = line.flatMap((q, i): Pt[] => (i === 0 ? [q] : [0.25, 0.5, 0.75, 1].map((t): Pt => [THREE.MathUtils.lerp(line[i - 1][0], q[0], t), THREE.MathUtils.lerp(line[i - 1][1], q[1], t)])));
    out.add(rod(path.map(([a, b]) => { const q = onFace(k, 'side', [0.02 - f * ((a - 2.25) * 0.155 + (b - 0.5) * 0.05), 0.26 + b * 0.14], -0.001); return V(q.x * f, q.y, q.z); }), 0.0095, 0.003, V(f, 0, 0), 6, 3), 'white');
  }

  // 위: 앞유리, 뒷유리, 엔진 덮개, 콧구멍
  p.view('top');
  const screen: Pt[] = [[-0.885, -0.1], [-0.88, 0.2], [-0.84, 0.4], [-0.75, 0.56], [-0.63, 0.648], [-0.5, 0.625], [-0.33, 0.575], [-0.2, 0.525], [-0.16, 0.44], [-0.185, 0.2], [-0.19, -0.1]];
  const rearGlass: Pt[] = [[0.82, -0.1], [0.83, 0.3], [0.88, 0.43], [1.0, 0.455], [1.2, 0.435], [1.42, 0.38], [1.46, 0.3], [1.47, -0.1]];
  for (const q of [screen, rearGlass]) { p.line(shape(q, 0.03), 0.04, { c: '#0b0c0d', r: 0.3 }); p.cut(shape(q, 0.03), ...TINT); }
  p.fill(shape([[1.48, -0.1], [1.48, 0.38], [1.84, 0.36], [1.9, 0.28], [1.92, -0.1]], 0.03), BLACK);
  for (let x = 0.04; x < 0.36; x += 0.045) p.line(curve([[1.52, x], [1.86, x * 0.9]]), 0.016, { c: '#020203', r: 0.8, h: 0.1 });
  const nostril: Pt[] = [[-1.66, 0.09], [-1.6, 0.345], [-1.42, 0.385], [-1.2, 0.12], [-1.2, 0.09]];
  well(k, out, 'top', nostril, { r: 0.015, deep: 0.1, shrink: 0.05, wall: 'plastic', floor: 'under', edge: 'plastic' });
  out.pair(() => rod([[-1.68, 0.004], [-1.55, -0.022], [-1.35, -0.022], [-1.17, 0.002]].map(([z, d]) => onFace(k, 'top', [z, 0.08], d)), 0.012, 0.011, undefined, 8, 3), 'plastic');
  for (const t of [0.35, 0.65]) out.pair(() => rod([0, 1].map((e) => onFace(k, 'top', [THREE.MathUtils.lerp(-1.62, -1.26, t) + e * 0.02, e ? 0.36 - t * 0.12 : 0.1], 0.03)), 0.03, 0.004, V(0, 1, 0.8).normalize(), 8, 3), 'plastic');
  // 보닛 틈, 펜더 위 통풍구, 뒤 범퍼 틈
  trace(c, out, [[7, 7.2], [5, 7.2], [3, 7.15], [2, 7.15], [1, 7.25], [0, 7.35]], -0.001, 0.004, 0.003, 'under');
  trace(c, out, [[14.2, 4.25], [15.5, 4.25], [18.1, 4.25]], -0.001, 0.004, 0.003, 'under');
  patch(c, out, [5.7, 6.95], [4.7, 5.8], 0.004, 'plastic');
  for (const u of [5.95, 6.25, 6.55, 6.8]) trace(c, out, [[u, 4.8], [u - 0.1, 5.7]], 0.01, 0.02, 0.004, 'gloss');

  // 앞: 둥근 눈 속에 렌즈와 네 점 등
  roundEye(k, out, EYE, 0.128);
  // 넓은 흡입구와 양옆 검은 면, 그 위의 가는 주간등
  p.view('front');
  p.fill(shape([[-0.8, 0.1], [0.8, 0.1], [0.755, 0.33], [0.72, 0.375], [0.45, 0.4], [0.3, 0.375], [-0.3, 0.375], [-0.45, 0.4], [-0.72, 0.375], [-0.755, 0.33]], 0.01), BLACK);
  const mouth: Pt[] = [[-0.46, 0.215], [0.46, 0.215], [0.43, 0.345], [-0.43, 0.345]];
  well(k, out, 'front', mouth, { r: 0.02, deep: 0.16, shrink: 0.03, floor: 'under', edge: 'plastic', single: true });
  mesh3d(k, out, 'front', mouth, 0.02, 1, 0.07, true);
  for (const f of [1, -1]) p.view('front').fill(shape(([[0.52, 0.225], [0.705, 0.235], [0.69, 0.33], [0.54, 0.345]] as Pt[]).map(([x, y]): Pt => [x * f, y]), 0.015), { c: '#020203', r: 0.9 });
  for (const y of [0.262, 0.302]) along(k, out, 'front', [[0.535, y], [0.69, y + 0.004]], 0, 0.012, 0.004, 'plastic');
  along(k, out, 'front', [[0.5, 0.398], [0.735, 0.383]], 0, 0.008, 0.009, 'drl');
  p.view('front').fill(circle(0, 0.555, 0.03), CHROME);
  p.fill(circle(0, 0.555, 0.025), { c: '#15161a', r: 0.3 });
  p.text('C', 0, 0.555, 0.036, CHROME, '700', true);

  // 뒤: 이어진 빛줄기, 검은 범퍼, 가운데 두 머플러
  patch(c, out, [14.75, 18.1], [4.72, 5.2], 0.005, 'plastic');
  patch(c, out, [14.7, 16.5], [4.5, 4.76], 0.005, 'gloss');
  trace(c, out, [[14.85, 5.05], [16, 5.06], [18.05, 5.08]], 0.009, 0.009, 0.007, 'tail');
  trace(c, out, [[14.95, 4.64], [15.6, 4.64], [16.3, 4.66]], 0.008, 0.005, 0.005, 'red');
  for (let u = 16.4; u < 18; u += 0.16) trace(c, out, [[u, 4.76], [u, 4.98]], 0.008, 0.005, 0.004, 'under');
  p.view('rear');
  p.text('CRUIZ', 0, 0.64, 0.045, { c: '#a3141b', r: 0.35 });
  p.fill(shape([[-0.8, 0.1], [0.8, 0.1], [0.74, 0.3], [0.68, 0.44], [0.36, 0.47], [0.33, 0.575], [-0.33, 0.575], [-0.36, 0.47], [-0.68, 0.44], [-0.74, 0.3]], 0.02), BLACK);
  along(k, out, 'rear', [[0.44, 0.405], [0.66, 0.39]], -0.002, 0.014, 0.008, 'red');
  plate3d(k, out, 'rear', 0.5, 0.5, 0.11);
  well(k, out, 'rear', [[-0.2, 0.225], [0.2, 0.225], [0.17, 0.375], [-0.17, 0.375]], { r: 0.03, deep: 0.16, shrink: 0.04, floor: 'under', edge: 'gloss', wall: 'plastic', single: true });
  for (const x of [-0.068, 0.068]) pipe(out, x, 0.3, 2.285, 0.054);
  for (const x of [0.3, 0.43, 0.56]) blade(out, [[1.98, 0.2], [2.24 - x * 0.18, 0.15], [2.27 - x * 0.18, 0.3], [2.05, 0.3]], x, 0.006, 'plastic');

  // 바퀴 앞뒤의 검은 날과 옆치마, 앞 스플리터
  blade(out, [[-0.88, 0.16], [-0.68, 0.16], [-0.73, 0.4], [-0.79, 0.56], [-0.9, 0.57], [-0.86, 0.4]], 0.895, 0.045, 'plastic');
  blade(out, [[-1.86, 0.15], [-1.655, 0.15], [-1.665, 0.45], [-1.63, 0.57], [-1.72, 0.55], [-1.77, 0.4]], 0.85, 0.055, 'plastic');
  blade(out, [[1.575, 0.17], [1.72, 0.17], [1.76, 0.4], [1.68, 0.6], [1.52, 0.62], [1.59, 0.46]], 0.895, 0.045, 'plastic');
  out.pair(() => rod([V(0.9, 0.165, -0.86), V(0.925, 0.165, -0.3), V(0.925, 0.165, 0.5), V(0.9, 0.165, 0.8)], 0.05, 0.016, undefined, 10, 3), 'plastic');
  out.add(rod(both(outline(k, 0.17, -1, 0.05, 0)).map((v) => V(v.x, 0.148, v.z)), 0.06, 0.009, undefined, 10), 'plastic');
  calipers(k, out, 'yellow');

  // 트렁크 끝의 오리 꼬리, 지붕 핀
  const tail = Array.from({ length: 13 }, (_, i) => c.lifted(15 + (i / 12) * 3, 6.95, 0.012 - 0.045 * (1 - i / 12) ** 3));
  out.add(rod(both([...tail].reverse()), 0.085, 0.015, V(0, 1, -0.12).normalize(), 12), 'paint');
  out.pair(() => rod([[0.36, 0], [0.42, 0.02], [0.7, 0.03], [0.8, 0.028], [0.83, 0]].map(([z, h]) => onFace(k, 'top', [z, 0.46], -h * 0.7)), 0.008, 0.026, undefined, 8, 3), 'plastic');
  // 큰 날개: 두 장의 날, 끝판, 위에서 매다는 기둥
  const spar = (z: number, y: number, chord: number, thick: number, tilt: number): void => {
    out.add(rod(Array.from({ length: 13 }, (_, i) => { const x = -0.9 + 0.15 * i; return V(x, y - 0.012 * (1 - (x / 0.9) ** 2), z); }), chord, thick, V(0, 1, -tilt).normalize(), 16), 'plastic');
  };
  spar(1.93, 1.235, 0.17, 0.018, 0.1);
  spar(2.13, 1.292, 0.075, 0.009, 0.32);
  blade(out, [[1.73, 1.16], [1.95, 1.145], [2.08, 1.17], [2.235, 1.29], [2.235, 1.34], [2.0, 1.325], [1.75, 1.285]], 0.9, 0.012, 'plastic');
  out.pair(() => rod([V(0.34, 0.9, 1.72), V(0.34, 1.05, 1.67), V(0.34, 1.2, 1.67), V(0.34, 1.285, 1.74), V(0.34, 1.29, 1.85), V(0.34, 1.25, 1.95)], 0.042, 0.009, V(1, 0, 0), 10, 4), 'plastic');
  out.pair(() => rod([V(0.34, 0.9, 1.86), V(0.34, 1.05, 1.76), V(0.34, 1.18, 1.7)], 0.02, 0.008, V(1, 0, 0), 8, 4), 'plastic');

  handles(k, out, 0.71, [0.36], 'paint');
  mirrors(k, out, -0.42, 'paint', 0.88);
  wipers(k, out, 0.93, 0.5);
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

/**
 * 차체 면 위의 점 찾기. 앞뒤·옆으로 곧게 쏘는 물음이 대부분이라, 삼각형을 4cm 칸에 나눠 담아
 * 그 칸만 본다. 촘촘한 차를 통째로 훑으면 한 대를 만드는 데 몇 초가 걸린다.
 */
function lookup(g: THREE.BufferGeometry): Lookup {
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const ray = new THREE.Raycaster();
  const p = g.attributes.position;
  const at = (i: number): THREE.Vector3 => new THREE.Vector3().fromBufferAttribute(p, g.index!.getX(i));
  const CELL = 0.04;
  const grid = (axis: 'x' | 'y' | 'z'): Map<string, number[]> => {
    const cells = new Map<string, number[]>();
    const u = axis === 'z' ? 'x' : 'z';
    const w = axis === 'y' ? 'x' : 'y';
    for (let t = 0; t < g.index!.count; t += 3) {
      const [a, b, c] = [at(t), at(t + 1), at(t + 2)];
      const lo = [Math.min(a[u], b[u], c[u]), Math.min(a[w], b[w], c[w])].map((v) => Math.floor(v / CELL));
      const hi = [Math.max(a[u], b[u], c[u]), Math.max(a[w], b[w], c[w])].map((v) => Math.floor(v / CELL));
      for (let i = lo[0]; i <= hi[0]; i++) for (let j = lo[1]; j <= hi[1]; j++) {
        const key = `${i},${j}`;
        const list = cells.get(key);
        if (list) list.push(t); else cells.set(key, [t]);
      }
    }
    return cells;
  };
  const grids: Partial<Record<'x' | 'y' | 'z', Map<string, number[]>>> = {};
  const line = new THREE.Ray();
  const hit = new THREE.Vector3();
  return (from, dir) => {
    const axis = Math.abs(dir.z) === 1 ? 'z' : Math.abs(dir.x) === 1 ? 'x' : Math.abs(dir.y) === 1 ? 'y' : null;
    if (!axis) {
      ray.set(from, dir);
      const h = ray.intersectObject(mesh)[0];
      return h ? { at: h.point, n: h.normal!.clone() } : { at: V(0, 0, 0), n: V(0, 1, 0) };
    }
    const cells = (grids[axis] ??= grid(axis));
    line.set(from, dir);
    let best = Infinity;
    const found = { at: V(0, 0, 0), n: V(0, 1, 0) };
    for (const t of cells.get(`${Math.floor((axis === 'z' ? from.x : from.z) / CELL)},${Math.floor((axis === 'y' ? from.x : from.y) / CELL)}`) ?? []) {
      const [a, b, c] = [at(t), at(t + 1), at(t + 2)];
      if (!line.intersectTriangle(a, b, c, false, hit)) continue;
      const d = hit.distanceTo(from);
      if (d >= best) continue;
      best = d;
      found.at.copy(hit);
      found.n.copy(b.sub(a).cross(c.sub(a)).normalize());
    }
    return found;
  };
}

type Face = 'front' | 'rear' | 'side' | 'top';
/** 앞·뒤·옆에서 본 좌표 [가로, 높이], 위에서 본 좌표 [z, x]를 차체 면 위의 점으로 옮긴다. deep만큼 안으로 들어간다. */
function onFace(k: Kit, face: Face, [u, y]: Pt, deep = 0): THREE.Vector3 {
  if (face === 'side') return k.hits(V(5, y, u), V(-1, 0, 0)).at.add(V(-deep, 0, 0));
  if (face === 'top') return k.hits(V(y, 5, u), V(0, -1, 0)).at.add(V(0, -deep, 0));
  const e = face === 'front' ? 1 : -1;
  return k.hits(V(u, y, -5 * e), V(0, 0, e)).at.add(V(0, 0, deep * e));
}

/** 모서리를 둥글린 다각형의 둘레를 촘촘한 점으로 */
function outlineOf(pts: Pt[], r: number, gap = 0.02): Pt[] {
  const o: Pt[] = [];
  const n = pts.length;
  pts.forEach((b, i) => {
    const [a, c] = [pts[(i + n - 1) % n], pts[(i + 1) % n]];
    const toward = (q: Pt): Pt => { const d = Math.hypot(q[0] - b[0], q[1] - b[1]); const f = Math.min(r / d, 0.45); return [b[0] + (q[0] - b[0]) * f, b[1] + (q[1] - b[1]) * f]; };
    const [s, e] = [toward(a), toward(c)];
    for (let j = 0; j <= 5; j++) { const t = j / 5; o.push([0, 1].map((x) => (1 - t) ** 2 * s[x] + 2 * t * (1 - t) * b[x] + t * t * e[x]) as Pt); }
    const next = pts[(i + 1) % n];
    const d = Math.hypot(b[0] - next[0], b[1] - next[1]);
    const f = Math.min(r / d, 0.45);
    const s2: Pt = [next[0] + (b[0] - next[0]) * f, next[1] + (b[1] - next[1]) * f];
    const m = Math.floor(Math.hypot(s2[0] - e[0], s2[1] - e[1]) / gap);
    for (let j = 1; j < m; j++) o.push([e[0] + ((s2[0] - e[0]) * j) / m, e[1] + ((s2[1] - e[1]) * j) / m]);
  });
  return o;
}

/** 차체에 구멍을 뚫고 안쪽 벽과 바닥을 만든다. glass를 주면 그 위를 유리로 덮는다. 좌우 한 쌍. */
function well(k: Kit, out: Parts, face: Face, pts: Pt[], o: { r?: number; deep: number; shrink?: number; wall?: Swatch; floor?: Swatch; glass?: readonly [string, number]; edge?: Swatch; single?: boolean }): void {
  const ring = outlineOf(pts, o.r ?? 0.02);
  k.p.view(face);
  for (const q of face === 'side' || face === 'top' || o.single ? [ring] : [ring, mirror(ring)]) k.p.cut(shape(q, 0), o.glass?.[0], o.glass?.[1]);
  const mid: Pt = [0, 1].map((x) => ring.reduce((a, q) => a + q[x], 0) / ring.length) as Pt;
  const n = ring.length;
  const add = (g: () => THREE.BufferGeometry, s: Swatch): void => void (o.single ? out.add(g(), s) : out.pair(g, s));
  const strip = (d0: number, d1: number, k0: number, k1: number): THREE.BufferGeometry => {
    const at = (i: number, d: number, s: number): THREE.Vector3 => {
      const q = ring[i % n];
      const v = onFace(k, face, q, d);
      if (face === 'side' || face === 'top') v.z += (mid[0] - q[0]) * s; else v.x += (mid[0] - q[0]) * s;
      if (face === 'top') v.x += (mid[1] - q[1]) * s; else v.y += (mid[1] - q[1]) * s;
      return v;
    };
    const g = new THREE.BufferGeometry().setFromPoints([...Array.from({ length: n + 1 }, (_, i) => at(i, d0, k0)), ...Array.from({ length: n + 1 }, (_, i) => at(i, d1, k1))]);
    const c = onFace(k, face, mid, (d0 + d1) / 2);
    const idx: number[] = [];
    for (let i = 0; i < n; i++) idx.push(i, i + 1, i + n + 1, i + 1, i + n + 2, i + n + 1);
    return facing(g, idx, (v) => c.clone().sub(v));
  };
  const s1 = o.shrink ?? 0.08;
  add(() => strip(-0.001, 0.014, 0, 0.01), o.edge ?? 'paint');
  add(() => strip(0.014, o.deep, 0.01, s1), o.wall ?? 'under');
  if (o.floor) add(() => strip(o.deep, o.deep + 0.005, s1, 1), o.floor);
}

/** 삼각형들이 want 쪽을 보도록 감는 방향을 맞춘다 */
function facing(g: THREE.BufferGeometry, idx: number[], want: (v: THREE.Vector3) => THREE.Vector3): THREE.BufferGeometry {
  g.setIndex(idx);
  g.computeVertexNormals();
  const [p, n] = [g.attributes.position, g.attributes.normal];
  let sum = 0;
  for (let i = 0; i < p.count; i++) sum += Math.sign(V(n.getX(i), n.getY(i), n.getZ(i)).dot(want(new THREE.Vector3().fromBufferAttribute(p, i))));
  if (sum >= 0) return g;
  for (let i = 0; i < idx.length; i += 3) [idx[i], idx[i + 1]] = [idx[i + 1], idx[i]];
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const inside = (q: Pt, poly: Pt[]): boolean => poly.reduce((c, a, i) => {
  const b = poly[(i + 1) % poly.length];
  return a[1] > q[1] !== b[1] > q[1] && q[0] < ((b[0] - a[0]) * (q[1] - a[1])) / (b[1] - a[1]) + a[0] ? !c : c;
}, false);

/** 구멍 안에 놓는 진짜 벌집 망. 육각형 변마다 얇은 막대를 세운다. */
function mesh3d(k: Kit, out: Parts, face: Face, poly: Pt[], s: number, wide: number, deep: number, single = false): void {
  const [xs, ys] = [poly.map((q) => q[0]), poly.map((q) => q[1])];
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const done = new Set<string>();
  const dy = s * Math.sqrt(3);
  for (let i = 0; x0 + i * s * 1.5 * wide < x1 + s * 2 * wide; i++) for (let y = y0 + (i % 2) * dy * 0.5; y < y1 + dy; y += dy) {
    const hex = Array.from({ length: 6 }, (_, j): Pt => [x0 + i * s * 1.5 * wide + s * wide * Math.cos((j * Math.PI) / 3), y + s * Math.sin((j * Math.PI) / 3)]);
    hex.forEach((a, j) => {
      const b = hex[(j + 1) % 6];
      const m: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const key = m.map((v) => v.toFixed(3)).join();
      if (done.has(key) || !inside(m, poly)) return;
      done.add(key);
      const bar = (): THREE.BufferGeometry => {
        const [p, q] = [onFace(k, face, a, deep), onFace(k, face, b, deep)];
        const lost = p.lengthSq() === 0 || q.lengthSq() === 0;
        const len = p.distanceTo(q);
        const g = new THREE.BoxGeometry(0.007, 0.024, lost ? 0 : len + 0.004);
        return g.applyMatrix4(new THREE.Matrix4().lookAt(q, p, V(0, 0, 1))).translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
      };
      if (single) out.add(bar(), 'plastic'); else out.pair(bar, 'plastic');
    });
  }
}

/** 면을 따라 놓는 막대 (주간등, 그릴 살). 좌우 한 쌍. */
function along(k: Kit, out: Parts, face: Face, pts: Pt[], deep: number, a: number, b: number, kind: Swatch): void {
  const path = (): THREE.Vector3[] => pts.flatMap((q, i) => (i === 0 ? [q] : [1, 2, 3, 4].map((j): Pt => [THREE.MathUtils.lerp(pts[i - 1][0], q[0], j / 4), THREE.MathUtils.lerp(pts[i - 1][1], q[1], j / 4)]))).map((q) => onFace(k, face, q, deep));
  out.pair(() => rod(path(), a, b, undefined, 8, 3), kind);
}

/** 전조등 속 렌즈 알: 검은 통, 크롬 테, 볼록한 유리알 */
function projector(k: Kit, out: Parts, x: number, y: number, r: number, deep: number): void {
  const at = (pts: Pt[]): THREE.BufferGeometry => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 28).rotateX(-Math.PI / 2).translate(...onFace(k, 'front', [x, y], deep).toArray());
  out.pair(() => at([[r * 1.35, -0.04], [r * 1.35, 0.004], [r * 1.2, 0.012], [r * 1.08, 0.006]]), 'gunmetal');
  out.pair(() => at([[r * 1.08, 0.006], [r, 0.001]]), 'chrome');
  out.pair(() => at([[r, 0], [r * 0.85, 0.011], [r * 0.5, 0.019], [0, 0.022]]), 'mirror');
}

/** 따로 세운 번호판 */
function plate3d(k: Kit, out: Parts, view: 'front' | 'rear', y: number, w: number, h: number): void {
  plate(k, view, y, w, h);
  const e = view === 'front' ? -1 : 1;
  const z = onFace(k, view, [0, y]).z + e * 0.018;
  out.add(block(w + 0.024, h + 0.024, 0.02, 0.005).translate(0, y, z - e * 0.011), 'plastic');
  // 그림에서 번호판 자리를 그대로 가져온다
  const [a, b] = [w / 2 + 0.008, h / 2 + 0.008];
  out.sheet([-a, a].map((x) => [y - b * e * -1, y + b * e * -1].map((v) => V(x, v, z))), () => view);
}

/** 바깥에서 유리 너머로 보이는 실내: 대시보드, 핸들, 앞뒤 좌석. 운전석 뷰에서는 숨긴다. */
function seats(k: Kit): THREE.BufferGeometry {
  const { s, spec } = k;
  const out = new Parts(k.p);
  const w = (s.b.width / 2) * s.c.width - 0.08;
  const z0 = spec.cabin.line[0][0];
  const eye = spec.width * 0.2;
  const y = s.belt(spec.seatZ) - (k.carved ? 0.075 : 0);
  out.add(block(w * 2, 0.2, spec.seatZ - 0.66 - z0 - 0.1, 0.05, 4).translate(0, y - 0.09, (z0 + 0.1 + spec.seatZ - 0.66) / 2), 'plastic');
  out.add(new THREE.TorusGeometry(0.175, 0.015, 10, 32).rotateX(-0.45).translate(-eye, y + 0.02, spec.seatZ - 0.5), 'plastic');
  for (const x of [-eye, eye]) {
    out.add(block(0.5, 0.62, 0.13, 0.06, 4).rotateX(-0.2).translate(x, y - 0.12, spec.seatZ + 0.34), 'seat');
    out.add(block(0.27, 0.19, 0.1, 0.045, 4).rotateX(-0.15).translate(x, y + 0.27, spec.seatZ + 0.42), 'seat');
    out.add(block(0.5, 0.16, 0.5, 0.06, 4).translate(x, y - 0.44, spec.seatZ + 0.05), 'seat');
  }
  if (k.carved) {
    // 뒷자리 대신 롤케이지
    const top = (z: number): number => s.roof(z) - 0.07;
    const z = spec.seatZ + 0.52;
    out.add(rod([V(-0.56, y - 0.2, z), V(-0.5, top(z) - 0.2, z), V(-0.38, top(z) - 0.05, z), V(0.38, top(z) - 0.05, z), V(0.5, top(z) - 0.2, z), V(0.56, y - 0.2, z)], 0.02), 'rim');
    out.pair(() => rod([V(0.38, top(z) - 0.05, z), V(0.44, y - 0.1, z + 0.62)], 0.02), 'rim');
    out.add(rod([V(-0.55, y - 0.1, z), V(0.38, top(z) - 0.05, z)], 0.018), 'rim');
    return out.build();
  }
  const back = spec.seatZ + 0.88;
  out.add(block(w * 1.75, 0.55, 0.15, 0.06, 4).rotateX(-0.3).translate(0, y - 0.16, back), 'seat');
  for (const x of [-eye, eye]) out.add(block(0.25, 0.13, 0.08, 0.035, 3).rotateX(-0.25).translate(x, y + 0.13, back + 0.09), 'seat');
  return out.build();
}

/** 디스크를 무는 브레이크 캘리퍼. 바퀴와 함께 돌지 않게 차체에 붙인다. */
function calipers(k: Kit, out: Parts, kind: Swatch): void {
  const { r, width, rim: rr } = k.spec.wheel;
  const x = k.s.b.width / 2 - width / 2 - 0.012 + 0.024;
  k.s.b.axles.forEach((z, i) => {
    const side = i ? -1 : 1;
    const arc = Array.from({ length: 9 }, (_, j) => { const a = (-0.42 + (j / 8) * 0.84) * 1; return V(x, r + Math.sin(a) * rr * 0.68 + 0.02, z + side * Math.cos(a) * rr * 0.68); });
    out.pair(() => rod(arc, 0.026, 0.03, V(1, 0, 0), 12, 4), kind);
  });
}

/** 비율로 만드는 차체와 그 위에 얹는 캐빈 */
function loftSheets(s: Loft, spec: CarSpec, parts: Parts, lens: Parts): void {
  const { b } = s;
  // 차체 격자: 양 끝은 촘촘하게, 바퀴집 둘레는 원을 따라 나눈다
  const [ends, sides, step] = spec.clear ? [32, 32, 0.05] : [20, 18, 0.06];
  const zs = new Set<number>();
  for (let i = 0; i <= ends; i++) {
    const e = (1 - Math.cos((i / ends) * (Math.PI / 2))) ** 1.6 * 0.55;
    zs.add(b.front + e); zs.add(b.rear - e);
  }
  for (const a of b.axles) for (let i = 0; i <= 28; i++) zs.add(a - Math.cos((i / 28) * Math.PI) * b.arch * (i === 0 || i === 28 ? 1.0005 : 1));
  for (let z = b.front + 0.55; z < b.rear - 0.55; z += step) if (b.axles.every((a) => Math.abs(z - a) > b.arch + 0.02)) zs.add(z);
  const cols: number[] = [];
  for (let i = 0; i <= sides; i++) cols.push((i / sides) ** 1.35);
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
  const bodyView = (n: THREE.Vector3, c: THREE.Vector3): View | 'under' | null => {
    if (n.y < -0.55) return 'under';
    // 캐빈에 덮이는 윗면은 만들지 않는다. 운전석에서 발밑이 보여야 한다.
    if (n.y > 0.5 && inCabin(c)) return null;
    const end = c.z < b.axles[0] - b.arch ? -n.z : c.z > b.axles[1] + b.arch ? n.z : 0;
    if (end > 0.32 && n.y < 0.82) return n.z < 0 ? 'front' : 'rear';
    return Math.abs(n.x) > 0.62 ? 'side' : n.y > 0.25 ? 'top' : 'under';
  };
  parts.sheet(rows, bodyView);
  const cab = Array.from({ length: 101 }, (_, i) => {
    const right = cols.filter((_, j) => j < 1 || (j > 2 && (j > sides || j % Math.round(sides / 18) === 0))).map((t) => s.cabinPoint(i / 100, t));
    return [...right, ...right.slice(0, -1).reverse().map((v) => V(-v.x, v.y, v.z))];
  });
  const midZ = (c0 + c1) / 2;
  const cabinView = (n: THREE.Vector3, c: THREE.Vector3): View => {
    const view = c.z < midZ ? spec.glassView[0] : spec.glassView[1];
    if (view !== 'top' && Math.abs(n.z) > 0.4 && n.y < 0.9) return view;
    if (Math.abs(n.x) > 0.62) return 'side';
    return 'top';
  };
  parts.sheet(cab, cabinView);
  if (spec.clear) {
    // 유리는 창과 등 덮개 둘레의 면만 다시 그린다. 나머지는 셰이더가 버린다.
    lens.sheet(cab, cabinView);
    lens.sheet(rows, (n, c) => { const v = bodyView(n, c); return v === 'front' || v === 'rear' ? v : null; });
  }
}

/** 둥근 눈의 자리 [x, y] */
const EYE: Pt = [0.695, 0.7];

/** 점을 놓아 빚은 겉면. 바퀴집은 옆그림에서 동그랗게 뚫는다. */
function carvedSheets(c: Sculpt, b: Frame, parts: Parts, lens: Parts): void {
  const [nu, nv] = [c.rows * 7, c.cols * 6];
  const rows: THREE.Vector3[][] = [];
  const normals: THREE.Vector3[] = [];
  const flip = V(-1, 1, 1);
  const pillar = spline([[-0.66, 0.662], [-0.5, 0.65], [-0.33, 0.597], [-0.16, 0.548], [0.2, 0.545], [0.75, 0.53], [1, 0.54], [1.3, 0.52]]);
  for (let i = 0; i <= nu; i++) {
    const u = (i / nu) * c.rows;
    const right = Array.from({ length: nv + 1 }, (_, j) => c.at(u, (j / nv) * c.cols));
    const n = right.map((_, j) => c.normal(u, (j / nv) * c.cols));
    rows.push([V(0, right[0].y, right[0].z), right[0].clone(), ...right, ...right.slice(0, -1).reverse().map((q) => q.clone().multiply(flip))]);
    normals.push(V(0, -1, 0), V(0, -1, 0), ...n, ...n.slice(0, -1).reverse().map((q) => q.clone().multiply(flip)));
  }
  const view = (n: THREE.Vector3, q: THREE.Vector3): View | 'under' | null => {
    if (n.y < -0.55) return b.axles.some((a) => Math.abs(q.z - a) < b.arch) ? null : 'under';
    const end = q.z < -1.4 ? -n.z : q.z > 1.62 ? n.z : 0;
    // 누운 눈 둘레는 기울어도 앞그림을 쓴다
    const eye = q.z < -1.45 && Math.hypot(Math.abs(q.x) - EYE[0], q.y - EYE[1]) < 0.2;
    if (end > (eye ? 0.02 : 0.32) && (eye || n.y < (n.z < 0 ? 0.9 : 0.8))) return n.z < 0 ? 'front' : 'rear';
    // 지붕에서는 기둥 한가운데를 경계로 삼아, 옆 창과 앞뒤 유리가 각자 제 그림 안에 온전히 든다
    if (q.y > 0.94 && q.z > -0.7 && q.z < 1.3) return Math.abs(q.x) > pillar(q.z) ? 'side' : 'top';
    return Math.abs(n.x) > 0.5 ? 'side' : n.y > 0.2 ? 'top' : 'under';
  };
  parts.sheet(rows, view, normals);
  lens.sheet(rows, (n, q) => { const v = view(n, q); return v === 'under' || v === 'rear' ? null : v; }, normals);
}

export interface Exterior { body: THREE.BufferGeometry; wheel: THREE.BufferGeometry; materials: ReturnType<Paint['material']>; inside?: { hull: THREE.BufferGeometry; glass: THREE.BufferGeometry; seats: THREE.BufferGeometry }; shell: Shell; lampY: number }

export function buildExterior(spec: CarSpec, glow: { value: number }): Exterior {
  const carved = 'rows' in spec.body ? new Sculpt(spec.body.rows) : undefined;
  const s = 'rows' in spec.body ? new Shell(spec.body, spec.cabin) : new Loft(spec.body, spec.cabin);
  const { b } = s;
  const paint: Finish = { c: spec.color, r: spec.metal ? 0.34 : 0.3, m: spec.metal };
  const p = new Paint(spec.length + 0.1, spec.width + 0.12, s.height + 0.03, paint, spec.upper ? { c: spec.upper, r: 0.3 } : paint);
  const parts = new Parts(p);

  const lens = new Parts(p);
  if (carved) carvedSheets(carved, b, parts, lens);
  else loftSheets(s as Loft, spec, parts, lens);

  // 바퀴 사이를 막는 어두운 하부
  const inner = b.width - spec.wheel.width * 2 - 0.16;
  parts.add(new THREE.BoxGeometry(inner, 0.08, b.rear - b.front - 0.5).translate(0, b.bottom + 0.05, (b.front + b.rear) / 2), 'under');
  for (const a of b.axles) parts.add(new THREE.BoxGeometry(inner, 0.3, b.arch * 2).translate(0, b.bottom + 0.15, a), 'under');

  // 곡면 위의 점을 찾는 도구. 등화류와 몰딩이 면에 앉는 자리를 정한다.
  const hull = parts.build();
  const hits = lookup(hull);
  const kit: Kit = { p, s, spec, body: paint, hits, carved };
  STYLES[spec.id](kit, parts);
  const lampY = { classic: 0.68, hatch: 0.72, sports: 0.7, suv: 0.95, van: 0.74 }[spec.id];

  const wheel = new Parts(p);
  buildWheel(wheel, spec.wheel.r, spec.wheel.width, spec.wheel.rim, spec.wheel.style);
  return { body: parts.build(), wheel: wheel.build(), materials: p.material(glow), inside: spec.clear && { hull, glass: lens.build(), seats: seats(kit) }, shell: s, lampY };
}
