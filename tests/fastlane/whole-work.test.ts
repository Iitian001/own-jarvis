/** "Make me a presentation about ..." goes to the chat, and nothing on the screen is touched before (laptop, 28 Dec 2026). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Macros } from '../../server/fastlane/macros.ts';
import { testApp } from '../helpers.ts';
import { run } from '../screen/web-rig.ts';

test('a whole presentation is left to the chat: no page is opened and nothing is pressed', () => run(async (r) => {
  r.d.log.length = 0; const x = await r.say('Make me a presentation in PowerPoint about the attention architecture of LLMs, the paper Attention Is All You Need. Save it as attention.');
  assert.equal(x.handled, false, JSON.stringify(x)); assert.equal(r.asks.length, 0, 'the fast planner is not asked'); assert.ok(!r.d.log.some((l) => /open|press|click|type|key/.test(l)), r.d.log.join('\n'));
}, ['open https://docs.google.com/presentation/create', 'press Presentation', 'done']));
test('"I can\'t" of the small model is no answer: the strong one gets the order, and nothing of it is learned', () => run(async (r) => {
  const x = await r.say('open notepad and put milk on a note'); assert.equal(x.handled, false, JSON.stringify(x)); assert.equal(r.asks.length, 1, 'the small model was asked'); assert.equal(r.app.ctx.db.prepare('select count(*) n from macros').pluck().get(), 0);
}, ['say I can’t do that, but I can help with something else.', 'done']));
test('a learned sentence is no way of doing things: it is never saved, and an old one is ignored', async () => {
  const { app } = await testApp([]).then((app) => ({ app })), db = app.ctx.db, m = new Macros(db); try {
    assert.equal(m.make('open the garden thing', ['app Paint', 'say I can’t do that']), null); const ok = m.make('open the garden thing', ['app Paint'])!; assert.ok(ok);
    m.save({ ...ok, steps: ok.steps.replace('"app Paint"', '"app Paint","say I can’t do that"') }); assert.equal(new Macros(db).match('open the garden thing'), null); m.save(ok); assert.deepEqual(new Macros(db).match('open the garden thing')?.lines, ['app Paint']);
  } finally { await app.close(); }
});
test('"can\'t" in a sentence after something was done is an answer: the order is not carried out a second time by the strong model', () => run(async (r) => {
  const x = await r.say('open notepad and put milk on a note'); assert.equal(r.asks.length, 1); assert.equal(x.handled, true, JSON.stringify(x));
}, ['open https://news.example/', 'say I told Mom you can\'t come tonight', 'done']));
test('a job on the screen that ends in "I can\'t" is not reported as done to the model that asked for it', () => run(async (r) => { // "Delete the file prices", 28 Dec 2026
  const go = r.ctx.runs.create({ origin: 'owner', conversationId: 'c', ownerText: 'delete the file prices' }), o = JSON.stringify(await r.app.core.tools.get('screen_task')!.run({ goal: 'delete the file prices', lane: 'desktop' }, { signal: go.signal, runId: go.id, callId: '1', report() {}, mark() {}, undoable() {}, card() {} }));
  assert.match(o, /Not finished/); assert.doesNotMatch(o, /Done\. Steps/);
}, ['say File Explorer is not available, so I can’t do that', 'done']));
