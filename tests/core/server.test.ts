import assert from 'node:assert/strict';
import http from 'node:http';
import { after, test } from 'node:test';
import WebSocket from 'ws';
import * as z from 'zod';
import { defineModule } from '../../server/core/module.ts';
import { pairedPage, testApp } from '../helpers.ts';

const app = await testApp([
  defineModule({ id: 'demo', migrations: [{ id: 'demo-1', sql: 'create table demo(a)' }], register(c) { c.http.route('POST /api/demo/:id', { body: z.object({ n: z.number() }) }, (r) => ({ id: r.params.id, n: r.body.n })); c.ws.onCustom('demo.hi', z.object({ type: z.literal('demo.hi') }), () => c.bus.emit({ type: 'notice', level: 'info', text: 'hi' })); } }),
  defineModule({ id: 'bad', register() { throw new Error('this part is broken'); } }),
]); after(() => app.close());
const raw = (o: http.RequestOptions, body = '') => new Promise<{ status: number; text: string; headers: http.IncomingHttpHeaders }>((ok, no) => { const q = http.request({ host: '127.0.0.1', port: app.port, ...o }, (r) => { let t = ''; r.on('data', (d) => (t += d)); r.on('end', () => ok({ status: r.statusCode!, text: t, headers: r.headers })); }); q.on('error', no); q.end(body); });
const wsTry = (h: Record<string, string>, origin?: string, path = '/ws') => new Promise<string>((r) => { const w = new WebSocket(`ws://127.0.0.1:${app.port}${path}`, { headers: h, ...(origin ? { origin } : {}) }); w.on('open', () => { r('open'); w.close(); }); w.on('unexpected-response', (_q, s) => { r(String(s.statusCode)); s.destroy(); }); w.on('error', () => r('error')); });
const page = await pairedPage(app); const me = `http://127.0.0.1:${app.port}`;

test('sign-in links: one use, limited tries, stored only as a hash', async () => {
  const ticket = app.link().split('=')[1]!, pair = (t: string, origin = me) => raw({ path: '/pair', method: 'POST', headers: { origin } }, JSON.stringify({ ticket: t }));
  assert.equal((await pair(ticket, 'http://evil.test')).status, 403); const ok = await pair(ticket); assert.equal(ok.status, 200); assert.match(String(ok.headers['set-cookie']), /HttpOnly; SameSite=Strict/); assert.equal((await pair(ticket)).status, 401);
  const token = String(ok.headers['set-cookie']).match(/=([\w-]+);/)![1]!; assert.doesNotMatch(JSON.stringify(app.db.prepare('select * from auth_sessions').all()), new RegExp(token)); for (let i = 0; i < 12; i++) await pair('x'); assert.equal((await pair('x')).status, 429);
});
test('HTTP: session, Host, Origin and cross-site checks', async () => {
  const c = { cookie: page.cookie }; assert.equal((await raw({ path: '/api/state' })).status, 401); assert.equal((await raw({ path: '/api/state', headers: c })).status, 200);
  assert.equal((await raw({ path: '/api/state', headers: { ...c, host: `rebind.test:${app.port}` } })).status, 421); assert.equal((await raw({ path: '/', headers: { host: 'rebind.test' } })).status, 421);
  assert.equal((await raw({ path: '/api/state', headers: { ...c, 'sec-fetch-site': 'cross-site' } })).status, 403); assert.equal((await raw({ path: '/api/state', headers: { ...c, 'sec-fetch-site': 'same-site' } })).status, 403);
  for (const origin of [undefined, 'null', 'http://evil.test', 'http://127.0.0.1:1', `https://127.0.0.1:${app.port}`]) assert.equal((await raw({ path: '/api/safety/kill', method: 'POST', headers: { ...c, ...(origin ? { origin } : {}) } })).status, 403, String(origin));
  assert.equal(app.core.safety.state.halted, false); const s = await raw({ path: '/api/state', headers: c }); assert.match(String(s.headers['content-security-policy']), /default-src 'self'.*frame-ancestors 'none'/); assert.equal(s.headers['access-control-allow-origin'], undefined);
  assert.equal((await raw({ path: '/launch', method: 'POST', headers: { 'x-jarvis-launch': 'guess' } })).status, 403); assert.equal((await raw({ path: '/launch', method: 'POST', headers: { origin: me, 'x-jarvis-launch': app.launchKey } })).status, 403); assert.match((await raw({ path: '/launch', method: 'POST', headers: { 'x-jarvis-launch': app.launchKey } })).text, /#ticket=/);
  assert.equal((await raw({ path: '/..%2f..%2fpackage.json' })).status, 404);
});
test('WebSocket: session, Host and Origin checks', async () => {
  const c = { cookie: page.cookie }; assert.equal(await wsTry(c, me), 'open'); assert.equal(await wsTry({}, me), '401'); assert.equal(await wsTry(c, 'http://evil.test'), '403'); assert.equal(await wsTry(c, 'http://127.0.0.1:9'), '403'); assert.equal(await wsTry(c), '403'); assert.equal(await wsTry({ ...c, host: `rebind.test:${app.port}` }, `http://rebind.test:${app.port}`), '421'); assert.equal(await wsTry(c, me, '/other'), '404');
});
test('parts add routes and messages; a broken part does not stop the others', async () => {
  assert.deepEqual((await page.api('POST', '/api/demo/a%20b', { n: 1 })).body, { id: 'a b', n: 1 }); assert.equal((await page.api('POST', '/api/demo/x', { n: 'no' })).status, 400); assert.equal((await page.api('GET', '/api/demo/x')).status, 405); assert.equal((await page.api('GET', '/api/none')).status, 404);
  const s = await page.open(); s.ws.send('{"type":"demo.hi"}'); await s.waitFor('notice'); s.ws.send('{"type":"what"}'); await s.waitFor('error'); s.send({ type: 'chat.send', conversationId: '', text: '' }); await s.waitFor('error', (e) => e.replyTo === 'chat.send'); s.close();
  assert.deepEqual((await page.api<{ part: string; status: string }[]>('GET', '/api/health')).body.find((h) => h.part === 'bad')?.status, 'broken');
});
test('a page answers an approval over the socket and catches up after a reconnect', async () => {
  const s = await page.open(); s.send({ type: 'hello' }); const hi = await s.waitFor('hello'); const ran = app.core.gate.execute({ tool: 'x', args: { a: 1 }, risk: 2, kind: 'delete', reversible: false, preview: 'Delete notes\u202e.txt' }, { runId: 'r', origin: 'owner', labels: { untrusted: false, private: false, urls: [], sites: [] }, signal: new AbortController().signal }, () => 'gone');
  const { approval } = await s.waitFor('approval.request'); assert.equal(approval.preview, 'Delete notes.txt'); s.send({ type: 'approval.answer', id: approval.id, digest: approval.digest, yes: true }); assert.equal(await ran, 'gone'); await s.waitFor('approval.resolved'); s.close();
  const again = await page.open(); again.send({ type: 'hello', since: hi.seq }); await again.waitFor('approval.resolved'); assert.equal((again.events[0] as { stale?: boolean }).stale, false); again.close();
  const old = await page.open(); old.send({ type: 'hello', since: 999_999 }); assert.equal((await old.waitFor('hello')).stale, true); old.close();
});
test('settings and mode change only through the owner page', async () => { assert.equal((await page.api<{ look: { theme: string } }>('PATCH', '/api/settings', { look: { theme: 'vigil' } })).body.look.theme, 'vigil'); assert.equal((await page.api('PATCH', '/api/settings', { look: { theme: 'nope' } })).status, 400); assert.equal((await page.api<{ mode: string }>('POST', '/api/safety/mode', { mode: 'auto', minutes: 60 })).body.mode, 'auto'); });
