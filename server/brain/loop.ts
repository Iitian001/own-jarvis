/** The agent loop: model step, tools through the gate, next step. Retries, fallback, trimming and budgets live here, once for every provider. */
import { randomUUID } from 'node:crypto';
import type { Block, BrainError, BrainEvent, Effort, ToolCall, ToolDef, ToolResult, Usage } from '../../shared/index.ts';
import type { Providers, Route } from '../providers/service.ts';
import type { FoundCall, Msg, Part, StepEvent } from '../providers/wire.ts';

export type LoopInput = {
  chain: Route[]; instructions: string; before: Msg[]; input: Msg;
  /** Read again before every step, so tools found on the way can be used. */
  tools?: () => ToolDef[]; exec?: (c: ToolCall) => Promise<ToolResult>;
  /** After each round of tools, before the model sees the results. */ afterTools?: () => void;
  signal: AbortSignal; effort?: Effort; maxSteps?: number; /** total for the whole loop */ maxTokens?: number; /** for one answer */ maxAnswer?: number; schema?: object; cacheKey?: string;
  /** Helper agents and background work wait for a place and stop at once when the plan is used up. */ humble?: boolean; search?: boolean;
};
export type LoopResult = { reason: Extract<BrainEvent, { type: 'end' }>['reason']; error?: BrainError; text: string; usage: Usage; msgs: Msg[]; route?: Route; sources: { title: string; url: string }[] };

const SWITCH = new Set<BrainError['kind']>(['signed-out', 'auth', 'quota', 'rate-limit', 'overloaded', 'network', 'model-not-found', 'unsupported', 'context-too-long', 'blocked-address']);
const RETRY = new Set<BrainError['kind']>(['network', 'overloaded', 'rate-limit']);
const nap = (ms: number, s: AbortSignal) => new Promise<void>((ok) => { const t = setTimeout(end, ms); function end() { clearTimeout(t); s.removeEventListener('abort', end); ok(); } s.addEventListener('abort', end, { once: true }); });

const sizeOf = (p: Part): number => (p.type === 'text' ? p.text.length : p.type === 'image' ? 6000 : p.type === 'call' ? p.args.length + 60 : p.type === 'result' ? p.content.reduce((n, b) => n + (b.type === 'text' ? b.text.length : 6000), 40) : p.data.type === 'message' || p.data.type === 'function_call' ? 0 : JSON.stringify(p.data).length);
export const size = (msgs: Msg[]): number => msgs.reduce((n, m) => n + m.parts.reduce((k, p) => k + sizeOf(p), 20), 0);

/** Makes room without breaking call/result pairs: old pictures first, then the oldest long tool results, then the oldest turns. */
export function trim(msgs: Msg[], limit: number, keepPictures = 3): Msg[] {
  let pics = 0; const small = (b: Block): Block => (b.type === 'image' ? { type: 'text', text: '[an older picture was removed]' } : b);
  let out = msgs.toReversed().map((m) => ({ ...m, parts: m.parts.toReversed().map((p): Part => (p.type === 'image' ? (++pics > keepPictures ? small(p) : p) : p.type === 'result' ? { ...p, content: p.content.map((b) => (b.type === 'image' && ++pics > keepPictures ? small(b) : b)) } : p)).toReversed() })).toReversed();
  let n = size(out); if (n <= limit) return out;
  out = out.map((m, i) => (m.role !== 'tool' || i >= out.length - 1 ? m : { ...m, parts: m.parts.map((p): Part => { if (p.type !== 'result' || n <= limit) return p; const was = sizeOf(p); if (was < 600) return p; const t = p.content.map((b) => (b.type === 'text' ? b.text : '')).join('\n').slice(0, 240); const q: Part = { ...p, content: [{ type: 'text', text: JSON.stringify({ shortened: t }) + ' [the rest was removed to make room]' }] }; n += sizeOf(q) - was; return q; }) }));
  while (n > limit) { const at = out.findIndex((m, i) => i > 0 && m.role === 'user'); if (at < 0) break; n -= size(out.slice(0, at)); out = out.slice(at); } return out;
}

export async function* loop(p: Providers, o: LoopInput): AsyncGenerator<BrainEvent, LoopResult> {
  const total: Usage = { input: 0, output: 0, cached: 0, reasoning: 0 }, mine: Msg[] = [o.input], sources = new Map<string, string>(); let text = '', at = 0, squeeze = 0; const chain = o.chain;
  let route = chain[0];
  const end = (reason: LoopResult['reason'], error?: BrainError): LoopResult => ({ reason, error, text: text.trim(), usage: total, msgs: mine, route, sources: [...sources].map(([url, title]) => ({ url, title })) });
  const finish = function* (reason: LoopResult['reason'], error?: BrainError): Generator<BrainEvent, LoopResult> { yield { type: 'end', reason, ...(error ? { error } : {}) }; return end(reason, error); };
  if (!route) return yield* finish('error', { kind: 'signed-out', message: 'No model is connected yet. Sign in with ChatGPT in Settings, or add another provider there.', providerId: '' });
  const max = o.maxSteps ?? 24;
  for (let n = 0; n < max; n++) {
    let tries = 0, done: Extract<StepEvent, { t: 'done' }> | undefined, now = '';
    while (!done) {
      if (o.signal.aborted) return yield* finish('aborted');
      const r: Route = route!; let e: BrainError | undefined, leave: (() => void) | undefined; now = '';
      const base = r.context ? r.context * 2.6 : r.local ? 40_000 : 420_000, room = base * 0.5 ** squeeze - o.instructions.length;
      try {
        const spent = o.humble ? p.exhausted(r) : undefined; if (spent) e = spent;
        else {
          if (o.humble) leave = await p.slot(r, o.signal);
          for await (const x of p.step(r, { instructions: o.instructions, msgs: trim([...o.before, ...mine], Math.max(room, 6000)), tools: o.tools?.() ?? [], effort: o.effort, schema: o.schema, maxTokens: o.maxAnswer, signal: o.signal, cacheKey: o.cacheKey, search: o.search })) {
            if (x.t === 'text') { if (!now && text && !/\s$/.test(text)) { text += '\n\n'; yield { type: 'text', delta: '\n\n' }; } now += x.d; text += x.d; yield { type: 'text', delta: x.d }; }
            else if (x.t === 'reasoning') yield { type: 'reasoning', delta: x.d };
            else if (x.t === 'done') done = x;
          }
        }
      } catch (err) { e = p.error(err, r, o.signal.aborted); } finally { leave?.(); }
      if (done) break;
      if (!e || o.signal.aborted) { if (now) mine.push({ role: 'assistant', parts: [{ type: 'text', text: now + ' [interrupted]' }] }); return yield* finish('aborted'); }
      // Words were already shown or spoken: starting again would say them twice.
      if (now) { p.failed(r, e); mine.push({ role: 'assistant', parts: [{ type: 'text', text: now + ' [cut off]' }] }); return yield* finish('error', e); }
      if (e.kind === 'context-too-long' && squeeze < 2) { squeeze++; continue; }
      if (RETRY.has(e.kind) && tries < (chain.length > at + 1 ? 1 : 2) && (e.retryAfterMs ?? 0) <= 8000) { await nap(e.retryAfterMs ?? 400 * 2 ** tries + Math.random() * 200, o.signal); tries++; continue; }
      p.failed(r, e); const next = SWITCH.has(e.kind) ? chain[++at] : undefined; if (!next) return yield* finish('error', e);
      // Tools that already ran are in `mine`, so the next model carries on and nothing is done twice.
      yield { type: 'switched', from: `${r.label} (${r.model})`, to: `${next.label} (${next.model})`, because: e }; route = next; tries = 0; squeeze = 0;
    }
    const r = route!; p.worked(r); p.count(r, done.usage); for (const k of ['input', 'output', 'cached', 'reasoning'] as const) total[k] = (total[k] ?? 0) + (done.usage[k] ?? 0); yield { type: 'usage', usage: done.usage };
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
