import * as THREE from 'three';

/**
 * 배경 사진 텍스처 (Poly Haven, CC0). 모두 같은 사이트에서 받고 외부 서버에는 요청하지 않는다.
 * 출처와 가공 방법은 public/assets/CREDITS.md 참고.
 */
const manager = new THREE.LoadingManager();
const loader = new THREE.TextureLoader(manager);
const base = `${import.meta.env.BASE_URL}assets/`;

function load(name: string, srgb: boolean, repeat = true): THREE.Texture {
  const t = loader.load(`${base}${name}.webp`);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 2;
  return t;
}

function sky(name: string): THREE.Texture {
  const t = load(`sky_${name}`, false);
  t.wrapT = THREE.ClampToEdgeWrapping;
  // 좌우 이음매(atan 값이 끊기는 곳)에서 밉맵이 튀지 않게 끈다
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  t.anisotropy = 1;
  return t;
}

function plants(name: string, srgb: boolean): THREE.Texture {
  const t = load(name, srgb, false);
  t.flipY = false;
  return t;
}

function rocks(name: string, srgb: boolean): THREE.Texture {
  const t = load(name, srgb, false);
  t.flipY = false;
  return t;
}

export const textures = {
  grass: load('grass', true),
  grassNormal: load('grass_n', false),
  moss: load('moss', true),
  gravel: load('gravel', true),
  sand: load('sand', true),
  rock: load('rock', true),
  rockNormal: load('rock_n', false),
  asphalt: load('asphalt', true),
  asphaltNormal: load('asphalt_n', false),
  waterNormal: load('water_n', false),
  plants: plants('plants', true),
  plantsNormal: plants('plants_n', false),
  rocks: rocks('rocks', true),
  rocksNormal: rocks('rocks_n', false),
  skyDay: sky('day'),
  skySunset: sky('sunset'),
  skyNight: sky('night'),
};

// 도로는 화면 가운데에서 늘 비스듬히 보이므로 조금 더 또렷하게 읽는다
textures.asphalt.anisotropy = 4;

/** 텍스처를 모두 받으면 끝난다. 일부가 실패해도 멈추지 않고 이어 간다. */
export const texturesReady = new Promise<void>((resolve) => {
  manager.onLoad = () => resolve();
  manager.onError = (url) => console.warn('텍스처를 불러오지 못했습니다', url);
});
