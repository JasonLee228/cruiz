import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import type { LodReply, LodRequest } from './lod';

/** 차 모양을 단계별로 성기게 줄인다. 정점은 그대로 두고 삼각형 목록만 새로 만든다. */
self.onmessage = async ({ data }: MessageEvent<LodRequest>) => {
  await MeshoptSimplifier.ready;
  const { id, position, extra, width, index, errors } = data;
  const levels = errors.map((e) => MeshoptSimplifier.simplifyWithAttributes(index, position, 3, extra, width, new Array<number>(width).fill(1), null, 0, e, ['ErrorAbsolute', 'Prune'])[0]);
  const reply: LodReply = { id, levels };
  self.postMessage(reply, { transfer: levels.map((l) => l.buffer) });
};
