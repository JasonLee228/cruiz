import * as THREE from 'three';
import { asset } from '../asset';
import { textures } from './textures';

/** 3D 스캔한 절벽과 바위 (Poly Haven, CC0). 삼각형을 줄여 rocks.bin 하나에 담고 사진은 rocks.webp 한 장에 모았다. */
const LAYOUT = {
  cliffWide: { o: 0, v: 3703, i: 13497, min: [-9.667, -0.16, -4.302], size: 20.2133 },
  cliffTall: { o: 75140, v: 2543, i: 12000, min: [-5.022, -0.161, -3.644], size: 10.4812 },
  cliffRound: { o: 132204, v: 2159, i: 8988, min: [-3.862, -0.407, -3.611], size: 8.2629 },
  boulderA: { o: 178252, v: 421, i: 2100, min: [-1.327, -0.014, -1.013], size: 2.5042 },
  boulderB: { o: 187928, v: 650, i: 1500, min: [-1.148, -0.05, -0.522], size: 2.4565 },
} as const;
export type RockKind = keyof typeof LAYOUT;

/** 절벽의 폭과, 원점에서 도로 쪽(+z)으로 튀어나온 깊이 (m) */
export const CLIFF_SIZE = {
  cliffWide: { width: 20.2, front: 2.2 },
  cliffTall: { width: 10.2, front: 1.6 },
  cliffRound: { width: 8.2, front: 0.8 },
} as const;

interface Rock { position: Float32Array; normal: Int8Array; open: Uint8Array; uv: Uint16Array; levels: Uint16Array[] }
const rocks = new Map<RockKind, Rock>();

const SHADE = 200;
export const rockMaterial = new THREE.MeshLambertMaterial({
  map: textures.rocks, normalMap: textures.rocksNormal, normalScale: new THREE.Vector2(1.2, -1.2), vertexColors: true,
  color: new THREE.Color().setScalar(255 / SHADE), // 정점 색은 1을 넘지 못하므로 줄여 담고 여기서 되돌린다
  shadowSide: THREE.DoubleSide,
});
// 정점 색의 알파는 틈과 구석에 하늘빛이 덜 드는 정도 (scripts/scenery/rocks.py)
rockMaterial.onBeforeCompile = (s) => {
  s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', `
    reflectedLight.indirectDiffuse *= mix(0.3, 1.0, vColor.a);
    reflectedLight.directDiffuse *= mix(0.75, 1.0, vColor.a);`);
};

/** 성긴 모양 두 단계가 원래 면에서 벗어나도 되는 거리 (m). 쓰는 거리에서는 반 화소 남짓이다. */
const ERRORS = [0.04, 0.1];

export async function loadRocks(): Promise<void> {
  try {
    const [res, { MeshoptSimplifier }] = await Promise.all([fetch(asset('rocks.bin')), import('meshoptimizer/simplifier')]);
    await MeshoptSimplifier.ready;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    const pad = (n: number) => Math.ceil(n / 4) * 4;
    let ao = buf.byteLength - Object.values(LAYOUT).reduce((sum, m) => sum + m.v, 0); // 그늘은 파일 끝에 바위 순서대로 있다
    for (const [kind, m] of Object.entries(LAYOUT) as [RockKind, (typeof LAYOUT)[RockKind]][]) {
      let o: number = m.o;
      const p = new Uint16Array(buf, o, m.v * 3); o += pad(m.v * 6);
      const n = new Int8Array(buf, o, m.v * 3); o += pad(m.v * 3);
      const t = new Uint16Array(buf, o, m.v * 2); o += pad(m.v * 4);
      const index = new Uint16Array(buf, o, m.i);
      const position = Float32Array.from(p, (v, i) => (v / 65535) * m.size + m.min[i % 3]);
      rocks.set(kind, {
        position,
        normal: n,
        open: new Uint8Array(buf, ao, m.v),
        uv: t,
        levels: [index, ...ERRORS.map((e) => Uint16Array.from(MeshoptSimplifier.simplify(Uint32Array.from(index), position, 3, 0, e, ['ErrorAbsolute'])[0]))],
      });
      ao += m.v;
    }
  } catch (err) {
    console.warn('바위 모델을 불러오지 못해 바위 없이 달립니다', err);
  }
}

export interface RockItem { kind: RockKind; x: number; y: number; z: number; rot: number; scale: number; stretch?: number; shade: number; flip?: boolean }

/** 멀면 성긴 모양으로 바꾼다. 화소보다 작은 삼각형을 그리느라 느려지지 않게 한다. */
export function setRocksLevel(mesh: THREE.Mesh, level: number): void {
  mesh.userData.level = level;
  range(mesh, level);
}
function range(mesh: THREE.Mesh, level: number): void {
  const starts = mesh.userData.starts as number[];
  mesh.geometry.setDrawRange(starts[level], starts[level + 1] - starts[level]);
}

/** 바위들을 메쉬 하나로 합친다 (그리기 호출 1번). 인덱스는 온전한 모양부터 성긴 모양 순서로 이어 둔다. flip은 좌우를 뒤집어 같은 바위가 반복돼 보이지 않게 한다. */
export function* buildRocks(items: RockItem[]): Generator<void, THREE.Mesh | null> {
  const list = items.filter((it) => rocks.has(it.kind));
  if (!list.length) return null;
  let verts = 0;
  const sizes = [0, 0, 0];
  for (const it of list) { const r = rocks.get(it.kind)!; verts += r.position.length / 3; r.levels.forEach((l, i) => { sizes[i] += l.length; }); }
  const starts = [0, sizes[0], sizes[0] + sizes[1], sizes[0] + sizes[1] + sizes[2]];
  const position = new Float32Array(verts * 3), normal = new Int8Array(verts * 4), uv = new Uint16Array(verts * 2), color = new Uint8Array(verts * 4);
  const index = new Uint32Array(starts[3]);
  const at = [...starts];
  let vo = 0;
  for (const it of list) {
    yield;
    const r = rocks.get(it.kind)!;
    const c = Math.cos(it.rot), s = Math.sin(it.rot), k = it.scale, m = it.flip ? -1 : 1, shade = it.shade * SHADE, ky = k * (it.stretch ?? 1);
    const n = r.position.length / 3;
    for (let i = 0; i < n; i++) {
      const o = (vo + i) * 3, o4 = (vo + i) * 4, q = i * 3;
      const px = r.position[q] * m, pz = r.position[q + 2], nx = r.normal[q] * m, nz = r.normal[q + 2];
      position[o] = it.x + (c * px + s * pz) * k;
      position[o + 1] = it.y + r.position[q + 1] * ky;
      position[o + 2] = it.z + (-s * px + c * pz) * k;
      normal[o4] = c * nx + s * nz;
      normal[o4 + 1] = r.normal[q + 1];
      normal[o4 + 2] = -s * nx + c * nz;
      color[o4] = color[o4 + 1] = color[o4 + 2] = shade;
      color[o4 + 3] = r.open[i];
    }
    uv.set(r.uv, vo * 2);
    r.levels.forEach((src, l) => {
      const o = at[l];
      for (let i = 0; i < src.length; i += 3) {
        index[o + i] = src[i] + vo;
        index[o + i + 1] = src[i + (it.flip ? 2 : 1)] + vo;
        index[o + i + 2] = src[i + (it.flip ? 1 : 2)] + vo;
      }
      at[l] += src.length;
    });
    vo += n;
  }
  // 정점 하나를 작은 정수로 담아 그래픽 메모리로 올리는 양을 절반으로 줄인다
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2, true));
  g.setAttribute('color', new THREE.BufferAttribute(color, 4, true));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, rockMaterial);
  mesh.userData.starts = starts;
  setRocksLevel(mesh, 0);
  // 그림자 지도 한 칸(4.7cm)보다 잘게 그릴 까닭이 없다
  mesh.onBeforeShadow = () => range(mesh, Math.max(mesh.userData.level as number, 1));
  mesh.onAfterShadow = () => range(mesh, mesh.userData.level as number);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
