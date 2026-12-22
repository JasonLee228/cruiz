import * as THREE from 'three';

/**
 * 건물 외벽 그림판. 창 한 칸(한 층 높이)을 캔버스에 그려 두고, 건물은 칸마다 사각형을 붙여 만든다.
 * 불 켜진 칸만 발광 그림이 있어 밤에 창문이 드문드문 빛난다.
 */
const CELL = 256;
const GRID = 4;
const TILES = ['houseWindow', 'houseDoor', 'plaster', 'roof', 'flat', 'flatLit', 'office', 'officeLit', 'houseWindowLit', 'concrete', 'shop', 'balcony', 'balconyLit'] as const;
export type Tile = (typeof TILES)[number];

function paintAtlas(): { map: THREE.CanvasTexture; glow: THREE.CanvasTexture } {
  const make = () => {
    const c = document.createElement('canvas');
    c.width = c.height = CELL * GRID;
    return c.getContext('2d')!;
  };
  const a = make(), e = make();
  e.fillStyle = '#000';
  e.fillRect(0, 0, CELL * GRID, CELL * GRID);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const rect = (c: CanvasRenderingContext2D, color: string | CanvasGradient, x: number, y: number, w: number, h: number) => { c.fillStyle = color; c.fillRect(x, y, w, h); };
  const wall = (base: number, grain: number) => {
    rect(a, `rgb(${base},${base - 3},${base - 8})`, 0, 0, CELL, CELL);
    for (let i = 0; i < 900; i++) {
      const v = Math.floor(base + (rnd() - 0.5) * grain);
      rect(a, `rgba(${v},${v - 3},${v - 9},0.35)`, rnd() * CELL, rnd() * CELL, 2 + rnd() * 22, 1 + rnd() * 6);
    }
    // 빗물 자국
    for (let i = 0; i < 14; i++) rect(a, 'rgba(70,66,58,0.05)', rnd() * CELL, rnd() * 90, 2 + rnd() * 7, 60 + rnd() * 160);
  };
  const glass = (x: number, y: number, w: number, h: number, lit: boolean) => {
    const g = a.createLinearGradient(x, y, x + w * 0.4, y + h);
    g.addColorStop(0, '#5f7488'); g.addColorStop(0.45, '#2b3742'); g.addColorStop(1, '#161c22');
    rect(a, g, x, y, w, h);
    if (lit) {
      const l = e.createLinearGradient(x, y, x, y + h);
      l.addColorStop(0, '#ffd9a0'); l.addColorStop(1, '#c98a48');
      rect(e, l, x, y, w, h);
      // 커튼
      rect(e, 'rgba(60,30,10,0.45)', x, y, w * 0.22, h);
    }
  };
  const framed = (x: number, y: number, w: number, h: number, lit: boolean) => {
    rect(a, 'rgba(40,36,30,0.35)', x - 5, y - 3, w + 14, h + 14); // 벽에 지는 그늘
    rect(a, '#e9e6df', x - 7, y - 7, w + 14, h + 14);
    glass(x, y, w, h, lit);
    rect(a, '#dedad2', x + w / 2 - 3, y, 6, h);
    rect(e, '#000', x + w / 2 - 3, y, 6, h);
    rect(a, '#c9c4ba', x - 12, y + h + 5, w + 24, 8);
    rect(a, 'rgba(40,36,30,0.4)', x - 12, y + h + 13, w + 24, 5);
  };
  TILES.forEach((tile, i) => {
    const x = (i % GRID) * CELL, y = Math.floor(i / GRID) * CELL;
    for (const c of [a, e]) { c.save(); c.beginPath(); c.rect(x, y, CELL, CELL); c.clip(); c.translate(x, y); }
    const lit = tile.endsWith('Lit');
    if (tile === 'roof') {
      rect(a, '#9a5a44', 0, 0, CELL, CELL);
      for (let r = 0; r < 12; r++) for (let k = -1; k < 13; k++) {
        const v = 0.8 + rnd() * 0.35;
        const tx = k * 21.3 + (r % 2) * 10.6, ty = r * 21.3;
        rect(a, `rgb(${168 * v},${98 * v},${74 * v})`, tx, ty, 20, 21);
        rect(a, 'rgba(30,14,8,0.5)', tx, ty + 17, 21, 4.4);
        rect(a, 'rgba(255,220,190,0.13)', tx + 3, ty, 7, 17);
      }
    } else if (tile === 'office' || tile === 'officeLit') {
      rect(a, '#59646d', 0, 0, CELL, CELL);
      for (let k = 0; k < 2; k++) glass(6 + k * 125, 10, 119, 190, lit && (k === 0 || rnd() > 0.4));
      rect(a, '#3a444c', 0, 206, CELL, 50);
      rect(a, '#8d979e', 0, 203, CELL, 5);
    } else if (tile === 'shop') {
      wall(205, 26);
      glass(18, 60, 220, 176, true);
      rect(a, '#7c3b32', 8, 26, 240, 34);
    } else if (tile === 'concrete' || tile === 'plaster') wall(tile === 'plaster' ? 226 : 176, 34);
    else if (tile === 'houseDoor') {
      wall(226, 28);
      rect(a, '#e4e0d8', 84, 66, 88, 190);
      rect(a, '#4a3527', 92, 74, 72, 182);
      rect(a, '#6a4d39', 100, 84, 56, 70);
      rect(a, '#6a4d39', 100, 166, 56, 78);
    } else if (tile.startsWith('balcony')) {
      wall(206, 24);
      framed(36, 34, 184, 150, lit);
      rect(a, 'rgba(120,135,145,0.9)', 14, 158, 228, 66);
      rect(a, '#d6d6d2', 8, 150, 240, 9);
      rect(e, '#000', 8, 150, 240, 80);
    } else {
      wall(tile.startsWith('flat') ? 206 : 226, 26);
      if (tile.startsWith('flat')) framed(48, 58, 160, 122, lit);
      else framed(78, 70, 100, 124, lit);
    }
    a.restore();
    e.restore();
  });
  const map = new THREE.CanvasTexture(a.canvas);
  const glow = new THREE.CanvasTexture(e.canvas);
  for (const t of [map, glow]) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; }
  return { map, glow };
}

const atlas = paintAtlas();

/** 건물 재질. 창 불빛은 emissiveIntensity로 켠다. */
export function buildingMaterial(fog = 1): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial({ map: atlas.map, emissiveMap: atlas.glow, emissive: '#ffffff', emissiveIntensity: 0, vertexColors: true });
  if (fog !== 1) m.defines = { FOG_AMOUNT: fog.toFixed(2) };
  return m;
}

/** 사각형을 모아 메쉬 하나로 만든다. 좌표는 월드 기준. */
export class BuildingBuilder {
  private pos: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private index: number[] = [];

  /** a: 왼쪽 아래, b: 오른쪽 아래, c: 오른쪽 위, d: 왼쪽 위 (바깥에서 볼 때). u, v: 그림 칸에서 쓸 범위 */
  quad(a: number[], b: number[], c: number[], d: number[], tile: Tile, color: THREE.Color, u = 1, v = 1): void {
    const n = this.pos.length / 3;
    const i = TILES.indexOf(tile);
    const e = 3 / CELL;
    const u0 = ((i % GRID) + e) / GRID, u1 = ((i % GRID) + e + (1 - 2 * e) * u) / GRID;
    const v0 = 1 - (Math.floor(i / GRID) + 1 - e) / GRID, v1 = 1 - (Math.floor(i / GRID) + 1 - e - (1 - 2 * e) * v) / GRID;
    this.pos.push(...a, ...b, ...c, ...d);
    this.uv.push(u0, v0, u1, v0, u1, v1, u0, v1);
    for (let k = 0; k < 4; k++) this.col.push(color.r, color.g, color.b);
    this.index.push(n, n + 1, n + 2, n, n + 2, n + 3);
  }

  /** 네 벽을 칸(bay × floor)으로 나눠 붙인다. pick이 칸마다 그림을 고른다. */
  walls(x: number, y: number, z: number, w: number, d: number, h: number, rot: number, bay: number, floor: number, color: THREE.Color, pick: (face: number, col: number, row: number, cols: number) => Tile): void {
    const c = Math.cos(rot), s = Math.sin(rot);
    const at = (lx: number, ly: number, lz: number) => [x + c * lx + s * lz, y + ly, z - s * lx + c * lz];
    const faces: [number, number, number, number, number][] = [
      // 시작점, 진행 방향, 길이 (바깥에서 볼 때 왼쪽 → 오른쪽)
      [-w / 2, d / 2, 1, 0, w], [w / 2, d / 2, 0, -1, d], [w / 2, -d / 2, -1, 0, w], [-w / 2, -d / 2, 0, 1, d],
    ];
    const rows = Math.max(1, Math.round(h / floor));
    faces.forEach(([sx, sz, dx, dz, len], f) => {
      const cols = Math.max(1, Math.round(len / bay));
      for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
        const l0 = (k / cols) * len, l1 = ((k + 1) / cols) * len, y0 = (r / rows) * h, y1 = ((r + 1) / rows) * h;
        this.quad(at(sx + dx * l0, y0, sz + dz * l0), at(sx + dx * l1, y0, sz + dz * l1), at(sx + dx * l1, y1, sz + dz * l1), at(sx + dx * l0, y1, sz + dz * l0), pick(f, k, r, cols), color);
      }
    });
  }

  /** 박공 지붕 집. 처마가 벽 밖으로 나오고 박공 벽이 있다. */
  house(x: number, y: number, z: number, scale: number, rot: number, wallColor: THREE.Color, roofColor: THREE.Color, rand: () => number): void {
    const w = (7 + rand() * 4) * scale, d = (6 + rand() * 1.5) * scale;
    const floors = rand() < 0.45 ? 2 : 1;
    const floor = 2.9 * scale, h = floor * floors;
    this.walls(x, y - 1.5 * scale, z, w * 0.999, d * 0.999, 1.6 * scale, rot, 4 * scale, 2 * scale, wallColor, () => 'concrete');
    const door = Math.floor(rand() * 2);
    this.walls(x, y, z, w, d, h, rot, 2.6 * scale, floor, wallColor, (f, k, r) =>
      f === 0 && r === 0 && k === door ? 'houseDoor' : rand() < 0.18 ? 'plaster' : rand() < 0.6 ? 'houseWindowLit' : 'houseWindow');
    const c = Math.cos(rot), s = Math.sin(rot);
    const at = (lx: number, ly: number, lz: number) => [x + c * lx + s * lz, y + ly, z - s * lx + c * lz];
    const rise = d * 0.36, over = 0.45 * scale, slope = rise / (d / 2);
    const eave = h - over * slope, W = w / 2 + over, D = d / 2 + over;
    const tilesU = Math.max(1, Math.round((W * 2) / (3 * scale)));
    for (let i = 0; i < tilesU; i++) {
      const x0 = -W + (i / tilesU) * W * 2, x1 = -W + ((i + 1) / tilesU) * W * 2;
      this.quad(at(x0, eave, D), at(x1, eave, D), at(x1, h + rise, 0), at(x0, h + rise, 0), 'roof', roofColor);
      this.quad(at(x1, eave, -D), at(x0, eave, -D), at(x0, h + rise, 0), at(x1, h + rise, 0), 'roof', roofColor);
      // 처마 밑면
      this.quad(at(x1, eave - 0.05, D), at(x0, eave - 0.05, D), at(x0, h - 0.05, d / 2), at(x1, h - 0.05, d / 2), 'concrete', roofColor);
    }
    // 박공 벽 (꼭짓점 두 개가 겹친 사각형 = 삼각형)
    const peak = h + rise;
    this.quad(at(w / 2, h, d / 2), at(w / 2, h, -d / 2), at(w / 2, peak, 0), at(w / 2, peak, 0), 'plaster', wallColor);
    this.quad(at(-w / 2, h, -d / 2), at(-w / 2, h, d / 2), at(-w / 2, peak, 0), at(-w / 2, peak, 0), 'plaster', wallColor);
    if (rand() < 0.6) this.box(...(at(w * 0.24, h + rise * 0.3, -d * 0.12) as [number, number, number]), 0.7 * scale, rise * 0.95, 0.7 * scale, rot, wallColor);
  }

  /** 민무늬 상자 (굴뚝, 옥상 구조물 등). y는 바닥. */
  box(x: number, y: number, z: number, w: number, h: number, d: number, rot: number, color: THREE.Color, tile: Tile = 'concrete'): void {
    this.walls(x, y, z, w, d, h, rot, 1e9, 1e9, color, () => tile);
    this.top(x, y + h, z, w, d, rot, color);
  }

  top(x: number, y: number, z: number, w: number, d: number, rot: number, color: THREE.Color): void {
    const c = Math.cos(rot), s = Math.sin(rot);
    const at = (lx: number, lz: number) => [x + c * lx + s * lz, y, z - s * lx + c * lz];
    this.quad(at(-w / 2, d / 2), at(w / 2, d / 2), at(w / 2, -d / 2), at(-w / 2, -d / 2), 'concrete', color);
  }

  build(material: THREE.Material): THREE.Mesh | null {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.index);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return new THREE.Mesh(g, material);
  }
}

const C = (hex: string) => new THREE.Color(hex);
export const WALL_COLORS = ['#fbf6ea', '#f1e2c8', '#e9d3b4', '#dfe3e2', '#f3ddd0', '#d9cfc0'].map(C);
export const ROOF_COLORS = ['#ffffff', '#f0d8c8', '#c9a898', '#8f9296'].map(C);
