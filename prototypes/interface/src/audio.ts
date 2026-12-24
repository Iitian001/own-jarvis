/** Turns any real audio node into what the core needs. 32 log-spaced bands (90 Hz - 8 kHz) + loudness, both 0..1. No random numbers, no fake motion. */
export class AudioTap {
  readonly analyser: AnalyserNode; readonly bands = new Float32Array(32); level = 0;
  private f: Float32Array<ArrayBuffer>; private t: Float32Array<ArrayBuffer>; private edges: number[]; private peak = .08;
  constructor(readonly ctx: BaseAudioContext) { const a = this.analyser = ctx.createAnalyser(); a.fftSize = 2048; a.smoothingTimeConstant = .55; this.f = new Float32Array(a.frequencyBinCount); this.t = new Float32Array(a.fftSize);
    this.edges = Array.from({ length: 33 }, (_, i) => 90 * (8000 / 90) ** (i / 32) / (ctx.sampleRate / a.fftSize)); }
  read() { this.analyser.getFloatFrequencyData(this.f); this.analyser.getFloatTimeDomainData(this.t); let s = 0; for (const v of this.t) s += v * v; const rms = Math.sqrt(s / this.t.length);
    this.peak = Math.max(rms, this.peak * .9985, .02);                       // slow auto-gain: quiet mics still move the core, room noise does not
    const gate = Math.min(1, Math.max(0, (rms - .0035) / .008)); this.level = Math.min(1, rms / this.peak) ** .8 * gate;
    for (let i = 0; i < 32; i++) { const a = this.edges[i], b = this.edges[i + 1]; let m = -120; for (let k = Math.floor(a); k <= Math.max(Math.floor(a), Math.ceil(b) - 1); k++) m = Math.max(m, this.f[k]);
      const db = m + i * .45 - 20 * Math.log10(this.peak / .1); this.bands[i] = gate * Math.min(1, Math.max(0, (db + 72) / 44)) ** 1.6; }   // +tilt so consonants show
    return this; }
  static async mic(ctx: AudioContext) { const st = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); const tap = new AudioTap(ctx); ctx.createMediaStreamSource(st).connect(tap.analyser); return { tap, stop: () => st.getTracks().forEach(t => t.stop()) }; }
}
