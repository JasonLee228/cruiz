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
  // 배기음 녹음(675~3300rpm)을 원래 높이 가까이에서 들려주도록 낮은 회전에서 힘을 쓰는 큰 V8로 둔다
  sports: { idle: 700, redline: 3800, tops: [14, 21, 28, 36, 46, 58], accel: 11, shift: 0.14 },
  suv: { idle: 660, redline: 4000, tops: [8, 13, 20, 28, 37, 48], accel: 6, shift: 0.38 },
  van: { idle: 900, redline: 3900, tops: [8, 15, 24, 36], accel: 5, shift: 0.55 },
};

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** 엔진 토크 곡선(최대 1): 저회전에서 약하고, 중고회전에서 가장 세고, 한계 근처에서 떨어진다. x는 한계 대비 회전수 */
const torque = (x: number): number => Math.max(0.5, 1 - 1.4 * (Math.min(x, 1) - 0.65) ** 2);

export class Gearbox {
  /** 지금 단 (1부터) */
  gear = 1;
  /** 엔진 회전수. 클러치가 붙어 있으면 바퀴 속도와 기어비로 정해진다. */
  rpm = 0;
  /** 엔진이 힘을 쓰는 정도 0..1. 변속하는 동안에는 가속 페달을 뗀 것처럼 준다. */
  load = 0;
  private d = DRIVETRAINS.classic;
  /** 변속 판단에 쓰는 가속 페달 깊이 0..1. 밟으면 바로, 떼면 천천히 따라간다. */
  private pedal = 0;
  /** 남은 변속 시간, 지난 변속 뒤 흐른 시간, 브레이크를 뗀 뒤 흐른 시간 (s) */
  private shifting = 0;
  private since = 9;
  private coasting = 9;
  /** 마지막 변속 방향: 1 올림, -1 내림, 0 아직 없음 */
  private dir = 0;

  /** 차가 바뀌면 지금 속도로 편하게 달리는 단에서 시작한다. */
  setCar(id: CarId, speed: number): void {
    this.d = DRIVETRAINS[id];
    this.gear = 1;
    this.pedal = 0.3;
    while (this.gear < this.d.tops.length && this.rpmAt(speed, this.gear) > this.upLine()) this.gear++;
    this.shifting = 0;
    this.since = this.coasting = 9;
    this.dir = 0;
    this.rpm = Math.max(this.d.idle, this.rpmAt(speed, this.gear));
  }

  /** 지금 단과 회전수에서 낼 수 있는 가속도. 올리는 동안에는 힘이 끊긴다. */
  get maxAccel(): number {
    if (this.shifting > 0 && this.dir > 0) return 0;
    return this.d.accel * (this.d.tops[0] / this.d.tops[this.gear - 1]) ** 0.7 * torque(this.rpm / this.d.redline);
  }

  /** 한계 대비 회전수 0..1 */
  get rev(): number {
    return this.rpm / this.d.redline;
  }

  /** 방금 바꾼 방향 (화면 표시용): 1 올림, -1 내림, 0 바꾼 지 오래됨 */
  get recent(): number {
    return this.since < 0.8 ? this.dir : 0;
  }

  private rpmAt(speed: number, gear: number): number {
    return (speed / this.d.tops[gear - 1]) * this.d.redline;
  }

  /** 이 회전수를 넘으면 올린다. 살살 밟으면 일찍, 깊게 밟으면 한계 가까이까지 끌고 간다. */
  private upLine(): number {
    return this.d.redline * mix(0.46, 0.93, this.pedal ** 1.5);
  }

  /** 이 회전수 아래로 떨어지면 내린다. 올린 직후의 회전수보다 늘 낮아서 오르락내리락하지 않는다. */
  private downLine(): number {
    return this.d.redline * mix(0.2, 0.48, this.pedal ** 1.5);
  }

  /** wanted: 운전자가 바라는 가속도(m/s², 음수면 감속), slope: 오르막이면 양수 */
  update(dt: number, speed: number, wanted: number, slope: number): void {
    const { idle, redline, tops, shift, accel } = this.d;
    const cruise = clamp01(0.22 + 0.25 * (speed / tops[tops.length - 1]) + slope * 2);
    const demand = wanted > 0 ? Math.max(cruise, clamp01(wanted / (accel * 0.45))) : clamp01(cruise + wanted * 0.3);
    this.pedal += (demand - this.pedal) * (1 - Math.exp(-(demand > this.pedal ? 8 : 1.5) * dt));
    const braking = wanted < -1.5;
    this.coasting = wanted < -0.5 ? 0 : this.coasting + dt;
    this.since += dt;

    if (this.shifting > 0) this.shifting = Math.max(0, this.shifting - dt);
    else this.decide(speed, braking);

    // 정지에서 출발할 때는 클러치가 미끄러지며 회전수가 먼저 오른다
    const slip = this.gear === 1 ? idle + (redline * 0.35 - idle) * (demand - Math.min(cruise, demand)) : idle;
    // 내릴 때는 회전수를 살짝 넘겨 '부웅' 하고 바퀴 속도에 맞춘다
    const blip = this.shifting > 0 && this.dir < 0 ? 1.08 : 1;
    const target = Math.min(redline, Math.max(slip, this.rpmAt(speed, this.gear) * blip));
    this.rpm += (target - this.rpm) * (1 - Math.exp(-(this.shifting > 0 ? 4 / shift : 14) * dt));
    const load = this.shifting > 0 ? (this.dir > 0 ? 0 : 0.9) : demand;
    this.load += (load - this.load) * (1 - Math.exp(-18 * dt));
  }

  /** 회전수를 보고 단을 올릴지 내릴지 정한다. */
  private decide(speed: number, braking: boolean): void {
    const { redline, tops } = this.d;
    const now = this.rpmAt(speed, this.gear);
    // 방향을 뒤집는 변속은 더 기다린다. 한계 회전수를 넘기 직전이면 바로 올린다.
    const ready = (dir: number): boolean => this.since > (this.dir === -dir ? 1.5 : 0.45);
    if (this.gear < tops.length && (now > redline * 0.97 || (now > this.upLine() && ready(1) && this.coasting > 1.2))) {
      this.change(1);
    } else if (this.gear > 1) {
      const lower = this.rpmAt(speed, this.gear - 1);
      // 브레이크를 밟으면 엔진 브레이크가 걸리도록 회전수를 살려 가며 한 단씩 내린다
      const line = braking ? Math.max(this.downLine(), redline * 0.42) : this.downLine();
      // 깊게 밟았는데 아랫단에서 힘이 더 나면 내린다 (킥다운)
      const kickdown = this.pedal > 0.8 && lower < redline * 0.8;
      if ((now < line || kickdown) && lower < redline * 0.85 && ready(-1)) this.change(-1);
    }
  }

  private change(dir: 1 | -1): void {
    this.gear += dir;
    this.dir = dir;
    this.shifting = this.d.shift;
    this.since = 0;
  }
}
