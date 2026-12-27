/** One page's voice conversation: decides whether speech was meant for Jarvis, speaks the reply sentence by sentence, handles interruptions. */
import type { SpeechItem, VoicePageMessage, VoiceTurn } from '../../shared/index.ts';
import { Chunker, speakable } from './chunker.ts';
import type { SpeakOptions, Stt, Tts } from './engines.ts';
import { BACKCHANNEL, MUTE, NO, STOP, STOP_ALL, WHOLE, YES, hasDecoy, isEcho, names, unfinished, wake } from './wake-text.ts';

export type SessionDeps = {
  /** Read each time, so a new engine or voice takes over between sentences. */
  engines(): { stt: Stt; /** an online service the owner chose; gets only speech that was meant for Jarvis */ better?: Stt; tts: Tts; speak: SpeakOptions };
  brain(text: string, signal: AbortSignal): AsyncIterable<string>;
  send(e: VoiceTurn): void;
  transcript(t: { utteranceId: string; text: string; final: boolean }): void;
  speech(item: SpeechItem, pcm: Float32Array): void;
  options(): { wakeWord: boolean; speakReplies: boolean };
  /** Words so far, only once we know they are meant for us. */
  onPartial?(text: string): void;
  /** these words are an order of their own, to be done after or beside the one that is at work */
  another?(text: string): boolean;
  /** a complete order that a rule knows. 'now': it only shows something, no need to wait for a longer silence. 'soon': a second of silence is enough, whatever the melody says */
  whole?(text: string): 'now' | 'soon' | undefined;
  /** Someone is talking to us: warm the connection up. */
  onAddressed?(): void;
  /** What was really said aloud, for an honest history. */
  onSpoken?(s: { id: string; text: string; heard: boolean }): void;
  followUpMs?: number; now?: () => number;
};
type Part = { n: number; text: string; ms: number; /** played to its end, and written down */ said?: boolean };
type Reply = { id: string; user: string; ctl: AbortController; parts: Part[]; done: boolean; sent: boolean; endedAt: number; say?: (t: string, /** also when replies are not spoken */ must?: boolean) => void };
type Ask = { id: string; text: string; at: number; /** when its question was played to the end; a yes before that answers something else */ heardAt?: number; allowYes: boolean };
type Heard = { text: string; ms: number };
const FRAME_MS = 32, KEEP_FRAMES = 1300, MAX_TURN = 16000 * 60;
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
export type HeardAction = Extract<VoiceTurn, { do: 'heard' }>['action'];

export class VoiceSession {
  private d: Required<Pick<SessionDeps, 'followUpMs' | 'now'>> & SessionDeps;
  private reply?: Reply; private frames = new Map<number, Float32Array>(); private segs: Float32Array[] = []; private acoustic = false; private over = false;
  private text: Promise<Heard> = Promise.resolve({ text: '', ms: 0 }); private segNo = 0; private lull?: { from: number; to: number; text: Promise<Heard> };
  private open?: number; private partialAt = 0; private partialBusy = false; private lastFrame = 0; private warmed = false; private uid = 0;
  private awakeUntil = 0; private recent = ''; private recentAt = -1e12; private paused = 0; private judged = false; private cut = false; private byName = false; private asks: Ask[] = []; private answers?: Ask; private closed = false;
  static n = 0;
  constructor(d: SessionDeps) { this.d = { followUpMs: 8000, now: Date.now, ...d }; }

  private get active(): Reply | undefined { return this.reply && !this.reply.done ? this.reply : undefined; }
  get speaking(): boolean { return !!this.active?.parts.length; }
  get busy(): boolean { return !!this.active; }
  /** Still listening, or it was when this sentence began: a long wish must not be lost because it ended too late. */
  private get awake(): boolean { return this.d.now() < this.awakeUntil || (this.inTime !== undefined && (this.saidAt ?? this.d.now()) - this.inTime < 20_000); } private inTime?: number; /** its last words were spoken then: how long the ear needs to write them down is not the owner's fault */ private saidAt?: number;
  private listen(ms = this.d.followUpMs): void { this.awakeUntil = this.d.now() + ms; this.d.send({ do: 'listen', ms }); }

  /* ---------- from the page ---------- */
  frame(tag: number, data: Uint8Array): void {
    if (this.closed || data.byteLength !== 2048) return; // 512 samples of 16 kHz float32
    this.frames.set(tag, new Float32Array(new Uint8Array(data).buffer)); this.lastFrame = tag; this.frames.delete(tag - KEEP_FRAMES);
    if (this.frames.size > KEEP_FRAMES * 1.5) for (const k of this.frames.keys()) if (k < tag - KEEP_FRAMES || k > tag) this.frames.delete(k);
    if (this.open !== undefined && !this.lull && !this.partialBusy && tag - this.partialAt >= 19) void this.partial();
  }
  message(m: VoicePageMessage): Promise<void> | void {
    if (this.closed) return;
    switch (m.do) {
      case 'hearing': if (this.early?.from === m.from) this.early.more = true; this.begin(m.from, true); this.open = m.from; this.partialAt = m.from + 6; this.lull = undefined; break;
      case 'lull': this.begin(m.from); if (this.open === undefined) this.open = m.from; this.lull = { from: m.from, to: m.to, text: this.hear([...this.segs, this.audio(m.from, m.to)]) }; this.lull.text.catch(() => {}); break;
      case 'over': void this.soon(m.from, m.to); break;
      case 'wake': this.addressed(); break;
      case 'segment': this.onSegment(m); break;
      case 'endTurn': return this.onEndTurn();
      case 'paused': this.paused = m.playedMs; this.judged = false; break;
      case 'finished': if (this.reply?.id === m.id && this.reply.sent) this.finish(this.reply, Infinity); break;
      case 'said': { const p = this.active?.id === m.id ? this.reply!.parts.find((x) => x.n === m.n && !x.said) : undefined; if (p) { p.said = true; this.asked(p); this.d.onSpoken?.({ id: m.id, text: p.text, heard: true }); } break; } // not later: a reply can stay open for minutes while a question waits
      case 'stop': this.paused = m.playedMs; this.cancel('stopped'); break;
      case 'mic': this.byName = !m.echoCancelled; break;
      case 'listen': this.addressed(); this.listen(10_000); break;
    }
  }
  /** The owner starts to talk: what they say can only answer a question they have heard by now. */
  private begin(from: number, news = false): void { if ((news || this.open === undefined) && !this.segs.length) { const at = this.d.now() - Math.max(0, this.lastFrame - from) * FRAME_MS; this.inTime = at < this.awakeUntil ? at : undefined; } if (this.open !== from && !this.segs.length) this.answers = this.asks.findLast((a) => a.heardAt !== undefined && this.d.now() - a.heardAt < 60_000); }
  private asked(p: Part): void { const a = this.asks.find((x) => x.text === p.text); if (a) a.heardAt ??= this.d.now(); }
  private addressed(): void { if (!this.warmed) { this.warmed = true; this.d.onAddressed?.(); } }
  private audio(from: number, to: number): Float32Array {
    const parts: Float32Array[] = []; for (let i = Math.max(from, to - KEEP_FRAMES); i <= to; i++) { const f = this.frames.get(i); if (f) parts.push(f); } return join(parts);
  }
  private async hear(parts: Float32Array[]): Promise<Heard> { const a = join(parts), t = performance.now(); return { text: a.length < 1600 ? '' : await this.d.engines().stt.transcribe(a.subarray(-MAX_TURN)), ms: Math.round(performance.now() - t) }; }

  /** Words so far, while the owner is still talking. Shown and passed on only when they are meant for Jarvis. */
  private async partial(): Promise<void> {
    const from = this.open!, to = this.lastFrame, seg = this.segNo; if ((to - from) * FRAME_MS > 12_000) return;
    this.partialBusy = true; this.partialAt = to;
    try {
      const { text } = await this.hear([...this.segs, this.audio(from, to)]); if (this.segNo !== seg || this.open !== from || !text) return;
      // Without echo cancelling our own voice fills the microphone, so look for a stop word at the very end of what we hear.
      const tail = text.split(/[.!?,]\s+/).at(-1)!; if (this.active && this.byName && STOP.test(tail) && !isEcho(tail, this.recent)) { this.d.onPartial?.(tail); this.cancel('stop word'); return; }
      const w = wake(text, 'jarvis', this.acoustic), cmd = w.hit ? w.command : text; if (!this.meant(w.hit, text)) return;
      if (this.active && STOP.test(cmd) && !isEcho(text, this.recent)) { // the hands stop now. Speech is paused already, so the final words decide about it; silent work ends now too
        const talking = this.active.parts.some((p) => !p.said); this.d.onPartial?.(cmd); if (!talking) { this.cut = true; this.cancel('stop word'); } return;
      }
      this.addressed(); this.d.transcript({ utteranceId: `u${this.uid}`, text: cmd || text, final: false }); if (cmd) this.d.onPartial?.(cmd);
    } catch { /* the final words will tell */ } finally { this.partialBusy = false; }
  }
  /** Our own voice, picked up by the microphone, read out "Jarvis, ..." from a mail or a page. That is never an order; a stop always is. */
  private own(text: string, cmd: string): boolean { return !STOP.test(cmd) && !MUTE.test(cmd) && (this.active || this.over || this.d.now() - this.recentAt < 1500 ? isEcho(text, this.recent) || (this.byName && (this.over || !!this.active?.parts.some((p) => !p.said)) && names(this.recent)) : false); }
  private meant(named: boolean, text: string): boolean { if (named && this.own(text, wake(text, 'jarvis', this.acoustic).command)) return false; return this.active ? named || (!this.byName && !isEcho(text, this.recent) && !BACKCHANNEL.test(text)) : this.awake || (named && this.d.options().wakeWord); }

  /** An order that was begun at a short quiet, before the silence was long enough to be the end. `more`: the owner spoke on after it. */
  private early?: { from: number; cmd: string; more?: true };
  /** The melody says "over" after a fifth of a second. A complete order that a rule knows is begun then; everything else waits for the longer silence. When the owner speaks on, only what is new is done, or the whole sentence takes its place. */
  private async soon(from: number, to: number): Promise<void> {
    const l = this.lull; if (!l || l.from !== from || l.to !== to || this.segs.length || this.active?.parts.length || this.d.engines().better) return;
    const r = await l.text.catch(() => undefined); if (!r || this.closed || this.lull !== l || this.open !== from || this.active?.parts.length) return; const { action, cmd } = this.classify(r.text); if (action !== 'command' || unfinished(cmd) || JOINS.test(cmd)) return;
    if (this.early?.from === from) { if (same(this.early.cmd, cmd)) delete this.early.more; return; } if (this.d.whole?.(cmd) !== 'now') return;
    this.early = { from, cmd }; this.d.transcript({ utteranceId: `u${this.uid}`, text: cmd, final: true }); this.d.send({ do: 'heard', action, sttMs: r.ms, text: cmd }); this.order(cmd);
  }
  private order(cmd: string): void {
    const p = this.reply; // the thought went on just after we started thinking: answer the whole of it
    const joined = p?.user && !p.parts.length && !this.d.another?.(cmd) /* an order of its own while the first is being done */ && this.d.now() - p.endedAt < 2500 ? `${p.user} ${cmd}` : cmd;
    this.cancel('new request'); void this.respond(joined, this.d.brain);
  }

  private onSegment(m: Extract<VoicePageMessage, { do: 'segment' }>): void {
    const e = this.early?.from === m.from ? this.early : (this.early = undefined);
    if (e && !e.more) { this.open = undefined; this.lull = undefined; this.partialAt = 0; this.early = undefined; this.reset(); this.ended = ++this.segNo; return; } // it was done at the short quiet
    this.begin(m.from); this.saidAt = this.d.now(); const l = this.lull, reuse = l && m.lull === l.to && l.from === m.from; this.open = undefined; this.lull = undefined; this.segNo++; this.partialAt = 0;
    const a = this.audio(m.from, m.to); this.text = reuse ? l.text : this.hear([...this.segs, a]); this.segs.push(a);
    this.acoustic ||= m.acoustic; this.over ||= m.over; if (this.active && !e) { this.paused = m.playedMs; this.judged = false; }
    const seg = this.segNo; this.text.then((r) => { if (!e) this.judgeInterruption(r); if (seg === this.segNo && this.open === undefined) { const c = this.classify(r.text); if (c.action !== 'command') return; if (this.segs.length === 1 && WHOLE.test(c.cmd)) return void this.onEndTurn(); const w = unfinished(c.cmd) || JOINS.test(c.cmd) ? undefined : this.d.whole?.(c.cmd); if (w === 'now') void this.onEndTurn(); else if (w) setTimeout(() => { if (seg === this.segNo && this.open === undefined && !this.closed) void this.onEndTurn(); }, Math.max(0, SURE - 420 - r.ms)).unref(); } }, () => {});
  }
  private classify(text: string): { action: HeardAction; cmd: string; yes?: boolean; /** the question that was answered */ id?: string } {
    const o = this.d.options(), w = wake(text, 'jarvis', this.acoustic), cmd = w.hit ? w.command : text, busy = !!this.active, echo = this.d.now() - this.recentAt < 10_000 && isEcho(text, this.recent) && (busy || this.over || this.d.now() - this.recentAt < 1500);
    if (!text && !w.hit) return { action: 'empty', cmd: '' };
    const heard = this.answers && this.asks.includes(this.answers) ? this.answers : undefined, ask = heard ?? this.asks.findLast((a) => this.d.now() - (a.heardAt ?? a.at) < 60_000);
    if (ask && (!this.over || !echo) && NO.test(cmd)) return { action: 'answer', cmd, yes: false, id: ask.id };
    // A yes counts only when the voice was silent, so the question itself or its echo can never be the answer.
    if (heard?.allowYes && !this.over && !this.byName && YES.test(cmd)) return { action: 'answer', cmd, yes: true, id: heard.id };
    if (ask && !ask.allowYes && !this.over && YES.test(cmd)) return { action: 'nod', cmd: 'needs a click' };
    if (w.hit && this.own(text, cmd)) return { action: 'echo', cmd: '' };
    if (!w.hit && busy && this.acoustic && !hasDecoy(text) && !(this.over && names(this.recent))) return { action: 'awake', cmd: '' }; // name heard under our own voice, words unclear: be quiet and listen
    if (!w.hit && echo) return { action: 'echo', cmd: '' };
    const named = w.hit && (o.wakeWord || busy || this.awake);
    if ((STOP.test(cmd) || MUTE.test(cmd)) && (busy || named || this.awake)) return { action: 'stop', cmd };
    if (busy && !named && BACKCHANNEL.test(text) && !this.answering()) return { action: 'nod', cmd: '' };
    if (!named && (this.byName && (busy || this.over) ? true : !busy && !this.awake)) return { action: 'no-wake', cmd: '' };
    return cmd ? { action: 'command', cmd } : { action: 'awake', cmd: '' };
  }
  /** "Yes" spoken over the final question of a reply is an answer, not a nod. */
  private answering(): boolean { const p = this.reply?.parts ?? [], last = p.at(-1); return !!last?.text.trim().endsWith('?') && this.paused > p.reduce((a, x) => a + x.ms, 0) - last.ms; }
  /** The page has paused our reply because it heard speech. Give up the reply, or carry on? */
  private judgeInterruption({ text }: Heard): void {
    const r = this.active; if (!r || this.judged) return; this.judged = true;
    const { action } = this.classify(text);
    if (action === 'command' || action === 'stop' || action === 'awake') { this.cut = true; this.cancel('interrupted'); } else { if (r.parts.length) this.recentAt = this.d.now(); this.d.send({ do: 'resume', id: r.id }); }
  }
  private async onEndTurn(): Promise<void> {
    if (this.ended === this.segNo) return; // it was whole at the first pause and is done already
    const seg = this.segNo; let r: Heard;
    try { r = await this.text; } catch (e) { this.reset(); this.d.send({ do: 'heard', action: 'empty', sttMs: 0 }); this.d.send({ do: 'error', message: `Could not turn speech into text. ${(e as Error).message}` }); return; }
    const better = this.d.engines().better;
    if (better && ['command', 'awake'].includes(this.classify(r.text).action)) try { const text = await better.transcribe(join(this.segs)); if (text) r = { ...r, text }; } catch { /* its wrapper already said so; the local words stand */ }
    if (unfinished(r.text)) await wait(1800);
    if (seg !== this.segNo || this.open !== undefined || this.closed || this.ended === seg) return; // more speech came while we were transcribing
    const hadReply = !!this.active || this.cut, was = this.early; let { action, cmd, yes, id } = this.classify(r.text), alone = false; const utteranceId = `u${this.uid}`; this.early = undefined; this.reset(); this.ended = seg;
    if (was && action === 'command') { if (same(was.cmd, cmd)) return; const rest = after(was.cmd, cmd); if (rest && STOP.test(rest)) { action = 'stop'; cmd = rest; } else if (rest && this.d.another?.(rest)) cmd = rest; else alone = true; } // the first part is being done: only what is new, or the whole sentence in its place
    const mine = action === 'command' || action === 'stop' || action === 'answer';
    if (mine) this.d.transcript({ utteranceId, text: cmd, final: true });
    this.d.send({ do: 'heard', action, sttMs: r.ms, ...(mine ? { text: cmd } : {}) });
    if (action === 'nod' && cmd) { const t = 'That one needs a click.'; if (this.active?.say) this.active.say(t); else void this.announce(t); }
    if (action === 'answer') { this.askDone(id!); this.d.send({ do: 'answer', approvalId: id!, yes: !!yes }); if (this.active) this.d.send({ do: 'resume', id: this.active.id }); }
    else if (action === 'stop') {
      this.cancel('stop word'); if (MUTE.test(cmd)) { this.awakeUntil = 0; this.d.send({ do: 'mute' }); return; }
      if (!hadReply || STOP_ALL.test(cmd)) this.d.send({ do: 'stop-all' }); // nothing was being said, so it means the work
      this.listen();
    } else if (action === 'awake') { this.cancel('interrupted'); this.listen(); }
    else if (action === 'command') {
      if (alone) { this.cancel('new request'); void this.respond(cmd, this.d.brain); } else this.order(cmd);
    }
  }
  private ended = -1;
  private reset(): void { this.inTime = undefined; this.saidAt = undefined; this.segs = []; this.acoustic = false; this.over = false; this.judged = false; this.cut = false; this.warmed = false; this.uid++; }

  /* ---------- speaking ---------- */
  /** Say something nobody asked for right now (reminders, finished work). Waits for a pause. */
  async announce(text: string, interrupt = false, /** in one piece */ whole = false): Promise<void> {
    if (interrupt) this.cancel('something urgent');
    const until = this.d.now() + 120_000; while (!this.closed && (this.active || this.open !== undefined || this.segs.length) && this.d.now() < until) await wait(150);
    if (this.closed) return; return this.respond('', async function* () { if (!whole) yield text; }, whole ? text : '');
  }
  /** A question that needs the owner's yes or no, said inside the current reply when there is one. */
  askApproval(id: string, title: string, allowYes: boolean): void {
    const t = speakable(allowYes ? `I need your OK. ${title} Say yes or no.` : `I need your OK. ${title} Please click to allow it.`); this.asks.push({ id, text: t, at: this.d.now(), allowYes });
    const r = this.active; if (r?.say) r.say(t, allowYes); else void this.announce(t, false, true);
  }
  askDone(id: string): void { this.asks = this.asks.filter((a) => a.id !== id); }
  /** The microphone was turned off in the middle of a word: nothing more of it will come, so nobody waits for its end. */
  muted(): void { this.open = undefined; this.lull = undefined; this.segNo++; this.reset(); if (this.active) this.d.send({ do: 'resume', id: this.active.id }); }
  hush(): void { this.cancel('stopped'); }
  close(): void { this.cancel('voice is off'); this.closed = true; this.frames.clear(); }

  private cancel(why: string): void { const r = this.active; if (!r) return; r.ctl.abort(new DOMException(why, 'AbortError')); this.finish(r, this.paused); this.d.send({ do: 'cancel', id: r.id, why }); }
  private finish(r: Reply, playedMs: number): void {
    if (r.done) return; r.done = true; let left = playedMs;
    for (const p of r.parts) {
      if (p.said) { left -= p.ms; continue; } const heard = left >= p.ms; if (heard) this.asked(p); const w = p.text.split(' '), text = heard ? p.text : w.slice(0, Math.max(0, Math.floor((left / p.ms) * w.length))).join(' ');
      if (text) this.d.onSpoken?.({ id: r.id, text, heard }); left -= p.ms;
    }
    if (r.parts.length) this.recentAt = this.d.now(); this.paused = 0; this.listen(r.user && !this.d.options().speakReplies ? this.d.followUpMs * 1.5 : undefined); // a silent answer has to be read first; a spoken one gives that time by itself
  }
  private async respond(user: string, brain: SessionDeps['brain'], first = ''): Promise<void> {
    const r: Reply = (this.reply = { id: `s${++VoiceSession.n}`, user, ctl: new AbortController(), parts: [], done: false, sent: false, endedAt: this.d.now() }), { signal } = r.ctl;
    this.recent = ''; this.paused = 0; let queue: Promise<void> = Promise.resolve(), failed = false; const aloud = !user || this.d.options().speakReplies;
    const say = (text: string, must = false) => {
      queue = queue.then(async () => {
        if (signal.aborted || !(aloud || must)) return; const { tts, speak } = this.d.engines();
        try {
          const a = await tts.speak(text, speak, signal); if (signal.aborted) return; const n = ++VoiceSession.n;
          r.parts.push({ n, text, ms: (a.samples.length / a.rate) * 1000 }); this.recent += ' ' + text; this.recentAt = this.d.now(); this.d.speech({ id: r.id, n, text, sampleRate: a.rate }, a.samples);
        } catch (e) { if (!signal.aborted && !failed) { failed = true; this.d.send({ do: 'error', message: `Could not speak. ${(e as Error).message}` }); } }
      });
    };
    r.say = say; // no words to fill the wait: the owner asked for silence until there is an answer. The page shows that Jarvis works
    if (first) say(first); try { const c = new Chunker(say); for await (const t of brain(user, signal)) { if (signal.aborted) return; c.push(t); } if (signal.aborted) return; c.end(); }
    catch (e) { if (signal.aborted) return; say(`Sorry, that did not work. ${(e as Error).message}`); }
    await queue; if (signal.aborted) return;
    r.sent = true; this.d.send({ do: 'done', id: r.id }); if (!r.parts.length) this.finish(r, 0);
  }
}
/** ms of silence after which a complete order is over, also when the melody says that more is coming: the page would hold it for 2.5 s. The longest pauses in the middle of a sentence are shorter (tests/voice/pauses.test.ts). */
const SURE = 1000;
/** Ends in a word that joins, English or Hinglish: more is coming, whatever the melody says. */
const JOINS = /\b(?:and|then|or|but|with|of|the|a|an|to|in|on|at|for|from|by|as|named|called|aur|phir|ya|lekin|ka|ki|ke|ko|me|mein|se|par|pe|wala|wali)[\s,.!…-]*$/i;
/** The same words, whatever the marks. And what was said after them. */
const plain = (s: string): string[] => s.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? [], same = (a: string, b: string): boolean => plain(a).join(' ') === plain(b).join(' ');
const after = (a: string, b: string): string | undefined => { const x = plain(a), all = [...b.matchAll(/[\p{L}\p{N}']+/gu)]; return all.length > x.length && x.every((w, i) => all[i]![0].toLowerCase() === w) ? b.slice(all[x.length]!.index).trim() : undefined; };
export function join(parts: Float32Array[]): Float32Array { if (parts.length === 1) return parts[0]!; const out = new Float32Array(parts.reduce((a, p) => a + p.length, 0)); let i = 0; for (const p of parts) { out.set(p, i); i += p.length; } return out; }
