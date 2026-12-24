import { noise1, noise2 } from './random';

/**
 * 도로 중심선. 차는 -z 방향으로 달리고, 도로는 z의 함수로 정의된다.
 * 함수로 정의하므로 청크 경계에서 이음매가 생기지 않고, 끝없이 이어진다.
 */

/** 해안도로(왕복 2차로)의 절반 폭 */
export const ROAD_HALF_WIDTH = 4.2;
/** 도시고속도로(한 방향 4차로 + 갓길)의 절반 폭 */
export const CITY_HALF_WIDTH = 8.7;

/** 랜드마크 배치: SECTION마다 하나씩. ROUTE 구간을 한 바퀴로 해안도로와 도시고속도로가 번갈아 이어진다. */
export const SECTION = 1400;
export const FIRST = 440; // 출발 직후 시작 화면에서 첫 랜드마크(섬 마을)가 보이도록
export const ROUTE = ['harbor', 'bay', 'tunnel', null, null, 'bay', 'bay', null, null, 'tunnel'] as const;
/** 한 바퀴 길이. 청크 길이(80m)로 나누어떨어져야 도시 구간이 청크 경계에서 시작하고 끝난다. */
const LAP = SECTION * ROUTE.length;
/** 도시고속도로가 시작하고 끝나는 곳 (한 바퀴 안에서의 거리). 앞뒤로 터널이 있어 풍경이 바뀌는 순간을 가린다. */
const CITY_FROM = 3360, CITY_TO = 12880;
/** 터널 절반 길이 */
export const TUNNEL_HALF = 45;

export type MapId = 'coast' | 'city';
/** 맵을 바로 바꿀 때 내려 줄 곳 */
const MAP_START: Record<MapId, number> = { coast: 0, city: 3840 };

const smooth = (t: number): number => {
  const c = Math.min(Math.max(t, 0), 1);
  return c * c * (3 - 2 * c);
};
/** 한 바퀴 안에서의 거리 */
export const onLap = (z: number): number => ((-z % LAP) + LAP) % LAP;
/** a→b에서 0→1로 올라가고 c→d에서 다시 0으로 내려온다 */
const plateau = (z: number, a: number, b: number, c: number, d: number): number => {
  const s = onLap(z);
  return s <= a || s >= d ? 0 : smooth((s - a) / (b - a)) * (1 - smooth((s - c) / (d - c)));
};

export function inCity(z: number): boolean {
  const s = onLap(z);
  return s >= CITY_FROM && s < CITY_TO;
}
export const mapAt = (z: number): MapId => (inCity(z) ? 'city' : 'coast');
/** 그 맵이 시작하는 주행 거리. 지금 돌고 있는 바퀴 안에서 고른다. */
export const mapStart = (map: MapId, z: number): number => Math.max(0, Math.floor(-z / LAP)) * LAP + MAP_START[map];

/** 길 모양이 도시고속도로인 정도. 터널 앞뒤로 길게 섞어 급한 굽이가 생기지 않는다. */
const cityPath = (z: number): number => plateau(z, 2640, 3440, 12840, 13640);
/** 땅이 도시인 정도, 0..1 */
export const cityGround = (z: number): number => plateau(z, CITY_FROM, 3600, 12640, CITY_TO);
/** 도시 오른쪽에 강이 흐르는 정도, 0..1 */
export const riverAt = (z: number): number => plateau(z, 6500, 6900, 9700, 10100);
/** 길이 넓어진 정도, 0..1 */
export const wideAt = (z: number): number => plateau(z, 3320, 3760, 12420, 12840);

/** 도로 절반 폭. 도시로 들어서면 2차로에서 4차로로 넓어진다. */
export function roadHalf(z: number): number {
  return ROAD_HALF_WIDTH + (CITY_HALF_WIDTH - ROAD_HALF_WIDTH) * wideAt(z);
}
/** 가드레일·방호벽이 서 있는 위치 (도로 중심에서 옆으로). 차는 이 안쪽에서만 움직인다. */
export function railAt(z: number): number {
  return roadHalf(z) + 0.9;
}
/** 반대편 차로: 우리 길이 넓어지는 만큼 함께 넓어진다 */
export const otherHalf = (z: number): number => CITY_HALF_WIDTH * wideAt(z);
export const otherCentre = (z: number): number => -(railAt(z) + 1.5 + otherHalf(z));

/**
 * 도로 중심 x. 해안도로는 큰 굽이 + 작은 굽이를 겹쳐 자연스러운 곡선을 만든다.
 * 도시고속도로는 350km/h에서도 옆으로 쏠리는 힘이 1g를 넘지 않게 반지름을 1km 가까이로 크게 잡는다.
 */
export function roadX(z: number): number {
  const s = -z, city = cityPath(z);
  const coast = city < 1 ? (noise1(s / 420) - 0.5) * 160 + (noise1(s / 130 + 50) - 0.5) * 36 : 0;
  return city > 0 ? coast * (1 - city) + (noise1(s / 1100 + 700) - 0.5) * 240 * city : coast;
}

/** 도로 높이. 완만한 언덕. */
export function roadY(z: number): number {
  const s = -z, city = cityPath(z);
  const coast = city < 1 ? (noise1(s / 300 + 100) - 0.5) * 22 + (noise1(s / 90 + 200) - 0.5) * 4 : 0;
  return city > 0 ? coast * (1 - city) + (noise1(s / 600 + 900) - 0.5) * 14 * city : coast;
}

/** z에 대한 미분 (수치 미분) */
export function roadDX(z: number): number {
  return (roadX(z + 0.5) - roadX(z - 0.5)) / 1;
}

export function roadDY(z: number): number {
  return (roadY(z + 0.5) - roadY(z - 0.5)) / 1;
}

/** 이 z가 터널 안이면 true (margin만큼 앞뒤로 넓게 본다) */
export function inTunnel(z: number, margin = 0): boolean {
  const s = Math.round((-z - FIRST) / SECTION);
  return s >= 0 && ROUTE[s % ROUTE.length] === 'tunnel' && Math.abs(-z - FIRST - s * SECTION) < TUNNEL_HALF + margin;
}

/** 수면 높이. 도로를 따라 완만하게 오르내린다. */
export function waterY(z: number): number {
  return roadY(z) - 9;
}

/** 왼쪽 길가가 바위 절벽인 정도, 0..1 */
export function cliffAt(z: number): number {
  return inTunnel(z, 60) || inCity(z) ? 0 : smooth((noise1(-z / 95 + 400) - 0.5) / 0.12);
}

/** 고가도로 높이 (m) */
const CITY_DROP = 7;

/** 도로 중심에서 옆으로 떨어진 거리 (도로에 수직, +는 바다 쪽) */
export function lateralOf(x: number, z: number): number {
  return (x - roadX(z)) / Math.hypot(roadDX(z), 1);
}

/** 도로 주변 지형 높이. 왼쪽(-x)은 산과 숲, 오른쪽(+x)은 바다로 내려가는 비탈. */
export function terrainY(x: number, z: number): number {
  const lateral = lateralOf(x, z);
  const city = cityGround(z);
  if (city === 0) return coastY(x, z, lateral);
  const town = cityY(z, lateral);
  return city === 1 ? town : coastY(x, z, lateral) * (1 - city) + town * city;
}

/** 도시 땅: 고가도로 아래 평평한 거리. 강이 흐르는 구간은 오른쪽이 둔치를 지나 물로 내려간다. */
function cityY(z: number, lateral: number): number {
  const street = roadY(z) - CITY_DROP;
  return lateral > 20 ? street - smooth((lateral - 32) / 16) * riverAt(z) * 7 : street;
}

function coastY(x: number, z: number, lateral: number): number {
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
