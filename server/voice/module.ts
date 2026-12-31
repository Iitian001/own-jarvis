import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as z from 'zod';
import { Channel, type VoicePageMessage, type VoicePart, type VoiceService, type VoiceState, type VoiceStatus, type VoiceTurn } from '../../shared/index.ts';
import { defineModule, type ModuleContext } from '../core/module.ts';
import { HANDLED, HttpError } from '../core/http.ts';
import type { Conn } from '../core/ws.ts';
import { EngineHost } from './engine-host.ts';
import { HEARING, VOICES, noted, ttsFallback, type Stt, type SttId, type Tts, type TtsId } from './engines.ts';
import { MODELS, ModelStore, sizeOf, type ModelId, type Quiet } from './models.ts';
import { remoteStt, remoteTts, wav } from './remote.ts';
import { VoiceSession } from './session.ts';

/** He speaks again, which is no "stop" by itself. */
const GOES_ON = /^(?:interrupted|new request)$/;
const frame = z.number().int().nonnegative().max(0xffffffff), ms = z.number().min(0).max(36e5);
const PageMessage = z.discriminatedUnion('do', [
  z.object({ type: z.literal('voice.page'), do: z.literal('hearing'), from: frame }), z.object({ type: z.literal('voice.page'), do: z.literal('lull'), from: frame, to: frame }),
  z.object({ type: z.literal('voice.page'), do: z.literal('segment'), from: frame, to: frame, acoustic: z.boolean(), playedMs: ms, over: z.boolean(), lull: frame.optional() }),
  z.object({ type: z.literal('voice.page'), do: z.enum(['wake', 'endTurn', 'listen']) }), z.object({ type: z.literal('voice.page'), do: z.enum(['paused', 'stop']), playedMs: ms }),
  z.object({ type: z.literal('voice.page'), do: z.literal('finished'), id: z.string().max(100) }), z.object({ type: z.literal('voice.page'), do: z.literal('said'), id: z.string().max(100), n: frame }), z.object({ type: z.literal('voice.page'), do: z.literal('mic'), echoCancelled: z.boolean() }),
  z.object({ type: z.literal('voice.page'), do: z.literal('state'), state: z.enum(['off', 'loading', 'waiting', 'listening', 'hearing', 'thinking', 'speaking', 'paused', 'error']) }),
  z.object({ type: z.literal('voice.page'), do: z.literal('conversation'), id: z.string().min(1).max(100), incognito: z.boolean().optional() })]);

const Endpoint = z.object({ baseURL: z.url().max(300).refine(safeUrl, 'Use an https address, or http for a server in your own network.'), model: z.string().min(1).max(100), voice: z.string().max(60).optional(), key: z.string().max(500).optional() });
const Remote = z.object({ stt: Endpoint.nullable().optional(), tts: Endpoint.nullable().optional() });
type Saved = { baseURL: string; model: string; voice?: string };
/** Plain http only inside the owner's own network: a key or a voice must not travel unprotected. */
function safeUrl(u: string): boolean { try { const x = new URL(u), h = x.hostname; if (x.username || x.password) return false; return x.protocol === 'https:' || (x.protocol === 'http:' && (h === 'localhost' || (/^\d+\.\d+\.\d+\.\d+$/.test(h) && /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) || h === '[::1]' || h.endsWith('.local'))); } catch { return false; } }

const LIGHT: [SttId, TtsId] = ['moonshine-tiny', 'piper-cori'], FULL: [SttId, TtsId] = ['moonshine-base', 'kokoro'], BEST: [SttId, TtsId] = ['parakeet-v3', 'kokoro'];
/** What a computer gets when the owner chose nothing. In a noisy room (real people reading English, 31 Dec 2026) the standard hearing had 41 of 100 words wrong, Parakeet 10, Whisper turbo 12; a short order took 0.08, 0.15 and 1.2 s. Parakeet needs about 1 GB of memory. */
export const automatic = (memory: number, cores: number, voiceSpeed?: number): [SttId, TtsId] => (memory <= 7.4e9 || cores < 4 || (voiceSpeed ?? 0) > 0.7 ? LIGHT : memory > 12e9 ? BEST : FULL);
/** What can be used right away: the wanted ones when they are here, else the best that is. */
export const usable = (wanted: [SttId, TtsId], has: (id: ModelId) => boolean): [SttId, TtsId] => [wanted, [FULL[0], wanted[1]] as [SttId, TtsId]].find((l) => l.every((id) => has(id))) ?? LIGHT;
/** Never by voice, whatever the settings say. */
const CLICK_ONLY = new Set(['send', 'buy', 'delete', 'secret', 'shell', 'unclear']);

class Voice implements VoiceService {
  private ctx: ModuleContext; private store: ModelStore; private host?: EngineHost; private getting?: Promise<void>; private upgrading?: Promise<void>; private off = new AbortController();
  private session?: { conn: Conn; s: VoiceSession; chat?: { id: string; incognito: boolean } }; private state: VoiceState = 'off'; private muted = false; private error?: string; private pct?: number; private loading = false;
  private conversation?: string; private lastSaid = { text: '', at: 0 }; private warnedRemote = 0; private notedAt = 0; private lastStatus = '';
  constructor(ctx: ModuleContext) { this.ctx = ctx; this.store = new ModelStore(ctx.config.modelsDir); }

  /* ---------- engines ---------- */
  private get cfg() { return this.ctx.settings.get().voice; }
  private get speedFile() { return path.join(this.ctx.config.modelsDir, 'speed.json'); }
  private get cpu() { return `${os.cpus()[0]?.model ?? '?'} x${os.cpus().length}`; }
  /** Work per second of speech for the full voice, measured on this laptop earlier. */
  private measured(): number | undefined { try { const j = JSON.parse(fs.readFileSync(this.speedFile, 'utf8')) as { cpu: string; perSecond: number }; return j.cpu === this.cpu && j.perSecond > 0 ? j.perSecond : undefined; } catch { return undefined; } }
  /** `best` is what this laptop should end up with; `now` is what can be used right away. */
  private plan(): { now: [SttId, TtsId]; best: [SttId, TtsId] } {
    const c = this.cfg, stt = HEARING.find((h) => h.id === c.sttModel)?.id, tts = VOICES.find((v) => v.id === c.voiceId)?.engine, auto = automatic(os.totalmem(), os.cpus().length, this.measured());
    const best: [SttId, TtsId] = [stt ?? auto[0], tts ?? auto[1]]; const known = tts || best[1] !== 'kokoro' || this.measured() !== undefined;
    return { best, now: known ? usable(best, (id) => this.store.has(id)) : LIGHT };
  }
  /** Fetch and load what is needed. The light voice comes first, so Jarvis can talk soon; the full one follows quietly. */
  prepare(): Promise<void> { return (this.getting ??= this.load().then(() => { this.error = undefined; }, (e: Error) => { this.error = e.message; throw e; }).finally(() => { this.getting = undefined; this.loading = false; this.push(); })); }
  private async load(): Promise<void> {
    const { now } = this.plan(); if (this.host && this.host.sttId === now[0] && this.host.ttsId === now[1]) { await this.host.load(); this.upgrade(); return; }
    this.loading = true; this.error = undefined; this.push(); await this.fetch(['browser', ...now]); await this.use(now); this.upgrade();
  }
  private async fetch(ids: ModelId[], quiet?: Quiet): Promise<void> {
    if (!this.store.missing(ids)) { await this.store.ensure(ids, undefined, this.off.signal); return; }
    this.pct = 0; this.push(); try { await this.store.ensure(ids, (p) => { this.pct = Math.floor(p * 10) / 10; if (Date.now() - this.notedAt > 700) { this.notedAt = Date.now(); this.push(); } }, this.off.signal, quiet); } finally { this.pct = undefined; }
  }
  private async use([stt, tts]: [SttId, TtsId]): Promise<void> {
    const h = new EngineHost(stt, tts, (id) => this.store.folder(id)); try { await h.load(); } catch (e) { h.close(); throw new Error(`The voice engine did not start. ${(e as Error).message}`); }
    const old = this.host; this.host = h; if (old) setTimeout(() => old.close(), 5000).unref(); this.push();
  }
  private upgrade(): void {
    const { best } = this.plan(); if (this.upgrading || this.off.signal.aborted || !this.host || (this.host.sttId === best[0] && this.host.ttsId === best[1])) return;
    this.upgrading = (async () => {
      // 500 MB that nobody asked for: not over a slow line, where everything else would wait for it. A voice chosen by name is always fetched.
      await this.fetch([...best], HEARING.some((x) => x.id === this.cfg.sttModel) || VOICES.some((v) => v.id === this.cfg.voiceId) ? undefined : { perSecond: 1e6, after: 20_000 }); const next = new EngineHost(best[0], best[1], (id) => this.store.folder(id));
      try {
        await next.load(); // choosing a voice by name means "use it", even on a slow laptop
        if (best[1] === 'kokoro') { const s = Math.min(await next.measure(), await next.measure('bm_george')); fs.writeFileSync(this.speedFile, JSON.stringify({ cpu: this.cpu, perSecond: Math.round(s * 100) / 100 })); if (s > 0.7 && !VOICES.some((v) => v.id === this.cfg.voiceId)) { next.close(); this.ctx.log.info(`[voice] the full voice is too slow here (${s.toFixed(2)}); keeping the light one`); return; } }
        const old = this.host; this.host = next; if (old) setTimeout(() => old.close(), 5000).unref();
      } catch (e) { next.close(); throw e; }
    })().catch((e: Error) => { if (!this.off.signal.aborted) { this.ctx.log.warn('[voice] staying with the light voice:', e.message); } }).finally(() => { this.upgrading = undefined; this.push(); });
  }
  private endpoint(which: 'stt' | 'tts'): Saved | undefined { const r = this.ctx.db.prepare('select base_url as baseURL, model, voice from voice_remote where kind=?').get(which) as Saved | undefined; return r; }
  private remoteFail(e: unknown): void { this.ctx.log.warn('[voice] remote audio failed, using this laptop:', (e as Error).message); if (Date.now() - this.warnedRemote > 300_000) { this.warnedRemote = Date.now(); this.ctx.bus.emit({ type: 'notice', level: 'warn', text: 'The online audio service did not answer. Using the voice on this laptop.' }); } }
  private engines(): { stt: Stt; better?: Stt; tts: Tts; speak: { voice: string; speed: number } } {
    const h = this.host; if (!h) throw new Error('The voice is not ready yet.'); const { stt, tts } = this.remotes, fail = (e: unknown) => this.remoteFail(e);
    return { stt: h.stt, ...(stt ? { better: noted(stt, fail) } : {}), tts: tts ? ttsFallback(tts, h.tts, fail) : h.tts, speak: { voice: this.cfg.voiceId || 'jarvis', speed: this.cfg.speed } };
  }
  private remotes: { stt?: Stt; tts?: Tts } = {};
  readRemotes(): void {
    this.remotes = {}; for (const which of ['stt', 'tts'] as const) { const e = this.endpoint(which); if (!e) continue; const full = { baseURL: e.baseURL, model: e.model, ...(e.voice ? { voice: e.voice } : {}), key: this.ctx.secrets.get(`voice:${which}`, new URL(e.baseURL).origin) }; if (which === 'stt') this.remotes.stt = remoteStt(full); else this.remotes.tts = remoteTts(full); }
  }

  /* ---------- status ---------- */
  status(): VoiceStatus {
    const busy = this.pct !== undefined && !this.host, { now } = this.plan(), part = (id: ModelId): NonNullable<VoiceStatus['parts'][VoicePart]> => (this.host || this.store.has(id) ? 'ready' : busy ? 'downloading' : this.error ?? 'missing');
    const local = this.store.has('browser') ? 'ready' : busy ? 'downloading' : 'missing';
    return { state: this.error && !this.host ? 'error' : this.loading && !this.host ? 'loading' : this.state, muted: this.muted, parts: { wake: local, turn: local, vad: 'ready', stt: part(now[0]), tts: part(now[1]) }, ...(this.pct !== undefined ? { downloadPct: this.pct } : {}), ...(this.error ? { error: this.error } : {}) };
  }
  private push(): void {
    const status = this.status(), key = JSON.stringify(status); if (key !== this.lastStatus) { this.lastStatus = key; this.ctx.bus.emit({ type: 'voice.status', status }); }
    const { now } = this.plan(), size = Math.ceil(this.store.missing(['browser', ...now]) / 1e6), h = this.host;
    const files = (['browser', ...now] as const).map((id) => this.store.state(id)), bad = files.includes('bad'), ready = files.every((s) => s === 'ok');
    const stamp = ready ? 'Voice files are on this laptop (checksum stamp and sizes match).' : bad ? 'A voice file is damaged or incomplete.' : `The voice files are not on this laptop yet (${size} MB).`;
    this.ctx.health.set({ part: 'voice', label: 'Voice', ...(this.error ? { status: 'broken', detail: this.error, fix: 'Press the microphone to try again.' } : this.loading ? { status: 'starting', detail: this.pct !== undefined ? `Getting the voice files: ${Math.round(this.pct)}%` : 'Loading' } : h ? { status: 'ok', detail: `${stamp} Hears with ${this.remotes.stt?.id ?? h.sttId}, speaks with ${this.remotes.tts?.id ?? h.ttsId}. Engines are loaded.` } : bad ? { status: 'broken', detail: stamp, fix: 'Press the microphone once to get the files again.' } : size ? { status: 'needs-setup', detail: stamp, fix: 'Press the microphone once.' } : { status: 'off', detail: `${stamp} Press the microphone to talk. Engines load then.` }) });
  }

  /* ---------- the listening page ---------- */
  private begin(conn: Conn): void {
    if (this.session?.conn === conn) { conn.send({ type: 'voice.turn', do: 'ready' }); return; }
    if (this.session) { this.session.conn.send({ type: 'voice.turn', do: 'taken' }); this.end(); }
    const turn = (e: VoiceTurn) => { if (e.do === 'heard' && e.action === 'stop' && this.left) { this.ctx.services.tryGet('brain')?.stop(this.left); this.left = undefined; } if (e.do === 'heard' && e.action === 'command' && e.text) this.ctx.services.tryGet('journal')?.spoken({ text: e.text, ms: e.sttMs, engine: this.remotes.stt?.id ?? this.host?.sttId ?? '' }); conn.send({ type: 'voice.turn', ...e }); };
    const s = new VoiceSession({
      engines: () => this.engines(), brain: (t, sig) => this.ask(t, sig), send: turn, options: () => ({ wakeWord: this.cfg.wakeWord, speakReplies: this.cfg.speakReplies }),
      transcript: (transcript) => { conn.send({ type: 'voice.transcript', transcript }); this.ctx.ws.toAsides({ type: 'voice.transcript', transcript }); }, // the command bar shows the words as well
      speech: (item, pcm) => { conn.send({ type: 'voice.speech', item }); conn.sendBinary(Channel.speech, item.n, new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength)); },
      another: (t) => !!this.ctx.services.tryGet('fastlane')?.goesOn?.(t, this.spokenIn ?? ''), whole: (t) => this.ctx.services.tryGet('fastlane')?.whole?.(t), onPartial: (t) => this.ctx.services.tryGet('fastlane')?.preview?.(t), onAddressed: () => this.ctx.services.tryGet('brain')?.warm(),
      onSpoken: (p) => { if (!this.kept()) return; this.ctx.db.prepare('insert into speech_log(id, turn_id, text, heard, ts) values(?,?,?,?,?)').run(randomUUID(), this.turnId ?? null, p.text, p.heard ? 1 : 0, Date.now()); },
    });
    this.session = { conn, s }; turn({ do: 'ready' });
  }
  private end(): void { const s = this.session; this.session = undefined; s?.s.close(); this.state = 'off'; this.muted = false; this.push(); }

  async control(action: string, conn: Conn): Promise<void> {
    const mine = this.session?.conn === conn;
    if (action === 'start') { try { await this.prepare(); this.begin(conn); } catch (e) { conn.send({ type: 'voice.turn', do: 'error', message: (e as Error).message }); } this.push(); }
    else if (action === 'stop') { if (mine) this.end(); }
    else if (action === 'mute' || action === 'unmute') { this.muted = action === 'mute'; if (this.muted) this.session?.s.muted(); this.push(); }
    else if (action === 'hush') this.hush();
  }
  page(m: VoicePageMessage, conn: Conn): Promise<void> | void {
    if (m.do === 'conversation') {
      // A command from another tab must never redirect the next spoken turn.
      if (this.session?.conn === conn) this.session.chat = { id: m.id, incognito: !!m.incognito };
      return;
    }
    if (this.session?.conn !== conn) return; if (m.do === 'state') { this.state = m.state; this.push(); return; } return this.session.s.message(m);
  }
  mic(data: Uint8Array, tag: number, conn: Conn): void { if (this.session?.conn === conn && !this.muted) this.session.s.frame(tag, data); }
  closed(conn: Conn): void { if (this.session?.conn === conn) this.end(); }

  /* ---------- talking to the brain ---------- */
  private turnId?: string; private spokenIn?: string;
  /** Private chats leave no row in the database, so what was said in them is not written down either. */
  private kept(): boolean { return !!this.spokenIn && !!this.ctx.db.prepare('select 1 from conversations where id=? and incognito=0').get(this.spokenIn); }
  private where(): string {
    this.conversation ??= (this.ctx.db.prepare('select id from conversations where incognito=0 and updated>? order by updated desc limit 1').get(Date.now() - 12 * 3600_000) as { id: string } | undefined)?.id ?? randomUUID(); return this.conversation;
  }
  seen(id: string): void { this.conversation = id; }
  /** Send the words the same way as typed ones, and yield the answer as it is written. */
  private left?: string;
  private async *ask(text: string, signal: AbortSignal): AsyncGenerator<string> {
    const brain = this.ctx.services.tryGet('brain'); if (!brain) { yield 'My brain is not connected yet. Please check the start page.'; return; }
    const chat = this.session?.chat, conversationId = chat?.id ?? this.where(), { bus } = this.ctx; this.spokenIn = conversationId; const q: string[] = []; let wake = () => {}, over = false, turnId: string | undefined, wrote = false, told = false;
    const put = (t?: string, end = false) => { if (t) { q.push(t); wrote = true; } over ||= end; wake(); };
    const off = [
      bus.on('lane', (e) => { if (e.conversationId === conversationId && e.text === text && e.result.handled) put(e.result.say ?? (e.result.ok ? '' : 'That did not work.'), true); }),
      bus.on('turn.start', (e) => { if (e.conversationId === conversationId && e.source === 'voice' && !turnId) this.turnId = turnId = e.turnId; }),
      bus.on('turn.status', (e) => { if (e.turnId === turnId && e.status === 'thinking' && e.note && !wrote && !told) { told = true; q.push(`${e.note} `); wake(); } }), // silence for ten seconds, said once
      bus.on('turn.text', (e) => { if (e.turnId === turnId) put(e.delta); }),
      bus.on('turn.end', (e) => { if (e.turnId === turnId) put(e.reason === 'done' || e.reason === 'aborted' || (wrote && !e.error) ? undefined : e.error?.message ? ` ${e.error.message}` : ' I could not finish that.', true); })];
    const stop = () => { if (!over) { if (GOES_ON.test(String((signal.reason as Error | undefined)?.message)) && this.ctx.services.tryGet('fastlane')?.atWork?.(conversationId)) this.left = conversationId; /* he speaks again while the screen is at work: what he says decides (brain.send), and "stop" ends it below */ else brain.stop(conversationId); } wake(); }; signal.addEventListener('abort', stop, { once: true });
    try {
      const sent = brain.send({ conversationId, text, source: 'voice', incognito: chat?.incognito }).then((r) => { turnId ??= r.turnId; }, (e: Error) => put(e.message, true)); void sent;
      while (!signal.aborted) { const t = q.shift(); if (t !== undefined) { yield t; continue; } if (over) return; await new Promise<void>((r) => { wake = r; if (q.length || over || signal.aborted) r(); }); }
    } finally { signal.removeEventListener('abort', stop); for (const f of off) f(); }
  }

  /* ---------- service ---------- */
  say(text: string, o: { interrupt?: boolean } = {}): void {
    const s = this.session?.s, t = text.trim(); if (!s || !t || !this.cfg.speakReplies || (t === this.lastSaid.text && Date.now() - this.lastSaid.at < 15_000)) return; // two parts may report the same thing
    this.lastSaid = { text: t, at: Date.now() }; void s.announce(t, o.interrupt);
  }
  hush(): void { if (!this.session) return; this.session.conn.send({ type: 'voice.hush' }); const s = this.session.s; setTimeout(() => s.hush(), 250).unref(); } // the page first tells how much was heard

  start(): void {
    const { bus } = this.ctx; this.readRemotes(); this.push();
    bus.on('turn.start', (e) => { if (e.source !== 'schedule') this.seen(e.conversationId); }); bus.on('lane', (e) => this.seen(e.conversationId));
    bus.on('stopped', () => this.hush()); // reminders and nudges: the schedule knows the quiet hours, so it calls say() itself
    bus.on('approval.request', ({ approval: a }) => this.session?.s.askApproval(a.id, a.title, this.cfg.approveByVoice && a.risk <= 2 && !CLICK_ONLY.has(a.kind))); bus.on('approval.resolved', (e) => this.session?.s.askDone(e.id));
    bus.on('settings', () => { if (this.host) this.prepare().catch(() => {}); });
    this.ctx.db.prepare('delete from speech_log where ts<?').run(Date.now() - 30 * 86400_000);
  }
  stop(): void { this.off.abort(new Error('Jarvis is closing.')); this.session?.s.close(); this.host?.close(); }

  /* ---------- routes ---------- */
  routes(): void {
    const { http, db, secrets } = this.ctx; const remote = () => Object.fromEntries((['stt', 'tts'] as const).map((k) => { const e = this.endpoint(k); return [k, e ? { ...e, hasKey: secrets.has(`voice:${k}`) } : null]; }));
    const choice = <T extends { id: string }>(v: T, engine: ModelId) => ({ ...v, ready: this.store.has(engine), mb: Math.round(sizeOf(engine) / 1e6), licence: MODELS[engine].licence });
    http.route('GET /api/voice', {}, () => { const { now, best } = this.plan(), c = this.cfg; return { status: this.status(), voices: VOICES.map((v) => choice(v, v.engine)), hearing: HEARING.map((h) => choice(h, h.id)), using: this.host ? { stt: this.host.sttId, tts: this.host.ttsId } : null, needMb: Math.ceil(this.store.missing(['browser', ...now]) / 1e6), laterMb: Math.ceil(this.store.missing([...best]) / 1e6), micId: c.micId, wakeWord: c.wakeWord, remote: remote() }; });
    http.route('POST /api/voice/download', {}, () => { this.prepare().catch(() => {}); return { ok: true }; });
    http.route('POST /api/voice/sample', { body: z.object({ voice: z.string().max(60) }) }, async (r) => {
      const v = VOICES.find((x) => x.id === r.body.voice); if (!v) throw new HttpError(404, 'That voice does not exist.'); if (!this.host && this.store.has('browser') && this.store.has(v.engine)) await this.prepare(); if (this.host?.ttsId !== v.engine) throw new HttpError(409, 'Choose this voice first; then its files are loaded.');
      const a = await this.host.tts.speak('Good evening. All systems are ready.', { voice: v.id, speed: this.cfg.speed }, r.signal); r.res.setHeader('content-type', 'audio/wav'); r.res.setHeader('cache-control', 'no-store'); r.res.end(wav(a.samples, a.rate)); return HANDLED;
    });
    http.route('PUT /api/voice/remote', { body: Remote }, (r) => {
      for (const k of ['stt', 'tts'] as const) {
        const e = r.body[k]; if (e === undefined) continue; const name = `voice:${k}`, before = this.endpoint(k); if (!e) { db.prepare('delete from voice_remote where kind=?').run(k); if (secrets.has(name)) secrets.delete(name); continue; }
        const origin = new URL(e.baseURL).origin; if (before && new URL(before.baseURL).origin !== origin && !e.key && secrets.has(name)) secrets.delete(name); // a saved key never moves to another place
        db.prepare('insert into voice_remote(kind, base_url, model, voice) values(?,?,?,?) on conflict(kind) do update set base_url=excluded.base_url, model=excluded.model, voice=excluded.voice').run(k, e.baseURL, e.model, e.voice ?? ''); if (e.key) secrets.set(name, e.key, origin);
      }
      this.readRemotes(); this.push(); this.ctx.audit.add('owner', 'voice.remote', remote()); return { ok: true, remote: remote() };
    });
    const file = (res: import('node:http').ServerResponse, f: string) => { const st = fs.statSync(f, { throwIfNoEntry: false }); if (!st) throw new HttpError(404, 'That file is not here yet.'); res.setHeader('content-type', 'application/octet-stream'); res.setHeader('content-length', st.size); res.setHeader('cache-control', 'private, max-age=86400'); fs.createReadStream(f).on('error', () => res.destroy()).pipe(res); return HANDLED; };
    http.route('GET /api/voice/files/:name', {}, (r) => {
      const n = r.params.name!; // only the downloaded models the page needs; the rest is part of the page itself
      if (MODELS.browser.files.some((f) => f.path === n)) return file(r.res, path.join(this.store.folder('browser'), n)); throw new HttpError(404, 'not found');
    });
  }
}

export default defineModule({
  id: 'voice',
  migrations: [{ id: 'voice-remote-1', sql: 'create table voice_remote(kind text primary key, base_url text not null, model text not null, voice text) without rowid;' }],
  register(ctx) {
    const v = new Voice(ctx); ctx.services.provide('voice', v); v.routes();
    ctx.ws.on('voice.control', (m, c) => v.control(m.action, c)); ctx.ws.onCustom('voice.page', PageMessage, (m, c) => v.page(m, c)); ctx.ws.onBinary(Channel.mic, (d, t, c) => v.mic(d, t, c)); ctx.ws.onClose((c) => v.closed(c));
    ctx.onStop(() => v.stop()); starts.set(ctx, v);
  },
  start(ctx) { starts.get(ctx)?.start(); },
});
const starts = new WeakMap<ModuleContext, Voice>();
