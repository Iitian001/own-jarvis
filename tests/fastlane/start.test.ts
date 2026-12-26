/** Right after a start, and sums in the Calculator. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BrainEvent } from '../../shared/index.ts';
import { defineModule, type ModuleContext } from '../../server/core/module.ts';
import { figure, instant, type Ctx } from '../../server/fastlane/grammar.ts';
import fastlane from '../../server/fastlane/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import { autoAnswer, testApp } from '../helpers.ts';
import { FakeDesk } from '../screen/fake-desk.ts';

async function fresh(after: number, set: (d: FakeDesk) => void = () => {}) {
  const d = new FakeDesk(); d.appsAfter = after; set(d); let x!: ModuleContext, asked = 0; const brain = { warm() {}, async *stream(): AsyncGenerator<BrainEvent> { asked++; yield { type: 'text', delta: 'pass\n' }; yield { type: 'end', reason: 'done' }; } };
  const app = await testApp([screenModule({ hands: (c) => { x = c; return d; } }), defineModule({ id: 'b', register(c) { c.services.provide('brain', brain as never); } }), fastlane]); const say = (text: string) => x.services.get('fastlane').tryHandle({ text, conversationId: 'c', source: 'typed', signal: new AbortController().signal }); return { d, app, c: controlOf(x.services)!, say, models: () => asked, fast: x.services.get('fastlane') };
}
test('"open calculator" right after a start waits for the list of programs and needs no model', async () => {
  const r = await fresh(400); try { assert.equal(r.c.desktop.knownApps.length, 0); const x = await r.say('open calculator'); assert.ok(x.handled && x.ok && x.lane === 'instant', JSON.stringify(x)); assert.equal(r.models(), 0); assert.deepEqual(r.d.opened, ['app:Calculator']); } finally { await r.app.close(); }
});
test('also when the helper itself is still starting', async () => {
  const r = await fresh(50, (d) => { const go = d.ensure.bind(d); d.ensure = async () => { await new Promise((y) => setTimeout(y, 300)); await go(); }; }); try { const x = await r.say('open calculator'); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.equal(r.models(), 0); } finally { await r.app.close(); }
});
test('a list that never comes holds nothing up for long, and other commands do not wait at all', async () => {
  const r = await fresh(20_000); try { let t = performance.now(); const v = await r.say('volume 30'); assert.ok(v.handled && v.ok); assert.ok(performance.now() - t < 1000); t = performance.now(); await r.say('open calculator'); const ms = performance.now() - t; assert.ok(ms > 3000 && ms < 6500, `${Math.round(ms)} ms`); } finally { await r.app.close(); }
});
test('"open calculator and work out 12 plus 30": no question, no model, and the answer is read from the calculator', async () => {
  const r = await fresh(0, (d) => { d.on1['app:Calculator'] = () => { d.calculator(); }; }); try { const q = autoAnswer(r.app, false); for (const [s, a] of [['open calculator and work out 12 plus 30', '12 + 30 = 42'], ['Open the calculator app and then work out 12 plus 30 in it.', '12 + 30 = 42'], ['calculate 7.5 times 4 in the calculator', '7.5 * 4 = 30'], ['work out two hundred and six minus thirty five on the calculator', '206 - 35 = 171']] as const) { const x = await r.say(s); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.equal(x.say, a); } assert.equal(q.length, 0); assert.equal(r.models(), 0); assert.equal(r.d.opened.length, 1, 'the open calculator is used again'); } finally { await r.app.close(); }
});
test('a calculator whose buttons are named with digits and signs still works out the sum', async () => {
  const r = await fresh(0, (d) => { d.on1['app:Calculator'] = () => { d.calculator(true, 'digits'); }; }); try { const q = autoAnswer(r.app, false), x = await r.say('open calculator and work out 12 plus 30'); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.equal(x.say, '12 + 30 = 42'); assert.equal(q.length, 0); q.off(); } finally { await r.app.close(); }
});
test('an unknown calculator whose buttons have no names says so, and presses nothing', async () => {
  const r = await fresh(0, (d) => { d.on1['app:Calculator'] = () => { d.calculator(false, 'none'); }; }); try { const q = autoAnswer(r.app, true), x = await r.say('open calculator and work out 12 plus 30'); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(x.say!, /no names I can press/); assert.deepEqual(r.d.effects, []); q.off(); } finally { await r.app.close(); }
});
test('without screen hands, opening a program says so instead of handing the sentence on', async () => {
  if (process.platform === 'win32') return;
  const app = await testApp([screenModule(), fastlane]); try {
    app.ctx.db.prepare("insert into conversations(id,title,created,updated) values('c','t',0,0)").run();
    const say = (text: string) => app.ctx.services.get('fastlane').tryHandle({ text, conversationId: 'c', source: 'typed', signal: new AbortController().signal });
    for (const s of ['open youtube', 'open whatsapp', 'open calculator', 'play kesariya on youtube']) { const x = await say(s); assert.ok(x.handled && !x.ok, s + JSON.stringify(x)); assert.match(x.say!, /Windows only/); }
    assert.equal((await say('what is the capital of France')).handled, false);
  } finally { await app.close(); }
});
test('sums: only two plain numbers; everything longer goes to the planner', () => {
  const x: Ctx = { apps: ['Calculator'], open: [], people: () => [], files: [] }, got = (s: string) => { const h = instant(s, x), a = h?.kind === 'do' ? h.acts[0]! : undefined; return a?.do === 'sum' ? `${a.a}${a.op}${a.b}` : a?.do ?? 'model'; };
  for (const [s, w] of Object.entries({ 'open calculator and add 12 and 30': '12+30', 'open calculator and divide it': 'model', 'open calculator and work out 2 + 3 * 4': 'model', 'open calculator and work out 12 plus 30 and send it to Amma': 'model', 'open the calculator': 'app', 'open calc and do 1,200 / 4': '1200/4', 'use calculator to work out 12 into 30': '12*30', 'calculate 9 x 9 using calculator': '9*9', 'open calculator and work out my taxes': 'model' })) assert.equal(got(s), w, s);
  for (const [s, w] of Object.entries({ 'thirty five': '35', 'two hundred and six': '206', 'three thousand four hundred': '3400', 'one two': undefined, 'twenty twelve': undefined, 'five hundred apples': undefined, '1.2.3': undefined })) assert.equal(figure(s), w, s); assert.equal(instant('open calculator and work out 1 plus 2', { ...x, apps: [] }), null);
});
test('"volume up" said once runs once, although the words are seen early', async () => { const r = await fresh(0); try { await r.c.desktop.apps(); for (const p of ['volume', 'volume up']) { r.fast.preview!(p); await new Promise((y) => setTimeout(y, 200)); } assert.equal(r.d.volume, 40, 'seeing the words does nothing'); await r.say('volume up'); assert.equal(r.d.volume, 50); } finally { await r.app.close(); } });

const HANDLESS = ['mujhe kal 7 baje remind karo', 'ek joke likho', '2400 ka 15 percent calculate karo', 'mere reminders dikhao', 'aaj ki news dikhao', 'play a quiz with me', 'type of diabetes and their signs', 'email me ideas for a birthday party', 'Mail her', 'write a poem on google docs history', 'close friends gift ideas'];
test('without screen hands, or with them switched off, everyday sentences still reach the chat', async () => {
  const none = process.platform === 'win32' ? undefined : await testApp([screenModule(), fastlane]), off = await fresh(0); try {
    await off.c.start(); await off.c.desktop.apps(); off.app.core.settings.ownerPatch({ screen: { enabled: false } }); off.c.switched(false); for (let i = 0; i < 100 && off.c.able; i++) await new Promise((y) => setTimeout(y, 10)); assert.equal(off.c.able, false);
    for (const [app, name] of [[none, 'none'], [off.app, 'off']] as const) { if (!app) continue; const say = (text: string) => app.ctx.services.get('fastlane').tryHandle({ text, conversationId: 'c', source: 'typed', signal: new AbortController().signal }); for (const s of HANDLESS) assert.equal((await say(s)).handled, false, `${name}: ${s}`); for (const s of ['open whatsapp', 'open notepad', 'notepad kholo', 'scroll down', 'type hello']) { const x = await say(s); assert.ok(x.handled && !x.ok, `${name}: ${s} ${JSON.stringify(x)}`); assert.match(x.say!, /Windows only|switched off/); } }
  } finally { await none?.close(); await off.app.close(); }
});
