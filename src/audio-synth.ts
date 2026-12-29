// Small software synth. Every sound is drawn once into a plain array and replayed from a buffer, so
// a whole punch or brass note costs one player node instead of a stack of oscillators.
// Nothing here touches Web Audio or the simulation's random source.

/** One sound source: its next sample, `t` seconds after it starts. Must be called in order. */
export type Voice = (t: number) => number;
export type Rand = () => number;

const TAU = Math.PI * 2;
/** Slides and filters move every so many samples: inaudible, and it saves most of the work. */
const SLOW = 16;

/** Seeded noise, so a sound is the same every time it is drawn. */
export function seeded(seed: number): Rand {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

const env = (t: number, attack: number, decay: number): number =>
  Math.min(1, t / attack) * Math.exp(-Math.max(0, t - attack) / decay);

/** Two-pole filter whose cutoff may move. Returns the low, band or high part. */
function filter(sr: number, kind: 'low' | 'band' | 'high', q = 0.7) {
  let a = 0;
  let b = 0;
  let g = 0;
  let norm = 1;
  let n = 0;
  const k = 1 / q;
  return (x: number, hz: number): number => {
    if (n++ % SLOW === 0) {
      g = Math.tan(Math.PI * Math.min(0.45, hz / sr));
      norm = 1 / (1 + g * (g + k));
    }
    const v1 = (a + g * (x - b)) * norm;
    const v2 = b + g * v1;
    a = 2 * v1 - a;
    b = 2 * v2 - b;
    return kind === 'low' ? v2 : kind === 'band' ? v1 * k : x - k * v1 - v2;
  };
}

/** Sine that falls from `f0` to `f1`: the weight of a drum, a glove or a body. */
export function thump(sr: number, f0: number, f1: number, drop: number, decay: number, amp = 1) {
  let ph = 0;
  let step = 0;
  let n = 0;
  return (t: number): number => {
    if (n++ % SLOW === 0) step = (f1 + (f0 - f1) * Math.exp(-t / drop)) / sr;
    ph += step;
    return amp * env(t, 0.0015, decay) * Math.sin(TAU * ph);
  };
}

/** Plain or bell-like tone: one sine per [ratio, level, decay]. */
export function chime(f: number, parts: readonly (readonly [number, number, number])[], amp = 1) {
  return (t: number): number => {
    let s = 0;
    for (const [r, a, d] of parts) s += a * Math.exp(-t / d) * Math.sin(TAU * f * r * t);
    return amp * Math.min(1, t / 0.002) * s;
  };
}

/** Noise between two frequencies; `to` slides the top edge. */
export function hiss(
  sr: number,
  rnd: Rand,
  lo: number,
  hi: number,
  decay: number,
  amp = 1,
  attack = 0.001,
  to = hi,
): Voice {
  const low = filter(sr, 'low');
  const high = filter(sr, 'high');
  return (t) => {
    const e = env(t, attack, decay);
    return amp * e * high(low(rnd() * 2 - 1, to + (hi - to) * Math.exp(-t / decay)), lo);
  };
}

export interface Buzz {
  f: number;
  /** Frequency it slides to. */
  to?: number;
  slide?: number;
  /** Pulse width 0..1; leave out for a sawtooth. */
  width?: number;
  attack?: number;
  decay: number;
  /** Filter opens from `cut` by `open` Hz and closes again over `close` seconds. */
  cut: number;
  open?: number;
  close?: number;
  q?: number;
  amp?: number;
  vib?: number;
}

/** Filtered saw or pulse with softened edges, so high notes don't sound harsh. */
export function buzz(sr: number, o: Buzz): Voice {
  let ph = 0;
  const low = filter(sr, 'low', o.q);
  const edge = (p: number, d: number): number => {
    if (p < d) return 2 * (p / d) - (p / d) ** 2 - 1;
    if (p > 1 - d) return ((p - 1) / d) ** 2 + 2 * ((p - 1) / d) + 1;
    return 0;
  };
  const saw = (p: number, d: number): number => 2 * p - 1 - edge(p, d);
  const to = o.to ?? o.f;
  let d = 0;
  let c = 0;
  let n = 0;
  return (t) => {
    if (n++ % SLOW === 0) {
      const f =
        (to + (o.f - to) * Math.exp(-t / (o.slide ?? 0.05))) *
        (1 + (o.vib ?? 0) * Math.min(1, t * 4) * Math.sin(TAU * 5.5 * t));
      d = f / sr;
      c = o.cut + (o.open ?? 0) * Math.exp(-t / (o.close ?? 0.1));
    }
    ph = (ph + d) % 1;
    const x = o.width ? (saw(ph, d) - saw((ph + o.width) % 1, d)) * 0.7 : saw(ph, d);
    return (o.amp ?? 1) * env(t, o.attack ?? 0.002, o.decay) * low(x, c);
  };
}

/** A sung vowel from one person: a buzz through two mouth resonances. */
export function singer(sr: number, o: Buzz, f1: number, f2: number): Voice {
  const src = buzz(sr, o);
  const a = filter(sr, 'band', 4);
  const b = filter(sr, 'band', 5);
  return (t) => {
    const x = src(t);
    return a(x, f1) + 0.5 * b(x, f2);
  };
}

/** Add up voices starting at the given delays, push them a little, add a hall tail, set the peak. */
export function mix(
  sr: number,
  dur: number,
  voices: readonly (readonly [delay: number, voice: Voice])[],
  drive = 1,
  room = 0,
): Float32Array<ArrayBuffer> {
  const n = Math.ceil(dur * sr);
  const out = new Float32Array(n);
  for (const [delay, v] of voices) {
    // Stop working on a voice once it has rung out.
    let heard = false;
    let quiet = 0;
    for (let i = Math.round(delay * sr), j = 0; i < n && quiet < 1500; i++, j++) {
      const x = v(j / sr);
      out[i]! += x;
      if (Math.abs(x) > 1e-4) {
        heard = true;
        quiet = 0;
      } else if (heard) quiet++;
    }
  }
  for (let i = 0; i < n; i++) out[i] = Math.tanh(out[i]! * drive);
  if (room) {
    // Three dulled echoes off the hall walls, feeding back into each other.
    for (const [ms, g] of [
      [23, 0.5],
      [37, 0.4],
      [61, 0.3],
    ] as const) {
      const d = Math.round((ms / 1000) * sr);
      let lp = 0;
      for (let i = d; i < n; i++) {
        lp += (out[i - d]! - lp) * 0.35;
        out[i]! += lp * g * room;
      }
    }
  }
  const fade = Math.min(n, Math.round(0.01 * sr));
  for (let i = 0; i < fade; i++) out[n - 1 - i]! *= i / fade;
  let peak = 1e-6;
  for (const x of out) peak = Math.max(peak, Math.abs(x));
  for (let i = 0; i < n; i++) out[i]! /= peak;
  return out;
}

/** Fold the end over the start so the buffer loops without a click or a gap. */
export function loopable(data: Float32Array, overlap: number): Float32Array<ArrayBuffer> {
  const n = data.length - overlap;
  const out = data.slice(0, n) as Float32Array<ArrayBuffer>;
  for (let i = 0; i < overlap; i++) {
    const k = i / overlap;
    out[i] = out[i]! * Math.sqrt(k) + data[n + i]! * Math.sqrt(1 - k);
  }
  return out;
}
