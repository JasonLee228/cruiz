import * as THREE from 'three';
import { asset } from '../asset';
import { reflect } from '../world/reflect'; // 워커에서도 쓰므로 사진을 받는 light.ts는 부르지 않는다
import { SURFACE } from './paint';

/**
 * scripts/cars에서 만든 차 모델을 읽는다. 한 파일에 차체, 유리, 앞뒤 바퀴가 들어 있고,
 * 꼭짓점마다 재질 번호와 주변에 가린 정도(그늘)가 구워져 있다. 색과 광택은 여기서 정한다.
 */

/** 색, 거칠기, 금속, 투명막, 빛나는 세기, 특별한 무늬(1 메탈릭 알갱이, 2 탄소섬유) 또는 유리의 진하기 */
type Tone = [color: string, rough: number, metal?: number, coat?: number, glow?: number, extra?: number];
const BASE: Record<string, Tone> = {
  gap: ['#050505', 0.9], black: ['#070708', 0.7], trim: ['#101113', 0.5], under: ['#0b0b0c', 0.9], well: ['#050505', 1], grille: ['#0a0a0b', 0.6],
  frame: ['#060607', 0.08, 0, 1], glass: ['#030505', 0.02, 0, 1, 0, 0.72], lens: ['#020304', 0.02, 0, 1, 0, 0.06],
  lampdark: ['#0d0708', 0.12, 0, 1], taillight: ['#ff1408', 0.25, 0, 1, 1.6], drl: ['#eef4ff', 0.2, 0, 1, 1.2], daylight: ['#f3f7ff', 0.2, 0, 1, 1.6], bulb: ['#dfe8f2', 0.05, 1, 1, 0.5],
  reflector: ['#5c0508', 0.15, 0, 1, 0.1], chrome: ['#d5d8da', 0.16, 0.65, 1], steel: ['#a9a39b', 0.24, 0.6, 1], mirror: ['#cfd8de', 0.03, 1],
  tyre: ['#131314', 0.86], disc: ['#8d8f92', 0.3, 1], dark: ['#1a1b1d', 0.4, 0.6], cabin: ['#0f1011', 0.8], seat: ['#17181a', 0.85],
  plate: ['#d9d9d2', 0.45], ink: ['#0a0c14', 0.5],
};
export type Look = Record<string, Tone>;
/** 운전석 뷰에는 따로 만든 실내가 있어 숨기는 재질 */
const INSIDE = ['cabin', 'seat'];
/** 이보다 뒤(z)는 운전석에서 안쪽 면이 보이는 자리 */
const DOORS = -1.1;

interface Group { v: number; i: number; lo: number[]; hi: number[] }
export interface CarMesh {
  body: THREE.BufferGeometry;
  inside: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  /** 앞바퀴와 뒷바퀴. 바깥쪽이 +x */
  wheel: [THREE.BufferGeometry, THREE.BufferGeometry];
  /** 오른쪽 앞바퀴와 뒷바퀴의 중심 */
  at: [number, number, number][];
  mats: string[];
}

const loaded = new Map<string, CarMesh>();
const loading = new Map<string, Promise<void>>();
export const carMesh = (id: string): CarMesh | undefined => loaded.get(id);

/** 모델 파일을 받는다. 실패하면 다음에 고를 때 다시 받는다. */
export function loadCar(id: string, url = asset(`cars/${id}.car`)): Promise<void> {
  let p = loading.get(id);
  if (!p) {
    p = fetch(url)
      .then((r) => { if (!r.ok || !r.body) throw new Error(`${r.status}`); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); })
      .then((b) => { loaded.set(id, parse(b)); });
    p.catch(() => loading.delete(id));
    loading.set(id, p);
  }
  return p;
}

function parse(buf: ArrayBuffer): CarMesh {
  const n = new DataView(buf).getUint32(0, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as { mats: string[]; groups: Record<string, Group>; wheels: [number, number, number][] };
  let o = 4 + n;
  const words = (count: number): Uint16Array => { const a = new Uint16Array(buf.slice(o, o + count * 2)); o += count * 2; return a; };
  const bytes = (count: number): Uint8Array => { const a = new Uint8Array(buf, o, count); o += count; return a; };
  const out: Record<string, THREE.BufferGeometry> = {};
  for (const [name, { v, i, lo, hi }] of Object.entries(head.groups)) {
    const position = new Float32Array(v * 3);
    for (let c = 0; c < 3; c++) {
      const d = words(v);
      for (let k = 0, q = 0; k < v; k++) { q = (q + d[k]) & 0xffff; position[k * 3 + c] = lo[c] + (q / 65535) * (hi[c] - lo[c]); }
    }
    const normal = new Int16Array(v * 4);
    for (let c = 0; c < 3; c++) { const d = words(v); for (let k = 0; k < v; k++) normal[k * 4 + c] = ((d[k] << 16) >> 16) * 32; }
    const mat = bytes(v), shade = bytes(v);
    const tag = new Uint8Array(v * 4);
    for (let k = 0; k < v; k++) { tag[k * 4] = mat[k]; tag[k * 4 + 1] = shade[k]; }
    const [a, b, c] = [bytes(i), bytes(i), bytes(i)];
    const index = new Uint32Array(i);
    for (let k = 0, q = 0; k < i; k++) { const z = a[k] | (b[k] << 8) | (c[k] << 16); index[k] = q += (z >>> 1) ^ -(z & 1); }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
    g.setAttribute('tag', new THREE.BufferAttribute(tag, 4));
    g.setIndex(new THREE.BufferAttribute(index, 1));
    g.computeBoundingSphere();
    out[name] = g;
  }
  // 실내는 같은 꼭짓점을 나눠 쓰는 다른 메시로 뗀다
  const hide = new Set(INSIDE.map((m) => head.mats.indexOf(m)));
  const edge = new Set(['gap', 'black'].map((m) => head.mats.indexOf(m))), at = out.body.attributes.position; // 문틈과 유리 테두리는 안에서 보면 검은 실처럼 떠 보여 함께 뗀다
  const tag = out.body.attributes.tag.array, all = out.body.index!.array;
  const [seen, inner]: [number[], number[]] = [[], []];
  for (let k = 0; k < all.length; k += 3) (hide.has(tag[all[k] * 4]) || (edge.has(tag[all[k] * 4]) && at.getZ(all[k]) > DOORS) ? inner : seen).push(all[k], all[k + 1], all[k + 2]);
  const inside = out.body.clone();
  inside.userData = {}; // clone은 userData를 나눠 쓴다. 성긴 모양(lod.ts)은 메시마다 다르다
  for (const key of Object.keys(out.body.attributes)) inside.setAttribute(key, out.body.attributes[key]);
  inside.setIndex(new THREE.BufferAttribute(new Uint32Array(inner), 1));
  out.body.setIndex(new THREE.BufferAttribute(new Uint32Array(seen), 1));
  return { body: out.body, inside, glass: out.glass, wheel: [out.wheel0, out.wheel1], at: head.wheels, mats: head.mats };
}

const MAX = 40;
/** 차체 위에 얇게 붙은 글자와 띠. 멀리서 차체를 성기게 그리면(lod.ts) 몇 mm 묻히므로 깊이만 살짝 앞으로 당긴다. */
const DECALS = ['stripe', 'ink', 'chrome'];
/** 재질 번호로 색과 광택을 찾는 재질 두 벌: 불투명한 곳과 유리 */
export function carMaterials(mesh: Pick<CarMesh, 'mats'>, look: Look, glow: { value: number }): { body: THREE.MeshPhysicalMaterial; wheel: THREE.MeshPhysicalMaterial; glass: THREE.MeshPhysicalMaterial } {
  const tone = Array.from({ length: MAX }, () => new THREE.Vector4(0, 0, 0, 0));
  const finish = Array.from({ length: MAX }, () => new THREE.Vector4(1, 0, 0, 0));
  const raise = Array.from({ length: MAX }, (_, i) => (DECALS.includes(mesh.mats[i]) ? 0.008 : 0));
  const c = new THREE.Color();
  mesh.mats.forEach((m, i) => {
    const [color, rough, metal = 0, coat = 0, light = 0, extra = 0] = look[m] ?? BASE[m] ?? ['#ff00ff', 1];
    c.set(color);
    tone[i].set(c.r, c.g, c.b, extra);
    finish[i].set(rough, metal, coat, light);
  });
  const build = (glass: boolean, side: THREE.Side = THREE.FrontSide): THREE.MeshPhysicalMaterial => {
    const m = reflect(new THREE.MeshPhysicalMaterial({
      roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.02, side,
      ...(glass ? { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } : {}), // 유리는 색이 비쳐도 반사는 온전히 남는다
      shadowSide: THREE.DoubleSide,
    }));
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, { glow, tone: { value: tone }, finish: { value: finish }, raise: { value: raise } });
      s.vertexShader = s.vertexShader
        .replace('#include <project_vertex>', `#include <project_vertex>
          if (raise[id] > 0.0) { vec4 q = projectionMatrix * vec4(mvPosition.xyz * (1.0 - raise[id] / length(mvPosition.xyz)), 1.0); gl_Position.z = q.z / q.w * gl_Position.w; }`)
        .replace('void main() {', `attribute vec4 tag; uniform vec4 tone[${MAX}]; uniform vec4 finish[${MAX}]; uniform float raise[${MAX}];
          varying vec4 vTone; varying vec4 vFinish; varying float vOpen; varying vec3 vAt; varying vec3 vFacing;
          void main() { int id = int(tag.x + 0.5); vTone = tone[id]; vFinish = finish[id]; vOpen = tag.y / 255.0; vAt = position; vFacing = normal;`);
      s.fragmentShader = s.fragmentShader
        .replace('void main() {', `${SURFACE}\nvarying vec4 vTone; varying vec4 vFinish; varying float vOpen;\nvoid main() {`)
        .replace('#include <color_fragment>', glass ? 'diffuseColor = vTone;' : 'diffuseColor.rgb = vTone.rgb;')
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = vFinish.x;
          ${glass ? '' : `if (vTone.a > 1.5) { vec2 w = carbonWeave(vAt, vFacing, vViewPosition); diffuseColor.rgb = vec3(w.x); roughnessFactor = w.y; }`}`)
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vFinish.y; totalEmissiveRadiance += diffuseColor.rgb * vFinish.w * glow;')
        .replace('#include <clearcoat_normal_fragment_begin>', `#include <clearcoat_normal_fragment_begin>
          ${glass ? '' : `if (vTone.a > 0.5 && vTone.a < 1.5) {
            vec3 q = vAt * 700.0;
            float seen = 1.0 - smoothstep(0.6, 2.2, length(fwidth(q)));
            if (seen > 0.0) normal = normalize(normal + (hash3(floor(q)) - 0.5) * 0.5 * seen);
          }`}`)
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat = vFinish.z;')
        // 틈과 구석은 하늘빛도, 비치는 하늘도 덜 받는다
        .replace('#include <aomap_fragment>', `
          reflectedLight.indirectDiffuse *= vOpen;
          float open = smoothstep(0.08, 0.75, vOpen);
          reflectedLight.indirectSpecular *= open;
          clearcoatSpecularIndirect *= open;`);
      // 비스듬히 볼수록 하늘이 비쳐 속이 덜 보인다
      if (glass) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'diffuseColor.a = mix(diffuseColor.a, 1.0, pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 4.0));\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => (glass ? 'car-glass' : 'car-body');
    return m;
  };
  return { body: build(false), wheel: build(false, THREE.DoubleSide), glass: build(true) };
}
