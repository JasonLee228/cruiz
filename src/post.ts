import * as THREE from 'three';
import { light } from './world/light';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/** 색보정: 그늘은 차갑게, 밝은 곳은 따뜻하게 나눠 물들이고 대비를 올린다. 톤매핑까지 한 번에 끝낸다. */
const VERTEX = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const FRAGMENT = `
  uniform sampler2D tScene; uniform sampler2D tBloom; uniform sampler2D tShafts; uniform float bloom; uniform vec3 shaftColor; uniform vec3 mood; varying vec2 vUv;
  void main(){
    vec3 c = texture2D(tScene, vUv).rgb;
    #ifndef COPY
      if (bloom > 0.0) c += texture2D(tBloom, vUv).rgb;
      if (shaftColor.r > 0.0) c += texture2D(tShafts, vUv).r * shaftColor;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = max(mix(vec3(l), c, 1.14), 0.0);
      vec3 low = mood.x * vec3(0.93, 1.0, 1.08) + mood.y * vec3(0.95, 0.94, 1.14) + mood.z * vec3(0.9, 1.0, 1.14);
      vec3 high = mood.x * vec3(1.05, 1.0, 0.94) + mood.y * vec3(1.07, 1.0, 0.92) + mood.z * vec3(1.03, 1.0, 0.98);
      c *= mix(low, high, smoothstep(0.02, 0.7, l));
      c = pow(c / 0.2, vec3(1.07)) * 0.2;
      vec2 d = vUv - 0.5;
      c *= 1.0 - dot(d, d) * 0.32;
    #endif
    gl_FragColor = vec4(c, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

/** 해에서 뻗는 빛줄기. 밝은 하늘을 해 쪽으로 훑어 모은다. 나무와 능선이 하늘을 가리면 줄기가 갈라진다. */
const SHAFTS = `
  uniform sampler2D tScene; uniform vec2 sun; uniform float aspect; varying vec2 vUv;
  void main(){
    vec2 stepv = (sun - vUv) * 0.85 / 20.0;
    vec2 p = vUv + stepv * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float sum = 0.0, w = 1.0;
    for (int i = 0; i < 20; i++) {
      vec3 c = texture2D(tScene, p).rgb;
      sum += clamp(dot(c, vec3(0.4, 0.4, 0.2)) - 0.55, 0.0, 1.0) * w;
      w *= 0.94; p += stepv;
    }
    vec2 d = (vUv - sun) * vec2(aspect, 1.0);
    gl_FragColor = vec4(sum / 11.8 * exp(-dot(d, d) * 1.6), 0.0, 0.0, 1.0);
  }`;

export interface Post {
  render(): void;
  /** object에 쓰인 셰이더를 만들기 시작한다. 여러 개가 동시에 만들어지고, 다 되면 끝난다. */
  compile(object: THREE.Object3D): Promise<unknown>;
  /** 블룸처럼 나중에야 쓰는 후처리 셰이더를 미리 만든다 */
  compileEffects(): Promise<unknown>;
  /** 화면에 내보내지 않고 그려 본다. 셰이더와 텍스처를 그래픽 칩에 올리는 것이 목적이라 화소는 하나만 칠한다. */
  rehearse(): void;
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
  const shaftTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, format: THREE.RedFormat, depthBuffer: false });
  const uniforms = { tScene: { value: target.texture }, tBloom: { value: bloom.renderTargetsHorizontal[0].texture }, bloom: { value: 0 },
    tShafts: { value: shaftTarget.texture }, shaftColor: { value: new THREE.Color(0, 0, 0) }, mood: light.skyMix };
  const sun = { value: new THREE.Vector2() }, aspect = { value: 1 };
  const at = new THREE.Vector3(), ahead = new THREE.Vector3();
  const material = (defines: Record<string, string>) =>
    new THREE.ShaderMaterial({ uniforms, defines, vertexShader: VERTEX, fragmentShader: FRAGMENT, depthTest: false, depthWrite: false });
  const copy = new FullScreenQuad(material({ COPY: '' }));
  const shafts = new FullScreenQuad(new THREE.ShaderMaterial({ uniforms: { tScene: uniforms.tScene, sun, aspect }, vertexShader: VERTEX, fragmentShader: SHAFTS, depthTest: false, depthWrite: false }));
  /** 해가 화면 안이나 바로 곁에 있을 때만 빛줄기를 그린다. 세기를 돌려준다. */
  const drawShafts = (): number => {
    const facing = camera.getWorldDirection(ahead).dot(light.sunDir.value);
    if (facing < 0.3 || light.night.value > 0.7) return 0;
    at.setFromMatrixPosition(camera.matrixWorld).addScaledVector(light.sunDir.value, 1000).project(camera);
    const amount = (1 - THREE.MathUtils.smoothstep(Math.max(Math.abs(at.x), Math.abs(at.y)), 1, 1.7)) * THREE.MathUtils.smoothstep(facing, 0.3, 0.6) * (1 - light.night.value / 0.7);
    if (amount <= 0.01) return 0;
    sun.value.set(at.x * 0.5 + 0.5, at.y * 0.5 + 0.5);
    renderer.setRenderTarget(shaftTarget);
    shafts.render(renderer);
    return amount;
  };
  const final = new FullScreenQuad(material({}));

  return {
    compile: (object) => {
      renderer.setRenderTarget(target); // 셰이더는 그릴 곳의 색 공간에 따라 다르다
      const done = renderer.compileAsync(object, camera, scene);
      renderer.setRenderTarget(null);
      return done;
    },
    compileEffects: () => {
      const used = [copy.material, shafts.material, bloom.materialHighPassFilter, ...bloom.separableBlurMaterials, bloom.compositeMaterial] as THREE.Material[];
      const quad = new THREE.PlaneGeometry(2, 2).deleteAttribute('normal'); // 후처리가 쓰는 판과 속성이 같아야 같은 셰이더가 된다
      const quads = new THREE.Group().add(...used.map((m) => new THREE.Mesh(quad, m)));
      renderer.setRenderTarget(half);
      const done = renderer.compileAsync(quads, camera);
      renderer.setRenderTarget(null);
      return done;
    },
    rehearse: () => {
      target.scissor.set(0, 0, 1, 1);
      target.scissorTest = true;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      target.scissorTest = false;
    },
    render: () => {
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      if (bloom.strength > 0) {
        renderer.setRenderTarget(half);
        copy.render(renderer);
        bloom.render(renderer, half, half, 0, false);
      }
      uniforms.shaftColor.value.copy(light.sunColor.value).multiplyScalar(0.11 * drawShafts());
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
      shaftTarget.setSize(Math.ceil(size.x / 4), Math.ceil(size.y / 4));
      aspect.value = size.x / size.y;
      bloom.setSize(half.width, half.height);
    },
    setNight: (n) => {
      // 번질 만큼 밝은 것은 등불뿐이라 낮에는 건너뛴다
      bloom.strength = 0.28 * THREE.MathUtils.smoothstep(n, 0, 0.6);
    },
  };
}
