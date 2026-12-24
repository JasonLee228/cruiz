import * as THREE from 'three';

/**
 * 안개를 톤 매핑 앞에서 섞는다. three.js 기본은 톤 매핑 뒤라, 후처리를 끈 화질 단계에서
 * 안개에 잠긴 지형과 하늘 색이 어긋나 수평선에 선이 생긴다.
 * 후처리 없이 바로 그릴 때(TONE_MAPPING)는 fogColor가 sRGB로 들어오므로 선형으로 되돌린다.
 * main.ts에서 다른 것보다 먼저 불러야 모든 재질에 적용된다.
 */
/** 해 쪽 안개. 화면 기준 해 방향과 물드는 색. 모든 재질이 같은 값을 가리키도록 Vector3가 아닌 평범한 객체로 둔다(three가 복제하지 않는다). */
export const fogSun = { x: 0, y: 0, z: -1 };
export const fogGlow = { x: 1, y: 1, z: 1 };
for (const lib of [THREE.ShaderLib.lambert, THREE.ShaderLib.standard, THREE.ShaderLib.physical]) {
  Object.assign(lib.uniforms, { fogSun: { value: fogSun }, fogGlow: { value: fogGlow } });
}
THREE.ShaderChunk.fog_pars_fragment += `
#if defined(USE_FOG) && (defined(LAMBERT) || defined(STANDARD))
  uniform vec3 fogSun; uniform vec3 fogGlow;
#endif
`;
THREE.ShaderChunk.fog_fragment = '';
THREE.ShaderChunk.opaque_fragment += `
#ifdef USE_FOG
  #ifdef TONE_MAPPING
    vec3 fogLinear = sRGBTransferEOTF(vec4(fogColor, 1.0)).rgb;
  #else
    vec3 fogLinear = fogColor;
  #endif
  #ifndef FOG_AMOUNT
    #define FOG_AMOUNT 1.0
  #endif
  #if defined(LAMBERT) || defined(STANDARD)
    fogLinear = mix(fogLinear, fogGlow, 0.85 * pow(max(dot(normalize(-vViewPosition), fogSun), 0.0), 5.0));
  #endif
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogLinear, smoothstep(fogNear, fogFar, vFogDepth) * FOG_AMOUNT);
#endif
`;
