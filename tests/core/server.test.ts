import assert from 'node:assert/strict';
import http from 'node:http';
import { after, test } from 'node:test';
import WebSocket from 'ws';
import * as z from 'zod';
import { defineModule } from '../../server/core/module.ts';
import { pairedPage, tempDir, testApp } from '../helpers.ts';

const app = await testApp([
  defineModule({ id: 'demo', migrations: [{ id: 'demo-1', sql: 'create table demo(a)' }], register(c) { c.http.route('GET /api/demo/:id', {}, (r) => r.params.id); c.http.route('POST /api/demo/:id', { body: z.object({ n: z.number() }) }, (r) => ({ id: r.params.id, n: r.body.n })); c.ws.onCustom('demo.hi', z.object({ type: z.literal('demo.hi') }), () => c.bus.emit({ type: 'notice', level: 'info', text: 'hi' })); } }),
  defineModule({ id: 'bad', register() { throw new Error('this part is broken'); } }),
]); after(() => app.close());
const raw = (o: http.RequestOptions, body = '') => new Promise<{ status: number; text: string; headers: http.IncomingHttpHeaders }>((ok, no) => { const q = http.request({ host: '127.0.0.1', port: app.port, ...o }, (r) => { let t = ''; r.on('data', (d) => (t += d)); r.on('end', () => ok({ status: r.statusCode!, text: t, headers: r.headers })); }); q.on('error', no); q.end(body); });
/** 'open' = the hub accepted the key; a number = refused before (HTTP) or after (close code) the socket opened. */
const wsTry = (first: unknown, origin?: string, path = '/ws', headers: Record<string, string> = {}) => new Promise<string>((r) => { const w = new WebSocket(`ws://127.0.0.1:${app.port}${path}`, { headers, ...(origin ? { origin } : {}) }); const got: string[] = []; w.on('open', () => { if (first !== undefined) w.send(typeof first === 'string' ? first : JSON.stringify(first)); w.send('{"type":"hello"}'); }); w.on('message', (d) => { got.push(String(d)); r('open'); w.close(); }); w.on('close', (c) => r(String(c) + got.join())); w.on('unexpected-response', (_q, s) => { r(String(s.statusCode)); s.destroy(); }); w.on('error', () => r('error')); });
const page = await pairedPage(app); const me = `http://127.0.0.1:${app.port}`;

test('sign-in links: one use, limited tries, stored only as a hash', async () => {
  const ticket = app.link().split('=')[1]!, pair = (t: string, origin = me) => raw({ path: '/pair', method: 'POST', headers: { origin } }, JSON.stringify({ ticket: t }));
  assert.equal((await pair(ticket, 'http://evil.test')).status, 403); const ok = await pair(ticket); assert.equal(ok.status, 200); assert.equal(ok.headers['set-cookie'], undefined); assert.equal(ok.headers['cache-control'], 'no-store'); assert.equal((await pair(ticket)).status, 401);
  const { key } = JSON.parse(ok.text) as { key: string }; assert.equal(key.length, 43); assert.equal((await raw({ path: '/api/health', headers: { 'x-jarvis-key': key } })).status, 200); assert.doesNotMatch(JSON.stringify(app.db.prepare('select * from auth_sessions').all()), new RegExp(key)); for (let i = 0; i < 12; i++) await pair('x'); assert.equal((await pair('x')).status, 429);
});
test('HTTP: session, Host, Origin and cross-site checks', async () => {
  const c = page.headers; assert.equal((await raw({ path: '/api/state' })).status, 401); assert.equal((await raw({ path: '/api/state', headers: { 'x-jarvis-key': 'x'.repeat(43) } })).status, 401); assert.equal((await raw({ path: '/api/state', headers: c })).status, 200);
  assert.equal((await raw({ path: '/api/state', headers: { ...c, host: `rebind.test:${app.port}` } })).status, 421); assert.equal((await raw({ path: '/', headers: { host: 'rebind.test' } })).status, 421);
  assert.equal((await raw({ path: '/api/state', headers: { ...c, 'sec-fetch-site': 'cross-site' } })).status, 403); assert.equal((await raw({ path: '/api/state', headers: { ...c, 'sec-fetch-site': 'same-site' } })).status, 403);
  for (const origin of [undefined, 'null', 'http://evil.test', 'http://127.0.0.1:1', `https://127.0.0.1:${app.port}`]) assert.equal((await raw({ path: '/api/safety/kill', method: 'POST', headers: { ...c, ...(origin ? { origin } : {}) } })).status, 403, String(origin));
  assert.equal(app.core.safety.state.halted, false); const s = await raw({ path: '/api/state', headers: c }); assert.match(String(s.headers['content-security-policy']), /default-src 'self'.*frame-ancestors 'none'/); assert.equal(s.headers['access-control-allow-origin'], undefined);
  assert.equal((await raw({ path: '/launch', method: 'POST', headers: { 'x-jarvis-launch': 'guess' } })).status, 403); assert.equal((await raw({ path: '/launch', method: 'POST', headers: { origin: me, 'x-jarvis-launch': app.launchKey } })).status, 403); assert.match((await raw({ path: '/launch', method: 'POST', headers: { 'x-jarvis-launch': app.launchKey } })).text, /#ticket=/);
  assert.equal((await raw({ path: '/..%2f..%2fpackage.json' })).status, 404);
});
test('WebSocket: Host and Origin are checked first, then the first message must be the key', async () => {
  const k = { type: 'key', key: page.key }; assert.equal(await wsTry(k, me), 'open'); assert.equal(await wsTry(k, 'http://evil.test'), '403'); assert.equal(await wsTry(k, 'http://127.0.0.1:9'), '403'); assert.equal(await wsTry(k), '403'); assert.equal(await wsTry(k, `http://rebind.test:${app.port}`, '/ws', { host: `rebind.test:${app.port}` }), '421'); assert.equal(await wsTry(k, me, '/other'), '404');
  for (const bad of [undefined, 'not json', 'null', { type: 'key' }, { type: 'key', key: 'x'.repeat(43) }, { type: 'hello', key: page.key }]) assert.equal(await wsTry(bad, me), '4401', JSON.stringify(bad));
  const quiet = new WebSocket(`ws://127.0.0.1:${app.port}/ws`, { origin: me }), heard: string[] = []; quiet.on('message', (d) => heard.push(String(d))); await new Promise((r) => quiet.once('open', r)); const n = app.core.ws.pages; app.ctx.bus.emit({ type: 'notice', level: 'info', text: 'private' }); app.core.ws.broadcastBinary(3, 1, new Uint8Array(3)); await new Promise((r) => setTimeout(r, 60)); assert.deepEqual(heard, []); assert.equal(app.core.ws.pages, n); quiet.terminate();
});
test('a cookie opens nothing: the old one is removed, and keys that were in cookies ended with the update', async () => {
  for (const name of [`jarvis_${app.port}`, 'jarvis', 'x-jarvis-key']) assert.equal((await raw({ path: '/api/state', headers: { cookie: `${name}=${page.key}` } })).status, 401, name);
  assert.match(String((await raw({ path: '/', headers: { cookie: `a=1; jarvis_${app.port}=${page.key}` } })).headers['set-cookie']), new RegExp(`^jarvis_${app.port}=; Path=/; Max-Age=0$`)); assert.equal((await raw({ path: '/', headers: { cookie: 'a=1' } })).headers['set-cookie'], undefined);
});
test('another tab gets its own ticket, and only from a page that is signed in', async () => {
  const a = await testApp(), one = await pairedPage(a), post = (p: string, headers: Record<string, string>, body?: unknown) => fetch(a.url + p, { method: 'POST', headers, ...(body ? { body: JSON.stringify(body) } : {}) });
  assert.equal((await post('/api/ticket', { origin: a.url })).status, 401); assert.equal((await post('/api/ticket', { ...one.headers, origin: 'http://127.0.0.1:1' })).status, 403);
  const { ticket } = (await one.api<{ ticket: string }>('POST', '/api/ticket')).body, first = await post('/pair', { origin: a.url }, { ticket }); assert.equal(first.status, 200); const { key } = (await first.json()) as { key: string }; assert.notEqual(key, one.key);
  assert.equal((await fetch(a.url + '/api/state', { headers: { 'x-jarvis-key': key } })).status, 200); assert.equal((await post('/pair', { origin: a.url }, { ticket })).status, 401); await a.close();
});
test('parts add routes and messages; a broken part does not stop the others', async () => {
  assert.deepEqual((await page.api('POST', '/api/demo/a%20b', { n: 1 })).body, { id: 'a b', n: 1 }); assert.equal((await page.api('POST', '/api/demo/x', { n: 'no' })).status, 400); assert.equal((await page.api('DELETE', '/api/demo/x')).status, 405); assert.equal((await page.api('GET', '/api/none')).status, 404);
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
test('the update keeps the owner\'s data; only old sessions end, and new ones last over a restart', async () => {
  const dir = tempDir(); let a = await testApp([], dir); const before = await pairedPage(a); a.core.secrets.set('provider:x', 'very-private-key-123', 'https://api.test'); a.core.settings.ownerPatch({ owner: { name: 'Ana' } }); a.db.prepare("insert into conversations(id,title,created,updated) values('c','Trip',1,1)").run(); a.db.prepare("insert into messages(id,conversation_id,role,origin,text,ts) values('m','c','user','owner','hello',1)").run();
  a.db.prepare("delete from migrations where id='core-2'").run(); const count = () => ['conversations', 'messages', 'secrets', 'settings'].map((t) => a.db.prepare(`select count(*) from ${t}`).pluck().get()), was = count(), rows = a.core.audit.verify().rows; await a.stop(); // as the database was before the update
  a = await testApp([], dir); const old = await fetch(a.url + '/api/state', { headers: before.headers }); assert.equal(old.status, 401); assert.deepEqual(count(), was); assert.equal(a.core.secrets.get('provider:x', 'https://api.test'), 'very-private-key-123'); assert.equal(a.core.settings.get().owner.name, 'Ana'); assert.deepEqual([a.core.audit.verify().ok, a.core.audit.verify().rows >= rows], [true, true]);
  const now = await pairedPage(a); await a.stop(); a = await testApp([], dir); assert.equal((await fetch(a.url + '/api/state', { headers: now.headers })).status, 200); await a.close();
});
