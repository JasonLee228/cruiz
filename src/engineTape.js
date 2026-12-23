// 엔진 녹음을 길게 그대로 재생한다. 사이클마다 길이를 맞추지 않으므로 녹음 속 음정과 세기의 흔들림이 남는다.
// 게임 회전수와 앞으로의 변화에 가장 잘 맞는 곳에서 재생을 시작하고, 어긋난 만큼만 재생 속도를 천천히 바꾼다.
// 많이 어긋나거나 페달을 밟고 떼면 폭발 박자를 맞춰 다른 곳으로 겹쳐 넘어간다.

const FADE = 0.16; // 겹치는 시간(s)
const LOOSE = 0.04; // 이 정도 어긋남은 녹음 그대로 둔다. 실제 엔진도 정속에서 이만큼 오르내린다
const LIMIT = 0.27; // 녹음과 게임 회전수가 이만큼(로그) 벗어나면 옮긴다
const STEPS = [0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3];

class EngineTape extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 800, automationRate: 'k-rate' },
      { name: 'load', defaultValue: 0, automationRate: 'k-rate' },
    ];
  }

  constructor({ processorOptions: { samples, tracks } }) {
    super();
    this.x = samples; // 채널마다 하나
    this.cur = null;
    this.old = null;
    this.fade = 1;
    this.time = 0;
    this.since = 0;
    this.trend = 0; // 게임 회전수가 변하는 빠르기 (로그/초)
    this.last = 0;
    this.load = 0; // 변속하는 짧은 동안의 변화는 무시하도록 천천히 따라간다
    this.pickedLoad = 0;
    this.alive = true;
    this.port.onmessage = () => { this.alive = false; };
    // 사이클마다: 시작 표본, 0.6초 평균 회전수(짧은 흔들림은 일부러 뺀다), 그 구간의 끝, 힘쓰는 정도
    this.cycles = [];
    for (const { take, times: t } of tracks) {
      const base = this.cycles.length;
      const end = base + t.length - 1;
      for (let i = 0; i < t.length; i++) {
        let a = i, b = i;
        while (a > 0 && t[i] - t[a] < 0.3) a--;
        while (b < t.length - 1 && t[b] - t[i] < 0.3) b++;
        this.cycles.push({ take, i: base + i, t: t[i], at: t[i] * sampleRate, rpm: (120 * (b - a)) / (t[b] - t[a]), end, pull: 0.5, used: -1e9 });
      }
      for (let i = base; i <= end; i++) {
        const a = this.cycles[Math.max(base, i - 8)];
        const b = this.cycles[Math.min(end, i + 8)];
        this.cycles[i].pull = Math.min(1, Math.max(0, 0.4 + (4 * Math.log(b.rpm / a.rpm)) / (b.t - a.t)));
      }
    }
  }

  /** c에서 시작하면 게임 회전수를 몇 초나 따라갈 수 있나 (3초까지) */
  hold(c, rpm) {
    let i = c.i;
    let held = 0;
    for (const s of STEPS) {
      while (i < c.end && this.cycles[i].t < c.t + s) i++;
      if (i >= c.end || Math.abs(Math.log(this.cycles[i].rpm / rpm) - this.trend * Math.min(s, 0.75)) > 0.16) break;
      held = s;
    }
    return held;
  }

  pick(rpm, load) {
    let best = null;
    let bestCost = Infinity;
    for (const c of this.cycles) {
      const off = Math.abs(Math.log(c.rpm / rpm));
      if (c.end - c.i < 4 || (off > 0.35 && best)) continue;
      // 다른 녹음으로 왔다 갔다 하면 음색이 흔들리므로 되도록 같은 녹음에 머문다
      const other = this.cur && this.cur.c.take !== c.take ? 1.5 : 0;
      const cost = other + off * 8 + 1.5 * Math.abs(c.pull - load) - this.hold(c, rpm) + 3.5 * Math.exp((c.used - this.time) / 20) + Math.random();
      if (cost < bestCost) { bestCost = cost; best = c; }
    }
    return best;
  }

  rateFor(c, rpm) {
    const off = Math.log(rpm / c.rpm);
    return Math.exp(Math.sign(off) * Math.min(LIMIT, Math.max(0, Math.abs(off) - LOOSE)));
  }

  /** 지금 재생하는 사이클 안에서의 위치 0..1에 맞춰 새 위치에서 시작한다. */
  jump(rpm, load) {
    let phase = 0;
    if (this.cur) {
      const c = this.cur.c;
      const next = this.cycles[c.i + 1];
      if (c.i < c.end) phase = Math.min(1, (this.cur.pos - c.at) / (next.at - c.at));
    }
    const c = this.pick(rpm, load);
    this.old = this.cur;
    this.cur = { c, pos: c.at + phase * (this.cycles[c.i + 1].at - c.at), rate: this.rateFor(c, rpm) };
    this.fade = this.old ? 0 : 1;
    this.since = 0;
    this.pickedLoad = load;
  }

  follow(v, rpm, dt) {
    while (v.c.i < v.c.end && this.cycles[v.c.i + 1].at <= v.pos) {
      v.c = this.cycles[v.c.i + 1];
      v.c.used = this.time;
    }
    v.rate += (this.rateFor(v.c, rpm) - v.rate) * (1 - Math.exp(-dt / 0.12));
  }

  read(x, p) {
    const i = Math.floor(p);
    const f = p - i;
    const a = x[i - 1] ?? 0, b = x[i] ?? 0, d = x[i + 1] ?? 0, e = x[i + 2] ?? 0;
    // 3차 보간: 재생 속도가 바뀌어도 고음이 깨지지 않는다
    return b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a)));
  }

  process(_, [out], { rpm: [rpm], load: [target] }) {
    const n = out[0].length;
    const dt = n / sampleRate;
    this.time += dt;
    this.since += dt;
    this.load += (target - this.load) * (1 - Math.exp(-dt / 0.25));
    const load = this.load;
    if (this.last) this.trend += (Math.log(rpm / this.last) / dt - this.trend) * (1 - Math.exp(-dt / 0.08));
    this.last = rpm;
    if (this.cur) {
      this.follow(this.cur, rpm, dt);
      if (this.old) this.follow(this.old, rpm, dt);
      const { c, pos } = this.cur;
      const ending = this.cycles[c.end].at - pos < FADE * 1.4 * sampleRate;
      const lost = Math.abs(Math.log(c.rpm / rpm)) > LIMIT;
      const pedal = Math.abs(load - this.pickedLoad) > 0.35;
      if (!this.old && (ending || (this.since > 0.3 && (lost || pedal)))) this.jump(rpm, load);
    } else {
      this.jump(rpm, load);
    }
    for (let i = 0; i < n; i++) {
      const k = this.old ? 0.5 - 0.5 * Math.cos(Math.PI * this.fade) : 1;
      for (let ch = 0; ch < out.length; ch++) {
        const x = this.x[ch];
        out[ch][i] = this.read(x, this.cur.pos) * k + (this.old ? this.read(x, this.old.pos) * (1 - k) : 0);
      }
      this.cur.pos += this.cur.rate;
      if (this.old) {
        this.old.pos += this.old.rate;
        this.fade += 1 / (FADE * sampleRate);
        if (this.fade >= 1) this.old = null;
      }
    }
    return this.alive;
  }
}

registerProcessor('engine-tape', EngineTape);
