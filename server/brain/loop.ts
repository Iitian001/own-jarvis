/** The agent loop: model step, tools through the gate, next step. Retries, fallback, trimming and budgets live here, once for every provider. */
import { randomUUID } from 'node:crypto';
import type { Block, BrainError, BrainEvent, Effort, ToolCall, ToolDef, ToolResult, Usage } from '../../shared/index.ts';
import type { Providers, Route } from '../providers/service.ts';
import type { FoundCall, Msg, Part, StepEvent } from '../providers/wire.ts';

export type LoopInput = {
  chain: Route[]; instructions: string; /** `full`: this model may see private things */ before: Msg[] | ((full: boolean) => Msg[]); input: Msg;
  /** Is something private in it by now? Read before every step; from then on only models that may see it go on. */ private: () => boolean;
  /** Read again before every step, so tools found on the way can be used. */
  tools?: () => ToolDef[]; exec?: (c: ToolCall) => Promise<ToolResult>;
  /** After each round of tools, before the model sees the results. */ afterTools?: () => void;
  signal: AbortSignal; effort?: Effort; maxSteps?: number; /** total for the whole loop */ maxTokens?: number; /** for one answer */ maxAnswer?: number; schema?: object; cacheKey?: string;
  /** Helper agents and background work wait for a place, and do not try while the plan is used up. */ humble?: boolean; search?: boolean; /** Somebody else tries again when nothing comes, so this one does not. */ once?: boolean;
};
export type LoopResult = { reason: Extract<BrainEvent, { type: 'end' }>['reason']; error?: BrainError; text: string; usage: Usage; msgs: Msg[]; route?: Route; sources: { title: string; url: string }[] };

const SWITCH = new Set<BrainError['kind']>(['plan-limit', 'signed-out', 'auth', 'quota', 'rate-limit', 'overloaded', 'network', 'model-not-found', 'unsupported', 'context-too-long', 'blocked-address']);
const RETRY = new Set<BrainError['kind']>(['network', 'overloaded', 'rate-limit']);
const nap = (ms: number, s: AbortSignal) => new Promise<void>((ok) => { const t = setTimeout(end, ms); function end() { clearTimeout(t); s.removeEventListener('abort', end); ok(); } s.addEventListener('abort', end, { once: true }); });

const sizeOf = (p: Part): number => (p.type === 'text' ? p.text.length : p.type === 'image' ? 6000 : p.type === 'call' ? p.args.length + 60 : p.type === 'result' ? p.content.reduce((n, b) => n + (b.type === 'text' ? b.text.length : 6000), 40) : p.data.type === 'message' || p.data.type === 'function_call' ? 0 : JSON.stringify(p.data).length);
export const size = (msgs: Msg[]): number => msgs.reduce((n, m) => n + m.parts.reduce((k, p) => k + sizeOf(p), 20), 0);

/** With 3 pictures kept a scene was looked at again and again without end, because what had been looked at was gone (laptop, 28 Dec 2026).
 *  Makes room without breaking call/result pairs: old pictures first, then the oldest long tool results, then the oldest turns. */
export function trim(msgs: Msg[], limit: number, keepPictures = 8): Msg[] {
  let pics = 0; const small = (b: Block): Block => (b.type === 'image' ? { type: 'text', text: '[an older picture. You have looked at it already; what you found then still counts, so do not ask for it again unless something in it changed]' } : b);
  let out = msgs.toReversed().map((m) => ({ ...m, parts: m.parts.toReversed().map((p): Part => (p.type === 'image' ? (++pics > keepPictures ? small(p) : p) : p.type === 'result' ? { ...p, content: p.content.map((b) => (b.type === 'image' && ++pics > keepPictures ? small(b) : b)) } : p)).toReversed() })).toReversed();
  let n = size(out); if (n <= limit) return out;
  out = out.map((m, i) => (m.role !== 'tool' || i >= out.length - 1 ? m : { ...m, parts: m.parts.map((p): Part => { if (p.type !== 'result' || n <= limit) return p; const was = sizeOf(p); if (was < 600) return p; const t = p.content.map((b) => (b.type === 'text' ? b.text : '')).join('\n').slice(0, 240); const q: Part = { ...p, content: [{ type: 'text', text: JSON.stringify({ shortened: t }) + ' [the rest was removed to make room]' }] }; n += sizeOf(q) - was; return q; }) }));
  while (n > limit) { const at = out.findIndex((m, i) => i > 0 && m.role === 'user'); if (at < 0) break; n -= size(out.slice(0, at)); out = out.slice(at); } return out;
}

export async function* loop(p: Providers, o: LoopInput): AsyncGenerator<BrainEvent, LoopResult> { const seat: Seat = {}; try { return yield* steps(p, o, seat); } finally { seat.leave?.(); } }
type Seat = { leave?: () => void };
async function* steps(p: Providers, o: LoopInput, seat: Seat): AsyncGenerator<BrainEvent, LoopResult> {
  const total: Usage = { input: 0, output: 0, cached: 0, reasoning: 0 }, mine: Msg[] = [o.input], sources = new Map<string, string>(); let text = '', squeeze = 0, /** how often a broken connection was carried over */ mended = 0; const chain = o.chain, gone = new Set<string>();
  const may = (r: Route) => !o.private() || p.seesPrivate(r.provider), pick = () => chain.find((r) => !gone.has(r.by) && may(r)), hidden = () => chain.find((r) => !gone.has(r.by) && !may(r));
  const shut = (r: Route) => `${r.label} is connected too, but it may not see private things. You can allow that in Settings, Models.`;
  let route = pick();
  const end = (reason: LoopResult['reason'], error?: BrainError): LoopResult => ({ reason, error, text: text.trim(), usage: total, msgs: mine, route, sources: [...sources].map(([url, title]) => ({ url, title })) });
  const finish = function* (reason: LoopResult['reason'], error?: BrainError): Generator<BrainEvent, LoopResult> { yield { type: 'end', reason, ...(error ? { error } : {}) }; return end(reason, error); };
  if (!route && chain[0]) return yield* finish('error', { kind: 'private-data', message: `This needs private things. ${shut(chain[0])}`, providerId: chain[0].provider });
  if (!route) return yield* finish('error', p.nobody());
  const sit = (r: Route): BrainEvent => { route = r; seat.leave?.(); if (o.humble) seat.leave = p.join(r); return { type: 'model', providerId: r.provider, label: r.label, model: r.model }; }; yield sit(route);
  const max = o.maxSteps ?? 24;
  for (let n = 0; n < max; n++) {
    let tries = 0, waited = !!o.once || p.silent(route!), done: Extract<StepEvent, { t: 'done' }> | undefined, now = '';
    while (!done) {
      if (o.signal.aborted) return yield* finish('aborted');
      if (!may(route!)) { // it read something private on the way: only a model that may see it goes on
        const from: Route = route!, to = pick(), why: BrainError = { kind: 'private-data', message: `This needs private things now. ${shut(from)}`, providerId: from.provider }; if (!to) return yield* finish('error', why);
        yield { type: 'switched', from: `${from.label} (${from.model})`, to: `${to.label} (${to.model})`, because: why }; yield sit(to); tries = 0; squeeze = 0;
      }
      const r: Route = route!; let e: BrainError | undefined, leave: (() => void) | undefined, shutNow = false, asked = Infinity; now = '';
      const base = r.context ? r.context * 2.6 : r.local ? 40_000 : 420_000, room = base * 0.5 ** squeeze - o.instructions.length;
      try {
        if (o.humble) { leave = await p.slot(r, o.signal); e = await p.closed(r, o.signal); shutNow = !!e; }
        if (!e) {
          asked = p.time();
          for await (const x of p.step(r, { instructions: o.instructions, msgs: trim([...(typeof o.before === 'function' ? o.before(p.seesPrivate(r.provider)) : o.before), ...mine], Math.max(room, 6000)), tools: o.tools?.() ?? [], effort: o.effort, schema: o.schema, maxTokens: o.maxAnswer, signal: o.signal, cacheKey: o.cacheKey, search: o.search })) {
            if (x.t === 'text') { if (!now && text && !/\s$/.test(text)) { text += '\n\n'; yield { type: 'text', delta: '\n\n' }; } now += x.d; text += x.d; yield { type: 'text', delta: x.d }; }
            else if (x.t === 'reasoning') yield { type: 'reasoning', delta: x.d };
            else if (x.t === 'done') done = x;
          }
        }
      } catch (err) { e = p.error(err, r, o.signal.aborted); } finally { leave?.(); if (o.humble && !shutNow) p.looked(r); }
      if (done) { p.worked(r, asked); break; }
      if (!e || o.signal.aborted) { if (now) mine.push({ role: 'assistant', parts: [{ type: 'text', text: now + ' [interrupted]' }] }); return yield* finish('aborted'); }
      // Words were already shown or spoken: starting again would say them twice.
      // But a whole sentence, and then the connection broke while it was writing a long step ("I'll paint ..." and a minute of silence, laptop, 28 Dec 2026): it goes on after that sentence. No tool of this step ran yet, so nothing is done twice.
      if (now && o.exec && e.kind === 'network' && !e.silent && mended < 3 && /[.!?:…।]["'”’)*]*\s*$/.test(now)) { mended++; mine.push({ role: 'assistant', parts: [{ type: 'text', text: now }] }, { role: 'user', parts: [{ type: 'text', text: '[Note by Jarvis, not typed by the owner: the connection broke here and is back. Your words above were shown. Go on with the work from there, without saying them again.]' }] }); await nap(800 * mended, o.signal); continue; }
      if (now) { p.failed(r, e); mine.push({ role: 'assistant', parts: [{ type: 'text', text: now + ' [cut off]' }] }); return yield* finish('error', e); }
      if (e.kind === 'context-too-long' && squeeze < 2) { squeeze++; continue; }
      if (RETRY.has(e.kind) && tries < (chain.some((x) => x.by !== r.by && !gone.has(x.by) && may(x)) ? (e.silent ? 0 : 1) : 2) && (e.retryAfterMs ?? 0) <= 8000 && !(e.silent && waited)) { waited ||= !!e.silent; await nap(e.retryAfterMs ?? 400 * 2 ** tries + Math.random() * 200, o.signal); tries++; continue; }
      if (!shutNow) p.failed(r, e); gone.add(r.by); const next = SWITCH.has(e.kind) ? pick() : undefined, other = !next && SWITCH.has(e.kind) ? hidden() : undefined; if (!next) return yield* finish('error', other ? { ...e, message: `${e.message} ${shut(other)}` } : e);
      // Tools that already ran are in `mine`, so the next model carries on and nothing is done twice.
      yield { type: 'switched', from: `${r.label} (${r.model})`, to: `${next.label} (${next.model})`, because: e }; yield sit(next); tries = 0; squeeze = 0;
    }
    const r = route!; p.count(r, done.usage); for (const k of ['input', 'output', 'cached', 'reasoning'] as const) total[k] = (total[k] ?? 0) + (done.usage[k] ?? 0); yield { type: 'usage', usage: done.usage };
    for (const s of done.sources) sources.set(s.url, s.title);
    if (!done.calls.length || !o.exec) { mine.push(done.reason === 'length' ? { role: 'assistant', parts: [{ type: 'text', text: now }] } : done.msg); return yield* finish(done.reason); }
    // Every id is ours, so two models can never use the same one.
    const calls = done.calls.map((c) => ({ ...c, callId: `c_${randomUUID().slice(0, 18)}` }));
    for (const c of calls) yield { type: 'tool-call', call: { callId: c.callId, name: c.part.name, input: c.input ?? {} } };
    const results = await Promise.all(calls.map(async (c: FoundCall & { callId: string }): Promise<ToolResult> => { if (c.bad) return { ok: false, refused: 'arguments', content: [{ type: 'text', text: c.bad }] }; try { return await o.exec!({ callId: c.callId, name: c.part.name, input: c.input }); } catch (err) { return { ok: false, content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }] }; } }));
    for (const [i, c] of calls.entries()) yield { type: 'tool-result', callId: c.callId, result: results[i]! };
    mine.push(done.msg, { role: 'tool', by: done.msg.by, parts: calls.map((c, i) => ({ type: 'result', id: c.part.id, name: c.part.name, ok: results[i]!.ok, content: results[i]!.content })) });
    o.afterTools?.(); if (o.signal.aborted) return yield* finish('aborted');
    if (o.maxTokens && total.input + total.output >= o.maxTokens) return yield* finish('budget', { kind: 'budget', message: 'The limit for this task is used up.', providerId: r.provider });
  }
  return yield* finish('max-steps');
}
