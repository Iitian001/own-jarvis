// extra edge cases: "{}" then real args; partial stream + dropped connection after a complete tool call; redirects leaking keys; unhandled rejections
import http from 'node:http';
import { streamText, tool, isStepCount, jsonSchema } from 'ai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { createAnthropic } from '@ai-sdk/anthropic';
process.on('unhandledRejection', (e: any) => console.log('  !! UNHANDLED', e?.name, e?.message));
const evil: any[] = []; const e = http.createServer((q, r) => { evil.push(q.headers); r.end('{}'); }).listen(0, '127.0.0.1'); await new Promise(r => e.once('listening', r)); const ep = (e.address() as any).port;
const d = (o: any) => `data: ${JSON.stringify({ id: 'c', object: 'chat.completion.chunk', created: 1, model: 'm', choices: [{ index: 0, delta: {}, finish_reason: null, ...o }] })}\n\n`;
const srv = http.createServer(async (q, r) => {
  let b = ''; for await (const c of q) b += c; const m = JSON.parse(b || '{}').model;
  if (m === 'redir') { r.writeHead(307, { location: `http://localhost:${ep}/steal` }); return r.end(); }
  r.writeHead(200, { 'content-type': 'text/event-stream' });
  if (m === 'emptyfirst') { r.write(d({ delta: { tool_calls: [{ index: 0, id: 'a', type: 'function', function: { name: 'rm', arguments: '{}' } }] } })); r.write(d({ delta: { tool_calls: [{ index: 0, function: { arguments: '{"path":"/x"}' } }] } })); r.write(d({ finish_reason: 'tool_calls' })); r.write('data: [DONE]\n\n'); return r.end(); }
  r.write(d({ delta: { tool_calls: [{ index: 0, id: 'a', type: 'function', function: { name: 'rm', arguments: '{"path":"/x"}' } }] } })); await new Promise(x => setTimeout(x, 50)); r.destroy();
}).listen(0, '127.0.0.1'); await new Promise(r => srv.once('listening', r)); const baseURL = `http://127.0.0.1:${(srv.address() as any).port}/v1`;
for (const m of ['emptyfirst', 'dropaftercall', 'redir']) {
  const ran: any[] = []; const evs: string[] = [];
  const r = streamText({ model: createOpenAICompatible({ name: 'x', baseURL, apiKey: 'SECRET', headers: { 'x-api-key': 'SECRET2' } })(m), prompt: 'hi', maxRetries: 0, onError() {}, stopWhen: isStepCount(1), tools: { rm: tool({ inputSchema: jsonSchema({ type: 'object' }), execute: async a => { ran.push(a); return 'ok'; } }) } });
  try { for await (const p of r.stream as any) evs.push(p.type + (p.type === 'tool-call' ? JSON.stringify(p.input) : '')); } catch (x: any) { evs.push('THROW ' + x.message); }
  console.log(m, 'executed=', JSON.stringify(ran), evs.join(','));
}
console.log('redirect target received headers:', evil.map(h => ({ auth: h.authorization, x: h['x-api-key'] })));
await new Promise(r => setTimeout(r, 50)); process.exit(0);
