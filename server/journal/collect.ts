/**
 * Listens to what happens anyway (the event bus) and makes one row of each thing asked. Nothing waits for it: during the work it only notes times,
 * and cleaning, checking and writing come after the answer is there.
 */
import { randomUUID } from 'node:crypto';
import { errorText, type ActionKind, type EventOf, type FastResult, type JournalResult, type JournalRow, type JournalSource, type JournalStep, type JournalWay, type ProtocolRun } from '../../shared/index.ts';
import type { BusType } from '../core/bus.ts';
import type { ModuleContext } from '../core/module.ts';
import { command, sim } from '../fastlane/text.ts';
import { STOP } from '../fastlane/grammar.ts';
import { dayOf, SLOW, type Book } from './book.ts';
import { asked, mask, programsIn, reasonOf } from './words.ts';

/** While it is going on: raw words, only in memory. */
type Open = { id: string; ts: number; t0: number; raw: string; own: boolean; source: JournalSource; conversationId?: string; runId?: string; missionId?: string; way: JournalWay; steps: { what: string; ms: number; ok: boolean; why?: string; on: JournalStep['on'] }[]; apps: Set<string>; waited: number; no?: boolean; acted?: { ok: boolean; why: string }; protocol?: boolean; speech?: { ms: number; engine: string; text: string }; result?: JournalResult; reason?: string; fault?: JournalRow['fault']; ms?: number; /** made by code, not by the owner: every word is checked */ foreign?: boolean };
type Before = { id: string; key: string; end: number; result: JournalResult };
const STEPS = 20, AGAIN = 60_000, AFTER = 250;
/** Saying these twice is how they are used. */
const STEPPER = /\b(volume|louder|quieter|brightness|brighter|darker|next|previous|scroll|page (up|down)|undo|back|again|more|skip|zoom|awaz|awaaz|agla|pichla|neeche|upar|yes|ok|okay|continue)\b/i;
const FIX = /^(?:no+|nahi+n?|nah|wrong|galat|not (?:that|this|the)|i (?:said|meant)|that(?:'?s| is| was) (?:wrong|not)|maine (?:kaha|bola)|arre|नहीं|गलत)\b(?! (?:thanks|thank you|problem|need|worries))/iu;
const ACT = new Set<string>(['local', 'write', 'send', 'buy', 'delete', 'secret', 'shell', 'unclear', 'external'] satisfies ActionKind[]);
/** The AI service, the internet or the plan was the trouble, not Jarvis. */
const model = (kind: string): boolean => kind !== 'unknown' && kind !== 'bad-request' && kind !== 'aborted' && kind !== 'context-too-long' && kind !== 'unsupported';

export class Collector {
  private ctx: ModuleContext; private book: Book; private version: string; private wrote: (n: number) => void;
  private open = new Map<string, Open>(); private calls = new Map<string, { o: Open; what: string; kind: string; name: string }>(); private asks = new Map<string, { o: Open; at: number }>(); private runs = new Map<string, Open>();
  private done: Open[] = []; private timer?: NodeJS.Timeout; private last?: Before; private heard?: { ms: number; engine: string; text: string; at: number };
  constructor(ctx: ModuleContext, book: Book, version: string, wrote: (n: number) => void) { this.ctx = ctx; this.book = book; this.version = version; this.wrote = wrote; }
  private redact = (s: string): string => this.ctx.secrets.redact(s);
  get on(): boolean { return this.ctx.settings.get().improve.learn; }

  listen(): void {
    const on = <T extends BusType>(t: T, f: (e: EventOf<T>) => void): void => this.ctx.onStop(this.ctx.bus.on(t, (e) => { try { f(e); } catch (x) { this.ctx.log.warn('[journal]', errorText(x)); } }));
    on('chat.message', ({ message: m }) => {
      if (m.role !== 'user' || m.origin === 'untrusted' || !m.text || !this.on) return; const voice = m.source === 'voice', h = voice && this.heard && Date.now() - this.heard.at < 8000 ? this.heard : undefined; if (voice) this.heard = undefined;
      this.open.set(m.conversationId, { ...this.fresh(m.text, m.origin !== 'owner' ? 'self' : voice ? 'spoken' : 'typed', m.origin === 'owner'), conversationId: m.conversationId, ...(h ? { speech: h } : {}) });
    });
    on('turn.start', (e) => { const o = this.open.get(e.conversationId); if (o) { o.runId = e.runId; o.way = 'chat'; o.steps.length = 0; delete o.acted; } });
    on('lane', (e) => { const o = this.open.get(e.conversationId); if (o && e.result.handled) this.lane(o, e.result); });
    on('turn.end', (e) => {
      const o = this.open.get(e.conversationId); if (!o) return; const bad = o.acted && !o.acted.ok ? o.acted.why : undefined, k = e.error?.kind ?? 'unknown';
      if (e.reason === 'done' || e.reason === 'length') this.end(o, o.no && bad !== undefined ? 'no' : bad !== undefined ? 'failed' : 'done', bad ?? '', e.totalMs);
      else if (e.reason === 'aborted') this.end(o, 'stopped', 'Stopped, or you said something new.', e.totalMs); else if (e.reason === 'refused') this.end(o, 'refused', 'The AI service did not want to answer this.', e.totalMs, 'model');
      else if (e.reason === 'error') this.end(o, 'failed', e.error?.message ?? '', e.totalMs, model(k) ? 'model' : ''); else this.end(o, 'failed', e.reason === 'budget' ? 'It needed more words than one answer may use.' : 'It needed more steps than one answer may use.', e.totalMs);
    });
    on('tool.start', (e) => { const o = e.missionId || e.agentId ? undefined : this.of(e.runId, e.conversationId); if (o) this.calls.set(e.callId, { o, what: e.title, kind: e.kind, name: e.name }); });
    on('tool.end', (e) => {
      const c = this.calls.get(e.callId); if (!c) return; this.calls.delete(e.callId); const { o } = c, half = e.ok && e.summary.startsWith('Not finished:'), ok = e.ok && !half;
      const flow = this.ctx.tools.get(c.name)?.flow, why = ok ? '' : e.refused === 'owner' ? 'You said no.' : flow?.returnsUntrusted || flow?.readsPrivate ? 'It did not work. The reason holds text from outside, so it is not kept here.' : half ? e.summary.slice(13) : e.summary;
      this.step(o, { what: c.what, ms: e.ms, ok, on: 'tool', ...(why ? { why } : {}) }); if (e.refused === 'owner') o.no = true; if (ACT.has(c.kind) || !ok) o.acted = ok ? { ok, why: '' } : ACT.has(c.kind) ? { ok, why } : o.acted;
    });
    on('screen.action', (e) => { const o = this.of(e.runId, this.ctx.runs.get(e.runId)?.conversationId); if (!o) return; this.step(o, { what: e.text, ms: e.ms, ok: e.ok, on: 'screen' }); const app = this.ctx.services.tryGet('screen')?.front()?.app; if (app) o.apps.add(app.replace(/\.exe$/i, '')); });
    on('approval.request', (e) => { const o = e.approval.agentId ? undefined : this.of(e.approval.runId, this.ctx.runs.get(e.approval.runId)?.conversationId); if (o) this.asks.set(e.approval.id, { o, at: performance.now() }); });
    on('approval.resolved', (e) => { const a = this.asks.get(e.id); if (!a || e.status === 'pending') return; this.asks.delete(e.id); const ms = performance.now() - a.at; a.o.waited += ms; a.o.no = e.status === 'denied'; this.step(a.o, { what: 'Asked you', ms: Math.round(ms), ok: e.status === 'approved' || e.status === 'used', on: 'owner' }); });
    on('protocol.run', ({ run }) => this.protocol(run));
    on('mission', ({ mission: m }) => {
      if (m.state !== 'done' && m.state !== 'failed' && m.state !== 'stopped') return; if (!this.on || this.done.some((o) => o.missionId === m.id) || this.book.mission(m.id)?.result === m.state) return;
      const by = (() => { try { return (JSON.parse((this.ctx.db.prepare('select plan from missions where id=?').pluck().get(m.id) as string | undefined) ?? '{}') as { by?: string }).by; } catch { return undefined; } })(), own = by === 'owner';
      const o: Open = { ...this.fresh(m.goal, m.conversationId ? 'typed' : 'click', own), id: `mission-${m.id}`, ts: m.created, way: 'mission', missionId: m.id, ...(m.conversationId ? { conversationId: m.conversationId } : {}), ...(own ? {} : { foreign: true }) }; this.end(o, m.state, m.error ?? '', (m.ended ?? Date.now()) - m.created);
    });
    on('settings', () => { if (!this.on) { this.open.clear(); this.done.length = 0; this.calls.clear(); this.asks.clear(); this.runs.clear(); this.last = this.heard = undefined; } });
  }
  /** What the microphone understood, just before the words are sent as a message. Only words that were meant for Jarvis. */
  spoken(s: { text: string; ms: number; engine: string }): void { if (this.on) this.heard = { ...s, at: Date.now() }; }

  private fresh(raw: string, source: JournalSource, own: boolean): Open { return { id: randomUUID(), ts: Date.now(), t0: performance.now(), raw, own, source, way: 'chat', steps: [], apps: new Set(), waited: 0 }; }
  private of(runId: string, conversationId?: string): Open | undefined { const o = (conversationId ? this.open.get(conversationId) : undefined) ?? this.runs.get(runId); if (o) o.runId ??= runId; return o; }
  private step(o: Open, s: Open['steps'][number]): void { if (!o.protocol && o.steps.length < STEPS) o.steps.push(s); }
  private lane(o: Open, r: Extract<FastResult, { handled: true }>): void {
    o.way = r.lane === 'macro' ? 'recipe' : r.lane; this.end(o, r.ok ? 'done' : r.why ?? (o.no ? 'no' : r.lane === 'protocol' && !o.protocol ? 'unclear' : 'failed'), r.ok ? '' : r.say ?? '', r.ms);
  }
  private protocol(run: ProtocolRun): void {
    if (!this.on) return; let o = this.runs.get(run.id);
    if (!o) { const chat = run.because ? undefined : [...this.open.values()].findLast((x) => !x.protocol && x.ts <= run.started); if (!chat && run.state !== 'running') return; o = chat ?? { ...this.fresh(run.name, run.because ? 'self' : 'click', false), id: `protocol-${run.id}`, way: 'protocol' }; o.protocol = true; this.runs.set(run.id, o); }
    if (run.state === 'running') return; this.runs.delete(run.id); const { protocol: _, ...rest } = o;
    o.steps = run.rows.slice(0, STEPS).map((r) => ({ what: asked(r.text), ms: r.ms ?? 0, ok: r.state === 'done', on: 'self' as const, ...(r.note && r.state !== 'done' ? { why: r.note } : {}) }));
    if (!rest.conversationId) { const bad = run.rows.find((r) => r.state === 'failed'); this.end(o, run.state, run.state === 'done' ? '' : bad?.note ?? '', run.ms); }
  }
  private end(o: Open, result: JournalResult, reason: string, ms = performance.now() - o.t0, fault: JournalRow['fault'] = ''): void {
    if (o.result) return; Object.assign(o, { result, reason, ms, fault }); if (o.conversationId && this.open.get(o.conversationId) === o) this.open.delete(o.conversationId);
    this.done.push(o); this.timer ??= setTimeout(() => this.flush(), AFTER).unref();
  }

  /** After the answer: check that it may be kept, clean it, write it. */
  flush(): void {
    clearTimeout(this.timer); this.timer = undefined; const list = this.done.splice(0); if (!list.length || !this.on) return; let n = 0;
    for (const o of list) try { if (this.write(o)) n++; } catch (e) { this.ctx.log.warn('[journal]', errorText(e)); }
    for (const m of [this.calls, this.asks]) if (m.size > 500) m.clear(); if (n) this.wrote(n);
  }
  /** A private chat has no row among the conversations, and one that was deleted has none any more. */
  private kept(conversationId: string): boolean { return !!this.ctx.db.prepare('select 1 from conversations where id=? and incognito=0').get(conversationId); }
  private write(o: Open): boolean {
    if (o.conversationId && !this.kept(o.conversationId)) return false; const redact = this.redact, said = asked(o.raw, redact), text = o.foreign ? mask(said) : said, clean = (s: string): string => reasonOf(redact(s), text), ms = Math.max(0, Math.round(o.ms ?? 0)), waited = Math.min(ms, Math.round(o.waited)), key = command(o.raw);
    if (!o.runId && o.conversationId) o.runId = this.ctx.db.prepare('select id from runs where conversation_id=? and started>=? and mission_id is null order by started limit 1').pluck().get(o.conversationId, o.ts) as string | undefined;
    const steps = o.steps.map((s): JournalStep => ({ what: s.on === 'owner' ? s.what : clean(s.what).slice(0, 120), ms: Math.round(s.ms), ok: s.ok, on: s.on, ...(s.why ? { why: clean(s.why) } : {}) }));
    this.book.add({
      id: o.id, ts: o.ts, day: dayOf(o.ts), source: o.source, own: o.own, text, way: o.way, result: o.result!, reason: o.result === 'done' ? '' : clean(o.reason ?? ''), fault: o.fault ?? '', ms, waited, slow: o.result !== 'stopped' && ms - waited > SLOW[o.way], steps, apps: [...new Set([...programsIn([text, ...steps.map((s) => s.what)].join(' ')), ...o.apps].map((a) => a.toLowerCase()))].slice(0, 8), version: this.version,
      ...(o.speech ? { speech: { ms: Math.round(o.speech.ms), engine: o.speech.engine, ...(command(o.speech.text) !== key ? { heard: asked(o.speech.text, redact) } : {}) } } : {}), ...(o.runId ? { runId: o.runId } : {}), ...(o.conversationId ? { conversationId: o.conversationId } : {}), ...(o.missionId ? { missionId: o.missionId } : {}),
    });
    if (o.own && o.way !== 'mission') {
      const b = this.last, near = b && o.ts - b.end < AGAIN && o.ts >= b.end - 2000 && !STOP.test(o.raw.trim());
      if (near) { const same = key === b.key && !STEPPER.test(key), like = b.result !== 'done' && b.result !== 'no' && sim(key, b.key) >= 0.6, fix = FIX.test(o.raw.trim()) && key.split(' ').length > 1; if (fix || same || like) this.book.again(b.id, fix ? 'corrected' : 'repeated', text); }
      if (!STOP.test(o.raw.trim())) this.last = { id: o.id, key, end: o.ts + ms, result: o.result! };
    }
    return true;
  }
  /** Jarvis ended in the middle of something. The run table still knows it. */
  crashed(now = Date.now()): number {
    if (!this.on) return 0; let n = 0;
    for (const r of this.ctx.db.prepare("select r.id, r.title, r.started, r.ended, r.conversation_id c, r.origin from runs r join conversations k on k.id=r.conversation_id and k.incognito=0 where r.status='interrupted' and r.ended>? and r.title is not null and r.origin in ('owner','voice') and r.parent_id is null and r.mission_id is null order by r.started desc limit 20").all(now - 5 * 60_000) as { id: string; title: string; started: number; ended: number; c: string; origin: string }[]) {
      const last = this.ctx.db.prepare('select max(ts) from messages where conversation_id=?').pluck().get(r.c) as number | null; if (this.book.has(r.id)) continue; const text = asked(r.title, this.redact);
      this.book.add({ id: r.id, ts: r.started, day: dayOf(r.started), source: r.origin === 'voice' ? 'spoken' : 'typed', own: r.title.length < 80, text, way: 'chat', result: 'failed', reason: 'I was closed or crashed in the middle of this.', fault: 'crash', ms: Math.max(0, Math.min((last ?? r.started) - r.started, 3_600_000)), waited: 0, slow: false, steps: [], apps: programsIn(text), version: this.version, runId: r.id, conversationId: r.c }); n++;
    }
    return n;
  }
}
