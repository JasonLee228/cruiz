// 주행 소리: 엔진은 실제 녹음, 바람·노면과 멀리 파도는 Web Audio로 만든다.
// 브라우저는 사용자가 누르기 전에는 소리를 막으므로, 첫 클릭·터치·키 입력에서 켠다.

import type { CarId, CarSpec } from './car/models';
import { DRIVETRAINS } from './car/gearbox';
import engineLoops from './engineLoops.json';

const KEY = 'cruiz.sound';

/** 반복음 하나: [녹음된 회전수, 파일 안 시작(s), 길이(s)] */
type Loop = [rpm: number, start: number, length: number];
/** 엔진음은 CC0 실제 녹음을 회전수별 반복음으로 가공한 것 (scripts/engine-loops.py, public/assets/CREDITS.md) */
const LOOPS = engineLoops as unknown as Record<CarId, Loop[]>;

/** 차종별 음량, 그리고 가속 페달을 뗐을 때와 끝까지 밟았을 때의 밝기(저역 통과 Hz) */
const TONE: Record<CarId, { gain: number; closed: number; open: number }> = {
  classic: { gain: 0.8, closed: 900, open: 6000 },
  hatch: { gain: 0.75, closed: 1300, open: 15000 },
  sports: { gain: 1, closed: 1500, open: 16000 },
  suv: { gain: 0.85, closed: 700, open: 6000 },
  van: { gain: 0.75, closed: 900, open: 5000 },
};

/** 재생 중인 엔진 하나. 모든 반복음이 함께 돌고, 지금 회전수에 가까운 둘만 들린다. */
interface Engine {
  id: CarId;
  sources: AudioBufferSourceNode[];
  gains: GainNode[];
  filter: BiquadFilterNode;
  out: GainNode;
}
const VOLUME = 0.5;

function noiseBuffer(ctx: AudioContext, seconds: number, brown: boolean): AudioBuffer {
  const buf = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < data.length; i++) {
    const white = Math.random() * 2 - 1;
    if (brown) {
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.5;
    } else {
      data[i] = white;
    }
  }
  return buf;
}

export class Sound {
  enabled: boolean;
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private engine: Engine | null = null;
  private car: CarId = 'classic';
  private files = new Map<CarId, Promise<ArrayBuffer>>();
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  private waveGain!: GainNode;
  private nextUpdate = 0;

  constructor() {
    let saved: string | null = null;
    try { saved = localStorage.getItem(KEY); } catch { /* 무시 */ }
    this.enabled = saved !== '0';
    const unlock = (): void => {
      if (this.enabled) this.resume();
    };
    // capture 단계에서 받아야 다른 핸들러가 막아도 제스처 안에서 열린다.
    for (const type of ['pointerdown', 'touchend', 'keydown'] as const) window.addEventListener(type, unlock, { capture: true });
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) void this.ctx.suspend();
      else if (this.enabled) void this.ctx.resume();
    });
  }

  setEnabled(on: boolean): void {
    this.enabled = on;
    try { localStorage.setItem(KEY, on ? '1' : '0'); } catch { /* 무시 */ }
    if (on) this.resume();
    else if (this.ctx) {
      this.master.gain.setTargetAtTime(0, this.ctx.currentTime, 0.05);
      const ctx = this.ctx;
      setTimeout(() => { if (!this.enabled) void ctx.suspend(); }, 300);
    }
  }

  /** 반드시 사용자 입력 핸들러 안에서 불러야 한다 (iOS Safari 오디오 잠금). */
  private resume(): void {
    if (!this.ctx) this.build();
    const ctx = this.ctx!;
    if (ctx.state !== 'running') void ctx.resume();
    this.master.gain.setTargetAtTime(VOLUME, ctx.currentTime, 0.3);
  }

  private build(): void {
    // iOS: 'playback'으로 두면 무음 스위치가 켜져 있어도 들린다 (Safari 16.4+).
    const session = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (session) {
      try { session.type = 'playback'; } catch { /* 무시 */ }
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 0;
    this.master.connect(ctx.destination);

    void this.startEngine();

    // 바람·노면: 갈색 잡음을 속도에 따라 크게, 밝게.
    const wind = ctx.createBufferSource();
    wind.buffer = noiseBuffer(ctx, 3, true);
    wind.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 400;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    wind.connect(this.windFilter).connect(this.windGain).connect(this.master);
    wind.start();

    // 파도: 어두운 잡음을 아주 느린 LFO로 밀려왔다 빠지게.
    const sea = ctx.createBufferSource();
    sea.buffer = noiseBuffer(ctx, 4, false);
    sea.loop = true;
    const seaFilter = ctx.createBiquadFilter();
    seaFilter.type = 'lowpass';
    seaFilter.frequency.value = 500;
    this.waveGain = ctx.createGain();
    this.waveGain.gain.value = 0.04;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoDepth = ctx.createGain();
    lfoDepth.gain.value = 0.03;
    lfo.connect(lfoDepth).connect(this.waveGain.gain);
    lfo.start();
    sea.connect(seaFilter).connect(this.waveGain).connect(this.master);
    sea.start();
  }

  /** 차종이 바뀌면 그 차의 엔진 소리를 받아 두고, 소리가 켜져 있으면 바로 바꾼다. */
  setCar(spec: CarSpec): void {
    this.car = spec.id;
    void this.file(spec.id).catch(() => { /* 재생할 때 다시 받는다 */ });
    if (this.ctx) void this.startEngine();
  }

  private file(id: CarId): Promise<ArrayBuffer> {
    let f = this.files.get(id);
    if (!f) {
      f = fetch(`${import.meta.env.BASE_URL}assets/engine/${id}.mp3`).then((r) => {
        if (!r.ok) throw new Error(`${r.status} ${r.url}`);
        return r.arrayBuffer();
      });
      f.catch(() => this.files.delete(id));
      this.files.set(id, f);
    }
    return f;
  }

  private async startEngine(): Promise<void> {
    const ctx = this.ctx!;
    const id = this.car;
    let buffer: AudioBuffer;
    try {
      buffer = await ctx.decodeAudioData((await this.file(id)).slice(0)); // decodeAudioData가 원본을 비우므로 복사본을 준다
    } catch (e) {
      console.warn('엔진 소리를 불러오지 못했어요', e);
      return;
    }
    if (this.car !== id || this.engine?.id === id) return;
    this.stopEngine();
    const out = ctx.createGain();
    out.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = TONE[id].closed;
    filter.Q.value = 0.5;
    filter.connect(out).connect(this.master);
    const engine: Engine = { id, sources: [], gains: [], filter, out };
    // 함께 시작하고 늘 같은 회전수로 돌기 때문에 폭발 박자가 어긋나지 않는다.
    const at = ctx.currentTime + 0.05;
    for (const [rpm, start, length] of LOOPS[id]) {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.loopStart = start;
      src.loopEnd = start + length;
      src.playbackRate.value = DRIVETRAINS[id].idle / rpm;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(gain).connect(filter);
      src.start(at, start);
      engine.sources.push(src);
      engine.gains.push(gain);
    }
    this.engine = engine;
  }

  private stopEngine(): void {
    const old = this.engine;
    if (!old) return;
    this.engine = null;
    const t = this.ctx!.currentTime;
    old.out.gain.setTargetAtTime(0, t, 0.05);
    for (const src of old.sources) src.stop(t + 0.4);
    old.sources[0].onended = () => old.out.disconnect();
  }

  /** 매 프레임 불러도 된다. 실제 갱신은 0.03초마다 한다. */
  update(speed: number, rpm: number, load: number, night: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.enabled || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    if (t < this.nextUpdate) return;
    this.nextUpdate = t + 0.03;
    if (this.engine) this.updateEngine(this.engine, t, rpm, load);
    const s = Math.min(speed / 33, 1.2);
    this.windGain.gain.setTargetAtTime(s * s * 0.35, t, 0.3);
    this.windFilter.frequency.setTargetAtTime(250 + s * 900, t, 0.3);
    // 밤에는 파도를 조금 더 또렷하게 (주변이 조용해진 느낌).
    this.waveGain.gain.setTargetAtTime(0.04 + night * 0.02, t, 1);
  }

  private updateEngine(e: Engine, t: number, rpm: number, load: number): void {
    const loops = LOOPS[e.id];
    const tone = TONE[e.id];
    // 실제 엔진처럼 회전수가 아주 조금씩 흔들린다. 일정하게 달려도 기계음처럼 굳지 않는다.
    const r = rpm * (1 + 0.003 * Math.sin(t * 2.3) + 0.002 * Math.sin(t * 5.9));
    loops.forEach(([base], i) => {
      e.sources[i].playbackRate.setTargetAtTime(r / base, t, 0.03);
      const below = loops[i - 1]?.[0];
      const above = loops[i + 1]?.[0];
      let g = 1;
      if (r < base && below) g = Math.max(0, Math.log(r / below) / Math.log(base / below));
      else if (r > base && above) g = Math.max(0, Math.log(above / r) / Math.log(above / base));
      e.gains[i].gain.setTargetAtTime(g, t, 0.03);
    });
    const rev = rpm / DRIVETRAINS[e.id].redline;
    e.filter.frequency.setTargetAtTime(tone.closed * (tone.open / tone.closed) ** Math.min(1, load * 0.75 + rev * 0.35), t, 0.05);
    e.out.gain.setTargetAtTime(tone.gain * (0.45 + 0.45 * rev + 0.6 * load), t, 0.05);
  }
}
