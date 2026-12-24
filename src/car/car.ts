import * as THREE from 'three';
import { inCity, railAt, roadDX, roadDY, roadHalf, roadX, roadY } from '../world/path';
import { clear, COAST_RIGHT, ease, follow, laneAt, laneOpen, leader, reach, type TrafficCar, type Vehicle } from '../world/traffic';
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
/** 오토: 차선을 옮기는 데 걸리는 시간 (s). 앞차가 가까우면 빠르게 옮긴다. */
const LANE_CHANGE_TIME = 3.5;
const LANE_CHANGE_FAST = 1.6;
/** 오토: 앞차에 닿기까지 이만큼(s) 남으면 비켜 갈 차선을 찾는다 */
const OVERTAKE_AT = 6.5;
/** 오토: 앞차 뒤에서 줄이는 감속도 (m/s²)와 남겨 두는 거리 (m) */
const FOLLOW_BRAKE = 5;
const FOLLOW_GAP = 9;
/** 부딪힌 앞차가 한 번에 빨라질 수 있는 정도 (m/s) */
const PUSH = 12;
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
  /** 오토: 차선 번호로 나타낸 차선 변경 (from → to, 진행도 t, 걸리는 시간). off는 오토를 켤 때 차선에서 벗어나 있던 거리. */
  private lane = { from: COAST_RIGHT, to: COAST_RIGHT, t: 1, wait: 0, time: LANE_CHANGE_TIME, off: 0 };
  /** 도로 위의 다른 차 */
  traffic: TrafficCar[] = [];
  /** 다른 차와 부딪혀 차가 흔들리는 정도 0..1. 카메라가 따라 흔들린다. */
  jolt = 0;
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
    let pedal = input.throttle > 0 && this.speed > limit ? 0 : input.throttle;
    let goal = pedal > 0 ? limit : Math.min(this.targetSpeed, limit);
    if (auto) {
      // 비켜 갈 자리가 날 때까지 앞차 뒤를 따라간다
      const safe = this.followSpeed();
      if (this.speed > safe + 1.5) pedal = -1;
      else if (goal > safe) [pedal, goal] = [0, safe];
    }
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
    // 4차로가 2차로로 좁아지는 곳에서는 차로를 따라 함께 가운데로 모인다. 오토는 차선을 따라가고, 매뉴얼은 직접 피해야 한다.
    if (!manual && !auto && roadHalf(this.z) < half) this.lateral *= roadHalf(this.z) / half;
    this.touch(dt);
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

  /** 도로 위의 차 한 대로 본 내 차 */
  get vehicle(): Vehicle {
    return { s: this.distance, lateral: this.lateral, aim: this.wasAuto ? laneAt(this.lane.to, this.z) : this.lateral, speed: this.speed, length: this.length, width: this.halfWidth * 2 };
  }

  /** 지금 자리와 옮겨 가는 차선에 있는 앞차를 들이받지 않을 속도 */
  private followSpeed(): number {
    const me = this.vehicle;
    return Math.min(...[me.lateral, me.aim].map((x) => follow(leader(me, x, this.traffic), FOLLOW_BRAKE, FOLLOW_GAP)));
  }

  /**
   * 자동 주행: 차선 중앙을 따라가다가 앞차가 가까워지면 빈 차선으로 추월한다.
   * 길이 비어 있어도 가끔 옆 차선으로 옮기고, 왼쪽 차선에서는 오래 머물지 않고 다시 오른쪽으로 돌아온다.
   */
  private autoSteer(dt: number, entered: boolean): number {
    const lane = this.lane, z = this.z;
    if (entered) {
      // 다른 모드에서 넘어오면 가까운 차선으로 천천히 들어간다.
      const gap = (k: number): number => Math.abs(laneAt(k, z) - this.lateral);
      lane.from = lane.to = [COAST_RIGHT, 1, 0, 3].filter((k) => laneOpen(k, z, 0)).reduce((a, b) => (gap(b) < gap(a) ? b : a));
      lane.off = this.lateral - laneAt(lane.to, z);
      lane.t = 0;
      lane.time = LANE_CHANGE_TIME;
      lane.wait = 8 + Math.random() * 12;
    }
    if (lane.t >= 1) {
      lane.wait -= dt;
      if (this.autoPace && this.speed > LANE_CHANGE_MIN_SPEED) this.chooseLane();
    }
    const before = laneAt(lane.from + (lane.to - lane.from) * ease(lane.t), z) + lane.off * (1 - ease(lane.t));
    lane.t = Math.min(1, lane.t + dt / lane.time);
    const target = laneAt(lane.from + (lane.to - lane.from) * ease(lane.t), z) + lane.off * (1 - ease(lane.t));
    // 목표가 옮겨 가는 속도만큼 미리 핸들을 돌리고(앞먹임), 남은 오차는 비례 제어로 메운다.
    const rate = dt > 0 ? (target - before) / dt : 0;
    const gain = STEER_RATE * Math.max(Math.min(this.speed, 20), 1) * 0.35;
    return THREE.MathUtils.clamp(rate / gain + (target - this.lateral) * 0.8, -1, 1);
  }

  private chooseLane(): void {
    const { lane, z } = this, me = this.vehicle;
    const ahead = 60 + this.speed * 8; // 곧 끝나는 차선으로는 들어가지 않는다
    /** 그 차선으로 계속 달리면 앞차에 닿기까지 걸리는 시간 (s). 달릴 수 없으면 0 */
    const time = (k: number): number => (laneOpen(k, z, ahead) ? reach(me, leader(me, laneAt(k, z), this.traffic)) : 0);
    // 뒤차가 놀라지 않고, 그 차선의 앞차 뒤에서 여유 있게 줄일 수 있는 자리인지
    const free = (k: number): boolean => laneOpen(k, z, ahead) && clear(me, laneAt(k, z), this.traffic, 1.5)
      && me.speed <= follow(leader(me, laneAt(k, z), this.traffic), FOLLOW_BRAKE, FOLLOW_GAP);
    const go = (to: number, seconds: number): void => {
      Object.assign(lane, { from: lane.to, to, t: 0, time: seconds, off: 0 });
      // 오른쪽 차선에서는 12~35초, 왼쪽 차선에서는 5~12초 머문다.
      lane.wait = to >= COAST_RIGHT ? 12 + Math.random() * 23 : 5 + Math.random() * 7;
    };
    const sides = [lane.to - 1, lane.to + 1].filter(free);
    const now = time(lane.to);
    if (now < OVERTAKE_AT) {
      // 바로 옆이 곧 막혀도 그 너머가 비어 있으면 거쳐 간다
      const worth = (k: number): number => Math.max(time(k), time(2 * k - lane.to) * 0.7);
      const best = sides.reduce((a, b) => (worth(b) > worth(a) ? b : a), sides[0]);
      if (best !== undefined && worth(best) > now + 1) go(best, THREE.MathUtils.clamp(now * 0.6, LANE_CHANGE_FAST, LANE_CHANGE_TIME));
    } else if (lane.wait <= 0) {
      const open = sides.filter((k) => time(k) > 14);
      if (open.length) go(open[Math.floor(Math.random() * open.length)], LANE_CHANGE_TIME);
      else lane.wait = 1;
    }
  }

  /** 다른 차와 닿았으면 서로 밀어낸다. 뒤에서 받으면 앞차 속도로 줄고, 옆이 닿으면 옆으로 튕긴다. 차가 부서지거나 멈추지는 않는다. */
  private touch(dt: number): void {
    this.jolt = THREE.MathUtils.damp(this.jolt, 0, 5, dt);
    for (const o of this.traffic) {
      const ds = o.s - this.distance, side = this.lateral - o.lateral;
      const over = (o.length + this.length) / 2 - Math.abs(ds), beside = o.width / 2 + this.halfWidth - Math.abs(side);
      if (over <= 0 || beside <= 0) continue;
      const closing = (this.speed - o.speed) * Math.sign(ds);
      if (over < Math.max(closing, 0) * dt * 2 + 0.5 && beside > 0.2) {
        this.jolt = Math.max(this.jolt, Math.min(1, closing / 25));
        this.distance -= over * Math.sign(ds);
        if (closing <= 0) continue;
        if (ds > 0) {
          o.speed += Math.min(closing * 0.6, PUSH);
          this.speed = Math.min(this.speed, Math.max(0, o.speed - 1));
          this.targetSpeed = Math.min(this.targetSpeed, this.speed);
        } else o.speed = this.speed;
      } else {
        const dir = Math.sign(side) || 1;
        this.jolt = Math.max(this.jolt, 0.25);
        this.lateral += dir * beside * 0.6;
        o.shove -= dir * beside * 0.4;
        o.lateral -= dir * beside * 0.4;
        this.speed = THREE.MathUtils.damp(this.speed, Math.min(this.speed, o.speed), 0.8, dt);
        if (Math.sign(this.heading) === dir) this.heading = THREE.MathUtils.damp(this.heading, 0, 6, dt); // +heading은 왼쪽
      }
    }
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
