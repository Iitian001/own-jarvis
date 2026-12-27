/**
 * The page's half of the voice: microphone (with echo cancelling) -> speech detection, "Hey Jarvis", end of turn -> frames to the server;
 * sentences from the server -> speakers. Speech is only sent to this laptop's own server.
 */
import { Channel, type Approval, type Settings, type SpeechItem, type VoiceControl, type VoiceLink, type VoicePageMessage, type VoiceState, type VoiceStatus } from '../../../shared/index.ts';
import type { MicVAD } from '@ricky0123/vad-web';
import { Player } from './player.ts';
import type { SpeechAnswer, SpeechJob } from './speech.worker.ts';
import { inApp } from '../lib/app.ts';
import { bytes as getBytes, call } from '../lib/link.ts';
import { ORT } from './ort-files.ts';
declare const __VAD_FILES__: string;

/** A downloaded model. It goes through the page's own connection, because only that one is signed in. */
const model = async (name: string): Promise<ArrayBuffer> => (await getBytes('GET', `/api/voice/files/${name}`)).arrayBuffer();
const FRAME = 512, FRAME_MS = 32;
const PAD = 15, LULL = 6, MAX_SEGMENT = Math.round(30_000 / FRAME_MS); // frames: ~0.5 s before speech, 0.2 s of quiet, 30 s cap (a TV can talk for hours)
const WAKE_AT = 0.4, TURN_AT = 0.5, SILENCE_MS = 420, HOLD_MS = 2500;
type Say = VoicePageMessage extends infer M ? (M extends { type: string } ? Omit<M, 'type'> : never) : never;
type Job = SpeechJob extends infer J ? (J extends { id: number } ? Omit<J, 'id'> : never) : never;

class ModelWorker {
  private w = new Worker(new URL('./speech.worker.ts', import.meta.url), { type: 'module' }); private waiting = new Map<number, (a: SpeechAnswer) => void>(); private n = 0;
  constructor() { this.w.onmessage = (e: MessageEvent<SpeechAnswer>) => { this.waiting.get(e.data.id)?.(e.data); this.waiting.delete(e.data.id); }; this.w.onerror = (e) => { for (const [id, f] of this.waiting) f({ id, error: e.message || 'The speech model did not load.' }); this.waiting.clear(); }; }
  ask(j: Job, move: Transferable[] = []): Promise<SpeechAnswer> { const id = ++this.n; return new Promise((r) => { this.waiting.set(id, r); this.w.postMessage({ ...j, id }, move); }); }
  load(what: 'wake' | 'turn', file: string): Promise<SpeechAnswer> { return model(file).then((data) => this.ask({ do: 'load', what, model: data }, [data]), (e: Error) => ({ id: 0, error: e.message })); }
  close(): void { this.w.terminate(); }
}
const micProblem = (e: unknown): string => {
  const n = (e as DOMException).name;
  if (n === 'NotAllowedError') return inApp ? 'Windows blocked the microphone. Open Windows Settings, Privacy, Microphone, and allow desktop apps.' : 'The browser blocked the microphone. Click the icon next to the address and allow it. On Windows also check Settings > Privacy > Microphone.';
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return 'No microphone was found. Plug one in and try again.';
  if (n === 'NotReadableError') return 'Another program is using the microphone. Close it and try again.';
  return e instanceof Error ? e.message : String(e);
};

export class Voice implements VoiceControl {
  status: VoiceStatus = { state: 'off', muted: false, parts: {} };
  private link: VoiceLink; private offs: (() => void)[] = []; private changed = new Set<(s: VoiceStatus) => void>(); private captions = new Set<(t: string, who: 'owner' | 'jarvis') => void>();
  private player?: Player; private micCtx?: AudioContext; private micSource?: MediaStreamAudioSourceNode; private micAnalyser?: AnalyserNode; private vad?: MicVAD; private turnModel?: ModelWorker; private wakeModel?: ModelWorker;
  private on = false; private starting?: Promise<void>; private gen = 0; private micId = ''; private useWake = true; private reopening = false; private echoCancelled = true; private conversation?: { id: string; incognito: boolean };
  private n = 0; private ring: { n: number; f: Float32Array }[] = []; private open = false; private from = 0; private cur: Float32Array[] = []; private turnAudio: Float32Array[] = []; private quiet = 0; private lull?: { to: number; p: Promise<number> }; private over = false;
  private speechAt = 0; private wakeAt = -1e9; private replying = ''; private dead = new Set<string>(); private head?: SpeechItem; private hold?: number; private awakeTimer?: number; private awakeUntil = 0; private waitReady?: { ok(): void; no(e: Error): void }; private asks = new Map<string, Approval>();
  private freq = new Uint8Array(512); private time = new Float32Array(512); private out = new Float32Array(32);
  /** For tests and the diagnostics page: what happened, without any words that were ignored. */
  onLog: (what: string, data?: unknown) => void = () => {};

  constructor(link: VoiceLink) {
    this.link = link;
    this.offs.push(
      link.on('voice.status', ({ status: s }) => { const parts = { ...s.parts }; if (this.on) { parts.wake = this.status.parts.wake; parts.vad = this.status.parts.vad; parts.turn = this.status.parts.turn; } this.patch({ parts, downloadPct: s.downloadPct, ...(this.on ? {} : { error: s.error }) }); }),
      link.on('voice.speech', (e) => { this.head = e.item; }), link.onBinary(Channel.speech, (d, tag) => this.onAudio(d, tag)), link.on('voice.turn', (e) => this.onTurn(e)), link.on('voice.hush', () => this.hush()),
      link.on('voice.transcript', ({ transcript: t }) => { this.caption(t.text, 'owner'); }),
      link.on('hello', (e) => { this.readSettings(e.settings); this.asks = new Map(e.approvals.map((a) => [a.id, a])); if (this.on && !this.starting) this.link.send({ type: 'voice.control', action: 'start' }); }), // back after a lost connection
      link.on('settings', (e) => this.readSettings(e.settings)), link.on('approval.request', (e) => { this.asks.set(e.approval.id, e.approval); }), link.on('approval.resolved', (e) => { this.asks.delete(e.id); }));
  }

  /* ---------- controls ---------- */
  start(): Promise<void> {
    if (this.on) { if (this.status.muted) this.mute(false); return this.starting ?? Promise.resolve(); }
    this.on = true; const gen = ++this.gen; this.starting = this.boot(gen).catch((e: unknown) => { if (gen !== this.gen) return; const m = micProblem(e); this.shutdown(); this.patch({ state: 'error', error: m }); throw new Error(m); }).finally(() => { if (gen === this.gen) this.starting = undefined; }); return this.starting;
  }
  private async boot(gen: number): Promise<void> {
    const check = () => { if (gen !== this.gen) throw new Error('Voice was turned off.'); };
    this.patch({ state: 'loading', error: undefined, muted: false }); const p = (this.player = new Player()); void p.ctx.resume();
    p.onIdle = (id) => { if (this.replying !== id) return; this.replying = ''; this.say({ do: 'finished', id }); if (!this.open) this.set(this.rest()); }; p.onSaid = (id, n) => this.say({ do: 'said', id, n }); p.onSentence = (t) => { if (t || !this.replying) this.caption(t, 'jarvis'); };
    this.micCtx = new AudioContext(); void this.micCtx.resume(); const stream = await this.openMic(); let first: MediaStream | undefined = stream; // asked for at once: the click must still be fresh
    try {
      check(); const info = await call<{ micId?: string; wakeWord?: boolean }>('GET', '/api/voice'); if (info.micId !== undefined && info.micId !== this.micId) { this.micId = info.micId; stream.getTracks().forEach((t) => t.stop()); first = await this.openMic(); } this.useWake = info.wakeWord ?? this.useWake; check();
      await new Promise<void>((ok, no) => { this.waitReady = { ok, no }; if (this.link.send({ type: 'voice.control', action: 'start' }) as unknown === false) no(new Error('Jarvis is not connected.')); }); check();
      const turn = (this.turnModel = new ModelWorker()), [{ MicVAD: Vad }, t] = await Promise.all([import('@ricky0123/vad-web'), turn.load('turn', 'smart-turn-v3.2-cpu.onnx'), this.loadWake()]); check();
      this.part('turn', t.error ? 'Not loaded; I wait for a longer pause instead.' : 'ready'); if (t.error) { turn.close(); this.turnModel = undefined; }
      const take = async () => { const s = first ?? (await this.openMic()); first = undefined; this.watch(s); return s; };
      this.vad = await Vad.new({
        model: 'v5', audioContext: this.micCtx, baseAssetPath: __VAD_FILES__, ortConfig: (o) => { o.env.wasm.wasmPaths = ORT; o.env.wasm.numThreads = 1; }, getStream: take, resumeStream: take, startOnLoad: false,
        positiveSpeechThreshold: 0.5, negativeSpeechThreshold: 0.35, preSpeechPadMs: 480, minSpeechMs: 200, redemptionMs: SILENCE_MS,
        onFrameProcessed: (pr, f) => this.onFrame(pr.isSpeech, f), onSpeechStart: () => this.onSpeechStart(), onSpeechRealStart: () => this.onSpeechReal(), onVADMisfire: () => this.onMisfire(), onSpeechEnd: () => this.endSegment(),
      }); check();
      await this.vad.start(); check(); this.part('vad', 'ready'); this.set('waiting'); this.onLog('ready');
    } catch (e) { first?.getTracks().forEach((t) => t.stop()); throw e; }
  }
  private async loadWake(): Promise<void> {
    if (!this.useWake) { this.wakeModel?.close(); this.wakeModel = undefined; this.part('wake', 'Off in settings. Use the talk button.'); return; } if (this.wakeModel) return;
    const w = new ModelWorker(), r = await w.load('wake', 'hey_jarvis.onnx'); if (r.error) { w.close(); this.part('wake', 'Not loaded; I listen for the name in the words instead.'); this.onLog('wake model failed', r.error); return; } this.wakeModel = w; this.part('wake', 'ready');
  }
  stop(): void { if (!this.on) return; this.link.send({ type: 'voice.control', action: 'stop' }); this.shutdown(); this.patch({ state: 'off', error: undefined }); }
  private shutdown(): void {
    this.on = false; this.gen++; this.starting = undefined; this.waitReady?.no(new Error('Voice was turned off.')); this.waitReady = undefined; clearTimeout(this.hold); clearTimeout(this.awakeTimer); this.awakeUntil = 0;
    const { vad, micCtx } = this; this.vad = undefined; this.micCtx = undefined; void (async () => { try { await vad?.destroy(); } catch { /* never started */ } await micCtx?.close().catch(() => {}); })();
    this.micStream?.getTracks().forEach((t) => { t.onended = null; t.stop(); }); this.micStream = undefined; this.micSource = undefined; this.micAnalyser = undefined; this.turnModel?.close(); this.wakeModel?.close(); this.turnModel = this.wakeModel = undefined;
    this.player?.close(); this.player = undefined; this.replying = ''; this.dropSpeech(); this.ring = []; this.caption('', 'jarvis'); this.patch({ muted: false });
  }
  /** Muting gives the microphone back to the system; nothing is heard until it is turned on again. */
  mute(on: boolean): void {
    if (!this.on || this.status.muted === on || !this.vad) return; this.patch({ muted: on }); this.link.send({ type: 'voice.control', action: on ? 'mute' : 'unmute' });
    if (on) { this.dropSpeech(); void this.vad.pause().catch(() => {}); if (this.player?.paused) void this.player.resume(); this.set(this.rest()); } else void this.reopen();
  }
  listenNow(): void { if (!this.on) { void this.start().then(() => this.listenNow(), () => {}); return; } if (this.status.muted) this.mute(false); if (this.player?.speaking) this.hush(); this.player?.chime(); this.say({ do: 'listen' }); this.awake(10_000); }
  hush(): void { if (!this.player) return; this.say({ do: 'stop', playedMs: this.player.playedMs() }); if (this.replying) this.dead.add(this.replying); this.replying = ''; void this.player.stop(); if (!this.open) this.set(this.rest()); }
  useConversation(id: string, incognito = false): void { this.conversation = { id, incognito }; if (this.on) this.say({ do: 'conversation', id, incognito }); }
  dispose(): void { this.stop(); for (const f of this.offs) f(); this.changed.clear(); this.captions.clear(); }

  /* ---------- for the interface ---------- */
  onChange(fn: (s: VoiceStatus) => void): () => void { this.changed.add(fn); return () => { this.changed.delete(fn); }; }
  onCaption(fn: (t: string, who: 'owner' | 'jarvis') => void): () => void { this.captions.add(fn); return () => { this.captions.delete(fn); }; }
  private get source(): AnalyserNode | undefined { if (this.player?.speaking) return this.player.paused ? this.micAnalyser : this.player.analyser; return this.status.muted ? undefined : this.micAnalyser; }
  /** 32 bands from 80 Hz to 8 kHz, evenly spaced to the ear. */
  bands(): Float32Array {
    const a = this.source, o = this.out; if (!a) { for (let i = 0; i < 32; i++) o[i] = o[i]! * 0.85; return o; } a.getByteFrequencyData(this.freq); const hz = a.context.sampleRate / a.fftSize, step = Math.log(8000 / 80) / 32;
    for (let i = 0; i < 32; i++) { const lo = Math.floor((80 * Math.exp(step * i)) / hz), hi = Math.max(lo + 1, Math.ceil((80 * Math.exp(step * (i + 1))) / hz)); let m = 0; for (let k = lo; k < hi && k < a.frequencyBinCount; k++) m = Math.max(m, this.freq[k]!); o[i] = m / 255; } return o;
  }
  /** Loudness now, 0..1. */
  level(): number { const a = this.source; if (!a) return 0; a.getFloatTimeDomainData(this.time); let s = 0; for (const v of this.time) s += v * v; return Math.min(1, Math.sqrt(s / this.time.length) * 5); }

  private patch(p: Partial<VoiceStatus>): void { this.status = { ...this.status, ...p }; for (const k of ['downloadPct', 'error'] as const) if (this.status[k] === undefined) delete this.status[k]; for (const f of this.changed) f(this.status); }
  private part(k: 'wake' | 'vad' | 'turn', v: string): void { this.patch({ parts: { ...this.status.parts, [k]: v } }); }
  private set(s: VoiceState): void { if (s === this.status.state || !this.on) return; this.patch({ state: s }); this.say({ do: 'state', state: s }); this.onLog('state', s); }
  private rest(): VoiceState { return this.replying ? 'speaking' : performance.now() < this.awakeUntil ? 'listening' : 'waiting'; }
  private awake(ms: number): void { this.awakeUntil = performance.now() + ms; clearTimeout(this.awakeTimer); this.awakeTimer = window.setTimeout(() => { if (this.status.state === 'listening') this.set(this.rest()); }, ms + 20); if (!this.open && !this.replying) this.set('listening'); }
  private caption(t: string, who: 'owner' | 'jarvis'): void { for (const f of this.captions) f(t, who); }
  private say(m: Say): void { this.link.send({ type: 'voice.page', ...m }); }
  private readSettings(s: Settings): void { const mic = s.voice.micId !== this.micId, wake = s.voice.wakeWord !== this.useWake; this.micId = s.voice.micId; this.useWake = s.voice.wakeWord; if (this.vad && mic && !this.status.muted) void this.reopen(); if (this.vad && wake) void this.loadWake(); }

  /* ---------- microphone ---------- */
  private micStream?: MediaStream;
  /** "all" (new Chrome and Edge) cancels every sound the laptop plays; older ones use their normal echo canceller. */
  private async openMic(): Promise<MediaStream> {
    const base = { channelCount: 1, noiseSuppression: true, autoGainControl: true, ...(this.micId ? { deviceId: { ideal: this.micId } } : {}) }; let s: MediaStream;
    try { s = await navigator.mediaDevices.getUserMedia({ audio: { ...base, echoCancellation: { ideal: 'all' } } as unknown as MediaTrackConstraints }); } catch (e) { if ((e as DOMException).name === 'NotAllowedError') throw e; s = await navigator.mediaDevices.getUserMedia({ audio: { ...base, echoCancellation: true } }); }
    return s;
  }
  private watch(s: MediaStream): void {
    this.micStream = s; const t = s.getAudioTracks()[0]!; this.echoCancelled = !!t.getSettings().echoCancellation; this.say({ do: 'mic', echoCancelled: this.echoCancelled }); this.onLog('microphone', { echoCancelled: this.echoCancelled });
    this.micSource?.disconnect(); const c = this.micCtx; if (c) { this.micAnalyser ??= Object.assign(c.createAnalyser(), { fftSize: 1024, smoothingTimeConstant: 0.6 }); this.micSource = c.createMediaStreamSource(s); this.micSource.connect(this.micAnalyser); }
    t.onended = () => { if (this.on && !this.status.muted) void this.reopen(); }; // unplugged, or the headset went away
  }
  private async reopen(): Promise<void> {
    if (this.reopening) return; this.reopening = true; const gen = this.gen; this.dropSpeech();
    try {
      for (let i = 0; this.on && gen === this.gen && this.vad && !this.status.muted; i++) {
        try { if (this.vad.listening) await this.vad.pause(); await this.vad.start(); this.patch({ error: undefined }); this.set(this.rest()); return; }
        catch (e) { this.patch({ state: 'error', error: micProblem(e) }); await new Promise<void>((r) => { const t = setTimeout(done, Math.min(10_000, 1000 * 2 ** i)); function done() { clearTimeout(t); navigator.mediaDevices.removeEventListener('devicechange', done); r(); } navigator.mediaDevices.addEventListener('devicechange', done); }); }
      }
    } finally { this.reopening = false; }
  }
  private dropSpeech(): void { this.open = false; this.cur = []; this.turnAudio = []; this.lull = undefined; this.quiet = 0; clearTimeout(this.hold); this.wakeAt = -1e9; }

  /* ---------- hearing ---------- */
  private onFrame(p: number, raw: Float32Array): void {
    if (raw.length !== FRAME || this.status.muted) return; const f = raw.slice(), n = (this.n = (this.n + 1) >>> 0); this.ring.push({ n, f }); if (this.ring.length > PAD) this.ring.shift();
    const w = this.wakeModel; if (w) { const c = f.slice(); void w.ask({ do: 'wake', frame: c }, [c.buffer]).then((a) => this.onWake(a.p ?? 0)); }
    if (!this.open) return; this.link.sendBinary(Channel.mic, bytes(f), n); this.cur.push(f);
    this.quiet = p < 0.35 ? this.quiet + 1 : 0; if (this.lull && !this.quiet) { this.lull = undefined; this.say({ do: 'hearing', from: this.from }); } // talking again
    // A short quiet: start on the words now, so they are ready when the pause turns out to be the end.
    if (this.quiet === LULL && !this.lull && this.cur.length > 12) { const l = (this.lull = { to: n, p: this.finished() }), from = this.from; this.say({ do: 'lull', from, to: n }); void l.p.then((x) => { if (x >= TURN_AT && this.lull === l) this.say({ do: 'over', from, to: l.to }); }); } // the server may then begin with a short, clear order
    if (this.cur.length >= MAX_SEGMENT) this.endSegment();
  }
  private onWake(score: number): void {
    const now = performance.now(); if (score < WAKE_AT || now - this.wakeAt < 1500 || !this.on) return; this.wakeAt = now; this.onLog('wake', { score: Math.round(score * 100) / 100 }); this.say({ do: 'wake' });
    if (this.player?.speaking) this.holdReply(); // the name always gets silence at once
  }
  private onSpeechStart(): void {
    if (this.status.muted) return; clearTimeout(this.hold); this.speechAt = performance.now(); this.over = !!this.player?.speaking; this.open = true; this.quiet = 0; this.lull = undefined; this.from = this.ring[0]?.n ?? this.n + 1; this.cur = this.ring.map((r) => r.f);
    for (const r of this.ring) this.link.sendBinary(Channel.mic, bytes(r.f), r.n);
    if (this.over && !this.player!.paused) this.player!.duck(true); // first quieter, at once
    this.onLog('speech start', { overReply: this.over }); this.set('hearing');
  }
  private onSpeechReal(): void { if (!this.open) return; this.say({ do: 'hearing', from: this.from }); if (this.player?.speaking && this.echoCancelled) this.holdReply(); } // then pause, and keep the place
  private onMisfire(): void { this.open = false; this.cur = []; if (this.player?.speaking && this.status.state !== 'paused') void this.player.resume(); if (this.turnAudio.length) this.endTurnSoon(0); this.set(this.rest()); }
  private holdReply(): void { const p = this.player!; if (p.paused) return; void p.pause(); this.onLog('reply paused', { afterMs: Math.round(performance.now() - this.speechAt) }); this.say({ do: 'paused', playedMs: p.playedMs() }); this.set('paused'); }
  /** Chance that the sentence is over, from its melody. */
  private async finished(): Promise<number> { const w = this.turnModel; if (!w) return 1; const all = concat([...this.turnAudio, ...this.cur], 128_000), r = await w.ask({ do: 'turn', audio: all }, [all.buffer]); return r.p ?? 1; }
  private endSegment(): void {
    if (!this.open) return; this.open = false; const p = this.player!; if (!p.paused) p.duck(false); const lull = this.lull; this.lull = undefined;
    this.say({ do: 'segment', from: this.from, to: this.n, acoustic: this.wakeAt > this.speechAt - 600, playedMs: p.playedMs(), over: this.over, ...(lull ? { lull: lull.to } : {}) });
    const at = this.speechAt, guess = lull?.p ?? this.finished(); this.turnAudio.push(...this.cur); this.cur = []; if (this.turnAudio.length > 250) this.turnAudio = this.turnAudio.slice(-250);
    void guess.then((x) => { this.onLog('pause in speech', { finished: Math.round(x * 100) / 100 }); if (!this.open && at === this.speechAt && this.on) this.endTurnSoon(x >= TURN_AT ? 0 : HOLD_MS); });
  }
  private endTurnSoon(ms: number): void { clearTimeout(this.hold); const end = () => { this.turnAudio = []; this.say({ do: 'endTurn' }); }; if (ms) this.hold = window.setTimeout(end, ms); else end(); }

  /* ---------- the server's decisions ---------- */
  private onAudio(d: Uint8Array, tag: number): void {
    const h = this.head, p = this.player; if (!h || !p || h.n !== tag || this.dead.has(h.id)) return; this.replying = h.id;
    p.play(h.id, h.n, h.text, new Float32Array(d.slice().buffer), h.sampleRate); if (!p.paused && !this.open) this.set('speaking'); this.onLog('play', { id: h.id, text: h.text });
  }
  private onTurn(e: Parameters<Parameters<typeof this.link.on<'voice.turn'>>[1]>[0]): void {
    const p = this.player; if (e.do !== 'listen') this.onLog(e.do, e);
    switch (e.do) {
      case 'ready': if (this.on && this.conversation) this.say({ do: 'conversation', ...this.conversation }); this.waitReady?.ok(); this.waitReady = undefined; if (this.on && this.vad) this.say({ do: 'mic', echoCancelled: this.echoCancelled }); break;
      case 'error': if (this.waitReady) { this.waitReady.no(new Error(e.message)); this.waitReady = undefined; } else { this.patch({ error: e.message }); } break;
      case 'heard': if (e.action === 'awake') { p?.chime(); this.awake(8000); } else if (e.action === 'command') this.set('thinking'); else if (!this.open) this.set(this.rest()); break;
      case 'resume': if (p) { void p.resume(); if (!this.open) this.set(this.rest()); } break;
      case 'cancel': this.dead.add(e.id); if (this.dead.size > 50) this.dead.delete(this.dead.values().next().value!); if (this.replying === e.id || !this.replying) { this.replying = ''; void p?.stop(); } break;
      case 'done': if (this.dead.has(e.id)) break; if (!this.replying) { if (!this.open) this.set(this.rest()); } p?.finish(e.id); break;
      case 'listen': this.awake(e.ms); break;
      case 'answer': { const a = this.asks.get(e.approvalId); if (a) this.link.send({ type: 'approval.answer', id: a.id, digest: a.digest, yes: e.yes, via: 'voice' }); break; }
      case 'stop-all': this.link.send({ type: 'stop.all' }); break;
      case 'mute': this.mute(true); break;
      case 'taken': this.shutdown(); this.patch({ state: 'off', error: 'Voice moved to another Jarvis tab.' }); break;
    }
  }
}
const bytes = (f: Float32Array): Uint8Array => new Uint8Array(f.buffer, f.byteOffset, f.byteLength);
function concat(parts: Float32Array[], max: number): Float32Array<ArrayBuffer> { const n = parts.reduce((a, p) => a + p.length, 0), out = new Float32Array(n); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out.slice(-max); }

export function createVoice(link: VoiceLink): VoiceControl { return new Voice(link); }
