import { noise1, noise2 } from './random';

/**
 * 도로 중심선. 차는 -z 방향으로 달리고, 도로는 z의 함수로 정의된다.
 * 함수로 정의하므로 청크 경계에서 이음매가 생기지 않고, 끝없이 이어진다.
 */

export const ROAD_HALF_WIDTH = 4.2;
/** 가드레일이 서 있는 위치 (도로 중심에서 옆으로). 차는 이 안쪽에서만 움직인다. */
export const RAIL_LATERAL = ROAD_HALF_WIDTH + 0.9;

/** 도로 중심 x. 큰 굽이 + 작은 굽이를 겹쳐 자연스러운 곡선을 만든다. */
export function roadX(z: number): number {
  const s = -z;
  const big = (noise1(s / 420) - 0.5) * 160;
  const small = (noise1(s / 130 + 50) - 0.5) * 36;
  return big + small;
}

/** 도로 높이. 완만한 언덕. */
export function roadY(z: number): number {
  const s = -z;
  return (noise1(s / 300 + 100) - 0.5) * 22 + (noise1(s / 90 + 200) - 0.5) * 4;
}

/** z에 대한 미분 (수치 미분) */
export function roadDX(z: number): number {
  return (roadX(z + 0.5) - roadX(z - 0.5)) / 1;
}

export function roadDY(z: number): number {
  return (roadY(z + 0.5) - roadY(z - 0.5)) / 1;
}

/** 랜드마크 배치: SECTION마다 섬 마을 → 대교와 도시 → 터널이 차례로 나온다. */
export const SECTION = 1400;
export const FIRST = 440; // 출발 직후 시작 화면에서 첫 랜드마크(섬 마을)가 보이도록
/** 터널 절반 길이 */
export const TUNNEL_HALF = 45;

/** 이 z가 터널 안이면 true (margin만큼 앞뒤로 넓게 본다) */
export function inTunnel(z: number, margin = 0): boolean {
  const s = Math.round((-z - FIRST) / SECTION);
  return s >= 0 && s % 3 === 2 && Math.abs(-z - FIRST - s * SECTION) < TUNNEL_HALF + margin;
}

/** 수면 높이. 도로를 따라 완만하게 오르내린다. */
export function waterY(z: number): number {
  return roadY(z) - 9;
}

const smooth = (t: number): number => {
  const c = Math.min(Math.max(t, 0), 1);
  return c * c * (3 - 2 * c);
};

/** 왼쪽 길가가 바위 절벽인 정도, 0..1 */
export function cliffAt(z: number): number {
  return inTunnel(z, 60) ? 0 : smooth((noise1(-z / 95 + 400) - 0.5) / 0.12);
}

/** 도로 중심에서 옆으로 떨어진 거리 (도로에 수직, +는 바다 쪽) */
export function lateralOf(x: number, z: number): number {
  return (x - roadX(z)) / Math.hypot(roadDX(z), 1);
}

/** 도로 주변 지형 높이. 왼쪽(-x)은 산과 숲, 오른쪽(+x)은 바다로 내려가는 비탈. */
export function terrainY(x: number, z: number): number {
  const lateral = lateralOf(x, z);
  const base = roadY(z);
  const d = Math.abs(lateral);
  const verge = base - 0.12 - smooth((d - ROAD_HALF_WIDTH) / 3) * 0.25;
  if (d < ROAD_HALF_WIDTH + 1.5) return verge;
  const near = smooth((d - ROAD_HALF_WIDTH - 1.5) / 5);
  const rough = (noise2(x / 3.1, z / 3.1) - 0.5) * 0.35 + (noise2(x / 9 + 31, z / 9 + 7) - 0.5) * 0.9;
  if (lateral > 0) {
    // 바다 쪽: 짧은 풀밭 → 비탈 → 물 속. 가끔 곶이 솟는다.
    const cape = Math.max(0, noise2(x / 60 + 11, z / 60 + 5) - 0.62) * 70;
    const reach = 26 + (noise1(-z / 70 + 30) - 0.5) * 20;
    const drop = smooth((d - 9.5) / reach);
    const sea = waterY(z) - 5;
    return verge + (sea - verge) * drop + cape * Math.min(Math.max(d - 12, 0) / 50, 1) + rough * near;
  }
  const t = Math.min(Math.max((d - ROAD_HALF_WIDTH - 3) / 40, 0), 1);
  const hills = noise2(x / 45, z / 45) * 14 + noise2(x / 14 + 7, z / 14 + 3) * 3 + Math.max(0, d - 60) * 0.3;
  const wall = cliffAt(z) * smooth((d - 11) / 4) * (6.2 + noise1(-z / 23 + 77) * 3.5) * (1 - smooth((d - 60) / 60) * 0.5);
  return verge + t * t * hills + wall + rough * near;
}
