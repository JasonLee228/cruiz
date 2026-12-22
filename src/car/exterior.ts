import * as THREE from 'three';
import type { CarSpec } from './models';
import { CHROME, GAP, GLASS, Paint, PLASTIC, RUBBER, circle, curve, mirror, shape, type Finish, type Pt } from './paint';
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

/** 하단 어두운 몰딩: 앞·옆·뒤가 같은 높이로 이어진다 */
function sill(k: Kit, y: number, f: Finish = PLASTIC): void {
  for (const v of ['side', 'front', 'rear'] as const) k.p.view(v).fill(shape([[-3, -1], [3, -1], [3, y], [-3, y]], 0), f);
}
/** 옆면 아래로 갈수록 가라앉는 그늘 */
function shadeSide(k: Kit): void {
  const { p, s } = k;
  p.view('side');
  const g = p.gradient([0, s.b.bottom], [0, s.b.bottom + 0.3], [0, 'rgba(0,0,0,0.5)'], [1, 'rgba(0,0,0,0)']);
  p.shade(shape([[-3, 0], [3, 0], [3, s.b.bottom + 0.3], [-3, s.b.bottom + 0.3]], 0), g);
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

const hatch: Style = (k, out) => {
  const { p } = k;
  shadeSide(k);
  sill(k, 0.27);
  p.view('side');
  // 옆면 캐릭터 라인: 위는 밝고 아래는 접힌 그늘
  p.shade(shape([[-1.6, 0.74], [1.7, 0.8], [1.7, 0.7], [-1.6, 0.66]], 0.01), p.gradient([0, 0.8], [0, 0.66], [0, 'rgba(0,0,0,0.28)'], [1, 'rgba(0,0,0,0)']));
  p.gap([-0.78, 0.98], [-0.84, 0.6], [-0.8, 0.33], [0.36, 0.33], [0.36, 1.03]);
  p.gap([0.36, 0.33], [0.84, 0.33], [0.94, 0.52], [1.14, 0.8], [1.16, 1.03]);
  p.gap([-1.68, 0.86], [-1.62, 0.55], [-1.58, 0.42]);
  p.gap([1.68, 0.8], [1.64, 0.5]);
  sideWindows(k, [[[-0.86, -0.98], [0.32, 0.34]], [[0.38, 0.4], [1.2, 1.36]]], 0.03);
  p.line(circle(1.46, 0.84, 0.075), 0.006, GAP);
  p.view('top');
  p.gap([-1.06, 0], [-1.06, 0.64], [-1.5, 0.66], [-1.82, 0.52], [-1.86, 0]);
  p.shade(shape([[-1.1, 0.4], [-1.8, 0.34], [-1.8, 0.31], [-1.1, 0.36]], 0.004), 'rgba(0,0,0,0.25)');
  p.fill(shape([[-1.12, -0.1], [-1.12, 0.66], [-0.98, 0.66], [-0.98, -0.1]], 0.01), PLASTIC);
  endGlass(k, 0, 1.05, 1.4, 0.93, 'top');
  // 지붕 유리
  const roof = shape([[-0.02, -0.2], [-0.02, 0.44], [0.62, 0.44], [0.62, -0.2]], 0.05);
  p.fill(roof, GLASS);
  endGlass(k, 1, 1.13, 1.32, 0.84, 'rear');
  // 앞
  p.view('front');
  const upper = shape([[-0.42, 0.66], [0.42, 0.66], [0.45, 0.72], [-0.45, 0.72]], 0.02);
  const lower = shape([[-0.56, 0.3], [0.56, 0.3], [0.48, 0.5], [-0.48, 0.5]], 0.05);
  for (const [area, a, b] of [[upper, 0.66, 0.72], [lower, 0.3, 0.5]] as const) {
    p.fill(area, { c: '#08090a', r: 0.5, h: 0.1 });
    horizontalBars(p, area, a, b, 0.025, { c: '#1c1d20', r: 0.4, h: 0.6 }, 0.009);
  }
  p.line(curve([[-0.45, 0.735], [0.45, 0.735]]), 0.012, CHROME);
  p.fill(circle(0, 0.69, 0.045), CHROME);
  p.fill(circle(0, 0.69, 0.036), k.body);
  p.text('C', 0, 0.69, 0.06, CHROME, '700', true);
  for (const f of [1, -1]) {
    const m = (q: Pt[]): Pt[] => (f > 0 ? q : mirror(q));
    const lamp = shape(m([[0.47, 0.66], [0.86, 0.68], [0.9, 0.79], [0.72, 0.81], [0.49, 0.735]]), 0.02);
    headlamp(p, lamp, [[0.6 * f, 0.705], [0.72 * f, 0.725]], 0.042, m([[0.49, 0.672], [0.84, 0.693], [0.875, 0.78]]));
    const fog = shape(m([[0.64, 0.34], [0.82, 0.38], [0.8, 0.5], [0.66, 0.47]]), 0.02);
    p.fill(fog, { c: '#0b0b0d', r: 0.5, h: 0.1 });
    p.line(curve(m([[0.68, 0.44], [0.78, 0.46]])), 0.02, DRL);
  }
  plate(k, 'front', 0.565);
  // 뒤
  p.view('rear');
  p.gap([-0.7, 1.05], [-0.66, 0.88], [-0.52, 0.62], [0.52, 0.62], [0.66, 0.88], [0.7, 1.05]);
  p.gap([-1, 0.6], [1, 0.6]);
  p.fill(shape([[-0.62, 0.2], [0.62, 0.2], [0.56, 0.38], [-0.56, 0.38]], 0.03), PLASTIC);
  for (const f of [1, -1]) {
    const m = (q: Pt[]): Pt[] => (f > 0 ? q : mirror(q));
    tailLamp(p, shape(m([[0.5, 0.79], [0.88, 0.76], [0.9, 0.93], [0.72, 0.96], [0.52, 0.89]]), 0.025), [m([[0.54, 0.875], [0.73, 0.94], [0.86, 0.92], [0.86, 0.79]]), m([[0.56, 0.82], [0.8, 0.8]])]);
    p.fill(shape(m([[0.6, 0.42], [0.8, 0.44], [0.8, 0.465], [0.6, 0.445]]), 0.008), { c: '#8a0c0a', r: 0.1, glow: 0.05 });
  }
  p.text('CRUIZ', 0, 0.93, 0.05, CHROME);
  plate(k, 'rear', 0.78);
  // 지붕 끝 스포일러
  const lip = Array.from({ length: 17 }, (_, i) => { const x = -0.6 + (1.2 * i) / 16; const f = (x / 0.6) ** 2; return V(x, 1.41 - 0.05 * f, 1.6 - 0.07 * f); });
  out.add(rod(lip, 0.12, 0.018, V(0, 1, 0.12).normalize(), 16, 2.4), 'paint');
  out.add(block(0.24, 0.012, 0.01, 0.004).translate(0, 1.395, 1.72), 'red');
  handles(k, out, 0.86, [0.2, 1.02], 'paint');
  mirrors(k, out, -0.68, 'paint');
  wipers(k, out, 1.06, 0.6);
  for (const x of [0.44, 0.53]) pipe(out, x, 0.235, 1.9, 0.034);
  out.add(rod([V(0, 1.44, 1.2), V(0, 1.475, 1.3)], 0.022, 0.03), 'paint');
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
function tailLamp(p: Paint, area: Path2D, bars: Pt[][]): void {
  p.line(area, 0.012, GAP);
  p.fill(area, { c: '#3c0504', r: 0.06 });
  p.clip(area, () => {
    for (const b of bars) {
      p.line(curve(b), 0.036, { c: '#7c0a07', r: 0.06, glow: 0.35 });
      p.line(curve(b), 0.018, { c: '#ff2a16', r: 0.06, glow: 1 });
    }
  });
}

const sports: Style = (k, out) => {
  const { p } = k;
  shadeSide(k);
  sill(k, 0.21);
  p.view('side');
  p.gap([-0.52, 0.86], [-0.6, 0.55], [-0.52, 0.29], [0.6, 0.3], [0.72, 0.5], [0.74, 0.9]);
  // 앞 펜더 통풍구와 뒷바퀴 앞 흡입구
  p.fill(shape([[-0.92, 0.6], [-0.66, 0.64], [-0.7, 0.55], [-0.86, 0.5]], 0.02), { c: '#060607', r: 0.6, h: 0 });
  const intake = shape([[0.68, 0.44], [0.92, 0.72], [0.95, 0.6], [0.88, 0.38]], 0.03);
  p.fill(intake, { c: '#050506', r: 0.6, h: 0 });
  p.shade(shape([[-0.6, 0.46], [0.66, 0.56], [0.66, 0.36], [-0.6, 0.33]], 0.02), p.gradient([0, 0.56], [0, 0.34], [0, 'rgba(0,0,0,0.34)'], [1, 'rgba(0,0,0,0)']));
  sideWindows(k, [[[-0.7, -0.75], [0.84, 0.72]], [[0.9, 0.78], [1.5, 1.35]]], 0.028);
  p.view('top');
  p.gap([-0.78, 0], [-0.8, 0.55], [-1.0, 0.6], [-1.9, 0.5], [-2.0, 0]);
  for (const x of [0.3]) p.fill(shape([[-1.42, x - 0.09], [-1.2, x - 0.1], [-1.2, x + 0.1], [-1.42, x + 0.08]], 0.03), { c: '#060607', r: 0.6, h: 0 });
  p.fill(shape([[-0.86, -0.1], [-0.86, 0.6], [-0.7, 0.6], [-0.7, -0.1]], 0.01), PLASTIC);
  endGlass(k, 0, 0.93, 1.185, 0.93, 'top');
  endGlass(k, 1, 0.99, 1.17, 0.82, 'top');
  // 검은 지붕
  p.view('front');
  const mouth = shape([[-0.62, 0.24], [0.62, 0.24], [0.5, 0.44], [-0.5, 0.44]], 0.05);
  p.fill(mouth, { c: '#060607', r: 0.55, h: 0 });
  horizontalBars(p, mouth, 0.26, 0.44, 0.028, { c: '#17181a', r: 0.4, h: 0.6 }, 0.01);
  p.text('CRUIZ', 0, 0.535, 0.045, CHROME, '700', true);
  for (const f of [1, -1]) {
    const m = (q: Pt[]): Pt[] => (f > 0 ? q : mirror(q));
    headlamp(p, shape(m([[0.52, 0.52], [0.92, 0.57], [0.93, 0.67], [0.8, 0.68], [0.54, 0.575]]), 0.014), [[0.66 * f, 0.572], [0.75 * f, 0.592], [0.84 * f, 0.612]], 0.026, m([[0.56, 0.532], [0.9, 0.578], [0.915, 0.66]]));
    p.fill(shape(m([[0.7, 0.24], [0.92, 0.28], [0.9, 0.46], [0.74, 0.42]]), 0.025), { c: '#060607', r: 0.55, h: 0 });
  }
  p.view('rear');
  p.gap([-0.78, 0.86], [-0.74, 0.66], [0.74, 0.66], [0.78, 0.86]);
  const bar = shape([[-0.9, 0.7], [0.9, 0.7], [0.92, 0.775], [-0.92, 0.775]], 0.03);
  p.line(bar, 0.012, GAP);
  p.fill(bar, { c: '#170303', r: 0.06 });
  p.line(curve([[-0.89, 0.72], [-0.89, 0.755], [0.89, 0.755], [0.89, 0.72]]), 0.016, { c: '#ff2413', r: 0.06, glow: 1 });
  for (const f of [1, -1]) for (let i = 0; i < 5; i++) p.line(curve([[(0.58 + i * 0.065) * f, 0.715], [(0.61 + i * 0.065) * f, 0.74]]), 0.013, { c: '#e01c10', r: 0.06, glow: 0.6 });
  p.text('C R U I Z', 0, 0.62, 0.05, CHROME);
  p.fill(shape([[-0.86, 0.1], [0.86, 0.1], [0.72, 0.36], [-0.72, 0.36]], 0.03), { c: '#0c0c0d', r: 0.5, h: 0.2 });
  for (const f of [1, -1]) p.fill(shape([[0.8 * f, 0.38], [0.92 * f, 0.4], [0.92 * f, 0.56], [0.86 * f, 0.56]], 0.02), { c: '#060607', r: 0.6, h: 0 });
  plate(k, 'rear', 0.49);
  // 디퓨저 날개, 네 개의 머플러, 앞 스플리터, 뒤 스포일러
  for (const x of [-0.36, -0.18, 0, 0.18, 0.36]) out.add(block(0.012, 0.12, 0.24, 0.005).translate(x, 0.215, 2.02), 'plastic');
  for (const x of [0.54, 0.65]) for (const f of [1, -1]) pipe(out, x * f, 0.27, 2.17, 0.046);
  const split = both(outline(k, 0.22, -1, 0.1, 0.0));
  out.add(rod(split.map((v) => V(v.x, 0.175, v.z)), 0.06, 0.01, undefined, 10), 'plastic');
  const wing = Array.from({ length: 17 }, (_, i) => { const x = -0.78 + (1.56 * i) / 16; return V(x, 0.885 - 0.03 * (x / 0.78) ** 4, 2.1 - 0.07 * (x / 0.78) ** 2); });
  out.add(rod(wing, 0.07, 0.014, V(0, 1, 0.35).normalize(), 12), 'plastic');
  out.pair(() => rod([V(0.955, 0.2, -0.95), V(0.965, 0.2, 0.0), V(0.96, 0.2, 0.9)], 0.045, 0.02, undefined, 10, 3), 'plastic');
  handles(k, out, 0.74, [0.6], 'plastic');
  mirrors(k, out, -0.42, 'plastic', 0.92);
  wipers(k, out, 0.95, 0.58);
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
  const lampY = { classic: 0.68, hatch: 0.72, sports: 0.6, suv: 0.95, van: 0.74 }[spec.id];
  probe.geometry.dispose();

  const wheel = new Parts(p);
  buildWheel(wheel, spec.wheel.r, spec.wheel.width, spec.wheel.rim, spec.wheel.style);
  return { body: parts.build(), wheel: wheel.build(), material: p.material(glow), shell: s, lampY };
}
