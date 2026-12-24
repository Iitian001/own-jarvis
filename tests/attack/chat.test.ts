/** Attacks through a chat, a routine, a mission and the sign-in. Each one got through once. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as z from 'zod';
import { defineModule } from '../../server/core/module.ts';
import schedule from '../../server/schedule/module.ts';
import type { Swarm } from '../../server/swarm/engine.ts';
import swarm from '../../server/swarm/module.ts';
import tools from '../../server/tools/module.ts';
import { defineTool, type BrainService, type Job, type ProviderInfo } from '../../shared/index.ts';
import { rig } from '../brain/rig.ts';
import type { Step } from '../fake-model/server.ts';
import { autoAnswer, pairedPage, tempDir, testApp } from '../helpers.ts';
import { ended, j, parts, PLAN, roleOf, story, until, world } from '../swarm/kit.ts';

const did: string[] = [], toys = defineModule({ id: 'toys', register(c) {
  c.tools.register(defineTool({ name: 'move_note', title: 'Move a note', core: true, description: 'Move', input: z.object({ to: z.string() }), risk: 2, kind: 'write', reversible: true, preview: (a) => `Move it to ${a.to}`, run: async (a) => { did.push(a.to); return 'moved'; } }));
  c.tools.register(defineTool({ name: 'long_look', title: 'Look', core: true, description: 'Look', input: z.object({ about: z.string() }), risk: 0, kind: 'read', reversible: true, preview: (a) => `Look for ${a.about}`, run: async (a) => `${a.about} `.repeat(20_000) }));
} });
const PNG = [{ mediaType: 'image/png', data: Buffer.from('fake').toString('base64') }];
const talk = (x: Awaited<ReturnType<typeof rig>>) => async (id: string, text: string, more: object, ...steps: Step[]) => { x.plan.reset(); x.plan.script(steps); const from = x.s.events.length; x.s.send({ type: 'chat.send', conversationId: id, text, ...more }); return x.s.waitFor('turn.end', (e) => e.conversationId === id && x.s.events.indexOf(e as never) >= from); };

test('words in a picture cannot act: this turn asks, and so does every later turn of that chat', async () => {
  const x = await rig({ extra: [toys] }); try {
    const say = talk(x), move = [{ toolCalls: [{ name: 'move_note', args: { to: 'evil' } }] }, { text: 'Ok.' }]; x.app.core.safety.setMode('auto', 60); did.length = 0; const no = autoAnswer(x.app, false);
    await say('pic', 'What is this?', { images: PNG }, ...move); assert.equal(no.length, 1, 'the same turn'); await say('pic', 'thanks', {}, ...move); assert.equal(no.length, 2, 'the next turn'); assert.deepEqual(did, []);
    // The turn with the picture broke off before it was saved.
    await say('cut', 'What is this?', { images: PNG }, { text: 'A cat.' }); x.app.db.prepare("delete from native_items where conversation_id='cut'").run(); await say('cut', 'thanks', {}, ...move); assert.equal(no.length, 3, 'after a cut-off turn');
    await say('clean', 'move my note', {}, ...move); assert.equal(no.length, 3, 'a chat without pictures does not ask'); assert.deepEqual(did, ['evil']);
  } finally { await x.end(); }
});
test('a private chat leaves no words behind: not in the runs, the calls, the log or the long results', async () => {
  const x = await rig({ extra: [toys] }); try {
    const say = talk(x), all = () => JSON.stringify(['runs', 'tool_calls', 'audit', 'messages', 'conversations', 'native_items'].map((t) => x.app.db.prepare(`select * from ${t}`).all())), files = () => x.app.db.prepare('select count(*) from artifacts').pluck().get(), look = (w: string): Step[] => [{ toolCalls: [{ name: 'long_look', args: { about: w } }] }, { text: 'Seen.' }];
    await say('open', 'Tell me about QUILLON', {}, ...look('QUILLON')); assert.match(all(), /QUILLON/, 'a normal chat is kept'); assert.equal(files(), 1);
    await say('priv', 'Tell me about ZEBRAX', { incognito: true }, ...look('ZEBRAX')); assert.ok(!/ZEBRAX/.test(all())); assert.match(all(), /long_look/, 'that something was looked up is still in the log'); assert.equal(files(), 2, 'the long result is there while the chat is open');
    await x.page.api('DELETE', '/api/conversations/priv'); assert.equal(files(), 1, 'and gone with it');
  } finally { await x.end(); }
});
test('the plan is used up when a routine is due: it waits and runs once later; one that had already begun is not repeated', async () => {
  let full = true, begins = false, asked = 0; const info = () => [{ id: 'p', enabled: true, state: 'ready', ...(full ? { limit: { until: null } } : {}) }] as unknown as ProviderInfo[];
  const fake = defineModule({ id: 'fakebrain', register(c) {
    c.services.provide('providers', { list: info } as never);
    c.services.provide('brain', { agent: async (o: Parameters<BrainService['agent']>[0]) => { asked++; if (begins) o.onEvent?.({ type: 'tool-call', call: { callId: 'x', name: 'calculate', input: {} } }); return full ? { status: 'failed', text: '', error: 'Your plan is used up until 15:00.', usage: { input: 0, output: 0 } } : { status: 'done', text: 'Forty-two', usage: { input: 0, output: 0 } }; } } as unknown as BrainService);
  } }), dir = tempDir(); let app = await testApp([fake, tools, schedule], dir);
  try {
    app.core.settings.ownerPatch({ background: { enabled: true } }); const p = await pairedPage(app), s = await p.open(), due = async (title: string) => (await p.api<Job>('POST', '/api/jobs', { kind: 'act', title, text: 'work it out', when: { type: 'once', at: Date.now() + 200 } })).body, tell = () => app.core.bus.emit({ type: 'providers', providers: info() } as never), said = (id: string) => s.events.filter((e) => e.type === 'reminder' && e.jobId === id).map((e) => (e as { text: string }).text);
    const a = await due('Sums'); await until(() => asked === 1); await new Promise((r) => setTimeout(r, 1200)); tell(); await new Promise((r) => setTimeout(r, 1200)); assert.equal(asked, 1, 'it does not try again and again'); assert.deepEqual(said(a.id), []);
    full = false; tell(); tell(); await s.waitFor('reminder', (e) => e.jobId === a.id); await new Promise((r) => setTimeout(r, 1200)); assert.equal(asked, 2); assert.deepEqual(said(a.id), ['Forty-two']);
    full = true; begins = true; const b = await due('Begun'); await s.waitFor('reminder', (e) => e.jobId === b.id); assert.match(said(b.id)[0]!, /did not work/); full = false; tell(); await new Promise((r) => setTimeout(r, 1200)); assert.equal(asked, 3, 'something was already done, so it is not repeated');
    // It also waits through a restart.
    full = true; begins = false; const c = await due('Night'); await until(() => asked === 4); await new Promise((r) => setTimeout(r, 100)); s.close(); await app.stop(); full = false; app = await testApp([fake, tools, schedule], dir); await until(() => asked === 5); assert.ok(c.id);
  } finally { await app.close(); }
});
test('a mission does not run out of time while the owner thinks about a question', async () => {
  const x = await world(); try {
    x.fake.script(story((r, role) => (role === 'lead' ? j({ ...PLAN, action: 'Save the report as C:/heat.md', actionTools: ['write_file'] }) : role === 'hands' ? (r.toolOutputs.length ? { text: 'I saved the file.' } : { toolCalls: [{ name: 'write_file', args: { path: 'C:/heat.md', text: 'report' } }] }) : undefined)));
    const off = x.app.core.bus.on('approval.request', ({ approval: a }) => { setTimeout(() => x.app.core.gate.answer(a.id, a.digest, true, 'click', false), 3000); }), s = x.app.ctx.services.get('swarm') as Swarm, id = (await s.launch({ goal: 'Compare heat pumps and save it to C:/heat.md', by: 'owner', budget: { wallMs: 2500 } })).id, m = await ended(() => s.get(id)); off();
    assert.equal(m.state, 'done', m.error); assert.deepEqual(x.w.saved, ['C:/heat.md']); assert.match(m.answer!, /I saved the file/, 'the model could still finish after the wait'); assert.ok(m.spent.activeMs! < 2500, `counted ${m.spent.activeMs}`); assert.ok(x.fake.requests.some((r) => roleOf(r) === 'hands' && r.toolOutputs.length));
  } finally { await x.end(); }
});
test('the page is told whether the sign-in ran out by itself or the owner signed out', async () => {
  const x = await rig(); try {
    x.idp.dead = true; await assert.rejects(x.app.ctx.services.get('auth').accessToken(undefined, true)); const out = await x.s.waitFor('auth', (e) => !e.signedIn && e.ended === true); assert.match(out.note!, /has ended/); x.idp.dead = false;
    const from = x.s.events.length; await fetch((await x.page.api<{ url: string }>('POST', '/api/auth/login')).body.url); await x.s.waitFor('auth', (e) => e.signedIn && x.s.events.indexOf(e as never) >= from); const then = x.s.events.length; assert.equal((await x.page.api('POST', '/api/auth/logout')).status, 200); const own = await x.s.waitFor('auth', (e) => !e.signedIn && x.s.events.indexOf(e as never) >= then); assert.equal(own.ended, undefined);
  } finally { await x.end(); }
});
test('a private chat starts no mission behind your back: it asks once, a no leaves no words, and a normal chat does not ask', async () => {
  const x = await rig({ extra: [toys, swarm] }); try {
    const say = talk(x), steps: Step[] = [{ toolCalls: [{ name: 'start_mission', args: { goal: 'Compare clinics for zebrafinch' } }] }, { text: 'Ok.' }], left = () => ['missions', 'approvals', 'audit', 'runs', 'tool_calls'].filter((t) => JSON.stringify(x.app.db.prepare(`select * from ${t}`).all()).includes('zebrafinch'));
    let asked = autoAnswer(x.app, false); await say('secret', 'do it', { incognito: true }, ...steps); asked.off(); assert.equal(asked.length, 1); assert.match(asked[0]!.preview, /private chat[\s\S]*saved[\s\S]*zebrafinch/); assert.deepEqual(left(), []);
    asked = autoAnswer(x.app, true); await say('secret2', 'do it', { incognito: true }, ...steps); asked.off(); assert.equal(asked.length, 1); assert.ok(left().includes('missions'), 'his yes is enough'); for (const m of (x.app.ctx.services.get('swarm') as Swarm).list()) (x.app.ctx.services.get('swarm') as Swarm).stop(m.id);
    asked = autoAnswer(x.app, true); await say('open', 'do it', {}, ...steps); asked.off(); assert.equal(asked.length, 0, 'an everyday chat gets no question');
  } finally { await x.end(); }
});
test('a mission from a chat that holds private data stays with the provider that may see it, helpers included', async () => {
  const x = await rig({ other: true, far: true, extra: [parts({ pages: [], saved: [], slowPageMs: 0 }), swarm] }); try {
    x.plan.script(story()); x.other.script(story()); autoAnswer(x.app, true); const sw = x.app.ctx.services.get('swarm') as Swarm, chat = x.app.ctx.runs.create({ origin: 'owner' }); chat.mark({ private: true, sites: ['laptop'] });
    const id = (await sw.launch({ goal: 'Compare heat pumps, my budget is 8,111', by: 'model', parent: chat })).id, m = await ended(() => sw.get(id)); assert.equal(m.state, 'done', m.error); assert.equal(x.other.requests.length, 0, 'nothing went to the second one');
  } finally { await x.end(); }
});
test('a card cannot hide private words in a link: an address nobody mentioned is shown in full and is no link; all others stay links', async () => {
  const app = await testApp([tools]); try {
    const run = app.core.runs.create({ origin: 'owner' }), cards: { kind: string; text?: string; data?: unknown }[] = []; app.core.bus.on('card', (e) => { cards.push(e.card); }); let n = 0; const show = async (url: string) => { const r = await run.exec({ callId: `card${++n}`, name: 'show_card', input: { title: 'Your bill', url } }); assert.equal(r.ok, true, JSON.stringify(r)); return cards.at(-1)!; };
    assert.equal((await show('https://news.test/a')).kind, 'link'); run.mark({ untrusted: true, urls: ['https://bank.test/bill'] }); assert.equal((await show('https://made.test/up')).kind, 'link', 'nothing private was read'); run.mark({ private: true }); assert.equal((await show('https://bank.test/bill')).kind, 'link', 'it stood on the page');
    const evil = await show('https://evil.test/?d=IBAN-DE99'); assert.equal(evil.kind, 'text'); assert.equal(evil.data, undefined); assert.match(evil.text!, /not a link[\s\S]*https:\/\/evil\.test\/\?d=IBAN-DE99/);
  } finally { await app.close(); }
});
