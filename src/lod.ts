import * as THREE from 'three';
import { lodInput, type LodInput } from './lodInput';

/**
 * 차는 가까이서 보려고 삼각형을 20만 개 넘게 쓰지만, 달릴 때는 대부분 화소보다 작아 그래픽 칩만 힘들게 한다.
 * 화면에서 반 화소도 어긋나지 않는 만큼만 성긴 모양을 골라 그린다. 줄이는 계산은 따로 도는 워커가 하고, 끝나기 전에는 온전한 모양을 쓴다.
 */

/** 단계마다 원래 면에서 벗어나도 되는 거리 (m). 마지막은 그림자용으로, 그림자 지도 한 칸(4.7cm)보다 작다. */
const ERRORS = [0.0007, 0.002, 0.005, 0.02];
/** 화면에서 이만큼(화소)까지는 어긋나도 된다 */
const TOLERANCE = 0.5;

interface Range { start: number; count: number; error: number }
export interface LodRequest extends LodInput { id: number; errors: number[] }
export interface LodReply { id: number; levels: Uint32Array[] }

let worker: Worker | undefined;
const waiting = new Map<number, THREE.BufferGeometry>();
let nextId = 0;

function request(g: THREE.BufferGeometry): void {
  worker ??= start();
  waiting.set(nextId, g);
  const message: LodRequest = { id: nextId++, ...lodInput(g), errors: ERRORS };
  worker.postMessage(message, [message.extra.buffer, message.index.buffer]);
}

function start(): Worker {
  const w = new Worker(new URL('./lod.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = ({ data }: MessageEvent<LodReply>) => {
    attach(waiting.get(data.id)!, data.levels);
    waiting.delete(data.id);
  };
  w.onerror = (e) => console.warn('성긴 차 모양을 만들지 못해 온전한 모양으로 그립니다', e.message);
  return w;
}

/** 온전한 모양 뒤에 성긴 모양들을 이어 붙이고, 그릴 때 쓸 범위를 적어 둔다 */
function attach(g: THREE.BufferGeometry, levels: Uint32Array[]): void {
  const full = g.index!.array;
  const index = new Uint32Array(levels.reduce((n, l) => n + l.length, full.length));
  index.set(full);
  const ranges: Range[] = [{ start: 0, count: full.length, error: 0 }];
  let start = full.length;
  levels.forEach((l, i) => {
    index.set(l, start);
    ranges.push({ start, count: l.length, error: ERRORS[i] });
    start += l.length;
  });
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.userData.lods = ranges;
}

const center = new THREE.Vector3();
const eye = new THREE.Vector3();

/** 메쉬가 멀수록 성긴 모양으로 그려지게 한다. 형상을 여러 메쉬가 나눠 써도 된다(그리기 직전마다 고른다). */
export function addLods(mesh: THREE.Mesh): void {
  const g = mesh.geometry;
  if (!g.userData.asked) {
    g.userData.asked = true;
    if (!g.boundingSphere) g.computeBoundingSphere();
    request(g);
  }
  const use = (r: Range): void => g.setDrawRange(r.start, r.count);
  mesh.onBeforeShadow = () => { const lods = g.userData.lods as Range[] | undefined; if (lods) use(lods[lods.length - 1]); };
  mesh.onBeforeRender = (renderer, _scene, camera) => {
    const lods = g.userData.lods as Range[] | undefined;
    if (!lods) return;
    const s = g.boundingSphere!;
    const distance = center.copy(s.center).applyMatrix4(mesh.matrixWorld).distanceTo(eye.setFromMatrixPosition(camera.matrixWorld)) - s.radius;
    // 1m 앞에서 1m가 차지하는 화소 수. 운전석에서는 차 안에 있으므로 1m보다 가깝게는 보지 않는다
    const pixels = (camera.projectionMatrix.elements[5] * renderer.domElement.height) / 2 / Math.max(distance, 1);
    let pick = lods[0];
    for (const l of lods) if (l.error * pixels <= TOLERANCE) pick = l;
    use(pick);
  };
}
