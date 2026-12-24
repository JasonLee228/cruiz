import * as THREE from 'three';
import { LIT, type Paint, type Pt, type Swatch, type View } from './paint';
import type { Row } from './sculpt';

const PI2 = Math.PI / 2;
const { smoothstep, lerp } = THREE.MathUtils;

/** 점을 지나는 매끄러운 곡선 y(x). 점 사이에서 튀어나가지 않는다 (단조 3차 보간). */
export function spline(p: Pt[]): (x: number) => number {
  const n = p.length;
  const d = p.slice(1).map((q, i) => (q[1] - p[i][1]) / (q[0] - p[i][0]));
  const m = p.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
  return (x) => {
    if (x <= p[0][0]) return p[0][1];
    if (x >= p[n - 1][0]) return p[n - 1][1];
    let i = 0;
    while (x > p[i + 1][0]) i++;
    const h = p[i + 1][0] - p[i][0];
    const t = (x - p[i][0]) / h;
    return p[i][1] * (1 + 2 * t) * (1 - t) ** 2 + p[i + 1][1] * t * t * (3 - 2 * t) + h * m[i] * t * (1 - t) ** 2 + h * m[i + 1] * t * t * (t - 1);
  };
}

/** 초타원 모서리: 끝(0)에서 r만큼 들어오면 1 */
const round = (t: number, r: number, p: number): number => (t >= r ? 1 : (1 - (1 - Math.max(t, 0) / r) ** p) ** (1 / p));

/** 어느 차에나 있는 큰 치수 */
export interface Frame {
  front: number;
  rear: number;
  width: number;
  bottom: number;
  /** 보닛·허리선·트렁크 윗선 [z, y] */
  top: Pt[];
  arch: number;
  axles: Pt;
  wheelR: number;
}

/** 점을 직접 놓아 빚은 차체. 지붕까지 한 장으로 이어진다 */
export interface Carved extends Frame { rows: Row[] }

/** 옆모습과 단면 비율로 만드는 차체. 캐빈은 따로 얹는다 */
export interface Body extends Frame {
  /** 앞뒤 끝이 모이는 높이 */
  mid: number;
  /** 앞·뒤 끝을 위에서 본 둥글기(가로), 옆에서 본 둥글기(세로), 모남(클수록 각짐) */
  nose: { across: number; down: number; p: number };
  tail: { across: number; down: number; p: number };
  /** 앞·뒤 얼굴의 옆모습: 높이마다 뒤로 물러난 정도 [y, m] */
  noseLine: Pt[];
  tailLine: Pt[];
  /** 옆면 단면 [높이 비율, 폭 비율] */
  side: Pt[];
  /** 어깨가 시작되는 높이 비율, 어깨의 모남 */
  shoulder: number;
  square: number;
  /** 바퀴 위 펜더가 옆·위로 부푸는 정도 (m) */
  flare: number;
  crest?: number;
  /** 보닛 위로 앞뒤로 달리는 한 쌍의 솟은 줄: 가운데에서 떨어진 거리, 폭, 높이 (m) */
  bulge?: { x: number; w: number; h: number };
  /** 옆면의 접힌 선: [z, y] 점을 잇는 선 바로 아래가 depth만큼 파이고 fade 아래까지 서서히 돌아온다 (m) */
  folds?: { line: Pt[]; depth: number; fade: number }[];
  /** 앞(end -1)·뒤(1) 얼굴의 움푹한 곳: 가운데 (±x, y), 반지름, 깊이 (m). 깊이가 음수면 솟는다 */
  dents?: { end: 1 | -1; at: Pt; r: Pt; depth: number }[];
}

export interface Cabin {
  /** 앞유리 밑에서 지붕을 지나 뒷유리 밑까지 옆모습 [z, y] */
  line: Pt[];
  /** 허리선에서의 폭(차폭 비율), 위로 갈수록 좁아지는 비율 */
  width: number;
  tumble: number;
  /** 앞·뒤 유리가 옆으로 감기는 깊이 (m) */
  bow: Pt;
  bend: number;
  corner: number;
}

/** 캐빈의 곡면 정의. 그림을 그릴 때도 같은 함수로 위치를 찾아 유리와 틈이 면에 정확히 앉는다. */
export class Shell {
  readonly top: (z: number) => number;
  private line: THREE.Vector3[];
  readonly height: number;

  constructor(readonly b: Frame, readonly c: Cabin) {
    this.top = spline(b.top);
    this.line = new THREE.CatmullRomCurve3(c.line.map(([z, y]) => new THREE.Vector3(0, y, z)), false, 'centripetal').getSpacedPoints(200);
    this.height = Math.max(...this.line.map((p) => p.y));
  }

  /** 캐빈 표면. s: 0 앞유리 밑 ~ 1 뒷유리 밑, t: 0~1 옆면, 1~2 지붕 모서리→가운데 */
  cabinPoint(s: number, t: number, out = new THREE.Vector3()): THREE.Vector3 {
    const { c, b } = this;
    const i = Math.min(s, 0.99999) * 200;
    const p = out.lerpVectors(this.line[Math.floor(i)], this.line[Math.floor(i) + 1], i % 1);
    const [z, hi] = [p.z, p.y];
    const lo = this.top(z) - 0.16;
    const span = Math.max(hi - lo, 0.02);
    const h0 = 1 - Math.min(0.5, c.corner / span);
    let y: number;
    let u = 1;
    if (t <= 1) y = lo + span * h0 * t;
    else {
      const f = (t - 1) * PI2;
      y = lo + span * (h0 + (1 - h0) * Math.sin(f) ** (2 / 3.6));
      u = t >= 2 ? 0 : Math.cos(f) ** (2 / 3.6);
    }
    const k = Math.max(0, (y - lo) / (this.height - lo));
    const w = (b.width / 2) * c.width * (1 - c.tumble * k ** 1.25);
    const wrap = 1 - (1 - u ** c.bend) ** (1 / c.bend);
    const mid = (this.line[0].z + this.line[200].z) / 2;
    const f = c.bow[0] * smoothstep(-z, -mid, -this.line[0].z - c.bow[0]) * wrap;
    const r = c.bow[1] * smoothstep(z, mid, this.line[200].z - c.bow[1]) * wrap;
    return out.set(w * u, y, z + f - r);
  }

  /** 지붕선 위에서 높이 y인 곳의 s. end: 앞유리 쪽(0) 또는 뒷유리 쪽(1) */
  sAt(y: number, end: 0 | 1): number {
    if (end === 0) return this.line.findIndex((p) => p.y >= y) / 200;
    for (let i = 200; i >= 0; i--) if (this.line[i].y >= y) return i / 200;
    return 1;
  }
  /** 옆 창의 아래 경계: 차체와 캐빈이 만나는 높이 */
  belt(z: number): number { return this.top(z) - 0.045; }
  roof(z: number): number { return this.line.reduce((a, p) => (Math.abs(p.z - z) < Math.abs(a.z - z) ? p : a)).y; }

  /** 옆 유리 한 장. 앞뒤 경계는 [위 z, 아래 z] */
  sideGlass(from: Pt, to: Pt, lift = 0.035, drop = 0.95): Pt[] {
    const up: Pt[] = [];
    const down: Pt[] = [];
    const p = new THREE.Vector3();
    for (let i = 0; i <= 200; i++) {
      this.cabinPoint(i / 200, drop, p);
      const yb = this.belt(p.z) + lift;
      if (p.y < yb + 0.012) continue;
      up.push([p.z, p.y]);
      down.push([p.z, yb]);
    }
    // 앞뒤 경계선으로 자른다
    const poly = [...up, ...down.reverse()];
    const y0 = this.belt(0) + lift;
    const y1 = this.height - 0.08;
    const cut = (poly0: Pt[], e: Pt, sign: number): Pt[] => {
      const side = ([z, y]: Pt): number => sign * (z - lerp(e[1], e[0], (y - y0) / (y1 - y0)));
      const o: Pt[] = [];
      poly0.forEach((a, i) => {
        const q = poly0[(i + 1) % poly0.length];
        const [da, dq] = [side(a), side(q)];
        if (da >= 0) o.push(a);
        if (da * dq < 0) o.push([lerp(a[0], q[0], da / (da - dq)), lerp(a[1], q[1], da / (da - dq))]);
      });
      return o;
    };
    return cut(cut(poly, from, 1), to, -1);
  }

  /** 앞·뒤 유리. y 범위와 옆으로 뻗는 비율을 받아 그 그림이 놓일 좌표를 준다 */
  endGlass(end: 0 | 1, y0: number, y1: number, u: number, view: View): Pt[] {
    const s0 = this.sAt(y0, end);
    const s1 = this.sAt(y1, end);
    const t = (v: number): number => 1 + Math.acos(v ** 1.8) / PI2;
    const pts: Pt[] = [];
    const p = new THREE.Vector3();
    const other = ([a, b]: Pt): Pt => (view === 'top' ? [a, -b] : [-a, b]);
    const put = (s: number, v: number): void => {
      this.cabinPoint(s, t(v), p);
      pts.push(view === 'top' ? [p.z, p.x] : [p.x, p.y]);
    };
    for (let i = 0; i <= 16; i++) put(s0, (u * i) / 16);
    for (let i = 1; i < 16; i++) put(lerp(s0, s1, i / 16), u);
    for (let i = 16; i >= 0; i--) put(s1, (u * i) / 16);
    return [...pts, ...pts.slice(1, -1).reverse().map(other)];
  }
}

/** 비율로 만드는 차체의 표면 */
export class Loft extends Shell {
  private side: (h: number) => number;
  private noseLine: (y: number) => number;
  private tailLine: (y: number) => number;
  private folds: { y: (z: number) => number; from: number; to: number; depth: number; fade: number }[];

  constructor(readonly b: Body, c: Cabin) {
    super(b, c);
    this.side = spline(b.side);
    this.noseLine = spline(b.noseLine);
    this.tailLine = spline(b.tailLine);
    this.folds = (b.folds ?? []).map((f) => ({ ...f, y: spline(f.line), from: f.line[0][0], to: f.line[f.line.length - 1][0] }));
  }

  private ends(z: number): { w: number; hi: number; lo: number } {
    const { b } = this;
    const a = z - b.front;
    const e = b.rear - z;
    const w = round(a, b.nose.across, b.nose.p) * round(e, b.tail.across, b.tail.p);
    const h = round(a, b.nose.down, 2.4) * round(e, b.tail.down, 2.4);
    return { w: (w * b.width) / 2, hi: b.mid + (this.top(z) - b.mid) * h, lo: b.mid - (b.mid - b.bottom) * h };
  }

  /** 바퀴집이 파고든 높이. 바퀴집 밖이면 바닥 높이 */
  private archY(z: number, lo: number): number {
    const { arch, axles, wheelR } = this.b;
    for (const a of axles) {
      const d = Math.abs(z - a);
      if (d < arch) return Math.max(lo, wheelR + Math.sqrt(arch * arch - d * d));
    }
    return lo;
  }

  /** 차체 표면. t: 0~1 옆면(아래→어깨), 1~2 어깨→가운데 */
  bodyPoint(z: number, t: number, out = new THREE.Vector3()): THREE.Vector3 {
    const { b } = this;
    const { w, hi, lo } = this.ends(z);
    const span = Math.max(hi - lo, 1e-6);
    let y: number;
    let x: number;
    if (t <= 1) {
      const h = lerp((this.archY(z, lo) - lo) / span, b.shoulder, t);
      y = lo + h * span;
      x = w * this.side(h);
    } else {
      const f = (t - 1) * PI2;
      y = lo + span * (b.shoulder + (1 - b.shoulder) * Math.sin(f) ** (2 / b.square));
      x = t >= 2 ? 0 : w * this.side(b.shoulder) * Math.cos(f) ** (2 / b.square);
    }
    // 펜더: 바퀴 둘레가 부풀고, 바퀴집 가장자리에 접힌 턱이 선다
    for (const a of b.axles) {
      const d = Math.hypot(z - a, y - b.wheelR);
      const k = Math.exp(-(((d - b.arch) / 0.24) ** 2));
      const upper = 0.25 + 0.75 * smoothstep(y, b.wheelR - 0.12, b.wheelR + 0.2);
      const lip = Math.exp(-(((d - b.arch) / 0.02) ** 2)) * 0.006;
      if (t <= 1) x += (b.flare * k * upper + lip) * (w * 2 / b.width);
      if (b.crest && t > 1) y += b.crest * Math.exp(-(((z - a) / 0.42) ** 2)) * Math.exp(-(((x / (w || 1) - 0.76) / 0.17) ** 2));
    }
    if (t <= 1) for (const f of this.folds) {
      const d = f.y(z) - y;
      if (d <= 0 || d > f.fade) continue;
      const ends = smoothstep(z, f.from, f.from + 0.35) * (1 - smoothstep(z, f.to - 0.35, f.to));
      x -= f.depth * ends * smoothstep(d, 0, 0.055) * (1 - d / f.fade) ** 1.5;
    }
    if (b.bulge && t > 1) y += b.bulge.h * Math.exp(-(((x - b.bulge.x) / b.bulge.w) ** 4)) * smoothstep(z, b.front + 0.02, b.front + 0.5) * (1 - smoothstep(z, b.axles[0] + 0.2, b.axles[0] + 0.75));
    const dz = this.noseLine(y) * smoothstep(z, b.front, b.front + 0.42);
    const nose = this.noseLine(y) - dz;
    const tail = this.tailLine(y) * smoothstep(z, b.rear - 0.42, b.rear);
    let push = 0;
    for (const { end, at, r, depth } of b.dents ?? []) {
      const e = end < 0 ? z - b.front : b.rear - z;
      if (e < 0.6) push -= end * depth * Math.exp(-(((x - at[0]) / r[0]) ** 2) - ((y - at[1]) / r[1]) ** 2) * (1 - smoothstep(e, 0.25, 0.6));
    }
    return out.set(x, y, z + nose - tail + push);
  }
}

/** 부품을 한 덩어리로 모은다. 색은 도장 그림의 좌표(uv)로 정하고, 꼭짓점 색은 그늘(1 = 그대로)로 쓴다. */
export class Parts {
  private pos: number[] = [];
  private nor: number[] = [];
  private uvs: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];

  constructor(private paint: Paint) {}

  add(g: THREE.BufferGeometry, s: Swatch, shade: number | ((p: THREE.Vector3) => number) = 1): this {
    const uv = this.paint.swatch(s);
    const base = this.pos.length / 3;
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      this.vertex(v, n.getX(i), n.getY(i), n.getZ(i), uv, typeof shade === 'number' ? shade : shade(v), LIT.has(s) ? 0 : 1);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) this.idx.push(base + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.idx.push(base + i);
    g.dispose();
    return this;
  }
  /** 좌우 한 쌍 */
  pair(make: () => THREE.BufferGeometry, s: Swatch, shade: number | ((p: THREE.Vector3) => number) = 1): this {
    this.add(make(), s, shade);
    return this.add(flipX(make()), s, shade);
  }

  private vertex(p: THREE.Vector3, nx: number, ny: number, nz: number, uv: Pt, a: number, open = 1): number {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(nx, ny, nz);
    this.uvs.push(...uv);
    this.col.push(a, 1, open);
    return this.pos.length / 3 - 1;
  }

  /** 격자 곡면에 도장 그림을 입힌다. pick은 면의 방향을 보고 어느 그림을 쓸지(null이면 면을 뺀다) 정한다. */
  sheet(rows: THREE.Vector3[][], pick: (n: THREE.Vector3, c: THREE.Vector3) => View | Swatch | null, normals?: THREE.Vector3[]): void {
    const cols = rows[0].length;
    const g = new THREE.BufferGeometry().setFromPoints(rows.flat());
    const quad: number[] = [];
    for (let i = 0; i + 1 < rows.length; i++) for (let j = 0; j + 1 < cols; j++) {
      const a = i * cols + j;
      quad.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols);
    }
    g.setIndex(quad);
    if (normals) g.setAttribute('normal', new THREE.Float32BufferAttribute(normals.flatMap((v) => v.toArray()), 3));
    else g.computeVertexNormals();
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const seen = new Map<string, number>();
    const v = [0, 1, 2].map(() => new THREE.Vector3());
    const face = new THREE.Vector3();
    const mid = new THREE.Vector3();
    for (let t = 0; t < quad.length; t += 3) {
      face.set(0, 0, 0); mid.set(0, 0, 0);
      for (let k = 0; k < 3; k++) {
        v[k].fromBufferAttribute(p, quad[t + k]);
        mid.addScaledVector(v[k], 1 / 3);
        face.x += n.getX(quad[t + k]); face.y += n.getY(quad[t + k]); face.z += n.getZ(quad[t + k]);
      }
      const area = new THREE.Vector3().subVectors(v[1], v[0]).cross(new THREE.Vector3().subVectors(v[2], v[0])).lengthSq();
      if (area < 1e-14) continue;
      const on = pick(face.normalize(), mid);
      if (!on) continue;
      const isView = on === 'side' || on === 'front' || on === 'rear' || on === 'top';
      for (let k = 0; k < 3; k++) {
        const key = quad[t + k] + on;
        let id = seen.get(key);
        if (id === undefined) {
          const q = quad[t + k];
          id = this.vertex(v[k], n.getX(q), n.getY(q), n.getZ(q), isView ? this.paint.uv(on, v[k].x, v[k].y, v[k].z) : this.paint.swatch(on), 1);
          seen.set(key, id);
        }
        this.idx.push(id);
      }
    }
    g.dispose();
  }

  /** 같은 도장 그림을 쓰는 다른 덩어리를 합친다 */
  merge(g: THREE.BufferGeometry): void {
    const base = this.pos.length / 3;
    const { position, normal, uv, color } = g.attributes;
    for (let i = 0; i < position.count; i++) {
      this.pos.push(position.getX(i), position.getY(i), position.getZ(i));
      this.nor.push(normal.getX(i), normal.getY(i), normal.getZ(i));
      this.uvs.push(uv.getX(i), uv.getY(i));
      this.col.push(color.getX(i), color.getY(i), color.getZ(i));
    }
    for (let i = 0; i < g.index!.count; i++) this.idx.push(base + g.index!.getX(i));
    g.dispose();
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uvs, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}

export function flipX(g: THREE.BufferGeometry): THREE.BufferGeometry {
  g.scale(-1, 1, 1);
  const i = g.index ?? g.setIndex(Array.from({ length: g.attributes.position.count }, (_, k) => k)).index!;
  for (let k = 0; k < i.count; k += 3) { const a = i.getX(k); i.setX(k, i.getX(k + 1)); i.setX(k + 1, a); }
  // scale()은 음수 배율에서도 법선을 올바르게 뒤집는다
  return g;
}

/** 길을 따라 타원 단면을 밀어 만든 막대. a: 옆(길×위) 반지름, b: 위 반지름. 양 끝은 둥글게 닫힌다. */
export function rod(path: THREE.Vector3[], a: number, b = a, up = new THREE.Vector3(0, 1, 0), seg = 10, square = 2): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const n = path.length;
  const T = new THREE.Vector3();
  const S = new THREE.Vector3();
  const U = new THREE.Vector3();
  const rings: [number, number, number][] = [[0, 0, -1], [0, 0.7, -0.7], [0, 1, 0]];
  for (let i = 1; i < n - 1; i++) rings.push([i, 1, 0]);
  rings.push([n - 1, 1, 0], [n - 1, 0.7, 0.7], [n - 1, 0, 1]);
  const cap = Math.min(a, b);
  for (const [i, k, e] of rings) {
    T.subVectors(path[Math.min(i + 1, n - 1)], path[Math.max(i - 1, 0)]).normalize();
    S.crossVectors(T, up).normalize();
    U.crossVectors(S, T);
    for (let j = 0; j <= seg; j++) {
      const f = (j / seg) * Math.PI * 2;
      const ca = Math.sign(Math.cos(f)) * Math.abs(Math.cos(f)) ** (2 / square) * a * k;
      const sa = Math.sign(Math.sin(f)) * Math.abs(Math.sin(f)) ** (2 / square) * b * k;
      pos.push(path[i].x + S.x * ca + U.x * sa + T.x * e * cap, path[i].y + S.y * ca + U.y * sa + T.y * e * cap, path[i].z + S.z * ca + U.z * sa + T.z * e * cap);
    }
  }
  const w = seg + 1;
  for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < seg; j++) {
    const q = i * w + j;
    idx.push(q, q + w, q + 1, q + 1, q + w, q + w + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 모서리를 둥글린 상자 */
export function block(w: number, h: number, d: number, r: number, seg = 3): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d, seg * 2, seg * 2, seg * 2);
  const p = g.attributes.position;
  const n = g.attributes.normal;
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();
  const half = new THREE.Vector3(w / 2, h / 2, d / 2);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // 격자를 모서리 쪽으로 몰아 둥근 부분에만 면을 쓴다
    for (const k of ['x', 'y', 'z'] as const) {
      const t = v[k] / half[k];
      const q = Math.abs(t);
      v[k] = q > 0.999 ? v[k] : Math.sign(t) * (half[k] - r * (1 - q)) * (q < 1e-6 ? 0 : 1);
    }
    c.copy(v).clamp(half.clone().addScalar(-r).negate(), half.clone().addScalar(-r));
    v.sub(c);
    if (v.lengthSq() > 0) v.normalize(); else v.fromBufferAttribute(n, i);
    n.setXYZ(i, v.x, v.y, v.z);
    v.multiplyScalar(r).add(c);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}
