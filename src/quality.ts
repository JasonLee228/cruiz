import * as THREE from 'three';
import type { Post } from './post';

/**
 * 화질 단계. 계속 느릴 때만 한 단계씩 낮춘다 (다시 올리지는 않아 깜빡임이 없다).
 *  - high: 픽셀 비율 최대 1.5, MSAA 4, 그림자 2048
 *  - medium: 해상도는 그대로 두고 그림자와 MSAA만 줄인다. 달리는 중에 바뀌어도 거의 티가 나지 않는다
 *  - low: 아주 느린 기기용. 픽셀 비율 0.75
 * 낮춘 단계는 이 탭에서만 기억한다. 잠깐 느렸던 일로 다음 방문까지 흐려지지 않는다.
 */
const LEVELS = ['high', 'medium', 'low'] as const;
type Level = (typeof LEVELS)[number];
const SETTINGS: Record<Level, { ratio: number; samples: number; shadow: number }> = {
  high: { ratio: 1.5, samples: 4, shadow: 2048 },
  medium: { ratio: 1.5, samples: 2, shadow: 1024 },
  low: { ratio: 0.75, samples: 2, shadow: 512 },
};
/** 이보다 느린 상태가 이어지면 다음 단계로 낮춘다. 흐려지는 low는 정말 느릴 때만. */
const TOO_SLOW: Record<Level, number> = { high: 45, medium: 30, low: 0 };
const WINDOW = 180; // 프레임
const KEY = 'cruiz.quality';

function load(): Level {
  const param = new URLSearchParams(location.search).get('quality');
  if (param && (LEVELS as readonly string[]).includes(param)) return param as Level;
  try {
    const saved = sessionStorage.getItem(KEY);
    if (saved && (LEVELS as readonly string[]).includes(saved)) return saved as Level;
  } catch { /* 저장소를 못 쓰면 기본값 */ }
  return 'high';
}

export class Quality {
  level: Level = load();
  private times: number[] = [];
  private slowWindows = 0;

  constructor(private renderer: THREE.WebGLRenderer, private post: Post, private sun: THREE.DirectionalLight) {
    this.resize();
  }

  /** 창 크기나 화질 단계가 바뀌면 그림 크기를 다시 맞춘다. */
  resize(): void {
    const { ratio, samples, shadow } = SETTINGS[this.level];
    const dpr = Math.min(window.devicePixelRatio || 1, ratio);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    // 화소가 촘촘한 화면은 MSAA 2로도 가장자리가 매끈하다. 내장 그래픽에서는 이 버퍼가 가장 큰 짐이다
    this.post.resize(dpr >= 1.25 ? Math.min(samples, 2) : samples);
    if (this.sun.shadow.mapSize.x !== shadow) {
      this.sun.shadow.mapSize.set(shadow, shadow);
      this.sun.shadow.map?.dispose();
      this.sun.shadow.map = null;
    }
  }

  /**
   * 매 프레임 호출. 평균이 아니라 중간값을 보므로 순간적인 끊김에는 반응하지 않고,
   * 180프레임씩 두 번 연속 느릴 때만 낮춘다.
   */
  update(dt: number): void {
    this.times.push(dt);
    if (this.times.length < WINDOW) return;
    const median = this.times.sort((a, b) => a - b)[WINDOW / 2];
    this.times = [];
    this.slowWindows = median > 1 / TOO_SLOW[this.level] ? this.slowWindows + 1 : 0;
    if (this.slowWindows < 2) return;
    this.slowWindows = 0;
    this.level = LEVELS[LEVELS.indexOf(this.level) + 1];
    this.resize();
    try { sessionStorage.setItem(KEY, this.level); } catch { /* 무시 */ }
  }
}
