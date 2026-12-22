import * as THREE from 'three';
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

interface Rock { position: Float32Array; normal: Int8Array; uv: Uint16Array; index: Uint16Array; far: Uint16Array }
const rocks = new Map<RockKind, Rock>();

const SHADE = 200;
export const rockMaterial = new THREE.MeshLambertMaterial({
  map: textures.rocks, normalMap: textures.rocksNormal, normalScale: new THREE.Vector2(1.2, -1.2), vertexColors: true,
  color: new THREE.Color().setScalar(255 / SHADE), // 정점 색은 1을 넘지 못하므로 줄여 담고 여기서 되돌린다
  shadowSide: THREE.DoubleSide,
});

/** 멀리서 볼 때 쓸 성긴 모양: 가로세로 28칸 격자에서 같은 칸에 든 정점을 하나로 모은다. */
function simplify(p: Uint16Array, index: Uint16Array): Uint16Array {
  const first = new Map<number, number>();
  const cell = (v: number) => {
    const [x, y, z] = [0, 1, 2].map((k) => Math.floor((p[v * 3 + k] / 65536) * 28));
    const key = (x * 28 + y) * 28 + z;
    if (!first.has(key)) first.set(key, v);
    return first.get(key)!;
  };
  const out: number[] = [];
  for (let i = 0; i < index.length; i += 3) {
    const a = cell(index[i]), b = cell(index[i + 1]), c = cell(index[i + 2]);
    if (a !== b && b !== c && a !== c) out.push(a, b, c);
  }
  return new Uint16Array(out);
}

export async function loadRocks(): Promise<void> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}assets/rocks.bin`);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = await res.arrayBuffer();
    const pad = (n: number) => Math.ceil(n / 4) * 4;
    for (const [kind, m] of Object.entries(LAYOUT) as [RockKind, (typeof LAYOUT)[RockKind]][]) {
      let o: number = m.o;
      const p = new Uint16Array(buf, o, m.v * 3); o += pad(m.v * 6);
      const n = new Int8Array(buf, o, m.v * 3); o += pad(m.v * 3);
      const t = new Uint16Array(buf, o, m.v * 2); o += pad(m.v * 4);
      const index = new Uint16Array(buf, o, m.i);
      rocks.set(kind, {
        position: Float32Array.from(p, (v, i) => (v / 65535) * m.size + m.min[i % 3]),
        normal: n,
        uv: t,
        index,
        far: simplify(p, index),
      });
    }
  } catch (err) {
    console.warn('바위 모델을 불러오지 못해 바위 없이 달립니다', err);
  }
}

export interface RockItem { kind: RockKind; x: number; y: number; z: number; rot: number; scale: number; stretch?: number; shade: number; flip?: boolean }

/** 멀면 성긴 모양으로 바꾼다. 화소보다 작은 삼각형을 그리느라 느려지지 않게 한다. */
export function setRocksFar(mesh: THREE.Mesh, far: boolean): void {
  const full = mesh.userData.full as number;
  mesh.geometry.setDrawRange(far ? full : 0, far ? Infinity : full);
}

/** 바위들을 메쉬 하나로 합친다 (그리기 호출 1번). 인덱스는 [온전한 모양, 성긴 모양] 순서로 이어 둔다. flip은 좌우를 뒤집어 같은 바위가 반복돼 보이지 않게 한다. */
export function* buildRocks(items: RockItem[]): Generator<void, THREE.Mesh | null> {
  const list = items.filter((it) => rocks.has(it.kind));
  if (!list.length) return null;
  let verts = 0, idx = 0, farIdx = 0;
  for (const it of list) { const r = rocks.get(it.kind)!; verts += r.position.length / 3; idx += r.index.length; farIdx += r.far.length; }
  const position = new Float32Array(verts * 3), normal = new Int8Array(verts * 4), uv = new Uint16Array(verts * 2), color = new Uint8Array(verts * 4);
  const index = new Uint32Array(idx + farIdx);
  let vo = 0, io = 0, fo = idx;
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
      color[o4 + 3] = 255;
    }
    uv.set(r.uv, vo * 2);
    for (const [src, at] of [[r.index, io], [r.far, fo]] as const) for (let i = 0; i < src.length; i += 3) {
      index[at + i] = src[i] + vo;
      index[at + i + 1] = src[i + (it.flip ? 2 : 1)] + vo;
      index[at + i + 2] = src[i + (it.flip ? 1 : 2)] + vo;
    }
    vo += n;
    io += r.index.length;
    fo += r.far.length;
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
  mesh.userData.full = idx;
  setRocksFar(mesh, false);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
