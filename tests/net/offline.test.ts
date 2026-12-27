/** What needs no internet is done at once, with a good connection, with none, and with one that swallows everything. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { authModule } from '../../server/auth/module.ts';
import brainModule from '../../server/brain/module.ts';
import contacts from '../../server/contacts/module.ts';
import type { ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import memory from '../../server/memory/module.ts';
import { providersModule } from '../../server/providers/module.ts';
import schedule from '../../server/schedule/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import tools from '../../server/tools/module.ts';
import { fakeSignIn } from '../brain/plan.ts';
import { FakeModel } from '../fake-model/server.ts';
import { pairedPage, tempDir, testApp } from '../helpers.ts';
import { FakeDesk } from '../screen/fake-desk.ts';
import { badLine, type Way } from './bad-line.ts';

const ORDERS = ['open notepad', 'type Hello World', 'set volume to 30 percent', 'mute', 'minimize notepad', 'open calculator', 'remind me in 20 minutes to drink water', 'set a timer for 5 minutes', 'what is 23 * 19', 'what time is it'];
let idp: Awaited<ReturnType<typeof fakeSignIn>>, plan: FakeModel, line: Awaited<ReturnType<typeof badLine>>, sign: typeof line; const dir = tempDir(), took: Record<string, string> = {};
before(async () => { idp = await fakeSignIn(); plan = (await new FakeModel().start()).asPlan(); line = await badLine(plan.url); sign = await badLine(idp.ep.issuer); }); after(async () => { console.log(took); idp.stop(); line.close(); sign.close(); await plan.stop(); });
async function boot(way: Way, idleMs?: number) {
  line.way = sign.way = way; line.asked.length = 0; const d = new FakeDesk(); let ctx!: ModuleContext; const t0 = Date.now();
  const app = await testApp([authModule({ ...idp.ep, token: `${sign.url}/token`, jwks: `${sign.url}/jwks` }), brainModule, providersModule({ planBase: line.url, idleMs }), screenModule({ hands: (c) => { ctx = c; return d; } }), memory, contacts, schedule, tools, fastlane], dir); const start = Date.now() - t0; const page = await pairedPage(app), s = await page.open(), c = controlOf(ctx.services)!; await c.start(); await c.desktop.apps(); let n = 0;
  const say = async (text: string) => { let why = ''; const id = `${start}-${way}-${++n}`, t = performance.now(); s.send({ type: 'chat.send', conversationId: id, text }); const end = await Promise.any([s.waitFor('turn.end', (e) => e.conversationId === id, 20_000).then((e) => { why = e.error?.message ?? ''; return e.reason === 'done'; }), s.waitFor('lane', (e) => e.conversationId === id && e.result.handled, 20_000).then((e) => e.result.handled && e.result.ok)]); return { end, get why() { return why; }, ms: performance.now() - t, last: (await page.api<{ text: string }[]>('GET', `/api/conversations/${id}/messages`)).body.at(-1)?.text }; };
  return { d, app, page, s, say, start, end: async () => { s.close(); await app.stop(); } };
}
test('signed in once, with a good connection', async () => { const r = await boot('ok'); try { await fetch((await r.page.api<{ url: string }>('POST', '/api/auth/login')).body.url); await r.s.waitFor('providers', (x) => !!x.providers[0]?.models.smart); } finally { await r.end(); } });
for (const [name, way] of [['good', 'ok'], ['none', 'before'], ['swallows everything', 'silent'], ['portal', 'portal']] as const) test(`internet: ${name}`, async () => {
  const r = await boot(way); try {
    const all: number[] = [], slow: string[] = []; for (const o of ORDERS) { if (/^type/.test(o)) { r.d.win('notepad.exe', 'a - Notepad', [r.d.edit('Text editor')]); r.d.front!.focus = r.d.front!.ctl[0]!.id; } const x = await r.say(o); assert.equal(x.end, true, `${o}: ${x.last}`); all.push(x.ms); if (x.ms > 1500) slow.push(`${o} ${Math.round(x.ms)}`); if (/23/.test(o)) assert.match(x.last!, /437/); }
    assert.equal(r.d.volume, 30); assert.ok(r.d.muted); assert.deepEqual(slow, []); assert.ok(r.start < 3000, `start ${r.start}`); assert.deepEqual(line.asked.filter((u) => /responses/.test(u)), [], 'no model was needed'); took[name] = `start ${r.start} ms, orders ${all.map((x) => Math.round(x)).join(' ')} ms`;
  } finally { await r.end(); }
});
for (const [way, max] of [['before', 6000], ['silent', 4000], ['portal', 1500]] as const) test(`a screen job that needs the model, internet: ${way}`, async () => { const r = await boot(way, 1000); try { const x = await r.say('open notepad and write a short poem about rain in it, then make it bold'); console.log(way, x.end, Math.round(x.ms), line.asked.length, x.why); assert.equal(x.end, false); assert.ok(x.ms < max, `${x.ms}`); assert.match(x.why, /internet|network|ChatGPT/); assert.deepEqual(r.d.opened, []); } finally { await r.end(); } });
