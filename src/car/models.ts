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
    id: 'hatch', name: 'Hatchback', color: '#a3121a', metal: 0.35,
    length: 3.98, width: 1.8,
    body: {
      front: -1.97, rear: 1.95, width: 1.78, bottom: 0.19, mid: 0.56,
      top: [[-1.97, 0.8], [-1.75, 0.87], [-1.4, 0.94], [-1.0, 0.99], [0, 1.015], [1.95, 1.05]],
      nose: { across: 0.62, down: 0.3, p: 2.5 }, tail: { across: 0.42, down: 0.18, p: 2.8 },
      noseLine: [[0.2, 0.1], [0.32, 0.03], [0.45, 0], [0.62, 0.02], [0.78, 0.09], [0.95, 0.2]],
      tailLine: [[0.2, 0.08], [0.4, 0], [0.62, 0.005], [0.68, 0.045], [0.85, 0.05], [1.05, 0.11]],
      side: [[0, 0.93], [0.12, 0.965], [0.35, 0.985], [0.55, 0.995], [0.7, 1], [0.8, 0.98], [1, 0.93]],
      shoulder: 0.84, square: 2.8, flare: 0.02, arch: 0.37, axles: [-1.24, 1.28], wheelR: 0.33,
    },
    cabin: {
      line: [[-1.16, 0.94], [-0.75, 1.17], [-0.35, 1.365], [-0.12, 1.435], [0.15, 1.468], [0.55, 1.47], [1.05, 1.44], [1.45, 1.395], [1.6, 1.33], [1.74, 1.15], [1.86, 0.98]],
      width: 0.9, tumble: 0.2, bow: [0.2, 0.14], bend: 2.4, corner: 0.1,
    },
    glassView: ['top', 'rear'],
    wheel: { r: 0.33, width: 0.225, rim: 0.235, style: 'multi' },
    trim: { dash: '#2a2b2f', panel: '#23262b', seat: '#232326', accent: '#b3222a' },
    maxSpeed: 33, seatZ: 0.2, eyeDrop: 0.18,
  },
  {
    id: 'sports', name: 'Sports', color: '#e0a106', metal: 0.25,
    length: 4.5, width: 1.96,
    body: {
      front: -2.24, rear: 2.22, width: 1.93, bottom: 0.14, mid: 0.46,
      top: [[-2.24, 0.6], [-1.95, 0.7], [-1.45, 0.78], [-0.8, 0.84], [0.2, 0.86], [1.4, 0.89], [2.0, 0.88], [2.22, 0.85]],
      nose: { across: 0.75, down: 0.24, p: 2.4 }, tail: { across: 0.45, down: 0.12, p: 2.7 },
      noseLine: [[0.14, 0.05], [0.22, 0], [0.35, 0.02], [0.5, 0.06], [0.62, 0.16], [0.75, 0.26]],
      tailLine: [[0.14, 0.2], [0.3, 0.06], [0.45, 0.03], [0.62, 0.03], [0.7, 0.05], [0.8, 0.02], [0.9, 0]],
      side: [[0, 0.92], [0.14, 0.955], [0.35, 0.955], [0.55, 0.97], [0.72, 0.985], [0.8, 0.965], [1, 0.9]],
      shoulder: 0.85, square: 2.6, flare: 0.042, crest: 0.055, arch: 0.365, axles: [-1.34, 1.36], wheelR: 0.335,
    },
    cabin: {
      line: [[-0.92, 0.78], [-0.5, 0.98], [-0.15, 1.13], [0.08, 1.195], [0.32, 1.225], [0.6, 1.22], [0.95, 1.155], [1.35, 1.035], [1.85, 0.83]],
      width: 0.83, tumble: 0.24, bow: [0.24, 0.12], bend: 2.2, corner: 0.09,
    },
    glassView: ['top', 'top'],
    wheel: { r: 0.335, width: 0.27, rim: 0.258, style: 'five' },
    trim: { dash: '#26272a', panel: '#2b2e33', seat: '#1d1d20', accent: '#d9a21a' },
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
  const { body, wheel, material, shell, lampY } = buildExterior(spec, glow);
  const mesh = new THREE.Mesh(body, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  const shade = contactShadow(spec);
  root.add(mesh, shade);

  const wheels: THREE.Mesh[] = [];
  const { axles, width } = spec.body;
  const wx = width / 2 - spec.wheel.width / 2 - 0.012;
  for (const [x, z] of [[-wx, axles[0]], [wx, axles[0]], [-wx, axles[1]], [wx, axles[1]]]) {
    const w = new THREE.Mesh(wheel, material);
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
  cockpit.hidden.push(shade, ...wheels);
  root.add(cockpit.group);

  return { root, wheels, headlight, glow, wheelRadius: spec.wheel.r, cockpit };
}
