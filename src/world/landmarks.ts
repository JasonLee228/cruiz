import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BuildingBuilder, buildingMaterial, ROOF_COLORS, WALL_COLORS } from './buildings';
import { groundMaterial } from './ground';
import { FIRST, roadDX, roadX, roadY, SECTION, TUNNEL_HALF, waterY } from './path';
import { buildPlants, type Plant, type PlantKind } from './plants';
import { reflect } from './light';
import { advance, type Steps } from './steps';
import { textures } from './textures';
import { mulberry32, noise2 } from './random';

/**
 * 원경 랜드마크: 섬 마을과 등대, 대교와 도시, 터널.
 * 끝없는 도로를 SECTION 길이 구간으로 나누고 구간마다 하나씩 차례로 놓는다.
 * 랜드마크 하나는 재질별로 합친 메쉬 몇 개뿐이고, 이후 프레임에는 밤 정도에 따라 불빛 밝기만 바꾼다.
 */
const AHEAD = 1500;
const BEHIND = 500;
type Kind = 'harbor' | 'bay' | 'tunnel';
const KINDS: Kind[] = ['harbor', 'bay', 'tunnel'];

// 멀리 있는 랜드마크는 안개를 덜 받게 한다. 그렇지 않으면 500m만 넘어도 하늘색에 묻혀 사라진다.
const FOG = 0.6;
const islandMaterial = groundMaterial({ fog: FOG });
const cityMaterial = buildingMaterial(FOG);
const paintMaterial = reflect(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0, envMapIntensity: 0.5 }));
paintMaterial.defines = { ...paintMaterial.defines, FOG_AMOUNT: FOG.toFixed(2) };
/** 등대 불빛, 다리 조명, 항공 경고등: 밤에만 번질 만큼 밝아진다 */
const beaconMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
beaconMaterial.defines = { FOG_AMOUNT: '0.30' };
/** 터널은 가까이 지나가므로 기본 안개 + 그림자 */
const tunnelRockMaterial = groundMaterial();
const tunnelLiningMaterial = reflect(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, envMapIntensity: 0.15 }));
// 콘크리트 라이닝: 물때와 얼룩, 4m마다 이음매
tunnelLiningMaterial.onBeforeCompile = (s) => {
  s.uniforms.stain = { value: textures.asphalt };
  s.vertexShader = `varying vec2 vWall;\n${s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = vec2(mod(position.z, 80.0), position.y);')}`;
  s.fragmentShader = `uniform sampler2D stain; varying vec2 vWall;\n${s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    float dirt = texture2D(stain, vWall * vec2(0.12, 0.05)).g * 1.6 + texture2D(stain, vWall * 0.35).g * 1.2;
    float joint = abs(fract(vWall.x * 0.25) - 0.5) * 4.0;
    diffuseColor.rgb *= clamp(0.45 + dirt, 0.4, 1.15) * mix(0.55, 1.0, smoothstep(0.015, 0.05, joint));`)}`;
};
const tunnelPortalMaterial = reflect(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, envMapIntensity: 0.6 }));
const tunnelLampMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd7a0').multiplyScalar(2.2) });

const C = (hex: string) => new THREE.Color(hex);
const TOWERS = ['#e6e2da', '#cfd3d6', '#d9cdbd', '#b9c2c8', '#e9e4d6', '#a9aeb2'].map(C);
const CONCRETE = C('#a9a59c');
const WHITE = C('#d8d5cc');
const RED = C('#b3271f');
const BRIDGE = C('#a03a24');
const LAMP = C('#ffd9a0');

/** 같은 재질로 그릴 도형을 모아 정점 색을 입혀 하나로 합친다. */
class Solids {
  private parts: THREE.BufferGeometry[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();

  add(geo: THREE.BufferGeometry, color: THREE.Color, x: number, y: number, z: number, rotY = 0, scale = 1): void {
    const g = geo.index ? geo.toNonIndexed() : geo;
    g.deleteAttribute('uv');
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) color.toArray(col, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, rotY);
    g.applyMatrix4(this.m.compose(new THREE.Vector3(x, y, z), this.q, new THREE.Vector3(scale, scale, scale)));
    if (g !== geo) geo.dispose();
    this.parts.push(g);
  }

  *build(material: THREE.Material): Generator<void, THREE.Mesh | null> {
    if (!this.parts.length) return null;
    yield;
    const g = mergeGeometries(this.parts);
    this.parts.forEach((p) => p.dispose());
    g.computeBoundingSphere();
    return new THREE.Mesh(g, material);
  }
}

const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d).translate(0, h / 2, 0);

/** 구간 [z0, z1] 에서 도로가 가장 오른쪽(바다 쪽)으로 나간 x. 랜드마크가 도로를 덮지 않게 이보다 바깥에 둔다. */
function seaEdge(z0: number, z1: number): number {
  let x = -Infinity;
  for (let z = z0; z >= z1; z -= 10) x = Math.max(x, roadX(z));
  return x;
}

function lowestWater(z0: number, z1: number): number {
  let y = Infinity;
  for (let z = z0; z >= z1; z -= 10) y = Math.min(y, waterY(z));
  return y;
}

interface Island {
  mesh: THREE.Mesh;
  /** 섬 안 좌표(중심 기준)의 땅 높이 (월드 y) */
  height: (dx: number, dz: number) => number;
}

/** 섬: 바위 해안에서 솟아 완만한 언덕으로 이어지는 높이장. sx는 가로로 늘리는 비율. */
function* buildIsland(cx: number, cz: number, R: number, sx: number, bottom: number, shore: number, plateau: number, hill: number, seed: number): Generator<void, Island> {
  const height = (dx: number, dz: number) => {
    const x = dx / sx, a = Math.atan2(dz, x);
    const wobble = 0.9 + 0.16 * (noise2(Math.cos(a) * 2.2 + seed, Math.sin(a) * 2.2 + seed) - 0.5) * 2;
    const t = Math.hypot(x, dz) / (R * wobble);
    const rough = (noise2(dx / 9 + seed, dz / 9) - 0.5) * 3 + (noise2(dx / 3 + seed, dz / 3) - 0.5) * 1.1;
    // 바닷가로 갈수록 경사가 급해지되, 방향마다 벼랑과 비탈이 섞인다
    const cliff = 0.55 + 0.3 * noise2(Math.cos(a) * 3 + seed + 9, Math.sin(a) * 3 + seed);
    const edge = 1 - Math.pow(THREE.MathUtils.smoothstep(t, cliff - 0.2, 1.0), 1.6);
    const top = shore + plateau + (noise2(dx / 24 + seed, dz / 24 + 7) - 0.4) * 11 + hill * Math.pow(Math.max(0, 1 - t), 1.3) * (0.6 + 0.8 * noise2(dx / 34 + seed, dz / 34 + 4));
    return bottom + (top - bottom) * edge + rough * (0.35 + 1.3 * edge * (1 - edge) * 4);
  };
  const A = 96, N = 30;
  const pos: number[] = [], uv: number[] = [], splat: number[] = [], index: number[] = [];
  for (let j = 0; j <= N; j++) {
    yield;
    const r = Math.pow(j / N, 0.7) * R * 1.12;
    for (let i = 0; i <= A; i++) {
      const a = (i / A) * Math.PI * 2;
      const dx = Math.cos(a) * r * sx, dz = Math.sin(a) * r;
      pos.push(cx + dx, height(dx, dz), cz + dz);
      uv.push(dx, dz);
      if (j && i) { const k = j * (A + 1) + i, w = A + 1; index.push(k - w - 1, k - w, k - 1, k - w, k, k - 1); }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  yield;
  g.computeVertexNormals();
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) {
    const rock = THREE.MathUtils.smoothstep(1 - Math.abs(n.getY(i)), 0.14, 0.36);
    const low = 1 - THREE.MathUtils.smoothstep(pos[i * 3 + 1] - shore, 0.6, 2.5);
    splat.push((1 - rock) * (1 - low), 0, Math.max(rock, low * 0.5), low * (1 - rock));
  }
  g.setAttribute('splat', new THREE.Float32BufferAttribute(splat, 4));
  return { mesh: new THREE.Mesh(g, islandMaterial), height };
}

/** 등대: 흰 탑에 빨간 띠, 난간, 유리 등실(밤에 빛남), 돔 지붕 */
function lighthouse(solid: Solids, beacon: Solids, x: number, y: number, z: number, s: number): void {
  const tower = (r0: number, r1: number, h: number, y0: number, color: THREE.Color) =>
    solid.add(new THREE.CylinderGeometry(r1, r0, h, 28).translate(0, h / 2, 0), color, x, y + y0 * s, z, 0, s);
  const radius = (h: number) => 2.4 - h * 0.05;
  tower(3.4, 3.2, 1.8, -0.6, CONCRETE);
  [WHITE, RED, WHITE, RED, WHITE].forEach((c, i) => tower(radius(i * 3.8), radius((i + 1) * 3.8), 3.8, 1.2 + i * 3.8, c));
  tower(2.3, 2.3, 0.35, 20.2, CONCRETE);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    solid.add(new THREE.CylinderGeometry(0.05, 0.05, 1, 5).translate(Math.cos(a) * 2.15, 0.5, Math.sin(a) * 2.15), WHITE, x, y + 20.5 * s, z, 0, s);
  }
  solid.add(new THREE.TorusGeometry(2.15, 0.05, 5, 32).rotateX(Math.PI / 2), WHITE, x, y + 21.5 * s, z, 0, s);
  beacon.add(new THREE.CylinderGeometry(1.25, 1.25, 2.2, 16).translate(0, 1.1, 0), LAMP, x, y + 20.5 * s, z, 0, s);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    solid.add(new THREE.BoxGeometry(0.1, 2.2, 0.1).translate(Math.cos(a) * 1.3, 1.1, Math.sin(a) * 1.3), C('#3a3f42'), x, y + 20.5 * s, z, 0, s);
  }
  solid.add(new THREE.SphereGeometry(1.55, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.8, 1), RED, x, y + 22.7 * s, z, 0, s);
  solid.add(new THREE.CylinderGeometry(0.05, 0.05, 1.6, 6).translate(0, 0.8, 0), C('#3a3f42'), x, y + 23.8 * s, z, 0, s);
}

const TREES: PlantKind[] = ['oak', 'wide', 'round', 'firB', 'firC'];
function tree(rand: () => number, x: number, y: number, z: number, height: number): Plant {
  const k = 0.85 + rand() * 0.35;
  return { kind: TREES[Math.floor(rand() * TREES.length)], x, y: y - 0.3, z, height, rot: rand() * 6.3, tint: [k, k, k] };
}

/** 섬 마을과 등대 */
function* buildHarbor(group: THREE.Group, anchor: number, rand: () => number): Steps {
  const solid = new Solids(), beacon = new Solids(), town = new BuildingBuilder();
  const R = 76;
  const cx = seaEdge(anchor + R + 40, anchor - R - 40) + 46 + R;
  const bottom = lowestWater(anchor + R, anchor - R) - 10;
  const island = yield* buildIsland(cx, anchor, R, 1, bottom, waterY(anchor), 4, 26, anchor * 0.01);
  group.add(island.mesh);
  // 집들: 비탈을 따라 도로 쪽을 보고 늘어선다
  const placed: [number, number][] = [];
  for (let i = 0; i < 400 && placed.length < 46; i++) {
    const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * R * 0.76;
    const dx = Math.cos(a) * rr, dz = Math.sin(a) * rr;
    if (Math.hypot(dx + R * 0.6, dz - R * 0.42) < 13) continue; // 등대 자리
    if (placed.some(([px, pz]) => Math.hypot(px - dx, pz - dz) < 11.5)) continue;
    yield;
    placed.push([dx, dz]);
    const y = Math.min(island.height(dx - 4, dz), island.height(dx + 4, dz), island.height(dx, dz - 4), island.height(dx, dz + 4));
    town.house(cx + dx, y + 0.8, anchor + dz, 0.95 + rand() * 0.25, -Math.PI / 2 + (rand() - 0.5) * 1.1,
      WALL_COLORS[Math.floor(rand() * WALL_COLORS.length)], ROOF_COLORS[Math.floor(rand() * 3)], rand);
  }
  const plants: Plant[] = [];
  for (let i = 0; i < 130; i++) {
    if (i % 20 === 0) yield;
    const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * R * 0.82;
    const dx = Math.cos(a) * rr, dz = Math.sin(a) * rr;
    if (Math.hypot(dx + R * 0.6, dz - R * 0.42) < 8 || placed.some(([px, pz]) => Math.hypot(px - dx, pz - dz) < 6)) continue;
    plants.push(tree(rand, cx + dx, island.height(dx, dz), anchor + dz, 5 + rand() * 6));
  }
  const trees = buildPlants(plants, false);
  if (trees) group.add(trees);
  // 등대는 도로 쪽, 다가오는 차에서 잘 보이는 끝자리에
  lighthouse(solid, beacon, cx - R * 0.6, island.height(-R * 0.6, R * 0.42), anchor + R * 0.42, 1.55);
  yield* addMeshes(group, [[solid, paintMaterial], [beacon, beaconMaterial]], town);
}

/** 만(灣)의 배치: 다리가 시작하는 x 와 다리·도시 아래 가장 낮은 수면 */
function bayLayout(anchor: number): { x0: number; water: number } {
  return { x0: seaEdge(anchor + 80, anchor - 120) + 60, water: lowestWater(anchor + 60, anchor - 420) };
}

/** 현수교. 다가오는 차에서 옆모습이 보이게 바다를 가로지른다. */
function* buildBridge(group: THREE.Group, anchor: number): Steps {
  const solid = new Solids(), beacon = new Solids();
  const { x0, water } = bayLayout(anchor);
  const L = 380;
  const T1 = 95, T2 = 285; // 주탑 위치
  const theta = 0.12; // 먼 끝이 살짝 앞쪽(-z)으로
  const dir = new THREE.Vector3(Math.cos(theta), 0, -Math.sin(theta));
  const deck = waterY(anchor) + 14;
  const at = (s: number, y: number, lateral = 0) =>
    new THREE.Vector3(x0 + dir.x * s - dir.z * lateral, y, anchor + dir.z * s + dir.x * lateral);
  const rotY = Math.atan2(dir.x, dir.z); // 상자의 +z 를 다리 방향으로

  // 양 끝 교대: 바위 곶
  for (const s of [-18, L + 18]) {
    const p = at(s, 0);
    const cape = yield* buildIsland(p.x, p.z, 36, 1, water - 8, waterY(anchor), 9, 6, s + anchor * 0.01);
    group.add(cape.mesh);
  }
  const mid = at(L / 2, 0);
  // 상판: 도로 판, 양옆 트러스, 난간
  solid.add(box(11, 0.7, L + 34), C('#55585a'), mid.x, deck - 0.7, mid.z, rotY);
  for (const lat of [-5.7, 5.7]) {
    const p = at(L / 2, 0, lat);
    for (const [y, h] of [[-0.8, 0.45], [-3.6, 0.4], [0.7, 0.12]]) solid.add(box(0.4, h, L + 30), BRIDGE, p.x, deck + y, p.z, rotY);
    for (let s = -12; s < L + 12; s += 5) {
      yield;
      const q = at(s + 2.5, 0, lat);
      const flip = Math.round((s + 12) / 5) % 2 ? 1 : -1;
      solid.add(new THREE.BoxGeometry(0.22, 5.7, 0.22).rotateX(flip * 1.06), BRIDGE, q.x, deck - 2.1, q.z, rotY);
    }
  }
  // 접속교 교각
  for (let s = 24; s < L; s += 24) {
    yield;
    if (s > T1 - 14 && s < T2 + 14) continue;
    const p = at(s, 0);
    for (const lat of [-3.4, 3.4]) {
      const q = at(s, 0, lat);
      solid.add(new THREE.CylinderGeometry(1.1, 1.3, deck - water + 5, 14).translate(0, (deck - water + 5) / 2, 0), CONCRETE, q.x, water - 8.5, q.z, rotY);
    }
    solid.add(box(10.5, 1.6, 2.4), CONCRETE, p.x, deck - 5.3, p.z, rotY);
  }
  // 주탑 두 개: 위로 갈수록 가늘어지는 기둥과 가로보
  const towerTop = deck + 54;
  for (const s of [T1, T2]) {
    yield;
    const base = at(s, 0);
    solid.add(new THREE.CylinderGeometry(9.5, 10.5, 9, 32).scale(1, 1, 0.72).translate(0, 4.5, 0), CONCRETE, base.x, water - 5.5, base.z, rotY);
    for (const side of [-5.9, 5.9]) {
      const leg = at(s, 0, side);
      const h = towerTop - water;
      [[0, 0.42, 3.2, 3.9], [0.42, 0.72, 2.7, 3.3], [0.72, 1, 2.2, 2.7]].forEach(([a, b, w, d]) => solid.add(box(w, h * (b - a), d), BRIDGE, leg.x, water + h * a, leg.z, rotY));
      beacon.add(new THREE.SphereGeometry(0.55, 8, 6), RED, leg.x, towerTop + 1, leg.z);
    }
    for (const y of [deck - 6, deck + 15, deck + 33, towerTop - 3.4]) {
      const c = at(s, y);
      solid.add(box(12, 3, 1.7), BRIDGE, c.x, y, c.z, rotY);
      solid.add(box(12, 0.4, 2.3), BRIDGE, c.x, y + 3, c.z, rotY);
    }
  }
  // 주케이블: 탑 사이는 늘어진 포물선, 양 끝은 상판으로 내려온다
  const cableY = (s: number) => {
    const end = Math.min(s, L - s);
    if (end <= T1) return deck + 1 + (towerTop - deck - 1) * (end / T1) - Math.sin((Math.PI * end) / T1) * 4;
    const t = (s - (T1 + T2) / 2) / ((T2 - T1) / 2);
    return deck + 3 + (towerTop - deck - 3) * t * t;
  };
  for (const lat of [-5.9, 5.9]) {
    const span = (a: number, b: number) => {
      const pts = Array.from({ length: 13 }, (_, i) => { const s = a + ((b - a) * i) / 12; return at(s, cableY(s), lat); });
      solid.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.36, 7), BRIDGE, 0, 0, 0);
    };
    for (const [a, b] of [[0, T1], [T1, T2], [T2, L]]) { yield; span(a, b); }
    // 행어: 케이블에서 상판으로 내려오는 가는 줄
    for (let s = 6; s < L - 4; s += 5) {
      yield;
      const h = cableY(s) - deck;
      if (h < 1.5) continue;
      const p = at(s, 0, lat);
      solid.add(box(0.11, h, 0.11), BRIDGE, p.x, deck, p.z, rotY);
    }
    for (let s = 6; s < L; s += 16) {
      yield;
      const p = at(s, 0, lat * 0.88);
      solid.add(box(0.14, 4.4, 0.14), C('#7d8285'), p.x, deck, p.z, rotY);
      beacon.add(new THREE.SphereGeometry(0.4, 8, 6), LAMP, p.x, deck + 4.6, p.z);
    }
  }
  yield* addMeshes(group, [[solid, paintMaterial], [beacon, beaconMaterial]]);
}

/** 다리 너머 맞은편 해안의 도시 (다가오는 차에서 다리 뒤로 스카이라인이 보인다) */
function* buildCity(group: THREE.Group, anchor: number, rand: () => number): Steps {
  const beacon = new Solids(), solid = new Solids(), city = new BuildingBuilder();
  const { x0, water } = bayLayout(anchor);
  const R = 74, SX = 2.1;
  const cx = x0 + 96 + R * SX, cz = anchor - 180;
  const shore = waterY(anchor);
  const island = yield* buildIsland(cx, cz, R, SX, water - 10, shore, 3, 0, anchor * 0.02);
  group.add(island.mesh);
  const ground = shore + 2.4;
  const plants: Plant[] = [];
  const placed: [number, number, number][] = [];
  for (let i = 0; i < 700 && placed.length < 95; i++) {
    const a = rand() * Math.PI * 2, rr = Math.sqrt(rand()) * 0.8;
    const x = cx + Math.cos(a) * rr * R * SX, z = cz + Math.sin(a) * rr * R;
    const w = 9 + rand() * 9;
    if (placed.some(([px, pz, pw]) => Math.abs(px - x) < (pw + w) / 2 + 2.5 && Math.abs(pz - z) < (pw + w) / 2 + 2.5)) continue;
    yield;
    placed.push([x, z, w]);
    // 가운데로 갈수록 높은 스카이라인
    const core = Math.exp(-((rr / 0.4) ** 2));
    const h = 11 + core * (38 + rand() * 62) + rand() * 13;
    const d = w * (0.8 + rand() * 0.4);
    const color = TOWERS[Math.floor(rand() * TOWERS.length)];
    const office = h > 34 && rand() < 0.7;
    const balcony = rand() < 0.5;
    const pick = (_f: number, _k: number, row: number): 'office' | 'officeLit' | 'flat' | 'flatLit' | 'balcony' | 'balconyLit' | 'shop' => {
      const lit = rand() < 0.42;
      if (office) return lit ? 'officeLit' : 'office';
      if (row === 0) return 'shop';
      if (balcony) return lit ? 'balconyLit' : 'balcony';
      return lit ? 'flatLit' : 'flat';
    };
    const step = office && h > 60 ? 0.72 : 1;
    city.walls(x, ground, z, w, d, h * step, 0, 4, 3.8, color, pick);
    city.top(x, ground + h * step, z, w, d, 0, CONCRETE);
    if (step < 1) {
      city.walls(x, ground + h * step, z, w * 0.72, d * 0.72, h * (1 - step), 0, 4, 3.8, color, pick);
      city.top(x, ground + h, z, w * 0.72, d * 0.72, 0, CONCRETE);
    }
    city.box(x + w * 0.1, ground + h, z, w * 0.32, 3, d * 0.3, 0, CONCRETE);
    if (h > 62) {
      solid.add(new THREE.CylinderGeometry(0.1, 0.3, 14, 6).translate(0, 7, 0), C('#8a8f92'), x, ground + h + 2, z);
      beacon.add(new THREE.SphereGeometry(0.6, 8, 6), RED, x, ground + h + 16, z);
    }
  }
  // 물가 가로수와 가로등
  for (let i = 0; i < 90; i++) {
    if (i % 15 === 0) yield;
    const a = (i / 90) * Math.PI * 2;
    const dx = Math.cos(a) * R * SX * 0.86, dz = Math.sin(a) * R * 0.86;
    if (i % 2) plants.push(tree(rand, cx + dx, island.height(dx, dz), cz + dz, 6 + rand() * 4));
    else beacon.add(new THREE.SphereGeometry(0.45, 6, 5), LAMP, cx + dx, island.height(dx, dz) + 4.5, cz + dz);
  }
  const trees = buildPlants(plants, false);
  if (trees) group.add(trees);
  yield* addMeshes(group, [[solid, paintMaterial], [beacon, beaconMaterial]], city);
}

/** 도로 중심에서 옆으로 lateral, 위로 lift 만큼 떨어진 점 (chunks.ts 의 roadPoint 와 같다) */
function roadPoint(z: number, lateral: number, lift: number, out = new THREE.Vector3()): THREE.Vector3 {
  const dx = roadDX(z);
  const len = Math.hypot(dx, 1);
  return out.set(roadX(z) + lateral / len, roadY(z) + lift, z - (dx / len) * lateral);
}

/** 도로를 덮는 산을 뚫고 지나가는 터널. 콘크리트 갱문, 타일 벽, 천장 조명. */
function* buildTunnel(group: THREE.Group, anchor: number, rand: () => number): Steps {
  const z0 = anchor + TUNNEL_HALF;
  const z1 = anchor - TUNNEL_HALF;
  const seed = anchor * 0.013;
  const p = new THREE.Vector3();
  /** 단면: 세로 벽(높이 3) 위에 반원 지붕 */
  const SEG = 20;
  const arc = (r: number): [number, number][] => [
    [-r, -0.4],
    ...Array.from({ length: SEG + 1 }, (_, i): [number, number] => { const a = Math.PI - (i / SEG) * Math.PI; return [Math.cos(a) * r, 3 + Math.sin(a) * r]; }),
    [r, -0.4],
  ];
  const INNER = 7, RIM = 8.6;

  // 안쪽 벽: 아래는 밝은 타일, 위는 그을린 콘크리트. 조명 간격에 맞춰 밝고 어두운 띠가 진다.
  const lining: number[] = [], liningColor: number[] = [], liningIndex: number[] = [];
  const inner = arc(INNER);
  const STEP = 1.5;
  const rows = Math.round((z0 - z1) / STEP);
  const LAMP_GAP = 9;
  for (let r = 0; r <= rows; r++) {
    if (r % 8 === 0) yield;
    const s = r * STEP;
    const glow = 0.5 + 0.5 * Math.cos(((s - LAMP_GAP / 2) / LAMP_GAP) * Math.PI * 2);
    inner.forEach(([lat, h], i) => {
      roadPoint(z0 - s, lat, h, p);
      lining.push(p.x, p.y, p.z);
      const tile = h < 3.2;
      const k = (tile ? 0.72 : 0.34) * (0.55 + 0.45 * glow);
      liningColor.push(k, k * 0.93, k * 0.82);
      if (r && i) { const c = r * inner.length + i, w = inner.length; liningIndex.push(c - w - 1, c - 1, c - w, c - w, c - 1, c); }
    });
  }
  const lg = new THREE.BufferGeometry();
  lg.setAttribute('position', new THREE.Float32BufferAttribute(lining, 3));
  lg.setAttribute('color', new THREE.Float32BufferAttribute(liningColor, 3));
  lg.setIndex(liningIndex);
  lg.computeVertexNormals();
  const liningMesh = new THREE.Mesh(lg, tunnelLiningMaterial);
  liningMesh.receiveShadow = true;
  group.add(liningMesh);
  const lamps = new Solids();
  for (let s = LAMP_GAP / 2; s < z0 - z1; s += LAMP_GAP) for (const lat of [-3, 3]) {
    roadPoint(z0 - s, lat, 9.05, p);
    lamps.add(new THREE.BoxGeometry(0.35, 0.12, 2.2), LAMP, p.x, p.y, p.z, Math.atan(roadDX(z0 - s)));
  }

  // 터널을 덮는 산: 도로를 따라 휘는 높이장. 가운데는 지붕(11.6)보다 늘 높다.
  const ground = (lat: number) => (lat < 0 ? -1 : -1 - Math.max(0, lat - 10) * 0.4);
  const hillH = (lat: number, z: number) => {
    const core = 16 + noise2(lat / 9 + seed, z / 14 + seed) * 8;
    const t = lat < 0 ? (-lat - 11) / 36 : (lat - 11) / 24;
    const f = 1 - THREE.MathUtils.smoothstep(t, 0, 1);
    const bump = (noise2(lat / 5 + 40, z / 6 + seed) - 0.5) * 2.6 + (noise2(lat / 2.2, z / 2.2 + seed) - 0.5) * 1.1;
    return ground(lat) + (core - ground(lat)) * f + bump * Math.min(1, f * 4);
  };
  const lats: number[] = [];
  for (let l = -48; l <= 36; l += 2) lats.push(l);
  const hp: number[] = [], huv: number[] = [], hi: number[] = [];
  const hillRows = 30;
  const vertex = (z: number, lat: number, h: number) => { roadPoint(z, lat, h, p); hp.push(p.x, p.y, p.z); huv.push(p.x, p.z - anchor); };
  for (let r = 0; r <= hillRows; r++) {
    yield;
    const z = z0 - ((z0 - z1) * r) / hillRows;
    lats.forEach((lat, i) => {
      vertex(z, lat, hillH(lat, z));
      if (r && i) { const c = r * lats.length + i, w = lats.length; hi.push(c - w - 1, c - w, c - 1, c - w, c, c - 1); }
    });
  }
  // 양쪽 끝 바위 벽: 산 높이에서 땅(아치 자리는 테두리 위)까지 내려온다. 앞으로 울퉁불퉁 튀어나온다.
  const archTop = (lat: number) => (Math.abs(lat) < RIM ? 3 + Math.sqrt(RIM * RIM - lat * lat) - 0.3 : ground(lat) - 1.5);
  const ROWS = 9;
  for (const front of [true, false]) {
    const z = front ? z0 : z1, dir = front ? 1 : -1;
    const fine: number[] = [];
    for (let l = -48; l <= 36; l += 1) fine.push(l);
    const base = hp.length / 3;
    yield;
    fine.forEach((lat, i) => {
      const lo = archTop(lat), hiY = Math.max(hillH(lat, z), lo + 0.2);
      for (let k = 0; k <= ROWS; k++) {
        const h = lo + ((hiY - lo) * k) / ROWS;
        const out = Math.sin((k / ROWS) * Math.PI) * (0.6 + noise2(lat / 3 + seed, h / 3) * 2.6) + (1 - k / ROWS) * 1.2 * (Math.abs(lat) < RIM ? 0 : 1);
        vertex(z + dir * out * (Math.abs(lat) < RIM + 1 ? 0.35 : 1), lat, h);
        if (i && k) {
          const c = base + i * (ROWS + 1) + k, w = ROWS + 1;
          if (front) hi.push(c - w - 1, c - 1, c - w, c - w, c - 1, c);
          else hi.push(c - w - 1, c - w, c - 1, c - w, c, c - 1);
        }
      }
    });
  }
  const hg = new THREE.BufferGeometry();
  hg.setAttribute('position', new THREE.Float32BufferAttribute(hp, 3));
  hg.setAttribute('uv', new THREE.Float32BufferAttribute(huv, 2));
  hg.setIndex(hi);
  yield;
  hg.computeVertexNormals();
  const splat: number[] = [];
  for (let i = 0; i < hp.length / 3; i++) {
    const rock = THREE.MathUtils.smoothstep(1 - Math.abs(hg.attributes.normal.getY(i)), 0.12, 0.34);
    splat.push(1 - rock, 0, rock, 0);
  }
  hg.setAttribute('splat', new THREE.Float32BufferAttribute(splat, 4));
  const hill = new THREE.Mesh(hg, tunnelRockMaterial);
  hill.castShadow = hill.receiveShadow = true;
  group.add(hill);

  // 갱문: 바위 앞으로 나온 콘크리트 테두리
  const portal = new Solids();
  for (const front of [true, false]) {
    yield;
    const z = front ? z0 : z1;
    const shape = new THREE.Shape(arc(RIM + 0.5).map(([x, y]) => new THREE.Vector2(x, y)));
    shape.holes.push(new THREE.Path(arc(INNER - 0.02).map(([x, y]) => new THREE.Vector2(x, y))));
    const g = new THREE.ExtrudeGeometry(shape, { depth: 3, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2, curveSegments: 4 }).translate(0, 0, -1.4);
    roadPoint(z, 0, 0, p);
    portal.add(g, CONCRETE, p.x, p.y, p.z, Math.atan(roadDX(z)));
  }

  const plants: Plant[] = [];
  yield;
  for (let i = 0; i < 90; i++) {
    const lat = -46 + rand() * 78;
    const z = z1 + 3 + rand() * (z0 - z1 - 6);
    roadPoint(z, lat, hillH(lat, z), p);
    plants.push(tree(rand, p.x, p.y, p.z, 5 + rand() * 7));
  }
  const trees = buildPlants(plants, true);
  if (trees) group.add(trees);
  yield* addMeshes(group, [[portal, tunnelPortalMaterial], [lamps, tunnelLampMaterial]]);
}

function* addMeshes(group: THREE.Group, solids: [Solids, THREE.Material][], buildings?: BuildingBuilder): Steps {
  for (const [solid, material] of solids) {
    const mesh = yield* solid.build(material);
    if (mesh) group.add(mesh);
  }
  yield;
  const mesh = buildings?.build(cityMaterial);
  if (mesh) group.add(mesh);
}

type Part = (group: THREE.Group, anchor: number, rand: () => number) => Steps;
const PARTS: Record<Kind, Part[]> = {
  harbor: [buildHarbor],
  bay: [buildBridge, buildCity],
  tunnel: [buildTunnel],
};

function* buildSection(group: THREE.Group, s: number): Steps {
  const parts = PARTS[Landmarks.kindAt(s)];
  for (let i = 0; i < parts.length; i++) yield* parts[i](group, Landmarks.anchorOf(s), mulberry32(s * 7919 + i * 31 + 101));
}

export const disposeGroup = (group: THREE.Group) => group.traverse((o) => { if (o instanceof THREE.Mesh) o.geometry.dispose(); });

/** 차 앞쪽 구간의 랜드마크를 만들고, 지나간 것은 버린다. */
export class Landmarks {
  private sections = new Map<number, THREE.Group>();
  /** 지금 만드는 중인 구간. 여러 프레임에 나눠 만들어 끊김을 막는다. */
  private building: { s: number; steps: Steps } | null = null;

  constructor(private scene: THREE.Scene) {}

  static kindAt(section: number): Kind {
    return KINDS[((section % KINDS.length) + KINDS.length) % KINDS.length];
  }

  static anchorOf(section: number): number {
    return -(section * SECTION + FIRST);
  }

  /** 랜드마크를 종류별로 하나씩 만들어 준다. 출발 전에 한 번 그려 셰이더와 텍스처를 준비하는 데 쓴다. */
  static samples(): THREE.Group {
    const group = new THREE.Group();
    KINDS.forEach((_, s) => advance(buildSection(group, s), Infinity));
    return group;
  }

  update(carZ: number, night: number): void {
    // 밤 정도에 따라 불빛 밝기만 바꾼다 (재질 공유라 랜드마크 수와 무관하게 상수 비용)
    cityMaterial.emissiveIntensity = Math.max(0, night - 0.1) * 1.5;
    beaconMaterial.color.setScalar(0.5 + night * 2.2);

    const min = Math.ceil((-carZ - BEHIND - FIRST) / SECTION);
    const max = Math.floor((-carZ + AHEAD - FIRST) / SECTION);
    for (const [s, group] of this.sections) {
      if (s < min || s > max) {
        this.scene.remove(group);
        disposeGroup(group);
        this.sections.delete(s);
        if (this.building?.s === s) this.building = null;
      }
    }
    const first = this.sections.size === 0;
    for (let s = Math.max(min, 0); s <= max && !this.building; s++) {
      if (this.sections.has(s)) continue;
      const group = new THREE.Group();
      this.sections.set(s, group);
      this.scene.add(group);
      this.building = { s, steps: buildSection(group, s) };
    }
    // 출발 화면에서 보이는 첫 랜드마크만 한 번에 만든다
    if (this.building && advance(this.building.steps, first ? Infinity : undefined)) this.building = null;
  }
}
