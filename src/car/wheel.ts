import * as THREE from 'three';
import type { Swatch } from './paint';
import { block, rod, type Parts } from './shell';

export type Rim = 'cap' | 'turbine' | 'fork' | 'offroad';

/** 회전체. pts는 [반지름, 옆(+x 바깥쪽)] */
function lathe(pts: [number, number][], seg = 40): THREE.BufferGeometry {
  return new THREE.LatheGeometry(pts.map(([r, x]) => new THREE.Vector2(r, x)), seg).rotateZ(-Math.PI / 2);
}

/** 바퀴 하나. 바깥 얼굴이 +x. r 타이어 반지름, w 폭, rim 휠 반지름 */
export function buildWheel(p: Parts, r: number, w: number, rim: number, style: Rim): void {
  const h = w / 2;
  const wall = r - rim;
  // 타이어: 안쪽 비드 → 옆면 → 접지면(홈 셋) → 바깥 비드
  const groove: [number, number][] = [];
  const deep = style === 'offroad' ? 0.014 : 0.008;
  for (const c of [0.44, 0, -0.44]) groove.push([r, (c + 0.09) * h * -1 + 0], [r - deep, (c + 0.07) * -h], [r - deep, (c - 0.07) * -h], [r, (c - 0.09) * -h]);
  const tyre: [number, number][] = [
    [rim - 0.012, -h * 0.72], [rim + 0.004, -h * 0.86], [rim + wall * 0.45, -h], [r - wall * 0.22, -h * 0.97], [r - 0.012, -h * 0.84], [r - 0.002, -h * 0.72],
    ...groove,
    [r - 0.002, h * 0.72], [r - 0.012, h * 0.84], [r - wall * 0.22, h * 0.97], [r - wall * 0.24, h * 0.985], [rim + wall * 0.45, h], [rim + wall * 0.3, h * 0.985], [rim + 0.012, h * 0.9], [rim + 0.004, h * 0.86], [rim - 0.012, h * 0.72],
  ];
  p.add(lathe(tyre, 48), 'tyre', (v) => (Math.hypot(v.y, v.z) < r - deep * 0.6 && Math.abs(v.x) < h * 0.6 ? 0.3 : 1));
  if (style === 'offroad') {
    // 어깨 블록
    for (let i = 0; i < 26; i++) for (const s of [-1, 1]) {
      const a = (i + (s > 0 ? 0.5 : 0)) * (Math.PI * 2 / 26);
      p.add(block(h * 0.36, 0.02, r * 0.14, 0.006, 1).translate(s * h * 0.78, r - 0.004, 0).rotateX(a), 'tyre');
    }
  }
  const metal: Swatch = style === 'turbine' ? 'gunmetal' : style === 'fork' ? 'rim' : style === 'cap' ? 'paint' : 'alloy';
  // 휠 테두리와 안쪽 통
  p.add(lathe([[rim - 0.004, h * 0.7], [rim + 0.006, h * 0.9], [rim - 0.002, h * 0.93], [rim - 0.016, h * 0.88], [rim - 0.024, h * 0.7], [rim - 0.034, h * 0.3]], 48), metal);
  p.add(lathe([[rim - 0.034, h * 0.3], [rim - 0.05, -h * 0.75]], 32), 'steel', 0.25);
  p.add(lathe([[rim - 0.05, -h * 0.6], [0.02, -h * 0.6]], 24), 'under');
  // 브레이크 디스크와 뚫린 구멍
  if (style !== 'cap') {
    p.add(lathe([[rim * 0.74, h * 0.0], [rim * 0.74, h * 0.05], [rim * 0.735, h * 0.06], [rim * 0.44, h * 0.06]], 48), 'disc');
    p.add(lathe([[rim * 0.44, h * 0.06], [rim * 0.42, h * 0.2], [rim * 0.38, h * 0.24], [0.01, h * 0.24]], 32), 'under');
    for (let i = 0; i < 90; i++) {
      p.add(new THREE.CircleGeometry(0.0038, 6).rotateY(Math.PI / 2).translate(h * 0.063, rim * (0.5 + (i % 3) * 0.085), 0).rotateX((i / 90) * Math.PI * 2), 'under');
    }
  }

  const face = h * 0.78;
  if (style === 'cap') {
    // 철제 휠 + 크롬 휠캡
    p.add(lathe([[rim - 0.024, h * 0.6], [rim * 0.84, h * 0.44], [rim * 0.74, h * 0.5], [rim * 0.62, h * 0.62], [rim * 0.5, h * 0.6]], 48), 'cream');
    for (let i = 0; i < 12; i++) p.add(new THREE.SphereGeometry(0.014, 8, 6).scale(0.35, 0.7, 1.5).translate(h * 0.5, rim * 0.78, 0).rotateX((i / 12) * Math.PI * 2), 'under');
    p.add(lathe([[rim * 0.66, h * 0.6], [rim * 0.67, h * 0.68], [rim * 0.62, h * 0.76], [rim * 0.5, h * 0.82], [rim * 0.44, h * 0.8], [rim * 0.4, h * 0.86], [rim * 0.24, h * 1.0], [0.0, h * 1.04]], 48), 'chrome');
    return;
  }
  const count = style === 'fork' ? 6 : style === 'turbine' ? 5 : 6;
  for (let i = 0; i < count; i++) {
    const a0 = (i / count) * Math.PI * 2;
    const arm = (da: number, wide0: number, wide1: number, sw: Swatch): void => {
      const pts: THREE.Vector3[] = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        const rad = 0.045 + (rim - 0.062) * t;
        const a = a0 + da * t;
        pts.push(new THREE.Vector3(face - 0.022 + Math.sin(t * Math.PI * 0.8) * 0.012 - (1 - t) * 0.012, Math.cos(a) * rad, Math.sin(a) * rad));
      }
      const g = rod(pts, wide0, 0.017, new THREE.Vector3(1, 0, 0), 12, 3.2);
      // 바깥으로 갈수록 가늘거나 넓어진다
      const q = g.attributes.position;
      for (let k = 0; k < q.count; k++) {
        const v = new THREE.Vector3().fromBufferAttribute(q, k);
        const rad = Math.hypot(v.y, v.z);
        const t = THREE.MathUtils.clamp((rad - 0.045) / (rim - 0.062), 0, 1);
        const a = a0 + da * t;
        const off = v.z * Math.cos(a) - v.y * Math.sin(a);
        const d = off * (THREE.MathUtils.lerp(1, wide1 / wide0, t) - 1);
        q.setXYZ(k, v.x, v.y - Math.sin(a) * d, v.z + Math.cos(a) * d);
      }
      g.computeVertexNormals();
      p.add(g, sw);
    };
    // 끝이 두 갈래로 갈라지는 가는 살 / 한쪽으로 휜 넓은 날과 밝게 깎은 가는 살
    if (style === 'fork') {
      const at = (rad: number, a: number, x: number): THREE.Vector3 => new THREE.Vector3(face - x, Math.cos(a0 + a) * rad, Math.sin(a0 + a) * rad);
      const spoke = (path: THREE.Vector3[]): void => void p.add(rod(path, 0.011, 0.019, new THREE.Vector3(1, 0, 0), 10, 3), 'rim');
      // 옆 살과 가까운 곳에서 갈라져 테두리에 열두 쌍으로 닿는다
      for (const f of [1, -1]) {
        spoke([at(0.05, f * 0.1, 0.03), at(rim * 0.45, f * 0.13, 0.02), at(rim * 0.62, f * 0.16, 0.014), at(rim * 0.8, f * 0.1, 0.01), at(rim - 0.018, f * 0.07, 0.012)]);
        spoke([at(rim * 0.55, f * 0.15, 0.018), at(rim * 0.75, f * 0.3, 0.012), at(rim - 0.018, f * 0.42, 0.012)]);
      }
    }
    else if (style === 'turbine') {
      // 두 갈래로 벌어지는 검은 날 다섯 쌍. 바깥 얼굴만 밝게 깎았다
      for (const f of [1, -1]) {
        const at = (rad: number, a: number, x: number): THREE.Vector3 => new THREE.Vector3(face - x, Math.cos(a0 + a * f) * rad, Math.sin(a0 + a * f) * rad);
        const blade = (deep: number, wide: number, thick: number, sw: Swatch): void => void p.add(rod([at(0.046, 0.18, deep + 0.022), at(rim * 0.42, 0.1, deep + 0.008), at(rim * 0.68, 0.17, deep), at(rim - 0.02, 0.3, deep + 0.004)], wide, thick, new THREE.Vector3(1, 0, 0), 10, 5), sw);
        blade(0.026, 0.017, 0.021, 'gloss');
        blade(0.006, 0.0135, 0.004, 'alloy');
      }
      // 쌍 사이를 채우는 가는 살
      p.add(rod([0.05, rim * 0.5, rim - 0.02].map((rad, i) => new THREE.Vector3(face - 0.03 + i * 0.004, Math.cos(a0 + 0.628) * rad, Math.sin(a0 + 0.628) * rad)), 0.009, 0.014, new THREE.Vector3(1, 0, 0), 8, 4), 'gloss');
    }
    else arm(0, 0.026, 0.034, 'alloy');
  }
  p.add(lathe([[0.062, face - 0.045], [0.064, face - 0.02], [0.056, face - 0.01], [0.036, face - 0.012], [0.032, face - 0.004], [0, face]], 28), metal);
  if (style === 'fork') {
    // 가운데를 조이는 큰 너트 하나
    p.add(lathe([[0.05, face - 0.014], [0.05, face - 0.002], [0.043, face + 0.003], [0.038, face + 0.002]], 28), 'gloss');
    p.add(new THREE.CylinderGeometry(0.034, 0.037, 0.026, 12, 1).toNonIndexed().rotateZ(-Math.PI / 2).translate(face + 0.006, 0, 0), 'plastic');
    p.add(lathe([[0.024, face + 0.0195], [0.021, face + 0.021], [0.018, face + 0.012], [0, face + 0.012]], 20), 'steel');
    return;
  }
  p.add(lathe([[0.026, face - 0.004], [0.022, face + 0.003], [0, face + 0.004]], 20), 'plastic');
  for (let i = 0; i < 5; i++) p.add(new THREE.CylinderGeometry(0.007, 0.007, 0.012, 6).rotateZ(-Math.PI / 2).translate(face - 0.008, 0.046, 0).rotateX((i + 0.5) * Math.PI * 0.4), 'steel', 0.6);
}
