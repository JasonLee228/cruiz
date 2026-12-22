// 변속기 점검: node --experimental-strip-types scripts/check-gearbox.ts
// 출발, 정속, 급가속, 감속을 돌려 보고 단이 오르락내리락하거나 회전수가 한계를 넘으면 실패한다.
import assert from 'node:assert';
import { DRIVETRAINS, Gearbox } from '../src/car/gearbox.ts';
import type { CarId } from '../src/car/models';

const MAX = { classic: 33, hatch: 33, sports: 44, suv: 28, van: 26 };
for (const id of Object.keys(DRIVETRAINS) as CarId[]) {
  const d = DRIVETRAINS[id];
  const box = new Gearbox();
  box.setCar(id, 0);
  let speed = 0, gear = 1, dir = 0, at = -9, ups = 0, downs = 0;
  const line: string[] = [];
  const dt = 1 / 60;
  for (let t = 0; t < 60; t += dt) {
    // 0~12초 22m/s, 최고 속도까지, 살짝 감속해 정속, 다시 가속, 정지
    const goal = t < 12 ? 22 : t < 26 ? MAX[id] : t < 36 ? 18 : t < 46 ? 25 : 0;
    const wanted = Math.max(-6, Math.min(8, (goal - speed) * 1.2));
    box.update(dt, speed, wanted, 0.03 * Math.sin(t / 3));
    speed = Math.max(0, speed + Math.min(wanted, box.maxAccel) * dt);
    assert(box.rpm <= d.redline + 1 && box.rpm >= d.idle * 0.9, `${id} 회전수 ${box.rpm}`);
    if (box.gear !== gear) {
      const now = Math.sign(box.gear - gear);
      assert(now === dir || t - at > 1.4, `${id} ${t.toFixed(1)}초에 단이 되돌아갔다`);
      if (now > 0) ups++; else downs++;
      dir = now; at = t; gear = box.gear;
      line.push(`${t.toFixed(1)}s ${now > 0 ? '▲' : '▼'}${gear} ${Math.round(speed * 3.6)}km/h ${Math.round(box.rpm)}rpm`);
    }
  }
  assert(gear === 1 && downs >= d.tops.length - 1 && ups >= d.tops.length - 1, `${id} 올림 ${ups} 내림 ${downs}`);
  console.log(id, line.join(' · '));
}
console.log('통과');
