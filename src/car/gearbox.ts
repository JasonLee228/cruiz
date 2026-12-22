import type { CarId } from './models';

// 자동 변속기: 속도와 가속 정도로 기어와 엔진 회전수를 정한다. 엔진 소리(audio.ts)가 이 회전수를 따라간다.

interface Drivetrain {
  idle: number;
  redline: number;
  /** 단마다 엔진이 한계 회전수에 닿는 속도(m/s) */
  tops: number[];
  /** 1단에서 낼 수 있는 가속도(m/s²). 단이 올라갈수록 줄어든다. */
  accel: number;
  /** 변속에 걸리는 시간(s) */
  shift: number;
}

export const DRIVETRAINS: Record<CarId, Drivetrain> = {
  classic: { idle: 900, redline: 4000, tops: [10, 18, 27, 40], accel: 6.5, shift: 0.45 },
  hatch: { idle: 800, redline: 6600, tops: [9, 16, 23, 31, 40, 50], accel: 7.5, shift: 0.28 },
  sports: { idle: 1200, redline: 8200, tops: [14, 21, 28, 36, 46, 58], accel: 11, shift: 0.14 },
  suv: { idle: 660, redline: 4000, tops: [8, 13, 20, 28, 37, 48], accel: 6, shift: 0.38 },
  van: { idle: 900, redline: 3900, tops: [8, 15, 24, 36], accel: 5, shift: 0.55 },
};

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

export class Gearbox {
  /** 지금 단 (1부터) */
  gear = 1;
  rpm = 0;
  /** 엔진이 힘을 쓰는 정도 0..1. 변속하는 동안에는 가속 페달을 뗀 것처럼 준다. */
  load = 0;
  private d = DRIVETRAINS.classic;
  /** 남은 변속 시간과 지난 변속 뒤 흐른 시간 (s) */
  private shifting = 0;
  private since = 0;
  private up = true;

  /** 차가 바뀌면 지금 속도로 편하게 달리는 단에서 시작한다. */
  setCar(id: CarId, speed: number): void {
    this.d = DRIVETRAINS[id];
    this.gear = 1;
    while (this.gear < this.d.tops.length && this.rpmAt(speed, this.gear) > this.upshiftRpm(0.3)) this.gear++;
    this.shifting = 0;
    this.since = 0;
    this.rpm = Math.max(this.d.idle, this.rpmAt(speed, this.gear));
  }

  /** 지금 단에서 낼 수 있는 가속도. 변속하는 동안에는 힘이 끊긴다. */
  get maxAccel(): number {
    if (this.shifting > 0 && this.up) return 0;
    return this.d.accel * (this.d.tops[0] / this.d.tops[this.gear - 1]) ** 0.6;
  }

  private rpmAt(speed: number, gear: number): number {
    return (speed / this.d.tops[gear - 1]) * this.d.redline;
  }

  private upshiftRpm(load: number): number {
    return this.d.redline * (0.42 + 0.53 * load * load);
  }

  /** wanted: 운전자가 바라는 가속도(m/s², 음수면 감속), slope: 오르막이면 양수 */
  update(dt: number, speed: number, wanted: number, slope: number): void {
    const { idle, redline, tops, shift } = this.d;
    const cruise = clamp01(0.22 + 0.25 * (speed / tops[tops.length - 1]) + slope * 2);
    const demand = wanted > 0
      ? Math.max(cruise, clamp01(wanted / (this.d.accel * 0.45))) // 단과 무관하게 재야 변속 직후에 되돌아가지 않는다
      : clamp01(cruise + wanted * 0.3);

    this.since += dt;
    if (this.shifting > 0) {
      this.shifting = Math.max(0, this.shifting - dt);
    } else if (this.since > (demand > 0.7 || wanted < -1 ? 0.4 : 1)) {
      const now = this.rpmAt(speed, this.gear);
      const lower = this.gear > 1 ? this.rpmAt(speed, this.gear - 1) : Infinity;
      if (this.gear < tops.length && now > this.upshiftRpm(demand)) this.change(1);
      // 회전수가 너무 낮거나, 세게 밟았는데 힘을 더 낼 단이 있으면 내린다
      else if (lower < redline * 0.9 && (now < redline * (0.2 + 0.25 * demand) || (demand > 0.9 && lower < redline * 0.75))) this.change(-1);
    }

    // 정지에서 출발할 때는 클러치가 미끄러지며 회전수가 먼저 오른다
    const slip = this.gear === 1 ? idle + (redline * 0.35 - idle) * (demand - cruise) : idle;
    const target = Math.min(redline, Math.max(slip, this.rpmAt(speed, this.gear)));
    const rate = this.shifting > 0 ? 4 / shift : 14;
    this.rpm += (target - this.rpm) * (1 - Math.exp(-rate * dt));
    // 올릴 때는 힘을 빼고, 내릴 때는 살짝 밟아 회전수를 맞춘다
    const load = this.shifting > 0 ? (this.up ? 0 : 0.6) : demand;
    this.load += (load - this.load) * (1 - Math.exp(-18 * dt));
  }

  private change(step: 1 | -1): void {
    this.gear += step;
    this.up = step > 0;
    this.shifting = this.d.shift;
    this.since = 0;
  }
}
