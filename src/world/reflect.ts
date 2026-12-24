import type * as THREE from 'three';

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
