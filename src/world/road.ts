import * as THREE from 'three';
import { light, reflect } from './light';
import { LAMP_GLSL } from './ground';
import { ROAD_HALF_WIDTH } from './path';
import { textures } from './textures';

/**
 * 아스팔트. 차선은 따로 그리지 않고 셰이더가 도로 좌표(uv = 옆으로, 앞으로 미터)로 칠해
 * 도로 결을 따라 닳아 보인다. 바퀴가 지나는 자리는 매끈하고 어둡다.
 */
export const roadMaterial = reflect(new THREE.MeshStandardMaterial({ roughness: 0.9, metalness: 0, envMapIntensity: 0.7 }));
roadMaterial.onBeforeCompile = (s) => {
  Object.assign(s.uniforms, {
    asphalt: { value: textures.asphalt }, asphaltN: { value: textures.asphaltNormal }, gravelMap: { value: textures.gravel }, nightAmount: light.night,
  });
  s.vertexShader = `varying vec2 vRoad;\n${s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = uv;')}`;
  s.fragmentShader = `varying vec2 vRoad; uniform sampler2D asphalt, asphaltN, gravelMap; uniform float nightAmount; ${LAMP_GLSL}
    float band(float x, float c, float half_){ float w = fwidth(x) * 0.75 + 0.004; return 1.0 - smoothstep(half_ - w, half_ + w, abs(x - c)); }
    \n${s.fragmentShader
    .replace('#include <map_fragment>', `
      vec3 a1 = texture2D(asphalt, vRoad / 4.0).rgb;
      vec3 a2 = texture2D(asphalt, vRoad.yx / 40.0 + 0.31).rgb;
      vec3 fine = texture2D(gravelMap, vRoad / 1.6).rgb;
      float near_ = 1.0 - smoothstep(6.0, 30.0, vViewPosition.z);
      vec3 base = a1 * vec3(1.06, 1.0, 0.93) * (0.4 + a2.g * 3.4) * (1.0 + (fine.g - 0.3) * 0.9 * near_);
      float ax = abs(vRoad.x);
      // 차로 안 바퀴 자국 두 줄 (차로 중심 1.9m, 바퀴 간격 1.6m)
      float track = max(1.0 - smoothstep(0.0, 0.42, abs(ax - 1.1)), 1.0 - smoothstep(0.0, 0.42, abs(ax - 2.7)));
      base *= 1.0 - track * 0.2;
      // 기름때: 차로 가운데
      base *= 1.0 - (1.0 - smoothstep(0.0, 0.35, abs(ax - 1.9))) * 0.1;
      // 가장자리는 흙먼지와 자갈이 섞인다
      float edge = smoothstep(${(ROAD_HALF_WIDTH - 0.32).toFixed(2)}, ${ROAD_HALF_WIDTH.toFixed(2)}, ax + (fine.r - 0.4) * 0.35);
      base = mix(base, fine * 0.75, edge * 0.8);
      float dash = 1.0 - smoothstep(4.0, 4.06, mod(vRoad.y, 10.0));
      float paint = max(band(vRoad.x, 0.0, 0.075) * dash, band(ax, ${(ROAD_HALF_WIDTH - 0.42).toFixed(2)}, 0.075));
      paint *= 0.94 - (1.0 - smoothstep(0.12, 0.32, fine.g)) * 0.5 * near_ - (1.0 - smoothstep(0.12, 0.2, a2.g)) * 0.25;
      diffuseColor.rgb = mix(base, vec3(0.74, 0.74, 0.71), paint);
      float smooth_ = max(track * 0.3, paint * 0.3);`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness - smooth_ - a2.g * 0.12;')
    .replace('#include <normal_fragment_maps>', `
      vec2 rn = (texture2D(asphaltN, vRoad / 1.6).xy * 2.0 - 1.0) * near_ * (1.0 - paint * 0.6);
      normal = normalize(normal + (viewMatrix * vec4(rn.x, 0.0, -rn.y, 0.0)).xyz * 0.8);`)
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * lampPool(vRoad, nightAmount);')}`;
};
