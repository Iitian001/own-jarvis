/** An order while another one is still being done on the screen: both get done, and "stop" ends both. */
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { authModule } from '../../server/auth/module.ts';
import brainModule from '../../server/brain/module.ts';
import { defineModule, type ModuleContext } from '../../server/core/module.ts';
import { providersModule } from '../../server/providers/module.ts';
import { FakeModel } from '../fake-model/server.ts';
import { testApp } from '../helpers.ts';
import { fakeSignIn } from './plan.ts';

let app: Awaited<ReturnType<typeof testApp>>, ctx!: ModuleContext, idp: Awaited<ReturnType<typeof fakeSignIn>>, plan: FakeModel; const log: string[] = []; let end: Record<string, () => void> = {};
const nap = (ms = 15): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
const lane = defineModule({ id: 'lane', register(c) { ctx = c; c.services.provide('fastlane', {
  goesOn: (t) => (/^(?:pause)/.test(t) ? 'now' : /^(?:open|swap)/.test(t) ? 'after' : undefined),
  tryHandle: async (o) => { log.push(`+ ${o.text}`); await new Promise<void>((r) => { end[o.text] = r; o.signal.addEventListener('abort', () => r(), { once: true }); }); log.push(`${o.signal.aborted ? 'x' : '-'} ${o.text}`); return { handled: true, lane: 'instant', ok: !o.signal.aborted, ms: 1 }; } }); } });
before(async () => { idp = await fakeSignIn(); plan = await new FakeModel().start(); app = await testApp([authModule(idp.ep), brainModule, providersModule({ planBase: plan.url }), lane]); });
after(async () => { await app.close(); idp.stop(); await plan.stop(); }); beforeEach(() => { log.length = 0; end = {}; });
const say = async (text: string, conversationId: string): Promise<void> => { void ctx.services.get('brain').send({ conversationId, text, source: 'typed' }); await nap(); }, done = async (t: string): Promise<void> => { end[t]!(); await nap(); };

test('the second order waits for the first and is then done; one that needs no window runs beside it', async () => {
  await say('open the map', 'a'); await say('swap the sides', 'a'); assert.deepEqual(log, ['+ open the map']); await say('pause the video', 'a'); assert.deepEqual(log, ['+ open the map', '+ pause the video']);
  await done('pause the video'); await done('open the map'); assert.deepEqual(log.slice(2), ['- pause the video', '- open the map', '+ swap the sides']); await done('swap the sides'); assert.equal(log.at(-1), '- swap the sides');
});
test('stop ends all of them, also after the last one was through, and nothing that waited is begun', async () => {
  await say('open the map', 'b'); await say('swap the sides', 'b'); ctx.services.get('brain').stop('b'); await nap(); assert.deepEqual(log, ['+ open the map', 'x open the map']);
  log.length = 0; await say('open the map', 'c'); await say('pause the video', 'c'); await done('pause the video'); ctx.services.get('brain').stop('c'); await nap(); assert.equal(log.at(-1), 'x open the map');
});
test('anything else still takes the place of what is being done', async () => { await say('open the map', 'd'); await say('no, the other one', 'd'); assert.deepEqual(log, ['+ open the map', 'x open the map', '+ no, the other one']); await done('no, the other one'); });
test('while a question is open nothing waits behind it', async () => {
  await say('open the map', 'e'); const q = ctx.gate.execute({ tool: 't', args: {}, risk: 2, kind: 'send', reversible: false, preview: 'x' }, { runId: 'r', origin: 'owner', labels: { untrusted: false, private: false, sites: [], urls: [] }, signal: new AbortController().signal }, () => {}).catch(() => {}); await nap(); assert.equal(ctx.gate.pending, 1);
  await say('swap the sides', 'e'); assert.deepEqual(log, ['+ open the map', 'x open the map', '+ swap the sides']); await done('swap the sides'); void q;
});
test('a changed mind reaches the lane settled; the chat keeps what was said', async () => { await say('open BBC, no wait, open CNN', 'f'); assert.equal(log[0], '+ open CNN'); assert.equal(ctx.db.prepare("select text from messages where conversation_id='f'").pluck().get(), 'open BBC, no wait, open CNN'); await done('open CNN'); });
