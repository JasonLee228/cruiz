// 엔진 녹음을 사이클(크랭크 두 바퀴) 단위로 이어 재생한다. 반복음을 돌리지 않으므로 기계적인 반복이 없다.
// 지금 회전수와 비슷한 곳을 녹음 순서대로 재생하다가, 회전수가 벗어나거나 한동안 지나면
// 비슷한 회전수의 다른 사이클로 옮겨 간다. 폭발 박자를 맞춰 옮기므로 이음매가 드러나지 않는다.

class Engine extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 800, automationRate: 'k-rate' },
      { name: 'load', defaultValue: 0, automationRate: 'k-rate' },
    ];
  }

  constructor({ processorOptions: { samples, tracks, natural } }) {
    super();
    this.x = samples; // 채널마다 하나
    this.natural = natural;
    this.fade = natural ? 3 : 1; // 옮겨 갈 때 겹치는 사이클 수
    this.faded = 0;
    this.load = this.pickedLoad = 0;
    this.phase = 0;
    this.cur = null;
    this.old = null;
    this.left = 0;
    this.tick = 0;
    this.alive = true;
    this.port.onmessage = () => { this.alive = false; };
    // cycles: 재생할 수 있는 사이클. next는 녹음에서 바로 이어지는 사이클의 번호(없으면 -1).
    this.cycles = [];
    for (const { take, times: t } of tracks) {
      for (let i = 0; i + 1 < t.length; i++) {
        const a = Math.max(0, i - 3);
        const b = Math.min(t.length - 1, i + 4);
        this.cycles.push({
          at: t[i] * sampleRate,
          len: (t[i + 1] - t[i]) * sampleRate,
          rpm: (120 * (b - a)) / (t[b] - t[a]),
          room: t.length - 2 - i, // 뒤에 남은 사이클
          pull: 0.5, // 녹음 속 엔진이 힘쓰는 정도: 회전수가 오르던 곳은 1, 떨어지던 곳은 0에 가깝다
          next: i + 2 < t.length ? this.cycles.length + 1 : -1,
          take,
          i: this.cycles.length,
          used: -1e9,
        });
      }
      const run = this.cycles.slice(1 - t.length);
      run.forEach((c, i) => {
        const a = run[Math.max(0, i - 8)];
        const b = run[Math.min(run.length - 1, i + 8)];
        const slope = (Math.log(b.rpm / a.rpm) * sampleRate) / (b.at - a.at);
        c.pull = Math.min(1, Math.max(0, 0.4 + 4 * slope));
      });
    }
  }

  /** 회전수가 가깝고 최근에 쓰지 않은 사이클. 뒤에 이어 재생할 여유가 한 번은 있어야 한다. */
  pick(rpm) {
    let best = null;
    let bestCost = Infinity;
    for (const c of this.cycles) {
      if (c.next < 0) continue;
      let off = Math.abs(Math.log(c.rpm / rpm));
      let force = 0;
      if (this.natural) {
        // 옮긴 뒤 한동안 끊기지 않고 이어질 곳을 고른다
        const later = this.cycles[c.i + Math.min(c.room, 15)];
        off = 0.4 * off + 0.3 * Math.abs(Math.log(later.rpm / rpm));
        force = 1.5 * Math.abs(c.pull - this.load) + Math.max(0, 15 - c.room) / 10;
      }
      // 정속에서 다른 녹음으로 왔다 갔다 하면 음색이 흔들리므로, 되도록 같은 녹음에 머문다
      const other = this.cur && this.cur.take !== c.take ? 1.2 : 0;
      const cost = force + other + off * 9 + 2.5 * Math.exp((c.used - this.tick) / (this.natural ? 200 : 40)) + Math.random();
      if (cost < bestCost) { bestCost = cost; best = c; }
    }
    return best;
  }

  read(x, c, phase) {
    const p = c.at + c.len * phase;
    const i = Math.floor(p);
    const f = p - i;
    const a = x[i - 1] ?? 0, b = x[i] ?? 0, d = x[i + 1] ?? 0, e = x[i + 2] ?? 0;
    // 3차 보간: 재생 속도가 바뀌어도 고음이 깨지지 않는다
    return b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a)));
  }

  /** 한 사이클이 끝날 때: 이어 갈지 옮겨 갈지 정한다. */
  advance(rpm) {
    this.tick++;
    if (this.old) {
      this.faded++;
      this.old = this.faded < this.fade && this.old.next >= 0 ? this.cycles[this.old.next] : null;
    }
    const next = this.cur && this.cur.next >= 0 ? this.cycles[this.cur.next] : null;
    this.left--;
    // 페달을 밟거나 떼면 그에 맞는 소리로 바로 옮긴다
    if (this.natural && Math.abs(this.load - this.pickedLoad) > 0.35 && !this.old) this.left = 0;
    if (next && next.next >= 0 && this.left > 0 && (this.old || Math.abs(Math.log(next.rpm / rpm)) < (this.natural ? 0.18 : 0.12))) {
      this.cur = next;
    } else {
      this.faded = 0;
      this.old = next; // 녹음의 다음 사이클을 줄이면서 새 사이클을 키운다
      this.cur = this.pick(rpm);
      this.left = this.natural ? 1e9 : 25 + Math.random() * 40; // natural은 회전수가 맞는 한 녹음을 끊지 않는다
      this.pickedLoad = this.load;
    }
    this.cur.used = this.tick;
  }

  process(_, [out], { rpm, load }) {
    const r = rpm[0];
    this.load = load[0];
    const step = r / 120 / sampleRate;
    if (!this.cur) this.advance(r);
    for (let i = 0; i < out[0].length; i++) {
      const k = 0.5 - 0.5 * Math.cos((Math.PI * (this.faded + this.phase)) / this.fade);
      for (let ch = 0; ch < out.length; ch++) {
        let v = this.read(this.x[ch], this.cur, this.phase);
        if (this.old) v = v * k + this.read(this.x[ch], this.old, this.phase) * (1 - k);
        out[ch][i] = v;
      }
      this.phase += step;
      if (this.phase >= 1) { this.phase -= 1; this.advance(r); }
    }
    return this.alive;
  }
}

registerProcessor('engine', Engine);
