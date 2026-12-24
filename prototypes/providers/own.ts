// Small own adapter: three dialects -> one event stream. Written to measure what "roll your own" costs.
export type Part = { type: 'text'; text: string } | { type: 'image'; mediaType: string; data: string } | { type: 'call'; id: string; name: string; args: string; meta?: any } | { type: 'result'; id: string; text: string } | { type: 'reasoning'; text: string; meta?: any };
export type Msg = { role: 'user' | 'assistant' | 'tool'; parts: Part[] };
export type Ev = { t: 'text' | 'reasoning'; d: string } | { t: 'call'; id: string; name: string; args: any; bad?: string } | { t: 'done'; reason: string; usage?: any; msg: Msg } | { t: 'error'; status?: number; retry: boolean; message: string };
export type Req = { baseURL: string; key?: string; model: string; system?: string; messages: Msg[]; tools?: { name: string; description?: string; schema: any }[]; signal?: AbortSignal; maxTokens?: number };
async function* sse(res: Response): AsyncGenerator<{ ev?: string; data: any }> {
  const dec = new TextDecoder(); let buf = '';
  for await (const chunk of res.body as any) {
    buf += dec.decode(chunk, { stream: true }); let m: RegExpExecArray | null;
    while ((m = /\r?\n\r?\n/.exec(buf))) { const block = buf.slice(0, m.index); buf = buf.slice(m.index + m[0].length); let ev: string | undefined, data: string[] = [];
      for (const l of block.split(/\r?\n/)) { if (l.startsWith('data:')) data.push(l.slice(5).replace(/^ /, '')); else if (l.startsWith('event:')) ev = l.slice(6).trim(); }
      if (data.length) { const s = data.join('\n'); if (s === '[DONE]') return; yield { ev, data: JSON.parse(s) }; } }
  }
}
export function errText(status: number, body: string): string { try { const j = JSON.parse(body); const m = j.error?.message ?? j.error ?? j.detail ?? j.message; if (m) return typeof m === 'string' ? m : JSON.stringify(m); } catch {} return /^\s*</.test(body) ? `HTTP ${status} (HTML page; is this an API URL?)` : body.slice(0, 300) || `HTTP ${status}`; }
async function post(r: Req, path: string, body: any, headers: any) { return fetch(r.baseURL + path, { method: 'POST', redirect: 'error', signal: r.signal, headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) }); }
const parse = (s: string): any => { try { return { args: s.trim() ? JSON.parse(s) : {} }; } catch (e: any) { return { args: null, bad: e.message }; } };
const retryable = (s?: number) => s === undefined || s === 408 || s === 409 || s === 429 || s >= 500;

async function* chat(r: Req): AsyncGenerator<Ev> {
  const messages: any[] = r.system ? [{ role: 'system', content: r.system }] : [];
  for (const m of r.messages) {
    if (m.role === 'tool') for (const p of m.parts as any[]) messages.push({ role: 'tool', tool_call_id: p.id, content: p.text });
    else if (m.role === 'user') messages.push({ role: 'user', content: m.parts.map((p: any) => p.type === 'image' ? { type: 'image_url', image_url: { url: `data:${p.mediaType};base64,${p.data}` } } : { type: 'text', text: p.text }) });
    else { const o: any = { role: 'assistant', content: m.parts.filter(p => p.type === 'text').map((p: any) => p.text).join('') || null }; const c = m.parts.filter(p => p.type === 'call') as any[]; if (c.length) o.tool_calls = c.map(p => ({ id: p.id, type: 'function', function: { name: p.name, arguments: p.args }, ...p.meta })); for (const p of m.parts as any[]) if (p.type === 'reasoning') Object.assign(o, p.meta); messages.push(o); }
  }
  const res = await post(r, '/chat/completions', { model: r.model, messages, stream: true, stream_options: { include_usage: true }, ...(r.tools?.length ? { tools: r.tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.schema } })) } : {}) }, r.key ? { authorization: `Bearer ${r.key}` } : {});
  if (!res.ok) { yield { t: 'error', status: res.status, retry: retryable(res.status), message: errText(res.status, await res.text()) }; return; }
  let text = '', rs = '', rkey = '', details: any[] = [], reason = '', usage: any; const calls: any[] = [];
  const onDelta = function* (d: any): Generator<Ev> {
    const c = d.content; if (typeof c === 'string' && c) { text += c; yield { t: 'text', d: c }; }
    if (Array.isArray(c)) for (const p of c) { if (p.type === 'text') { text += p.text; yield { t: 'text', d: p.text }; } else if (p.type === 'thinking') { const t = p.thinking.map((x: any) => x.text).join(''); rs += t; yield { t: 'reasoning', d: t }; } }
    for (const k of ['reasoning_content', 'reasoning']) if (typeof d[k] === 'string' && d[k]) { rkey = k; rs += d[k]; yield { t: 'reasoning', d: d[k] }; break; }
    if (d.reasoning_details) details.push(...d.reasoning_details);
    for (const t of d.tool_calls ?? []) {
      const { index, id, type, function: f = {}, ...meta } = t; let args = f.arguments ?? ''; if (typeof args !== 'string') args = JSON.stringify(args);
      let c = id && calls.find(c => c.id === id); if (!c && !id) c = index != null ? calls.findLast(c => c.index === index) : calls.at(-1);
      if (!c && id && index != null) { const x = calls.findLast(c => c.index === index); if (x && !f.name) c = x; }
      if (!c) calls.push(c = { index, id: id || `call_${crypto.randomUUID()}`, name: f.name, args: '', meta: Object.keys(meta).length ? meta : undefined });
      c.args += args;
    }
  };
  if (!/event-stream/.test(res.headers.get('content-type') ?? '')) { const j: any = await res.json(); const ch = j.choices?.[0]; if (!ch) { yield { t: 'error', retry: false, message: errText(200, JSON.stringify(j)) }; return; } yield* onDelta(ch.message); reason = ch.finish_reason; usage = j.usage; }
  else for await (const { data: j } of sse(res)) { if (j.error) { yield { t: 'error', status: j.error.code, retry: true, message: j.error.message ?? String(j.error) }; return; } if (j.usage) usage = j.usage; const ch = j.choices?.[0]; if (!ch) continue; if (ch.finish_reason) reason = ch.finish_reason; yield* onDelta(ch.delta ?? {}); }
  if (!reason) { yield { t: 'error', retry: true, message: 'stream ended early' }; return; }
  for (const c of calls) yield { t: 'call', id: c.id, name: c.name, ...parse(c.args) };
  const meta: any = {}; if (rs && rkey === 'reasoning_content') meta.reasoning_content = rs; if (details.length) meta.reasoning_details = details;
  yield { t: 'done', reason: calls.length ? 'tool' : reason, usage, msg: { role: 'assistant', parts: [{ type: 'reasoning', text: rs, meta }, ...(text ? [{ type: 'text', text } as Part] : []), ...calls.map(c => ({ type: 'call', id: c.id, name: c.name, args: c.args, meta: c.meta } as Part))] } };
}
async function* messages(r: Req): AsyncGenerator<Ev> {
  const ms = r.messages.map(m => ({ role: m.role === 'assistant' ? 'assistant' : 'user', content: m.parts.map((p: any) => p.type === 'text' ? { type: 'text', text: p.text } : p.type === 'image' ? { type: 'image', source: { type: 'base64', media_type: p.mediaType, data: p.data } } : p.type === 'call' ? { type: 'tool_use', id: p.id, name: p.name, input: JSON.parse(p.args || '{}') } : p.type === 'result' ? { type: 'tool_result', tool_use_id: p.id, content: p.text } : p.meta) }));
  const res = await post(r, '/messages', { model: r.model, max_tokens: r.maxTokens ?? 16000, stream: true, system: r.system, messages: ms, tools: r.tools?.map(t => ({ name: t.name, description: t.description, input_schema: t.schema })) }, { 'anthropic-version': '2023-06-01', ...(r.key ? { 'x-api-key': r.key } : {}) });
  if (!res.ok) { yield { t: 'error', status: res.status, retry: retryable(res.status), message: errText(res.status, await res.text()) }; return; }
  const bl: any[] = []; let reason = '', usage: any = {};
  for await (const { data: j } of sse(res)) switch (j.type) {
    case 'message_start': usage = j.message.usage; break;
    case 'content_block_start': bl[j.index] = { ...j.content_block, _j: '' }; break;
    case 'content_block_delta': { const b = bl[j.index], d = j.delta; if (d.type === 'text_delta') { b.text += d.text; yield { t: 'text', d: d.text }; } else if (d.type === 'thinking_delta') { b.thinking += d.thinking; yield { t: 'reasoning', d: d.thinking }; } else if (d.type === 'signature_delta') b.signature = d.signature; else if (d.type === 'input_json_delta') b._j += d.partial_json; break; }
    case 'message_delta': reason = j.delta.stop_reason; usage = { ...usage, ...j.usage }; break;
    case 'error': yield { t: 'error', status: j.error.type === 'overloaded_error' ? 529 : 500, retry: true, message: j.error.message }; return;
  }
  if (!reason) { yield { t: 'error', retry: true, message: 'stream ended early' }; return; }
  const parts: Part[] = []; for (const { _j, ...b } of bl) { if (b.type === 'text') parts.push({ type: 'text', text: b.text }); else if (b.type === 'tool_use') { yield { t: 'call', id: b.id, name: b.name, ...parse(_j) }; parts.push({ type: 'call', id: b.id, name: b.name, args: _j }); } else parts.push({ type: 'reasoning', text: b.thinking ?? '', meta: b }); }
  yield { t: 'done', reason, usage, msg: { role: 'assistant', parts } };
}
async function* responses(r: Req): AsyncGenerator<Ev> {
  const input = r.messages.flatMap((m): any[] => m.role === 'user' ? [{ role: 'user', content: m.parts.map((p: any) => p.type === 'image' ? { type: 'input_image', image_url: `data:${p.mediaType};base64,${p.data}` } : { type: 'input_text', text: p.text }) }] : m.parts.map((p: any) => p.type === 'result' ? { type: 'function_call_output', call_id: p.id, output: p.text } : p.meta));
  const res = await post(r, '/responses', { model: r.model, instructions: r.system, input, stream: true, store: false, include: ['reasoning.encrypted_content'], tools: r.tools?.map(t => ({ type: 'function', name: t.name, description: t.description, parameters: t.schema, strict: false })) }, r.key ? { authorization: `Bearer ${r.key}` } : {});
  if (!res.ok) { yield { t: 'error', status: res.status, retry: retryable(res.status), message: errText(res.status, await res.text()) }; return; }
  const items: any[] = [];
  for await (const { data: j } of sse(res)) switch (j.type) {
    case 'response.output_text.delta': yield { t: 'text', d: j.delta }; break;
    case 'response.reasoning_summary_text.delta': case 'response.reasoning_text.delta': yield { t: 'reasoning', d: j.delta }; break;
    case 'response.output_item.done': items[j.output_index] = j.item; break;
    case 'response.failed': case 'error': { const e = j.response?.error ?? j.error ?? j; yield { t: 'error', retry: true, message: e.message }; return; }
    case 'response.completed': case 'response.incomplete': { const its = items.filter(Boolean); for (const i of its) if (i.type === 'function_call') yield { t: 'call', id: i.call_id, name: i.name, ...parse(i.arguments) };
      yield { t: 'done', reason: j.response.incomplete_details?.reason ?? 'stop', usage: j.response.usage, msg: { role: 'assistant', parts: its.map(i => ({ type: i.type === 'function_call' ? 'call' : i.type === 'reasoning' ? 'reasoning' : 'text', id: i.call_id, name: i.name, args: i.arguments, text: i.content?.[0]?.text ?? '', meta: i } as any)) } }; return; }
  }
  yield { t: 'error', retry: true, message: 'stream ended early' };
}
export async function* stream(dialect: 'chat' | 'responses' | 'messages', r: Req): AsyncGenerator<Ev> {
  try { yield* { chat, responses, messages }[dialect](r); } catch (e: any) { yield { t: 'error', retry: !r.signal?.aborted, message: r.signal?.aborted ? 'aborted' : (e.cause?.message ?? e.message) }; }
}
