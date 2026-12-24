import * as THREE from 'three';

/** 단면 하나. p는 [x, y] 또는 [x, y, z]이고 z를 생략하면 줄의 z를 쓴다 */
export interface Row { z: number; p: ([number, number] | [number, number, number])[] }

const basis = (t: number): number[] => [(1 - t) ** 3 / 6, (3 * t ** 3 - 6 * t * t + 4) / 6, (-3 * t ** 3 + 3 * t * t + 3 * t + 1) / 6, t ** 3 / 6];

/**
 * 손으로 놓은 점들을 지나는 매끄러운 겉면 (3차 B-스플라인, 오른쪽 반쪽).
 * u는 앞에서 뒤로 줄 번호, v는 문턱에서 가운데 선으로 칸 번호. 빛 반사가 끊기지 않도록 곡률까지 이어진다.
 */
export class Sculpt {
  readonly rows: number;
  readonly cols: number;
  private net: THREE.Vector3[][];

  constructor(rows: Row[]) {
    this.rows = rows.length - 1;
    this.cols = rows[0].p.length - 1;
    const goal = rows.map((r) => r.p.map(([x, y, z]) => new THREE.Vector3(x, y, z ?? r.z)));
    this.net = goal.map((r) => r.map((q) => q.clone()));
    // B-스플라인은 점보다 안쪽을 지난다. 모자란 만큼 점을 밀어 맞추되, 끝까지 맞추지 않아 잔물결을 남기지 않는다.
    for (let n = 0; n < 4; n++) {
      const off = goal.map((r, i) => r.map((q, j) => q.clone().sub(this.at(i, j))));
      off.forEach((r, i) => r.forEach((d, j) => this.net[i][j].add(d)));
    }
  }

  private point(i: number, j: number): THREE.Vector3 {
    const { net, rows, cols } = this;
    if (i < 0 || i > rows) return this.point(i < 0 ? -i : 2 * rows - i, j).multiply(MIRROR);
    if (j > cols) return this.point(i, 2 * cols - j).multiply(MIRROR);
    if (j < 0) return net[i][0].clone().multiplyScalar(2).sub(net[i][1]);
    return net[i][j].clone();
  }

  at(u: number, v: number): THREE.Vector3 {
    if (u < 0 || u > this.rows) return this.at(u < 0 ? -u : 2 * this.rows - u, v).multiply(MIRROR);
    if (v > this.cols) return this.at(u, 2 * this.cols - v).multiply(MIRROR);
    const [i, j] = [Math.min(Math.floor(u), this.rows - 1), Math.min(Math.floor(v), this.cols - 1)];
    const [a, b] = [basis(u - i), basis(v - j)];
    const o = new THREE.Vector3();
    for (let m = 0; m < 4; m++) for (let n = 0; n < 4; n++) o.addScaledVector(this.point(i + m - 1, j + n - 1), a[m] * b[n]);
    return o;
  }

  normal(u: number, v: number): THREE.Vector3 {
    const e = 0.02;
    const du = this.at(u + e, v).sub(this.at(u - e, v));
    const dv = this.at(u, v + e).sub(this.at(u, Math.max(v - e, 0)));
    return dv.cross(du).normalize();
  }

  /** 면에서 lift만큼 뜬 점 */
  lifted(u: number, v: number, lift: number): THREE.Vector3 {
    return this.at(u, v).addScaledVector(this.normal(u, v), lift);
  }
}
const MIRROR = new THREE.Vector3(-1, 1, 1);
