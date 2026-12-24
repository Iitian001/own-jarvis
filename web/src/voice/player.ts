/** Plays sentences without gaps. pause()/resume() keep the exact sample; playedMs() says how much was really heard. */
type Item = { src: AudioBufferSourceNode; id: string; text: string };
export class Player {
  readonly ctx = new AudioContext({ latencyHint: 'interactive' }); readonly analyser = this.ctx.createAnalyser(); private gain = this.ctx.createGain();
  onIdle: (id: string) => void = () => {}; onSentence: (text: string) => void = () => {}; /** One sentence was played to its end. */ onSaid: (id: string, n: number) => void = () => {};
  private live: Item[] = []; private nextAt = 0; private startedAt = 0; private gaps = 0; private id = ''; private last = false;
  constructor() { this.analyser.fftSize = 1024; this.analyser.smoothingTimeConstant = 0.6; this.gain.connect(this.analyser); this.analyser.connect(this.ctx.destination); }
  get speaking(): boolean { return this.live.length > 0; }
  get paused(): boolean { return this.ctx.state === 'suspended'; }
  /** Milliseconds of this reply that have left the speaker. */
  playedMs(): number { return this.startedAt ? Math.max(0, Math.min(this.ctx.currentTime, this.nextAt) - this.startedAt - this.gaps) * 1000 : 0; }
  play(id: string, n: number, text: string, pcm: Float32Array<ArrayBuffer>, rate: number): void {
    if (id !== this.id) { this.id = id; this.startedAt = 0; this.gaps = 0; this.last = false; }
    const buf = this.ctx.createBuffer(1, pcm.length, rate); buf.copyToChannel(pcm, 0); const src = this.ctx.createBufferSource(); src.buffer = buf; src.connect(this.gain);
    const at = Math.max(this.ctx.currentTime + 0.03, this.nextAt); if (!this.startedAt) this.startedAt = at; else this.gaps += Math.max(0, at - this.nextAt);
    this.nextAt = at + buf.duration; const item = { src, id, text }; this.live.push(item); if (this.live.length === 1) this.onSentence(text); src.start(at);
    src.onended = () => { const i = this.live.indexOf(item); if (i < 0) return; this.live.splice(i, 1); this.onSaid(id, n); this.onSentence(this.live[0]?.text ?? ''); if (!this.live.length && this.last) this.onIdle(id); };
  }
  /** No more sentences are coming for this reply. */
  finish(id: string): void { if (id !== this.id) return; this.last = true; if (!this.live.length) this.onIdle(id); }
  duck(on: boolean): void { const t = this.ctx.currentTime; this.gain.gain.cancelScheduledValues(t); this.gain.gain.setTargetAtTime(on ? 0.2 : 1, t, 0.03); }
  pause(): Promise<void> { return this.ctx.suspend(); }
  resume(): Promise<void> { this.duck(false); return this.ctx.resume(); }
  async stop(): Promise<void> {
    const old = this.live; this.live = []; this.nextAt = 0; this.startedAt = 0; this.gaps = 0; for (const { src } of old) { src.onended = null; try { src.disconnect(); src.stop(); } catch { /* not started */ } }
    if (old.length) this.onSentence(''); this.duck(false); if (this.paused) await this.ctx.resume();
  }
  /** Short rising blip: "I am listening". */
  chime(): void {
    const t = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain(); o.frequency.setValueAtTime(660, t); o.frequency.exponentialRampToValueAtTime(990, t + 0.09);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.1, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18); o.connect(g).connect(this.ctx.destination); o.start(t); o.stop(t + 0.2);
  }
  close(): void { void this.stop(); void this.ctx.close(); }
}
