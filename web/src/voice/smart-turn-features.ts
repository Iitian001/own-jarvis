// Whisper log-mel for Smart Turn v3: last 8 s at 16 kHz, zero padded in front, normalised -> Float32Array(80*800).
// Same maths as pipecat's _whisper_features.py (BSD-2-Clause), without numpy or transformers.js.
const N = 128000, FFT = 400, HOP = 160, MELS = 80, BINS = 201, FRAMES = 800;
const cos = Float64Array.from({ length: FFT }, (_, i) => Math.cos((2 * Math.PI * i) / FFT));
const sin = Float64Array.from({ length: FFT }, (_, i) => Math.sin((2 * Math.PI * i) / FFT));
const hann = cos.map(c => 0.5 - 0.5 * c);
const STEP = 27 / Math.log(6.4);
const toMel = (f: number) => f >= 1000 ? 15 + Math.log(f / 1000) * STEP : (3 * f) / 200;
const toHz = (m: number) => m >= 15 ? 1000 * Math.exp((m - 15) / STEP) : (200 * m) / 3;
const filters = (() => { // sparse triangles: [firstBin, weights]
  const top = toMel(8000), hz = Array.from({ length: MELS + 2 }, (_, i) => toHz((top * i) / (MELS + 1)));
  return Array.from({ length: MELS }, (_, m) => {
    const [a, b, c] = [hz[m]!, hz[m + 1]!, hz[m + 2]!]; let from = -1; const w: number[] = [];
    for (let k = 0; k < BINS; k++) { const f = k * 40, v = Math.min((f - a) / (b - a), (c - f) / (c - b)); if (v > 0) { if (from < 0) from = k; w.push((v * 2) / (c - a)); } }
    return [Math.max(from, 0), w] as const;
  });
})();
/** Radix-2 down to 25, then a plain DFT (400 = 16 * 25). `step` indexes the shared twiddle table. */
function fft(x: Float64Array, off: number, stride: number, n: number, re: Float64Array, im: Float64Array, o: number) {
  if (n === 25) {
    for (let k = 0; k < 25; k++) { let r = 0, i = 0; for (let j = 0; j < 25; j++) { const t = (((j * k) % 25) * 16), v = x[off + j * stride]!; r += v * cos[t]!; i -= v * sin[t]!; } re[o + k] = r; im[o + k] = i; }
    return;
  }
  const h = n / 2, s = FFT / n;
  fft(x, off, stride * 2, h, re, im, o); fft(x, off + stride, stride * 2, h, re, im, o + h);
  for (let k = 0; k < h; k++) {
    const c = cos[k * s]!, d = -sin[k * s]!, a = re[o + h + k]!, b = im[o + h + k]!, tr = a * c - b * d, ti = a * d + b * c;
    re[o + h + k] = re[o + k]! - tr; im[o + h + k] = im[o + k]! - ti; re[o + k]! += tr; im[o + k]! += ti;
  }
}
export function smartTurnFeatures(audio: Float32Array): Float32Array {
  const x = new Float64Array(N + FFT), tail = audio.length > N ? audio.subarray(audio.length - N) : audio;
  let mean = 0; for (const v of tail) mean += v; mean /= N;
  let vari = 0; for (const v of tail) vari += (v - mean) ** 2; vari = (vari + (N - tail.length) * mean * mean) / N;
  const g = 1 / Math.sqrt(vari + 1e-7), p = FFT / 2;
  x.fill(-mean * g, p, p + N); for (let i = 0; i < tail.length; i++) x[p + N - tail.length + i] = (tail[i]! - mean) * g;
  for (let i = 1; i <= p; i++) { x[p - i] = x[p + i]!; x[p + N - 1 + i] = x[p + N - 1 - i]!; } // reflect
  const out = new Float32Array(MELS * FRAMES), re = new Float64Array(FFT), im = new Float64Array(FFT), win = new Float64Array(FFT), pow = new Float64Array(BINS);
  let max = -Infinity;
  for (let t = 0; t < FRAMES; t++) {
    for (let i = 0; i < FFT; i++) win[i] = x[t * HOP + i]! * hann[i]!;
    fft(win, 0, 1, FFT, re, im, 0);
    for (let k = 0; k < BINS; k++) pow[k] = re[k]! ** 2 + im[k]! ** 2;
    for (let m = 0; m < MELS; m++) { const [from, w] = filters[m]!; let s = 0; for (let j = 0; j < w.length; j++) s += w[j]! * pow[from + j]!; const v = Math.log10(Math.max(s, 1e-10)); out[m * FRAMES + t] = v; if (v > max) max = v; }
  }
  for (let i = 0; i < out.length; i++) out[i] = (Math.max(out[i]!, max - 8) + 4) / 4;
  return out;
}
