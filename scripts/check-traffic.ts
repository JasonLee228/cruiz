// 다른 차 점검: npx rolldown scripts/check-traffic.ts --platform node --file node_modules/.tmp/check-traffic.mjs && node node_modules/.tmp/check-traffic.mjs
// 한 바퀴를 여러 속도로 돌며, 다른 차끼리 겹치거나 내 차를 뒤에서 받거나 길 밖으로 나가거나 도로가 비면 실패한다.
import assert from 'node:assert';
import { railAt, wideAt } from '../src/world/path';
import { mulberry32 } from '../src/world/random';
import { laneAt, Traffic, type Vehicle } from '../src/world/traffic';

for (const speed of [0, 15, 30, 60, 95]) {
  const traffic = new Traffic(() => ({ length: 4.4, width: 1.9 }), mulberry32(speed + 1));
  // 정해진 속도로 가운데 오른쪽 차선만 달린다. 앞차는 통과하므로 내 뒤에 있던 차만 본다
  const me: Vehicle = { s: 0, lateral: 1.9, aim: 1.9, speed, length: 4.4, width: 1.9 };
  let cars = 0, oncoming = 0, frames = 0, city = 0;
  for (; me.s < 16000 && frames < 60 * 400; frames++) {
    if (frames === 0 && speed < 30) me.s = 4500;
    me.s += speed / 60;
    me.lateral = me.aim = laneAt(2, -me.s);
    traffic.update(1 / 60, me);
    cars += traffic.same.length;
    if (wideAt(-me.s) === 1) { city++; oncoming += traffic.cars.filter((c) => c.active && c.oncoming).length; }
    if (frames % 6) continue;
    traffic.same.forEach((a, i) => {
      assert(Math.abs(a.lateral) + a.width / 2 < railAt(-a.s), `${speed}m/s: ${a.s | 0}m에서 길 밖 ${a.lateral}`);
      for (const b of traffic.same.slice(0, i)) {
        assert(Math.abs(a.s - b.s) > 4.4 || Math.abs(a.lateral - b.lateral) > 1.6, `${speed}m/s: ${a.s | 0}m에서 다른 차끼리 겹침`);
      }
      if (speed < 30) assert(a.s > me.s || me.s - a.s > 4.3 || Math.abs(a.lateral - me.lateral) > 1.6, `${speed}m/s: 뒤차가 내 차를 받음`);
    });
  }
  assert(cars / frames > 3 && (!city || oncoming / city > 2), `${speed}m/s: 차가 너무 적다 ${cars / frames} ${oncoming / city}`);
  console.log(`${Math.round(speed * 3.6)}km/h 같은 쪽 평균 ${(cars / frames).toFixed(1)}대, 반대편 ${(oncoming / city).toFixed(1)}대`);
}
console.log('통과');
