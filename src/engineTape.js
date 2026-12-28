// 엔진 녹음을 길게 그대로 재생한다. 사이클마다 길이를 맞추지 않으므로 녹음 속 음정과 세기의 흔들림이 남는다.
// 게임 회전수와 앞으로의 변화에 가장 잘 맞는 곳에서 재생을 시작하고, 어긋난 만큼만 재생 속도를 천천히 바꾼다.
// 많이 어긋나거나 페달을 밟고 떼면 폭발 박자를 맞춰 다른 곳으로 겹쳐 넘어간다.
// 변속할 때는 변속이 끝난 뒤의 회전수(aim)에 맞는 곳으로 한 번만 넘어가고, 재생 속도를 미끄러뜨려 회전수를 따라간다.

const BLIP_FADE = 0.08; // 다운시프트는 짧게 겹쳐야 회전수가 솟는 순간이 또렷하다
const FADE = 0.25; // 겹치는 시간(s)
const LOOSE = 0.04; // 이 정도 어긋남은 녹음 그대로 둔다. 실제 엔진도 정속에서 이만큼 오르내린다
const LIMIT = 0.32; // 녹음과 게임 회전수가 이만큼(로그) 벗어나면 옮긴다
const GLIDE = 0.45; // 변속하는 짧은 동안에는 이만큼까지 재생 속도를 바꾼다
const STEPS = [0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3];

class EngineTape extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 800, automationRate: 'k-rate' },
      { name: 'aim', defaultValue: 800, automationRate: 'k-rate' },
      { name: 'load', defaultValue: 0, automationRate: 'k-rate' },
    ];
  }

  constructor({ processorOptions: { samples, tracks } }) {
    super();
    this.x = samples; // 채널마다 하나
    this.cur = null;
    this.old = null;
    this.fade = 1;
    this.fadeTime = FADE;
    this.blip = 0; // 1: 다운시프트가 시작돼 곧 넘어간다, 2: 회전수를 올리는 소리를 내는 중
    this.time = 0;
    this.since = 0;
    this.trend = 0; // 게임 회전수가 변하는 빠르기 (로그/초)
    this.last = 0;
    this.load = 0;
    this.pickedLoad = 0;
    this.pickedOff = 0;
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
        this.cycles.push({ take, i: base + i, t: t[i], at: t[i] * sampleRate, rpm: (120 * (b - a)) / (t[b] - t[a]), end, pull: 0.5, level: 0, used: -1e9 });
      }
      // 사이클마다 소리 크기. 넘어갈 때 크기가 튀지 않게 하는 데 쓴다
      for (let i = base; i <= end; i++) {
        const c = this.cycles[i];
        const stop = i < end ? this.cycles[i + 1].at : c.at + 1000;
        let sum = 1e-9, n = 1;
        for (let p = Math.floor(c.at); p < stop; p += 4, n++) sum += (samples[0][p] ?? 0) ** 2;
        c.level = Math.sqrt(sum / n);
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
      if (i >= c.end || Math.abs(Math.log(this.cycles[i].rpm / rpm) - this.trend * Math.min(s, 1.2)) > 0.2) break;
      held = s;
    }
    return held;
  }

  pick(rpm, load) {
    const blip = this.blip === 1; // 잠깐 낼 소리라 오래 이어지는지보다 힘차게 회전수를 올리는 녹음인지가 중요하다
    let best = null;
    let bestCost = Infinity;
    for (const c of this.cycles) {
      const off = Math.abs(Math.log(c.rpm / rpm));
      if (this.cycles[c.end].t - c.t < 1 || (off > 0.35 && best)) continue;
      // 다른 녹음으로 왔다 갔다 하면 음색이 흔들리므로 되도록 같은 녹음에 머문다
      const other = this.cur && this.cur.c.take !== c.take ? 1.5 : 0;
      const cost = other + off * 8 + (blip ? 5 : 1.5) * Math.abs(c.pull - load) - (blip ? 0 : this.hold(c, rpm)) + 3.5 * Math.exp((c.used - this.time) / 20) + Math.random();
      if (cost < bestCost) { bestCost = cost; best = c; }
    }
    return best;
  }

  rateFor(c, rpm, limit) {
    const off = Math.log(rpm / c.rpm);
    return Math.exp(Math.sign(off) * Math.min(limit, Math.max(0, Math.abs(off) - LOOSE)));
  }

  /** c 앞뒤 여섯 사이클의 평균 크기 */
  level(c) {
    let sum = 0, n = 0;
    for (let i = Math.max(0, c.i - 6); i <= Math.min(this.cycles.length - 1, c.i + 6); i++, n++) sum += this.cycles[i].level;
    return sum / n;
  }

  /** 두 소리의 파형이 가장 잘 겹치도록 새 위치를 반 사이클 안에서 민다. 어긋난 채 겹치면 서로 지워져 소리가 꺼졌다 켜진다. */
  align(old, next, cycle) {
    const x = this.x[0];
    let best = next.pos, bestSum = -Infinity;
    for (let k = -24; k <= 24; k++) {
      const pos = next.pos + (k / 48) * cycle;
      let sum = 0, power = 1e-9;
      for (let i = 0; i < 2400; i += 12) {
        const b = x[Math.round(pos + i * next.rate)] ?? 0;
        sum += (x[Math.round(old.pos + i * old.rate)] ?? 0) * b;
        power += b * b;
      }
      sum /= Math.sqrt(power);
      if (sum > bestSum) { bestSum = sum; best = pos; }
    }
    next.pos = best;
  }

  /** 지금 재생하는 사이클 안에서의 위치 0..1에 맞춰 새 위치에서 시작한다. */
  jump(rpm, aim, load) {
    let phase = 0;
    if (this.cur) {
      const c = this.cur.c;
      const next = this.cycles[c.i + 1];
      if (c.i < c.end) phase = Math.min(1, (this.cur.pos - c.at) / (next.at - c.at));
    }
    const c = this.pick(aim, load);
    this.old = this.cur;
    const cycle = this.cycles[c.i + 1].at - c.at;
    this.cur = { c, pos: c.at + phase * cycle, rate: this.rateFor(c, rpm, GLIDE), gain: 1 };
    if (this.old) {
      this.align(this.old, this.cur, cycle);
      // 앞 소리와 같은 크기로 시작해 천천히 녹음 본래의 크기로 돌아간다
      this.cur.gain = Math.min(2, Math.max(0.5, (this.old.gain * this.level(this.old.c)) / this.level(c)));
    }
    this.fade = this.old ? 0 : 1;
    this.fadeTime = this.blip === 1 ? BLIP_FADE : FADE;
    if (this.blip === 1) this.cur.gain = 1; // 힘을 쓰는 녹음 본래의 크기로 바로 솟는다
    this.blip = this.blip === 1 ? 2 : 0;
    this.since = 0;
    this.pickedLoad = load;
    this.pickedOff = Math.abs(Math.log(c.rpm / aim));
  }

  follow(v, rpm, limit, dt) {
    while (v.c.i < v.c.end && this.cycles[v.c.i + 1].at <= v.pos) {
      v.c = this.cycles[v.c.i + 1];
      v.c.used = this.time;
    }
    v.rate += (this.rateFor(v.c, rpm, limit) - v.rate) * (1 - Math.exp(-dt / (limit === GLIDE ? 0.05 : 0.08)));
    v.gain += (1 - v.gain) * (1 - Math.exp(-dt / 1.2));
  }

  read(x, p) {
    const i = Math.floor(p);
    const f = p - i;
    const a = x[i - 1] ?? 0, b = x[i] ?? 0, d = x[i + 1] ?? 0, e = x[i + 2] ?? 0;
    // 3차 보간: 재생 속도가 바뀌어도 고음이 깨지지 않는다
    return b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a)));
  }

  process(_, [out], { rpm: [rpm], aim: [aim], load: [target] }) {
    const n = out[0].length;
    const dt = n / sampleRate;
    this.time += dt;
    this.since += dt;
    this.load += (target - this.load) * (1 - Math.exp(-dt / (this.blip ? 0.06 : 0.25)));
    const load = this.load;
    // 변속으로 aim이 한 번에 바뀌는 순간은 빼고, 같은 단에서 회전수가 변하는 빠르기만 본다
    const step = this.last ? Math.log(aim / this.last) : 0;
    if (Math.abs(step) < 0.08) this.trend += (step / dt - this.trend) * (1 - Math.exp(-dt / 0.15));
    if (step > 0.08) this.blip = 1;
    this.last = aim;
    const limit = Math.abs(Math.log(rpm / aim)) > 0.03 ? GLIDE : LIMIT;
    if (this.cur) {
      this.follow(this.cur, rpm, limit, dt);
      if (this.old) this.follow(this.old, rpm, limit, dt);
      const { c, pos } = this.cur;
      const ending = this.cycles[c.end].at - pos < FADE * 1.4 * sampleRate;
      const lost = Math.abs(Math.log(c.rpm / aim)) > Math.max(LIMIT, this.pickedOff + 0.1);
      const pedal = Math.abs(load - this.pickedLoad) > 0.5;
      if (!this.old && (ending || (lost && this.since > 0.3) || (pedal && this.since > (this.blip ? 0.25 : 0.8)) || this.blip === 1)) {
        this.jump(rpm, aim, this.blip === 1 ? Math.max(target, 0.8) : target);
      }
    } else {
      this.jump(rpm, aim, target);
    }
    for (let i = 0; i < n; i++) {
      // 겹치는 동안 가운데가 꺼지지 않게 두 소리를 절반보다 조금 크게 섞는다
      const k = this.old ? 0.5 - 0.5 * Math.cos(Math.PI * this.fade) : 1;
      const up = k ** 0.7 * this.cur.gain;
      const down = this.old ? (1 - k) ** 0.7 * this.old.gain : 0;
      for (let ch = 0; ch < out.length; ch++) {
        const x = this.x[ch];
        out[ch][i] = this.read(x, this.cur.pos) * up + (this.old ? this.read(x, this.old.pos) * down : 0);
      }
      this.cur.pos += this.cur.rate;
      if (this.old) {
        this.old.pos += this.old.rate;
        this.fade += 1 / (this.fadeTime * sampleRate);
        if (this.fade >= 1) this.old = null;
      }
    }
    return this.alive;
  }
}

registerProcessor('engine-tape', EngineTape);
