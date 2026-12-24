import * as THREE from 'three';
import { light, reflect } from './light';

/**
 * 도시고속도로 옆 건물. 상자 하나가 면 다섯 개뿐이고, 창문·층·불빛은 셰이더가 벽 좌표(미터)로 그린다.
 * 창을 하나하나 도형으로 만드는 buildings.ts와 달리 고층 건물이 수십 채여도 가볍다.
 */
export const CONCRETE = 0, GLASS = 1, FLAT = 2, OFFICE = 3, LIGHT = 4;

export const facadeMaterial = reflect(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 }));
facadeMaterial.onBeforeCompile = (s) => {
  s.uniforms.nightAmount = light.night;
  s.vertexShader = `attribute vec2 kind; varying vec2 vWall; flat varying vec2 vKind;\n${s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvWall = uv; vKind = kind;')}`;
  s.fragmentShader = `varying vec2 vWall; flat varying vec2 vKind; uniform float nightAmount;
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    // 0..1 칸 안에서 a~b 사이면 1. w = 화소 폭
    float slot(float f, float a, float b, float w){ return smoothstep(a - w, a + w, f) * (1.0 - smoothstep(b - w, b + w, f)); }
    \n${s.fragmentShader
    .replace('#include <color_fragment>', `#include <color_fragment>
      float type = floor(vKind.x + 0.5);
      bool glassy = type == ${GLASS}.0, flat_ = type == ${FLAT}.0, office = type == ${OFFICE}.0;
      // 창 한 칸의 크기 (가로, 층 높이)와 그 안에서 유리가 차지하는 자리
      vec2 cell = glassy ? vec2(1.6, 4.0) : flat_ ? vec2(4.2, 2.9) : vec2(3.0, 3.7);
      vec4 pane = glassy ? vec4(0.03, 0.97, 0.2, 0.99) : flat_ ? vec4(0.1, 0.9, 0.3, 0.86) : vec4(0.12, 0.88, 0.26, 0.82);
      // 같은 종류라도 건물마다 창 크기가 다르고, 사무실 절반은 옆으로 길게 이어진 띠창이다
      float seed = vKind.y;
      cell *= vec2(0.8 + 0.45 * fract(seed * 7.3), 0.94 + 0.14 * fract(seed * 3.7));
      bool ribbon = office && seed > 0.5;
      if (ribbon) pane.xy = vec2(0.02, 0.98);
      if (office && !ribbon) cell.x *= 0.62;
      vec2 g = vWall / cell, id = floor(g), f = fract(g);
      vec2 w = fwidth(g);
      // 창 한 칸이 화소보다 작아지면 평균값으로 바꿔 멀리서 자글거리지 않는다
      float blur = smoothstep(0.25, 0.7, max(w.x, w.y));
      float mean = (pane.y - pane.x) * (pane.w - pane.z);
      float window_ = glassy || flat_ || office ? mix(slot(f.x, pane.x, pane.y, w.x * 0.6) * slot(f.y, pane.z, pane.w, w.y * 0.6), mean, blur) : 0.0;
      float pick = hash(id + vKind.y * 91.7);
      // 아파트: 창틀과 난간, 옥상 가까이까지 이어지는 층 사이 줄눈
      float frame = flat_ ? (1.0 - blur) * window_ * (1.0 - smoothstep(0.012, 0.012 + w.x, abs(f.x - 0.5))) : 0.0;
      window_ *= 1.0 - frame;
      float rail_ = flat_ ? slot(f.y, 0.28, 0.44, w.y) * slot(f.x, 0.08, 0.92, w.x) * (1.0 - blur) : 0.0;
      // 벽 얼룩과 빗물 자국
      float grime = 0.9 + 0.1 * sin(vWall.x * 0.9 + seed * 40.0) * sin(vWall.y * 0.13 + vWall.x * 0.21);
      // 층 사이 줄눈과 콘크리트 이음매
      vec2 seam = abs(fract(type == ${CONCRETE}.0 ? vWall / vec2(5.0, 40.0) : vec2(0.5, g.y)) - 0.5);
      grime *= 1.0 - 0.3 * (1.0 - blur) * smoothstep(0.485 - w.y, 0.49, max(seam.x, seam.y));
      if (type == ${CONCRETE}.0) grime *= 0.72;
      // 창 위쪽은 벽 두께만큼 그늘지고 창턱은 밝다
      float reveal = glassy ? 0.0 : (1.0 - blur) * smoothstep(pane.w - 0.13, pane.w - 0.02, f.y);
      grime *= 1.0 + (glassy ? 0.0 : 0.18) * (1.0 - blur) * slot(f.y, pane.z - 0.07, pane.z, w.y);
      float low = mix(0.5, 1.0, smoothstep(0.0, 16.0, vWall.y));
      vec3 wall_ = diffuseColor.rgb * grime * low;
      if (glassy) wall_ *= 0.55;
      vec3 pane_ = glassy ? mix(vec3(0.34, 0.45, 0.5), diffuseColor.rgb, 0.4) : vec3(0.16, 0.2, 0.23) * (0.55 + pick * 0.8);
      // 커튼이나 블라인드를 내린 창
      if (!glassy && pick < 0.3) pane_ = mix(pane_, vec3(0.34, 0.33, 0.3), (1.0 - blur) * step(1.0 - pick * 2.6, (f.y - pane.z) / (pane.w - pane.z)));
      pane_ *= 1.0 - reveal * 0.75;
      diffuseColor.rgb = mix(wall_, pane_, window_);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.34, 0.37, 0.38), rail_ * 0.55);
      // 밤: 드문드문 켜진 방. 사무실은 층째로 켜지기도 한다
      float busy = office || glassy ? 0.24 + 0.4 * step(0.62, hash(vec2(id.y, vKind.y * 57.0))) : 0.4;
      float on = mix(step(1.0 - busy, pick), busy, blur);
      float tone = hash(id.yx + vKind.y * 13.0);
      vec3 lamp = office || glassy ? mix(vec3(0.75, 0.88, 1.0), vec3(1.0, 0.86, 0.62), tone) : mix(vec3(1.0, 0.68, 0.36), vec3(1.0, 0.87, 0.66), tone);
      vec3 glow = lamp * window_ * on * (0.3 + 0.7 * tone) * (0.55 + 0.45 * (f.y - pane.z) / (pane.w - pane.z)) * (1.0 - reveal * 0.6) * nightAmount * 0.95;
      // 거리의 불빛이 아래층 벽을 따뜻하게 물들인다
      if (type != ${LIGHT}.0) glow += wall_ * vec3(1.0, 0.62, 0.32) * nightAmount * 1.5 * exp(-vWall.y * 0.055);
      if (type == ${LIGHT}.0) glow = vColor.rgb * (0.12 + nightAmount * 2.4);`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, glassy ? 0.07 : 0.16, window_ * (1.0 - rail_));')
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = glassy ? window_ * 0.9 : window_ * 0.65;')
    .replace('#include <normal_fragment_maps>', `
      // 유리판마다 아주 조금씩 기울어 비친 하늘이 판마다 어긋난다
      if (glassy) normal = normalize(normal + (vec3(pick, hash(id + 7.3), hash(id + 3.1)) - 0.5) * 0.035 * (1.0 - blur));`)
    .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += glow;')}`;
};

/** 상자를 모아 메쉬 하나로 만든다. 좌표는 월드 기준. */
export class Blocks {
  private pos: number[] = [];
  private nor: number[] = [];
  private uv: number[] = [];
  private col: number[] = [];
  private kind: number[] = [];
  private index: number[] = [];

  /** y는 바닥. foot은 벽 그림이 시작하는 높이(건물 위에 얹은 상자가 바닥 그늘을 받지 않게). bottom = 아랫면도 만든다 */
  box(x: number, y: number, z: number, w: number, h: number, d: number, rot: number, type: number, color: THREE.Color, seed = 0, foot = 0, bottom = false): void {
    const c = Math.cos(rot), s = Math.sin(rot);
    const face = (a: number[], b: number[], ny: number, n: number[], type_: number, ys: number[], len: number) => {
      const o = this.pos.length / 3;
      const corners = [[a, ys[0]], [b, ys[0]], [b, ys[1]], [a, ys[1]]] as [number[], number][];
      corners.forEach(([[lx, lz], ly], i) => {
        this.pos.push(x + c * lx + s * lz, y + ly, z - s * lx + c * lz);
        this.nor.push(c * n[0] + s * n[1], ny, -s * n[0] + c * n[1]);
        this.uv.push(i === 1 || i === 2 ? len : 0, foot + ly);
        this.col.push(color.r, color.g, color.b);
        this.kind.push(type_, seed);
      });
      this.index.push(o, o + 1, o + 2, o, o + 2, o + 3);
    };
    const W = w / 2, D = d / 2;
    face([-W, D], [W, D], 0, [0, 1], type, [0, h], w);
    face([W, D], [W, -D], 0, [1, 0], type, [0, h], d);
    face([W, -D], [-W, -D], 0, [0, -1], type, [0, h], w);
    face([-W, -D], [-W, D], 0, [-1, 0], type, [0, h], d);
    const flatType = type === LIGHT ? LIGHT : CONCRETE;
    const cap = (ly: number, ny: number, order: number[][]) => {
      const o = this.pos.length / 3;
      for (const [lx, lz] of order) {
        this.pos.push(x + c * lx + s * lz, y + ly, z - s * lx + c * lz);
        this.nor.push(0, ny, 0);
        this.uv.push(lx, 30);
        this.col.push(color.r, color.g, color.b);
        this.kind.push(flatType, seed);
      }
      this.index.push(o, o + 1, o + 2, o, o + 2, o + 3);
    };
    cap(h, 1, [[-W, D], [W, D], [W, -D], [-W, -D]]);
    if (bottom) cap(0, -1, [[-W, -D], [W, -D], [W, D], [-W, D]]);
  }

  build(): THREE.Mesh | null {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    const set = (name: string, data: number[], size: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
    set('position', this.pos, 3);
    set('normal', this.nor, 3);
    set('uv', this.uv, 2);
    set('color', this.col, 3);
    set('kind', this.kind, 2);
    g.setIndex(this.index);
    return new THREE.Mesh(g, facadeMaterial);
  }
}
