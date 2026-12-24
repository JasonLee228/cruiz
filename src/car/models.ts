import * as THREE from 'three';
import { buildCockpit, type Cockpit, type Trim } from './cockpit';
import { buildExterior } from './exterior';
import { Shell, type Body, type Cabin, type Frame } from './shell';
import { addLods } from '../lod';
import { carMaterials, carMesh, loadCar, type Look } from './model';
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
  body: Body | Frame;
  cabin: Cabin;
  /** 앞·뒤 유리 그림을 어느 쪽에서 투영할지. 누운 유리는 위에서, 선 유리는 앞뒤에서 */
  glassView: ['top' | 'front', 'top' | 'rear'];
  wheel: { r: number; width: number; rim: number; style?: Rim };
  trim: Trim;
  /** 모델 파일(public/assets/cars)로 그리는 차의 색. 없으면 코드로 차체를 만든다 */
  look?: Look;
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
    seatZ: 0.14, eyeDrop: 0.18,
  },
  {
    // 8세대 골프 GTI 오마주
    id: 'hatch', name: 'Hatchback', color: '#9c0a0f', metal: 0.3,
    length: 4.29, width: 1.79,
    look: {
      paint: ['#8f070c', 0.34, 0.3, 1, 0, 1], valance: ['#0c0c0e', 0.3, 0, 1], caliper: ['#b40e14', 0.3, 0, 1], lampdark: ['#2a0305', 0.1, 0, 1],
      rim: ['#0d0d0f', 0.28, 0.4, 1], alloy: ['#b9bcc0', 0.3, 0.55, 1], redline: ['#d01018', 0.3, 0, 1, 0.4], mesh: ['#121214', 0.28, 0, 1],
    },
    body: {
      front: -2.195, rear: 2.095, width: 1.78, bottom: 0.17,
      top: [[-2.19, 0.6], [-2.05, 0.78], [-1.8, 0.91], [-1.4, 0.97], [-0.95, 1], [0, 1], [1.4, 1.03], [1.85, 1.02], [2.09, 0.96]],
      arch: 0.352, axles: [-1.3155, 1.3155], wheelR: 0.324,
    },
    // 운전석에서 보이는 기둥과 천장 자리
    cabin: {
      line: [[-1.153, 0.998], [-1, 1.087], [-0.8, 1.2], [-0.6, 1.306], [-0.43, 1.385], [-0.27, 1.426], [0, 1.451], [0.3, 1.463], [0.6, 1.462], [0.9, 1.451], [1.2, 1.431], [1.45, 1.408], [1.6, 1.36], [1.72, 1.2], [1.86, 1.02]],
      width: 0.8, tumble: 0.22, bow: [0.18, 0.12], bend: 2.4, corner: 0.09,
    },
    glassView: ['top', 'rear'],
    wheel: { r: 0.324, width: 0.235, rim: 0.249 },
    trim: { dash: '#2a2b2f', panel: '#23262b', seat: '#232326', accent: '#b3222a' },
    seatZ: 0.1, eyeDrop: 0.18,
  },
  {
    // 현행(992) 911 GT3 RS 오마주. 모델은 scripts/cars/rs.py
    id: 'sports', name: 'Sports', color: '#bdb8ae', metal: 0,
    length: 4.57, width: 1.96,
    look: {
      paint: ['#85888a', 0.36, 0.35, 1, 0, 1], stripe: ['#a50d14', 0.3, 0, 1], rim: ['#6d070c', 0.3, 0.3, 1], caliper: ['#d99a0a', 0.35, 0, 1],
      wing: ['#0b0b0c', 0.34, 0, 1, 0, 2], blade: ['#0e0f10', 0.45], valance: ['#101113', 0.42], mouth: ['#060606', 0.7],
    },
    body: {
      front: -2.27, rear: 2.28, width: 1.92, bottom: 0.15,
      top: [[-2.27, 0.45], [-1.85, 0.68], [-1.3, 0.84], [-0.9, 0.88], [0, 0.89], [1, 0.93], [1.9, 0.9], [2.2, 0.87]],
      arch: 0.375, axles: [-1.229, 1.228], wheelR: 0.36,
    },
    cabin: {
      line: [[-0.84, 0.866], [-0.657, 0.967], [-0.425, 1.09], [-0.217, 1.201], [-0.078, 1.254], [0.156, 1.284], [0.39, 1.274], [0.858, 1.205], [1.093, 1.14], [1.329, 1.072], [1.575, 0.999], [1.892, 0.896]],
      width: 0.79, tumble: 0.26, bow: [0.24, 0.12], bend: 2.2, corner: 0.09,
    },
    glassView: ['top', 'top'],
    wheel: { r: 0.36, width: 0.3, rim: 0.283 },
    trim: { dash: '#232427', panel: '#2b2e33', seat: '#1d1d20', accent: '#b3222a' },
    seatZ: 0.24, eyeDrop: 0.15,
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
    seatZ: 0.02, eyeDrop: 0.18,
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
    seatZ: -1.12, eyeDrop: 0.18,
  },
];

/** 차를 만들 준비를 한다. 파일을 못 받으면 기본 차의 차체로 대신한다. */
export const modelReady = (spec: CarSpec): Promise<void> => (spec.look ? loadCar(spec.id).catch(() => undefined) : Promise.resolve());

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
let blob: THREE.MeshBasicMaterial | undefined;
export function shadeMaterial(): THREE.MeshBasicMaterial {
  if (!blob) {
    const c = document.createElement('canvas');
    c.width = 64; c.height = 128;
    const x = c.getContext('2d')!;
    x.filter = 'blur(7px)';
    x.fillStyle = '#000';
    x.fillRect(14, 14, 36, 100);
    blob = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, opacity: 0.8, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  }
  return blob;
}
function contactShadow(spec: CarSpec): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(spec.width * 1.55, spec.length * 1.24).rotateX(-Math.PI / 2), shadeMaterial());
  m.position.y = 0.015;
  return m;
}

/** 켜는 등, 차 밑 그늘처럼 어느 차에나 있는 것을 더해 한 대로 묶는다 */
export function buildCar(spec: CarSpec): CarModel {
  const root = new THREE.Group();
  const glow = { value: 0 };
  const shade = contactShadow(spec);
  root.add(shade);
  const wheels: THREE.Mesh[] = [];
  const hidden: THREE.Object3D[] = [shade];
  const put = (g: THREE.BufferGeometry, m: THREE.Material, shadow = true): THREE.Mesh => {
    const o = new THREE.Mesh(g, m);
    o.castShadow = o.receiveShadow = shadow;
    if (!m.transparent) o.renderOrder = -1; // 차를 먼저 그려 뒤에 가려진 풍경은 칠하지 않는다
    addLods(o);
    root.add(o);
    return o;
  };
  const addWheel = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number): void => {
    const w = put(g, m);
    w.position.set(x, y, z);
    if (x < 0) w.scale.x = -1;
    // 조향(y) 후에 회전(x)이 적용되도록 순서를 바꾼다. 기본 순서면 핸들을 꺾을 때 바퀴축이 흔들린다.
    w.rotation.order = 'YXZ';
    wheels.push(w);
  };

  const mesh = carMesh(spec.id);
  let lampY = 0.7;
  let shell: Shell;
  if (mesh && spec.look) {
    const m = carMaterials(mesh, spec.look, glow);
    put(mesh.body, m.body);
    hidden.push(put(mesh.inside, m.body, false), put(mesh.glass, m.glass, false));
    for (const [i, [x, y, z]] of mesh.at.entries()) for (const f of [-1, 1]) addWheel(mesh.wheel[i], m.wheel, f * x, y, z);
    shell = new Shell(spec.body, spec.cabin);
  } else {
    const e = buildExterior(spec.look ? CARS[0] : spec, glow);
    put(e.body, e.material);
    const { axles, width } = spec.body;
    const wx = width / 2 - spec.wheel.width / 2 - 0.012;
    for (const z of axles) for (const f of [-1, 1]) addWheel(e.wheel, e.material, f * wx, spec.wheel.r, z);
    ({ shell, lampY } = e);
  }
  hidden.push(...wheels);

  const headlight = new THREE.SpotLight('#fff1c9', 0, 60, 0.5, 0.6, 1.2);
  headlight.position.set(0, lampY, spec.body.front + 0.1);
  headlight.target.position.set(0, 0, -20);
  root.add(headlight, headlight.target);

  const cockpit = buildCockpit(spec, shell);
  cockpit.hidden.push(...hidden);
  root.add(cockpit.group);

  return { root, wheels, headlight, glow, wheelRadius: spec.wheel.r, cockpit };
}
