// 구동계 점검: node --experimental-strip-types scripts/check-gearbox.ts
// 출발, 전력 가속, 크루즈, 제동을 돌려 보고 최고 속도에 못 가거나, 단이 오르락내리락하거나, 회전수나 가속이 튀면 실패한다.
import assert from 'node:assert';
import { DRIVETRAINS, Gearbox } from '../src/car/gearbox.ts';
import type { CarId } from '../src/car/models';

for (const id of Object.keys(DRIVETRAINS) as CarId[]) {
  const d = DRIVETRAINS[id];
  const box = new Gearbox();
  box.setCar(id, 0);
  let speed = 0, fastest = 0, gear = 1, dir = 0, at = -9, ups = 0, downs = 0, rpm = box.rpm;
  const line: string[] = [];
  const dt = 1 / 60;
  for (let t = 0; t < 85; t += dt) {
    // 0~30초 끝까지 밟기, 크루즈 22 → 12m/s, 다시 5초 밟기, 25m/s 크루즈, 브레이크로 정지
    const key = t < 30 || (t >= 55 && t < 60) ? 1 : t >= 70 ? -1 : 0;
    const target = key > 0 ? d.max : key < 0 ? speed : t < 42 ? 22 : t < 55 ? 12 : 25;
    const next = box.drive(dt, speed, key, target < 0.5 ? 0 : target, 0.03 * Math.sin(t / 3));
    assert(Math.abs(next - speed) / dt < 14, `${id} ${t.toFixed(1)}초 가속도 ${(next - speed) / dt}`);
    speed = next;
    fastest = Math.max(fastest, speed);
    assert(box.rpm <= d.redline + 1 && box.rpm >= d.idle * 0.99, `${id} 회전수 ${box.rpm}`);
    assert(Math.abs(Math.log(box.rpm / rpm)) < 0.15, `${id} ${t.toFixed(1)}초에 회전수가 튀었다 ${rpm} → ${box.rpm}`);
    rpm = box.rpm;
    if (box.gear !== gear) {
      const now = Math.sign(box.gear - gear);
      assert(now === dir || t - at > 1.4, `${id} ${t.toFixed(1)}초에 단이 되돌아갔다`);
      if (now > 0) ups++; else downs++;
      dir = now; at = t; gear = box.gear;
      line.push(`${t.toFixed(1)}s ${now > 0 ? '▲' : '▼'}${gear} ${Math.round(speed * 3.6)}km/h ${Math.round(box.rpm)}rpm`);
    }
  }
  assert(fastest > d.max * 0.99, `${id} 최고 ${fastest}`);
  assert(speed === 0 && gear === 1 && downs >= d.tops.length - 1 && ups >= d.tops.length - 1, `${id} 속도 ${speed} ${gear}단 올림 ${ups} 내림 ${downs}`);
  console.log(id, `최고 ${Math.round(fastest * 3.6)}km/h`, line.join(' · '));
}
// 최고 속도에서 브레이크를 끝까지: 회전수를 살려 가며 한 단씩 내리고, 그때마다 엔진이 회전수를 맞추느라 솟아야 한다
for (const id of Object.keys(DRIVETRAINS) as CarId[]) {
  const d = DRIVETRAINS[id];
  const box = new Gearbox();
  let speed = d.max, gear = d.tops.length, blip = 0, flare = 0;
  box.setCar(id, speed);
  for (let t = 0; speed > 0 && t < 30; t += 1 / 60) {
    speed = box.drive(1 / 60, speed, -1, speed, 0);
    if (box.gear < gear) {
      assert(gear - box.gear === 1 && (gear < d.tops.length || box.rev > 0.5), `${id} ${gear}→${box.gear}단 ${box.rpm}rpm`);
      assert(gear === d.tops.length || (blip > 0.5 && flare > 1.03), `${id} ${gear}단으로 내릴 때 회전수가 솟지 않았다 ${blip} ${flare}`);
      gear = box.gear; blip = flare = 0;
    }
    blip = Math.max(blip, box.blip);
    flare = Math.max(flare, box.rpm / box.settled);
  }
  assert(gear === 1, `${id} 멈췄는데 ${gear}단`);
}
console.log('통과');
