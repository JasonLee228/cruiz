import * as THREE from 'three';
import { inCity, railAt, roadDX, roadDY, roadHalf, roadX, roadY, wideAt } from '../world/path';
import type { InputState } from '../input';
import { DRIVETRAINS, Gearbox } from './gearbox';
import { buildCar, getSpec, type CarModel, type CarSpec, type Cockpit } from './models';

const STEER_RATE = 0.55;
/** 매뉴얼: 핸들을 끝까지 돌렸을 때의 회전 곡률 (1/m). 도로의 가장 급한 굽이(약 0.015)의 두 배 정도. */
const MANUAL_CURVATURE = 0.03;
/** 매뉴얼: 핸들로 낼 수 있는 가장 큰 옆 가속도 (m/s²). 180km/h를 넘으면 핸들이 점점 무뎌져 고속에서 차가 휙 돌지 않는다. */
const MANUAL_GRIP = 75;
/** 오토: 굽이에서 편하게 느끼는 옆 가속도, 굽이 앞에서 줄이는 감속도 (m/s²) */
const AUTO_CORNER = 7;
const AUTO_BRAKE = 3;
/** 매뉴얼: 도로 방향과 차 방향이 벌어질 수 있는 최대 각도 (rad) */
const MAX_HEADING = 0.5;
/** 오토: 차선의 중앙 (도로 중심에서 옆으로). +는 오른쪽 차선. */
const LANE = 1.9;
const CITY_LANES = [-5.4, -1.8, 1.8, 5.4];
/** 오토: 차선을 옮기는 데 걸리는 시간 (s) */
const LANE_CHANGE_TIME = 3.5;
/** 오토: 이보다 느리면 차선을 바꾸지 않는다 (m/s) */
const LANE_CHANGE_MIN_SPEED = 8;

function roadYaw(z: number): number {
  return Math.atan(roadDX(z));
}

export class Car {
  readonly object: THREE.Group;
  /** 진행 거리 (z는 -distance) */
  distance = 0;
  /** 도로 중심에서 오른쪽(+)으로 떨어진 거리 */
  lateral = 1.9;
  speed = 0;
  targetSpeed = 22;
  /** 바퀴 조향 (-1..1), 화면 표현용 */
  steer = 0;
  readonly gearbox = new Gearbox();
  yaw = 0;
  /** 도로 방향에 대한 차의 방향 (rad, +는 왼쪽). 매뉴얼에서만 벌어지고, 다른 모드에서는 0으로 돌아온다. */
  heading = 0;
  private manual = false;
  /** 차 길이 (m). 카메라가 차를 화면에 담을 거리를 정할 때 쓴다. */
  length = 4.3;
  /** 운전석 실내 (차종마다 다르다). 운전석 뷰의 눈 위치도 여기 있다. */
  cockpit!: Cockpit;
  /** 핸들이 돌아간 정도 (-1..1, +는 오른쪽). 굽이를 따라 도는 만큼도 들어간다. */
  wheelTurn = 0;
  private inCockpit = false;
  /** 오토: 차선 변경. 지금 향하는 차선과, 옮겨 가는 경로(from → to, 진행도 t). */
  private lane = { from: LANE, to: LANE, t: 1, wait: 0 };
  private wasAuto = false;
  /** 오토가 속도까지 맡는다. 시작 화면에서는 끄고 천천히 달린다. */
  autoPace = false;
  /** 오토: 지금 기분(최고 속도 대비 비율), 다음에 바꿀 때까지, 사용자가 속도를 만진 뒤 기다리는 시간 (s) */
  private pace = { mood: 0.7, wait: 0, hold: 0 };

  private wheels: THREE.Mesh[] = [];
  private wheelRadius = 0.38;
  private maxSpeed = 33;
  /** 차체 절반 폭. 가드레일에 닿는 위치를 정한다. */
  private halfWidth = 0.95;
  private night = 0;
  headlight!: THREE.SpotLight;
  private glow!: CarModel['glow'];
  private model!: THREE.Group;
  /** 한 번 만든 차는 보관해 두고, 다시 고를 때 그대로 꺼내 쓴다. */
  private built = new Map<string, CarModel>();

  constructor(id?: string) {
    this.object = new THREE.Group();
    this.object.rotation.order = 'YXZ';
    this.setType(getSpec(id ?? null));
  }

  private modelOf(spec: CarSpec): CarModel {
    let m = this.built.get(spec.id);
    if (!m) {
      m = buildCar(spec);
      this.built.set(spec.id, m);
    }
    return m;
  }

  /** 아직 타 보지 않은 차를 미리 만든다. 셰이더를 준비할 모델을 돌려준다. 이미 만든 차면 null. */
  prepare(spec: CarSpec): THREE.Group | null {
    if (this.built.has(spec.id)) return null;
    const m = this.modelOf(spec);
    m.headlight.visible = false; // 켜진 등의 수가 지금 장면과 같아야 같은 셰이더가 만들어진다. setType이 다시 맞춘다
    return m.root;
  }

  /** 차종을 바꾼다. 위치와 속도는 그대로 유지한다. */
  setType(spec: CarSpec): void {
    if (this.model) this.object.remove(this.model);
    const m = this.modelOf(spec);
    this.model = m.root;
    this.object.add(m.root);
    this.wheels = m.wheels;
    this.wheelRadius = m.wheelRadius;
    this.headlight = m.headlight;
    this.glow = m.glow;
    if (this.cockpit && this.cockpit !== m.cockpit) this.showCockpit(this.cockpit, false);
    this.cockpit = m.cockpit;
    this.showCockpit(m.cockpit, this.inCockpit);
    this.maxSpeed = DRIVETRAINS[spec.id].max;
    this.halfWidth = spec.width / 2;
    this.length = spec.length;
    this.targetSpeed = Math.min(this.targetSpeed, this.maxSpeed);
    this.gearbox.setCar(spec.id, this.speed);
    this.setNight(this.night);
    this.place();
  }

  /** 운전석 뷰에서는 실내를 보이고, 안에서 안 보이는 바퀴는 숨긴다. 바꾸기 전 상태를 돌려준다. */
  setCockpit(on: boolean): boolean {
    const was = this.inCockpit;
    if (on !== was) this.showCockpit(this.cockpit, this.inCockpit = on);
    return was;
  }

  private showCockpit(c: Cockpit, on: boolean): void {
    c.group.visible = on;
    for (const o of c.hidden) o.visible = !on;
  }

  get z(): number {
    return -this.distance;
  }

  setNight(amount: number): void {
    this.night = amount;
    this.headlight.intensity = amount * 230;
    this.headlight.visible = amount > 0.01; // 켜 두기만 해도 모든 화소가 계산하므로 낮에는 뺀다
    // 낮에도 주간등과 후미등은 옅게 켜 둔다
    this.glow.value = 0.35 + amount * 1.5;
    this.cockpit.dial.color.setScalar(1 - amount * 0.35);
  }

  update(dt: number, input: InputState): void {
    // 속도: ↑↓ 는 가속 페달과 브레이크. 떼면 그때 속도를 크루즈로 지킨다.
    if (input.throttle !== 0) this.targetSpeed = this.speed < 0.5 && input.throttle < 0 ? 0 : this.speed;

    const manual = (this.manual = input.mode === 'manual');
    let steerInput = input.steer;
    const auto = input.mode === 'auto';
    if (auto) steerInput = this.autoSteer(dt, !this.wasAuto);
    if (auto && this.autoPace) this.autoSpeed(dt, input.throttle, !this.wasAuto);
    this.wasAuto = auto;
    this.steer = THREE.MathUtils.damp(this.steer, steerInput, 8, dt);

    const offRoad = !inCity(this.z) && Math.abs(this.lateral) > roadHalf(this.z) - 0.8;
    const limit = offRoad ? 14 : this.maxSpeed;
    const pedal = input.throttle > 0 && this.speed > limit ? 0 : input.throttle;
    const goal = pedal > 0 ? limit : Math.min(this.targetSpeed, limit);
    this.speed = this.gearbox.drive(dt, this.speed, pedal, goal, -roadDY(this.z));

    const yaw0 = roadYaw(this.z);
    if (manual) {
      // 매뉴얼: 차는 제 방향으로 곧게 달린다. 도로가 휘면 그만큼 도로와 어긋나므로 직접 핸들을 돌려야 한다.
      const curvature = Math.min(MANUAL_CURVATURE, MANUAL_GRIP / Math.max(this.speed, 1) ** 2);
      this.heading -= this.steer * curvature * this.speed * dt;
      this.heading = THREE.MathUtils.clamp(this.heading, -MAX_HEADING, MAX_HEADING);
    } else {
      // 오토·어시스트: 차가 도로 굽이를 따라간다. 조향은 속도에 비례해 옆으로 이동한다.
      this.heading = THREE.MathUtils.damp(this.heading, 0, 3, dt);
      this.lateral += this.steer * STEER_RATE * Math.min(this.speed, 20) * dt * 0.35;
    }
    this.lateral -= Math.sin(this.heading) * this.speed * dt;
    // 가드레일: 차체 옆면이 레일에 닿으면 더 나가지 못하고, 레일을 긁는 동안 속도가 줄어든다.
    // 차가 조향으로 살짝 틀어지는 만큼(앞 모서리)과 여유를 빼 차체가 레일을 뚫고 보이지 않게 한다.
    const edge = railAt(this.z) - this.halfWidth - 0.35;
    if (Math.abs(this.lateral) > edge) {
      this.lateral = Math.sign(this.lateral) * edge;
      this.speed = THREE.MathUtils.damp(this.speed, Math.min(this.speed, 10), 1.5, dt);
      // 레일 쪽으로 향하던 차는 레일을 따라 나란히 펴진다.
      if (Math.sign(-this.heading) === Math.sign(this.lateral)) this.heading = THREE.MathUtils.damp(this.heading, 0, 6, dt);
    }

    const half = roadHalf(this.z);
    this.distance += this.speed * Math.cos(this.heading) * dt;
    // 4차로가 2차로로 좁아지는 곳에서는 차로를 따라 함께 가운데로 모인다. 매뉴얼은 직접 피해야 한다.
    if (!manual && roadHalf(this.z) < half) {
      const k = roadHalf(this.z) / half;
      this.lateral *= k;
      this.lane.from *= k;
      this.lane.to *= k;
    }
    // 도로가 휜 만큼 도로 기준 방향이 바뀐다 (차의 실제 방향은 그대로).
    if (manual) this.heading -= roadYaw(this.z) - yaw0;
    this.place();

    const spin = (this.speed * dt) / this.wheelRadius;
    for (const w of this.wheels) w.rotation.x -= spin;
    this.wheels[0].rotation.y = this.wheels[1].rotation.y = -this.steer * 0.35;

    if (this.inCockpit) {
      // 핸들: 매뉴얼은 조향 그대로, 오토·어시스트는 도로가 휘는 만큼도 돌린다 (+곡률은 왼쪽).
      const curve = manual ? 0 : (roadYaw(this.z - 3) - roadYaw(this.z + 3)) / 6;
      const turn = THREE.MathUtils.clamp(this.steer * (manual ? 1 : 0.7) - curve * 30, -1, 1);
      this.wheelTurn = THREE.MathUtils.damp(this.wheelTurn, turn, 6, dt);
      this.cockpit.steering.rotation.z = -this.wheelTurn * 1.7;
    }
  }

  /**
   * 자동 주행의 속도: 멈춰 있으면 출발하고, 달리면서 여유 있게 갔다가 속도를 냈다가 한다. 급한 굽이 앞에서는 미리 줄인다.
   * 사용자가 속도 키를 누르면 그 속도를 5초 동안 지킨 뒤 다시 맡는다.
   */
  private autoSpeed(dt: number, throttle: number, entered: boolean): void {
    const p = this.pace;
    if (entered) p.hold = p.wait = 0;
    if (throttle !== 0) p.hold = 5;
    p.hold -= dt;
    if (p.hold > 0) return;
    p.wait -= dt;
    if (p.wait <= 0) {
      p.wait = 9 + Math.random() * 12;
      p.mood = p.mood > 0.7 ? 0.5 + Math.random() * 0.15 : 0.78 + Math.random() * 0.17;
    }
    // 지금 속도로 멈출 수 있는 거리까지 내다보고, 굽이마다 그 앞에서 다 줄일 수 있는 속도로 맞춘다
    let goal = this.maxSpeed * p.mood;
    const far = 40 + this.speed ** 2 / (2 * AUTO_BRAKE);
    let yaw = roadYaw(this.z);
    for (let d = 20; d <= far; d += 20) {
      const next = roadYaw(this.z - d);
      const curve = Math.max(Math.abs(next - yaw) / 20, 1e-4);
      goal = Math.min(goal, Math.sqrt(AUTO_CORNER / curve + 2 * AUTO_BRAKE * (d - 20)));
      yaw = next;
    }
    // 목표를 지금 속도 가까이 두고 움직여야 가속이 부드럽다
    const from = THREE.MathUtils.clamp(this.targetSpeed, this.speed - 3, this.speed + 4);
    this.targetSpeed = from + THREE.MathUtils.clamp(goal - from, -4 * dt, 5 * dt);
  }

  /**
   * 자동 주행: 차선 중앙을 따라가다가 가끔 옆 차선으로 부드럽게 옮긴다.
   * 왼쪽 차선에는 오래 머물지 않고 추월하듯 다시 오른쪽으로 돌아온다.
   */
  private autoSteer(dt: number, entered: boolean): number {
    const lane = this.lane;
    if (entered) {
      // 다른 모드에서 넘어오면 가까운 차선으로 천천히 들어간다.
      lane.from = this.lateral;
      lane.to = this.lanes().reduce((a, b) => (Math.abs(b - this.lateral) < Math.abs(a - this.lateral) ? b : a));
      lane.t = 0;
      lane.wait = 8 + Math.random() * 12;
    }
    if (lane.t >= 1) {
      lane.wait -= dt;
      if (this.autoPace && lane.wait <= 0 && this.speed > LANE_CHANGE_MIN_SPEED) {
        lane.from = lane.to;
        const next = this.lanes().filter((x) => Math.abs(x - lane.to) > 1 && Math.abs(x - lane.to) < 5);
        lane.to = next[Math.floor(Math.random() * next.length)];
        lane.t = 0;
        // 오른쪽 차선에서는 12~35초, 왼쪽 차선에서는 5~12초 머문다.
        lane.wait = lane.to > 0 ? 12 + Math.random() * 23 : 5 + Math.random() * 7;
      }
    }
    lane.t = Math.min(1, lane.t + dt / LANE_CHANGE_TIME);
    const e = lane.t * lane.t * (3 - 2 * lane.t);
    const target = lane.from + (lane.to - lane.from) * e;
    // 목표가 옮겨 가는 속도만큼 미리 핸들을 돌리고(앞먹임), 남은 오차는 비례 제어로 메운다.
    const rate = ((lane.to - lane.from) * 6 * lane.t * (1 - lane.t)) / LANE_CHANGE_TIME;
    const gain = STEER_RATE * Math.max(Math.min(this.speed, 20), 1) * 0.35;
    return THREE.MathUtils.clamp(rate / gain + (target - this.lateral) * 0.8, -1, 1);
  }

  /** 지금 달릴 수 있는 차선들의 중앙 */
  private lanes(): number[] {
    return wideAt(this.z) === 1 ? CITY_LANES : [-LANE, LANE];
  }

  private place(): void {
    const z = this.z;
    const dx = roadDX(z);
    const len = Math.hypot(dx, 1);
    const x = roadX(z) + this.lateral / len;
    const lz = z - (dx / len) * this.lateral;
    this.object.position.set(x, roadY(lz) + 0.02, lz);
    // 오토·어시스트에서는 차선을 옮길 때 차를 살짝 틀어 보여 준다. 매뉴얼은 heading이 실제 방향이다.
    const lean = this.manual ? 0 : this.steer * 0.12 * Math.min(this.speed / 10, 1);
    this.yaw = Math.atan(dx) + this.heading - lean;
    this.object.rotation.y = this.yaw;
    this.object.rotation.x = -Math.atan(roadDY(z));
    this.object.rotation.z = -this.steer * 0.03 * Math.min(this.speed / 15, 1);
  }
}
