import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/** 필름 느낌의 옅은 색보정: 채도와 대비를 조금 올리고 가장자리를 은은히 어둡게 한다. 톤매핑까지 한 번에 끝낸다. */
const VERTEX = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FRAGMENT = `
  uniform sampler2D tScene; uniform sampler2D tBloom; uniform float bloom; varying vec2 vUv;
  void main(){
    vec3 c = texture2D(tScene, vUv).rgb;
    #ifndef COPY
      if (bloom > 0.0) c += texture2D(tBloom, vUv).rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = max(mix(vec3(l), c, 1.1), 0.0);
      vec2 d = vUv - 0.5;
      c *= 1.0 - dot(d, d) * 0.32;
    #endif
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

export interface Post {
  render(): void;
  /** samples = 가장자리를 다듬는 MSAA 단계 */
  resize(samples: number): void;
  /** 밤에는 가로등·전조등이 살짝 번지게 한다 */
  setNight(n: number): void;
}

/**
 * 장면을 MSAA 버퍼에 한 번 그리고, 마지막 한 패스에서 블룸·색보정·톤매핑을 모두 입혀 화면에 옮긴다.
 * 내장 그래픽은 큰 버퍼를 옮길 때마다 느려지므로 EffectComposer처럼 전체 화면을 여러 번 거치지 않는다.
 */
export function createPost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Post {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.8;

  // R11G11B10은 화소당 4바이트로 HalfFloat의 절반이다. 못 쓰는 기기에서만 HalfFloat로 그린다
  const small = renderer.extensions.has('EXT_color_buffer_float');
  const target = new THREE.WebGLRenderTarget(1, 1, {
    type: small ? THREE.UnsignedInt101111Type : THREE.HalfFloatType, format: small ? THREE.RGBFormat : THREE.RGBAFormat,
    samples: 4, resolveDepthBuffer: false,
  });
  // 블룸 입력. 번짐이라 절반 해상도로 계산해도 티가 나지 않는다
  const half = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0, 0.5, 2.0);
  bloom.blendMaterial.visible = false; // 결과를 half에 다시 더하지 않는다. 마지막 패스에서 더한다
  const uniforms = { tScene: { value: target.texture }, tBloom: { value: bloom.renderTargetsHorizontal[0].texture }, bloom: { value: 0 } };
  const material = (defines: Record<string, string>) =>
    new THREE.ShaderMaterial({ uniforms, defines, vertexShader: VERTEX, fragmentShader: FRAGMENT, depthTest: false, depthWrite: false });
  const copy = new FullScreenQuad(material({ COPY: '' }));
  const final = new FullScreenQuad(material({}));

  return {
    render: () => {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      if (bloom.strength > 0) {
        renderer.setRenderTarget(half);
        copy.render(renderer);
        bloom.render(renderer, half, half, 0, false);
      }
      uniforms.bloom.value = bloom.strength;
      renderer.setRenderTarget(null);
      final.render(renderer);
    },
    resize: (samples) => {
      const size = renderer.getDrawingBufferSize(new THREE.Vector2());
      if (target.samples !== samples) {
        target.samples = samples;
        target.dispose();
      }
      target.setSize(size.x, size.y);
      half.setSize(Math.ceil(size.x / 2), Math.ceil(size.y / 2));
      bloom.setSize(half.width, half.height);
    },
    setNight: (n) => {
      // 번질 만큼 밝은 것은 등불뿐이라 낮에는 건너뛴다
      bloom.strength = 0.28 * THREE.MathUtils.smoothstep(n, 0, 0.6);
    },
  };
}
