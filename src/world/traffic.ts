import { otherCentre, roadDX, wideAt } from './path';

/**
 * 도로 위의 다른 차. 화면과 무관한 움직임만 맡고, 그리는 일은 car/trafficModels.ts가 한다.
 * 정해진 수의 차를 돌려쓴다: 멀리 뒤처지거나 앞서간 차를 다시 앞이나 뒤에 놓는다.
 */

/** 도로 위의 차 한 대 (내 차도 이 모양으로 알려 준다). s는 진행 거리(-z), aim은 옮겨 가려는 옆 위치 */
export interface Vehicle { s: number; lateral: number; aim: number; speed: number; length: number; width: number }

export interface TrafficCar extends Vehicle {
  active: boolean;
  /** 차종 번호와 색을 고르는 난수. 새로 나타날 때마다 바뀐다 */
  look: number;
  oncoming: boolean;
  /** 차선 번호 (0 = 맨 왼쪽). from → to로 옮겨 가는 중이고 t는 진행도 */
  from: number;
  to: number;
  t: number;
  /** 도시에서 지키는 차선, 성격(느긋함 0..1), 다음에 차선을 바꿀 수 있을 때까지 (s) */
  home: number;
  hurry: number;
  wait: number;
  /** 부딪혀 옆으로 밀린 거리. 스스로 차선으로 돌아온다 */
  shove: number;
  /** 바퀴가 돌아간 각도 */
  spin: number;
}

/** 보이는 앞쪽 거리와, 지나친 차를 치우는 뒤쪽 거리 (m) */
const AHEAD = 650, BEHIND = 130;
const SAME = 18, ONCOMING = 12;
/** 차 사이 평균 간격 (m) */
const GAP = { coast: 150, city: 78, oncoming: 75 };
/** 차선별 속도 (m/s): 해안도로는 58~79km/h, 도시는 오른쪽 차선부터 80~112km/h */
const COAST_SPEED = 16, COAST_SPREAD = 6;
const CITY_SPEED = [29, 26.5, 24, 21], CITY_SPREAD = 3;
const CORNER = 5;
const LANE_TIME = 3;
/** 옆으로 이만큼 안쪽에 있으면 같은 차선에 있는 차로 본다 (차로 폭 3.6m) */
const BESIDE = 2.15;

const CITY_LANES = [-5.4, -1.8, 1.8, 5.4];
/** 2차로에서는 두 차선씩 하나로 모인다 */
const COAST_LANES = [-1.9, -1.9, 1.9, 1.9];
export const COAST_LEFT = 1, COAST_RIGHT = 2;

/** 차선 번호의 옆 위치. 옮겨 가는 중이면 소수로 준다. 길이 넓어지고 좁아지는 만큼 함께 벌어지고 모인다. */
export function laneAt(lane: number, z: number): number {
  const w = wideAt(z), i = Math.min(Math.floor(lane), 2), f = lane - i;
  const at = (k: number): number => COAST_LANES[k] + (CITY_LANES[k] - COAST_LANES[k]) * w;
  return at(i) + (at(i + 1) - at(i)) * f;
}
/** ahead(m) 앞까지 계속 이어지는 차선인지 */
export const laneOpen = (lane: number, z: number, ahead: number): boolean =>
  lane === COAST_LEFT || lane === COAST_RIGHT || (lane >= 0 && lane <= 3 && wideAt(z) === 1 && wideAt(z - ahead) === 1);
export const ease = (t: number): number => t * t * (3 - 2 * t);

const near = (o: Vehicle, lateral: number): boolean => Math.abs(o.lateral - lateral) < BESIDE || Math.abs(o.aim - lateral) < BESIDE;

/** lateral 자리로 달릴 때 바로 앞에 있는 차까지의 빈 거리와 그 차의 속도 */
export function leader(me: Vehicle, lateral: number, others: Iterable<Vehicle>): { gap: number; speed: number } {
  let gap = Infinity, speed = 0;
  for (const o of others) {
    if (o === me || o.s < me.s || !near(o, lateral)) continue;
    const g = o.s - me.s - (o.length + me.length) / 2;
    if (g < gap) { gap = g; speed = o.speed; }
  }
  return { gap, speed };
}
/** 앞차와 부딪히기까지 걸리는 시간 (s) */
export const reach = (me: Vehicle, l: { gap: number; speed: number }): number => (me.speed - l.speed > 0.5 ? l.gap / (me.speed - l.speed) : 60);
/** 앞차 뒤에 붙기 전에 다 줄일 수 있는 가장 빠른 속도 */
export const follow = (l: { gap: number; speed: number }, brake: number, keep: number): number =>
  l.gap === Infinity ? Infinity : l.gap < keep ? Math.max(0, l.speed - (keep - l.gap) * 0.6) : l.speed + Math.sqrt(2 * brake * (l.gap - keep));

/** 그 자리로 옮겨 가도 앞뒤 차와 부딪히지 않는지 */
export function clear(me: Vehicle, lateral: number, others: Iterable<Vehicle>, time: number): boolean {
  for (const o of others) {
    if (o === me || !near(o, lateral)) continue;
    const room = Math.abs(o.s - me.s) - (o.length + me.length) / 2;
    const closing = o.s > me.s ? me.speed - o.speed : o.speed - me.speed;
    if (room < 5 + Math.max(0, closing) * time) return false;
  }
  return true;
}

export class Traffic {
  readonly cars: TrafficCar[] = Array.from({ length: SAME + ONCOMING }, (_, i) => ({
    s: 0, lateral: 0, aim: 0, speed: 0, length: 4.4, width: 1.8, active: false, look: 0, oncoming: i >= SAME,
    from: 2, to: 2, t: 1, home: 2, hurry: 0, wait: 0, shove: 0, spin: 0,
  }));
  /** 나와 같은 쪽으로 달리는 차 */
  readonly same: TrafficCar[] = [];
  /** 내 차와 흐름이 벌어진 거리. 간격만큼 쌓이면 앞이나 뒤에 한 대를 놓는다 */
  private flow = 0;
  private flowOther = 0;
  private gap = 0;
  private gapOther = 0;
  /** 도로를 새로 채워야 하면 첫 차까지의 거리 (m). 달리는 중에 처음 나타날 때는 눈에 띄지 않게 멀리 놓는다. */
  private empty = 380;

  /** size: 차종마다 다른 길이와 폭을 돌려준다 */
  constructor(private size: (look: number) => { length: number; width: number }, private rand: () => number = Math.random) {}

  /** 모두 치운다. 다음 update에서 새 자리에 다시 놓는다. 화면을 가리고 맵을 바꿀 때는 가까이부터 놓아도 된다. */
  clear(from = 140): void {
    for (const c of this.cars) c.active = false;
    this.same.length = 0;
    this.empty = from;
  }

  update(dt: number, me: Vehicle): void {
    const z = -me.s;
    if (this.empty) this.fill(me);
    const city = wideAt(z) > 0;
    this.flow += (me.speed - (city ? 25 : 19)) * dt;
    if (Math.abs(this.flow) > this.gap) {
      this.place(this.flow > 0 ? me.s + AHEAD : me.s - BEHIND + 15, me);
      this.flow = 0;
    }
    this.flowOther += (me.speed + 26) * dt;
    if (this.flowOther > this.gapOther) {
      this.placeOncoming(me.s + AHEAD);
      this.flowOther = 0;
    }

    const all: Vehicle[] = [me, ...this.same];
    for (const c of this.cars) {
      if (!c.active) continue;
      if (c.oncoming) {
        c.s -= c.speed * dt;
        c.lateral = c.aim = otherCentre(-c.s) + CITY_LANES[c.home];
      } else this.drive(c, dt, all);
      c.spin -= (c.speed * dt) / 0.34;
      if (c.s < me.s - BEHIND || c.s > me.s + AHEAD + 60) c.active = false;
    }
    for (let i = this.same.length - 1; i >= 0; i--) if (!this.same[i].active) this.same.splice(i, 1);
  }

  private drive(c: TrafficCar, dt: number, all: Vehicle[]): void {
    const z = -c.s;
    const cruise = this.cruise(c, z);
    c.wait -= dt;
    if (c.t < 1) c.t = Math.min(1, c.t + dt / LANE_TIME);
    else if (c.wait <= 0) this.chooseLane(c, z, cruise, all);
    const lane = c.from + (c.to - c.from) * ease(c.t);
    c.shove *= Math.exp(-1.2 * dt);
    c.aim = laneAt(c.to, z);
    c.lateral = laneAt(lane, z) + c.shove;

    let goal = Math.min(cruise, follow(leader(c, c.lateral, all), 3, 6), follow(leader(c, c.aim, all), 3, 6));
    if (!laneOpen(c.to, z, 80)) goal = Math.min(goal, cruise * 0.7); // 차선이 끝나는데 아직 못 옮겼다
    c.speed = Math.max(0, c.speed + Math.min(Math.max(goal - c.speed, -7 * dt), 2 * dt));
    c.s += c.speed * dt;
  }

  /** 앞이 비었을 때의 속도. 굽은 해안도로에서는 굽이에 맞춰 줄인다 */
  private cruise(c: TrafficCar, z: number): number {
    if (wideAt(z) === 1) return CITY_SPEED[c.home] + c.hurry * CITY_SPREAD;
    const bend = Math.max(Math.abs(roadDX(z - 25) - roadDX(z)) / 25, 1e-4);
    return Math.min(COAST_SPEED + c.hurry * COAST_SPREAD, Math.sqrt(CORNER / bend));
  }

  /** 앞이 막히면 옆으로 비켜 가고, 다 지나면 제 차선으로 돌아온다. 차선이 끝나면 안쪽으로 모인다. */
  private chooseLane(c: TrafficCar, z: number, cruise: number, all: Vehicle[]): void {
    const go = (to: number): boolean => {
      if (!clear(c, laneAt(to, z), all, LANE_TIME)) return false;
      c.from = c.to; c.to = to; c.t = 0; c.wait = 3 + this.rand() * 4;
      return true;
    };
    const ahead = c.speed * 10;
    if (!laneOpen(c.to, z, ahead)) { go(c.to < COAST_LEFT ? COAST_LEFT : COAST_RIGHT); return; }
    const l = leader(c, c.aim, all);
    if (l.gap < 12 + c.speed * 1.5 && l.speed < cruise - 2) {
      for (const to of [c.to - 1, c.to + 1]) if (laneOpen(to, z, ahead) && leader(c, laneAt(to, z), all).gap > 60 && go(to)) return;
      return;
    }
    const home = laneOpen(0, z, ahead) ? c.home : COAST_RIGHT;
    if (home === c.to) return;
    const to = c.to + Math.sign(home - c.to);
    if (leader(c, laneAt(to, z), all).gap > 50) go(to);
  }

  /** 처음이나 맵을 바꾼 뒤: 앞쪽 길에 고르게 놓는다 */
  private fill(me: Vehicle): void {
    const from = me.s + this.empty;
    this.empty = 0;
    for (let s = from; s < me.s + AHEAD; s += this.gap) this.place(s, me);
    for (let s = from; s < me.s + AHEAD; s += this.gapOther) this.placeOncoming(s);
    this.flow = this.flowOther = 0;
  }

  private spawn(oncoming: boolean, s: number, home: number): TrafficCar | null {
    const c = this.cars.find((k) => !k.active && k.oncoming === oncoming);
    if (!c) return null;
    c.look = this.rand();
    Object.assign(c, this.size(c.look), { s, home, hurry: this.rand(), from: home, to: home, t: 1, wait: this.rand() * 3, shove: 0 });
    return c;
  }

  private place(s: number, me: Vehicle): void {
    const z = -s, city = laneOpen(0, z, 250);
    this.gap = (city ? GAP.city : GAP.coast) * (0.5 + this.rand());
    if (s < 0) return;
    const c = this.spawn(false, s, Math.floor(this.rand() * 4));
    if (!c) return;
    if (!city) c.from = c.to = COAST_RIGHT;
    c.lateral = c.aim = laneAt(c.to, z);
    c.speed = this.cruise(c, z);
    if (s < me.s && c.speed <= me.speed) return; // 뒤에서 나타나도 따라오지 못한다
    if (this.same.some((o) => Math.abs(o.s - s) < 28 && near(o, c.lateral))) return;
    c.active = true;
    this.same.push(c);
  }

  private placeOncoming(s: number): void {
    this.gapOther = GAP.oncoming * (0.4 + this.rand() * 1.2);
    if (s < 0 || wideAt(-s) < 1) return;
    const lane = Math.floor(this.rand() * 4);
    if (this.cars.some((o) => o.active && o.oncoming && o.home === lane && Math.abs(o.s - s) < 30)) return;
    const c = this.spawn(true, s, lane);
    if (!c) return;
    c.speed = CITY_SPEED[3 - lane]; // 같은 차선은 같은 속도라 서로 부딪히지 않는다. 가운데 분리대 쪽이 빠르다
    c.lateral = c.aim = otherCentre(-s) + CITY_LANES[lane];
    c.active = true;
  }
}
