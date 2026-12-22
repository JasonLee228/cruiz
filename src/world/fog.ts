import * as THREE from 'three';

/**
 * 안개를 톤 매핑 앞에서 섞는다. three.js 기본은 톤 매핑 뒤라, 후처리를 끈 화질 단계에서
 * 안개에 잠긴 지형과 하늘 색이 어긋나 수평선에 선이 생긴다.
 * 후처리 없이 바로 그릴 때(TONE_MAPPING)는 fogColor가 sRGB로 들어오므로 선형으로 되돌린다.
 * main.ts에서 다른 것보다 먼저 불러야 모든 재질에 적용된다.
 */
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
  gl_FragColor.rgb = mix(gl_FragColor.rgb, fogLinear, smoothstep(fogNear, fogFar, vFogDepth) * FOG_AMOUNT);
#endif
`;
