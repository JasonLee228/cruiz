import * as THREE from 'three';

const NEAR: [number, number][] = [[0.035, 0.03], [0.1, 0.085], [0.26, 0.22]];

/**
 * 틈과 구석이 하늘빛을 덜 받는 정도를 꼭짓점마다 계산해 color.g에 적는다 (1 = 트임).
 * 차를 작은 칸으로 채운 뒤 거리별로 흐려 두고, 면에서 조금 떨어진 자리가 얼마나 막혔는지 읽는다.
 * 광선을 쏘지 않아 꼭짓점이 10만 개여도 수십 ms면 끝난다. color.b가 0인 꼭짓점(등, 거울)은 건너뛴다.
 */
export function occlude(g: THREE.BufferGeometry, cell: number, scale = 1, ground = true): void {
  const { position: p, normal: n, color } = g.attributes;
  const reach = Math.ceil((NEAR[2][0] + NEAR[2][1]) * scale / cell) + 2;
  g.computeBoundingBox();
  const lo = g.boundingBox!.min.clone().subScalar(reach * cell);
  const size = g.boundingBox!.max.clone().sub(lo).divideScalar(cell);
  const [nx, ny, nz] = [size.x, size.y, size.z].map((v) => Math.ceil(v) + reach);
  const at = (x: number, y: number, z: number): number => x + nx * (y + ny * z);

  // 면이 지나는 칸을 채우고, 바깥에서 닿지 않는 칸도 속이 찬 것으로 본다
  const grid = new Uint8Array(nx * ny * nz);
  const [a, b, c] = [0, 1, 2].map(() => new THREE.Vector3());
  const index = g.index!;
  for (let t = 0; t < index.count; t += 3) {
    a.fromBufferAttribute(p, index.getX(t)).sub(lo).divideScalar(cell);
    b.fromBufferAttribute(p, index.getX(t + 1)).sub(lo).divideScalar(cell).sub(a);
    c.fromBufferAttribute(p, index.getX(t + 2)).sub(lo).divideScalar(cell).sub(a);
    const m = Math.ceil(Math.max(b.length(), c.length(), b.distanceTo(c)) * 1.5) || 1;
    for (let i = 0; i <= m; i++) for (let j = 0; i + j <= m; j++) {
      const [u, v] = [i / m, j / m];
      grid[at(Math.floor(a.x + b.x * u + c.x * v), Math.floor(a.y + b.y * u + c.y * v), Math.floor(a.z + b.z * u + c.z * v))] = 1;
    }
  }
  const stack = [0];
  grid[0] = 2;
  const steps = [1, -1, nx, -nx, nx * ny, -nx * ny];
  while (stack.length) {
    const q = stack.pop()!;
    for (const s of steps) if (grid[q + s] === 0) { grid[q + s] = 2; stack.push(q + s); }
  }
  const full = new Float32Array(grid.length);
  const floor = ground ? -lo.y / cell : -1;
  for (let i = 0; i < grid.length; i++) full[i] = grid[i] === 2 ? 0 : 1;
  for (let z = 0; z < nz; z++) for (let y = 0; y < floor; y++) full.fill(1, at(0, y, z), at(nx, y, z));

  // 상자 흐림을 축마다 두 번씩
  const blur = (r: number): Float32Array => {
    let src: Float32Array = full;
    // step 간격으로 len개가 한 줄이고, 그런 줄이 나머지 두 축으로 늘어선다
    for (const [step, len, s1, n1, s2, n2] of [[1, nx, nx, ny, nx * ny, nz], [nx, ny, 1, nx, nx * ny, nz], [nx * ny, nz, 1, nx, nx, ny]]) {
      for (let pass = 0; pass < 2; pass++) {
        const out = new Float32Array(src.length);
        for (let m = 0; m < n2; m++) for (let l = 0; l < n1; l++) {
          const i = m * s2 + l * s1;
          const end = i + (len - 1) * step;
          let sum = src[i] * (r + 1);
          for (let k = 0; k < r; k++) sum += src[i + k * step];
          for (let k = 0, q = i; k < len; k++, q += step) {
            const add = q + r * step, drop = q - (r + 1) * step;
            sum += src[add > end ? end : add] - src[drop < i ? i : drop];
            out[q] = sum / (2 * r + 1);
          }
        }
        src = out;
      }
    }
    return src;
  };
  const levels = NEAR.map(([d, r]) => ({ d: (d * scale) / cell, v: blur(Math.max(1, Math.round((r * scale) / cell / 2))) }));

  for (let i = 0; i < p.count; i++) {
    if (color.getZ(i) === 0) continue;
    let open = 1;
    for (const { d, v } of levels) {
      const x = (p.getX(i) - lo.x) / cell - 0.5 + n.getX(i) * d, y = (p.getY(i) - lo.y) / cell - 0.5 + n.getY(i) * d, z = (p.getZ(i) - lo.z) / cell - 0.5 + n.getZ(i) * d;
      const [ix, iy, iz] = [Math.floor(x), Math.floor(y), Math.floor(z)];
      const [fx, fy, fz] = [x - ix, y - iy, z - iz];
      let o = 0;
      for (let k = 0; k < 8; k++) o += v[at(ix + (k & 1), iy + ((k >> 1) & 1), iz + (k >> 2))] * (k & 1 ? fx : 1 - fx) * (k & 2 ? fy : 1 - fy) * (k & 4 ? fz : 1 - fz);
      open *= 1 - 0.85 * o;
    }
    color.setY(i, open);
  }
}
