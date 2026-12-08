// The band behind the screen, synthesized: a plucked string for the thread, a woodblock for each knot,
// small and large gongs for what happens in town. Nothing plays until the visitor's first click.
let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;

function ac() {
  if (!ctx) {
    const AC = window.AudioContext ?? (window as any).webkitAudioContext;
    if (!AC) throw new Error("no Web Audio");
    ctx = new AC() as AudioContext;
    master = ctx.createGain();
    master.gain.value = muted ? 0 : 0.55;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

export function setMuted(m: boolean) {
  muted = m;
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.55, ctx.currentTime, 0.05);
}
export const isMuted = () => muted;

function env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
}

// A plucked silk string (Karplus-Strong), for tying the thread.
function _pluck(freq = 196, gain = 0.5) {
  const c = ac();
  const len = Math.round(c.sampleRate / freq);
  const dur = 2.2;
  const buf = c.createBuffer(1, Math.round(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  const ring = new Float32Array(len).map(() => Math.random() * 2 - 1);
  for (let i = 0, k = 0; i < d.length; i++, k = (k + 1) % len) {
    const next = (k + 1) % len;
    const v = 0.4985 * (ring[k] + ring[next]);
    d[i] = ring[k];
    ring[k] = v;
  }
  const src = c.createBufferSource();
  src.buffer = buf;
  const g = c.createGain();
  g.gain.value = gain;
  const lp = c.createBiquadFilter();
  lp.type = "lowpass"; lp.frequency.value = 3200;
  src.connect(lp).connect(g).connect(master!);
  src.start();
}

// A dry woodblock tock (bangzi), for each knot as the thread is pulled back.
function _block(pitch = 1) {
  const c = ac(), t = c.currentTime;
  const o = c.createOscillator();
  o.type = "sine";
  o.frequency.setValueAtTime(1150 * pitch, t);
  o.frequency.exponentialRampToValueAtTime(820 * pitch, t + 0.06);
  const g = c.createGain();
  env(g, t, 0.5, 0.002, 0.09);
  o.connect(g).connect(master!);
  o.start(t); o.stop(t + 0.15);
}

// A gong: inharmonic partials with a slow bloom. Small for most events, large for the ones that matter.
function _gong(size: "small" | "large" = "small", gain = 0.35) {
  const c = ac(), t = c.currentTime;
  const base = size === "large" ? 92 : 330;
  const decay = size === "large" ? 4.5 : 1.4;
  for (const [ratio, amp] of [[1, 1], [1.48, 0.6], [2.03, 0.45], [2.74, 0.3], [3.6, 0.2]]) {
    const o = c.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(base * ratio * (size === "large" ? 1.02 : 1), t);
    if (size === "large") o.frequency.exponentialRampToValueAtTime(base * ratio, t + 0.6);
    const g = c.createGain();
    env(g, t, gain * amp, size === "large" ? 0.04 : 0.005, decay / ratio);
    o.connect(g).connect(master!);
    o.start(t); o.stop(t + decay + 0.1);
  }
}

// A low drum roll for fire.
function _drum(beats = 6) {
  const c = ac();
  for (let i = 0; i < beats; i++) {
    const t = c.currentTime + i * 0.11;
    const o = c.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(55, t + 0.18);
    const g = c.createGain();
    env(g, t, 0.45 * (1 - i / (beats + 2)), 0.004, 0.25);
    o.connect(g).connect(master!);
    o.start(t); o.stop(t + 0.3);
  }
}

// Scissors through the thread: a short bright burst of noise.
function _snip() {
  const c = ac(), t = c.currentTime;
  const buf = c.createBuffer(1, Math.round(c.sampleRate * 0.12), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (c.sampleRate * 0.02));
  const src = c.createBufferSource();
  src.buffer = buf;
  const hp = c.createBiquadFilter();
  hp.type = "highpass"; hp.frequency.value = 2500;
  const g = c.createGain();
  g.gain.value = 0.5;
  src.connect(hp).connect(g).connect(master!);
  src.start(t);
  setTimeout(() => pluck(392, 0.25), 60);
}

// Which sound each kind of event gets.
const LARGE = new Set(["fire", "death", "elope", "wedding", "festival", "bargain", "evict", "ruin"]);
const BLOCK = new Set(["cutoff", "shortage", "default", "paid", "supplier", "recover", "confront", "jealousy", "seen"]);
function _forEvent(kind: string) {
  if (kind === "fire" || kind === "spread") return _drum(8), _gong("large", 0.3);
  if (LARGE.has(kind)) return _gong("large");
  if (BLOCK.has(kind)) return _block(0.9);
  _gong("small");
}

// Sound is a nicety: in a browser without Web Audio, or if it fails, the stage carries on in silence.
const safe = <A extends unknown[]>(f: (...a: A) => void) => (...a: A) => { try { f(...a); } catch { /* no sound */ } };
export const pluck = safe(_pluck), block = safe(_block), gong = safe(_gong), drum = safe(_drum), snip = safe(_snip), forEvent = safe(_forEvent);
