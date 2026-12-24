// Awkward but real stream shapes, one per model name. TESTS ONLY.
import http from 'node:http';
export const log: any[] = [];              // every request body + headers
export const closes: Record<string, number> = {};
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
type Ctx = { res: http.ServerResponse; body: any };
// write bytes in tiny, misaligned TCP-ish pieces (splits UTF-8 sequences, SSE lines, JSON)
async function drip(res: http.ServerResponse, s: string, sizes = [1, 3, 7, 2, 11, 5]) {
  const b = Buffer.from(s, 'utf8'); let i = 0, k = 0;
  while (i < b.length) { const n = sizes[k++ % sizes.length]; res.write(b.subarray(i, i + n)); i += n; if (k % 40 === 0) await sleep(0); }
}
const sse = (o: any, ev?: string, nl = '\n') => (ev ? `event: ${ev}${nl}` : '') + `data: ${typeof o === 'string' ? o : JSON.stringify(o)}${nl}${nl}`;
const cc = (delta: any, finish: any = null, extra: any = {}) => ({ id: 'c1', object: 'chat.completion.chunk', created: 1, model: 'm', choices: [{ index: 0, delta, finish_reason: finish }], ...extra });
const tc = (index: any, id: any, name: any, args: any, extra: any = {}) => { const o: any = { ...extra, type: 'function', function: {} }; if (index !== undefined) o.index = index; if (id !== undefined) o.id = id; if (name !== undefined) o.function.name = name; if (args !== undefined) o.function.arguments = args; return o; };
const usage = { choices: [], id: 'c1', object: 'chat.completion.chunk', created: 1, model: 'm', usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } };
const json = (res: http.ServerResponse, st: number, o: any, h: any = {}) => { res.writeHead(st, { 'content-type': 'application/json', ...h }); res.end(typeof o === 'string' ? o : JSON.stringify(o)); };
const hasToolResult = (b: any) => (b.messages || []).some((m: any) => m.role === 'tool');
const lastAsst = (b: any) => [...b.messages].reverse().find((m: any) => m.role === 'assistant');
const A = '{"city":"Zürich 🏔","unit":"c"}', B = '{"city":"東京"}';

const chat: Record<string, (c: Ctx) => any[] | Promise<void>> = {
  interleaved: () => [cc({ role: 'assistant', content: null }), cc({ tool_calls: [tc(0, 'a', 'weather', '')] }), cc({ tool_calls: [tc(0, undefined, undefined, A.slice(0, 5))] }),
    cc({ tool_calls: [tc(1, 'b', 'weather', '')] }), cc({ tool_calls: [tc(1, undefined, undefined, B.slice(0, 3)), tc(0, undefined, undefined, A.slice(5, 12))] }),
    cc({ tool_calls: [tc(0, undefined, undefined, A.slice(12))] }), cc({ tool_calls: [tc(1, undefined, undefined, B.slice(3))] }), cc({}, 'tool_calls'), usage, '[DONE]'],
  noindex: () => [cc({ role: 'assistant', tool_calls: [tc(undefined, 'a', 'weather', A)] }), cc({ tool_calls: [tc(undefined, 'b', 'weather', B)] }), cc({}, 'tool_calls'), '[DONE]'],
  sameindex: () => [cc({ role: 'assistant', tool_calls: [tc(0, 'a', 'weather', A)] }), cc({ tool_calls: [tc(0, 'b', 'weather', B)] }), cc({}, 'tool_calls'), '[DONE]'],
  repeatname: () => [cc({ role: 'assistant', tool_calls: [tc(0, 'a', 'weather', '')] }), cc({ tool_calls: [tc(0, '', 'weather', A.slice(0, 9))] }), cc({ tool_calls: [tc(0, null, '', A.slice(9))] }), cc({}, 'tool_calls'), '[DONE]'],
  objargs: () => [cc({ role: 'assistant', tool_calls: [tc(0, 'a', 'weather', JSON.parse(A))] }), cc({}, 'tool_calls'), '[DONE]'],
  noid: () => [cc({ role: 'assistant', tool_calls: [tc(0, undefined, 'weather', A)] }), cc({}, 'tool_calls'), '[DONE]'],
  finishstop: () => [cc({ role: 'assistant', tool_calls: [tc(0, 'a', 'weather', A)] }), cc({}, 'stop')], // wrong reason, no [DONE]
  emptyargs: () => [cc({ role: 'assistant', tool_calls: [tc(0, 'a', 'now', '')] }), cc({}, 'tool_calls'), '[DONE]'],
  truncargs: () => [cc({ role: 'assistant', tool_calls: [tc(0, 'a', 'weather', '{"city":"Zür')] }), cc({}, 'length'), '[DONE]'],
  earlyjson: () => [cc({ role: 'assistant', tool_calls: [tc(0, 'a', 'weather', '{}')] }), cc({ tool_calls: [tc(0, undefined, undefined, '')] }), cc({}, 'tool_calls'), '[DONE]'],
  spaceargs: () => [cc({ role: 'assistant', tool_calls: [tc(0, 'a', 'weather', A)] }), cc({ tool_calls: [tc(0, undefined, undefined, '  \n')] }), cc({}, 'tool_calls'), '[DONE]'],
  deepseek: () => [cc({ role: 'assistant', content: null, reasoning_content: 'Let me ' }), cc({ reasoning_content: 'think 🤔' }), cc({ tool_calls: [tc(0, 'a', 'weather', A)] }), cc({}, 'tool_calls'), '[DONE]'],
  openrouter: () => [cc({ role: 'assistant', reasoning: 'hm', reasoning_details: [{ type: 'reasoning.encrypted', data: 'ENC', id: 'r1', format: 'x', index: 0 }] }), cc({ tool_calls: [tc(0, 'a', 'weather', A)] }), cc({}, 'tool_calls'), '[DONE]'],
  gemini: () => [cc({ role: 'assistant', tool_calls: [tc(0, 'a', 'weather', A, { extra_content: { google: { thought_signature: 'SIG' } } })] }), cc({}, 'tool_calls'), '[DONE]'],
  thinktags: () => [cc({ role: 'assistant', content: '<th' }), cc({ content: 'ink>secret pla' }), cc({ content: 'n</thi' }), cc({ content: 'nk>Hello' }), cc({}, 'stop'), '[DONE]'],
  mistral: () => [cc({ role: 'assistant', content: [{ type: 'thinking', thinking: [{ type: 'text', text: 'plan' }] }] }), cc({ content: [{ type: 'text', text: 'Hello' }] }), cc({}, 'stop'), '[DONE]'],
  errmid: () => [cc({ role: 'assistant', content: 'Hel' }), { error: { code: 502, message: 'Provider disconnected' }, choices: [{ index: 0, delta: { content: '' }, finish_reason: 'error' }] }],
};
const finalText = [cc({ role: 'assistant', content: 'Done ' }), cc({ content: '✅' }), cc({}, 'stop'), usage, '[DONE]'];

async function handleChat(c: Ctx) {
  const { res, body } = c; const s = String(body.model);
  if (s === 'e401html') { res.writeHead(502, { 'content-type': 'text/html' }); return void res.end('<html><h1>502 Bad Gateway</h1></html>'); }
  if (s === 'e401text') { res.writeHead(401, { 'content-type': 'text/plain' }); return void res.end('Missing API key'); }
  if (s === 'e401xai') return json(res, 401, { code: 'unauthenticated:no-credentials', error: 'No credentials presented.' });
  if (s === 'e401mistral') return json(res, 401, { detail: 'Missing or unsupported credentials' });
  if (s === 'e429') return json(res, 429, { error: { message: 'slow down', type: 'rate_limit', code: 'rate_limit_exceeded' } }, { 'retry-after': '1' });
  if (s === 'e400tools') return json(res, 400, { error: { message: 'model does not support tools' } });
  if (s === 'plainjson') return json(res, 200, { id: 'x', object: 'chat.completion', created: 1, model: 'm', choices: [{ index: 0, message: { role: 'assistant', content: 'not streamed' }, finish_reason: 'stop' }] });
  if (s === 'deepseek' && hasToolResult(body) && !lastAsst(body)?.reasoning_content) return json(res, 400, { error: { message: 'The reasoning_content in the thinking mode must be passed back to the API.' } });
  if (s === 'openrouter' && hasToolResult(body) && !lastAsst(body)?.reasoning_details?.some((d: any) => d.data === 'ENC')) return json(res, 400, { error: { message: 'missing reasoning_details' } });
  if (s === 'gemini' && hasToolResult(body) && lastAsst(body)?.tool_calls?.[0]?.extra_content?.google?.thought_signature !== 'SIG') return json(res, 400, { error: { message: 'Function call is missing a thought_signature' } });
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  if (s === 'drop') { await drip(res, sse(cc({ role: 'assistant', content: 'Hel' }))); await sleep(20); return void res.destroy(); }
  if (s === 'cleaneof') { await drip(res, sse(cc({ role: 'assistant', content: 'Hel' }))); return void res.end(); }
  if (s === 'slow') { for (let i = 0; i < 200 && !res.destroyed; i++) { res.write(sse(cc({ content: `t${i} ` }))); await sleep(25); } return void res.end(); }
  if (s === 'stall') { res.write(sse(cc({ role: 'assistant', content: 'Hel' }))); return; }
  if (s === 'crlf') { await drip(res, ': OPENROUTER PROCESSING\r\n\r\n' + finalText.map(x => sse(x, undefined, '\r\n')).join('')); return void res.end(); }
  const evs = hasToolResult(body) ? finalText : ((await chat[s]?.(c)) as any[] ?? finalText);
  for (const e of evs) await drip(res, sse(e)); res.end();
}
async function handleResponses(c: Ctx) {
  const { res, body } = c; const s = String(body.model); let n = 0;
  const e = (type: string, o: any) => sse({ type, sequence_number: n++, ...o }, type);
  const outs = (Array.isArray(body.input) ? body.input : []).filter((i: any) => i.type === 'function_call_output');
  if (s === 'resp' && outs.length && !(body.input.some((i: any) => i.type === 'reasoning' && i.encrypted_content === 'ENC'))) return json(res, 400, { error: { message: "function_call was provided without its required 'reasoning' item", type: 'invalid_request_error', param: 'input', code: null } });
  res.writeHead(200, s === 'resp-no-header' ? {} : { 'content-type': s === 'resp-json-header' ? 'application/json' : 'text/event-stream' });
  if (s === 'resp-no-header' || s === 'resp-json-header') { res.write('ev'); await sleep(15); res.write('ent: response.created\r\ndata: {"type":"response.created"}\r\n\r\n'); }
  const base = { id: 'resp_1', object: 'response', created_at: 1, model: 'm', output: [], status: 'in_progress' };
  const us = { input_tokens: 10, output_tokens: 5, total_tokens: 15, input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 2 } };
  await drip(res, e('response.created', { response: base }) + e('response.brand_new_event', { foo: 1 }));
  if (s === 'respslow') { await drip(res, e('response.output_item.added', { output_index: 0, item: { type: 'message', id: 'msg_1', role: 'assistant', status: 'in_progress', content: [] } })); for (let i = 0; i < 200 && !res.destroyed; i++) { res.write(e('response.output_text.delta', { item_id: 'msg_1', output_index: 0, content_index: 0, delta: `t${i} ` })); await sleep(25); } return void res.end(); }
  if (s === 'respfail') { await drip(res, e('response.failed', { response: { ...base, status: 'failed', error: { code: 'server_error', message: 'boom' } } })); return void res.end(); }
  if (!outs.length && body.tools?.length && s.startsWith('resp')) {
    const R = { type: 'reasoning', id: 'rs_1', status: 'completed', summary: [{ type: 'summary_text', text: 'plan' }], encrypted_content: 'ENC' };
    const F = (k: number, args: string) => ({ type: 'function_call', id: 'fc_' + k, call_id: 'call_' + k, name: 'weather', arguments: args, status: 'completed' });
    await drip(res, e('response.output_item.added', { output_index: 0, item: { type: 'reasoning', id: 'rs_1', status: 'in_progress', summary: [], encrypted_content: '' } })
      + e('response.reasoning_summary_part.added', { item_id: 'rs_1', output_index: 0, summary_index: 0, part: { type: 'summary_text', text: '' } })
      + e('response.reasoning_summary_text.delta', { item_id: 'rs_1', output_index: 0, summary_index: 0, delta: 'plan' })
      + e('response.reasoning_summary_part.done', { item_id: 'rs_1', output_index: 0, summary_index: 0, part: { type: 'summary_text', text: 'plan' } })
      + e('response.output_item.done', { output_index: 0, item: R })
      + e('response.output_item.added', { output_index: 1, item: { ...F(1, ''), status: 'in_progress' } }) + e('response.output_item.added', { output_index: 2, item: { ...F(2, ''), status: 'in_progress' } })
      + e('response.function_call_arguments.delta', { item_id: 'fc_1', output_index: 1, delta: A.slice(0, 9) }) + e('response.function_call_arguments.delta', { item_id: 'fc_2', output_index: 2, delta: B.slice(0, 4) })
      + e('response.function_call_arguments.delta', { item_id: 'fc_1', output_index: 1, delta: A.slice(9) }) + e('response.function_call_arguments.delta', { item_id: 'fc_2', output_index: 2, delta: B.slice(4) })
      + e('response.function_call_arguments.done', { item_id: 'fc_2', output_index: 2, arguments: B }) + e('response.output_item.done', { output_index: 2, item: F(2, B) })
      + e('response.function_call_arguments.done', { item_id: 'fc_1', output_index: 1, arguments: A }) + e('response.output_item.done', { output_index: 1, item: F(1, A) })
      + e('response.completed', { response: { ...base, status: 'completed', output: [R, F(1, A), F(2, B)], usage: us } }));
    return void res.end();
  }
  const M = { type: 'message', id: 'msg_1', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: 'Done ✅', annotations: [] }] };
  await drip(res, e('response.output_item.added', { output_index: 0, item: { ...M, status: 'in_progress', content: [] } }) + e('response.content_part.added', { item_id: 'msg_1', output_index: 0, content_index: 0, part: { type: 'output_text', text: '', annotations: [] } })
    + e('response.output_text.delta', { item_id: 'msg_1', output_index: 0, content_index: 0, delta: 'Done ' }) + e('response.output_text.delta', { item_id: 'msg_1', output_index: 0, content_index: 0, delta: '✅' })
    + e('response.output_text.done', { item_id: 'msg_1', output_index: 0, content_index: 0, text: 'Done ✅' }) + e('response.output_item.done', { output_index: 0, item: M })
    + e('response.completed', { response: { ...base, status: 'completed', output: [M], usage: us } }));
  res.end();
}
async function handleMessages(c: Ctx) {
  const { res, body } = c; const s = String(body.model); const e = (type: string, o: any = {}) => sse({ type, ...o }, type);
  const flat = body.messages.flatMap((m: any) => Array.isArray(m.content) ? m.content : []);
  const results = flat.filter((b: any) => b.type === 'tool_result');
  if (results.length && !flat.some((b: any) => b.type === 'thinking' && b.signature === 'SIG')) return json(res, 400, { type: 'error', error: { type: 'invalid_request_error', message: 'thinking block missing' } });
  const um = body.messages.findIndex((m: any) => Array.isArray(m.content) && m.content.some((b: any) => b.type === 'tool_result'));
  if (results.length === 2 && body.messages[um].content.filter((b: any) => b.type === 'tool_result').length !== 2) return json(res, 400, { type: 'error', error: { type: 'invalid_request_error', message: 'tool_use ids were found without tool_result blocks immediately after' } });
  if (s === 'claude-529') return json(res, 529, { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } });
  res.writeHead(200, { 'content-type': 'text/event-stream' });
  await drip(res, e('message_start', { message: { id: 'msg', type: 'message', role: 'assistant', model: 'm', content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 10, output_tokens: 1 } } }) + e('ping') + e('brand_new_event', { x: 1 }));
  if (s === 'claude-err') { await drip(res, e('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }) + e('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'Hel' } }) + e('error', { error: { type: 'overloaded_error', message: 'Overloaded' } })); return void res.end(); }
  if (!results.length && body.tools?.length) {
    const tu = (i: number, id: string, name: string, parts: string[]) => e('content_block_start', { index: i, content_block: { type: 'tool_use', id, name, input: {} } }) + parts.map(p => e('content_block_delta', { index: i, delta: { type: 'input_json_delta', partial_json: p } })).join('') + e('content_block_stop', { index: i });
    await drip(res, e('content_block_start', { index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } }) + e('content_block_delta', { index: 0, delta: { type: 'thinking_delta', thinking: 'hmm' } }) + e('content_block_delta', { index: 0, delta: { type: 'signature_delta', signature: 'SIG' } }) + e('content_block_stop', { index: 0 })
      + tu(1, 'tu_1', 'weather', ['', A.slice(0, 4), A.slice(4, 13), A.slice(13)]) + tu(2, 'tu_2', 'now', [''])
      + e('message_delta', { delta: { stop_reason: 'tool_use', stop_sequence: null }, usage: { output_tokens: 20 } }) + e('message_stop'));
    return void res.end();
  }
  await drip(res, e('content_block_start', { index: 0, content_block: { type: 'text', text: '' } }) + e('content_block_delta', { index: 0, delta: { type: 'text_delta', text: 'Done ✅' } }) + e('content_block_stop', { index: 0 }) + e('message_delta', { delta: { stop_reason: 'end_turn', stop_sequence: null }, usage: { output_tokens: 3 } }) + e('message_stop'));
  res.end();
}
export function start(port = 0) {
  const srv = http.createServer(async (req, res) => {
    const ch: Buffer[] = []; for await (const c of req) ch.push(c as Buffer);
    let body: any = {}; try { body = JSON.parse(Buffer.concat(ch).toString() || '{}'); } catch {}
    log.push({ url: req.url, headers: req.headers, body });
    const t0 = Date.now(); res.on('close', () => { if (!res.writableFinished) closes[body.model] = Date.now(); });
    try {
      if (req.url!.endsWith('/chat/completions')) await handleChat({ res, body });
      else if (req.url!.endsWith('/responses')) await handleResponses({ res, body });
      else if (req.url!.endsWith('/messages')) await handleMessages({ res, body });
      else if (req.url!.endsWith('/models')) json(res, 200, { object: 'list', data: [{ id: 'interleaved', object: 'model' }] });
      else json(res, 404, { error: { message: 'nope ' + req.url } });
    } catch (e) { console.error('fake', e); res.destroy(); }
  });
  return new Promise<{ port: number; close(): void }>(r => srv.listen(port, '127.0.0.1', () => r({ port: (srv.address() as any).port, close: () => { srv.closeAllConnections(); srv.close(); } })));
}

