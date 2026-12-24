import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { reflect } from './light';
import { roadDX, roadHalf, roadX, roadY } from './path';
import { roadMaterial } from './road';

/** 도로를 따라 무언가를 놓을 때 해안도로와 도시고속도로가 함께 쓰는 것 */
export const CHUNK_LENGTH = 80;
export const ROAD_STEP = 2;

export const metalMaterial = reflect(new THREE.MeshStandardMaterial({ color: '#9b9d9c', metalness: 0.4, roughness: 0.55, envMapIntensity: 0.65, side: THREE.DoubleSide }));
export const lampGlowMaterial = new THREE.MeshBasicMaterial({ color: '#ffffff' });

/** 도로 중심에서 lateral 만큼 옆으로 떨어진 지점 (도로 진행 방향에 수직) */
export function roadPoint(z: number, lateral: number, lift: number, out = new THREE.Vector3()): THREE.Vector3 {
  const dx = roadDX(z);
  const len = Math.hypot(dx, 1);
  // 진행 방향 (-dx, -1)/len 의 오른쪽 수직 벡터는 (1, -dx)/len
  return out.set(roadX(z) + lateral / len, roadY(z) + lift, z - (dx / len) * lateral);
}

export type Profile = [number, number][];
/** 도로를 따라 단면 [옆, 높이][] 을 밀어낸다 (도로 면, 가드레일). 폭이 바뀌는 길은 z마다 단면을 준다. uv = (옆으로, 청크 안에서 앞으로) */
export function sweep(z0: number, section: (z: number) => Profile, step = ROAD_STEP): THREE.BufferGeometry {
  const rows = CHUNK_LENGTH / step;
  const n = section(z0).length;
  const pos: number[] = [], uv: number[] = [], index: number[] = [];
  const p = new THREE.Vector3();
  for (let r = 0; r <= rows; r++) {
    const s = r * step;
    for (const [lat, lift] of section(z0 - s)) {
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

const at = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), up = new THREE.Vector3(0, 1, 0);
const m = new THREE.Matrix4(), q = new THREE.Quaternion();
/** 도형을 복사해 길가에 도로 방향으로 세운다 */
export function put(g: THREE.BufferGeometry, z: number, lateral: number, turn = 0, lift = 0): THREE.BufferGeometry {
  roadPoint(z, lateral, lift, at);
  q.setFromAxisAngle(up, Math.atan(roadDX(z)) + turn);
  return g.clone().applyMatrix4(m.compose(at, q, one));
}

/** 아스팔트 면. centre와 half로 반대편 차로도 만든다. 셰이더는 width(절반 폭)를 보고 차선을 칠한다. */
export function buildRoad(z0: number, centre: (z: number) => number = () => 0, half: (z: number) => number = roadHalf): THREE.Mesh {
  const g = sweep(z0, (z) => { const c = centre(z), h = half(z); return [[c - h, 0], [c, 0.05], [c + h, 0]]; });
  const uv = g.attributes.uv, width = new Float32Array(uv.count);
  for (let i = 0; i < uv.count; i++) {
    width[i] = half(z0 - uv.getY(i));
    uv.setX(i, ((i % 3) - 1) * width[i]);
  }
  g.setAttribute('width', new THREE.BufferAttribute(width, 1));
  const mesh = new THREE.Mesh(g, roadMaterial);
  mesh.receiveShadow = true;
  return mesh;
}

/** 가로등: 위에서 도로 쪽으로 휘는 기둥 (도로 쪽 = -x) */
export const lampPole = ((): THREE.BufferGeometry => {
  const curve = new THREE.CatmullRomCurve3([[0, -0.3, 0], [0, 2, 0], [0, 5.6, 0], [-0.25, 6.9, 0], [-1.0, 7.45, 0], [-2.0, 7.6, 0]].map(([x, y, z]) => new THREE.Vector3(x, y, z)));
  const g = mergeGeometries([
    new THREE.TubeGeometry(curve, 22, 0.065, 8),
    new THREE.CylinderGeometry(0.11, 0.13, 0.9, 10).translate(0, 0.35, 0),
    new THREE.BoxGeometry(0.85, 0.1, 0.3).rotateZ(-0.05).translate(-2.25, 7.62, 0),
  ]);
  return g;
})();
export const lampLens = new THREE.BoxGeometry(0.66, 0.04, 0.22).rotateZ(-0.05).translate(-2.28, 7.555, 0);
