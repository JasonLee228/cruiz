import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BuildingBuilder, buildingMaterial, ROOF_COLORS, WALL_COLORS } from './buildings';
import { groundMaterial, LAMP_EVERY, LAMP_LATERAL } from './ground';
import { cliffAt, inTunnel, lateralOf, RAIL_LATERAL, ROAD_HALF_WIDTH, roadDX, roadX, roadY, terrainY, waterY } from './path';
import { buildPlants, type Plant, type PlantKind } from './plants';
import { reflect } from './light';
import { mulberry32, noise2 } from './random';
import { roadMaterial } from './road';
import { advance, type Steps } from './steps';
import { buildRocks, CLIFF_SIZE, setRocksLevel, type RockItem, type RockKind } from './rocks';
import { waterMaterial } from './water';

const CHUNK_LENGTH = 80;
const CHUNKS_AHEAD = 9;
const ROAD_STEP = 2;
const ROWS = CHUNK_LENGTH / ROAD_STEP;
/** 풀은 이 청크 거리 안에서만 그린다 */
const GRASS_CHUNKS = 1;
/** 바위는 이 청크 거리부터 조금 성긴 모양, 더 멀면 아주 성긴 모양으로 그린다 */
const ROCKS_MID = 2;
const ROCKS_FAR = 3;

// 지형 열 간격: 도로 옆은 촘촘하게, 먼 산은 성기게
const COLUMNS = [ROAD_HALF_WIDTH, 5.2, 6.4, 8, 10, 11.2, 12.5, 14, 16, 19, 23, 28, 34, 41, 50, 62, 78, 98, 125, 165, 220, 300];
const LATERALS = [...[...COLUMNS].reverse().map((c) => -c), 0, ...COLUMNS];

const terrainMaterial = groundMaterial({ lamps: true });
const metalMaterial = reflect(new THREE.MeshStandardMaterial({ color: '#9b9d9c', metalness: 0.4, roughness: 0.55, envMapIntensity: 0.65, side: THREE.DoubleSide }));
const lampGlowMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff' });
const villageMaterial = buildingMaterial();
const boatMaterial = reflect(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, side: THREE.DoubleSide, envMapIntensity: 0.6 }));
const signMaterial = new THREE.MeshLambertMaterial({ map: signTexture() });

/** 굽은 길 표지판 (노란 마름모에 휘어진 화살표) */
function signTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#1c1a16';
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#f0b51d';
  g.fillRect(9, 9, 238, 238);
  g.translate(128, 128);
  g.rotate(-Math.PI / 4);
  g.strokeStyle = g.fillStyle = '#1c1a16';
  g.lineWidth = 24;
  g.beginPath();
  g.moveTo(-26, 92);
  g.quadraticCurveTo(-30, 10, 24, -34);
  g.stroke();
  g.beginPath();
  g.moveTo(62, -66); g.lineTo(46, -4); g.lineTo(0, -50);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** 밤 정도에 따라 가로등과 창문 불빛을 켠다. */
export function setNightLights(night: number): void {
  lampGlowMaterial.color.setRGB(0.55 + night * 2.6, 0.55 + night * 1.85, 0.55 + night * 1.0);
  villageMaterial.emissiveIntensity = Math.max(0, night - 0.1) * 1.3;
}

/** 도로 중심에서 lateral 만큼 옆으로 떨어진 지점 (도로 진행 방향에 수직) */
function roadPoint(z: number, lateral: number, lift: number, out: THREE.Vector3): THREE.Vector3 {
  const dx = roadDX(z);
  const len = Math.hypot(dx, 1);
  // 진행 방향 (-dx, -1)/len 의 오른쪽 수직 벡터는 (1, -dx)/len
  return out.set(roadX(z) + lateral / len, roadY(z) + lift, z - (dx / len) * lateral);
}

/** 도로를 따라 단면 [옆, 높이][] 을 밀어낸다 (도로 면, 가드레일). uv = (옆으로, 청크 안에서 앞으로) */
function sweep(z0: number, profile: [number, number][], step = ROAD_STEP): THREE.BufferGeometry {
  const rows = CHUNK_LENGTH / step;
  const n = profile.length;
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  const p = new THREE.Vector3();
  for (let r = 0; r <= rows; r++) {
    const s = r * step;
    for (const [lat, lift] of profile) {
      roadPoint(z0 - s, lat, lift, p);
      pos.push(p.x, p.y, p.z);
      uv.push(lat, s);
    }
    if (r) for (let k = 0; k < n - 1; k++) {
      const b = r * n + k, a = b - n;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function* buildTerrain(z0: number): Generator<void, THREE.BufferGeometry> {
  const cols = LATERALS.length;
  const count = cols * (ROWS + 1);
  const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2);
  const splat = new Float32Array(count * 4), road = new Float32Array(count * 2);
  const deep = new Uint8Array(count); // 바다에 완전히 잠겨 보이지 않는 곳
  const index: number[] = [];
  const n = new THREE.Vector3();
  for (let r = 0; r <= ROWS; r++) {
    yield;
    const s = r * ROAD_STEP;
    const zc = z0 - s;
    const len = Math.hypot(roadDX(zc), 1);
    const cx = roadX(zc);
    const water = waterY(zc);
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c;
      const lat = LATERALS[c];
      const x = cx + lat * len, z = zc;
      const y = terrainY(x, z);
      const e = Math.min(1 + Math.abs(lat) * 0.04, 5);
      n.set(terrainY(x - e, z) - terrainY(x + e, z), 2 * e, terrainY(x, z - e) - terrainY(x, z + e)).normalize();
      pos.set([x, Math.abs(lat) < 1 ? y - 0.1 : y, z], i * 3);
      nor.set([n.x, n.y, n.z], i * 3);
      uv.set([x, z - z0], i * 2);
      road.set([lat, s], i * 2);
      deep[i] = lat > 0 && y < water - 3.5 ? 1 : 0;
      const d = Math.abs(lat);
      const gravel = 1 - THREE.MathUtils.smoothstep(d, 5.4, 7.6);
      const rock = THREE.MathUtils.smoothstep(1 - n.y, 0.16, 0.34) * (1 - gravel);
      const beach = lat > 0 ? 1 - THREE.MathUtils.smoothstep(y - water, 1.2, 3.2) : 0;
      const grass = Math.max(0, 1 - gravel - rock) * (1 - beach);
      splat.set([grass, gravel, rock * (1 - beach * 0.6), beach], i * 4);
      if (r && c) {
        const a = i - cols - 1, b = i - cols, cc = i - 1;
        // 물 밑 땅은 가장 비싼 재질로 칠한 뒤 바닷물에 덮이므로 만들지 않는다
        if (!(deep[a] && deep[b] && deep[cc] && deep[i])) index.push(a, b, cc, b, i, cc);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('splat', new THREE.BufferAttribute(splat, 4));
  g.setAttribute('road', new THREE.BufferAttribute(road, 2));
  g.setIndex(index);
  return g;
}

/** 오른쪽 바다. 도로를 따라 수면 높이가 오르내린다. depth는 물가 색과 거품에 쓴다. */
function* buildWater(z0: number): Generator<void, THREE.Mesh> {
  const cols = [9, 14, 18, 22, 26, 30, 34, 38, 43, 50, 60, 75, 100, 150, 260, 500, 900];
  const rows = 20;
  const pos: number[] = [], uv: number[] = [], depth: number[] = [], index: number[] = [];
  for (let r = 0; r <= rows; r++) {
    yield;
    const z = z0 - (r / rows) * CHUNK_LENGTH;
    const len = Math.hypot(roadDX(z), 1), cx = roadX(z), y = waterY(z);
    cols.forEach((c, k) => {
      const x = cx + c * len;
      pos.push(x, y, z);
      uv.push(x, z - z0);
      depth.push(y - terrainY(x, z));
      if (r && k) {
        const i = r * cols.length + k, w = cols.length;
        index.push(i - w - 1, i - w, i - 1, i - w, i, i - 1);
      }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1));
  g.setIndex(index);
  g.computeBoundingSphere();
  return new THREE.Mesh(g, waterMaterial);
}

const tint = (rand: () => number, amount: number): [number, number, number] => {
  const k = 1 + (rand() - 0.5) * amount;
  const warm = (rand() - 0.5) * amount * 0.5;
  return [k + warm, k, k - warm * 0.6];
};

/** 달려오는 쪽에서 가까운 것부터 그리도록 줄 세운다. 가려진 나무와 풀은 칠하지 않고 건너뛴다. */
function nearFirst(list: Plant[], z0: number): Plant[] {
  const x = roadX(z0), z = z0 + 10;
  const away = (p: Plant): number => (p.x - x) ** 2 + (p.z - z) ** 2;
  return list.sort((a, b) => away(a) - away(b));
}

/** 나무와 덤불. 넓은 얼룩(noise)에 따라 침엽수 숲과 활엽수 숲이 갈린다. */
function* scatterTrees(z0: number, rand: () => number): Generator<void, Plant[]> {
  const list: Plant[] = [];
  const add = (kind: PlantKind, x: number, z: number, height: number, sink = 0.15) => {
    const y = terrainY(x, z);
    if (y < waterY(z) + 1.6) return;
    list.push({ kind, x, y: y - sink, z, height, rot: rand() * Math.PI * 2, tint: tint(rand, 0.4) });
  };
  for (let i = 0; i < 190; i++) {
    if (i % 50 === 0) yield;
    const z = z0 - rand() * CHUNK_LENGTH;
    const left = rand() < 0.8;
    const d = left ? 10.5 + Math.pow(rand(), 1.4) * 170 : 11 + rand() * 75;
    if (inTunnel(z, 6) && d < 20) continue;
    // 절벽 앞면에는 나무가 서지 못한다
    if (left && cliffAt(z) > 0.2 && d < 17) continue;
    const x = roadX(z) + (left ? -d : d) * Math.hypot(roadDX(z), 1);
    const fir = noise2(x / 70 + 200, z / 70) > (left ? 0.5 : 0.75);
    if (!left && noise2(x / 40, z / 40 + 90) < 0.36) continue;
    const r = rand();
    if (fir) add(r < 0.45 ? 'firA' : r < 0.75 ? 'firB' : 'firC', x, z, r < 0.45 ? 13 + rand() * 7 : r < 0.75 ? 10 + rand() * 5 : 6 + rand() * 4);
    else add(r < 0.4 ? 'oak' : r < 0.75 ? 'wide' : 'round', x, z, r < 0.4 ? 6 + rand() * 3.5 : r < 0.75 ? 8 + rand() * 5 : 6.5 + rand() * 3);
  }
  yield;
  for (let i = 0; i < 90; i++) {
    const z = z0 - rand() * CHUNK_LENGTH;
    const left = rand() < 0.55;
    const d = (left ? 7.6 : 8.2) + Math.pow(rand(), 1.6) * 30;
    if (inTunnel(z, 4)) continue;
    const x = roadX(z) + (left ? -d : d) * Math.hypot(roadDX(z), 1);
    const r = rand();
    add(r < 0.5 ? 'bushA' : r < 0.85 ? 'bushB' : 'bushC', x, z, r < 0.5 ? 1.1 + rand() * 1.1 : r < 0.85 ? 0.9 + rand() * 1.1 : 0.5 + rand() * 0.4, 0.06);
  }
  return list;
}

/** 길가 풀. 가까운 청크에서만 보인다. */
function* scatterGrass(z0: number, rand: () => number): Generator<void, Plant[]> {
  const list: Plant[] = [];
  for (let i = 0; i < 2300; i++) {
    if (i % 100 === 0) yield;
    const z = z0 - rand() * CHUNK_LENGTH;
    const side = rand() < 0.5 ? -1 : 1;
    const d = 5.5 + Math.pow(rand(), 1.7) * 17;
    if (inTunnel(z, 2)) continue;
    // 도로 가까이는 듬성듬성
    if (d < 7.2 && rand() < 0.6) continue;
    const x = roadX(z) + side * d * Math.hypot(roadDX(z), 1);
    const y = terrainY(x, z);
    if (y < waterY(z) + 3) continue;
    const dry = noise2(x / 12 + 60, z / 12);
    // 들꽃: 넓은 얼룩마다 한두 가지 색이 무리 지어 핀다
    const bloom = noise2(x / 17 + 300, z / 17);
    if (bloom > 0.56 && rand() < (bloom - 0.5) * 3) {
      const patch = Math.floor(noise2(x / 60 + 500, z / 60) * 13) + (rand() < 0.25 ? 3 : 0);
      const b = 0.75 + rand() * 0.25;
      list.push({ kind: 'flower', x, y: y - 0.04, z, height: 0.45 + rand() * 0.35, rot: (patch % 8 + 0.5) / 8, tint: [b, b, b] });
      continue;
    }
    const k = 0.8 + rand() * 0.45;
    list.push({ kind: 'grass', x, y: y - 0.05, z, height: 0.3 + rand() * 0.3 + dry * 0.25, rot: rand(), tint: [k * (0.72 + dry * 0.5), k * (0.92 + dry * 0.14), k * 0.62] });
  }
  return list;
}

/** 왼쪽 길가 절벽과 흩어진 바위 */
function scatterRocks(z0: number, rand: () => number): RockItem[] {
  const items: RockItem[] = [];
  const kinds = ['cliffWide', 'cliffTall', 'cliffRound'] as const;
  let s = rand() * 3;
  while (s < CHUNK_LENGTH) {
    const kind = kinds[rand() < 0.5 ? 0 : rand() < 0.7 ? 1 : 2];
    const scale = (kind === 'cliffWide' ? 1.05 : kind === 'cliffTall' ? 0.95 : 1.5) * (0.92 + rand() * 0.25);
    const half = (CLIFF_SIZE[kind].width * scale) / 2;
    const z = z0 - s - half * 0.8;
    const amount = cliffAt(z);
    if (amount < 0.35) { s += 6; continue; }
    // 굽은 길 안쪽에서도 바위 앞면이 가드레일을 넘지 않도록, 걸치는 구간 전체에서 도로와의 거리를 잰다
    const dx = roadDX(z), len = Math.hypot(dx, 1);
    const front = CLIFF_SIZE[kind].front * scale;
    let need = 0;
    for (let k = -1; k <= 1; k += 0.5) {
      const zz = z + (k * half) / len, xx = roadX(z) + (k * half * dx) / len;
      need = Math.max(need, lateralOf(xx, zz));
    }
    const lat = -(8.1 + front + need + rand() * 0.8);
    const x = roadX(z) + lat / len, zz = z - (dx / len) * lat;
    items.push({
      kind, x, z: zz, y: roadY(z) - 1.2, scale, stretch: 0.85 + rand() * 0.35 + amount * 0.15,
      rot: Math.atan2(1, -dx) + (rand() - 0.5) * 0.14, shade: 0.88 + rand() * 0.24, flip: rand() < 0.5,
    });
    s += half * 2 * (0.72 + rand() * 0.12);
  }
  const boulders: RockKind[] = ['boulderA', 'boulderB'];
  for (let i = 0; i < 16; i++) {
    const z = z0 - rand() * CHUNK_LENGTH;
    const sea = rand() < 0.65;
    const d = sea ? 17 + rand() * 24 : 9 + rand() * 45;
    if (inTunnel(z, 8)) continue;
    const x = roadX(z) + (sea ? d : -d) * Math.hypot(roadDX(z), 1);
    const y = terrainY(x, z);
    if (y < waterY(z) - 2.5) continue;
    const scale = 0.5 + Math.pow(rand(), 2) * (sea ? 2.2 : 1.3);
    items.push({ kind: boulders[Math.floor(rand() * 2)], x, y: y - 0.35 * scale, z, scale, rot: rand() * 6.3, shade: 0.8 + rand() * 0.4, flip: rand() < 0.5 });
  }
  return items;
}

function* buildVillage(z0: number, rand: () => number): Generator<void, THREE.Mesh | null> {
  const b = new BuildingBuilder();
  for (let i = 0; i < 9; i++) {
    yield;
    const z = z0 - 8 - rand() * (CHUNK_LENGTH - 16);
    if (inTunnel(z, 25) || cliffAt(z) > 0.1) continue;
    const x = roadX(z) - (ROAD_HALF_WIDTH + 17 + rand() * 34) * Math.hypot(roadDX(z), 1);
    const rot = Math.atan2(1, -roadDX(z)) + (rand() - 0.5) * 0.5;
    b.house(x, terrainY(x, z) + 0.5, z, 1, rot, WALL_COLORS[Math.floor(rand() * WALL_COLORS.length)], ROOF_COLORS[Math.floor(rand() * ROOF_COLORS.length)], rand);
  }
  return b.build(villageMaterial);
}

/** 요트 한 척: 뾰족한 선체와 부푼 돛 두 장 */
const yacht = ((): THREE.BufferGeometry => {
  const pos: number[] = [], col: number[] = [], index: number[] = [];
  const grid = (nu: number, nv: number, f: (u: number, v: number) => number[], color: (v: number) => number[]) => {
    const o = pos.length / 3;
    for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) {
      pos.push(...f(i / nu, j / nv));
      col.push(...color(j / nv));
      if (i && j) { const k = o + i * (nv + 1) + j; index.push(k - nv - 2, k - nv - 1, k - 1, k - nv - 1, k, k - 1); }
    }
  };
  // 선체: 길이 방향 u, 둘레 v (한쪽 뱃전 → 용골 → 반대쪽 뱃전)
  grid(14, 10, (u, v) => {
    const beam = 1.05 * Math.sqrt(Math.max(0, 1 - Math.pow(u, 2.6))) * (0.75 + 0.25 * Math.min(1, u * 4));
    const a = (v - 0.5) * Math.PI;
    return [Math.sin(a) * beam, 0.75 + u * u * 0.35 - Math.cos(a) * (0.95 - u * 0.4), -4 + u * 8.6];
  }, (v) => (Math.abs(v - 0.5) < 0.28 ? [0.09, 0.13, 0.22] : [0.86, 0.87, 0.88]));
  grid(14, 1, (u, v) => [(v - 0.5) * 2.1 * Math.sqrt(Math.max(0, 1 - Math.pow(u, 2.6))) * (0.75 + 0.25 * Math.min(1, u * 4)), 0.76 + u * u * 0.35, -4 + u * 8.6], () => [0.46, 0.33, 0.21]);
  const sail = (z0: number, z1: number, top: number, zt: number, y0: number) => grid(8, 8, (u, v) => {
    const y = y0 + (top - y0) * v, a = z0 + (zt - z0) * v, b = z1 + (zt - z1) * v;
    return [Math.sin(u * Math.PI) * 0.75 * (1 - v * 0.7), y, a + (b - a) * u];
  }, () => [0.9, 0.89, 0.85]);
  sail(-3.4, 0.2, 11, 0.2, 1.9);
  sail(0.5, 4.3, 9.4, 0.4, 1.4);
  grid(1, 6, (u, v) => [Math.cos(v * 6.283) * 0.06, 0.8 + u * 10.6, 0.3 + Math.sin(v * 6.283) * 0.06], () => [0.7, 0.71, 0.73]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
})();

function buildBoats(z0: number, rand: () => number): THREE.Mesh | null {
  const parts: THREE.BufferGeometry[] = [];
  if (rand() < 0.6) {
    const z = z0 - rand() * CHUNK_LENGTH;
    const x = roadX(z) + 75 + rand() * 260;
    if (terrainY(x, z) < waterY(z) - 1) {
      const k = 1 + rand() * 0.6;
      parts.push(yacht.clone().scale(k, k, k).rotateZ((rand() - 0.5) * 0.12).rotateY(rand() * 6.3).translate(x, waterY(z) - 0.35, z));
    }
  }
  if (!parts.length) return null;
  return new THREE.Mesh(parts[0], boatMaterial);
}

const postGeometry = new THREE.BoxGeometry(0.1, 1.05, 0.14).translate(0, 0.32, 0);
const spacerGeometry = new THREE.BoxGeometry(0.16, 0.26, 0.12).translate(0, 0.69, 0);
const signPole = new THREE.CylinderGeometry(0.04, 0.04, 2.6, 8).translate(0, 1.3, 0);
const signPlate = new THREE.BoxGeometry(0.85, 0.85, 0.02).rotateZ(Math.PI / 4).translate(0, 2.55, 0.05);
/** 가로등: 위에서 도로 쪽으로 휘는 기둥 (도로 쪽 = -x) */
const lampPole = ((): THREE.BufferGeometry => {
  const curve = new THREE.CatmullRomCurve3([[0, -0.3, 0], [0, 2, 0], [0, 5.6, 0], [-0.25, 6.9, 0], [-1.0, 7.45, 0], [-2.0, 7.6, 0]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const g = mergeGeometries([
    new THREE.TubeGeometry(curve, 22, 0.065, 8),
    new THREE.CylinderGeometry(0.11, 0.13, 0.9, 10).translate(0, 0.35, 0),
    new THREE.BoxGeometry(0.85, 0.1, 0.3).rotateZ(-0.05).translate(-2.25, 7.62, 0),
  ]);
  return g;
})();
const lampLens = new THREE.BoxGeometry(0.66, 0.04, 0.22).rotateZ(-0.05).translate(-2.28, 7.555, 0);

const reflector = new THREE.BoxGeometry(0.03, 0.07, 0.09).translate(0, 0.9, 0);

/** 가드레일(W자 단면), 가로등, 급커브 표지판 */
function* buildRoadside(group: THREE.Group, z0: number): Steps {
  const metal: THREE.BufferGeometry[] = [];
  const lenses: THREE.BufferGeometry[] = [];
  const at = new THREE.Vector3();
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
  const put = (g: THREE.BufferGeometry, z: number, lateral: number, turn = 0) => {
    roadPoint(z, lateral, 0, at);
    q.setFromAxisAngle(up, Math.atan(roadDX(z)) + turn);
    return g.clone().applyMatrix4(m.compose(at, q, one));
  };
  for (const side of [-1, 1]) {
    // W빔: 도로 쪽으로 두 번 볼록한 강판
    const wave = [[0, 0.53], [0.075, 0.57], [0.08, 0.63], [0.01, 0.69], [0.08, 0.75], [0.075, 0.81], [0, 0.85]];
    metal.push(sweep(z0, wave.map(([o, y]) => [side * (RAIL_LATERAL - o), y] as [number, number]), 4));
    for (let s = 0; s < CHUNK_LENGTH; s += 4) {
      if (s % 20 === 0) yield;
      metal.push(put(postGeometry, z0 - s, side * (RAIL_LATERAL + 0.14)));
      metal.push(put(spacerGeometry, z0 - s, side * (RAIL_LATERAL + 0.05)));
    }
  }
  for (let s = LAMP_EVERY / 2; s < CHUNK_LENGTH; s += LAMP_EVERY) {
    if (inTunnel(z0 - s, 3)) continue;
    metal.push(put(lampPole, z0 - s, LAMP_LATERAL + 1.7));
    lenses.push(put(lampLens, z0 - s, LAMP_LATERAL + 1.7));
  }
  const curve = roadDX(z0 - 40) - roadDX(z0);
  if (Math.abs(curve) > 0.35 && !inTunnel(z0 - 10, 10)) {
    const side = curve > 0 ? -1 : 1;
    metal.push(put(signPole, z0 - 10, side * (ROAD_HALF_WIDTH + 1.9)));
    const plate = new THREE.Mesh(put(signPlate, z0 - 10, side * (ROAD_HALF_WIDTH + 1.9)), signMaterial);
    group.add(plate);
  }
  // 가드레일 위 반사판. 밤길에 굽이를 미리 알려 준다
  for (let s = 0; s < CHUNK_LENGTH; s += 12) for (const side of [-1, 1]) lenses.push(put(reflector, z0 - s, side * (RAIL_LATERAL - 0.02)));
  yield;
  const merged = mergeGeometries(metal);
  metal.forEach((g) => g.dispose());
  const mesh = new THREE.Mesh(merged, metalMaterial);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  group.add(mesh);
  if (lenses.length) {
    group.add(new THREE.Mesh(mergeGeometries(lenses), lampGlowMaterial));
    lenses.forEach((g) => g.dispose());
  }
}

/** 가끔만 나오는 길가 소품. 출발 전에 한 번 그려 셰이더를 준비하는 데 쓴다. */
export function roadsideSamples(): THREE.Group {
  const group = new THREE.Group();
  const samples: [THREE.BufferGeometry, THREE.Material][] = [[signPlate, signMaterial], [lampLens, lampGlowMaterial], [yacht, boatMaterial], [yacht, villageMaterial]];
  for (const [g, m] of samples) {
    const mesh = new THREE.Mesh(g.clone(), m);
    mesh.castShadow = mesh.receiveShadow = m === villageMaterial;
    group.add(mesh);
  }
  return group;
}

class Chunk {
  readonly group = new THREE.Group();
  grass: THREE.Mesh | null = null;
  rocks: THREE.Mesh | null = null;
  readonly steps: Steps = this.build();

  constructor(readonly index: number) {}

  /** 메쉬를 하나씩 만들어 바로 붙인다. 그래픽 메모리로 올리는 일도 여러 프레임에 나뉜다. */
  private *build(): Steps {
    const z0 = -this.index * CHUNK_LENGTH;
    const rand = mulberry32(this.index * 9973 + 17);
    const add = (mesh: THREE.Object3D | null) => { if (mesh) this.group.add(mesh); };

    const terrain = new THREE.Mesh(yield* buildTerrain(z0), terrainMaterial);
    terrain.receiveShadow = true;
    terrain.renderOrder = 5; // 땅은 칠하는 비용이 가장 크다. 차·바위·나무를 먼저 그려 가려진 땅은 건너뛴다
    add(terrain);
    const road = new THREE.Mesh(sweep(z0, [[-ROAD_HALF_WIDTH, 0], [0, 0.05], [ROAD_HALF_WIDTH, 0]]), roadMaterial);
    road.receiveShadow = true;
    add(road);
    yield* buildRoadside(this.group, z0);
    yield;
    this.rocks = yield* buildRocks(scatterRocks(z0, rand));
    add(this.rocks);
    add(buildPlants(nearFirst(yield* scatterTrees(z0, rand), z0), true));
    const grass = buildPlants(nearFirst(yield* scatterGrass(z0, rand), z0), false);
    if (grass) grass.visible = false; // 가까워지면 ChunkManager가 켠다
    this.grass = grass;
    add(grass);
    add(yield* buildWater(z0));
    if (((this.index % 5) + 5) % 5 === 2) {
      const village = yield* buildVillage(z0, rand);
      if (village) village.castShadow = village.receiveShadow = true;
      add(village);
    }
    add(buildBoats(z0, rand));
  }

  dispose(): void {
    this.group.traverse((obj) => { if (obj instanceof THREE.Mesh) obj.geometry.dispose(); });
  }
}

/** 차 앞쪽으로 청크를 만들고, 지나간 청크는 버린다. 메모리는 항상 일정하다. */
export class ChunkManager {
  private chunks = new Map<number, Chunk>();
  private building: Chunk | null = null;

  /** 차 뒤로 남겨 두는 청크 수. 시작 화면은 차를 앞에서 비춰 뒤쪽 길이 보인다. */
  behind = 4;

  constructor(private scene: THREE.Scene) {}

  update(carZ: number): void {
    const current = Math.floor(-carZ / CHUNK_LENGTH);
    const min = current - this.behind;
    const max = current + CHUNKS_AHEAD;

    // 첫 프레임은 전부, 그 뒤로는 한 청크를 여러 프레임에 나눠 만든다 (달리는 중에 끊기지 않게)
    const first = this.chunks.size === 0;
    // 어쩌다 늦어져 차 바로 앞이 비면 기다리지 않고 마저 만든다
    const urgent = current + 2;
    if (this.building && this.building.index <= urgent) {
      advance(this.building.steps, Infinity);
      this.building = null;
    }
    for (let i = min; i <= max && (first || !this.building); i++) {
      if (this.chunks.has(i)) continue;
      const chunk = new Chunk(i);
      this.building = chunk;
      this.chunks.set(i, chunk);
      this.scene.add(chunk.group);
      if (first || i <= urgent) {
        advance(chunk.steps, Infinity);
        this.building = null;
      }
    }
    if (this.building && advance(this.building.steps)) this.building = null;

    for (const [index, chunk] of this.chunks) {
      if (index < min || index > max) {
        this.scene.remove(chunk.group);
        chunk.dispose();
        this.chunks.delete(index);
        if (this.building === chunk) this.building = null;
        continue;
      }
      const away = Math.abs(index - current);
      if (chunk.grass) chunk.grass.visible = away <= GRASS_CHUNKS;
      if (chunk.rocks) setRocksLevel(chunk.rocks, away >= ROCKS_FAR ? 2 : away >= ROCKS_MID ? 1 : 0);
    }
  }
}
