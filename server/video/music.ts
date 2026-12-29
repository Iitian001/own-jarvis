/** Music and sounds that Jarvis makes itself, by arithmetic: nobody's recording, so nobody's licence. 120 beats a minute, so a cut on every half second falls on the beat. */
import type { SOUNDS, TUNES } from './plan.ts';

export const RATE = 48_000;
const hz = (m: number): number => 440 * 2 ** ((m - 69) / 12), size = (s: number): number => Math.round(s * RATE), TAU = 2 * Math.PI;
/** The same noise every time, so the same plan gives the same file. */
const noise = (seed: number): (() => number) => { let a = seed | 0; const r = (): number => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; return () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r()); };
const make = (s: number, f: (t: number, i: number) => number): Float32Array => { const o = new Float32Array(size(s)); for (let i = 0; i < o.length; i++) o[i] = f(i / RATE, i); return o; };
const fall = (t: number, up: number, d: number): number => Math.min(1, t / up) * Math.exp(-t / d);
/** Two gentle filters one after the other: takes away what is above `f`. */
function low(x: Float32Array, f: number): Float32Array {
  const w = Math.tan((Math.PI * Math.min(f, RATE * 0.45)) / RATE), n = 1 / (1 + Math.SQRT2 * w + w * w), b0 = w * w * n, a1 = 2 * (w * w - 1) * n, a2 = (1 - Math.SQRT2 * w + w * w) * n, o = new Float32Array(x.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i]!, y = b0 * (v + 2 * x1 + x2) - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; o[i] = y; } return o;
}
const high = (x: Float32Array, f: number): Float32Array => { const l = low(x, f); return x.map((v, i) => v - l[i]!); }, hiss = (s: number, seed: number): Float32Array => { const r = noise(seed); return make(s, r); };
const times = (x: Float32Array, f: (t: number) => number): Float32Array => x.map((v, i) => v * f(i / RATE)), plus = (a: Float32Array, b: Float32Array, g = 1): Float32Array => a.map((v, i) => v + (b[i] ?? 0) * g);
const saw = (m: number, s: number): Float32Array => make(s, (t) => { let o = 0; for (const c of [-0.07, 0, 0.07]) { const f = hz(m + c); for (let k = 1; k < 12 && f * k < 9000; k++) o += Math.sin(TAU * f * k * t + c * 40) / k; } return o / 3; });
const kick = (): Float32Array => make(0.35, (t) => Math.sin(TAU * (48 * t + 102 * 0.035 * (1 - Math.exp(-t / 0.035)))) * fall(t, 0.002, 0.12)), hat = (d: number, seed: number): Float32Array => times(high(hiss(0.12, seed), 7000), (t) => fall(t, 0.001, d));
const clap = (): Float32Array => times(high(low(hiss(0.25, 11), 6000), 900), (t) => 0.5 * [0, 0.011, 0.022].reduce((a, o) => a + (t >= o ? Math.exp(-(t - o) / 0.012) : 0), 0) + 0.8 * fall(t, 0.02, 0.07));
const bass = (m: number): Float32Array => times(low(saw(m, 0.24), 420), (t) => fall(t, 0.004, 0.16)), pluck = (m: number): Float32Array => times(low(saw(m, 0.5), 2600), (t) => fall(t, 0.003, 0.11));
const pad = (ms: number[], s: number): Float32Array => times(low(ms.map((m) => saw(m, s)).reduce((a, b) => plus(a, b)), 900), (t) => (Math.min(1, t / 0.15) * Math.max(0, Math.min(1, (s - t) / 0.2))) / ms.length);

export type SoundName = (typeof SOUNDS)[number];
/** A sound for something that is seen. One voice each; loud enough beside the music at volume 1. */
export function sound(name: SoundName): Float32Array {
  if (name === 'pop') return make(0.18, (t) => 0.5 * Math.sin(TAU * (hz(74) * t + hz(74) * 0.01 * (1 - Math.exp(-t / 0.02)))) * fall(t, 0.001, 0.045));
  if (name === 'ding') return make(0.9, (t) => 0.22 * (Math.sin(TAU * hz(84) * t) + 0.4 * Math.sin(TAU * hz(84) * 2.01 * t) + 0.2 * Math.sin(TAU * hz(84) * 3.02 * t)) * fall(t, 0.002, 0.25));
  if (name === 'click') return times(high(hiss(0.05, 5), 1800), (t) => 0.17 * fall(t, 0.0005, 0.006));
  if (name === 'boom') return plus(make(1.6, (t) => 0.7 * Math.sin(TAU * (36 * t + 4.8 * (1 - Math.exp(-t / 0.08)))) * fall(t, 0.002, 0.45)), times(low(hiss(1.6, 3), 1800), (t) => 0.09 * fall(t, 0.001, 0.12)));
  const s = 0.6, src = hiss(s, 9), out = new Float32Array(src.length); let most = 0; for (let j = 0; j < 6; j++) { const c = 400 * 2 ** (j * 0.8), a = low(src, c * 1.5), b = low(src, c * 0.7); for (let i = 0; i < out.length; i++) { const u = i / out.length; out[i]! += (a[i]! - b[i]!) * Math.exp(-((u * 6 - j) ** 2) / 1.2); } }
  for (const v of out) most = Math.max(most, Math.abs(v)); return out.map((v, i) => { const u = i / out.length; return (0.45 * v * (u < 0.75 ? (u / 0.75) ** 2 : ((1 - u) / 0.25) ** 1.5)) / most; });
}
/** The loudest moment of a sound: it falls on the picture it belongs to, so a whoosh begins before its cut. */
export const lead = (name: SoundName): number => (name === 'whoosh' ? 0.45 : 0);

const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 55, 64], [55, 59, 62]], RUN = [0, 1, 2, 1, 2, 0, 2, 1];
/**
 * A tune of exactly this length, left and right in turn. It opens at `drop` (where an intro ends), and closes on the first chord two seconds before the end.
 * `low`: stretches where somebody speaks: the drums and the bass wait there, so the words stand alone.
 */
export function tune(name: (typeof TUNES)[number], s: number, drop = 0, quiet: { from: number; to: number }[] = []): Float32Array {
  const n = size(s), music = new Float32Array(n * 2), drums = new Float32Array(n * 2), kept = new Map<string, Float32Array>(), once = (k: string, f: () => Float32Array): Float32Array => { let x = kept.get(k); if (!x) kept.set(k, (x = f())); return x; };
  const put = (b: Float32Array, x: Float32Array, t: number, g: number, side = 0): void => { const at = size(t), l = g * (1 - Math.max(0, side)), r = g * (1 + Math.min(0, side)); for (let i = Math.max(0, -at); i < x.length && at + i < n; i++) { b[(at + i) * 2]! += x[i]! * l; b[(at + i) * 2 + 1]! += x[i]! * r; } };
  const beat = 0.5, first = Math.round(drop / beat), close = Math.max(first, Math.floor(s / beat) - 4), talks = (t: number): boolean => quiet.some((q) => t + beat > q.from && t < q.to), kicks: number[] = [];
  // Under an opening there is only a chord that swells towards the first beat.
  if (drop > 0.4) put(music, times(pad([45, 57, 64], drop), (t) => (t / drop) ** 2), 0, 0.3);
  for (let b = first; b < close; b++) {
    const t = b * beat, k = b - first, ch = CHORDS[Math.floor(k / 4) % 4]!;
    if (name === 'calm') { for (let q = 0; q < 2; q++) put(music, once(`p${ch[RUN[(k * 2 + q) % 8]!]! + 12}`, () => pluck(ch[RUN[(k * 2 + q) % 8]!]! + 12)), t + q * 0.25, 0.16, q ? 0.35 : -0.35); continue; }
    if (talks(t)) continue; put(drums, once('kick', kick), t, 0.95); kicks.push(t); put(drums, once('open', () => hat(0.05, 21)), t + 0.25, 0.16, 0.2); if (k % 2) put(drums, once('clap', clap), t, 0.32); for (const q of [0, 0.125, 0.375]) put(drums, once('hat', () => hat(0.03, 22)), t + q, 0.07, -0.25);
    for (const q of [0.125, 0.25, 0.375]) { const m = ch[0]! - 24 + (q === 0.25 && k % 4 === 3 ? 12 : 0); put(music, once(`b${m}`, () => bass(m)), t + q, 0.55); } for (let q = 0; q < 2; q++) { const m = ch[RUN[(k * 2 + q) % 8]!]! + 12; put(music, once(`p${m}`, () => pluck(m)), t + q * 0.25, 0.24, q ? 0.35 : -0.35); }
  }
  for (let k = 0; first + k * 4 < close; k++) { const ch = CHORDS[k % 4]!, long = Math.min(2.05, (close - first - k * 4) * beat + 0.05); put(music, once(`c${k % 4}${long}`, () => pad(ch, long)), (first + k * 4) * beat, name === 'calm' ? 0.3 : 0.16); }
  const end = close * beat; if (s - end > 0.5) { put(music, pad([57, 60, 64, 69], Math.min(3, s - end)), end, 0.22); for (const [i, m] of [69, 76, 81].entries()) put(music, pluck(m), end + i * 0.25, 0.3 - i * 0.06); }
  // The kick makes a little room for itself.
  for (const t of kicks) { const a = size(t), m = size(0.22); for (let i = 0; i < m && a + i < n; i++) { const g = 0.45 + (0.55 * i) / m; music[(a + i) * 2]! *= g; music[(a + i) * 2 + 1]! *= g; } }
  for (let i = 0; i < music.length; i++) music[i] = Math.tanh((music[i]! + drums[i]! * 0.8) * 0.62) * 0.62; return music;
}
