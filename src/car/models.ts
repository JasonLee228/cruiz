import * as THREE from 'three';
import { buildCockpit, type Cockpit, type Trim } from './cockpit';
import { buildExterior } from './exterior';
import type { Body, Cabin } from './shell';
import type { Rim } from './wheel';

export type { Cockpit } from './cockpit';
export type CarId = 'classic' | 'hatch' | 'sports' | 'suv' | 'van';

/** 차 한 대의 치수(m)와 색. 앞이 -z, 바닥이 y = 0 */
export interface CarSpec {
  id: CarId;
  name: string;
  /** 도장 색, 금속 알갱이 정도(0 = 단색 도장), 투톤일 때 윗부분 색 */
  color: string;
  metal: number;
  upper?: string;
  length: number;
  width: number;
  body: Body;
  cabin: Cabin;
  /** 비치는 유리와 속이 파인 등·그릴로 만든 차. 면도 더 촘촘하다 */
  clear?: true;
  /** 앞·뒤 유리 그림을 어느 쪽에서 투영할지. 누운 유리는 위에서, 선 유리는 앞뒤에서 */
  glassView: ['top' | 'front', 'top' | 'rear'];
  wheel: { r: number; width: number; rim: number; style: Rim };
  trim: Trim;
  /** 최고 속도(m/s) */
  maxSpeed: number;
  /** 운전석 눈 위치: 앞뒤 z, 천장에서 내려온 거리 */
  seatZ: number;
  eyeDrop: number;
}

export const CARS: CarSpec[] = [
  {
    // 1960년대풍 세단 (기본 차종)
    id: 'classic', name: 'Classic', color: '#5f948a', metal: 0,
    length: 4.3, width: 1.74,
    body: {
      front: -2.06, rear: 2.08, width: 1.72, bottom: 0.25, mid: 0.6,
      top: [[-2.06, 0.86], [-1.8, 0.905], [-0.95, 0.955], [-0.6, 0.965], [1.3, 0.96], [1.7, 0.935], [2.08, 0.88]],
      nose: { across: 0.42, down: 0.2, p: 3.2 }, tail: { across: 0.5, down: 0.22, p: 2.9 },
      noseLine: [[0.25, 0.14], [0.4, 0.05], [0.55, 0.005], [0.75, 0], [0.95, 0.05]],
      tailLine: [[0.25, 0.14], [0.45, 0.02], [0.6, 0], [0.75, 0.01], [0.95, 0.07]],
      side: [[0, 0.88], [0.14, 0.95], [0.35, 0.99], [0.6, 1], [0.7, 0.995], [0.78, 0.97], [1, 0.9]],
      shoulder: 0.8, square: 3, flare: 0.012, arch: 0.375, axles: [-1.28, 1.24], wheelR: 0.325,
    },
    cabin: {
      line: [[-0.82, 0.9], [-0.5, 1.13], [-0.24, 1.32], [-0.08, 1.395], [0.12, 1.425], [0.45, 1.435], [0.75, 1.415], [0.95, 1.36], [1.18, 1.18], [1.5, 0.9]],
      width: 0.9, tumble: 0.2, bow: [0.16, 0.17], bend: 2.4, corner: 0.1,
    },
    glassView: ['top', 'top'],
    wheel: { r: 0.325, width: 0.185, rim: 0.205, style: 'cap' },
    trim: { dash: '#362e2a', panel: '#5a3520', seat: '#7a4a30', accent: '#c9a27c', retro: true },
    maxSpeed: 33, seatZ: 0.14, eyeDrop: 0.18,
  },
  {
    // 8세대 골프 GTI 오마주
    id: 'hatch', name: 'Hatchback', color: '#9c0a0f', metal: 0.3, clear: true,
    length: 4.29, width: 1.79,
    body: {
      front: -2.14, rear: 2.14, width: 1.76, bottom: 0.19, mid: 0.52,
      top: [[-2.14, 0.8], [-1.95, 0.86], [-1.6, 0.925], [-1.2, 0.97], [-0.9, 0.99], [0, 1.0], [1.4, 1.03], [2.14, 1.045]],
      nose: { across: 0.72, down: 0.14, p: 2.5 }, tail: { across: 0.46, down: 0.16, p: 2.8 },
      noseLine: [[0.19, 0.07], [0.3, 0.01], [0.42, 0], [0.58, 0.015], [0.72, 0.05], [0.86, 0.14], [0.98, 0.2]],
      tailLine: [[0.19, 0.09], [0.38, 0.02], [0.55, 0], [0.8, 0.045], [1.03, 0.1]],
      side: [[0, 0.93], [0.12, 0.965], [0.35, 0.985], [0.6, 0.995], [0.74, 1], [0.8, 0.975], [1, 0.93]],
      shoulder: 0.84, square: 2.8, flare: 0.02, arch: 0.372, axles: [-1.29, 1.337], wheelR: 0.333,
      bulge: { x: 0.5, w: 0.13, h: 0.016 },
      folds: [{ line: [[-1.75, 0.8], [0, 0.825], [1.95, 0.84]], depth: 0.016, fade: 0.2 }, { line: [[-1.0, 0.33], [0, 0.36], [1.05, 0.4]], depth: 0.016, fade: 0.14 }],
      dents: [{ end: -1, at: [0.4, 0.6], r: [0.3, 0.06], depth: 0.012 }, { end: 1, at: [0, 0.72], r: [0.6, 0.1], depth: 0.012 }],
    },
    cabin: {
      line: [[-1.08, 0.94], [-0.68, 1.18], [-0.32, 1.36], [-0.08, 1.43], [0.2, 1.462], [0.6, 1.458], [1.05, 1.42], [1.48, 1.36], [1.64, 1.287], [1.84, 1.13], [2.0, 0.97]],
      width: 0.9, tumble: 0.22, bow: [0.2, 0.14], bend: 2.4, corner: 0.1,
    },
    glassView: ['top', 'rear'],
    wheel: { r: 0.333, width: 0.235, rim: 0.247, style: 'turbine' },
    trim: { dash: '#2a2b2f', panel: '#23262b', seat: '#232326', accent: '#b3222a' },
    maxSpeed: 33, seatZ: 0.28, eyeDrop: 0.18,
  },
  {
    // G82 세대 M4 오마주
    id: 'sports', name: 'Sports', color: '#17734a', metal: 0.55, clear: true,
    length: 4.79, width: 1.93,
    body: {
      front: -2.4, rear: 2.39, width: 1.86, bottom: 0.15, mid: 0.46,
      top: [[-2.4, 0.74], [-2.2, 0.8], [-1.9, 0.87], [-1.5, 0.93], [-1.0, 0.965], [-0.7, 0.98], [0.2, 0.995], [1.3, 1.03], [1.9, 1.05], [2.39, 1.04]],
      nose: { across: 0.72, down: 0.12, p: 2.5 }, tail: { across: 0.55, down: 0.12, p: 2.7 },
      noseLine: [[0.15, 0.06], [0.26, 0], [0.45, 0], [0.6, 0.015], [0.72, 0.05], [0.88, 0.15]],
      tailLine: [[0.15, 0.17], [0.3, 0.08], [0.42, 0.03], [0.56, 0], [0.74, 0.045], [0.9, 0.05], [1.0, 0.01], [1.05, 0]],
      side: [[0, 0.93], [0.14, 0.96], [0.35, 0.96], [0.55, 0.975], [0.74, 0.99], [0.8, 0.965], [1, 0.9]],
      shoulder: 0.85, square: 2.6, flare: 0.045, crest: 0.025, arch: 0.385, axles: [-1.54, 1.317], wheelR: 0.345,
      bulge: { x: 0.36, w: 0.1, h: 0.02 },
      folds: [{ line: [[-1.25, 0.8], [0.3, 0.86], [2.1, 0.92]], depth: 0.014, fade: 0.18 }, { line: [[-1.15, 0.36], [-0.2, 0.42], [1.0, 0.56]], depth: 0.03, fade: 0.27 }],
      dents: [{ end: -1, at: [0.62, 0.42], r: [0.2, 0.1], depth: 0.045 }, { end: -1, at: [0.21, 0.66], r: [0.15, 0.05], depth: -0.012 }, { end: 1, at: [0.75, 0.62], r: [0.16, 0.12], depth: 0.03 }],
    },
    cabin: {
      line: [[-0.86, 0.92], [-0.5, 1.13], [-0.2, 1.29], [0.0, 1.355], [0.22, 1.388], [0.5, 1.385], [0.85, 1.335], [1.2, 1.245], [1.55, 1.13], [1.95, 0.98]],
      width: 0.84, tumble: 0.25, bow: [0.24, 0.12], bend: 2.2, corner: 0.09,
    },
    glassView: ['top', 'top'],
    wheel: { r: 0.345, width: 0.28, rim: 0.265, style: 'star' },
    trim: { dash: '#26272a', panel: '#2b2e33', seat: '#1d1d20', accent: '#2f8f63' },
    maxSpeed: 44, seatZ: 0.42, eyeDrop: 0.15,
  },
  {
    id: 'suv', name: 'SUV', color: '#a5492a', metal: 0.2,
    length: 4.55, width: 1.98,
    body: {
      front: -2.08, rear: 2.02, width: 1.9, bottom: 0.44, mid: 0.85,
      top: [[-2.08, 1.13], [-1.8, 1.16], [-0.9, 1.19], [2.02, 1.21]],
      nose: { across: 0.26, down: 0.16, p: 3 }, tail: { across: 0.14, down: 0.12, p: 2.8 },
      noseLine: [[0.44, 0.06], [0.6, 0.01], [0.8, 0], [1.05, 0.01], [1.2, 0.03]],
      tailLine: [[0.44, 0.05], [0.7, 0], [1.2, 0]],
      side: [[0, 0.955], [0.15, 0.985], [0.4, 1], [0.8, 1], [0.86, 0.985], [1, 0.95]],
      shoulder: 0.88, square: 3.2, flare: 0.012, arch: 0.47, axles: [-1.3, 1.26], wheelR: 0.41,
    },
    cabin: {
      line: [[-0.9, 1.12], [-0.72, 1.4], [-0.55, 1.69], [-0.42, 1.8], [-0.2, 1.845], [0.5, 1.865], [1.5, 1.855], [1.82, 1.82], [1.93, 1.72], [1.97, 1.45], [2.0, 1.12]],
      width: 0.94, tumble: 0.09, bow: [0.1, 0.05], bend: 3, corner: 0.09,
    },
    glassView: ['front', 'rear'],
    wheel: { r: 0.41, width: 0.265, rim: 0.225, style: 'offroad' },
    trim: { dash: '#322f2c', panel: '#3a3d3f', seat: '#5b4634', accent: '#c07b4f' },
    maxSpeed: 28, seatZ: 0.02, eyeDrop: 0.18,
  },
  {
    id: 'van', name: 'Retro Van', color: '#3f7fae', metal: 0, upper: '#e8e0cb',
    length: 4.3, width: 1.78,
    body: {
      front: -2.07, rear: 2.05, width: 1.74, bottom: 0.31, mid: 0.72,
      top: [[-2.07, 1.12], [2.05, 1.12]],
      nose: { across: 0.55, down: 0.12, p: 2.3 }, tail: { across: 0.4, down: 0.12, p: 2.5 },
      noseLine: [[0.31, 0.12], [0.45, 0.03], [0.65, 0], [0.9, 0.02], [1.12, 0.06]],
      tailLine: [[0.31, 0.12], [0.5, 0.02], [0.7, 0], [0.95, 0.01], [1.12, 0.03]],
      side: [[0, 0.92], [0.15, 0.965], [0.4, 0.995], [0.6, 1], [0.94, 0.995], [1, 0.99]],
      shoulder: 0.96, square: 4, flare: 0.012, arch: 0.375, axles: [-1.24, 1.2], wheelR: 0.33,
    },
    cabin: {
      line: [[-2.03, 0.96], [-1.99, 1.12], [-1.93, 1.32], [-1.8, 1.65], [-1.68, 1.81], [-1.45, 1.89], [-1, 1.925], [0.8, 1.925], [1.5, 1.89], [1.76, 1.8], [1.88, 1.62], [1.97, 1.3], [2.01, 1.12], [2.02, 0.96]],
      width: 0.985, tumble: 0.11, bow: [0.5, 0.36], bend: 2.3, corner: 0.16,
    },
    glassView: ['front', 'rear'],
    wheel: { r: 0.33, width: 0.19, rim: 0.205, style: 'cap' },
    trim: { dash: '#35556a', panel: '#d8cfb8', seat: '#8a7357', accent: '#e5dcc6', retro: true },
    maxSpeed: 26, seatZ: -1.12, eyeDrop: 0.18,
  },
];

export function getSpec(id: string | null): CarSpec {
  return CARS.find((c) => c.id === id) ?? CARS[0];
}

export interface CarModel {
  root: THREE.Group;
  /** 앞 왼쪽·오른쪽, 뒤 왼쪽·오른쪽 */
  wheels: THREE.Mesh[];
  headlight: THREE.SpotLight;
  /** 전조등·후미등이 켜진 정도 */
  glow: { value: number };
  wheelRadius: number;
  cockpit: Cockpit;
}

/** 차 밑 그늘. 하늘빛이 차에 가려 어두워지는 자리로, 햇빛 그림자와 별개다. */
let blob: THREE.CanvasTexture | undefined;
function contactShadow(spec: CarSpec): THREE.Mesh {
  if (!blob) {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 128;
    const x = c.getContext('2d')!;
    x.filter = 'blur(7px)';
    x.fillStyle = '#000';
    x.fillRect(14, 14, 36, 100);
    blob = new THREE.CanvasTexture(c);
  }
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(spec.width * 1.55, spec.length * 1.24).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: blob, transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
  );
  m.position.y = 0.015;
  return m;
}

export function buildCar(spec: CarSpec): CarModel {
  const root = new THREE.Group();
  const glow = { value: 0 };
  const { body, wheel, materials, inside, shell, lampY } = buildExterior(spec, glow);
  const mesh = new THREE.Mesh(body, materials.body);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const shade = contactShadow(spec);
  root.add(mesh, shade);
  // 유리 너머로 보이는 것: 차체 안쪽 면, 좌석, 그 앞의 유리. 운전석 뷰에는 따로 만든 실내가 있어 숨긴다.
  const through = inside ? [new THREE.Mesh(inside.hull, materials.back), new THREE.Mesh(inside.seats, materials.body), new THREE.Mesh(inside.glass, materials.glass)] : [];
  if (through.length) root.add(...through);

  const wheels: THREE.Mesh[] = [];
  const { axles, width } = spec.body;
  const wx = width / 2 - spec.wheel.width / 2 - 0.012;
  for (const [x, z] of [[-wx, axles[0]], [wx, axles[0]], [-wx, axles[1]], [wx, axles[1]]]) {
    const w = new THREE.Mesh(wheel, materials.body);
    w.position.set(x, spec.wheel.r, z);
    if (x < 0) w.scale.x = -1;
    w.castShadow = true;
    // 조향(y) 후에 회전(x)이 적용되도록 순서를 바꾼다. 기본 순서면 핸들을 꺾을 때 바퀴축이 흔들린다.
    w.rotation.order = 'YXZ';
    root.add(w);
    wheels.push(w);
  }

  const headlight = new THREE.SpotLight('#fff1c9', 0, 60, 0.5, 0.6, 1.2);
  headlight.position.set(0, lampY, spec.body.front + 0.1);
  headlight.target.position.set(0, 0, -20);
  root.add(headlight, headlight.target);

  const cockpit = buildCockpit(spec, shell);
  cockpit.hidden.push(shade, ...wheels, ...through);
  root.add(cockpit.group);

  return { root, wheels, headlight, glow, wheelRadius: spec.wheel.r, cockpit };
}
