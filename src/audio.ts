// 주행 소리: 엔진은 실제 녹음, 바람·노면과 멀리 파도는 Web Audio로 만든다.
// 브라우저는 사용자가 누르기 전에는 소리를 막으므로, 첫 클릭·터치·키 입력에서 켠다.

import { asset } from './asset';
import type { CarId, CarSpec } from './car/models';
import { DRIVETRAINS, type Gearbox } from './car/gearbox';
import engineCycles from './engineCycles.json';
import tapeUrl from './engineTape.js?url&no-inline';

const KEY = 'cruiz.sound';

/**
 * 엔진음은 CC0 실제 녹음을 길게 그대로 재생한다 (engineTape.js, 출처는 public/assets/CREDITS.md).
 * 녹음 구간마다 [녹음 번호, 첫 사이클의 시각(s), 이후 사이클의 길이(0.01ms) ...]. scripts/engine-cycles.py가 만든다.
 */
const CYCLES = engineCycles as Record<CarId, number[][]>;

/**
 * 차종별 음량, 그리고 가속 페달을 뗐을 때와 끝까지 밟았을 때의 밝기(저역 통과 Hz).
 * mono: 녹음이 모노라 머릿속에서 들리지 않도록 야외 울림을 옅게 더한다. 스테레오 녹음에는 이미 공간감이 있다.
 */
const TONE: Record<CarId, { gain: number; closed: number; open: number; mono?: boolean }> = {
  classic: { gain: 0.8, closed: 9000, open: 14000, mono: true },
  hatch: { gain: 0.9, closed: 9000, open: 16000, mono: true },
  sports: { gain: 1.15, closed: 14000, open: 18000 },
  suv: { gain: 1.4, closed: 9000, open: 14000 },
  van: { gain: 0.75, closed: 6000, open: 10000, mono: true },
};

/** 재생 중인 엔진 하나 */
interface Engine {
  id: CarId;
  node: AudioWorkletNode;
  rpm: AudioParam;
  aim: AudioParam;
  load: AudioParam;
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

/** 길가 풍경에서 되돌아오는 울림. 좌우가 조금 달라 소리가 머릿속이 아니라 바깥에서 들린다. */
function outdoorEcho(ctx: AudioContext): AudioBuffer {
  const seconds = 0.7;
  const buf = ctx.createBuffer(2, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = buf.getChannelData(ch);
    // 노면, 가드레일, 비탈에서 오는 첫 반사 몇 개와 흩어진 꼬리
    for (const [ms, g] of [[7, 0.5], [13, -0.35], [22, 0.3], [37, 0.22], [58, -0.16]]) {
      data[Math.floor((ctx.sampleRate * ms * (ch ? 1.17 : 1)) / 1000)] += g;
    }
    let soft = 0;
    for (let i = Math.floor(ctx.sampleRate * 0.012); i < data.length; i++) {
      const t = i / ctx.sampleRate;
      soft += (Math.random() * 2 - 1 - soft) * (0.5 * Math.exp(-t * 4) + 0.06); // 늦은 울림일수록 고음이 줄어든다
      data[i] += soft * 0.09 * Math.exp(-t * 9);
    }
  }
  return buf;
}

export class Sound {
  enabled: boolean;
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private engine: Engine | null = null;
  private engineBus!: GainNode;
  private echoBus!: GainNode;
  private worklet: Promise<void> | null = null;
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

    // 엔진: 바로 들리는 소리에 야외의 울림을 섞는다
    this.engineBus = ctx.createGain();
    this.engineBus.connect(this.master);
    const echo = ctx.createConvolver();
    echo.normalize = false;
    echo.buffer = outdoorEcho(ctx);
    const wet = ctx.createGain();
    wet.gain.value = 0.3;
    this.echoBus = ctx.createGain();
    this.echoBus.connect(this.engineBus);
    this.echoBus.connect(echo).connect(wet).connect(this.master);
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
      f = fetch(asset(`engine/${id}.mp3`)).then((r) => {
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
    let samples: Float32Array[];
    try {
      this.worklet ??= ctx.audioWorklet.addModule(tapeUrl);
      await this.worklet;
      const buffer = await ctx.decodeAudioData((await this.file(id)).slice(0)); // decodeAudioData가 원본을 비우므로 복사본을 준다
      samples = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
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
    filter.connect(out).connect(TONE[id].mono ? this.echoBus : this.engineBus);
    const tracks = CYCLES[id].map(([take, first, ...lengths]) => {
      let t = first;
      return { take, times: [t, ...lengths.map((d) => (t += d / 1e5))] };
    });
    const node = new AudioWorkletNode(ctx, 'engine-tape', { numberOfInputs: 0, outputChannelCount: [samples.length], processorOptions: { samples, tracks } });
    const rpm = node.parameters.get('rpm')!;
    const aim = node.parameters.get('aim')!;
    rpm.value = aim.value = DRIVETRAINS[id].idle;
    node.connect(filter);
    this.engine = { id, node, rpm, aim, load: node.parameters.get('load')!, filter, out };
  }

  private stopEngine(): void {
    const old = this.engine;
    if (!old) return;
    this.engine = null;
    const t = this.ctx!.currentTime;
    old.out.gain.setTargetAtTime(0, t, 0.05);
    setTimeout(() => {
      old.node.port.postMessage('stop');
      old.node.disconnect();
      old.out.disconnect();
    }, 400);
  }

  /** 매 프레임 불러도 된다. 실제 갱신은 0.03초마다 한다. */
  update(speed: number, gearbox: Gearbox, night: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.enabled || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    if (t < this.nextUpdate) return;
    this.nextUpdate = t + 0.03;
    if (this.engine) this.updateEngine(this.engine, t, gearbox);
    const s = Math.min(speed / 33, 3);
    // 140km/h까지는 빠르게, 그 위로는 엔진 소리를 덮지 않게 천천히 커진다
    this.windGain.gain.setTargetAtTime(s < 1.2 ? s * s * 0.2 : 0.29 + (s - 1.2) * 0.09, t, 0.3);
    this.windFilter.frequency.setTargetAtTime(250 + s * 900, t, 0.3);
    // 밤에는 파도를 조금 더 또렷하게 (주변이 조용해진 느낌).
    this.waveGain.gain.setTargetAtTime(0.04 + night * 0.02, t, 1);
  }

  private updateEngine(e: Engine, t: number, { rpm, settled, throttle, blip, load }: Gearbox): void {
    const tone = TONE[e.id];
    // 실제 엔진처럼 회전수와 힘이 조금씩 흔들린다. 일정하게 달려도 한 음으로 굳지 않는다.
    const sway = Math.sin(t * 0.9) + 0.6 * Math.sin(t * 2.3 + 1) + 0.4 * Math.sin(t * 5.9);
    e.rpm.setTargetAtTime(rpm, t, 0.03);
    // 재생할 곳은 변속이 끝난 뒤의 회전수와 페달로 고른다. 변속하는 동안 힘이 살짝 빠지는 것은 음량으로만 낸다.
    e.aim.setValueAtTime(settled, t);
    e.load.setTargetAtTime(Math.max(throttle, blip), t, 0.03);
    load = Math.max(0, load + 0.04 * sway);
    const rev = rpm / DRIVETRAINS[e.id].redline;
    const quick = blip > 0 ? 0.03 : 0.1; // 다운시프트의 '부웅'은 바로 커져야 들린다
    e.filter.frequency.setTargetAtTime(tone.closed * (tone.open / tone.closed) ** Math.min(1, load * 0.75 + rev * 0.35), t, quick);
    e.out.gain.setTargetAtTime(tone.gain * (0.45 + 0.45 * rev + 0.6 * load), t, quick);
  }
}
