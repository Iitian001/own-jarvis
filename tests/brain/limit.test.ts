import assert from 'node:assert/strict';
import { test } from 'node:test';
import { rig } from './rig.ts';

const HOUR = 3600_000, signal = new AbortController().signal, tick = (ms = 30) => new Promise((r) => setTimeout(r, ms));
test('nothing Jarvis sends breaks the documented limits of the plan route', async () => {
  const x = await rig(); try {
    x.plan.script((r) => (r.body.text?.format ? { text: '{"a":1}' } : { text: 'Fine.' })); await x.ask('Hi'); await x.ask('Again', 't1');
    await x.brain.complete({ system: 's', input: 'y', maxTokens: 50, signal }); await x.brain.complete({ system: 's', input: 'y', tier: 'smart', schema: { type: 'object', properties: { a: { type: 'number' } }, required: ['a'], additionalProperties: false }, signal }); await x.helper(); await x.brain.webSearch('tallest bridge', signal); for await (const e of x.brain.stream({ system: 's', input: 'y', effort: 'none', signal })) void e;
    assert.equal(x.plan.requests.length, 7); assert.deepEqual(x.plan.problems, []);
    const raw = await fetch(`${x.plan.url}/responses`, { method: 'POST', body: JSON.stringify({ model: 'm', store: false, stream: true, input: [], max_output_tokens: 5 }) }); assert.equal(raw.status, 400); assert.equal((await raw.json() as { error: { param: string } }).error.param, 'max_output_tokens'); // the stand-in really refuses
  } finally { await x.end(); }
});
for (const how of ['http', 'stream'] as const) test(`plan used up (${how}): plain words, a link, no invented time; it stays until an answer comes`, async () => {
  const x = await rig(); try {
    x.plan.limit = how; const r = await x.ask('Hi'); assert.equal(r.end.error?.kind, 'plan-limit'); assert.match(r.end.error!.message, /reached its limit.*Helpers and background work wait.*your own questions still try/); assert.equal(r.end.error!.link?.url, 'https://chatgpt.com/settings/usage'); assert.equal(r.end.error!.retryAfterMs, undefined); assert.equal(x.plan.requests.length, 1); // not hammered
    let p = (await x.list())[0]!; assert.equal(p.limit?.kind, 'plan-limit'); assert.equal(p.limit!.link?.label, 'See your usage'); assert.equal(p.state, 'error');
    x.clock.ahead = 5 * HOUR; p = (await x.list())[0]!; assert.equal(p.limit?.kind, 'plan-limit', 'time alone does not end it');
    x.plan.limit = undefined; assert.equal((await x.ask('Hello')).end.reason, 'done'); p = (await x.list())[0]!; assert.equal(p.limit, undefined); assert.equal(p.state, 'ready'); assert.equal((await x.page.api<{ note?: string }>('GET', '/api/auth')).body.note, undefined);
  } finally { await x.end(); }
});
test('helpers and background work wait; after half an hour ONE of them looks, the others wait for what it finds', async () => {
  const x = await rig(); try {
    await x.set({ background: { enabled: true } }); x.plan.limit = 'http'; await x.ask('Hi'); const at = x.plan.requests.length;
    const no = await x.helper(); assert.equal(no.status, 'failed'); assert.match(no.error!, /limit/); await assert.rejects(x.brain.complete({ system: 's', input: 'y', background: true, signal }), /limit/); assert.equal(x.plan.requests.length, at);
    assert.equal((await x.ask('Me')).end.error?.kind, 'plan-limit'); assert.equal(x.plan.requests.length, at + 1, 'the owner is never locked out');
    x.clock.ahead = 31 * 60_000; const all = await Promise.all(Array.from({ length: 6 }, () => x.helper())); assert.ok(all.every((r) => r.status === 'failed')); assert.equal(x.plan.requests.length, at + 2, 'one look, not six');
    x.clock.ahead = 62 * 60_000; x.plan.limit = undefined; x.plan.script(() => ({ text: 'ok', firstMs: 40 })); assert.ok((await Promise.all(Array.from({ length: 6 }, () => x.helper()))).every((r) => r.status === 'done')); assert.equal(x.plan.requests.length, at + 8);
  } finally { await x.end(); }
});
test('a helper that is stopped while it looks does not leave the others waiting', async () => {
  const x = await rig(); try {
    x.plan.limit = 'http'; await x.ask('Hi'); x.plan.limit = undefined; x.clock.ahead = 31 * 60_000; x.plan.script((_, n) => (n === 0 ? { text: 'slow', firstMs: 5000 } : { text: 'ok' }));
    const run = x.app.ctx.runs.create({ origin: 'agent', agentId: 'z' }), a = x.brain.agent({ run, instructions: 'x', input: [{ type: 'text', text: 'go' }] }); await tick(80); const b = x.helper(); await tick(); assert.equal(x.plan.requests.length, 2); run.stop('enough'); assert.equal((await a).status, 'stopped'); assert.equal((await b).status, 'done');
  } finally { await x.end(); }
});
test('an answer to a question from before the limit does not end it', async () => {
  const x = await rig(); try {
    x.plan.script([{ text: 'slow but fine', firstMs: 250 }]); const slow = x.ask('Long one'); await tick(80); x.plan.limit = 'http'; await x.ask('Hi'); assert.equal((await slow).end.reason, 'done'); assert.equal((await x.list())[0]!.limit?.kind, 'plan-limit');
  } finally { await x.end(); }
});
test('another provider takes over at once; the plan is first again when it works', async () => {
  const x = await rig({ other: true }); try {
    x.other.script(() => ({ text: 'Me.' })); x.plan.limit = 'http'; const r = await x.ask('Hi'); assert.equal(r.end.providerId, x.otherId); assert.equal((r.events.find((e) => e.type === 'turn.switched') as { because: { kind: string } }).because.kind, 'plan-limit');
    await x.ask('Two'); assert.equal(x.plan.requests.length, 1); x.clock.ahead = 11 * 60_000; await x.ask('Three'); assert.equal(x.plan.requests.length, 2); x.clock.ahead = 22 * 60_000; x.plan.limit = undefined; assert.equal((await x.ask('Four')).end.providerId, 'chatgpt'); assert.equal((await x.ask('Five')).end.providerId, 'chatgpt');
    x.plan.limit = 'http'; await x.ask('Six'); const n = x.plan.requests.length; assert.equal(await x.brain.webSearch('bridge', signal), null, 'the other search engine is used'); assert.equal(x.plan.requests.length, n);
  } finally { await x.end(); }
});
