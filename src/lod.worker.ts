import type { LodReply, LodRequest } from './lod';
import { simplify } from './simplify';

self.onmessage = async ({ data }: MessageEvent<LodRequest>) => {
  const levels = await simplify(data, data.errors);
  const reply: LodReply = { id: data.id, levels };
  self.postMessage(reply, { transfer: levels.map((l) => l.buffer) });
};
