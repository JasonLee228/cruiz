import * as THREE from 'three';
import { HAZE_GLSL, hazeUniforms, light, SKY_GLSL, skyUniforms } from './light';
import { textures } from './textures';

/** 바다: 잔물결 노멀맵 두 겹에 하늘 사진을 비춘다. depth(정점 속성)는 수심으로, 얕은 곳 색과 물거품을 정한다. */
export const waterMaterial = new THREE.ShaderMaterial({
  uniforms: {
    ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
    ...skyUniforms,
    waves: { value: textures.waterNormal },
    time: light.time, sunDir: light.sunDir, sunColor: light.sunColor, night: light.night, ...hazeUniforms,
  },
  fog: true,
  transparent: true,
  vertexShader: `attribute float depth; varying vec3 vW; varying float vDepth; varying vec2 vUv;
    #include <fog_pars_vertex>
    void main(){
      vW = position; vDepth = depth; vUv = uv;
      vec4 mvPosition = viewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`,
  fragmentShader: `varying vec3 vW; varying float vDepth; varying vec2 vUv;
    uniform sampler2D waves; uniform float time; uniform vec3 sunDir; uniform vec3 sunColor; uniform float night;
    ${HAZE_GLSL}
    ${SKY_GLSL}
    #include <fog_pars_fragment>
    void main(){
      vec3 toCam = cameraPosition - vW;
      float dist = length(toCam);
      vec3 v = toCam / dist;
      vec2 a = texture2D(waves, vUv / 10.0 + vec2(0.021, 0.013) * time).xy;
      vec2 b = texture2D(waves, vUv / 40.0 + vec2(-0.006, 0.009) * time).xy;
      vec2 s = (a + b * 1.2) - 1.1;
      float flat_ = 1.0 / (1.0 + dist * 0.012);
      vec3 n = normalize(vec3(s.x * 0.34 * flat_, 1.0, s.y * 0.34 * flat_));
      float cosv = max(dot(n, v), 0.02);
      float fresnel = 0.02 + 0.98 * pow(1.0 - cosv, 5.0);
      vec3 r = reflect(-v, n); r.y = abs(r.y) + 0.03;
      vec3 sky = min(skyColor(normalize(r)), vec3(2.2));
      float ambient = dot(haze, vec3(0.33));
      vec3 deep = vec3(0.004, 0.05, 0.095), shallow = vec3(0.045, 0.30, 0.28);
      float d = clamp(vDepth, 0.0, 30.0);
      vec3 body = mix(shallow, deep, 1.0 - exp(-d * 0.42)) * (ambient * 1.4 + max(sunDir.y, 0.0) * sunColor * 0.32);
      vec3 c = mix(body, sky, fresnel * 0.9);
      vec3 h = normalize(v + sunDir);
      c += sunColor * pow(max(dot(n, h), 0.0), 320.0) * 1.5 * min(1.0, dist * 0.02);
      // 물가 거품: 천천히 밀려왔다 빠진다
      float swell = sin(time * 0.7 + vUv.y * 0.35) * 0.18;
      float foam = (1.0 - smoothstep(0.1, 0.75, vDepth + swell + (a.x + b.y - 1.0) * 1.3)) * smoothstep(0.35, 0.65, a.y + 0.12);
      c = mix(c, vec3(0.9) * (ambient + sunColor * 0.22), foam * 0.75);
      c = mix(c, hazeColor(-v), smoothstep(fogNear, fogFar, vFogDepth));
      gl_FragColor = vec4(c, smoothstep(-0.05, 0.9, vDepth) * 0.9 + 0.1);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});
