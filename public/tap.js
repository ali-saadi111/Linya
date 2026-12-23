// Turns whatever is playing into 16 kHz mono PCM, 100 ms at a time, whatever rate the device runs at.
registerProcessor("tap", class extends AudioWorkletProcessor {
  constructor() { super(); this.b = new Int16Array(1600); this.n = 0; this.p = 0; this.step = sampleRate / 16000; this.sum = 0; this.w = 0; }
  push(v) {
    v = Math.max(-1, Math.min(1, v));
    this.p = Math.max(this.p, Math.abs(v));
    this.b[this.n++] = v * 32767;
    if (this.n < 1600) return;
    const out = this.b.slice().buffer;
    this.port.postMessage({ pcm: out, peak: this.p }, [out]);
    this.n = 0; this.p = 0;
  }
  process(inputs) {
    const ch = inputs[0], len = ch[0] ? ch[0].length : 128;
    for (let i = 0; i < len; i++) {
      let v = 0;
      for (const c of ch) v += c[i];
      if (ch.length) v /= ch.length;
      // Average the input over each output sample.
      for (let rest = 1; rest > 1e-9;) {
        const take = Math.min(rest, this.step - this.w);
        this.sum += v * take; this.w += take; rest -= take;
        if (this.w >= this.step - 1e-9) { this.push(this.sum / this.step); this.sum = 0; this.w = 0; }
      }
    }
    return true;
  }
});
