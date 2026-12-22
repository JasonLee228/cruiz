import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { light, setEnvironment, SKY_GLSL, skyUniforms, SUN_AZIMUTH } from './light';
import { buildMountains } from './mountains';

/** 하루 한 바퀴 (초). 4분이면 노을과 밤을 금방 만난다. */
const DAY_LENGTH = 240;

interface Mood {
  /** 하늘 사진 섞는 비율: 낮, 노을, 밤 */
  sky: [number, number, number];
  /** 안개 색 = 수평선 색 (선형 HDR) */
  fog: [number, number, number];
  sun: string;
  sunIntensity: number;
  /** 위에서 내려오는 하늘빛, 아래에서 올라오는 땅빛 */
  up: string;
  down: string;
  ambient: number;
  night: number;
}

// 시간 0 = 아침. 순서대로 보간하며 돈다.
const MOODS: Mood[] = [
  { sky: [1, 0, 0], fog: [0.74, 0.82, 0.95], sun: '#ffeed2', sunIntensity: 4.2, up: '#b9d2f2', down: '#7a7560', ambient: 3.0, night: 0 }, // 아침
  { sky: [1, 0, 0], fog: [0.74, 0.83, 0.96], sun: '#fff4e2', sunIntensity: 4.4, up: '#bcd5f5', down: '#7a7560', ambient: 3.1, night: 0 }, // 한낮
  { sky: [0, 1, 0], fog: [0.62, 0.4, 0.38], sun: '#ff9a52', sunIntensity: 3.2, up: '#a99cc8', down: '#6b5348', ambient: 2.3, night: 0.12 }, // 노을
  { sky: [0, 0.4, 0.6], fog: [0.2, 0.17, 0.25], sun: '#e88f7a', sunIntensity: 0.9, up: '#7d7fb5', down: '#3c3640', ambient: 1.3, night: 0.75 }, // 해질녘
  { sky: [0, 0, 1], fog: [0.042, 0.062, 0.1], sun: '#a9c4ff', sunIntensity: 0.55, up: '#5f7fc0', down: '#1d2230', ambient: 1.15, night: 1 }, // 밤
  { sky: [0.25, 0.25, 0.5], fog: [0.3, 0.29, 0.38], sun: '#ffc9a0', sunIntensity: 1.3, up: '#8f9cc9', down: '#4a4650', ambient: 1.6, night: 0.45 }, // 새벽
];

const dir = (azimuth: number, elevation: number) => {
  const e = THREE.MathUtils.degToRad(elevation);
  return new THREE.Vector3(Math.cos(azimuth) * Math.cos(e), Math.sin(e), Math.sin(azimuth) * Math.cos(e));
};
// 사진 속 해·달과 같은 방위. 고도는 그림자가 너무 길어지지 않게 노을과 밤만 조금 높인다.
const SUNS = [dir(SUN_AZIMUTH.day, 48), dir(SUN_AZIMUTH.sunset, 11), dir(SUN_AZIMUTH.night, 32)];

const DOME_VERTEX = 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

export class Sky {
  readonly sun = new THREE.DirectionalLight('#ffffff', 2.5);
  readonly hemi = new THREE.HemisphereLight('#ffffff', '#8fb27a', 1);
  readonly fog: THREE.Fog;
  /** 0..1, 헤드라이트 켤 정도 */
  night = 0;
  time: number;

  private mountains = buildMountains();
  private dome: THREE.Mesh;
  private mix = light.skyMix.value;
  private envScene = new THREE.Scene();
  /** 분위기마다 미리 구워 둔 반사용 환경맵과, 지금 시각에 맞게 둘을 섞은 결과 */
  private envMaps: THREE.Texture[] = [];
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private envBlend = new FullScreenQuad(new THREE.ShaderMaterial({
    uniforms: { a: { value: null }, b: { value: null }, t: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform sampler2D a; uniform sampler2D b; uniform float t; varying vec2 vUv; void main(){ gl_FragColor = mix(texture2D(a, vUv), texture2D(b, vUv), t); }',
    depthTest: false, depthWrite: false,
  }));
  private envAt = -1;
  private c = new THREE.Color();

  constructor(scene: THREE.Scene, startTime = 0.08) {
    this.time = startTime;
    this.fog = new THREE.Fog('#ffffff', 40, 730);
    scene.fog = this.fog;

    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const cam = this.sun.shadow.camera;
    cam.left = -48; cam.right = 48; cam.top = 48; cam.bottom = -48; cam.near = 1; cam.far = 300;
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.03;
    scene.add(this.sun, this.sun.target, this.hemi);

    const domeUniforms = { ...skyUniforms, haze: light.haze };
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(1300, 32, 20),
      new THREE.ShaderMaterial({
        uniforms: domeUniforms, side: THREE.BackSide, depthWrite: false, fog: false,
        vertexShader: DOME_VERTEX,
        // 수평선 가까이는 안개 색으로 이어져 지형 끝과 하늘 사이에 선이 생기지 않는다
        fragmentShader: `varying vec3 vDir; uniform vec3 haze; ${SKY_GLSL}
          void main(){
            vec3 d = normalize(vDir);
            vec3 c = mix(haze, min(skyColor(d), vec3(1.9)), smoothstep(-0.005, 0.11, d.y)); // 블룸은 등불에만: 하늘은 문턱값 아래로
            gl_FragColor = vec4(c, 1.0);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.mountains.renderOrder = 9;
    this.dome.renderOrder = 10; // 가려진 하늘은 그리지 않도록 불투명한 것 뒤에 그린다
    this.dome.frustumCulled = false;
    scene.add(this.dome, this.mountains);

    // 차 도장·유리에 비칠 주변: 같은 하늘 + 어두운 땅 + 숲 윤곽
    this.envScene.add(new THREE.Mesh(
      new THREE.SphereGeometry(10, 48, 32),
      new THREE.ShaderMaterial({
        uniforms: domeUniforms, side: THREE.BackSide,
        vertexShader: DOME_VERTEX,
        fragmentShader: `varying vec3 vDir; uniform vec3 haze; ${SKY_GLSL}
          void main(){
            vec3 d = normalize(vDir);
            float a = atan(d.z, d.x);
            // 왼쪽(-x)은 숲과 절벽이 높고 오른쪽은 바다라 낮다
            float ridge = mix(0.03, 0.2, 1.0 - smoothstep(-0.7, 0.3, d.x)) + 0.03 * sin(a * 9.0) + 0.02 * sin(a * 23.0 + 1.0);
            vec3 ground = haze * mix(vec3(0.10, 0.11, 0.07), vec3(0.23, 0.23, 0.22), 1.0 - smoothstep(-0.35, -0.02, d.y));
            vec3 s = skyColor(d);
            // 노을 사진의 해 언저리는 한계값에 잘려 연두색으로 비치므로 따뜻한 흰빛으로 되돌린다
            float l = max(s.r, s.g);
            s = mix(s, vec3(1.0, 0.84, 0.64) * min(l, 2.4), smoothstep(0.8, 1.8, l) * skyMix.y);
            gl_FragColor = vec4(mix(ground, s, smoothstep(ridge - 0.02, ridge + 0.03, d.y)), 1.0);
          }`,
      }),
    ));
  }

  /** UI 테마용: 지금이 낮 / 노을 / 밤 중 어디인지 */
  get phase(): 'day' | 'sunset' | 'night' {
    const f = this.time * MOODS.length;
    if (f >= 2 && f < 4) return 'sunset';
    if (f >= 4 && f < 5.5) return 'night';
    return 'day';
  }

  setPhase(phase: 'day' | 'sunset' | 'night'): void {
    this.time = { day: 0.1, sunset: 0.34, night: 0.69 }[phase];
  }

  /** 분위기마다 환경맵을 하나씩 굽는다. 무거우므로 출발 전에 한 번만 한다. */
  private bakeEnvironments(renderer: THREE.WebGLRenderer): void {
    const pmrem = new THREE.PMREMGenerator(renderer);
    const mix = this.mix.clone(), haze = light.haze.value.clone();
    this.envMaps = MOODS.map((m) => {
      this.mix.set(...m.sky);
      light.haze.value.setRGB(...m.fog);
      return pmrem.fromScene(this.envScene, 0, 0.1, 20).texture;
    });
    this.mix.copy(mix);
    light.haze.value.copy(haze);
    pmrem.dispose();
    const { width, height } = this.envMaps[0].image as { width: number; height: number };
    this.envTarget = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, depthBuffer: false });
    this.envTarget.texture.mapping = THREE.CubeUVReflectionMapping;
    setEnvironment(this.envTarget.texture);
  }

  /** 반사용 환경맵을 지금 시각에 맞춘다. 구워 둔 두 장을 섞기만 해서 달리는 중에도 가볍다. */
  updateEnvironment(renderer: THREE.WebGLRenderer): void {
    if (!this.envTarget) this.bakeEnvironments(renderer);
    const { i, t } = this.moodAt();
    if (Math.abs(i + t - this.envAt) < 0.01) return;
    this.envAt = i + t;
    const u = (this.envBlend.material as THREE.ShaderMaterial).uniforms;
    u.a.value = this.envMaps[i];
    u.b.value = this.envMaps[(i + 1) % MOODS.length];
    u.t.value = t;
    renderer.setRenderTarget(this.envTarget);
    this.envBlend.render(renderer);
    renderer.setRenderTarget(null);
  }

  /** 지금 분위기(i)에서 다음 분위기로 넘어간 정도(t) */
  private moodAt(): { i: number; t: number } {
    const f = this.time * MOODS.length;
    const i = Math.floor(f) % MOODS.length;
    return { i, t: THREE.MathUtils.smoothstep(f - Math.floor(f), 0, 1) };
  }

  update(dt: number, focus: THREE.Vector3): void {
    this.time = (this.time + dt / DAY_LENGTH) % 1;
    light.time.value = (light.time.value + dt) % 1000;
    const { i, t } = this.moodAt();
    const a = MOODS[i];
    const b = MOODS[(i + 1) % MOODS.length];
    const mix = (x: number, y: number) => THREE.MathUtils.lerp(x, y, t);

    this.mix.set(mix(a.sky[0], b.sky[0]), mix(a.sky[1], b.sky[1]), mix(a.sky[2], b.sky[2]));
    this.fog.color.setRGB(mix(a.fog[0], b.fog[0]), mix(a.fog[1], b.fog[1]), mix(a.fog[2], b.fog[2]));
    light.haze.value.copy(this.fog.color);
    this.sun.color.set(a.sun).lerp(this.c.set(b.sun), t);
    this.sun.intensity = mix(a.sunIntensity, b.sunIntensity);
    this.hemi.color.set(a.up).lerp(this.c.set(b.up), t);
    this.hemi.groundColor.set(a.down).lerp(this.c.set(b.down), t);
    this.hemi.intensity = mix(a.ambient, b.ambient);
    this.night = mix(a.night, b.night);
    light.night.value = this.night;
    light.sunColor.value.copy(this.sun.color).multiplyScalar(this.sun.intensity);

    // 해(달)는 하늘 사진 속 위치에서 비춘다. 그림자는 차 주변에만 드리운다.
    const d = light.sunDir.value.set(0, 0, 0);
    SUNS.forEach((s, i) => d.addScaledVector(s, this.mix.getComponent(i)));
    d.normalize();
    // 그림자 범위를 앞쪽으로 밀고 texel 단위로 옮겨, 달릴 때 그림자 가장자리가 떨리지 않게 한다
    const step = 96 / this.sun.shadow.mapSize.x * 16;
    const target = this.sun.target.position;
    target.set(Math.round(focus.x / step) * step, Math.round(focus.y / step) * step, Math.round((focus.z - 22) / step) * step);
    this.sun.position.copy(target).addScaledVector(d, 150);

    // 먼 배경은 차를 따라다녀 끝없이 멀리 있는 것처럼 보인다.
    this.dome.position.set(focus.x, focus.y, focus.z);
    this.mountains.position.set(focus.x, focus.y, focus.z);
  }
}
