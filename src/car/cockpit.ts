import * as THREE from 'three';
import { reflect } from '../world/light';
import { DRIVETRAINS } from './gearbox';
import type { CarSpec } from './models';
import { block, rod, spline, type Shell } from './shell';

/** 운전석 뷰에서만 보이는 실내. 차체 껍데기는 안쪽에서 보면 면이 뒤집혀 그려지지 않으므로 따로 만든다. */
export interface Cockpit {
  /** 대시보드·기둥·천장·문 + 계기판 + 핸들. 평소에는 숨겨 둔다. */
  group: THREE.Group;
  /** 핸들 (자기 축으로 돌린다) */
  steering: THREE.Object3D;
  /** 운전석 눈 위치 (차 기준 좌표) */
  eye: THREE.Vector3;
  /** 눈을 뒤로 물릴 수 있는 거리 (천장 안쪽에 머무는 만큼, m) */
  maxBack: number;
  /** 계기판·화면. 밤에는 은은하게 빛난다. */
  dial: THREE.MeshBasicMaterial;
  /** 운전석에서는 안 보여 숨겨도 되는 것 */
  hidden: THREE.Object3D[];
}

export interface Trim { dash: string; panel: string; seat: string; accent: string; retro?: boolean }

const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const BLACK = '#0c0c0e';
const METAL = '#b9bcc0';
const LINER = '#b9b2a4';

/** 색을 꼭짓점에 담아 합친다. uv는 위치에서 뽑아 가죽 결이 어디서나 같은 크기로 보이게 한다. */
class Bin {
  private a = { pos: [] as number[], nor: [] as number[], col: [] as number[], uv: [] as number[], idx: [] as number[] };
  private c = new THREE.Color();
  add(g: THREE.BufferGeometry, color: string, shade: (v: THREE.Vector3) => number = () => 1): this {
    const { pos, nor, col, uv, idx } = this.a;
    const base = pos.length / 3;
    const p = g.attributes.position;
    const n = g.attributes.normal;
    const v = new THREE.Vector3();
    this.c.set(color);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const k = shade(v);
      const [nx, ny, nz] = [n.getX(i), n.getY(i), n.getZ(i)];
      pos.push(v.x, v.y, v.z); nor.push(nx, ny, nz); col.push(this.c.r * k, this.c.g * k, this.c.b * k);
      const [ax, ay, az] = [Math.abs(nx), Math.abs(ny), Math.abs(nz)];
      if (ax > ay && ax > az) uv.push(v.z * 6, v.y * 6); else if (ay > az) uv.push(v.x * 6, v.z * 6); else uv.push(v.x * 6, v.y * 6);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx.push(base + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) idx.push(base + i);
    g.dispose();
    return this;
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.a.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.a.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.a.col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.a.uv, 2));
    g.setIndex(this.a.idx);
    return g;
  }
}

/** 두 변수로 만든 매끄러운 판. nu×nv 칸 */
function sheet(nu: number, nv: number, at: (u: number, v: number) => THREE.Vector3): THREE.BufferGeometry {
  const pts: THREE.Vector3[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) pts.push(at(i / nu, j / nv));
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const a = i * (nv + 1) + j;
    idx.push(a, a + 1, a + nv + 1, a + 1, a + nv + 2, a + nv + 1);
  }
  const g = new THREE.BufferGeometry().setFromPoints(pts);
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** 가죽·연질 플라스틱의 잔결 */
let grain: THREE.CanvasTexture | undefined;
function leather(): THREE.CanvasTexture {
  if (grain) return grain;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const x = c.getContext('2d')!;
  x.fillStyle = '#999';
  x.fillRect(0, 0, 256, 256);
  let s = 7;
  const rnd = (): number => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 5200; i++) {
    const [px, py, r] = [rnd() * 256, rnd() * 256, 1.2 + rnd() * 2.2];
    x.fillStyle = `rgba(${rnd() > 0.5 ? '255,255,255' : '40,40,40'},0.16)`;
    for (const ox of [0, -256, 256]) for (const oy of [0, -256, 256]) if (px + ox > -4 && px + ox < 260 && py + oy > -4 && py + oy < 260) { x.beginPath(); x.ellipse(px + ox, py + oy, r, r * 0.7, rnd() * 3, 0, 7); x.fill(); }
  }
  grain = new THREE.CanvasTexture(c);
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.anisotropy = 4;
  return grain;
}

/** 계기판(왼쪽 절반)과 가운데 화면(오른쪽 절반) 그림 */
function gaugeTexture(retro: boolean, maxKmh: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 384;
  const x = c.getContext('2d')!;
  x.fillStyle = '#050608'; x.fillRect(0, 0, 1024, 384);
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const gauge = (cx: number, cy: number, r: number, max: number, step: number, label: string, at: number, red: number): void => {
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
    if (retro) { g.addColorStop(0, '#191a1c'); g.addColorStop(1, '#0b0c0d'); } else { g.addColorStop(0, '#0d1319'); g.addColorStop(1, '#05070a'); }
    x.fillStyle = g; x.beginPath(); x.arc(cx, cy, r, 0, 7); x.fill();
    x.lineWidth = 5; x.strokeStyle = retro ? '#aeb2b6' : '#2f3a44'; x.stroke();
    const ang = (v: number): number => Math.PI * (0.75 + 1.5 * (v / max));
    const ink = retro ? '#e9e4d2' : '#dfe7ee';
    for (let v = 0; v <= max + 0.01; v += step / 4) {
      const big = Math.abs(v / step - Math.round(v / step)) < 0.01;
      const a = ang(v);
      x.strokeStyle = v >= red ? '#d8362a' : ink;
      x.lineWidth = big ? 4 : 2;
      x.beginPath();
      x.moveTo(cx + Math.cos(a) * r * 0.92, cy + Math.sin(a) * r * 0.92);
      x.lineTo(cx + Math.cos(a) * r * (big ? 0.8 : 0.86), cy + Math.sin(a) * r * (big ? 0.8 : 0.86));
      x.stroke();
      if (big) { x.fillStyle = ink; x.font = `600 ${r * 0.15}px Arial`; x.fillText(String(Math.round(v)), cx + Math.cos(a) * r * 0.64, cy + Math.sin(a) * r * 0.64); }
    }
    x.fillStyle = '#8c949b'; x.font = `500 ${r * 0.12}px Arial`; x.fillText(label, cx, cy + r * 0.42);
    const a = ang(at);
    x.strokeStyle = '#ff4a2e'; x.lineWidth = 6; x.lineCap = 'round';
    x.beginPath(); x.moveTo(cx - Math.cos(a) * r * 0.14, cy - Math.sin(a) * r * 0.14); x.lineTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8); x.stroke();
    x.fillStyle = '#1b1d20'; x.beginPath(); x.arc(cx, cy, r * 0.12, 0, 7); x.fill();
  };
  gauge(140, 192, 122, maxKmh, maxKmh > 300 ? 50 : maxKmh > 180 ? 40 : 20, 'km/h', 80, 999);
  gauge(372, 192, 122, 8, 1, 'x1000 rpm', 2.2, 6.5);
  // 가운데 화면: 길 안내 지도
  const [sx, sw, sh] = [512, 512, 384];
  x.fillStyle = '#11181d'; x.fillRect(sx, 0, sw, sh);
  x.fillStyle = '#16323f'; x.beginPath(); x.moveTo(sx, 0); x.lineTo(sx + 150, 0); x.quadraticCurveTo(sx + 100, 180, sx + 190, 384); x.lineTo(sx, 384); x.fill();
  x.fillStyle = '#1d2b24'; x.fillRect(sx + 330, 40, 120, 90); x.fillRect(sx + 300, 230, 170, 100);
  x.strokeStyle = '#2f3a41'; x.lineWidth = 9;
  for (const [a, b] of [[60, 120], [200, 150], [310, 290]]) { x.beginPath(); x.moveTo(sx + 150, a); x.lineTo(sx + sw, b); x.stroke(); }
  x.strokeStyle = '#3fa7ff'; x.lineWidth = 16; x.lineCap = 'round';
  x.beginPath(); x.moveTo(sx + 250, 384); x.bezierCurveTo(sx + 250, 260, sx + 200, 180, sx + 240, 0); x.stroke();
  x.fillStyle = '#fff'; x.beginPath(); x.moveTo(sx + 236, 210); x.lineTo(sx + 256, 262); x.lineTo(sx + 236, 250); x.lineTo(sx + 214, 260); x.fill();
  x.fillStyle = 'rgba(8,11,14,0.86)'; x.fillRect(sx, 0, 86, sh); x.fillRect(sx, 330, sw, 54);
  x.fillStyle = '#7f8b95';
  for (let i = 0; i < 5; i++) { x.beginPath(); x.roundRect(sx + 27, 28 + i * 60, 32, 32, 8); x.fill(); }
  x.fillStyle = '#e8eef3'; x.font = '600 26px Arial'; x.fillText('21.0°', sx + 150, 358); x.fillText('21.0°', sx + 440, 358); x.font = '500 24px Arial'; x.fillText('Cruiz FM', sx + 295, 358);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export function buildCockpit(spec: CarSpec, s: Shell): Cockpit {
  const { seatZ, trim } = spec;
  const line = spec.cabin.line;
  const front = line[0][0];
  const base = (spec.body.width / 2) * spec.cabin.width;
  const inner = base - 0.05;

  const eye = V(-spec.width * 0.2, s.roof(seatZ) - Math.min(0.18, spec.eyeDrop), seatZ);
  // 핸들과 대시보드는 눈높이 기준으로 둔다. 밴처럼 높이 앉는 차는 대시보드도 높다.
  const cowl = s.top(front);
  const wheelZ = seatZ - 0.52;
  const wheelY = Math.max(eye.y - 0.3, s.top(seatZ) + 0.02);
  const dashRear = seatZ - 0.68;
  const dashTop = Math.max(cowl + 0.015, eye.y - 0.4);
  const cushion = eye.y - 0.64;
  const floor = Math.max(spec.body.bottom + 0.1, cushion - 0.38);
  const dashBottom = Math.max(floor + 0.2, dashTop - 0.2);
  const stackX = 0.02;

  const soft = new Bin();
  const hard = new Bin();

  // 대시보드: 옆모습 곡선을 좌우로 민 한 장의 면. 계기판 위는 차양처럼 부푼다.
  const dashFront = front - 0.05;
  const prof = new THREE.CatmullRomCurve3([
    V(0, dashTop - 0.05, dashFront), V(0, dashTop - 0.005, dashFront + 0.12), V(0, dashTop, dashRear - 0.12), V(0, dashTop - 0.006, dashRear - 0.03),
    V(0, dashTop - 0.03, dashRear), V(0, dashTop - 0.075, dashRear + 0.012), V(0, (dashTop + dashBottom) / 2, dashRear + 0.035), V(0, dashBottom + 0.03, dashRear + 0.06), V(0, dashBottom, dashRear + 0.05), V(0, dashBottom - 0.01, dashRear - 0.05), V(0, dashBottom + 0.02, dashFront),
  ], false, 'centripetal');
  const hood = (x: number): number => Math.exp(-(((x - eye.x) / 0.2) ** 4));
  const dash = (u: number, v: number): THREE.Vector3 => {
    const x = (u * 2 - 1) * inner;
    const p = prof.getPoint(v);
    const e = Math.abs(x / inner) ** 6;
    const near = THREE.MathUtils.smoothstep(p.z, dashRear - 0.3, dashRear - 0.05) * THREE.MathUtils.smoothstep(p.y, dashTop - 0.06, dashTop - 0.01);
    return V(x, p.y + hood(x) * near * 0.085 - 0.012 * e, p.z + hood(x) * near * 0.045 + 0.05 * e);
  };
  soft.add(sheet(56, 44, dash), trim.dash, (p) => 0.55 + 0.45 * THREE.MathUtils.smoothstep(p.y, dashBottom - 0.02, dashTop - 0.06));
  // 가로 장식판과 이음선
  const strip = (y: number, h: number, z: number, bin: Bin, c: string, from = -inner, to = inner): void => {
    bin.add(rod(Array.from({ length: 25 }, (_, i) => { const x = from + ((to - from) * i) / 24; return V(x, y, z + 0.05 * Math.abs(x / inner) ** 6); }), 0.008, h, undefined, 10, 4), c);
  };
  const fasciaY = (dashTop + dashBottom) / 2;
  strip(fasciaY + 0.018, 0.03, dashRear + 0.026, hard, trim.panel);
  strip(fasciaY + 0.05, 0.0025, dashRear + 0.026, hard, METAL);
  strip(fasciaY - 0.014, 0.0025, dashRear + 0.036, hard, METAL);
  strip(dashTop - 0.026, 0.0016, dashRear + 0.0015, soft, trim.accent, eye.x + 0.27, inner);

  const gy = Math.max(dashTop + 0.03, eye.y - 0.3);
  // 계기판 통: 검은 판과 그 위를 덮는 차양
  soft.add(block(0.31, 0.17 + gy - dashTop, 0.05, 0.02, 4).rotateX(-0.2).translate(eye.x, gy - (gy - dashTop - 0.03) / 2, dashRear + 0.034), trim.dash, () => 0.6);
  soft.add(rod(Array.from({ length: 17 }, (_, i) => { const a = Math.PI * (i / 16); return V(eye.x - Math.cos(a) * 0.158, gy + 0.005 + Math.sin(a) ** 0.6 * 0.072, dashRear + 0.05); }), 0.05, 0.007, V(0, 1, 0.01), 10, 3), trim.dash);
  // 송풍구: 테두리, 어두운 안쪽, 날개
  const vent = (x: number, w: number): void => {
    const y = fasciaY + 0.018;
    const z = dashRear + 0.03;
    if (trim.retro) {
      hard.add(new THREE.TorusGeometry(0.034, 0.005, 10, 28).translate(x, y, z + 0.006), METAL);
      hard.add(new THREE.CircleGeometry(0.034, 24).translate(x, y, z + 0.0065), BLACK);
      for (let i = -2; i <= 2; i++) hard.add(block(0.06 * Math.sqrt(1 - (i / 3) ** 2), 0.004, 0.006, 0.0015, 1).translate(x, y + i * 0.011, z + 0.008), '#26272a');
      return;
    }
    hard.add(block(w + 0.014, 0.062, 0.012, 0.006, 2).translate(x, y, z), METAL);
    hard.add(block(w, 0.05, 0.014, 0.004, 1).translate(x, y, z + 0.0005), BLACK);
    for (let i = -1; i <= 1; i++) hard.add(block(w - 0.006, 0.005, 0.012, 0.002, 1).rotateX(0.35).translate(x, y + i * 0.014, z + 0.005), '#2b2d31');
    hard.add(block(0.012, 0.03, 0.014, 0.004, 1).translate(x + w * 0.1, y, z + 0.008), '#3a3d42');
  };
  vent(-inner + 0.13, 0.1); vent(inner - 0.13, 0.1);
  if (trim.retro) { vent(stackX + 0.02, 0.1); vent(stackX + 0.12, 0.1); } else vent(stackX + 0.02, 0.2);
  // 글로브박스
  soft.add(block(0.4, 0.09, 0.012, 0.006, 2).rotateX(-0.25).translate(inner - 0.34, dashBottom + 0.03, dashRear + 0.052), trim.dash, () => 0.72);
  hard.add(block(0.09, 0.012, 0.014, 0.005, 2).translate(inner - 0.34, dashBottom + 0.055, dashRear + 0.06), METAL);

  // 발밑: 바닥, 방화벽, 매트, 페달
  const footFront = Math.max(front - 0.12, dashRear - 0.5, spec.body.front + 0.1);
  // 앞바퀴 위에 앉는 밴은 발 양옆으로 바퀴집이 올라온다
  if (front < spec.body.front + 0.3) for (const f of [1, -1]) soft.add(block(0.42, 0.62, 0.5, 0.08, 4).translate(f * (base - 0.16), floor + 0.2, footFront + 0.16), '#232326');
  const floorEnd = seatZ + 0.8;
  const well = (p: THREE.Vector3): number => 0.4 + 0.6 * THREE.MathUtils.smoothstep(p.z, footFront, dashRear + 0.1);
  soft.add(sheet(12, 16, (u, v) => {
    const z = THREE.MathUtils.lerp(footFront, floorEnd, v);
    return V((u * 2 - 1) * -base, floor + 0.24 * (1 - THREE.MathUtils.smoothstep(z, footFront, footFront + 0.34)) ** 1.5, z);
  }), '#26262a', well);
  soft.add(new THREE.BoxGeometry(base * 2, dashBottom - floor + 0.1, 0.03).translate(0, (dashBottom + floor) / 2, footFront), '#1a1a1d', () => 0.6);
  for (const mx of [eye.x, -eye.x + 0.02]) soft.add(block(0.42, 0.014, 0.56, 0.006, 2).translate(mx, floor + 0.012, footFront + 0.62), '#141416');
  const pedalZ = footFront + 0.3;
  for (const [px, pw, ph] of [[eye.x + 0.2, 0.055, 0.14], [eye.x + 0.05, 0.1, 0.07], [eye.x - 0.12, 0.07, 0.07]] as const) {
    const py = floor + 0.17;
    hard.add(block(pw, ph, 0.014, 0.005, 2).rotateX(-0.5).translate(px, py, pedalZ), '#8d9094');
    for (let i = -1; i <= 1; i++) soft.add(block(pw * 0.8, 0.008, 0.018, 0.002, 1).rotateX(-0.5).translate(px, py + i * ph * 0.27, pedalZ + 0.003 + i * ph * -0.14), BLACK);
    hard.add(rod([V(px, py + ph * 0.3, pedalZ - 0.02), V(px, py + 0.12, pedalZ - 0.09), V(px, py + 0.26, pedalZ - 0.12)], 0.009), '#1c1d20');
  }
  soft.add(block(0.08, 0.2, 0.02, 0.006, 2).rotateX(-0.7).translate(eye.x - 0.27, floor + 0.12, pedalZ), '#1b1b1e');

  // 앞좌석: 방석 옆이 도톰하게 올라온 버킷 시트
  for (const sx of [eye.x, -eye.x]) {
    const seat = (u: number, v: number): THREE.Vector3 => {
      const x = (u * 2 - 1) * -0.26;
      const side = Math.abs(x / 0.26);
      const z = seatZ - 0.26 + v * 0.56;
      const nose = 1 - THREE.MathUtils.smoothstep(v, 0, 0.16);
      return V(sx + x, cushion + 0.05 * Math.exp(-(((side - 0.8) / 0.16) ** 2)) - 0.14 * nose ** 2 - 0.2 * THREE.MathUtils.smoothstep(side, 0.93, 1), z - 0.03 * Math.sin(nose * 3));
    };
    soft.add(sheet(28, 14, seat), trim.seat, (p) => 0.6 + 0.4 * THREE.MathUtils.smoothstep(p.y, cushion - 0.15, cushion));
    for (const a of [0.24, 0.76]) hard.add(rod(Array.from({ length: 9 }, (_, i) => seat(a, 0.1 + i * 0.1).add(V(0, 0.002, 0))), 0.0018), trim.accent);
  }

  // 센터 콘솔
  const cz0 = dashRear - 0.02;
  const cz1 = seatZ + 0.55;
  const top = cushion + 0.09;
  const cs = 0.11;
  const consoleTop = spline([[cz0, dashBottom + 0.03], [cz0 + 0.1, top + 0.05], [cz0 + 0.24, top], [cz1, top]]);
  soft.add(sheet(24, 22, (u, v) => {
    const z = THREE.MathUtils.lerp(cz0, cz1, v);
    const a = (u * 2 - 1) * -1;
    const k = Math.min(1, Math.abs(a) / 0.62);
    const round = 0.02 * (1 - (1 - k ** 5) ** 0.5);
    const down = Math.max(0, (Math.abs(a) - 0.62) / 0.38);
    return V(stackX + Math.sign(a) * cs * (k + down * 0.12), THREE.MathUtils.lerp(consoleTop(z) - round, floor, down), z);
  }), trim.dash, (p) => 0.5 + 0.5 * THREE.MathUtils.smoothstep(p.y, floor, top));
  hard.add(block(cs * 1.7, 0.008, 0.3, 0.003, 2).translate(stackX, top + 0.002, cz0 + 0.4), trim.panel);
  hard.add(block(cs * 1.76, 0.004, 0.31, 0.002, 2).translate(stackX, top + 0.001, cz0 + 0.4), METAL);
  const gz = cz0 + 0.31;
  soft.add(new THREE.CylinderGeometry(0.014, 0.038, 0.05, 18).translate(stackX, top + 0.026, gz), BLACK);
  hard.add(new THREE.CylinderGeometry(0.006, 0.006, 0.07, 10).translate(stackX, top + 0.07, gz), METAL);
  hard.add(new THREE.SphereGeometry(0.024, 20, 14).scale(1, 1.15, 1).translate(stackX, top + 0.115, gz), trim.retro ? '#efe8d8' : '#1a1b1e');
  for (const dx of [-0.043, 0.043]) {
    hard.add(new THREE.TorusGeometry(0.036, 0.003, 8, 28).rotateX(Math.PI / 2).translate(stackX + dx, top + 0.008, gz + 0.16), METAL);
    hard.add(new THREE.CircleGeometry(0.035, 24).rotateX(-Math.PI / 2).translate(stackX + dx, top + 0.0075, gz + 0.16), '#030304');
  }
  // 공조 조절기
  for (const dx of [-0.06, 0, 0.06]) {
    const y = dashBottom + 0.035;
    hard.add(new THREE.CylinderGeometry(0.019, 0.021, 0.02, 28).rotateX(Math.PI / 2 - 0.2).translate(stackX + 0.02 + dx, y, dashRear + 0.07), '#1c1e21');
    hard.add(new THREE.TorusGeometry(0.02, 0.0022, 8, 28).rotateX(-0.2).translate(stackX + 0.02 + dx, y, dashRear + 0.079), METAL);
  }

  // 핸들 기둥
  const tilt = -0.45;
  const axis = V(0, -Math.sin(tilt), Math.cos(tilt));
  const hub = V(eye.x, wheelY, wheelZ);
  soft.add(rod([hub.clone().addScaledVector(axis, -0.03), hub.clone().addScaledVector(axis, -0.3)], 0.045, 0.04, undefined, 14, 3), BLACK);
  for (const sx of [-1, 1]) {
    const a = hub.clone().addScaledVector(axis, -0.055);
    hard.add(rod([a.clone(), a.clone().add(V(sx * 0.1, 0.008, -0.01)), a.clone().add(V(sx * 0.15, 0.02, -0.015))], 0.007, 0.006), '#1a1b1d');
  }

  // 앞유리 기둥과 천장 테두리: 차체 곡면을 그대로 따라간다
  const sTop = s.sAt(s.height - 0.06, 0);
  for (const f of [1, -1]) {
    const path = Array.from({ length: 34 }, (_, i) => { const p = s.cabinPoint(0.02 + 0.8 * (i / 33), 1); return V((p.x - 0.035) * f, p.y - 0.012, p.z + 0.012); });
    soft.add(rod(path, 0.026, 0.022, V(f, 0.4, 0).normalize(), 14, 2.6), LINER, () => 0.8);
  }
  const roofEnd = Math.min(seatZ + 1, line[line.length - 2][0] + 0.1);
  const sEnd = 0.86;
  soft.add(sheet(30, 24, (u, v) => {
    const t = Math.abs(u * 2 - 1);
    const p = s.cabinPoint(sTop - 0.015 + (sEnd - sTop) * v, 1 + Math.acos(Math.min(1, t) ** 1.8) / (Math.PI / 2));
    return V((p.x - 0.02 * t) * Math.sign(u * 2 - 1), p.y - 0.035, p.z);
  }), LINER, () => 0.8);
  // 햇빛 가리개와 룸미러
  const visor = s.cabinPoint(sTop + 0.02, 2);
  for (const sx of [eye.x, -eye.x]) soft.add(block(0.36, 0.01, 0.12, 0.0045, 2).rotateX(0.16).translate(sx, visor.y - 0.046, visor.z + 0.08), LINER, () => 0.92);
  const m = s.cabinPoint(sTop - 0.02, 2);
  hard.add(rod([V(0, m.y - 0.03, m.z + 0.01), V(0, m.y - 0.07, m.z + 0.05), V(0, m.y - 0.1, m.z + 0.06)], 0.008), '#17181a');
  hard.add(block(0.2, 0.06, 0.022, 0.011, 3).translate(0, m.y - 0.11, m.z + 0.075), '#17181a');

  // 문 안쪽: 위는 가죽, 가운데 패널, 팔걸이, 손잡이, 스피커
  const doorEnd = seatZ + 0.8;
  for (const f of [1, -1]) {
    const belt = (z: number): number => s.belt(z) - 0.005;
    const prof2 = spline([[0, 0.02], [0.05, 0.055], [0.14, 0.06], [0.3, 0.05], [0.38, 0.1], [0.46, 0.105], [0.56, 0.06], [1, 0.04]]);
    soft.add(sheet(26, 26, (u, v) => {
      const z = THREE.MathUtils.lerp(footFront, doorEnd, f > 0 ? u : 1 - u);
      const near = THREE.MathUtils.smoothstep(z, dashRear - 0.05, dashRear + 0.15);
      const h = v * (belt(z) - floor);
      return V(f * (base - 0.03 - THREE.MathUtils.lerp(0.03, prof2(v), near)), belt(z) - h, z);
    }), trim.dash, (p) => 0.5 + 0.5 * THREE.MathUtils.smoothstep(p.y, floor, s.belt(p.z) - 0.1));
    // 문 윗단: 차체 어깨와 실내가 만나는 이음새를 덮는다
    soft.add(rod(Array.from({ length: 12 }, (_, i) => { const z = THREE.MathUtils.lerp(front + spec.cabin.bow[0] * 0.8, doorEnd, i / 11); return V(f * (base - 0.05), belt(z) + 0.012, z); }), 0.072, 0.014, undefined, 12, 3), trim.dash);
    const dx = f * (base - 0.03);
    const h = belt(seatZ) - floor;
    soft.add(block(0.02, h * 0.17, 0.62, 0.008, 2).translate(dx - f * 0.055, belt(seatZ) - h * 0.24, seatZ + 0.05), trim.seat);
    hard.add(block(0.012, 0.02, 0.6, 0.005, 2).translate(dx - f * 0.066, belt(seatZ) - h * 0.14, seatZ + 0.05), METAL);
    hard.add(rod([V(dx - f * 0.06, belt(0) - h * 0.2, seatZ - 0.22), V(dx - f * 0.085, belt(0) - h * 0.2, seatZ - 0.2), V(dx - f * 0.085, belt(0) - h * 0.2, seatZ - 0.12)], 0.006, 0.009), METAL);
    hard.add(new THREE.CircleGeometry(0.08, 28).rotateY(-f * Math.PI / 2).translate(dx - f * 0.062, floor + h * 0.26, seatZ - 0.3), '#101113');
  }

  const group = new THREE.Group();
  group.visible = false;
  const softMat = reflect(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, bumpMap: leather(), bumpScale: 0.9, side: THREE.DoubleSide, envMapIntensity: 0.55, emissive: '#07080b' }));
  const hardMat = reflect(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.24, metalness: 0.55, envMapIntensity: 0.7 }));
  const mirrorMat = reflect(new THREE.MeshStandardMaterial({ color: '#8b9aa3', roughness: 0.06, metalness: 1 }));
  for (const [g, mat] of [[soft.build(), softMat], [hard.build(), hardMat], [block(0.184, 0.046, 0.004, 0.0018, 2).translate(0, m.y - 0.11, m.z + 0.0865), mirrorMat]] as const) {
    const mesh = new THREE.Mesh(g, mat);
    // 지붕이 드리우는 그늘을 받는다
    mesh.receiveShadow = true;
    group.add(mesh);
  }

  // 계기판과 가운데 화면
  const quad = (w: number, h: number, u0: number, u1: number, v0 = 0, v1 = 1): THREE.PlaneGeometry => {
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv;
    for (let i = 0; i < 4; i++) uv.setXY(i, u0 + uv.getX(i) * (u1 - u0), v0 + uv.getY(i) * (v1 - v0));
    return g;
  };
  const dial = new THREE.MeshBasicMaterial({ map: gaugeTexture(!!trim.retro, Math.ceil((DRIVETRAINS[spec.id].max * 3.6 + 30) / 40) * 40) });
  const gauges = new THREE.Mesh(quad(0.25, 0.129, 0, 0.5, 0.156, 0.844), dial);
  gauges.position.set(eye.x, gy, dashRear + 0.062);
  gauges.rotation.x = -0.2;
  group.add(gauges);
  if (!trim.retro) {
    const screen = new THREE.Group();
    screen.position.set(stackX + 0.02, dashTop + 0.055, dashRear + 0.02);
    screen.rotation.x = -0.12;
    screen.add(new THREE.Mesh(new Bin().add(block(0.27, 0.16, 0.012, 0.005, 2), '#0a0b0c').build(), hardMat));
    const face = new THREE.Mesh(quad(0.256, 0.146, 0.5, 1), dial);
    face.position.z = 0.0065;
    screen.add(face);
    group.add(screen);
  }

  // 핸들: 자기 축(z)으로 돌도록 기울인 받침 안에 넣는다
  const w = new Bin();
  const R = trim.retro ? 0.185 : 0.175;
  w.add(new THREE.TorusGeometry(R, trim.retro ? 0.011 : 0.0155, 14, 56), trim.retro ? '#d9d0bb' : '#101113');
  if (trim.retro) {
    for (const a of [0.2, Math.PI - 0.2, -Math.PI / 2]) w.add(rod([V(Math.cos(a) * 0.03, Math.sin(a) * 0.03, 0.004), V(Math.cos(a) * R, Math.sin(a) * R, 0)], 0.012, 0.004, V(0, 0, 1), 10, 3), '#c4c7ca');
    w.add(new THREE.SphereGeometry(0.048, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.55, 1).rotateX(Math.PI / 2).translate(0, 0, 0.004), '#d9d0bb');
    w.add(new THREE.CylinderGeometry(0.02, 0.02, 0.006, 28).rotateX(Math.PI / 2).translate(0, 0, 0.03), '#c4c7ca');
  } else {
    for (const sx of [-1, 1]) {
      w.add(rod([V(sx * 0.05, -0.012, -0.004), V(sx * 0.11, -0.016, -0.006), V(sx * R, -0.004, 0)], 0.026, 0.009, V(0, 0, 1), 12, 3), '#131416');
      w.add(rod([V(sx * 0.075, -0.012, 0.006), V(sx * 0.135, -0.012, 0.004)], 0.014, 0.004, V(0, 0, 1), 12, 3), '#2b2e33');
    }
    w.add(rod([V(0, -0.05, -0.004), V(0, -R, 0)], 0.022, 0.008, V(0, 0, 1), 12, 3), '#8f9398');
    w.add(block(0.135, 0.11, 0.045, 0.021, 4).translate(0, -0.014, -0.002), '#141517');
    w.add(new THREE.CylinderGeometry(0.017, 0.017, 0.004, 28).rotateX(Math.PI / 2).translate(0, -0.008, 0.021), '#b9bcc0');
  }
  const steering = new THREE.Mesh(w.build(), reflect(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, envMapIntensity: 0.6 })));
  steering.receiveShadow = true;
  const mount = new THREE.Group();
  mount.position.copy(hub);
  mount.rotation.x = tilt;
  mount.add(steering);
  group.add(mount);

  // 실내는 화면을 크게 덮는다. 먼저 그려 뒤에 가려진 풍경은 칠하지 않는다
  group.traverse((o) => { o.renderOrder = -1; });
  return { group, steering, eye, maxBack: Math.max(0, roofEnd - seatZ - 0.2), dial, hidden: [] };
}
