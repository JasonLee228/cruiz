import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

/** 필름 느낌의 옅은 색보정: 채도와 대비를 조금 올리고 가장자리를 은은히 어둡게 한다. */
const GradeShader = {
  uniforms: { tDiffuse: { value: null as THREE.Texture | null } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; varying vec2 vUv;
    void main(){
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = max(mix(vec3(l), c, 1.1), 0.0);
      vec2 d = vUv - 0.5;
      c *= 1.0 - dot(d, d) * 0.32;
      gl_FragColor = vec4(c, 1.0);
    }`,
};

export interface Post {
  render(dt: number): void;
  resize(w: number, h: number): void;
  /** 밤에는 가로등·전조등이 살짝 번지게 한다 */
  setNight(n: number): void;
  /** false면 후처리 없이 바로 화면에 그린다 (저사양용) */
  enabled: boolean;
}

export function createPost(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): Post {
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.8;

  const size = renderer.getSize(new THREE.Vector2());
  const target = new THREE.WebGLRenderTarget(size.x * renderer.getPixelRatio(), size.y * renderer.getPixelRatio(), {
    type: THREE.HalfFloatType,
    samples: 4,
  });
  const composer = new EffectComposer(renderer, target);
  composer.addPass(new RenderPass(scene, camera));
  // 블룸은 절반 해상도로 계산해도 번짐이라 티가 나지 않는다
  const bloom = new UnrealBloomPass(size.clone().multiplyScalar(0.5), 0.18, 0.5, 2.0);
  composer.addPass(bloom);
  const grade = new ShaderPass(GradeShader);
  composer.addPass(grade);
  composer.addPass(new OutputPass());

  const post: Post = {
    enabled: true,
    render: (dt) => {
      if (post.enabled) composer.render(dt);
      else renderer.render(scene, camera);
    },
    resize: (w, h) => {
      composer.setPixelRatio(renderer.getPixelRatio());
      composer.setSize(w, h);
    },
    setNight: (n) => {
      bloom.strength = 0.12 + n * 0.16;
    },
  };
  return post;
}
