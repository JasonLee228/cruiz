/** 오래 걸리는 만들기를 잘게 나눈 것. yield마다 멈출 수 있다. */
export type Steps = Generator<void, void>;

/** 한 프레임에 만들기에 쓰는 시간 (ms). 60fps 한 프레임은 16.7ms다. */
const BUDGET = 1.5;

/** 정해진 시간만큼만 이어서 만든다. 다 끝났으면 true. */
export function advance(steps: Steps, budget = BUDGET): boolean {
  const end = performance.now() + budget;
  do { if (steps.next().done) return true; } while (performance.now() < end);
  return false;
}
