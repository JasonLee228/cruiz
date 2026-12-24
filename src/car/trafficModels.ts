import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { asset } from '../asset';
import { light } from '../world/light';
import { roadPoint } from '../world/along';
import { roadDX, roadDY } from '../world/path';
import type { Traffic, TrafficCar } from '../world/traffic';
import { carMaterials } from './model';
import { paintMaterial } from './paint';
import { getSpec, shadeMaterial, type CarId, type CarSpec } from './models';
import type { ShapeReply, ShapeRequest } from './trafficShapes.worker';

/**
 * 다른 차를 그린다. 내 차와 같은 모델을 쓰되 차체와 바퀴를 한 덩어리로 합치고 성긴 모양만 남겨,
 * 차종·거리마다 한 번에 몰아 그린다. 도로에 차가 몇 대든 그리기 호출은 열 번 남짓이다.
 */

/** 도장 자리는 초록으로 칠해 두고, 그릴 때 차마다 다른 색으로 바꾼다. 차의 다른 곳에는 초록이 없다. */
const KEY = '#00ff00';
const COLORS = ['#e6e7e6', '#e6e7e6', '#1a1b1e', '#1a1b1e', '#8d9196', '#5a5e63', '#22344f', '#7c1418', '#2f4238', '#b9a98a'];
const RETRO = ['#5f948a', '#3f7fae', '#b8563c', '#d6b45c', '#8fa9a0', '#7c1418'];
/** 차종이 나올 비율과 색 */
const KINDS: { id: CarId; share: number; colors: string[] }[] = [
  { id: 'hatch', share: 0.4, colors: COLORS },
  { id: 'suv', share: 0.3, colors: COLORS },
  { id: 'classic', share: 0.18, colors: RETRO },
  { id: 'van', share: 0.12, colors: RETRO },
];
/** 카메라에서 이 거리(m)까지는 이만큼(m) 어긋난 모양을 쓴다. 가까운 두 단계만 그림자를 드리운다. */
const LEVELS = [{ to: 30, error: 0.004 }, { to: 70, error: 0.015 }, { to: Infinity, error: 0.08 }];

const paints = new Map<string, THREE.Color>();
const paintOf = (hex: string): THREE.Color => paints.get(hex) ?? paints.set(hex, new THREE.Color(hex)).get(hex)!;

/** 난수 하나로 차종과 그 안에서 쓸 나머지(0..1)를 고른다 */
function pick(look: number): { kind: number; rest: number } {
  let at = 0;
  for (let i = 0; i < KINDS.length; i++) {
    if (look < at + KINDS[i].share) return { kind: i, rest: (look - at) / KINDS[i].share };
    at += KINDS[i].share;
  }
  return { kind: KINDS.length - 1, rest: 0 };
}
export function trafficSize(look: number): { length: number; width: number } {
  const { length, width } = getSpec(KINDS[pick(look).kind].id);
  return { length, width };
}

const glow = { value: 0 };

/** 모양과 도장 그림은 워커가 만든다. 화면을 그리는 스레드에서 만들면 차종마다 0.4초씩 멈칫한다. */
let worker: Worker | undefined;
function shape(spec: CarSpec): Promise<ShapeReply> {
  worker ??= new Worker(new URL('./trafficShapes.worker.ts', import.meta.url), { type: 'module' });
  const w = worker;
  return new Promise((done, fail) => {
    w.onmessage = ({ data }: MessageEvent<ShapeReply | string>) => (typeof data === 'string' ? fail(new Error(data)) : done(data));
    w.onerror = (e) => fail(new Error(e.message));
    const message: ShapeRequest = { spec, url: spec.look && new URL(asset(`cars/${spec.id}.car`), document.baseURI).href, errors: LEVELS.map((l) => l.error) };
    w.postMessage(message);
  });
}

function material(spec: CarSpec, r: ShapeReply): THREE.Material {
  if (spec.look) return carMaterials({ mats: r.mats! }, spec.look, glow).body;
  const [map, surf] = r.images!.map((image) => {
    const t = new THREE.Texture(image);
    t.flipY = false; // 워커에서 뒤집어 두었다
    t.anisotropy = 8;
    t.needsUpdate = true;
    return t;
  });
  map.colorSpace = THREE.SRGBColorSpace;
  return paintMaterial(map, surf, glow);
}

/** 차마다 다른 색과 바퀴 각도를 받게 한다 (look = 색, 각도) */
function vary(material: THREE.Material, key: string): THREE.Material {
  const before = material.onBeforeCompile;
  material.onBeforeCompile = (s, renderer) => {
    before.call(material, s, renderer);
    s.vertexShader = s.vertexShader
      .replace('void main() {', `attribute vec2 hub; attribute vec4 look; varying vec3 vPaint;
        vec3 roll(vec3 p) { float c = cos(look.w), s = sin(look.w); return hub.x > 0.0 ? vec3(p.x, c * p.y - s * p.z, s * p.y + c * p.z) : p; }
        void main() { vPaint = look.rgb;`)
      .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nobjectNormal = roll(objectNormal);')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 axle = vec3(0.0, hub);\ntransformed = roll(transformed - axle) + axle;');
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', 'varying vec3 vPaint;\nvoid main() {')
      .replace('float metalnessFactor', 'float key = max(diffuseColor.g - max(diffuseColor.r, diffuseColor.b), 0.0);\ndiffuseColor.rgb += key * (vPaint - vec3(0.0, 1.0, 0.0));\nfloat metalnessFactor');
  };
  material.customProgramCacheKey = () => key;
  return material;
}

const MAX = 30;
class Kind {
  readonly meshes: THREE.InstancedMesh[];
  private look: THREE.InstancedBufferAttribute[] = [];

  constructor(r: ShapeReply, material: THREE.Material) {
    const attributes = Object.entries(r.attributes).map(([name, { array, size, normalized }]) => [name, new THREE.BufferAttribute(array, size, normalized)] as const);
    this.meshes = r.levels.map((index, i) => {
      const part = new THREE.BufferGeometry();
      for (const [name, a] of attributes) part.setAttribute(name, a);
      part.setIndex(new THREE.BufferAttribute(index, 1));
      const look = new THREE.InstancedBufferAttribute(new Float32Array(MAX * 4), 4).setUsage(THREE.DynamicDrawUsage);
      part.setAttribute('look', look);
      this.look.push(look);
      const mesh = new THREE.InstancedMesh(part, material, MAX);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false; // 보이는 차만 골라 넣는다
      mesh.castShadow = i < 2;
      mesh.receiveShadow = true;
      mesh.renderOrder = -1;
      return mesh;
    });
  }

  begin(): void { for (const m of this.meshes) m.count = 0; }
  add(level: number, matrix: THREE.Matrix4, paint: THREE.Color, spin: number): void {
    const m = this.meshes[level];
    m.setMatrixAt(m.count, matrix);
    this.look[level].setXYZW(m.count++, paint.r, paint.g, paint.b, spin);
  }
  end(): void {
    this.meshes.forEach((m, i) => {
      m.visible = m.count > 0;
      if (m.visible) m.instanceMatrix.needsUpdate = this.look[i].needsUpdate = true;
    });
  }
}

/** 밤에 멀리서 보이는 불빛: 앞은 흰 등 두 개, 뒤는 붉은 등 두 개. 등 자체는 멀면 화소보다 작아 안 보이므로 크게 그린다. */
function farLamps(): THREE.InstancedMesh {
  const discs = [-1, 1].flatMap((end) => [-0.62, 0.62].map((x) => {
    const g = new THREE.CircleGeometry(end < 0 ? 0.24 : 0.2, 8).rotateY(end < 0 ? Math.PI : 0).translate(x, 0.75, end * 2.35);
    const c = end < 0 ? [2.6, 2.4, 1.9] : [1.9, 0.07, 0.04];
    return g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: g.attributes.position.count }, () => c).flat(), 3));
  }));
  return batch(mergeGeometries(discs), new THREE.MeshBasicMaterial({ vertexColors: true }));
}

/** 전조등이 앞길을 비추는 자리. 진짜 등을 켜면 모든 화소가 계산하므로 길 위에 빛 그림을 얹는다. */
function beam(): THREE.InstancedMesh {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const x = c.getContext('2d')!;
  x.scale(32, 64);
  const g = x.createRadialGradient(1, 1.75, 0, 1, 1.1, 0.95);
  g.addColorStop(0, '#fff'); g.addColorStop(0.35, '#777'); g.addColorStop(1, '#000');
  x.fillStyle = g;
  x.fillRect(0, 0, 2, 2);
  const m = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
  return batch(new THREE.PlaneGeometry(5.2, 15).rotateX(-Math.PI / 2).translate(0, 0.03, -9), m);
}

function batch(g: THREE.BufferGeometry, m: THREE.Material): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(g, m, MAX);
  mesh.frustumCulled = mesh.visible = false; // 보이는 차만 골라 넣는다
  mesh.count = 0;
  return mesh;
}
function push(mesh: THREE.InstancedMesh, matrix: THREE.Matrix4): void {
  mesh.setMatrixAt(mesh.count++, matrix);
}
function flush(mesh: THREE.InstancedMesh): void {
  mesh.visible = mesh.count > 0;
  mesh.instanceMatrix.needsUpdate = true;
}

export class TrafficView {
  readonly group = new THREE.Group();
  /** KINDS와 같은 순서 */
  private kinds: Kind[] = [];
  private shade = batch(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0.015, 0), shadeMaterial());
  private lamps = farLamps();
  private beams = beam();
  private flat = [this.shade, this.lamps, this.beams];
  private matrix = new THREE.Matrix4();
  private at = new THREE.Vector3();
  private turn = new THREE.Quaternion();
  private angle = new THREE.Euler(0, 0, 0, 'YXZ');
  private size = new THREE.Vector3();
  private eye = new THREE.Vector3();
  private ahead = new THREE.Vector3();

  constructor(private traffic: Traffic) {
    this.group.add(...this.flat);
  }

  /** 차종을 하나씩 만든다. 첫 화면이 뜬 뒤에 부른다. */
  async build(): Promise<void> {
    for (const kind of [...KINDS]) {
      const own = getSpec(kind.id);
      const spec: CarSpec = own.look ? { ...own, look: { ...own.look, paint: [KEY, 0.34, 0.25, 1, 0, 1] } } : { ...own, color: KEY };
      try {
        const r = await shape(spec);
        const model = new Kind(r, vary(material(spec, r), `traffic-${own.look ? 'file' : 'drawn'}`));
        this.kinds.push(model);
        this.group.add(...model.meshes);
      } catch (e) {
        console.warn(`${kind.id} 교통 차량을 만들지 못했습니다`, e);
        KINDS.splice(KINDS.indexOf(kind), 1); // 그 차종만 빠진다
      }
    }
    worker?.terminate();
    worker = undefined;
  }

  /** 셰이더를 준비하는 동안 한 대씩 그려지게 한다. 다음 update에서 원래대로 돌아온다. */
  rehearse(): void {
    this.matrix.identity();
    for (const k of this.kinds) {
      k.begin();
      LEVELS.forEach((_, i) => k.add(i, this.matrix, paintOf(COLORS[0]), 0));
      k.end();
    }
    for (const m of this.flat) { m.count = 0; push(m, this.matrix); flush(m); }
  }

  update(camera: THREE.Camera): void {
    const night = light.night.value;
    glow.value = 0.35 + night * 1.5;
    (this.lamps.material as THREE.MeshBasicMaterial).color.setScalar(night);
    (this.beams.material as THREE.MeshBasicMaterial).color.set('#ffe2ad').multiplyScalar(night * 0.32);
    for (const m of this.flat) m.count = 0;
    for (const k of this.kinds) k.begin();
    this.eye.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(this.ahead);
    for (const c of this.traffic.cars) {
      if (!c.active) continue;
      const { kind, rest } = pick(c.look);
      const model = this.kinds[kind];
      this.pose(c);
      const dx = this.at.x - this.eye.x, dz = this.at.z - this.eye.z;
      const far = Math.hypot(dx, dz);
      // 카메라 뒤에 있는 차는 그림자만 남을 만큼 가까울 때만 그린다. 카메라를 뚫고 지나는 차는 그리지 않는다.
      if ((far > 14 && dx * this.ahead.x + dz * this.ahead.z < 0) || far < 2.4) continue;
      const { colors } = KINDS[kind];
      model.add(LEVELS.findIndex((l) => far < l.to), this.matrix, paintOf(colors[Math.floor(rest * colors.length)]), c.spin);
      if (night > 0.05 && far > 45) push(this.lamps, this.matrix);
      if (night > 0.05 && far < 160) push(this.beams, this.matrix);
      if (far < 200) push(this.shade, this.matrix.scale(this.size.set(c.width * 1.55, 1, c.length * 1.24)));
    }
    for (const k of this.kinds) k.end();
    this.flat.forEach(flush);
  }

  private pose(c: TrafficCar): void {
    const z = -c.s;
    roadPoint(z, c.lateral, 0.02, this.at);
    // 차선을 옮기는 동안 그쪽으로 살짝 튼다
    const lean = c.oncoming ? 0 : THREE.MathUtils.clamp((c.aim - c.lateral) * 0.02, -0.05, 0.05);
    const pitch = Math.atan(roadDY(z));
    this.angle.set(c.oncoming ? pitch : -pitch, Math.atan(roadDX(z)) - lean + (c.oncoming ? Math.PI : 0), 0);
    this.matrix.compose(this.at, this.turn.setFromEuler(this.angle), this.size.set(1, 1, 1));
  }
}
