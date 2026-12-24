// The same missions through the real brain, providers and loop. Only the model at the end of the wire is a fake.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Swarm } from '../../server/swarm/engine.ts';
import { autoAnswer } from '../helpers.ts';
import { ended, j, roleOf, story, until, world } from './kit.ts';

test('real brain: mission from chat tool to checked report', async () => {
  const x = await world({ realBrain: true }), s = x.app.ctx.services.get('swarm') as Swarm; try {
    x.fake.script(story()); const run = x.app.ctx.runs.create({ origin: 'owner', conversationId: 'c1' }), r = await run.exec({ callId: 'm', name: 'start_mission', input: { goal: 'Compare the heat pumps' } }); assert.ok(r.ok, JSON.stringify(r)); run.finish('done');
    const m = await ended(() => s.get(s.list()[0]!.id)); assert.equal(m.state, 'done', m.error); assert.match(m.answer!, /3 confirmed, 0 not/); assert.equal(m.conversationId, 'c1'); assert.ok(m.agents.filter((a) => a.name.startsWith('Scout')).every((a) => a.tokens > 0));
  } finally { await x.end(); }
});
test('real brain: stop all cuts the requests, a used-up plan pauses the mission', async () => {
  const x = await world({ realBrain: true }), s = x.app.ctx.services.get('swarm') as Swarm; try {
    x.fake.script(story((_, role) => (role === 'scout' ? { chunks: Array.from({ length: 400 }, () => 'word '), gapMs: 25 } : undefined))); let id = (await s.launch({ goal: 'Compare heat pumps', by: 'owner' })).id; await until(() => x.fake.active >= 1); x.app.core.runs.stopAll(); assert.equal((await ended(() => s.get(id))).state, 'stopped'); await until(() => x.fake.active === 0);
    x.fake.script(story((_, role) => (role === 'scout' ? { error: { status: 429, code: 'usage_limit_reached', message: 'You have reached your limit.' } } : undefined))); id = (await s.launch({ goal: 'Compare heat pumps', by: 'owner' })).id; const m = await ended(() => s.get(id)); assert.equal(m.state, 'needs-owner', `${m.state} ${m.error}`); assert.match(m.error!, /limit/);
  } finally { await x.end(); }
});
test('real brain: writes a skill and the owner approves it', async () => {
  const x = await world({ realBrain: true }), asked = autoAnswer(x.app, true); try {
    x.fake.script((r) => (roleOf(r) === 'forge' ? j({ name: 'double', kind: 'code', description: 'Doubles a number.', body: 'export default (a) => a.n * 2', tools: [], params: [{ name: 'n', what: 'a number' }], tests: [{ argsJson: '{"n":2}', expectJson: '4', given: [] }] }) : { text: '?' })); const run = x.app.ctx.runs.create({ origin: 'owner' });
    assert.ok((await run.exec({ callId: 'a', name: 'make_skill', input: { request: 'Make a skill that doubles' } })).ok); assert.equal(asked.length, 1); assert.deepEqual((await run.exec({ callId: 'b', name: 'use_skill', input: { name: 'double', args: { n: 21 } } })).content, [{ type: 'text', text: '42' }]); run.finish('done');
  } finally { await x.end(); }
});
