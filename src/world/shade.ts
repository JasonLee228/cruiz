import * as THREE from 'three';
import { CHUNK_LENGTH } from './along';
import { lateralOf } from './path';

/**
 * 나무와 덤불 밑에 드는 그늘. 도로 좌표(옆으로, 앞으로)로 펼친 그림 한 장에 청크마다 자기 줄을 칠하고,
 * 땅 셰이더(ground.ts)가 한 번 읽는다. 나무마다 판을 깔지 않으므로 그리기 호출이 늘지 않는다.
 * 살아 있는 청크는 14개라 16개 자리를 돌려 쓴다.
 */
const SLOTS = 16;
const FROM = -190, TO = 95; // 나무가 서는 범위 (도로 중심에서 옆으로, m)
const W = 256, ROWS = 64, H = SLOTS * ROWS;
const CELL_X = (TO - FROM) / W, CELL_Z = CHUNK_LENGTH / ROWS;

const dark = new Uint8Array(W * H);
const map = new THREE.DataTexture(dark, W, H, THREE.RedFormat);
map.minFilter = map.magFilter = THREE.LinearFilter;
map.wrapT = THREE.RepeatWrapping;
map.needsUpdate = true;
export const shadeMap = { value: map };
export const SHADE_GLSL = /* glsl */ `
uniform sampler2D shadeMap;
/** road = (옆으로, slotStart를 더한 앞으로). 1 = 하늘이 트임 */
float openSky(vec2 road){ return 1.0 - texture2D(shadeMap, vec2((road.x - ${FROM.toFixed(1)}) / ${(TO - FROM).toFixed(1)}, road.y / ${(SLOTS * CHUNK_LENGTH).toFixed(1)})).r; }`;

const slotOf = (index: number): number => ((index % SLOTS) + SLOTS) % SLOTS;
/** 청크 줄이 시작하는 곳 (m) */
export const slotStart = (index: number): number => slotOf(index) * CHUNK_LENGTH;

let last = NaN;
/** 청크를 만들기 시작할 때 부른다. 다음 청크 자리까지 미리 비워, 경계의 나무가 넘겨 칠한 그늘이 남는다. */
export function openShade(index: number): void {
  if (index === last + 1) {
    const row = slotOf(index + 1) * ROWS;
    dark.fill(0, row * W, (row + ROWS) * W);
  } else dark.fill(0); // 처음이거나 맵을 바꿔 다른 곳에서 다시 시작한다
  last = index;
  map.needsUpdate = true;
}

/** 나무 하나의 그늘을 더한다. radius = 우듬지 반지름, amount = 한가운데의 어두운 정도 */
export function castShade(x: number, z: number, radius: number, amount: number): void {
  const cx = (lateralOf(x, z) - FROM) / CELL_X - 0.5, cz = (-z / CELL_Z) - 0.5;
  const rx = radius / CELL_X, rz = radius / CELL_Z;
  for (let j = Math.ceil(cz - rz); j <= cz + rz; j++) for (let i = Math.max(1, Math.ceil(cx - rx)); i <= Math.min(W - 2, cx + rx); i++) {
    const d = ((i - cx) / rx) ** 2 + ((j - cz) / rz) ** 2;
    if (d >= 1) continue;
    const o = (((j % H) + H) % H) * W + i;
    dark[o] = 255 - (255 - dark[o]) * (1 - amount * (1 - d) ** 2);
  }
}

/** 칠한 그늘을 그래픽 칩에 올린다 */
export function commitShade(): void { map.needsUpdate = true; }

/** 그 자리에 하늘이 트인 정도, 0..1 */
export function openAt(x: number, z: number): number {
  const i = Math.round((lateralOf(x, z) - FROM) / CELL_X - 0.5), j = Math.round(-z / CELL_Z - 0.5);
  return i < 0 || i >= W ? 1 : 1 - dark[(((j % H) + H) % H) * W + i] / 255;
}
