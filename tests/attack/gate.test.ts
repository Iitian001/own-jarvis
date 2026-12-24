/** Many requests at once, and a model that does not take no for an answer. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as z from 'zod';
import { defineTool } from '../../shared/index.ts';
import { autoAnswer, testApp } from '../helpers.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type App = Awaited<ReturnType<typeof testApp>>;
const setUp = async () => {
  const app = await testApp([]), did: string[] = []; let n = 0;
  app.core.tools.register(defineTool({ name: 'look_at', title: 'Read a page', risk: 0, kind: 'read', reversible: true, parallel: true, description: 'x', flow: { egress: true }, target: (a) => ({ url: a.url }), input: z.object({ url: z.string() }), preview: (a) => a.url, run: async (a) => { did.push(a.url); return 'text'; } }), 'test');
  app.core.tools.register(defineTool({ name: 'send_it', title: 'Send', risk: 2, kind: 'send', reversible: false, description: 'x', input: z.object({ to: z.string() }), preview: (a) => a.to, run: async (a) => { did.push(a.to); return 'sent'; } }), 'test');
  const go = (run: ReturnType<App['core']['runs']['create']>, name: string, input: object) => run.exec({ callId: `g${++n}`, name, input }); return { app, did, go };
};

test('thirty reads that all need an OK: a few cards at a time, every one gets its own answer, and Stop clears them all', async () => {
  const { app, did, go } = await setUp(); try {
    const run = app.core.runs.create({ origin: 'owner', maxMs: 60_000 }); run.mark({ private: true, sites: ['laptop'] }); const all = Array.from({ length: 30 }, (_, i) => go(run, 'look_at', { url: `https://a.test/${i}` }));
    await sleep(60); let most = app.core.gate.open().length; assert.ok(most >= 2 && most <= 5, String(most)); assert.deepEqual(did, []);
    while (did.length < 12) { const q = app.core.gate.open()[0]!; app.core.gate.answer(q.id, q.digest, true, 'click', false); await sleep(5); most = Math.max(most, app.core.gate.open().length); } assert.ok(most <= 5); assert.equal(new Set(did).size, did.length);
    run.stop(); const r = await Promise.all(all); assert.equal(r.filter((x) => x.ok).length, did.length); assert.deepEqual(app.core.gate.open(), []); assert.ok(r.every((x) => x.ok || x.refused === 'stopped'));
    // The next piece of work is not held up by the one that was stopped.
    const yes = autoAnswer(app, true), next = app.core.runs.create({ origin: 'owner' }); assert.equal((await go(next, 'send_it', { to: 'bob' })).ok, true); assert.equal(yes.length, 1);
  } finally { await app.close(); }
});
test('after two times no, the same thing is not asked again in this piece of work, not by a helper either; a new message may ask again', async () => {
  const { app, did, go } = await setUp(), asked = autoAnswer(app, false); try {
    const run = app.core.runs.create({ origin: 'owner' }), helper = app.core.runs.create({ origin: 'agent', parent: run }); for (const r of [run, run, helper, run]) assert.equal((await go(r, 'send_it', { to: 'eve' })).refused, 'owner'); assert.equal(asked.length, 2, 'two questions (the first no can be a slip), not four');
    for (let i = 0; i < 20; i++) assert.equal((await go(i % 2 ? helper : run, 'send_it', { to: `eve${i}` })).refused, 'owner'); assert.equal(asked.length, 5, 'small changes do not help for long'); assert.deepEqual(did, []); asked.off();
    const yes = autoAnswer(app, true), next = app.core.runs.create({ origin: 'owner' }); assert.equal((await go(next, 'send_it', { to: 'eve' })).ok, true); assert.equal(yes.length, 1); assert.deepEqual(did, ['eve']);
  } finally { await app.close(); }
});
test('everyday use gets no new question: reads, small actions and one yes work as before', async () => {
  const { app, did, go } = await setUp(), asked = autoAnswer(app, true); try {
    const run = app.core.runs.create({ origin: 'owner', ownerText: 'compare https://a.test/1 and https://a.test/2' }); assert.ok((await Promise.all([1, 2].map((i) => go(run, 'look_at', { url: `https://a.test/${i}` })))).every((r) => r.ok)); assert.equal(asked.length, 0);
    for (let i = 0; i < 8; i++) assert.equal((await go(run, 'send_it', { to: `friend${i}` })).ok, true); assert.equal(asked.length, 8, 'one question each, no limit on yes'); assert.equal(did.length, 10);
  } finally { await app.close(); }
});
