import * as THREE from 'three';
import { asset } from '../asset';

/**
 * 배경 사진 텍스처 (Poly Haven, CC0). 모두 같은 사이트에서 받고 외부 서버에는 요청하지 않는다.
 * 절반 크기(small/, 모두 1MB)로 먼저 화면을 띄우고, 원본(4MB)은 그 뒤에 받아 바꿔 끼운다.
 * 출처와 가공 방법은 public/assets/CREDITS.md 참고.
 */
function load(name: string, srgb: boolean, repeat = true, flip = true): THREE.Texture {
  const t = new THREE.Texture();
  t.name = name;
  t.flipY = false; // 뒤집기는 사진을 풀 때 끝낸다
  t.userData.flip = flip;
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

/** 여러 그림을 모은 사진 (나무, 바위) */
const atlas = (name: string, srgb: boolean): THREE.Texture => load(name, srgb, false, false);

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
  plants: atlas('plants', true),
  plantsNormal: atlas('plants_n', false),
  rocks: atlas('rocks', true),
  rocksNormal: atlas('rocks_n', false),
  skyDay: sky('day'),
  skySunset: sky('sunset'),
  skyNight: sky('night'),
};

// 도로는 화면 가운데에서 늘 비스듬히 보이므로 조금 더 또렷하게 읽는다
textures.asphalt.anisotropy = 4;

/** 사진을 받아 다른 스레드에서 푼 뒤 끼운다. 실패하면 있던 그림을 그대로 쓴다. */
async function fill(t: THREE.Texture, folder: string): Promise<void> {
  try {
    const res = await fetch(asset(`${folder}${t.name}.webp`));
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const image = await createImageBitmap(await res.blob(), { imageOrientation: t.userData.flip ? 'flipY' : 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const old = t.image as ImageBitmap | null;
    if (old) {
      await new Promise(requestAnimationFrame); // 한 프레임에 하나씩만 갈아 끼운다
      t.dispose(); // 크기가 달라 그래픽 메모리를 새로 잡는다
    }
    t.image = image;
    t.needsUpdate = true;
    old?.close();
  } catch (err) {
    console.warn('텍스처를 불러오지 못했습니다', t.name, err);
  }
}

/** 첫 화면에 쓸 작은 사진을 모두 받으면 끝난다. 일부가 실패해도 멈추지 않고 이어 간다. */
export const texturesReady = Promise.all(Object.values(textures).map((t) => fill(t, 'small/')));

/** 원본을 받아 하나씩 바꿔 끼운다. 화면에서 가장 크게 보이는 것부터. */
export async function sharpen(): Promise<void> {
  const { plants, grass, asphalt, skyDay } = textures;
  for (const t of new Set([plants, asphalt, grass, skyDay, ...Object.values(textures)])) await fill(t, '');
}
