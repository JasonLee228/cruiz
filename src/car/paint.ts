import * as THREE from 'three';
import { reflect } from '../world/light';

/** 표면 재질 하나. c 색, r 거칠기, m 금속성, h 높이(0.5가 기준, 낮으면 파인 틈), glow 밤에 켜지는 정도 */
export interface Finish { c: string | CanvasGradient; r: number; m?: number; h?: number; glow?: number }

export const CHROME: Finish = { c: '#d6d9dc', r: 0.1, m: 1 };
export const GLASS: Finish = { c: '#0b0f12', r: 0.04 };
export const RUBBER: Finish = { c: '#0d0d0e', r: 0.55 };
export const PLASTIC: Finish = { c: '#17181a', r: 0.62 };
export const GAP: Finish = { c: '#050506', r: 0.7, h: 0 };
/** 탄소섬유. 거칠기 0은 셰이더에게 직조 무늬를 그리라는 표시다 */
export const CARBON: Finish = { c: '#ffffff', r: 0 };
/** 작은 부품이 통째로 가져다 쓰는 단색 칸 */
export const SWATCHES = {
  paint: null as Finish | null, upper: null as Finish | null,
  chrome: CHROME, plastic: PLASTIC, under: { c: '#060607', r: 0.95 } as Finish, glass: GLASS,
  tyre: { c: '#121213', r: 0.9 } as Finish, alloy: { c: '#a9adb2', r: 0.28, m: 0.9 } as Finish,
  gunmetal: { c: '#34373b', r: 0.35, m: 0.85 } as Finish, steel: { c: '#8b8d8f', r: 0.35, m: 1 } as Finish,
  caliper: { c: '#a81414', r: 0.35 } as Finish, lamp: { c: '#fff6e2', r: 0.06, glow: 1 } as Finish,
  bowl: { c: '#c3c8cc', r: 0.16, m: 0.9 } as Finish, red: { c: '#8f0d0a', r: 0.08, glow: 0.75 } as Finish,
  amber: { c: '#b4540a', r: 0.1, glow: 0.12 } as Finish, cream: { c: '#e9e3d2', r: 0.35 } as Finish,
  gloss: { c: '#0a0b0d', r: 0.16 } as Finish, drl: { c: '#f4f8ff', r: 0.1, glow: 1 } as Finish,
  tail: { c: '#ff2413', r: 0.1, glow: 1 } as Finish, seat: { c: '#2b2b2f', r: 0.7 } as Finish,
  mirror: { c: '#9fb0bb', r: 0.03, m: 1 } as Finish, rim: { c: '#8c0c15', r: 0.24, m: 0.6 } as Finish,
  yellow: { c: '#d9a208', r: 0.35 } as Finish, white: { c: '#e6e7e6', r: 0.4 } as Finish,
  carbon: CARBON, disc: { c: '#9a9da0', r: 0.42, m: 1 } as Finish,
};
export type Swatch = keyof typeof SWATCHES;
export type View = 'side' | 'front' | 'rear' | 'top';
export type Pt = [number, number];

/** 스스로 빛나거나 유리 속에 든 재질. 구석이라고 어둡게 하지 않는다 */
export const LIT = new Set<Swatch>(['lamp', 'bowl', 'red', 'amber', 'drl', 'tail', 'mirror', 'chrome', 'gunmetal']);

const CELL = 48;

/**
 * 차체 도장. 옆·앞·뒤·위에서 본 그림을 미터 좌표로 그려 차체 면에 투영한다.
 * 창문, 문틈, 등화류처럼 경계가 또렷해야 하는 것을 그림으로 처리해 차체 전체를 한 번에 그린다.
 * 색 그림 한 장과, 높이(R)·거칠기(G)·금속성 또는 발광(B)을 담은 그림 한 장.
 */
export class Paint {
  private color: CanvasRenderingContext2D;
  private surf: CanvasRenderingContext2D;
  private k: number;
  private w: number;
  private hgt: number;
  private origin: Record<View, Pt>;
  private readonly swatches: Swatch[] = Object.keys(SWATCHES) as Swatch[];

  constructor(private len: number, private wid: number, private top: number, paint: Finish, upper: Finish, size = 2048) {
    this.w = size;
    this.k = size / Math.max(len, wid * 2 + 0.05);
    const row = Math.ceil(top * this.k);
    this.hgt = Math.min(size, CELL + row * 2 + Math.ceil((wid / 2) * this.k) + 12);
    const fit = (size - CELL - 12) / (top * 2 + wid / 2);
    if (this.k > fit) this.k = fit;
    const r = Math.ceil(top * this.k);
    this.origin = { side: [0, CELL], front: [0, CELL + r], rear: [Math.ceil(wid * this.k) + 8, CELL + r], top: [0, CELL + r * 2 + 10] };
    const mk = (): CanvasRenderingContext2D => {
      const c = document.createElement('canvas');
      c.width = this.w; c.height = this.hgt;
      return c.getContext('2d')!;
    };
    this.color = mk();
    this.surf = mk();
    for (const c of [this.color, this.surf]) { c.lineJoin = 'round'; c.lineCap = 'round'; }
    this.apply(paint, (c) => c.fillRect(0, 0, this.w, this.hgt));
    this.swatches.forEach((s, i) => this.apply(SWATCHES[s] ?? (s === 'upper' ? upper : paint), (c) => c.fillRect(i * CELL, 0, CELL, CELL)));
  }

  /** 한 재질로 두 그림에 같은 모양을 그린다 */
  private apply(f: Finish, draw: (c: CanvasRenderingContext2D) => void): void {
    const b = f.glow ? 128 + f.glow * 127 : (f.m ?? 0) * 126;
    const s = `rgb(${Math.round((f.h ?? 0.5) * 255)},${Math.round(f.r * 255)},${Math.round(b)})`;
    this.color.fillStyle = this.color.strokeStyle = f.c;
    this.surf.fillStyle = this.surf.strokeStyle = s;
    draw(this.color);
    draw(this.surf);
  }

  /** 이후 그리기를 한 방향의 미터 좌표로 바꾼다. 옆·위는 [z, y|x], 앞·뒤는 [x, y] */
  view(v: View): this {
    const [ox, oy] = this.origin[v];
    const k = this.k;
    const h = v === 'top' ? this.wid / 2 : this.top;
    const w = v === 'side' || v === 'top' ? this.len : this.wid;
    for (const c of [this.color, this.surf]) {
      c.restore(); c.save();
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.beginPath();
      // 위 그림은 차 가운데 선 너머까지 조금 더 그려, 가운데에서 이웃 그림이 번지지 않게 한다
      c.rect(ox, oy - (v === 'top' ? 8 : 0), w * k + 3, h * k + (v === 'top' ? 8 : 0));
      c.clip();
      if (v === 'top') c.setTransform(k, 0, 0, k, ox + (this.len / 2) * k, oy);
      else c.setTransform(v === 'front' ? -k : k, 0, 0, -k, ox + (w / 2) * k, oy + this.top * k);
    }
    return this;
  }

  fill(p: Path2D, f: Finish): void { this.apply(f, (c) => c.fill(p)); }
  line(p: Path2D, width: number, f: Finish): void { this.apply(f, (c) => { c.lineWidth = width; c.stroke(p); }); }
  /**
   * 차체를 뚫는다. 0이면 구멍, 0과 1 사이면 그 진하기의 유리가 된다.
   * 차체는 이 자리를 그리지 않고, 유리는 뒤에 따로 겹쳐 그린다 (Exterior.glass).
   */
  cut(q: Path2D, tint = '0,0,0', alpha = 0): void {
    this.apply({ c: '#000', r: 0.04 }, (c) => {
      if (c === this.color) { c.globalCompositeOperation = 'destination-out'; c.fill(q); c.globalCompositeOperation = 'source-over'; c.fillStyle = `rgba(${tint},${alpha})`; }
      c.fill(q);
    });
  }
  /** 거칠기는 그대로 두고 색만 어둡게 덧칠한다 */
  shade(p: Path2D, c: string | CanvasGradient): void { this.color.fillStyle = c; this.color.fill(p); }
  /** 문틈·보닛 틈: 가는 어두운 홈 */
  gap(...pts: Pt[]): void { this.line(curve(pts), 0.008, GAP); }
  clip(p: Path2D, draw: () => void): void {
    for (const c of [this.color, this.surf]) { c.save(); c.clip(p); }
    draw();
    for (const c of [this.color, this.surf]) c.restore();
  }
  gradient(a: Pt, b: Pt, ...stops: [number, string][]): CanvasGradient {
    const g = this.color.createLinearGradient(...a, ...b);
    for (const [t, c] of stops) g.addColorStop(t, c);
    return g;
  }
  radial(at: Pt, r: number, ...stops: [number, string][]): CanvasGradient {
    const g = this.color.createRadialGradient(...at, 0, ...at, r);
    for (const [t, c] of stops) g.addColorStop(t, c);
    return g;
  }
  text(s: string, x: number, y: number, size: number, f: Finish, font = '700', flip = false): void {
    this.apply(f, (c) => {
      c.save();
      c.translate(x, y); c.scale(flip ? -size / 100 : size / 100, -size / 100);
      c.font = `${font} 100px "Helvetica Neue", Arial, sans-serif`;
      c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText(s, 0, 0);
      c.restore();
    });
  }

  uv(v: View, x: number, y: number, z: number): Pt {
    const [ox, oy] = this.origin[v];
    const k = this.k;
    const px = v === 'side' || v === 'top' ? z + this.len / 2 : (v === 'front' ? -x : x) + this.wid / 2;
    const py = v === 'top' ? Math.abs(x) : this.top - y;
    return [(ox + px * k) / this.w, 1 - (oy + py * k) / this.hgt];
  }
  swatch(s: Swatch): Pt {
    return [((this.swatches.indexOf(s) + 0.5) * CELL) / this.w, 1 - (CELL / 2) / this.hgt];
  }

  /** body 차체, glass 비치는 유리와 등 덮개, back 구멍과 유리 너머로 보이는 차체 안쪽 */
  material(glow: { value: number }): { body: THREE.MeshPhysicalMaterial; glass: THREE.MeshPhysicalMaterial; back: THREE.MeshBasicMaterial } {
    const tex = (c: CanvasRenderingContext2D): THREE.CanvasTexture => {
      const t = new THREE.CanvasTexture(c.canvas);
      t.anisotropy = 8;
      // 그림은 GPU에 올린 뒤에는 필요 없다. 캔버스 메모리를 돌려준다.
      t.onUpdate = () => { c.canvas.width = c.canvas.height = 1; t.onUpdate = null; };
      return t;
    };
    const map = tex(this.color);
    map.colorSpace = THREE.SRGBColorSpace;
    const surf = tex(this.surf);
    const body = reflect(new THREE.MeshPhysicalMaterial({
      alphaTest: 0.9, map, roughnessMap: surf, metalnessMap: surf, bumpMap: surf, bumpScale: 1.6,
      roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.03, vertexColors: true,
    }));
    body.onBeforeCompile = (s) => {
      s.uniforms.glow = glow;
      s.vertexShader = s.vertexShader
        .replace('void main() {', 'varying vec3 vAt; varying vec3 vFacing;\nvoid main() {\nvAt = position; vFacing = normal;');
      s.fragmentShader = s.fragmentShader
        .replace('void main() {', `${SURFACE}\nvoid main() {`)
        // color.r 손으로 넣은 그늘, color.g 주변에 가려 하늘빛이 덜 드는 정도 (shade.ts)
        .replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.r;')
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
          float carbon = 1.0 - smoothstep(0.006, 0.02, roughnessFactor);
          if (carbon > 0.0) {
            vec2 w = carbonWeave(vAt, vFacing, vViewPosition);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(w.x), carbon);
            roughnessFactor = mix(roughnessFactor, w.y, carbon);
          }`)
        .replace('#include <metalnessmap_fragment>', `
          float mg = texture2D(metalnessMap, vMetalnessMapUv).b * 2.0;
          float metalnessFactor = mg < 1.0 ? mg : 0.0;
          totalEmissiveRadiance += diffuseColor.rgb * max(mg - 1.0, 0.0) * glow;`)
        // 메탈릭 도장의 알갱이: 투명막 아래 면만 알갱이마다 조금씩 다른 쪽을 본다
        .replace('#include <clearcoat_normal_fragment_begin>', `#include <clearcoat_normal_fragment_begin>
          if (metalnessFactor > 0.1 && metalnessFactor < 0.8) {
            vec3 q = vAt * 700.0;
            float seen = 1.0 - smoothstep(0.6, 2.2, length(fwidth(q)));
            if (seen > 0.0) normal = normalize(normal + (hash3(floor(q)) - 0.5) * 0.5 * seen);
          }`)
        // 투명 도장막은 매끈한 면(도장·유리·크롬)에만 얹는다. 고무와 플라스틱은 무광으로 남긴다.
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= 1.0 - smoothstep(0.42, 0.55, roughnessFactor);')
        .replace('#include <aomap_fragment>', `
          reflectedLight.indirectDiffuse *= vColor.g;
          float mirrorOpen = smoothstep(0.1, 0.9, vColor.g);
          reflectedLight.indirectSpecular *= mirrorOpen;
          clearcoatSpecularIndirect *= mirrorOpen;`);
    };
    const glass = reflect(new THREE.MeshPhysicalMaterial({ map, roughness: 0.03, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, transparent: true, depthWrite: false }));
    glass.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader
        .replace('#include <map_fragment>', '#include <map_fragment>\nif (diffuseColor.a > 0.9 || diffuseColor.a < 0.05) discard;')
        // 비스듬히 볼수록 하늘이 비쳐 속이 덜 보인다
        .replace('#include <opaque_fragment>', 'diffuseColor.a = mix(diffuseColor.a, 1.0, pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 3.0));\n#include <opaque_fragment>');
    };
    const back = new THREE.MeshBasicMaterial({ map, alphaTest: 0.9, color: '#0b0b0c', side: THREE.BackSide });
    return { body, glass, back };
  }
}

const SURFACE = /* glsl */ `
uniform float glow;
varying vec3 vAt; varying vec3 vFacing;
vec3 hash3(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
/** 2x2 능직 탄소섬유. 가로 다발과 세로 다발이 보는 각도에 따라 번갈아 밝아진다. x 밝기, y 거칠기 */
vec2 carbonWeave(vec3 at, vec3 facing, vec3 toEye){
  vec3 f = abs(facing);
  vec2 p = f.y > f.x && f.y > f.z ? at.xz : f.x > f.z ? at.zy : at.xy;
  p = mat2(0.7071, 0.7071, -0.7071, 0.7071) * p / 0.011;
  vec2 cell = floor(p);
  float over = step(2.0, mod(cell.x + cell.y, 4.0));
  vec2 q = fract(p) - 0.5;
  vec3 e = normalize(toEye);
  float lean = over > 0.5 ? e.x * 0.7 + e.y * 0.7 : e.y * 0.7 - e.x * 0.7;
  float across = over > 0.5 ? q.x : q.y;
  float shine = (0.25 + 0.75 * smoothstep(-0.5, 0.7, lean)) * (1.0 - 2.2 * across * across);
  float seen = 1.0 - smoothstep(0.45, 1.3, max(fwidth(p.x), fwidth(p.y)));
  return vec2(mix(0.018, 0.005 + 0.048 * shine, seen), 0.34);
}`;

/** 점을 잇는 선 (닫지 않음) */
export function curve(pts: Pt[]): Path2D {
  const p = new Path2D();
  pts.forEach((q, i) => (i ? p.lineTo(...q) : p.moveTo(...q)));
  return p;
}

/** 모서리를 둥글린 다각형 */
export function shape(pts: Pt[], r = 0.02): Path2D {
  const p = new Path2D();
  const n = pts.length;
  const mid = (a: Pt, b: Pt): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  p.moveTo(...mid(pts[n - 1], pts[0]));
  for (let i = 0; i < n; i++) {
    const m = mid(pts[i], pts[(i + 1) % n]);
    p.arcTo(...pts[i], ...m, r);
    p.lineTo(...m);
  }
  p.closePath();
  return p;
}

export function circle(x: number, y: number, r: number): Path2D {
  const p = new Path2D();
  p.arc(x, y, r, 0, Math.PI * 2);
  return p;
}
export const mirror = (pts: Pt[]): Pt[] => pts.map(([x, y]) => [-x, y]);
