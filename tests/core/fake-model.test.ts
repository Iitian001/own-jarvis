import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { FakeModel } from '../fake-model/server.ts';
const f = await new FakeModel().start(); after(() => f.stop());
const post = (p: string, body: object) => fetch(f.url + p, { method: 'POST', body: JSON.stringify(body) });
const events = async (r: Response) => (await r.text()).split('\n').filter((l) => l.startsWith('data: ') && !l.includes('[DONE]')).map((l) => JSON.parse(l.slice(6)));
test('fake model: text, tools, errors, limits and cuts on both APIs', async () => {
  f.script([{ text: 'Hello there', reasoning: 'hm' }, { toolCalls: [{ name: 'volume', args: { level: 3 } }] }, { error: { status: 503 } }]);
  const a = await events(await post('/responses', { stream: true, input: 'hi', model: 'fake-fast' })); assert.equal(a.filter((e) => e.type === 'response.output_text.delta').map((e) => e.delta).join(''), 'Hello there'); assert.equal(a.at(-1).type, 'response.completed');
  const b = await events(await post('/chat/completions', { stream: true, messages: [{ role: 'user', content: 'x' }], tools: [{ type: 'function', function: { name: 'volume' } }] })); assert.equal(b.flatMap((e) => e.choices[0]?.delta.tool_calls ?? []).map((c: any) => c.function.arguments).join(''), '{"level":3}'); assert.deepEqual(f.requests.at(-1)!.toolNames, ['volume']);
  assert.equal((await post('/responses', { stream: true, input: 'x' })).status, 503); const l = await post('/chat/completions', { messages: [{ role: 'user', content: '[limit]' }] }); assert.equal(l.status, 429); assert.equal(l.headers.get('retry-after'), '2'); await assert.rejects(async () => (await post('/responses', { stream: true, input: '[drop]' })).text());
});
