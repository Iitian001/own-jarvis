// Missions on the ChatGPT plan (a stand-in that refuses what the real one refuses) and a second provider, with the plan used up on the way.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import skills from '../../server/skills/module.ts';
import type { Swarm } from '../../server/swarm/engine.ts';
import swarm from '../../server/swarm/module.ts';
import { rig } from '../brain/rig.ts';
import type { Seen } from '../fake-model/server.ts';
import { ended, j, parts, PLAN, roleOf, story, until, type World } from './kit.ts';

const LIMIT = { error: { status: 429, code: 'subscription_sharing_usage_limit_exceeded' } }, names = (rs: Seen[], role: string) => rs.filter((r) => roleOf(r) === role && !r.toolOutputs.length).map((r) => /the (alpha|beta|gamma) heat/.exec(r.text)?.[1] ?? '?').sort();
const start = async (o: { other?: boolean; far?: boolean } = {}) => { const w: World = { pages: [], saved: [], slowPageMs: 0 }, x = await rig({ ...o, extra: [parts(w), swarm, skills] }), s = x.app.ctx.services.get('swarm') as Swarm; return { ...x, w, sw: s, both: undefined, run: async () => (await s.launch({ goal: 'Compare the heat pumps', by: 'owner' })).id }; };

test('a whole mission on the plan sends nothing the plan refuses', async () => {
  const x = await start(); try { x.plan.script(story()); const id = await x.run(), m = await ended(() => x.sw.get(id)); assert.equal(m.state, 'done', m.error); assert.deepEqual(x.plan.problems, []); assert.ok(m.agents.every((a) => a.model === 'ChatGPT plan' || !a.tokens), JSON.stringify(m.agents.map((a) => a.model))); } finally { await x.end(); }
});
test('the owner\'s number is what really runs: 1, and 8 scouts side by side', async () => {
  const x = await start(); try {
    const tasks = Array.from({ length: 8 }, (_, i) => ({ name: `T${i}`, task: `Find part ${i} of the alpha heat pump.`, reach: 'web' as const })), slow = story((r, role) => (role === 'lead' ? j({ ...PLAN, tasks }) : role === 'scout' && !r.toolOutputs.length ? { toolCalls: [{ name: 'read_page', args: { url: 'https://alpha.example/facts' } }], firstMs: 120 } : undefined));
    for (const n of [1, 8]) { await x.set({ limits: { agentsAtOnce: n } }); x.plan.reset(); x.plan.script(slow); const id = await x.run(), m = await ended(() => x.sw.get(id)); assert.equal(m.state, 'done', m.error); assert.equal(x.plan.peak, n); assert.equal(m.agents.filter((a) => a.name.startsWith('Scout')).length, n === 8 ? 8 : 6); }
  } finally { await x.end(); }
});
test('helpers of one mission work on both providers', async () => {
  const x = await start({ other: true, far: true }); try {
    const s = story((r, role) => (role === 'scout' && !r.toolOutputs.length ? { ...story()(r), firstMs: 60 } : undefined)); x.plan.script(s); x.other.script(s); const id = await x.run(), m = await ended(() => x.sw.get(id)); assert.equal(m.state, 'done', m.error); assert.match(m.answer!, /3 confirmed, 0 not/);
    const a = names(x.plan.requests, 'scout'), b = names(x.other.requests, 'scout'); assert.ok(a.length && b.length, `${a} / ${b}`); assert.deepEqual([...a, ...b].sort(), ['alpha', 'beta', 'gamma']); assert.deepEqual([...new Set(m.agents.filter((y) => y.name.startsWith('Scout')).map((y) => y.model))].sort(), ['ChatGPT plan', 'Other']);
  } finally { await x.end(); }
});
test('the plan runs out in the middle: its helpers move to the other provider, no page is read twice', async () => {
  const x = await start({ other: true, far: true }); try {
    let out = false; x.plan.script(story((r, role) => (out || (role === 'scout' && r.toolOutputs.length) ? ((out = true), LIMIT) : undefined)));
    // what the plan's helper did arrives as notes; the answer is then made from them
    x.other.script((r) => { const k = roleOf(r) === 'scout' && r.text.includes('A tool answered') && /the (alpha|beta|gamma) heat/.exec(JSON.stringify(r.body.messages))?.[1]; return story()(k ? { ...r, text: `the ${k} heat`, toolOutputs: ['x'] } : r); }); const id = await x.run(), m = await ended(() => x.sw.get(id)); assert.equal(m.state, 'done', m.error); assert.match(m.answer!, /3 confirmed, 0 not/); assert.equal(x.w.pages.length, 3, x.w.pages.join()); assert.equal(new Set(x.w.pages).size, 3);
  } finally { await x.end(); }
});
test('only the plan, and it runs out: finished scouts are kept, plain words, and it goes on without repeating them', async () => {
  const x = await start(); try {
    let out = true; x.plan.script(story((r, role) => (role === 'scout' && /beta/.test(r.text) && out ? { ...LIMIT } : role === 'scout' && r.toolOutputs.length && out ? { ...story()(r), firstMs: 150 } : undefined)));
    const id = await x.run(), m = await ended(() => x.sw.get(id)); assert.equal(m.state, 'needs-owner'); assert.match(m.error!, /ChatGPT plan has reached its limit.*goes on where it stopped when you press Continue/); const done = m.agents.filter((a) => a.name.startsWith('Scout') && a.state === 'done').length; assert.ok(done >= 1, JSON.stringify(m.agents.map((a) => [a.name, a.state, a.error])));
    const pages = [...x.w.pages]; out = false; const note = x.s.waitFor('notice', (e) => /can be used again.*press Continue/.test(e.text)); await x.ask('Hi'); await note; assert.equal(x.sw.get(id)!.state, 'needs-owner', 'background work is off, so it waits for the owner'); x.sw.resume(id); const f = await ended(() => x.sw.get(id)); assert.equal(f.state, 'done', f.error); assert.match(f.answer!, /3 confirmed, 0 not/); const again = x.w.pages.slice(pages.length); assert.equal(again.length, 3 - done, again.join());
  } finally { await x.end(); }
});
test('with background work on, a waiting mission goes on by itself as soon as the plan answers', async () => {
  const x = await start(); try {
    await x.set({ background: { enabled: true } }); let out = true; x.plan.script(story((_, role) => (role === 'scout' && out ? LIMIT : undefined))); const id = await x.run(); assert.equal((await ended(() => x.sw.get(id))).state, 'needs-owner'); out = false; await x.ask('Hi'); await until(() => x.sw.get(id)!.state === 'done');
  } finally { await x.end(); }
});
for (const background of [false, true]) test(`a late answer clears the limit before the mission has paused: ${background ? 'it goes on by itself' : 'the owner is told'}`, async () => {
  const x = await start(); try {
    if (background) await x.set({ background: { enabled: true } }); let out = true; x.plan.script(story((r, role) => (role === 'scout' && /beta/.test(r.text) && out ? { ...LIMIT } : role === 'scout' && r.toolOutputs.length && out ? { ...story()(r), firstMs: 700 } : undefined)));
    const off = x.app.ctx.bus.on('providers', (e) => { if (!e.providers.some((y) => y.limit)) return; off(); setImmediate(() => { out = false; void x.ask('Hi'); }); });
    const note = background ? undefined : x.s.waitFor('notice', (e) => /can be used again.*press Continue/.test(e.text)), id = await x.run(); if (background) return void (await until(() => x.sw.get(id)!.state === 'done')); await note; assert.equal(x.sw.get(id)!.state, 'needs-owner'); x.sw.resume(id); assert.equal((await ended(() => x.sw.get(id))).state, 'done');
  } finally { await x.end(); }
});
test('Continue looks at once, without waiting for the half hour', async () => {
  const x = await start(); try { let out = true; x.plan.script(story(() => (out ? LIMIT : undefined))); const id = await x.run(); assert.equal((await ended(() => x.sw.get(id))).state, 'needs-owner'); out = false; x.sw.resume(id); assert.equal((await ended(() => x.sw.get(id))).state, 'done'); } finally { await x.end(); }
});
test('a scout that looks on the laptop never uses the second provider, and nor does what is written from it', async () => {
  const x = await start({ other: true, far: true }); try {
    const mix = story((r, role) => (role === 'lead' ? j({ ...PLAN, tasks: [...PLAN.tasks.slice(0, 2), { name: 'Budget', task: 'Find the budget on the laptop.', reach: 'laptop' }] }) : role === 'scout' && /budget/.test(r.text) ? (r.toolOutputs.length ? j({ summary: 'Budget is 8,000.', claims: [], problems: [] }) : { toolCalls: [{ name: 'find_files', args: { query: 'heat' } }], firstMs: 100 }) : undefined)); x.plan.script(mix); x.other.script(mix);
    const id = await x.run(), m = await ended(() => x.sw.get(id)); assert.equal(m.state, 'done', m.error); assert.ok(x.other.requests.length > 0, 'a web scout was there'); assert.ok(x.other.requests.every((r) => roleOf(r) === 'scout')); assert.ok(!/8,000|budget/i.test(JSON.stringify(x.other.requests.map((r) => r.body.messages))));
  } finally { await x.end(); }
});

test('the internet goes away in the middle: the mission waits instead of failing, and what is done is not done again', async () => {
  const x = await start(); try {
    let gone = false; x.plan.script(story((r, role) => (gone || (role === 'scout' && /gamma/.test(r.text) && r.toolOutputs.length && x.w.pages.length === 3) ? ((gone = true), { error: { status: 502, message: 'Bad gateway' } }) : undefined)));
    const id = await x.run(), m = await ended(() => x.sw.get(id)); assert.equal(m.state, 'needs-owner', m.error); assert.match(m.error!, /could not be reached.*goes on where it stopped when you press Continue/);
    gone = false; x.plan.script(story()); x.sw.resume(id); const f = await ended(() => x.sw.get(id)); assert.equal(f.state, 'done', f.error); assert.match(f.answer!, /3 confirmed, 0 not/);
  } finally { await x.end(); }
});
