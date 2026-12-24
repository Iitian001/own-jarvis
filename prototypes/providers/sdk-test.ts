import { streamText, tool, isStepCount, wrapLanguageModel, extractReasoningMiddleware } from 'ai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { createOpenAI } from '@ai-sdk/openai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import { z } from 'zod';
import { start, log, closes } from './fake.ts';
const s = await start(); const baseURL = `http://127.0.0.1:${s.port}/v1`;
const compat = createOpenAICompatible({ name: 'jarvis', baseURL, apiKey: 'k' });
const oai = createOpenAI({ baseURL, apiKey: 'k' }); const ant = createAnthropic({ baseURL, apiKey: 'k' });
const or = createOpenRouter({ baseURL, apiKey: 'k' });
async function run(label: string, model: any, opt: any = {}) {
  const calls: any[] = []; let n0 = log.length;
  const tools = { weather: tool({ description: 'w', inputSchema: z.object({ city: z.string(), unit: z.string().optional() }), execute: async a => { calls.push(a); return 'sunny'; } }), now: tool({ description: 'n', inputSchema: z.object({}), execute: async a => { calls.push({ now: a }); return '12:00'; } }) };
  const errs: string[] = []; const types: Record<string, number> = {}; let text = '', reason = '', fin = '', bad = '';
  const t0 = Date.now();
  try {
    const r = streamText({ model, tools, prompt: 'hi', stopWhen: isStepCount(3), maxRetries: opt.retries ?? 0, onError() {}, ...opt.args });
    for await (const p of r.stream as any) { types[p.type] = (types[p.type] || 0) + 1; if (p.type === 'text-delta') text += p.text; if (p.type === 'reasoning-delta') reason += p.text; if (p.type === 'error') errs.push(`${p.error?.name}: ${p.error?.message ?? JSON.stringify(p.error)}`.slice(0, 160) + (p.error?.statusCode ? ` [${p.error.statusCode} retry=${p.error.isRetryable}]` : '')); if (p.type === 'finish-step') fin += p.finishReason + ';'; if (p.type === 'tool-call' && p.invalid) bad += JSON.stringify(p.error?.message ?? p.error).slice(0, 120); if (p.type === 'abort') errs.push('ABORT'); }
  } catch (e: any) { errs.push('THROW ' + e.name + ': ' + e.message); }
  console.log(`${label.padEnd(22)} reqs=${log.length - n0} calls=${JSON.stringify(calls)} text=${JSON.stringify(text.slice(0, 40))} reason=${JSON.stringify(reason)} fin=${fin} ${bad ? 'INVALID ' + bad : ''} ${errs.length ? 'ERR ' + errs.join(' | ') : ''} ${Date.now() - t0}ms`);
}
for (const m of ['interleaved', 'noindex', 'sameindex', 'repeatname', 'objargs', 'noid', 'finishstop', 'emptyargs', 'truncargs', 'earlyjson', 'spaceargs', 'deepseek', 'openrouter', 'gemini', 'thinktags', 'mistral', 'errmid', 'e401html', 'e401text', 'e401xai', 'e401mistral', 'e429', 'plainjson', 'drop', 'cleaneof', 'crlf']) await run('compat/' + m, compat(m));
await run('compat/thinktags+mw', wrapLanguageModel({ model: compat('thinktags'), middleware: extractReasoningMiddleware({ tagName: 'think' }) }));
await run('compat/e429 retry1', compat('e429'), { retries: 1 });
for (const m of ['openrouter', 'sameindex', 'noindex', 'errmid']) await run('openrouterpkg/' + m, or.chat(m));
for (const m of ['resp', 'respfail']) await run('responses/' + m, oai.responses(m));
await run('responses/resp nostore', oai.responses('resp'), { args: { providerOptions: { openai: { store: false, forceReasoning: true } } } });
for (const m of ['claude', 'claude-err', 'claude-529']) await run('messages/' + m, ant(m));
{ const ac = new AbortController(); let t = 0; setTimeout(() => { t = Date.now(); ac.abort(); }, 200); await run('compat/slow abort', compat('slow'), { args: { abortSignal: ac.signal } }); await new Promise(r => setTimeout(r, 100)); console.log('   server saw close after abort ms:', closes['slow'] - t); }
await run('compat/stall chunkMs', compat('stall'), { args: { timeout: { chunkMs: 300 } } });
console.log('anthropic hdr/body', JSON.stringify({ v: log.findLast(l => l.url.endsWith('/messages'))?.headers['anthropic-version'], ...log.findLast(l => l.url.endsWith('/messages'))?.body, tools: undefined }).slice(0, 500));
s.close(); process.exit(0);
