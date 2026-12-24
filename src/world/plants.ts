import * as THREE from 'three';
import { light } from './light';
import { textures } from './textures';

/**
 * 나무·덤불·풀. 실제 나무 모델을 여덟 방향에서 찍어 둔 사진(plants.webp)을 카메라를 보는 판 하나에 입힌다.
 * 보는 각도에 따라 가까운 두 장을 섞어, 삼각형 두 개로도 옆을 지나갈 때 입체로 보인다.
 */
interface Cell { x: number; y: number; w: number; h: number; aspect: number }
const ATLAS_W = 3072, ATLAS_H = 2112;
const CELLS = {
  oak: { x: 0, y: 0, w: 384, h: 338, aspect: 1.139 },
  wide: { x: 0, y: 342, w: 384, h: 288, aspect: 1.336 },
  round: { x: 0, y: 634, w: 384, h: 300, aspect: 1.284 },
  firA: { x: 0, y: 938, w: 192, h: 516, aspect: 0.372 },
  firB: { x: 1536, y: 938, w: 192, h: 426, aspect: 0.458 },
  firC: { x: 0, y: 1458, w: 240, h: 360, aspect: 0.669 },
  bushB: { x: 1920, y: 1458, w: 144, h: 144, aspect: 1.014 },
  bushA: { x: 0, y: 1822, w: 240, h: 136, aspect: 1.755 },
  bushC: { x: 1920, y: 1822, w: 144, h: 72, aspect: 2.001 },
  grass: { x: 0, y: 1962, w: 300, h: 146, aspect: 2.058 },
  flower: { x: 2400, y: 1962, w: 84, h: 146, aspect: 0.575 },
} satisfies Record<string, Cell>;
export type PlantKind = keyof typeof CELLS;

export interface Plant {
  kind: PlantKind;
  x: number; y: number; z: number;
  /** 높이 (m) */
  height: number;
  /** 풀과 꽃은 회전 대신 0..1 값으로 여덟 그림 중 하나를 고른다 */
  rot: number;
  /** 색 흔들기 (1 = 그대로) */
  tint: [number, number, number];
}

const quad = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);

const VERTEX_PARS = /* glsl */ `
attribute vec4 iPos; attribute vec4 iRect; attribute vec4 iTint;
uniform vec3 sunDirW; uniform float windTime;
varying vec2 vA; varying vec2 vB; varying float vBlend; varying vec3 vRight; varying vec3 vFront; varying vec3 vTint; varying float vUp; varying float vTall;
`;
/** iPos = 위치, 높이 / iRect = 아틀라스 칸(왼쪽, 위, 너비, 높이) / iTint = 색, 회전 (풀은 음수: 고정 칸 번호) */
const VERTEX = (shadow: boolean) => /* glsl */ `
vec3 toEye = ${shadow ? 'sunDirW' : 'cameraPosition - iPos.xyz'};
vec2 f2 = normalize(toEye.xz + vec2(1e-4, 0.0));
vec3 front = vec3(f2.x, 0.0, f2.y);
vec3 right = vec3(f2.y, 0.0, -f2.x);
float frame0; float frame1; vBlend = 0.0;
if (iTint.w < 0.0) { frame0 = frame1 = mod(floor(-iTint.w), 8.0); }
else {
  float k = mod((atan(f2.x, f2.y) - iTint.w) / 0.78539816 + 32.0, 8.0);
  frame0 = floor(k); frame1 = mod(frame0 + 1.0, 8.0);
  vBlend = smoothstep(0.35, 0.65, k - frame0);
}
vec2 cell = vec2(uv.x, 1.0 - uv.y) * 0.985 + 0.0075;
vA = iRect.xy + vec2(frame0 + cell.x, cell.y) * iRect.zw;
vB = iRect.xy + vec2(frame1 + cell.x, cell.y) * iRect.zw;
vRight = right; vFront = front; vTint = iTint.rgb; vUp = uv.y; vTall = iTint.w;
float aspect = iRect.z / iRect.w * ${(ATLAS_W / ATLAS_H).toFixed(6)};
float tall = iPos.w;
if (iTint.w < 0.0) tall *= 1.0 - smoothstep(48.0, 78.0, length(cameraPosition - iPos.xyz)) * ${shadow ? '0.0' : '1.0'};
float sway = sin(windTime * 1.4 + iPos.x * 0.7 + iPos.z * 0.45) * uv.y * uv.y * (iTint.w < 0.0 ? 0.05 : 0.012) * iPos.w;
vec3 transformed = iPos.xyz + right * (position.x * tall * aspect + sway) + vec3(0.0, position.y * tall, 0.0);
`;

const uniforms = {
  plantsMap: { value: textures.plants },
  plantsN: { value: textures.plantsNormal },
  sunDirW: light.sunDir,
  sunColorW: light.sunColor,
  windTime: light.time,
};

export const plantMaterial = new THREE.MeshLambertMaterial({ alphaTest: 0.4, alphaToCoverage: true });
plantMaterial.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, uniforms);
  s.vertexShader = VERTEX_PARS + s.vertexShader.replace('#include <begin_vertex>', VERTEX(false));
  s.fragmentShader = `uniform sampler2D plantsMap; uniform sampler2D plantsN; uniform vec3 sunDirW; uniform vec3 sunColorW;
    varying vec2 vA; varying vec2 vB; varying float vBlend; varying vec3 vRight; varying vec3 vFront; varying vec3 vTint; varying float vUp; varying float vTall;\n${s.fragmentShader
    .replace('#include <map_fragment>', `
      vec2 dx = dFdx(vA), dy = dFdy(vA);
      vec4 pa = texture2D(plantsMap, vA);
      vec4 pb = vBlend > 0.0 ? textureGrad(plantsMap, vB, dx, dy) : pa;
      float cover = mix(pa.a, pb.a, vBlend);
      vec3 pc = mix(pa.rgb * pa.a, pb.rgb * pb.a, vBlend) / max(cover, 0.01);
      // 멀어질수록 밉맵이 잎을 옅게 만들어 나무가 사라지므로 그만큼 되살린다
      vec2 px = (abs(dx) + abs(dy)) * vec2(${ATLAS_W}.0, ${ATLAS_H}.0);
      float mip = max(0.0, 0.5 * log2(max(dot(px, px), 1.0)));
      float a = cover * (1.0 + mip * 0.35);
      // 판의 빈 곳은 조명과 그림자를 계산하기 전에 버린다
      if (a < 0.3) discard;
      diffuseColor = vec4(pc * vTint * 1.7, a);`)
    .replace('#include <normal_fragment_maps>', `
      vec3 pn = texture2D(plantsN, vBlend > 0.5 ? vB : vA).xyz;
      vec2 nxy = pn.xy * 2.0 - 1.0;
      float nz = sqrt(max(1.0 - dot(nxy, nxy), 0.05));
      vec3 nw = vTall < 0.0 ? vec3(0.0, 1.0, 0.0) : normalize(vRight * nxy.x + vec3(0.0, nxy.y * 0.6 + 0.55, 0.0) + vFront * nz * 0.7);
      normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);
      // 해를 등진 잎은 빛이 비쳐 밝아진다
      float through = pow(max(dot(-vFront, sunDirW), 0.0), 2.0) * pn.z;
      totalEmissiveRadiance += diffuseColor.rgb * vec3(1.15, 1.1, 0.5) * sunColorW * through * 0.16;`)
    .replace('#include <aomap_fragment>', `float ground = mix(vTall < 0.0 ? 0.75 : 0.55, 1.0, smoothstep(0.0, 0.3, vUp));
      reflectedLight.directDiffuse *= ground; reflectedLight.indirectDiffuse *= ground;`)}`;
};

/** 그림자 지도용: 판을 해 쪽으로 돌려 나무 모양 그림자를 드리운다 */
const shadowMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, alphaTest: 0.35, side: THREE.DoubleSide });
shadowMaterial.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, uniforms);
  s.vertexShader = VERTEX_PARS + s.vertexShader.replace('#include <begin_vertex>', VERTEX(true));
  s.fragmentShader = `uniform sampler2D plantsMap; varying vec2 vA;\n${s.fragmentShader
    .replace('#include <map_fragment>', 'diffuseColor.a = texture2D(plantsMap, vA).a;')}`;
};

/** 식물 목록을 한 번에 그리는 메쉬로 만든다 (종류가 섞여도 그리기 호출 1번). */
export function buildPlants(list: Plant[], castShadow: boolean): THREE.Mesh | null {
  if (!list.length) return null;
  const pos = new Float32Array(list.length * 4);
  const rect = new Float32Array(list.length * 4);
  const tint = new Float32Array(list.length * 4);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  let tallest = 0;
  list.forEach((p, i) => {
    const c = CELLS[p.kind];
    pos.set([p.x, p.y, p.z, p.height], i * 4);
    rect.set([c.x / ATLAS_W, c.y / ATLAS_H, c.w / ATLAS_W, c.h / ATLAS_H], i * 4);
    tint.set([...p.tint, p.kind === 'grass' || p.kind === 'flower' ? -Math.floor(p.rot * 8) - 0.5 : p.rot], i * 4);
    box.expandByPoint(v.set(p.x, p.y, p.z));
    tallest = Math.max(tallest, p.height * Math.max(1, c.aspect));
  });
  const g = new THREE.InstancedBufferGeometry();
  // 속성을 나눠 쓰면 한 청크를 버릴 때 다른 청크의 버퍼까지 지워지므로 복사한다 (정점 네 개)
  g.setIndex(quad.index!.clone());
  for (const name of ['position', 'normal', 'uv']) g.setAttribute(name, quad.attributes[name].clone());
  g.setAttribute('iPos', new THREE.InstancedBufferAttribute(pos, 4));
  g.setAttribute('iRect', new THREE.InstancedBufferAttribute(rect, 4));
  g.setAttribute('iTint', new THREE.InstancedBufferAttribute(tint, 4));
  g.instanceCount = list.length;
  g.boundingSphere = box.expandByScalar(tallest).getBoundingSphere(new THREE.Sphere());
  const mesh = new THREE.Mesh(g, plantMaterial);
  mesh.castShadow = castShadow;
  mesh.customDepthMaterial = shadowMaterial;
  return mesh;
}
