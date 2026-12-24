import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { authModule } from '../../server/auth/module.ts';
import { providersModule } from '../../server/providers/module.ts';
import type { AuthStatus, ProviderInfo } from '../../shared/index.ts';
import { FakeModel } from '../fake-model/server.ts';
import { pairedPage, tempDir, testApp } from '../helpers.ts';
import { fakeSignIn } from './plan.ts';

let idp: Awaited<ReturnType<typeof fakeSignIn>>, model: FakeModel, app: Awaited<ReturnType<typeof testApp>>, page: Awaited<ReturnType<typeof pairedPage>>; const dir = tempDir();
const boot = async () => { app = await testApp([authModule(idp.ep), providersModule({ planBase: model.url })], dir); page = await pairedPage(app); };
const status = async () => (await page.api<AuthStatus>('GET', '/api/auth')).body, settle = async () => { for (let i = 0; i < 100 && (await status()).pending; i++) await new Promise((r) => setTimeout(r, 10)); return status(); };
const login = async (body = {}) => { const { url } = (await page.api<{ url: string }>('POST', '/api/auth/login', body)).body; return { url, text: await (await fetch(url)).text(), now: await settle() }; };
before(async () => { idp = await fakeSignIn(); model = await new FakeModel().start(); model.models = [{ id: 'gpt-6.2-sol', name: 'Sol' }, { id: 'gpt-6-luna', name: 'Luna' }]; await boot(); });
after(async () => { await app.close(); idp.stop(); await model.stop(); });

test('the whole sign-in: request, forged callback refused, account shown, models read', async () => {
  assert.equal((await status()).signedIn, false); const { url } = (await page.api<{ url: string }>('POST', '/api/auth/login')).body, q = new URL(url).searchParams;
  assert.equal(q.get('client_id'), 'dynamic_agent_client'); assert.equal(q.get('resource'), 'https://api.openai.com/v1'); assert.match(q.get('redirect_uri')!, /^http:\/\/127\.0\.0\.1:\d+\/auth\/callback$/); assert.match(q.get('scope')!, /chatgpt\.tokens\.use\.direct/); assert.equal(q.get('code_challenge_method'), 'S256'); assert.match(q.get('ext_agent_host_id')!, /^urn:uuid:/);
  assert.equal((await status()).pending, true); assert.equal((await fetch(q.get('redirect_uri') + '?state=evil&code=x')).status, 400); assert.match(await (await fetch(url)).text(), /Connected/);
  assert.deepEqual(await settle(), { signedIn: true, account: 'owner@example.com' });
  for (let i = 0; i < 100; i++) { const p = (await page.api<ProviderInfo[]>('GET', '/api/providers')).body[0]!; if (p.models.smart) { assert.deepEqual(p.models, { smart: 'gpt-6.2-sol', fast: 'gpt-6-luna' }); assert.equal(p.kind, 'chatgpt-plan'); return; } await new Promise((r) => setTimeout(r, 10)); } assert.fail('no models');
});
test('tokens are never readable: not in the API, not in the database file', async () => {
  const all = JSON.stringify([await status(), (await page.api('GET', '/api/providers')).body, (await page.api('GET', '/api/activity')).body, (await page.api('GET', '/api/state')).body]); assert.ok(!/access-token|refresh-token/.test(all));
  for (const f of fs.readdirSync(dir, { recursive: true }).map(String)) { const p = path.join(dir, f); if (fs.statSync(p).isFile()) assert.ok(!/(access|refresh)-token-number/.test(fs.readFileSync(p, 'latin1')), f); }
});
test('ten askers share one refresh, because refresh tokens work once', async () => { const auth = app.ctx.services.get('auth'), n = idp.refreshes; const t = await Promise.all(Array.from({ length: 10 }, () => auth.accessToken(undefined, true))); assert.equal(new Set(t).size, 1); assert.equal(idp.refreshes, n + 1); assert.equal(await auth.accessToken(), t[0]); });
test('a restart keeps the sign-in', async () => { const t = await app.ctx.services.get('auth').accessToken(); await app.stop(); await boot(); assert.equal((await status()).signedIn, true); assert.equal(await app.ctx.services.get('auth').accessToken(), t); });
test('an ended session asks for a new sign-in, which reuses the same registration', async () => {
  idp.dead = true; await assert.rejects(app.ctx.services.get('auth').accessToken(undefined, true), /Sign in again/); const s = await status(); assert.equal(s.signedIn, false); assert.match(s.note!, /has ended/); idp.dead = false;
  assert.equal((await login()).now.signedIn, true); const q = idp.seen.findLast((x) => x.path === '/authorize')!.q; assert.equal(q.client_id, 'oaiapp_1'); assert.ok(q.id_token_hint); assert.equal(q.agent_name_hint, undefined);
});
test('declined, plan use not allowed, forged identity', async () => {
  await page.api('POST', '/api/auth/logout'); assert.equal((await status()).signedIn, false); assert.ok(idp.seen.some((x) => x.path === '/revoke'));
  idp.deny = true; const a = await login(); assert.match(a.now.note!, /did not allow/); idp.deny = false;
  const scope = idp.scope; idp.scope = 'openid email offline_access'; const b = await login(); assert.equal(b.now.signedIn, false); assert.match(b.now.note!, /did not allow Jarvis to use your ChatGPT plan/); await assert.rejects(app.ctx.services.get('auth').accessToken()); idp.scope = scope;
  await login(); assert.equal(idp.seen.findLast((x) => x.path === '/authorize')!.q.prompt, 'consent'); await page.api('POST', '/api/auth/logout'); idp.wrongKey = true; assert.match((await login()).now.note!, /signature/); idp.wrongKey = false;
});
test('changing accounts works in two presses, or at once with "another"', async () => {
  idp.sub = 'user-2'; idp.email = 'second@example.com'; assert.match((await login()).now.note!, /different ChatGPT account/); assert.equal((await login()).now.account, 'second@example.com');
  idp.sub = 'user-3'; idp.email = 'third@example.com'; assert.equal((await login({ another: true })).now.account, 'third@example.com'); assert.equal((await page.api<{ ok: boolean }>('POST', '/api/auth/cancel')).body.ok, false);
});
