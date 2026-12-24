import { streamText, tool, jsonSchema, isStepCount } from 'ai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { createOpenAI } from '@ai-sdk/openai';
import { createAnthropic } from '@ai-sdk/anthropic';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import { start, log } from './fake.ts';
const s = await start(); const baseURL = `http://127.0.0.1:${s.port}/v1`;
const compat = createOpenAICompatible({ name: 'jarvis', baseURL, apiKey: 'k', includeUsage: true }); const oai = createOpenAI({ baseURL, apiKey: 'k' }); const ant = createAnthropic({ baseURL, authToken: 'k' }); const or = createOpenRouter({ baseURL, apiKey: 'k' });
// One step per call; WE own the loop. tools have no execute.
const tools = { weather: tool({ description: 'w', inputSchema: jsonSchema({ type: 'object', properties: { city: { type: 'string' } } }) }), now: tool({ inputSchema: jsonSchema({ type: 'object', properties: {} }) }) } as any;
async function two(label: string, model: any, extra: any = {}) {
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  let messages: any[] = [{ role: 'user', content: [{ type: 'text', text: 'hi' }, { type: 'file', mediaType: 'image/png', data: png }] }];
  for (let step = 0; step < 3; step++) {
    const r = streamText({ model, tools, messages, maxRetries: 0, onError() {}, ...extra }); const calls: any[] = []; const seq: string[] = [];
    try { for await (const p of r.stream as any) { if (seq.at(-1) !== p.type) seq.push(p.type); if (p.type === 'tool-call') calls.push(p); if (p.type === 'error') console.log('  err', String(p.error?.message).slice(0, 120)); } } catch (e: any) { console.log('  threw', e.message); break; }
    console.log(label, 'step', step, seq.join(','), JSON.stringify(calls.map(c => c.input)));
    if (!calls.length) { console.log('  usage', await Promise.resolve(r.usage).then(u=>JSON.stringify({i:u.inputTokens,o:u.outputTokens}),e=>'ERR '+e.name)); break; }
    messages.push(...(await r.finalStep).response.messages, { role: 'tool', content: calls.map(c => ({ type: 'tool-result', toolCallId: c.toolCallId, toolName: c.toolName, output: { type: 'text', value: 'sunny' } })) });
  }
  const b = log.at(-1).body; console.log('  LAST BODY', JSON.stringify(b.messages ?? b.input).replace(png, '<png>').slice(0, 1100), 'store=', b.store, 'include=', b.include);
}
await two('compat', compat('interleaved')); await two('deepseek', compat('deepseek')); await two('gemini', compat('gemini'));
await two('openrouter', or.chat('openrouter'));
await two('resp default', oai.responses('resp')); await two('resp store:false', oai.responses('resp'), { providerOptions: { openai: { store: false } } });
await two('claude', ant('claude-opus-5-6'));
console.log('auth hdr', log.at(-1).headers.authorization, log.at(-1).headers['x-api-key'], log.at(-1).body.max_tokens, JSON.stringify(log.at(-1).body.tools));
s.close(); process.exit(0);
