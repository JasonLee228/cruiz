import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import type { LodInput } from './lodInput';

/** 이만큼(m)보다 많이 어긋나도 되는 먼 모양은 재질이 갈리는 이음매도 합친다. 그러지 않으면 부품이 많은 차는 거의 줄지 않는다. */
const MERGE_SEAMS = 0.01;

/** 차 모양을 단계별로 성기게 줄인다. 정점은 그대로 두고 삼각형 목록만 새로 만든다. 무거우므로 워커에서만 부른다. */
export async function simplify({ position, extra, width, index }: LodInput, errors: number[]): Promise<Uint32Array[]> {
  await MeshoptSimplifier.ready;
  return errors.map((e) => MeshoptSimplifier.simplifyWithAttributes(index, position, 3, extra, width, new Array<number>(width).fill(1), null, 0, e, e > MERGE_SEAMS ? ['ErrorAbsolute', 'Prune', 'Permissive'] : ['ErrorAbsolute', 'Prune'])[0]);
}
