/**
 * A stand-in for a model provider. TESTS ONLY.
 *   POST /v1/responses           SSE, plus WebSocket on the same path ({type:"response.create", ...body})
 *   POST /v1/chat/completions    SSE or plain JSON
 *   GET  /v1/models              both list shapes
 * What it says comes from script(): a queue of steps, or a function that looks at the request.
 * With no script, markers in the newest user text decide: [tool:NAME {json}] [slow N] [limit] [error CODE] [drop]; otherwise it greets.
 */
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { zstdDecompressSync } from 'node:zlib';
import { WebSocketServer } from 'ws';
import { LIMIT, planProblem, UNSUPPORTED } from './plan-rules.ts';

export type Step = {
  text?: string; /** Exact pieces to send. Default: words. */ chunks?: string[]; reasoning?: string;
  toolCalls?: { name: string; args: unknown; /** raw text instead of args, to test broken JSON */ raw?: string; id?: string }[];
  /** ms before the first piece, and between pieces */ firstMs?: number; gapMs?: number;
  error?: { status: number; code?: string; type?: string; message?: string; retryAfterS?: number };
  /** Cut the connection after this many pieces. */ dropAfter?: number;
  /** Stop with "length" / "incomplete". */ cutShort?: boolean;
  usage?: { input: number; output: number };
};
export type Seen = { method: string; path: string; headers: IncomingMessage['headers']; body: any; api: 'responses' | 'chat' | 'other'; /** newest user text */ text: string; toolOutputs: string[]; toolNames: string[]; via: 'http' | 'ws' };
export type Script = Step[] | ((r: Seen, n: number) => Step | undefined);

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const textOf = (c: any): string => (typeof c === 'string' ? c : Array.isArray(c) ? c.map((x) => x?.text ?? '').join('') : '');
const toolsOf = (body: any): any[] => { const flat = (ts: any[], ns?: string): any[] => ts.flatMap((t) => (t.type === 'namespace' ? flat(t.tools ?? [], t.name) : [{ name: t.name ?? t.function?.name ?? t.type, ns }])); return [...flat(body?.tools ?? []), ...(Array.isArray(body?.input) ? body.input : []).filter((i: any) => i.type === 'additional_tools').flatMap((i: any) => flat(i.tools ?? []))]; };

export class FakeModel {
  requests: Seen[] = []; active = 0; peak = 0; aborted = 0; url = ''; port = 0;
  models: { id: string; name: string; efforts?: string[] }[] = [{ id: 'fake-fast', name: 'Fake Fast' }, { id: 'fake-smart', name: 'Fake Smart' }];
  /** When set, a request without this bearer token gets 401. */ key?: string;
  /** Behaves like the ChatGPT plan route: anything the documents do not allow is refused, whatever the script says. */ strictPlan = false; problems: string[] = [];
  /** The plan is used up: 'http' = refused before the stream, 'stream' = the stream opens and then fails. */ limit?: 'http' | 'stream';
  asPlan(): this { this.strictPlan = true; this.models = [{ id: 'gpt-6.2-sol', name: 'Sol' }, { id: 'gpt-6-luna', name: 'Luna' }]; return this; }
  private plan: Script = []; private n = 0; private seq = 0; private server!: Server; private wss!: WebSocketServer;
  script(s: Script): this { this.plan = s; this.n = 0; return this; }
  reset(): void { this.limit = undefined; this.problems = []; this.requests = []; this.plan = []; this.n = 0; this.peak = 0; this.aborted = 0; }

  async start(port = 0): Promise<this> {
    this.server = createServer((q, s) => { void this.http(q, s); }); this.wss = new WebSocketServer({ server: this.server });
    this.wss.on('connection', (ws, q) => { let gone = false; ws.on('close', () => { gone = true; }); ws.on('message', (m) => {
      const body = JSON.parse(m.toString()); const seen = this.see('POST', q.url ?? '', q.headers, body, 'responses', 'ws'); const step = this.next(seen);
      if (step.error) return ws.send(JSON.stringify({ type: 'error', status: step.error.status, error: this.err(step) }));
      if (body.generate === false) return ws.send(JSON.stringify({ type: 'response.completed', response: { id: `resp_${++this.seq}`, status: 'completed', output: [] } }));
      void this.responses(seen, step, (e) => { if (!gone) ws.send(JSON.stringify(e)); }, () => gone).then((ok) => { if (!ok) ws.terminate(); }); }); });
    await new Promise<void>((r) => this.server.listen(port, '127.0.0.1', r)); this.port = (this.server.address() as AddressInfo).port; this.url = `http://127.0.0.1:${this.port}/v1`; return this;
  }
  stop(): Promise<void> { for (const c of this.wss.clients) c.terminate(); this.wss.close(); this.server.closeAllConnections(); return new Promise((r) => this.server.close(() => r())); }

  private see(method: string, path: string, headers: IncomingMessage['headers'], body: any, api: Seen['api'], via: Seen['via']): Seen {
    const items: any[] = api === 'chat' ? (body?.messages ?? []) : Array.isArray(body?.input) ? body.input : typeof body?.input === 'string' ? [{ role: 'user', content: body.input }] : [];
    const at = items.findLastIndex((i) => i.role === 'user'); const after = items.slice(at + 1);
    const seen: Seen = { method, path, headers, body, api, via, text: textOf(items[at]?.content), toolOutputs: after.filter((i) => i.role === 'tool' || /_call_output$/.test(i.type ?? '')).map((i) => textOf(i.output ?? i.content) || JSON.stringify(i.output ?? i.content)), toolNames: toolsOf(body).map((t) => t.name) };
    this.requests.push(seen); return seen;
  }
  private next(r: Seen): Step {
    const s = typeof this.plan === 'function' ? this.plan(r, this.n++) : this.plan[this.n++]; if (s) return s;
    const t = r.text; let m;
    if (t.includes('[limit]')) return { error: { status: 429, code: 'usage_limit_reached', message: 'You have reached your limit.', retryAfterS: 2 } };
    if ((m = t.match(/\[error (\d+)\]/))) return { error: { status: +m[1]!, message: `Scripted error ${m[1]}` } };
    if (t.includes('[drop]')) return { text: 'This will be cut off now', dropAfter: 2 };
    const tools = [...t.matchAll(/\[tool:([\w-]+) (\{.*?\})\]/g)];
    if (tools.length && !r.toolOutputs.length) return { toolCalls: tools.map((x) => ({ name: x[1]!, args: JSON.parse(x[2]!) })) };
    if (r.toolOutputs.length) return { text: 'The tool said: ' + r.toolOutputs.at(-1) };
    if ((m = t.match(/\[slow (\d+)\]/))) return { chunks: Array.from({ length: +m[1]! }, (_, i) => `tick${i} `), gapMs: 50 };
    return { text: 'Good evening. Everything is ready.' };
  }
  private err(s: Step) { const e = s.error!; return { message: e.message ?? 'Scripted error', type: e.type ?? (e.status === 429 ? 'rate_limit_exceeded' : 'server_error'), code: e.code ?? null, param: null }; }
  private async http(q: IncomingMessage, s: ServerResponse): Promise<void> {
    const c: Buffer[] = []; for await (const d of q) c.push(d as Buffer); let raw = Buffer.concat(c); if (q.headers['content-encoding'] === 'zstd') raw = Buffer.from(zstdDecompressSync(raw));
    let body: any = null; try { body = raw.length ? JSON.parse(raw.toString()) : null; } catch { body = raw.toString(); }
    const path = (q.url ?? '').split('?')[0]!, api = path.endsWith('/responses') ? 'responses' : path.endsWith('/chat/completions') ? 'chat' : 'other';
    const json = (code: number, b: unknown, h = {}) => { s.writeHead(code, { 'content-type': 'application/json', ...h }); s.end(JSON.stringify(b)); }; const seen = this.see(q.method ?? '', path, q.headers, body, api, 'http');
    if (this.key && q.headers.authorization !== `Bearer ${this.key}`) return json(401, { error: { message: 'Incorrect API key provided.', type: 'invalid_request_error', code: 'invalid_api_key' } });
    if (path.endsWith('/models')) return json(200, { object: 'list', data: this.models.map((m) => ({ id: m.id, object: 'model', ...(m.efforts ? { supported_reasoning_efforts: m.efforts } : {}) })), models: this.models.map((m) => ({ slug: m.id, display_name: m.name, visibility: 'list', ...(m.efforts ? { supported_reasoning_efforts: m.efforts } : {}) })) });
    if (api === 'other' || q.method !== 'POST') return json(404, { error: { message: 'not found' } });
    const wrong = this.strictPlan ? (api === 'responses' ? planProblem(body) : 'route') : undefined; if (wrong) { this.problems.push(wrong); return json(400, { error: { code: UNSUPPORTED, param: wrong, message: `Unsupported: ${wrong}`, type: 'invalid_request_error' } }); }
    if (this.limit === 'http') return json(429, { error: { code: LIMIT, message: 'ChatGPT plan usage limit reached' } });
    if (this.limit === 'stream') { s.writeHead(200, { 'content-type': 'text/event-stream' }); const base = { id: 'resp_l', object: 'response', model: body.model, output: [] }; for (const e of [{ type: 'response.created', response: { ...base, status: 'in_progress' } }, { type: 'response.failed', response: { ...base, status: 'failed', error: { code: LIMIT, message: 'ChatGPT plan usage limit reached' } } }]) s.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`); return void s.end(); }
    const step = this.next(seen); if (step.error) return json(step.error.status, { error: this.err(step) }, step.error.retryAfterS ? { 'retry-after': String(step.error.retryAfterS) } : {});
    this.active++; this.peak = Math.max(this.peak, this.active); let gone = false; s.on('close', () => { this.active--; if (!s.writableFinished) { gone = true; if (step.dropAfter === undefined) this.aborted++; } });
    if (body.stream !== true) { if (api === 'chat') return json(200, this.chatWhole(body, step)); let last: any; await this.responses(seen, step, (e) => { if (e.response) last = e.response; }, () => gone); return json(200, last); }
    s.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' });
    const ok = api === 'responses' ? await this.responses(seen, step, (e) => s.write(`event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`), () => gone) : await this.chat(body, step, (e) => s.write(`data: ${typeof e === 'string' ? e : JSON.stringify(e)}\n\n`), () => gone);
    if (ok) s.end(); else s.destroy();
  }
  private pieces(x: Step): string[] { return x.chunks ?? (x.text !== undefined ? (x.text.match(/\s*\S+\s*?(?=\s|$)/g) ?? [x.text]) : []); }
  /** Sends pieces with timing. False = the connection should be cut, or the reader left. */
  private async drip(x: Step, send: (p: string) => void, gone: () => boolean): Promise<boolean> {
    if (x.firstMs) await wait(x.firstMs); let n = 0; for (const p of this.pieces(x)) { if (gone() || (x.dropAfter !== undefined && n >= x.dropAfter)) return false; send(p); n++; if (x.gapMs) await wait(x.gapMs); } return !gone() && x.dropAfter === undefined;
  }
  private async responses(r: Seen, x: Step, emit: (e: any) => void, gone: () => boolean): Promise<boolean> {
    const k = ++this.seq, id = `resp_${k}`, out: any[] = []; let sn = 0; const ev = (type: string, d: object) => emit({ type, sequence_number: sn++, ...d }); const base = { id, object: 'response', created_at: Math.floor(Date.now() / 1000), model: r.body.model, status: 'in_progress', output: [] as any[] };
    ev('response.created', { response: base });
    if (x.reasoning) { const rid = `rs_${k}`, i = out.length, part = { type: 'summary_text', text: x.reasoning }; ev('response.output_item.added', { output_index: i, item: { id: rid, type: 'reasoning', summary: [] } }); ev('response.reasoning_summary_part.added', { item_id: rid, output_index: i, summary_index: 0, part: { ...part, text: '' } }); ev('response.reasoning_summary_text.delta', { item_id: rid, output_index: i, summary_index: 0, delta: x.reasoning }); const item = { id: rid, type: 'reasoning', summary: [part], encrypted_content: 'ZmFrZQ==' }; ev('response.output_item.done', { output_index: i, item }); out.push(item); }
    if (this.pieces(x).length) {
      const mid = `msg_${k}`, i = out.length; let full = ''; ev('response.output_item.added', { output_index: i, item: { id: mid, type: 'message', role: 'assistant', status: 'in_progress', content: [] } }); ev('response.content_part.added', { item_id: mid, output_index: i, content_index: 0, part: { type: 'output_text', text: '', annotations: [] } });
      if (!(await this.drip(x, (p) => { full += p; ev('response.output_text.delta', { item_id: mid, output_index: i, content_index: 0, delta: p }); }, gone))) return false;
      ev('response.output_text.done', { item_id: mid, output_index: i, content_index: 0, text: full }); const item = { id: mid, type: 'message', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: full, annotations: [] }] }; ev('response.output_item.done', { output_index: i, item }); out.push(item);
    } else if (x.firstMs) await wait(x.firstMs);
    for (const [j, t] of (x.toolCalls ?? []).entries()) {
      if (gone()) return false; const i = out.length, ns = toolsOf(r.body).find((d) => d.name === t.name)?.ns, args = t.raw ?? JSON.stringify(t.args ?? {}); const item = { id: `fc_${k}_${j}`, type: 'function_call', status: 'completed', call_id: t.id ?? `call_${k}_${j}`, name: t.name, arguments: args, ...(ns ? { namespace: ns } : {}) };
      ev('response.output_item.added', { output_index: i, item: { ...item, arguments: '', status: 'in_progress' } }); for (let a = 0; a < args.length; a += 7) ev('response.function_call_arguments.delta', { item_id: item.id, output_index: i, delta: args.slice(a, a + 7) }); ev('response.function_call_arguments.done', { item_id: item.id, output_index: i, arguments: args }); ev('response.output_item.done', { output_index: i, item }); out.push(item);
    }
    const u = x.usage ?? { input: 100, output: 20 }, usage = { input_tokens: u.input, input_tokens_details: { cached_tokens: 0 }, output_tokens: u.output, output_tokens_details: { reasoning_tokens: 0 }, total_tokens: u.input + u.output };
    if (x.cutShort) ev('response.incomplete', { response: { ...base, status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' }, output: out, usage } }); else ev('response.completed', { response: { ...base, status: 'completed', output: out, usage } });
    return true;
  }
  private finish(x: Step) { return x.cutShort ? 'length' : x.toolCalls?.length ? 'tool_calls' : 'stop'; }
  private chatUsage(x: Step) { const u = x.usage ?? { input: 100, output: 20 }; return { prompt_tokens: u.input, completion_tokens: u.output, total_tokens: u.input + u.output }; }
  private calls(x: Step, k: number) { return (x.toolCalls ?? []).map((t, j) => ({ id: t.id ?? `call_${k}_${j}`, type: 'function', function: { name: t.name, arguments: t.raw ?? JSON.stringify(t.args ?? {}) } })); }
  private chatWhole(body: any, x: Step) { const k = ++this.seq, calls = this.calls(x, k); return { id: `chat_${k}`, object: 'chat.completion', created: Math.floor(Date.now() / 1000), model: body.model, choices: [{ index: 0, message: { role: 'assistant', content: this.pieces(x).join('') || null, ...(calls.length ? { tool_calls: calls } : {}) }, finish_reason: this.finish(x) }], usage: this.chatUsage(x) }; }
  private async chat(body: any, x: Step, emit: (e: any) => void, gone: () => boolean): Promise<boolean> {
    const k = ++this.seq, base = { id: `chat_${k}`, object: 'chat.completion.chunk', created: Math.floor(Date.now() / 1000), model: body.model }, part = (delta: object, finish_reason: string | null = null) => emit({ ...base, choices: [{ index: 0, delta, finish_reason }] });
    part({ role: 'assistant', content: '' }); if (x.reasoning) part({ reasoning_content: x.reasoning }); if (!(await this.drip(x, (p) => part({ content: p }), gone))) return false;
    for (const [i, c] of this.calls(x, k).entries()) { part({ tool_calls: [{ index: i, id: c.id, type: 'function', function: { name: c.function.name, arguments: '' } }] }); for (let a = 0; a < c.function.arguments.length; a += 7) part({ tool_calls: [{ index: i, function: { arguments: c.function.arguments.slice(a, a + 7) } }] }); }
    part({}, this.finish(x)); if (body.stream_options?.include_usage !== false) emit({ ...base, choices: [], usage: this.chatUsage(x) }); emit('[DONE]'); return true;
  }
}
