import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { buildRoad, CHUNK_LENGTH, lampGlowMaterial, lampLens, lampPole, metalMaterial, put, roadPoint, sweep, type Profile } from './along';
import { Blocks, CONCRETE, FLAT, GLASS, LIGHT, OFFICE } from './facade';
import { LAMP_EVERY } from './ground';
import { light, reflect } from './light';
import { cityGround, CITY_HALF_WIDTH, inCity, onLap, railAt, riverAt, roadDX, terrainY, waterY, wideAt } from './path';
import { buildPlants, type Plant, type PlantKind } from './plants';
import type { Steps } from './steps';
import { textures } from './textures';

/**
 * 도시고속도로 청크: 방호벽을 두른 고가도로, 반대편 차로, 가로등, 표지판, 육교, 양옆 건물.
 * 350km/h로 달리면 0.8초마다 하나씩 만들어야 하므로 도형 수를 적게 유지한다.
 */

/** 콘크리트 방호벽과 상판. 사진 얼룩을 입히고 4m마다 이음매를 넣는다 */
const wallMaterial = reflect(new THREE.MeshStandardMaterial({ color: '#b9b6ae', roughness: 0.9, envMapIntensity: 0.4 }));
wallMaterial.onBeforeCompile = (s) => {
  s.uniforms.stain = { value: textures.asphalt };
  s.uniforms.nightAmount = light.night;
  s.vertexShader = `varying vec2 vWall;\n${s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = uv;')}`;
  s.fragmentShader = `uniform sampler2D stain; varying vec2 vWall; uniform float nightAmount;\n${s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>
    float dirt = texture2D(stain, vWall.yx * vec2(0.05, 0.3)).g * 1.5 + texture2D(stain, vWall.yx * 0.4).g * 1.1;
    float joint = abs(fract(vWall.y * 0.25) - 0.5) * 4.0, w = fwidth(vWall.y);
    diffuseColor.rgb *= clamp(0.5 + dirt, 0.45, 1.1) * mix(mix(0.6, 1.0, smoothstep(0.01, 0.05 + w, joint)), 1.0, smoothstep(0.1, 0.6, w));`)
    // 가로등 아래마다 벽이 밝아진다 (청크 안에서 40m 간격)
    .replace('#include <emissivemap_fragment>', `float along = mod(vWall.y, ${LAMP_EVERY.toFixed(1)}) - ${(LAMP_EVERY / 2).toFixed(1)};
    totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.72, 0.42) * nightAmount * 1.1 / (1.0 + along * along * 0.03);`)}`;
};

const SIGNS = [
  ['도심', 'City Center', '강변', 'Riverside'],
  ['강변북로', 'Riverside Expwy', '도심', 'City Center'],
  ['해안도로', 'Coast Road  2 km', '터널', 'Tunnel  2 km'],
  ['고속도로', 'Expressway 800 m', '터널', 'Tunnel  600 m'],
] as const;
const SIGN_W = 9, SIGN_H = 2.8;
const signMaterial = new THREE.MeshBasicMaterial({ map: signTexture() });

/** 초록 도로 표지판 네 장을 세로로 이어 그린 그림 */
function signTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  const W = 1024, H = 320;
  c.width = W;
  c.height = H * SIGNS.length;
  const g = c.getContext('2d')!;
  const font = "'Pretendard', 'Apple SD Gothic Neo', 'Malgun Gothic', 'Noto Sans KR', sans-serif";
  SIGNS.forEach((s, i) => {
    g.save();
    g.translate(0, i * H);
    g.fillStyle = '#0b5a3c';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = g.fillStyle = '#e8ece8';
    g.lineWidth = 7;
    g.strokeRect(12, 12, W - 24, H - 24);
    g.fillRect(W / 2 - 3, 12, 6, H - 24);
    g.textAlign = 'center';
    [0, 1].forEach((k) => {
      const x = W * (0.29 + k * 0.5);
      g.font = `700 84px ${font}`;
      g.fillText(s[k * 2], x, 142, 330);
      g.font = `500 44px ${font}`;
      g.fillText(s[k * 2 + 1], x, 212, 330);
      // 곧장 가라는 화살표
      const ax = W * (0.07 + k * 0.5);
      g.beginPath();
      g.moveTo(ax, 80); g.lineTo(ax + 26, 126); g.lineTo(ax + 9, 126); g.lineTo(ax + 9, 236); g.lineTo(ax - 9, 236); g.lineTo(ax - 9, 126); g.lineTo(ax - 26, 126);
      g.fill();
    });
    g.restore();
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
/** 밤 정도에 따라 표지판 조명을 맞춘다 */
export function setSignLight(night: number): void {
  signMaterial.color.setScalar(0.85 - night * 0.45);
}

/** 반대편 차로: 우리 길이 넓어지는 만큼 함께 넓어진다 */
const otherHalf = (z: number): number => CITY_HALF_WIDTH * wideAt(z);
const otherCentre = (z: number): number => -(railAt(z) + 1.5 + otherHalf(z));

/** 안쪽 면이 비스듬한 콘크리트 방호벽 (뉴저지형). at = 도로 쪽 밑동, side = 바깥 방향 */
const barrier = (at: number, side: number, top: number, foot: number): Profile =>
  [[at, 0], [at + side * 0.06, 0.1], [at + side * 0.2, 0.32], [at + side * 0.28, top], [at + side * 0.5, top], [at + side * 0.55, foot]];

/** 단면을 밀어내고 면마다 각이 서게 한다 */
function slab(z0: number, section: (z: number) => Profile): THREE.BufferGeometry {
  const flat = sweep(z0, section, 8);
  const g = flat.toNonIndexed();
  flat.dispose();
  g.computeVertexNormals();
  return g;
}
/** 면이 오른쪽(+)을 보게 하려면 단면을 아래에서 위로, 왼쪽을 보게 하려면 위에서 아래로 훑는다 */
const flip = (section: (z: number) => Profile) => (z: number): Profile => section(z).reverse();

const TOWER_COLORS = ['#d9d4c8', '#c8ccce', '#cfc3b0', '#b4bcc2', '#e2dccb', '#9aa2a8'].map((c) => new THREE.Color(c));
const GLASS_COLORS = ['#8fb0bd', '#7f9aa8', '#a3b4b0', '#6f8ba0', '#b0aa98'].map((c) => new THREE.Color(c));
const ROOF = new THREE.Color('#8b8a85');
const RED = new THREE.Color('#ff2a18');
const pickOf = <T>(list: readonly T[], rand: () => number): T => list[Math.floor(rand() * list.length)];

/** 건물 한 채. ground에서 height만큼 솟는다 */
function tower(b: Blocks, x: number, ground: number, z: number, w: number, d: number, height: number, rot: number, rand: () => number): void {
  const seed = rand();
  const r = rand();
  const type = height > 45 ? (r < 0.5 ? GLASS : r < 0.75 ? OFFICE : FLAT) : r < 0.25 ? GLASS : r < 0.6 ? OFFICE : FLAT;
  const color = type === GLASS ? pickOf(GLASS_COLORS, rand) : pickOf(TOWER_COLORS, rand);
  const y = ground - 3; // 땅이 기울어도 뜨지 않게 묻는다
  const h = height + 3;
  let top = h, tw = w, td = d;
  if (type !== FLAT && height > 60 && rand() < 0.6) {
    // 위로 갈수록 물러나는 고층부
    const step = h * (0.55 + rand() * 0.2);
    b.box(x, y, z, w, step, d, rot, type, color, seed);
    tw = w * 0.74; td = d * 0.74;
    b.box(x, y + step, z, tw, h - step, td, rot, type, color, seed, step);
  } else b.box(x, y, z, w, h, d, rot, type, color, seed);
  // 옥상: 파라펫 대신 기계실과 계단실
  b.box(x, y + top, z, tw * 0.45, 3.4, td * 0.5, rot, CONCRETE, ROOF, seed, 30);
  top += 3.4;
  if (height > 75) {
    b.box(x, y + top, z, 0.5, 13, 0.5, rot, CONCRETE, ROOF, seed, 30);
    b.box(x, y + top + 13, z, 0.9, 0.9, 0.9, rot, LIGHT, RED);
  }
}

/** 청크 양옆을 줄지어 채운다. 길가는 낮고 뒤로 갈수록 높아 하늘선이 겹친다 */
function* buildTowers(z0: number, rand: () => number): Generator<void, THREE.Mesh | null> {
  const b = new Blocks();
  const p = new THREE.Vector3();
  const mid = z0 - CHUNK_LENGTH / 2;
  if (cityGround(mid) < 0.5) return null;
  /** near = 도로 중심에서 건물 앞면까지 */
  const row = (side: number, near: number, size: number, low: number, high: number, gap: number) => {
    let s = rand() * gap;
    while (s < CHUNK_LENGTH - size * 0.5) {
      const w = size * (0.75 + rand() * 0.5), d = size * (0.7 + rand() * 0.5);
      const z = z0 - s - w / 2, lateral = side * (near + d / 2 + rand() * 5);
      s += w + gap * (0.4 + rand());
      if (!inCity(z)) continue;
      roadPoint(z, lateral, 0, p);
      const ground = terrainY(p.x, p.z);
      if (near < 400 && ground < waterY(z) + 1) continue; // 바닷가에서 도시로 바뀌는 곳은 아직 물이다
      tower(b, p.x, ground, p.z, d, w, low + Math.pow(rand(), 1.8) * (high - low), Math.atan(roadDX(z)), rand);
    }
  };
  const river = riverAt(mid);
  const left = railAt(mid) + 1.5 + otherHalf(mid) * 2 + 9;
  row(-1, left, 18, 14, 42, 6);
  yield;
  row(-1, left + 34, 24, 30, 110, 9);
  row(-1, left + 78, 30, 50, 170, 20);
  yield;
  if (river < 0.05) {
    row(1, 19, 18, 14, 42, 6);
    row(1, 53, 24, 30, 110, 9);
    row(1, 98, 30, 50, 170, 20);
  } else if (river > 0.6) {
    // 강 건너 하늘선. 물속 땅에서 솟으므로 물 위로 보이는 높이를 더한다
    row(1, 440, 30, 34, 70, 8);
    row(1, 490, 36, 50, 180, 14);
  }
  return b.build();
}

/** 길 위를 가로지르는 고가. 지나갈 때마다 머리 위로 휙 스친다 */
function overpass(b: Blocks, z: number): void {
  const rot = Math.atan(roadDX(z)) + 0.12;
  const right = railAt(z) + 14, left = railAt(z) + otherHalf(z) * 2 + 16;
  const p = roadPoint(z, (right - left) / 2, 8.2);
  const span = right + left + 30;
  b.box(p.x, p.y, p.z, span, 1.7, 11, rot, CONCRETE, TOWER_COLORS[1], 0.2, 8, true);
  for (const side of [-1, 1]) b.box(p.x + Math.sin(rot) * side * 5.6, p.y + 1.7, p.z + Math.cos(rot) * side * 5.6, span, 1, 0.3, rot, CONCRETE, TOWER_COLORS[3], 0.7, 20);
  for (const lat of [right - 6, -(railAt(z) + 0.75), -left + 6]) {
    const q = roadPoint(z, lat, -9);
    b.box(q.x, q.y, q.z, 1.1, 17.2, 7, rot, CONCRETE, TOWER_COLORS[1], 0.4, 6);
  }
}

/** 표지판을 매단 문형 구조물 */
function gantry(metal: THREE.BufferGeometry[], z: number, sign: number): THREE.Mesh {
  const rail = railAt(z) + 0.9, bar = (w: number, h: number, d: number, x: number, y: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, 0).toNonIndexed();
  for (const x of [-rail, rail]) metal.push(put(bar(0.34, 8.6, 0.34, x, 3.8), z, 0));
  for (const y of [6.2, 7.9]) metal.push(put(bar(rail * 2, 0.22, 0.22, 0, y), z, 0));
  for (let x = -rail + 1; x < rail; x += 1.6) metal.push(put(new THREE.BoxGeometry(0.09, 2.2, 0.09).rotateZ(0.7).translate(x, 7.05, 0).toNonIndexed(), z, 0));
  const w = Math.min(SIGN_W, rail * 1.7);
  const plate = new THREE.PlaneGeometry(w, (SIGN_H * w) / SIGN_W).translate(0, 7.05, 0.3);
  const uv = plate.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - (sign + 1 - uv.getY(i)) / SIGNS.length);
  const mesh = new THREE.Mesh(put(plate, z, 0), signMaterial);
  plate.dispose();
  return mesh;
}

/** 키 큰 도시 가로등 */
const cityPole = lampPole.clone().scale(1.35, 1.35, 1.35).toNonIndexed();
const cityLens = lampLens.clone().scale(1.6, 1.35, 1.6);
const reflector = new THREE.BoxGeometry(0.03, 0.09, 0.14).translate(0, 0.78, 0);
const TREES: PlantKind[] = ['oak', 'wide', 'round'];

export function* buildCity(group: THREE.Group, z0: number, rand: () => number): Steps {
  const index = Math.round(onLap(z0) / CHUNK_LENGTH);
  const end = z0 - CHUNK_LENGTH;
  const add = (g: THREE.BufferGeometry[], material: THREE.Material, shadow: boolean) => {
    const mesh = new THREE.Mesh(mergeGeometries(g), material);
    g.forEach((x) => x.dispose());
    mesh.castShadow = mesh.receiveShadow = shadow;
    group.add(mesh);
  };

  // 상판과 방호벽
  const right = (z: number): Profile => barrier(railAt(z), 1, 0.95, -1.4);
  const left = (z: number): Profile => barrier(-railAt(z), -1, 0.95, -1.4);
  const deck = (z: number): Profile => { const r = railAt(z); return [[-r, -0.02], [r, -0.02]]; };
  const walls = [slab(z0, right), slab(z0, flip(left)), slab(z0, deck)];
  yield;
  const other = otherHalf(z0) > 0.8 || otherHalf(end) > 0.8;
  if (other) {
    const inner = (z: number): Profile => barrier(otherCentre(z) + otherHalf(z) + 0.5, 1, 0.95, -1.4);
    const outer = (z: number): Profile => barrier(otherCentre(z) - otherHalf(z) - 0.5, -1, 0.95, -1.4);
    walls.push(slab(z0, inner), slab(z0, flip(outer)));
    group.add(buildRoad(z0, otherCentre, otherHalf));
  }
  yield;
  add(walls, wallMaterial, true);

  const metal: THREE.BufferGeometry[] = [], lenses: THREE.BufferGeometry[] = [];
  for (let s = LAMP_EVERY / 2; s < CHUNK_LENGTH; s += LAMP_EVERY) {
    const z = z0 - s;
    metal.push(put(cityPole, z, railAt(z) + 0.4));
    lenses.push(put(cityLens, z, railAt(z) + 0.4));
    // 중앙분리대 가로등은 양쪽을 비춘다
    const median = -(railAt(z) + 0.45);
    for (const turn of other ? [0, Math.PI] : [Math.PI]) {
      metal.push(put(cityPole, z, median, turn));
      lenses.push(put(cityLens, z, median, turn));
    }
  }
  for (let s = 0; s < CHUNK_LENGTH; s += 10) for (const side of [-1, 1]) lenses.push(put(reflector, z0 - s, side * (railAt(z0 - s) + 0.24)));
  yield;
  // 표지판: 800m마다. 끝나기 2km 전에는 해안도로를 안내한다
  if (index % 10 === 6) group.add(gantry(metal, z0 - 30, index === 136 ? 2 : riverAt(z0) > 0.3 ? 1 : 0));
  add(metal, metalMaterial, true);
  group.add(new THREE.Mesh(mergeGeometries(lenses), lampGlowMaterial));
  lenses.forEach((g) => g.dispose());
  yield;

  const towers = yield* buildTowers(z0, rand);
  if (towers) group.add(towers);
  if (index % 8 === 2 && wideAt(z0 - 40) === 1) {
    const b = new Blocks();
    overpass(b, z0 - 40);
    const mesh = b.build()!;
    mesh.castShadow = true;
    group.add(mesh);
  }
  yield;

  // 가로수: 고가 아래에서 자라 방호벽 위로 우듬지가 보인다
  const trees: Plant[] = [];
  const p = new THREE.Vector3();
  const river = riverAt(z0 - 40);
  for (let i = 0; i < 34; i++) {
    const z = z0 - rand() * CHUNK_LENGTH;
    const side = rand() < 0.5 ? -1 : 1;
    const lateral = side < 0 ? otherCentre(z) - otherHalf(z) - 4 - rand() * 4 : railAt(z) + 3.5 + rand() * (river > 0.5 ? 18 : 4);
    roadPoint(z, lateral, 0, p);
    const k = 0.62 + rand() * 0.3;
    trees.push({ kind: pickOf(TREES, rand), x: p.x, y: terrainY(p.x, p.z) - 0.2, z: p.z, height: 7.5 + rand() * 3.5, rot: rand() * 6.3, tint: [k, k, k] });
  }
  const plants = buildPlants(trees, false);
  if (plants) group.add(plants);
}

/** 도시에서만 쓰는 재질을 하나씩 담은 것. 출발 전에 한 번 그려 셰이더를 준비하는 데 쓴다. */
export function citySamples(): THREE.Group {
  const group = new THREE.Group();
  const b = new Blocks();
  b.box(0, 0, 0, 1, 1, 1, 0, GLASS, ROOF);
  group.add(b.build()!);
  for (const m of [wallMaterial, signMaterial]) group.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1), m));
  return group;
}

/** 곧 도시고속도로가 나온다고 터널 600m 앞에서 알려 주는 표지판. 그 자리가 아닌 청크는 그냥 지나친다 */
export function buildCityNotice(group: THREE.Group, z0: number): void {
  if (Math.round(onLap(z0) / CHUNK_LENGTH) !== 32) return;
  const metal: THREE.BufferGeometry[] = [];
  group.add(gantry(metal, z0 - 30, 3));
  const mesh = new THREE.Mesh(mergeGeometries(metal), metalMaterial);
  metal.forEach((g) => g.dispose());
  mesh.castShadow = true;
  group.add(mesh);
}
