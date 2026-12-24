import * as THREE from 'three';
import { lodInput } from '../lodInput';
import { simplify } from '../simplify';
import { buildExterior } from './exterior';
import { carMesh, loadCar } from './model';
import type { CarSpec } from './models';

/** 다른 차의 모양을 만드는 워커. 내 차와 같은 모델을 한 덩어리로 합치고, 거리별로 성긴 모양만 남겨 돌려준다. */

export interface ShapeRequest { spec: CarSpec; url?: string; errors: number[] }
export interface ShapeReply {
  attributes: Record<string, { array: THREE.TypedArray; size: number; normalized: boolean }>;
  levels: Uint32Array[];
  /** 모델 파일로 그리는 차의 재질 이름 */
  mats?: string[];
  /** 코드로 그리는 차의 도장 그림: 색, 높이·거칠기·금속 */
  images?: ImageBitmap[];
}

interface Part { g: THREE.BufferGeometry; at?: [number, number, number]; keep?: (vertex: number) => boolean }
/** 부품을 한 덩어리로 합친다. at이 있으면 바퀴로, 셰이더가 hub(높이, 앞뒤)를 축으로 돌린다. 왼쪽 바퀴는 뒤집어 놓는다. */
function weld(parts: Part[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  const total = parts.reduce((n, p) => n + p.g.attributes.position.count, 0);
  const hub = new Float32Array(total * 2);
  const index: number[] = [];
  for (const [name, a] of Object.entries(parts[0].g.attributes) as [string, THREE.BufferAttribute][]) {
    const size = a.itemSize;
    const array = new (a.array.constructor as new (n: number) => THREE.TypedArray)(total * size);
    let o = 0;
    for (const { g, at } of parts) {
      const from = g.attributes[name] as THREE.BufferAttribute;
      array.set(from.array, o * size);
      if (at) for (let i = o; i < o + from.count; i++) {
        if (at[0] < 0 && (name === 'position' || name === 'normal')) array[i * size] *= -1;
        if (name === 'position') for (let k = 0; k < 3; k++) array[i * 3 + k] += at[k];
      }
      o += from.count;
    }
    out.setAttribute(name, new THREE.BufferAttribute(array, size, a.normalized));
  }
  let o = 0;
  for (const { g, at, keep } of parts) {
    const n = g.attributes.position.count, idx = g.index!.array;
    if (at) for (let i = o; i < o + n; i++) { hub[i * 2] = at[1]; hub[i * 2 + 1] = at[2]; }
    const flip = at && at[0] < 0;
    for (let i = 0; i < idx.length; i += 3) {
      if (keep && !keep(idx[i])) continue;
      index.push(o + idx[i], o + idx[i + (flip ? 2 : 1)], o + idx[i + (flip ? 1 : 2)]);
    }
    o += n;
  }
  out.setAttribute('hub', new THREE.BufferAttribute(hub, 2));
  out.setIndex(new THREE.BufferAttribute(new Uint32Array(index), 1));
  return out;
}

async function shape({ spec, url }: ShapeRequest): Promise<{ g: THREE.BufferGeometry; mats?: string[]; images?: ImageBitmap[] }> {
  if (url) {
    await loadCar(spec.id, url);
    const m = carMesh(spec.id)!;
    const lens = m.mats.indexOf('lens'), tag = m.glass.attributes.tag;
    // 유리는 짙은 색으로 막아 차체와 함께 그린다. 등을 덮는 투명한 렌즈는 뺀다.
    const parts: Part[] = [{ g: m.body }, { g: m.glass, keep: (i) => tag.getX(i) !== lens }];
    m.at.forEach(([x, y, z], i) => { for (const f of [-1, 1]) parts.push({ g: m.wheel[i], at: [f * x, y, z] }); });
    return { g: weld(parts), mats: m.mats };
  }
  const e = buildExterior(spec, { value: 0 }, 1024);
  const x = spec.body.width / 2 - spec.wheel.width / 2 - 0.012;
  const parts: Part[] = [{ g: e.body }];
  for (const z of spec.body.axles) for (const f of [-1, 1]) parts.push({ g: e.wheel, at: [f * x, spec.wheel.r, z] });
  const { map, roughnessMap } = e.material as THREE.MeshPhysicalMaterial;
  const images = await Promise.all([map!, roughnessMap!].map((t) => createImageBitmap(t.image as OffscreenCanvas, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' })));
  return { g: weld(parts), images };
}

/** 성긴 모양들이 쓰는 꼭짓점만 남긴다. levels의 번호도 새로 매긴다. */
function compact(g: THREE.BufferGeometry, levels: Uint32Array[]): ShapeReply['attributes'] {
  const count = g.attributes.position.count;
  const slot = new Int32Array(count).fill(-1), used: number[] = [];
  for (const l of levels) for (let i = 0; i < l.length; i++) {
    if (slot[l[i]] < 0) slot[l[i]] = used.push(l[i]) - 1;
    l[i] = slot[l[i]];
  }
  return Object.fromEntries(Object.entries(g.attributes as Record<string, THREE.BufferAttribute>).map(([name, a]) => {
    const size = a.itemSize, array = new (a.array.constructor as new (n: number) => THREE.TypedArray)(used.length * size);
    used.forEach((from, to) => { for (let c = 0; c < size; c++) array[to * size + c] = a.array[from * size + c]; });
    return [name, { array, size, normalized: a.normalized }];
  }));
}

self.onmessage = async ({ data }: MessageEvent<ShapeRequest>) => {
  try {
    const { g, mats, images } = await shape(data);
    const levels = await simplify(lodInput(g), data.errors);
    const reply: ShapeReply = { attributes: compact(g, levels), levels, mats, images };
    self.postMessage(reply, { transfer: [...Object.values(reply.attributes).map((a) => a.array.buffer as ArrayBuffer), ...levels.map((l) => l.buffer as ArrayBuffer), ...(images ?? [])] });
  } catch (e) {
    self.postMessage(String(e));
  }
};
