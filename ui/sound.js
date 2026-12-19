// Synthesized underwater pops, filtered pump noise and the scoring bell.
let ctx,
  bus,
  water,
  enabled = localStorage.getItem("audio") !== "off";
function unlock() {
  if (!enabled || !window.AudioContext) return;
  if (ctx) {
    if (ctx.state === "suspended") ctx.resume();
    return;
  }
  ctx = new AudioContext();
  bus = ctx.createGain();
  bus.gain.value = 0.33;
  bus.connect(ctx.destination);
  const n = ctx.sampleRate * 2,
    buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;
  const source = ctx.createBufferSource();
  source.buffer = buf;
  source.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = 560;
  filter.Q.value = 0.7;
  water = ctx.createGain();
  water.gain.value = 0;
  source.connect(filter).connect(water).connect(bus);
  source.start();
}
function note(hz, end, delay, length, level = 0.22) {
  if (!ctx || !enabled) return;
  const osc = ctx.createOscillator(),
    amp = ctx.createGain(),
    t = ctx.currentTime + delay;
  osc.frequency.setValueAtTime(hz, t);
  osc.frequency.exponentialRampToValueAtTime(end, t + length * 0.72);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(level, t + 0.009);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + length);
  osc.connect(amp).connect(bus);
  osc.start(t);
  osc.stop(t + length);
}
let previous = 0,
  nextPop = 0;
export const sound = {
  get enabled() {
    return enabled;
  },
  toggle() {
    enabled = !enabled;
    localStorage.setItem("audio", enabled ? "on" : "off");
    unlock();
    if (bus) bus.gain.value = enabled ? 0.33 : 0;
    note(580, 820, 0, 0.16);
  },
  pump() {
    unlock();
    note(175, 60, 0, 0.09, 0.3);
    for (let i = 0; i < 5; i++) {
      let f = 240 + Math.random() * 270;
      note(f, f * 2.3, 0.025 + i * 0.041, 0.102, 0.14);
    }
  },
  flow(p) {
    if (!ctx) return;
    if (Math.abs(p - previous) > 0.018 || (!p && previous)) {
      water.gain.setTargetAtTime(0.28 * p, ctx.currentTime, 0.08);
      previous = p;
    }
    if (p > 0.45 && ctx.currentTime > nextPop) {
      nextPop = ctx.currentTime + 0.04 + Math.random() * 0.11;
      const f = 300 + Math.random() * 400;
      note(f, f * 1.8, 0, 0.12, 0.08);
    }
  },
  hit(score) {
    const f = 600 + score * 38;
    note(f, f, 0, 0.24);
    note(f * 1.5, f * 1.5, 0.08, 0.4);
  },
  reset() {
    unlock();
    note(638, 330, 0, 0.18);
  },
  win() {
    [523, 659, 784, 1047, 1319].forEach((hz, i) => note(hz, hz, 0.13 * i, 0.59));
  },
};
