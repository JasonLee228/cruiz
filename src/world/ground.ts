import * as THREE from 'three';
import { light } from './light';
import { SHADE_GLSL, shadeMap } from './shade';
import { textures } from './textures';

/** 도로 위 가로등 빛 웅덩이. 좌표는 (도로 중심에서 옆으로, 청크 안에서 앞으로) */
export const LAMP_LATERAL = 4.4;
export const LAMP_EVERY = 40;
export const LAMP_GLSL = /* glsl */ `
vec3 lampPool(vec2 road, float night){
  float s = mod(road.y, ${LAMP_EVERY.toFixed(1)}) - ${(LAMP_EVERY / 2).toFixed(1)};
  float d2 = (road.x - 3.0) * (road.x - 3.0) + s * s * 0.8;
  return vec3(1.0, 0.72, 0.42) * night * 1.5 / (1.0 + d2 * 0.075 + d2 * d2 * 0.0022);
}`;

/**
 * 땅 재질 하나로 지형·섬·터널 산을 모두 칠한다.
 *  - splat (정점 속성): 풀, 자갈, 바위, 모래의 비율
 *  - uv: 월드 (x, z) 미터. 청크마다 z를 80m 단위로 되감아 멀리 달려도 무늬가 떨리지 않는다
 * 가파른 곳의 바위는 옆면에서 투영해 무늬가 늘어지지 않는다.
 */
export function groundMaterial(options: { lamps?: boolean; fog?: number } = {}): THREE.MeshLambertMaterial {
  const m = new THREE.MeshLambertMaterial();
  if (options.fog !== undefined) m.defines = { FOG_AMOUNT: options.fog.toFixed(2) };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      grassMap: { value: textures.grass }, mossMap: { value: textures.moss }, gravelMap: { value: textures.gravel },
      sandMap: { value: textures.sand }, rockMap: { value: textures.rock },
      grassN: { value: textures.grassNormal }, rockN: { value: textures.rockNormal }, nightAmount: light.night, shadeMap,
    });
    s.vertexShader = `attribute vec4 splat; ${options.lamps ? 'attribute vec2 road; varying vec2 vRoad;' : ''} varying vec4 vSplat; varying vec3 vWp; varying vec3 vWn;\n${
      s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
        vSplat = splat; vWp = vec3(uv.x, position.y, uv.y); vWn = normal; ${options.lamps ? 'vRoad = road;' : ''}`)}`;
    s.fragmentShader = `varying vec4 vSplat; varying vec3 vWp; varying vec3 vWn; ${options.lamps ? 'varying vec2 vRoad;' : ''}
      uniform sampler2D grassMap, mossMap, gravelMap, sandMap, rockMap, grassN, rockN; uniform float nightAmount;
      // 화소 하나가 덮는 폭 (m, log2). 비스듬히 볼 때 너무 흐려지지 않게 긴 쪽을 조금 줄여 잡는다
      float groundLod(vec2 dx, vec2 dy){ float a = dot(dx, dx), b = dot(dy, dy); return 0.5 * log2(max(max(min(a, b), max(a, b) * 0.4), 1e-9)); }
      ${options.lamps ? LAMP_GLSL + SHADE_GLSL : ''}\n${s.fragmentShader
      .replace('#include <map_fragment>', `
        vec3 wn = normalize(vWn);
        vec3 an = abs(wn);
        vec2 p = vWp.xz;
        vec2 side = an.x > an.z ? vWp.zy : vWp.xy;
        float far_ = smoothstep(25.0, 140.0, vViewPosition.z);
        // 섞이지 않는 재료는 읽지 않는다. 화면의 대부분이 땅이라 여기서 아낀 만큼 전체가 빨라진다.
        // 조건문 안에서는 밉맵 단계를 스스로 정하지 못하므로 미리 구해 넘긴다. textureGrad는 내장 그래픽에서 훨씬 느리다.
        float lp = groundLod(dFdx(p), dFdy(p)), ls = groundLod(dFdx(side), dFdy(side));
        // 큰 얼룩: 같은 무늬가 반복돼 보이지 않게 넓은 범위로 색을 흔든다
        vec3 macro = texture2D(mossMap, p / 80.0).rgb;
        vec3 grass = vec3(0.0), gravel = vec3(0.0), rock = vec3(0.0), sand = vec3(0.0);
        if (vSplat.x > 0.02) {
          vec3 moss = textureLod(mossMap, p / 10.0, lp + log2(float(textureSize(mossMap, 0).x) / 10.0)).rgb;
          float k = clamp(macro.g * 2.6 - 0.25 + far_ * 0.35, 0.0, 0.85);
          grass = mix(textureLod(grassMap, p / 4.0, lp + log2(float(textureSize(grassMap, 0).x) / 4.0)).rgb, moss * 1.25, k);
          grass = mix(vec3(dot(grass, vec3(0.35, 0.5, 0.15))), grass, 0.84) * (0.62 + macro.r * 1.1) * vec3(0.88, 0.98, 0.76);
        }
        if (vSplat.y > 0.02) gravel = textureLod(gravelMap, p / 4.0, lp + log2(float(textureSize(gravelMap, 0).x) / 4.0)).rgb;
        bool flat_ = an.y > 0.72;
        if (vSplat.z > 0.02) rock = flat_ ? textureLod(rockMap, p / 8.0, lp + log2(float(textureSize(rockMap, 0).x) / 8.0)).rgb : textureLod(rockMap, side / 8.0, ls + log2(float(textureSize(rockMap, 0).x) / 8.0)).rgb;
        if (vSplat.w > 0.02) sand = textureLod(sandMap, p / 5.0, lp + log2(float(textureSize(sandMap, 0).x) / 5.0)).rgb;
        // 사진의 밝고 어두운 부분을 높이처럼 써서 경계를 자연스럽게 흩뜨린다
        vec4 w = vSplat * (0.35 + vec4(grass.g * 2.2, gravel.g * 1.5, rock.g * 1.8, sand.g));
        w = pow(max(w, 0.0), vec4(3.0));
        w /= max(dot(w, vec4(1.0)), 1e-4);
        diffuseColor.rgb = grass * w.x + gravel * w.y + rock * w.z + sand * w.w;`)
      .replace('#include <normal_fragment_maps>', `
        vec3 bump = vec3(0.0);
        if (far_ < 1.0 && w.z < 0.9) {
          vec2 gn = textureLod(grassN, p / 4.0, lp + log2(float(textureSize(grassN, 0).x) / 4.0)).xy * 2.0 - 1.0;
          bump = vec3(gn.x, 0.0, -gn.y) * (1.0 - w.z) * 0.9 * (1.0 - far_);
        }
        if (w.z > 0.05) {
          vec2 rn = (flat_ ? textureLod(rockN, p / 8.0, lp + log2(float(textureSize(rockN, 0).x) / 8.0)) : textureLod(rockN, side / 8.0, ls + log2(float(textureSize(rockN, 0).x) / 8.0))).xy * 2.0 - 1.0;
          bump += (flat_ ? vec3(rn.x, 0.0, -rn.y) : an.x > an.z ? vec3(0.0, rn.y, rn.x) : vec3(rn.x, rn.y, 0.0)) * w.z * 1.3;
        }
        normal = normalize((viewMatrix * vec4(wn + bump, 0.0)).xyz);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        ${options.lamps ? 'totalEmissiveRadiance += diffuseColor.rgb * lampPool(vRoad, nightAmount);' : ''}`)
      // 나무 밑: 하늘빛이 덜 들고, 그림자 지도가 닿지 않는 먼 곳에서는 햇빛도 가린다
      .replace('#include <aomap_fragment>', options.lamps ? `
        float open = openSky(vRoad);
        reflectedLight.indirectDiffuse *= open;
        reflectedLight.directDiffuse *= mix(1.0, open, smoothstep(30.0, 60.0, vViewPosition.z));` : '')}`;
  };
  m.customProgramCacheKey = () => `ground${options.lamps ? 1 : 0}${options.fog ?? 1}`;
  return m;
}
