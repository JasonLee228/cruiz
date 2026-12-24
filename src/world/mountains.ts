import * as THREE from 'three';
import { HAZE_GLSL, hazeUniforms } from './light';
import { noise2 } from './random';
import { textures } from './textures';

/** 능선이 뾰족한 산 모양 노이즈, 0..1 */
function ridged(x: number, y: number): number {
  let sum = 0, amp = 0.5, prev = 1;
  for (let i = 0; i < 6; i++) {
    const n = 1 - Math.abs(noise2(x, y) * 2 - 1);
    const v = n * n * prev;
    sum += v * amp;
    prev = v;
    amp *= 0.5;
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 9.2;
  }
  return sum;
}

/**
 * 멀리 둘러선 산맥. 차를 따라다니는 고리 모양 높이장 하나로, 숲·바위·눈을 높이와 기울기로 칠한다.
 * 왼쪽과 정면은 높고 바다 쪽(오른쪽)은 낮아 수평선이 트인다. 아래로 갈수록 안개에 잠긴다.
 */
export function buildMountains(): THREE.Mesh {
  const A = 320, R = 34;
  const r0 = 640, r1 = 1240;
  const pos = new Float32Array((A + 1) * (R + 1) * 3);
  const height = (x: number, z: number) => {
    const r = Math.hypot(x, z);
    const c = x / r; // -1 왼쪽, +1 오른쪽
    const sea = THREE.MathUtils.smoothstep(c, 0.1, 0.75);
    const peak = (150 + 95 * noise2(x / 420 + 3, z / 420 + 8)) * (1 - sea * 0.72);
    const rise = THREE.MathUtils.smoothstep(r, r0, 1000);
    return -30 + rise * (18 + peak * (0.25 + 1.35 * ridged(x / 330 + 5, z / 330 + 2)));
  };
  let o = 0;
  for (let j = 0; j <= R; j++) {
    const r = r0 + (r1 - r0) * (j / R);
    for (let i = 0; i <= A; i++) {
      const a = (i / A) * Math.PI * 2;
      const x = Math.cos(a) * r, z = Math.sin(a) * r;
      pos[o++] = x; pos[o++] = height(x, z); pos[o++] = z;
    }
  }
  const index: number[] = [];
  for (let j = 0; j < R; j++) for (let i = 0; i < A; i++) {
    const a = j * (A + 1) + i, b = a + 1, c = a + A + 1, d = c + 1;
    index.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();

  const material = new THREE.MeshLambertMaterial({ fog: false, side: THREE.DoubleSide });
  material.onBeforeCompile = (s) => {
    s.uniforms.rockMap = { value: textures.rock };
    s.uniforms.rockNormal = { value: textures.rockNormal };
    Object.assign(s.uniforms, hazeUniforms);
    s.vertexShader = `varying vec3 vP; varying vec3 vNw;\n${s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvP = position; vNw = normal;')}`;
    s.fragmentShader = `varying vec3 vP; varying vec3 vNw; uniform sampler2D rockMap; uniform sampler2D rockNormal; ${HAZE_GLSL}\n${s.fragmentShader
      .replace('#include <map_fragment>', `
        vec3 rk = texture2D(rockMap, vec2(vP.x + vP.z, vP.y * 1.6) / 150.0).rgb;
        float up = normalize(vNw).y;
        float detail = rk.g * 1.6;
        float tree = smoothstep(0.5, 0.72, up + detail * 0.35) * (1.0 - smoothstep(60.0, 105.0, vP.y + detail * 40.0));
        vec3 c = mix(rk * vec3(0.85, 0.9, 1.0), vec3(0.045, 0.085, 0.035) * (0.5 + detail), tree);
        float snow = smoothstep(118.0, 150.0, vP.y + detail * 45.0 + (up - 0.7) * 60.0);
        diffuseColor.rgb = mix(c, vec3(0.85, 0.89, 0.95), snow);`)
      .replace('#include <normal_fragment_maps>', `
        vec2 dn = texture2D(rockNormal, vec2(vP.x + vP.z, vP.y * 1.6) / 110.0).xy * 2.0 - 1.0;
        normal = normalize(normal + (viewMatrix * vec4(dn.x, dn.y, dn.x, 0.0)).xyz * 0.5);`)
      .replace('#include <opaque_fragment>', `
        float mist = mix(0.96, 0.2, smoothstep(-15.0, 105.0, vP.y));
        outgoingLight = mix(outgoingLight, hazeColor(normalize(vP)), mist);
        #include <opaque_fragment>`)}`;
  };
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  return mesh;
}
