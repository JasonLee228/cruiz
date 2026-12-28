import type { CarId } from './models';

// 구동계: 페달 → 엔진 힘 → 기어 → 바퀴 힘에서 공기저항·구름저항·경사·엔진브레이크·브레이크를 빼 가속도를 구한다.
// 회전수는 바퀴 속도와 기어비에서 나오고, 엔진 소리(audio.ts)가 그 회전수를 따라간다.

interface Drivetrain {
  idle: number;
  redline: number;
  /** 단마다 엔진이 한계 회전수에 닿는 속도(m/s). 기어비와 같은 뜻이다. */
  tops: number[];
  /** 1단에서 엔진 힘이 가장 셀 때의 가속도(m/s²). 윗단의 힘은 기어비만큼 줄어든다. */
  accel: number;
  /** 타이어가 버티는 가속도(m/s²). 낮은 단의 힘은 여기까지만 길에 전해진다. */
  grip: number;
  /** 변속에 걸리는 시간(s) */
  shift: number;
  /** 최고 속도(m/s). 공기저항은 윗단의 힘으로 이 속도를 조금 넘길 수 있는 만큼으로 정한다. */
  max: number;
}

export const DRIVETRAINS: Record<CarId, Drivetrain> = {
  // 회전수 범위는 녹음에 담긴 범위에 맞춘다. 녹음을 크게 늘이거나 줄여 재생하면 전자음처럼 들린다.
  // 최고 속도: Classic 180, Hatchback 250, Sports 350, SUV 210, Retro Van 150km/h
  classic: { idle: 1500, redline: 3600, tops: [16, 26, 39, 56], accel: 12, grip: 6, shift: 0.5, max: 50 },
  hatch: { idle: 800, redline: 6600, tops: [13, 21, 31, 42, 54, 66, 78], accel: 17, grip: 7, shift: 0.3, max: 69.5 },
  sports: { idle: 700, redline: 3500, tops: [21, 31, 42, 54, 67, 81, 95, 110], accel: 26, grip: 9.5, shift: 0.25, max: 97.3 },
  suv: { idle: 650, redline: 3200, tops: [12, 20, 30, 41, 53, 66], accel: 15, grip: 6, shift: 0.45, max: 58.4 },
  van: { idle: 1350, redline: 3900, tops: [13, 22, 33, 47], accel: 11, grip: 5, shift: 0.55, max: 41.7 },
};

const GRAVITY = 9.8;
/** 구름저항 (m/s²) */
const ROLLING = 0.15;
/** 브레이크를 끝까지 밟았을 때의 감속도 (m/s²) */
const BRAKES = 9;
/** 크루즈로 속도를 줄일 때의 감속도 한계 (m/s²) */
const GENTLE = 4;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (t: number): number => t * t * (3 - 2 * t);
/** v를 to 쪽으로 옮기되 up(오를 때)·down(내릴 때)보다 많이 움직이지 않는다. */
const slew = (v: number, to: number, up: number, down: number): number => v + clamp(to - v, -down, up);

/** 엔진 토크 곡선(최대 1): 저회전에서 약하고, 중고회전에서 가장 세고, 한계 근처에서 떨어진다. x는 한계 대비 회전수 */
const torque = (x: number): number => Math.max(0.5, 1 - 1.4 * (Math.min(x, 1) - 0.65) ** 2);

export class Gearbox {
  /** 지금 단 (1부터) */
  gear = 1;
  /** 엔진 회전수 */
  rpm = 0;
  /** 변속이 끝나면 닿을 회전수. 변속 중이 아니면 rpm과 같다. 소리가 넘어갈 곳을 미리 고를 때 쓴다. */
  settled = 0;
  /** 가속 페달 깊이 0..1 */
  throttle = 0;
  /** 브레이크 깊이 0..1 */
  brake = 0;
  private d = DRIVETRAINS.classic;
  /** 공기저항 계수: 감속도 = drag × 속도² */
  private drag = 0;
  /** 변속 판단에 쓰는 페달 깊이. 밟으면 바로, 떼면 천천히 따라간다. */
  private pedal = 0;
  /**
   * 변속 진행도 0..1 (1이면 끝남), 이전 단의 한계 속도.
   * 순서는 실제 변속기와 같다: 클러치가 풀린다 → 엔진 회전수를 새 단에 맞춘다 → 클러치가 붙는다.
   * 내릴 때는 바퀴 대신 엔진이 스스로 회전수를 올려야 하므로 가속 페달을 한 번 툭 밟는다(레브 매칭).
   */
  private shifting = 1;
  private from = 1;
  /** 지난 변속 뒤 흐른 시간, 감속을 멈춘 뒤 흐른 시간 (s) */
  private since = 9;
  private coasting = 9;
  /** 마지막 변속 방향: 1 올림, -1 내림, 0 아직 없음 */
  private dir = 0;

  /** 차가 바뀌면 지금 속도로 편하게 달리는 단에서 시작한다. */
  setCar(id: CarId, speed: number): void {
    const d = (this.d = DRIVETRAINS[id]);
    const top = d.tops.length;
    const pull = this.full(top, (d.max / d.tops[top - 1]) * d.redline);
    this.drag = (pull - ROLLING) / (d.max * 1.12) ** 2;
    this.gear = 1;
    this.pedal = 0.3;
    while (this.gear < top && this.rpmAt(speed, this.gear) > this.upLine()) this.gear++;
    this.shifting = 1;
    this.since = this.coasting = 9;
    this.dir = 0;
    this.rpm = this.settled = this.engineRpm(speed);
  }

  /** 한계 대비 회전수 0..1 */
  get rev(): number {
    return this.rpm / this.d.redline;
  }

  /** 방금 바꾼 방향 (화면 표시용): 1 올림, -1 내림, 0 바꾼 지 오래됨 */
  get recent(): number {
    return this.since < 0.8 ? this.dir : 0;
  }

  /** 엔진이 내는 힘 0..1 (소리용). 올릴 때는 잠깐 줄고, 내릴 때는 회전수를 맞추느라 솟는다. */
  get load(): number {
    return this.dir < 0 ? Math.max(this.throttle, this.blip) : this.throttle * this.engaged;
  }

  /** 다운시프트 때 회전수를 올리려고 변속기가 스스로 밟는 가속 페달 0..1. 회전수를 높이 올릴수록 깊다. */
  get blip(): number {
    if (this.dir > 0 || this.shifting >= 1) return 0;
    return clamp(0.3 + this.rev, 0, 1) * Math.sin(Math.PI * clamp(this.shifting / 0.85, 0, 1)) ** 0.5;
  }

  /** 변속 중 바퀴로 전달되는 힘. 올릴 때는 엔진 힘을 잠깐 덜어 내고, 내릴 때는 클러치가 거의 풀린다. */
  private get engaged(): number {
    return 1 - (this.dir > 0 ? 0.45 : 0.75) * Math.sin(Math.PI * this.shifting);
  }

  private rpmAt(speed: number, gear: number): number {
    return (speed / this.d.tops[gear - 1]) * this.d.redline;
  }

  /** 이 단과 회전수에서 페달을 끝까지 밟았을 때의 가속도 (m/s²) */
  private full(gear: number, rpm: number): number {
    return Math.min(this.d.grip, this.d.accel * (this.d.tops[0] / this.d.tops[gear - 1]) * torque(rpm / this.d.redline));
  }

  /** 지금 기어비(변속 중에는 두 단 사이)와 토크 컨버터로 정해지는 회전수 */
  private engineRpm(speed: number, top = this.ratio): number {
    const { idle, redline } = this.d;
    // 컨버터: 느릴 때는 엔진이 바퀴보다 먼저 돌고, 바퀴가 따라잡으면 하나로 붙는다
    const stall = idle + Math.max(0, redline * 0.36 - idle) * this.throttle;
    return Math.min(redline, (stall ** 6 + ((speed / top) * redline) ** 6) ** (1 / 6));
  }

  private get ratio(): number {
    return mix(this.from, this.d.tops[this.gear - 1], smooth(clamp((this.shifting - 0.1) / 0.65, 0, 1)));
  }

  /** 이 회전수를 넘으면 올린다. 살살 밟으면 일찍, 깊게 밟으면 한계 가까이까지 끌고 간다. */
  private upLine(): number {
    return this.d.redline * mix(0.46, 0.93, this.pedal ** 1.5);
  }

  /** 이 회전수 아래로 떨어지면 내린다. 올린 직후의 회전수보다 늘 낮아서 오르락내리락하지 않는다. */
  private downLine(): number {
    return this.d.redline * mix(0.2, 0.46, this.pedal ** 1.5);
  }

  /**
   * 한 프레임을 달리고 새 속도를 돌려준다.
   * key: 1 가속 페달, -1 브레이크, 0 크루즈(target 속도 유지). slope: 오르막이면 양수.
   */
  drive(dt: number, speed: number, key: number, target: number, slope: number): number {
    const resist = ROLLING * Math.min(1, speed) + this.drag * speed * speed + GRAVITY * slope;
    const pull = this.full(this.gear, this.rpm);
    // 다운시프트를 마치고 클러치가 붙는 순간 엔진브레이크가 확 걸렸다가 풀린다
    const bite = 1 + (this.dir < 0 && this.shifting === 1 ? Math.exp(-(this.since - this.d.shift) / 0.25) : 0);
    // 페달을 뗀 엔진은 회전수가 높고 단이 낮을수록 세게 붙잡는다
    const hold = 0.11 * this.d.accel * (this.d.tops[0] / this.d.tops[this.gear - 1]) * (0.3 + this.rev) * Math.min(1, speed / 3) * bite;

    // 운전자: 크루즈는 원하는 가속도를 내는 데 필요한 만큼만 밟고, 모자라는 감속만 브레이크로 채운다
    const wanted = key > 0 ? (target - speed) * 4 : Math.max((target - speed) * 0.9, -GENTLE);
    let gas = 0;
    let stop = 0;
    if (key < 0) stop = 1;
    else {
      gas = clamp((wanted + resist + hold) / (pull + hold), 0, 1);
      if (gas === 0) stop = clamp(-(wanted + resist + hold) / BRAKES, 0, 1);
    }
    this.throttle = slew(this.throttle, gas, 4 * dt, 5 * dt);
    this.brake = slew(this.brake, stop, 4 * dt, 8 * dt);

    this.pedal += (this.throttle - this.pedal) * (1 - Math.exp(-(this.throttle > this.pedal ? 10 : 1.5) * dt));
    this.coasting = wanted < -0.5 || key < 0 ? 0 : this.coasting + dt;
    this.since += dt;
    if (this.shifting < 1) this.shifting = Math.min(1, this.shifting + dt / this.d.shift);
    else this.decide(speed);

    const engine = (this.throttle * (pull + hold) - hold) * this.engaged;
    const next = speed + (engine - resist - this.brake * BRAKES) * dt;
    // 회전수를 올려 맞출 때 엔진은 새 단의 회전수를 살짝 넘겼다가 클러치에 붙잡혀 내려온다
    const flare = this.dir < 0 ? 0.06 * Math.sin(Math.PI * clamp((this.shifting - 0.4) / 0.6, 0, 1)) : 0;
    this.rpm = Math.min(this.d.redline, this.engineRpm(speed) * (1 + flare));
    this.settled = this.engineRpm(speed, this.d.tops[this.gear - 1]);
    return next < 0.05 && target < 0.05 ? 0 : Math.max(0, next);
  }

  /** 회전수를 보고 단을 올릴지 내릴지 정한다. */
  private decide(speed: number): void {
    const { redline, tops, shift } = this.d;
    const braking = this.brake > 0.35;
    const now = this.rpmAt(speed, this.gear);
    // 방향을 뒤집는 변속은 더 기다린다. 한계 회전수를 넘기 직전이면 바로 올린다.
    const ready = (dir: number): boolean => this.since > (this.dir === -dir ? 1.8 : 0.7);
    if (this.gear < tops.length && (now > redline * 0.97 || (now > this.upLine() && ready(1) && this.coasting > (this.dir < 0 ? 2.5 : 1.2)))) {
      this.change(1);
    } else if (this.gear > 1) {
      const lower = this.rpmAt(speed, this.gear - 1);
      // 브레이크를 세게 밟을수록 회전수가 높을 때 한 단씩 서둘러 내려, 엔진브레이크를 쓰고 다시 튀어나갈 준비를 한다
      const line = braking ? Math.max(this.downLine(), redline * mix(0.42, 0.68, (this.brake - 0.35) / 0.65)) : this.downLine();
      const soon = braking && this.dir < 0 && this.since > shift + 0.2;
      if (now < line && lower < redline * 0.88 && (soon || ready(-1))) this.change(-1);
      else if (this.pedal > 0.8 && ready(-1)) {
        // 킥다운: 깊게 밟으면 2초 넘게 더 끌 수 있는 가장 낮은 단으로 한 번에 건너뛴다
        let g = this.gear;
        while (g > 1 && tops[g - 2] * 0.93 - speed > 2 * this.full(g - 1, this.rpmAt(speed, g - 1))) g--;
        if (g < this.gear) this.change(-1, this.gear - g);
      }
    }
  }

  private change(dir: 1 | -1, steps = 1): void {
    this.from = this.d.tops[this.gear - 1];
    this.gear += dir * steps;
    this.dir = dir;
    this.shifting = 0;
    this.since = 0;
  }
}
