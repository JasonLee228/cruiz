// 엔진 녹음을 사이클(크랭크 두 바퀴) 단위로 이어 재생한다. 반복음을 돌리지 않으므로 기계적인 반복이 없다.
// 지금 회전수와 비슷한 곳을 녹음 순서대로 재생하다가, 회전수가 벗어나거나 한동안 지나면
// 비슷한 회전수의 다른 사이클로 옮겨 간다. 폭발 박자를 맞춰 옮기므로 이음매가 드러나지 않는다.

class Engine extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'rpm', defaultValue: 800, automationRate: 'k-rate' }];
  }

  constructor({ processorOptions: { samples, tracks } }) {
    super();
    [this.x] = samples;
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
          next: i + 2 < t.length ? this.cycles.length + 1 : -1,
          take,
          used: -1e9,
        });
      }
    }
  }

  /** 회전수가 가깝고 최근에 쓰지 않은 사이클. 뒤에 이어 재생할 여유가 한 번은 있어야 한다. */
  pick(rpm) {
    let best = null;
    let bestCost = Infinity;
    for (const c of this.cycles) {
      if (c.next < 0) continue;
      const off = Math.abs(Math.log(c.rpm / rpm));
      // 정속에서 다른 녹음으로 왔다 갔다 하면 음색이 흔들리므로, 되도록 같은 녹음에 머문다
      const other = this.cur && this.cur.take !== c.take ? 1.2 : 0;
      const cost = other + off * 9 + 2.5 * Math.exp((c.used - this.tick) / 40) + Math.random();
      if (cost < bestCost) { bestCost = cost; best = c; }
    }
    return best;
  }

  read(c, phase) {
    const p = c.at + c.len * phase;
    const i = Math.floor(p);
    const f = p - i;
    const x = this.x;
    const a = x[i - 1] ?? 0, b = x[i] ?? 0, d = x[i + 1] ?? 0, e = x[i + 2] ?? 0;
    // 3차 보간: 재생 속도가 바뀌어도 고음이 깨지지 않는다
    return b + 0.5 * f * (d - a + f * (2 * a - 5 * b + 4 * d - e + f * (3 * (b - d) + e - a)));
  }

  /** 한 사이클이 끝날 때: 이어 갈지 옮겨 갈지 정한다. */
  advance(rpm) {
    this.tick++;
    this.old = null;
    const next = this.cur && this.cur.next >= 0 ? this.cycles[this.cur.next] : null;
    this.left--;
    if (next && next.next >= 0 && this.left > 0 && Math.abs(Math.log(next.rpm / rpm)) < 0.12) {
      this.cur = next;
    } else {
      this.old = next; // 녹음의 다음 사이클을 줄이면서 새 사이클을 키운다
      this.cur = this.pick(rpm);
      this.left = 25 + Math.random() * 40;
    }
    this.cur.used = this.tick;
  }

  process(_, [[out]], { rpm }) {
    const r = rpm[0];
    const step = r / 120 / sampleRate;
    if (!this.cur) this.advance(r);
    for (let i = 0; i < out.length; i++) {
      let v = this.read(this.cur, this.phase);
      if (this.old) {
        const k = 0.5 - 0.5 * Math.cos(Math.PI * this.phase);
        v = v * k + this.read(this.old, this.phase) * (1 - k);
      }
      out[i] = v;
      this.phase += step;
      if (this.phase >= 1) { this.phase -= 1; this.advance(r); }
    }
    return this.alive;
  }
}

registerProcessor('engine', Engine);
