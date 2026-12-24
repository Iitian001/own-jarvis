import type { Meter } from './governor.ts';
export type LLM = (o: { sys: string; user: string; max: number; schema?: any; signal: AbortSignal; meter: Meter; onTok?: (n: number) => void }) => Promise<string>;
const est = (s: string) => Math.ceil(s.length / 3.5);
/** OpenAI-compatible streaming client that enforces the output cap ITSELF (ChatGPT-plan route rejects max_output_tokens). */
export const chat = (base: string, model = 'local', key = ''): LLM => async o => {
  const res = o.meter.reserve(est(o.sys + o.user) + o.max); let out = '', used = est(o.sys + o.user), n = 0; const cap = new AbortController(), stall = new AbortController(); const idle = +(process.env.IDLE_MS ?? 45_000); let wd = setTimeout(() => stall.abort(new Error('model stalled')), idle); const alive = () => { clearTimeout(wd); wd = setTimeout(() => stall.abort(new Error('model stalled')), idle); };
  try {
    const r = await fetch(base + '/chat/completions', { method: 'POST', signal: AbortSignal.any([o.signal, cap.signal, stall.signal]), headers: { 'content-type': 'application/json', ...(key ? { authorization: 'Bearer ' + key } : {}) },
      body: JSON.stringify({ model, stream: true, messages: [{ role: 'system', content: o.sys }, { role: 'user', content: o.user }], max_tokens: o.max, ...(o.schema ? { response_format: { type: 'json_schema', json_schema: { name: 'o', schema: o.schema } } } : {}) }) });
    if (!r.ok) throw new Error('llm http ' + r.status); let buf = '';
    for await (const c of r.body!.pipeThrough(new TextDecoderStream())) { alive(); buf += c; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1); if (!l.startsWith('data:') || l.includes('[DONE]')) continue; const j = JSON.parse(l.slice(5)); if (j.usage) used = j.usage.prompt_tokens + j.usage.completion_tokens; const d = j.choices?.[0]?.delta?.content; if (d) { out += d; n++; o.onTok?.(1); if (n > o.max) cap.abort(); } } }
    return out;
  } catch (e) { if (cap.signal.aborted && !o.signal.aborted) return out; used += n; throw e; } finally { clearTimeout(wd); o.meter.settle(res, Math.max(used, n)); }
};

/** one retry on stall / 5xx; never on halt or budget */
export const retrying = (f: LLM): LLM => async o => { try { return await f(o); } catch (e: any) { if (o.signal.aborted || !/stalled|http 5|fetch failed/.test(e.message)) throw e; return f(o); } };
