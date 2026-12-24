import * as THREE from 'three';
import { textures } from './textures';

/** 하늘이 매 프레임 채우고 지면·식물·바다 셰이더가 함께 쓰는 빛 정보 */
export const light = {
  /** 해(밤에는 달) 쪽을 가리키는 단위 벡터 */
  sunDir: { value: new THREE.Vector3(0.5, 0.7, 0.5) },
  sunColor: { value: new THREE.Color() },
  night: { value: 0 },
  time: { value: 0 },
  /** 낮·노을·밤 하늘 사진을 섞는 비율 */
  skyMix: { value: new THREE.Vector3(1, 0, 0) },
  haze: { value: new THREE.Color() },
  /** 해 쪽 수평선의 안개 색 */
  glow: { value: new THREE.Color() },
};

/** 보는 방향에 따른 안개 색. 해 쪽 수평선은 해 색으로 물든다 (fog.ts와 같은 식) */
export const HAZE_GLSL = /* glsl */ `
uniform vec3 haze; uniform vec3 hazeGlow; uniform vec3 hazeSun;
vec3 hazeColor(vec3 d){ return mix(haze, hazeGlow, 0.85 * pow(max(dot(d, hazeSun), 0.0), 5.0)); }`;
export const hazeUniforms = { haze: light.haze, hazeGlow: light.glow, hazeSun: light.sunDir };

/**
 * 주변(하늘·땅)이 비쳐야 하는 재질. 하늘이 바뀌면 여기 든 재질의 환경맵만 갈아 끼운다.
 * scene.environment를 쓰면 지면과 나무(Lambert)까지 화소마다 환경맵을 읽어 느려진다.
 */
export const reflective = new Set<THREE.MeshStandardMaterial>();
let environment: THREE.Texture | null = null;
export function reflect<M extends THREE.MeshStandardMaterial>(m: M): M {
  m.envMap = environment;
  reflective.add(m);
  return m;
}
export function setEnvironment(t: THREE.Texture): void {
  // 처음 한 번만 셰이더를 다시 만든다
  for (const m of reflective) { if (!m.envMap) m.needsUpdate = true; m.envMap = t; }
  environment = t;
}

export const skyUniforms = {
  skyDay: { value: textures.skyDay },
  skySunset: { value: textures.skySunset },
  skyNight: { value: textures.skyNight },
  skyMix: light.skyMix,
};

/** 사진 속 해의 가로 위치(0..1)와, 게임에서 해를 둘 방위각(라디안, 0 = 오른쪽, -PI/2 = 정면) */
const PHOTO_SUN = 0.6;
export const SUN_AZIMUTH = { day: 0.95, sunset: -1.02, night: -0.45 };
const turn = (a: number) => (PHOTO_SUN - (a / (Math.PI * 2) + 0.5)).toFixed(5);

/** 방향 → 하늘색 (선형 HDR, 최대 4). 사진은 고도 90° ~ -4° 만 담고 있다. */
export const SKY_GLSL = /* glsl */ `
uniform sampler2D skyDay; uniform sampler2D skySunset; uniform sampler2D skyNight; uniform vec3 skyMix;
vec3 skyColor(vec3 d){
  float u = atan(d.z, d.x) * 0.15915494 + 0.5;
  float v = 1.0 - (90.0 - degrees(asin(clamp(d.y, -1.0, 1.0)))) / 94.04;
  vec3 c = vec3(0.0);
  if (skyMix.x > 0.0) c += skyMix.x * pow(texture2D(skyDay, vec2(u + ${turn(SUN_AZIMUTH.day)}, v)).rgb, vec3(2.2));
  if (skyMix.y > 0.0) c += skyMix.y * pow(texture2D(skySunset, vec2(u + ${turn(SUN_AZIMUTH.sunset)}, v)).rgb, vec3(2.2));
  if (skyMix.z > 0.0) c += skyMix.z * pow(texture2D(skyNight, vec2(u + ${turn(SUN_AZIMUTH.night)}, v)).rgb, vec3(2.2));
  return c * 4.0;
}`;
