/** The ChatGPT sign-in and the chat on a bad connection: nothing hangs, no word is lost, nobody is signed out by mistake, and nothing that acts is done twice. */
import assert from 'node:assert/strict';
import { after, before, beforeEach, test } from 'node:test';
import { z } from 'zod';
import { authModule } from '../../server/auth/module.ts';
import brainModule from '../../server/brain/module.ts';
import { defineModule } from '../../server/core/module.ts';
import { providersModule } from '../../server/providers/module.ts';
import { defineTool, type AuthStatus } from '../../shared/index.ts';
import { fakeSignIn } from '../brain/plan.ts';
import { FakeModel } from '../fake-model/server.ts';
import { pairedPage, tempDir, testApp } from '../helpers.ts';
import { badLine, type Way } from './bad-line.ts';

let sent = 0; const acts = defineModule({ id: 'acts', register(ctx) { ctx.tools.register(defineTool({ name: 'write_note', title: 'Write a note', description: 'x', core: true, risk: 1, kind: 'write', reversible: true, input: z.object({ text: z.string() }), preview: (a) => a.text, run: async () => { sent++; return 'Done.'; } })); } });
let idp: Awaited<ReturnType<typeof fakeSignIn>>, plan: FakeModel, toPlan: Awaited<ReturnType<typeof badLine>>, toSign: typeof toPlan, app: Awaited<ReturnType<typeof testApp>>, page: Awaited<ReturnType<typeof pairedPage>>, s: Awaited<ReturnType<typeof page.open>>, n = 0; const dir = tempDir();
const IDLE = 1200, boot = async () => { app = await testApp([authModule({ ...idp.ep, token: `${toSign.url}/token`, jwks: `${toSign.url}/jwks`, revoke: `${toSign.url}/revoke` }), brainModule, providersModule({ planBase: toPlan.url, idleMs: IDLE }), acts], dir); page = await pairedPage(app); s = await page.open(); };
const auth = async () => (await page.api<AuthStatus>('GET', '/api/auth')).body, login = async () => { await fetch((await page.api<{ url: string }>('POST', '/api/auth/login')).body.url); for (let i = 0; i < 400 && (await auth()).pending; i++) await new Promise((r) => setTimeout(r, 10)); return auth(); };
const ask = async (text: string) => { const id = `t${++n}`, t0 = Date.now(); s.send({ type: 'chat.send', conversationId: id, text }); const end = await s.waitFor('turn.end', (e) => e.conversationId === id, 20_000); return { end, id, ms: Date.now() - t0, posts: toPlan.asked.filter((u) => u === '/responses').length, kept: (await page.api<{ role: string; text: string }[]>('GET', `/api/conversations/${id}/messages`)).body }; };
const bad = (l: typeof toPlan, way: Way, times = Infinity, only?: RegExp) => { l.way = way; l.times = times; l.only = only; l.asked.length = 0; };
before(async () => { idp = await fakeSignIn(); plan = (await new FakeModel().start()).asPlan(); toPlan = await badLine(plan.url); toSign = await badLine(idp.ep.issuer); await boot(); assert.equal((await login()).signedIn, true); await s.waitFor('providers', (x) => !!x.providers[0]?.models.smart); });
after(async () => { s.close(); await app.close(); idp.stop(); await plan.stop(); toPlan.close(); toSign.close(); });
beforeEach(() => { bad(toPlan, 'ok'); bad(toSign, 'ok'); plan.reset(); sent = 0; });

const LONG = Array.from({ length: 40 }, (_, i) => `word${i}`).join(' ');
test('the answer breaks off in the middle: what was said stays, one plain sentence says so, and it is not asked again by itself', async () => {
  plan.script([{ text: LONG }]); bad(toPlan, { cutAt: 1500 }, 1); const r = await ask('hello'); assert.equal(r.end.reason, 'error'); assert.equal(r.posts, 1); assert.match(r.kept.at(-1)!.text, /^word0 word1/); assert.match(r.end.error!.message, /broke off|stopped in the middle/);
});
test('the connection goes silent in the middle: it is given up after the limit, and what was said stays', async () => { plan.script([{ text: LONG }]); bad(toPlan, { silentAt: 1500 }, 1); const r = await ask('hello'); assert.equal(r.end.reason, 'error'); assert.ok(r.ms < IDLE * 2, `${r.ms}`); assert.match(r.kept.at(-1)!.text, /^word0 word1/); });
test('a slow answer arrives whole', async () => { plan.script([{ text: LONG }]); bad(toPlan, { drip: 60 }, 1); const r = await ask('hello'); assert.equal(r.end.reason, 'done'); assert.equal(r.kept.at(-1)!.text, LONG); });
test('nothing answers at all: one more try, then a plain sentence; never three times the full wait', async () => { bad(toPlan, 'silent'); const r = await ask('hello'); assert.equal(r.end.reason, 'error'); assert.ok(r.ms < IDLE * 2.5 + 1500, `${r.ms} ms`); });
test('a long silence is said once, so nobody thinks that Jarvis hangs', async () => { plan.script([{ text: 'Hi.' }, { text: 'Hi.' }]); await ask('hi'); process.env.JARVIS_QUIET_MS = '200'; try { bad(toPlan, 'silent', 1); const r = await ask('hello'); assert.equal(r.end.reason, 'done'); const notes = s.events.filter((e) => e.type === 'turn.status' && e.turnId === r.end.turnId && e.note); assert.equal(notes.length, 1); assert.match((notes[0] as { note: string }).note, /internet may be slow/); } finally { delete process.env.JARVIS_QUIET_MS; } });
test('a short break before the answer is not seen by the owner', async () => { for (const w of ['before', 'after'] as const) { plan.reset(); plan.script([{ text: 'Hi.' }, { text: 'Hi.' }]); bad(toPlan, w, 1); const r = await ask('hello'); assert.equal(r.end.reason, 'done', w); assert.equal(r.kept.at(-1)!.text, 'Hi.'); } });
for (const way of ['portal', 'page', 'blocked'] as const) test(`the network answers instead of ChatGPT (${way}): soon a sentence that says what to do, and nobody is signed out`, async () => {
  bad(toPlan, way); const r = await ask('hello'); assert.equal(r.end.reason, 'error'); assert.ok(r.ms < 4000, `${r.ms} ms`); assert.match(r.end.error!.message, /open any page in your browser and sign in there/); assert.notEqual(r.end.error!.kind, 'auth'); assert.notEqual(r.end.error!.kind, 'signed-out');
  const a = await auth(); assert.equal(a.signedIn, true); assert.equal(a.note, undefined); bad(toPlan, 'ok'); plan.script([{ text: 'Back.' }]); assert.equal((await ask('again')).kept.at(-1)!.text, 'Back.', 'and it works at once when the network is back');
});
test('a tool that acts runs once, also when the connection breaks right after it', async () => {
  const call = { toolCalls: [{ name: 'write_note', args: { text: 'x' } }] }; plan.script([call, { text: 'Written.' }, { text: 'Written.' }]); let posts = 0; const real = toPlan.asked; toPlan.asked = new Proxy(real, { get: (t, k, r) => { if (k === 'push') return (u: string) => { if (u === '/responses' && ++posts === 2) { toPlan.way = 'after'; toPlan.times = 1; } return t.push(u); }; return Reflect.get(t, k, r) as unknown; } });
  const r = await ask('write a note'); toPlan.asked = real; assert.equal(r.end.reason, 'done'); assert.equal(sent, 1); assert.equal(r.kept.at(-1)!.text, 'Written.');
});

test('renewing the sign-in on a bad connection never signs out', async () => {
  const a = app.ctx.services.get('auth'); for (const way of ['portal', 'page', 'blocked', 'before'] as const) { bad(toSign, way); await assert.rejects(a.accessToken(undefined, true), way); assert.equal((await auth()).signedIn, true, way); } bad(toSign, 'ok'); await a.accessToken(undefined, true); assert.equal((await auth()).signedIn, true);
});
test('the new token arrived, but the check of the identity did not: the token is kept, because the old one is used up', async () => {
  const a = app.ctx.services.get('auth'); for (const way of ['before', 'portal', 'page'] as const) { bad(toSign, way, Infinity, /jwks|welcome/); const t = await a.accessToken(undefined, true); assert.equal(t, idp.token(), way); } bad(toSign, 'ok'); await a.accessToken(undefined, true); assert.equal((await auth()).signedIn, true);
});
test('a renewal that takes long does not block, and its answer is not thrown away', async () => {
  bad(toSign, { drip: 40 }, 1, /token/); const t = Date.now(), got = await app.ctx.services.get('auth').accessToken(undefined, true); assert.equal(got, idp.token()); assert.ok(Date.now() - t > 100);
});
test('the list of models did not arrive at the sign-in: the first question gets it, instead of "sign in"', async () => {
  await page.api('POST', '/api/auth/logout'); app.db.prepare("update providers set models='{}' where id='chatgpt'").run(); bad(toPlan, 'before', Infinity, /models/); assert.equal((await login()).signedIn, true); await new Promise((r) => setTimeout(r, 1500));
  const no = await ask('hello'); assert.equal(no.end.reason, 'error'); assert.doesNotMatch(no.end.error!.message, /[Ss]ign in with ChatGPT/); bad(toPlan, 'ok'); plan.script([{ text: 'Hi.' }]); const r = await ask('hello'); assert.equal(r.end.reason, 'done', r.end.error?.message); assert.equal(r.kept.at(-1)!.text, 'Hi.');
});
test('the sign-in itself: the page of the browser is back, one check breaks off, it is tried again', async () => {
  await page.api('POST', '/api/auth/logout'); bad(toSign, 'before', 1, /jwks/); assert.equal((await login()).signedIn, true);
});
