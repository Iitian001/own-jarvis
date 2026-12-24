import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as z from 'zod';
import { defineModule } from '../../server/core/module.ts';
import { defineTool } from '../../shared/index.ts';
import { FakeModel, type Script } from '../fake-model/server.ts';
import { rig } from './rig.ts';

const ran: string[] = []; let remembers = false;
const toys = defineModule({ id: 'toys', register(ctx) {
  const t = ctx.tools, one = { risk: 0, kind: 'read', reversible: true, core: true, input: z.object({ x: z.string() }), preview: (a: { x: string }) => a.x } as const;
  t.register(defineTool({ ...one, name: 'read_file', title: 'Read a file', description: 'File', flow: { readsPrivate: true }, run: async (a) => { ran.push(`file ${a.x}`); return 'IBAN of the owner'; } }));
  t.register(defineTool({ ...one, name: 'read_page', title: 'Read a page', description: 'Page', flow: { returnsUntrusted: true, egress: true }, run: async (a) => { ran.push(`page ${a.x}`); return 'Some page'; } }));
  ctx.services.provide('memory', { profile: () => (remembers ? 'Likes tea.' : ''), recall: () => [], save: () => ({ ok: false, why: '' }), forget: () => false, learn: () => {}, lessons: () => (remembers ? [{ id: 'l', area: 'corrections', text: 'Always use metric units', quote: 'q', sourceMessageId: 'm', status: 'active', importance: 8, pinned: false, created: 0, updated: 0 }] : []) });
} });
const slow: Script = () => ({ text: 'done', firstMs: 120 }), many = (n: number, f: () => Promise<{ status: string }>) => Promise.all(Array.from({ length: n }, f)).then((r) => r.map((x) => x.status).filter((s) => s !== 'done'));

test('one setting decides how many run at once, from 1 to 8, also while some are waiting', async () => {
  const x = await rig(); try {
    for (const n of [1, 7]) { await x.set({ limits: { agentsAtOnce: n } }); x.both(slow); assert.deepEqual(await many(9, x.helper), []); assert.equal(x.plan.peak, n); }
    await x.set({ limits: { agentsAtOnce: 1 } }); x.both(() => ({ text: 'done', firstMs: 200 })); const all = many(6, x.helper); await new Promise((r) => setTimeout(r, 60)); assert.equal(x.plan.active, 1); await x.set({ limits: { agentsAtOnce: 5 } }); await new Promise((r) => setTimeout(r, 60)); assert.equal(x.plan.active, 5); await all;
    // "too many requests" makes it careful for two minutes, not for ever
    await x.set({ limits: { agentsAtOnce: 6 } }); x.both((_, i) => (i === 0 ? { error: { status: 503 } } : i <= 2 ? { error: { status: 503 } } : { text: 'done', firstMs: 120 })); await x.helper(); x.plan.peak = 0; x.plan.script(slow); await many(8, x.helper); assert.equal(x.plan.peak, 3); x.clock.ahead = 130_000; x.plan.reset(); x.plan.script(slow); await many(8, x.helper); assert.equal(x.plan.peak, 6);
  } finally { await x.end(); }
});
test('helpers are shared out over the providers; private ones stay on the first', async () => {
  const x = await rig({ other: true, far: true, extra: [toys] }); try {
    await x.set({ limits: { agentsAtOnce: 6 } }); x.both(slow); assert.deepEqual(await many(6, x.helper), []); assert.deepEqual([x.plan.requests.length, x.other.requests.length], [3, 3]);
    x.both(slow); await many(5, () => x.helper({ private: true })); assert.deepEqual([x.plan.requests.length, x.other.requests.length], [5, 0]);
    await x.set({ brain: { privateProviders: [x.otherId] } }); assert.deepEqual((await x.list()).map((p) => !!p.seesPrivate), [true, true]); x.both(slow); await many(6, () => x.helper({ private: true })); assert.deepEqual([x.plan.requests.length, x.other.requests.length], [3, 3]);
    await x.set({ brain: { privateProviders: [], spreadAgents: false } }); x.both(slow); await many(4, x.helper); assert.deepEqual([x.plan.requests.length, x.other.requests.length], [4, 0]);
  } finally { await x.end(); }
});
test('a helper that reads a file on the way goes on where that is allowed; its work is not repeated', async () => {
  const x = await rig({ other: true, extra: [toys] }); try {
    ran.length = 0; x.both(() => ({ text: 'first', firstMs: 200 })); const busy = x.helper(); await new Promise((r) => setTimeout(r, 40)); x.other.script([{ toolCalls: [{ name: 'read_file', args: { x: 'bank' } }] }]); x.plan.script([{ text: 'It says IBAN.' }]); const r = await x.helper({ tools: ['read_file'] }); await busy;
    assert.equal(r.text, 'It says IBAN.'); assert.deepEqual(ran, ['file bank']); assert.equal(x.other.requests.length, 1); assert.ok(!JSON.stringify(x.other.requests).includes('IBAN')); assert.match(JSON.stringify(x.plan.requests.at(-1)!.body.input), /IBAN of the owner/);
  } finally { await x.end(); }
});
test('one provider used up: its helpers move over and go on; private ones wait instead', async () => {
  const x = await rig({ other: true, extra: [toys] }); try {
    ran.length = 0; x.plan.script((r) => { if (r.toolOutputs.length) return { error: { status: 429, code: 'subscription_sharing_usage_limit_exceeded' } }; return { toolCalls: [{ name: 'read_page', args: { x: 'a' } }] }; }); x.other.script(() => ({ text: 'Finished by the other one.' }));
    const r = await x.helper({ tools: ['read_page'] }); assert.equal(r.text, 'Finished by the other one.'); assert.deepEqual(ran, ['page a']); const no = await x.helper({ private: true }); assert.equal(no.status, 'failed'); assert.match(no.error!, /limit.*Other is connected too, but it may not see private things/);
  } finally { await x.end(); }
});
test('chat: another provider goes on without memories, and not at all once a file was read, until the owner allows it', async () => {
  const x = await rig({ other: true, extra: [toys] }); remembers = true; try {
    x.plan.script([{ text: 'Tea?' }]); await x.ask('Hi'); assert.match(JSON.stringify(x.plan.requests[0]!.body.input), /Likes tea.*Always use metric units/); x.plan.limit = 'http'; x.other.script(() => ({ text: 'Hello.' })); const r = await x.ask('Hi'); assert.equal(r.end.providerId, x.otherId); assert.ok(!/Likes tea|metric units/.test(JSON.stringify(x.other.requests)));
    // outside text plus memories makes the chat "private" for the gate, but nothing private was read: the other one may still go on
    x.clock.ahead = 11 * 60_000; x.plan.reset(); x.plan.script([{ toolCalls: [{ name: 'read_page', args: { x: 'a' } }] }, { error: { status: 429, code: 'subscription_sharing_usage_limit_exceeded' } }]); const w = await x.ask('Read it'); assert.equal(w.end.providerId, x.otherId, w.end.error?.message); assert.equal((await x.ask('And?', w.id)).end.providerId, x.otherId); assert.ok(!/Likes tea/.test(JSON.stringify(x.other.requests)));
    x.clock.ahead = 22 * 60_000; x.plan.reset(); x.other.reset(); x.plan.script([{ toolCalls: [{ name: 'read_file', args: { x: 'bank' } }] }, { error: { status: 429, code: 'subscription_sharing_usage_limit_exceeded' } }]); const f = await x.ask('What is my IBAN?'); assert.equal(f.end.reason, 'error'); assert.match(f.end.error!.message, /limit.*may not see private things.*Settings, Models/); x.plan.limit = 'http'; assert.equal((await x.ask('Again', f.id)).end.reason, 'error'); assert.equal(x.other.requests.length, 0);
    await x.set({ brain: { privateProviders: [x.otherId] } }); x.other.script(() => ({ text: 'Here.' })); assert.equal((await x.ask('Again', f.id)).end.text, 'Here.'); assert.match(JSON.stringify(x.other.requests), /IBAN of the owner/);
  } finally { remembers = false; await x.end(); }
});
test('when the sign-in runs out by itself, the next provider does not become the private one', async () => {
  const x = await rig({ other: true, extra: [toys] }); try {
    x.idp.dead = true; x.plan.key = 'something else'; x.other.script(() => ({ text: 'Hello.' })); await x.ask('Hi'); const l = await x.list(); assert.equal(l[0]!.state, 'signed-out'); assert.deepEqual(l.map((p) => !!p.seesPrivate), [true, false]); assert.equal((await x.helper({ private: true })).status, 'failed'); assert.equal((await x.ask('Hi')).end.providerId, x.otherId);
    await x.page.api('PATCH', '/api/providers/chatgpt', { enabled: false }); assert.deepEqual((await x.list()).map((p) => !!p.seesPrivate), [false, true], 'turning it off by hand is a choice');
  } finally { await x.end(); }
});
test('"Use this one first" really puts it first, also in who may see private things', async () => {
  const x = await rig({ other: true }); try { await x.page.api('PATCH', `/api/providers/${x.otherId}`, { order: 0 }); assert.deepEqual((await x.list()).map((p) => [p.id, !!p.seesPrivate]), [[x.otherId, true], ['chatgpt', false]]); await x.page.api('PATCH', '/api/providers/chatgpt', { order: 0 }); assert.equal((await x.list())[0]!.id, 'chatgpt'); } finally { await x.end(); }
});
test('models on this laptop answer one at a time, whatever the setting says', async () => {
  const x = await rig({ other: true }), third = await new FakeModel().start(); try { await x.set({ limits: { agentsAtOnce: 8 } }); await x.page.api('PATCH', `/api/providers/chatgpt`, { enabled: false }); x.both(slow); assert.equal(x.app.ctx.services.get('providers').together(), 1); await many(4, x.helper); assert.equal(x.other.peak, 1); await x.add(third, 'Third'); third.script(slow); assert.equal(x.app.ctx.services.get('providers').together(), 2); await many(4, x.helper); assert.equal(third.peak, 1); assert.ok(third.requests.length >= 1); } finally { await x.end(); await third.stop(); }
});
