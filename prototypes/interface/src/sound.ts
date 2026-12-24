/** Every sound is synthesised here. No samples, no film audio. One scale per theme, so cues never clash with each other. */
export type Cue = 'boot' | 'listen' | 'release' | 'send' | 'tick' | 'spawn' | 'done' | 'attention' | 'approve' | 'deny' | 'error' | 'autonomy';
const SCALES = { halcyon: [293.66, 369.99, 440, 554.37, 659.26, 880], daylight: [293.66, 369.99, 440, 554.37, 659.26, 880], vigil: [329.63, 392, 493.88, 587.33, 739.99, 987.77], crimson: [138.59, 164.81, 196, 277.18, 329.63, 392] } as const;
export class Sound {
  private out: GainNode; private verb: ConvolverNode; private noise: AudioBuffer; private lastTick = 0; muted = false;
  constructor(private c: BaseAudioContext, public theme: keyof typeof SCALES = 'halcyon', volume = .5) {
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 5; this.out = c.createGain(); this.out.gain.value = volume; this.out.connect(comp).connect(c.destination);
    const n = Math.floor(c.sampleRate * 1.7), ir = c.createBuffer(2, n, c.sampleRate); let r = 9; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647) * 2 - 1;
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < n; i++) { const t = i / n; lp += (rnd() - lp) * (.6 - .5 * t); d[i] = lp * (1 - t) ** 3.2 * .5; } }
    this.verb = c.createConvolver(); this.verb.buffer = ir; const w = c.createGain(); w.gain.value = .5; this.verb.connect(w).connect(this.out);
    this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate); const nd = this.noise.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = rnd(); }
  /** struck glass: 2-op FM, inharmonic modulator that dies faster than the carrier */
  private glass(f: number, at: number, len: number, g: number, bright = 1, pan = 0) { const c = this.c, car = c.createOscillator(), mod = c.createOscillator(), mg = c.createGain(), a = c.createGain(), p = c.createStereoPanner();
    car.frequency.value = f; mod.frequency.value = f * 2.756; mg.gain.setValueAtTime(f * 1.4 * bright, at); mg.gain.exponentialRampToValueAtTime(f * .01, at + len * .35); a.gain.setValueAtTime(0, at); a.gain.linearRampToValueAtTime(g, at + .006); a.gain.exponentialRampToValueAtTime(.0001, at + len); p.pan.value = pan;
    mod.connect(mg).connect(car.frequency); car.connect(a).connect(p); p.connect(this.out); p.connect(this.verb); car.start(at); mod.start(at); car.stop(at + len); mod.stop(at + len); }
  /** bowed air: filtered noise sweep */
  private air(f0: number, f1: number, at: number, len: number, g: number, q = 6) { const c = this.c, s = c.createBufferSource(), b = c.createBiquadFilter(), a = c.createGain(); s.buffer = this.noise; s.loop = true; b.type = 'bandpass'; b.Q.value = q; b.frequency.setValueAtTime(f0, at); b.frequency.exponentialRampToValueAtTime(f1, at + len);
    a.gain.setValueAtTime(0, at); a.gain.linearRampToValueAtTime(g, at + len * .4); a.gain.linearRampToValueAtTime(0, at + len); s.connect(b).connect(a); a.connect(this.out); a.connect(this.verb); s.start(at); s.stop(at + len); }
  /** low body: sine with a small pitch fall */
  private body(f: number, at: number, len: number, g: number) { const c = this.c, o = c.createOscillator(), a = c.createGain(); o.frequency.setValueAtTime(f * 1.5, at); o.frequency.exponentialRampToValueAtTime(f, at + .05); a.gain.setValueAtTime(0, at); a.gain.linearRampToValueAtTime(g, at + .008); a.gain.exponentialRampToValueAtTime(.0001, at + len); o.connect(a).connect(this.out); o.start(at); o.stop(at + len); }
  play(cue: Cue, at = this.c.currentTime + .01) { if (this.muted) return; const s = SCALES[this.theme];
    switch (cue) {
      case 'boot': this.body(s[0] / 4, at, 1.8, .4); this.air(300, 2400, at, 1.1, .1, 3); [0, 2, 3, 4].forEach((n, i) => this.glass(s[n], at + .25 + i * .13, 2.1 - i * .2, .13, .5, (i - 1.5) * .4)); break;
      case 'listen': this.air(700, 1900, at, .16, .12); this.glass(s[2], at, .35, .13, .35); this.glass(s[4], at + .07, .5, .11, .35); break;         // rises: open
      case 'release': this.glass(s[4], at, .3, .09, .3); this.glass(s[2], at + .07, .45, .1, .3); break;                                            // falls: closed
      case 'send': this.body(s[0] / 2, at, .16, .22); this.air(2600, 900, at, .13, .1, 4); break;
      case 'tick': if (at - this.lastTick < .09) return; this.lastTick = at; this.glass(s[5] * 2, at, .06, .035, .2, Math.sin(at * 3) * .5); break;
      case 'spawn': this.glass(s[1], at, .5, .09, .8, -.4); this.glass(s[3], at + .05, .5, .07, .8, .4); this.air(500, 1400, at, .3, .05); break;
      case 'done': this.glass(s[2], at, .6, .12, .5); this.glass(s[3], at + .1, .7, .11, .5); this.glass(s[5], at + .2, 1.1, .09, .4); break;
      case 'attention': for (const k of [0, .34]) { this.body(s[0] / 2, at + k, .3, .22); this.glass(s[3], at + k, .55, .19, 1.2, -.2); this.glass(s[4] * 1.0595, at + k + .015, .5, .13, 1.2, .2); } break;   // two calls, a semitone rub: the only dissonance in the kit
      case 'approve': this.body(s[0] / 2, at, .22, .28); this.glass(s[2], at + .02, .7, .13, .5); break;
      case 'deny': this.body(s[0] / 4, at, .3, .34); this.glass(s[0], at, .22, .08, .2); break;
      case 'error': this.glass(s[1], at, .35, .13, 1.6); this.glass(s[0] * .9439, at + .13, .6, .13, 1.6); break;
      case 'autonomy': this.body(s[0] / 4, at, 2.4, .5); this.body(s[0] / 4 * 1.4142, at + .4, 2, .3); this.air(4000, 120, at, 1.6, .14, 2); break;
    } }
}
