import type * as THREE from 'three';

/** 모양을 성기게 줄이는 계산에 넘길 값. extra = 꼭짓점마다 width개씩 이어 붙인 속성 */
export interface LodInput { position: Float32Array; extra: Float32Array; width: number; index: Uint32Array }

/** 면이 휘거나 무늬가 밀리는 것도 어긋남으로 친다. 속성 하나가 1만큼 달라지는 것이 몇 m 어긋난 셈인지. */
const WEIGHTS: Record<string, number> = { normal: 0.01, color: 0.01, uv: 1 };

export function lodInput(g: THREE.BufferGeometry): LodInput {
  const p = g.attributes.position;
  const used = Object.entries(WEIGHTS).filter(([name]) => g.attributes[name]);
  const width = used.reduce((n, [name]) => n + (name === 'uv' ? 2 : 3), 0);
  const extra = new Float32Array(p.count * width);
  let at = 0;
  for (const [name, weight] of used) {
    const a = g.attributes[name], size = name === 'uv' ? 2 : 3;
    for (let i = 0; i < p.count; i++) for (let c = 0; c < size; c++) extra[i * width + at + c] = a.getComponent(i, c) * weight;
    at += size;
  }
  return { position: p.array as Float32Array, extra, width, index: new Uint32Array(g.index!.array) };
}
