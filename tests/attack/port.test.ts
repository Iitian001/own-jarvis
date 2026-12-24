/** Jarvis stops, another program takes its port, and a page is still open. The page must not give that program anything it can use later. */
import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import WebSocket from 'ws';
import { prove, type ProveAsk } from '../../shared/index.ts';
import { pairedPage, tempDir, testApp } from '../helpers.ts';

type Stranger = { port: number; heard: string[]; answer: (path: string, body: string) => Promise<{ status: number; body: string }>; close(): Promise<void> };
const stranger = async (port: number, answer: Stranger['answer']): Promise<Stranger> => {
  const heard: string[] = [], s = http.createServer((q, r) => { let b = ''; q.on('data', (d: Buffer) => { b += d.toString(); }); q.on('end', () => { heard.push(JSON.stringify([q.url, q.headers, b])); void me.answer(q.url ?? '', b).then((a) => { r.statusCode = a.status; r.end(a.body); }); }); });
  await new Promise<void>((ok) => s.listen(port, '127.0.0.1', ok)); const me: Stranger = { port: (s.address() as { port: number }).port, heard, answer, close: () => new Promise((ok) => { s.close(() => ok()); s.closeAllConnections(); }) }; return me;
};
const ask = (url: string) => async (b: ProveAsk) => { const r = await fetch(url + '/prove', { method: 'POST', headers: { origin: url }, body: JSON.stringify(b) }); return { status: r.status, body: await r.json().catch(() => null) as unknown }; };
const state = async (url: string, key: string) => (await fetch(url + '/api/state', { headers: { 'x-jarvis-key': key } })).status;
const socket = (url: string, key: string) => new Promise<string>((ok) => { const ws = new WebSocket(url.replace('http', 'ws') + '/ws', { origin: url }); ws.on('open', () => { ws.send(JSON.stringify({ type: 'key', key })); ws.send(JSON.stringify({ type: 'hello' })); }); ws.on('message', () => { ok('in'); ws.close(); }); ws.on('close', (c) => ok(String(c))); ws.on('error', () => {}); });

test('the page and Jarvis know each other without the key; the pass works for requests and the socket, and ends when Jarvis stops', async () => {
  const dir = tempDir(); let app = await testApp([], dir); const { key } = await pairedPage(app), a = await prove(key, app.port, ask(app.url)); assert.equal(a.is, 'ok'); const pass = (a as { pass: string }).pass;
  assert.ok(!pass.includes(key)); assert.equal(await state(app.url, pass), 200); assert.equal(await socket(app.url, pass), 'in'); for (const bad of [pass.slice(0, -1) + (pass.endsWith('0') ? '1' : '0'), pass.split('.')[0]!, pass.split('.')[0]! + '.', '.' + pass.split('.')[1]!, pass + 'x']) assert.equal(await state(app.url, bad), 401, bad); assert.equal(await socket(app.url, pass + 'x'), '4401');
  const port = app.port; await app.stop(); app = await testApp([], dir, { port });
  try { assert.equal(await state(app.url, pass), 401, 'an old pass is worth nothing'); assert.equal(await socket(app.url, pass), '4401'); const b = await prove(key, app.port, ask(app.url)); assert.equal(b.is, 'ok', 'the open page comes back by itself'); assert.equal(await state(app.url, (b as { pass: string }).pass), 200); app.core.sessions.clear(); assert.equal((await prove(key, app.port, ask(app.url))).is, 'signed-out'); assert.equal(await state(app.url, (b as { pass: string }).pass), 401); } finally { await app.close(); }
});
test('another program on the port gets no key and no pass: not with a guess, an old answer, or an answer fetched from a Jarvis that runs elsewhere', async () => {
  const app = await testApp([]), { key } = await pairedPage(app), real = ask(app.url); let old = ''; await prove(key, app.port, async (b) => { const r = await real(b); old = JSON.stringify(r.body); return r; });
  const s = await stranger(0, async () => ({ status: 200, body: '{}' })), url = `http://127.0.0.1:${s.port}`; try {
    for (const [name, f] of Object.entries({ silence: async () => ({ status: 200, body: '' }), echo: async (_: string, b: string) => ({ status: 200, body: JSON.stringify({ start: JSON.parse(b).nonce, proof: JSON.parse(b).nonce }) }), 'an old answer': async () => ({ status: 200, body: old }), 'a relay': async (_: string, b: string) => { const r = await real(JSON.parse(b) as ProveAsk); return { status: r.status, body: JSON.stringify(r.body) }; } })) { s.answer = f; assert.equal((await prove(key, s.port, ask(url))).is, 'stranger', name); }
    assert.equal(s.heard.length, 4); for (const h of s.heard) assert.ok(!h.includes(key));
    const said = s.heard.map((h) => JSON.parse((JSON.parse(h) as [string, object, string])[2]) as ProveAsk); for (const v of said.flatMap((x) => [x.id, x.nonce, `${x.id}.${x.nonce}`])) assert.equal(await state(app.url, v), 401);
    assert.equal(new Set(said.map((x) => x.nonce)).size, 4); assert.equal(s.heard.filter((h) => h.includes('x-jarvis-key')).length, 0);
  } finally { await s.close(); await app.close(); }
});
test('a stolen database file is not enough to make a pass, and other pages cannot ask for a proof', async () => {
  const app = await testApp([]); try {
    const { key } = await pairedPage(app), rows = JSON.stringify(app.db.prepare('select * from auth_sessions').all()), secret = Buffer.from(await crypto.subtle.digest('SHA-256', Buffer.from(key))); for (const x of [key, secret.toString('hex'), secret.toString('base64'), secret.toString('base64url')]) assert.ok(!rows.includes(x));
    const id = (app.db.prepare('select token_hash from auth_sessions').pluck().get() as string), post = (origin: string | undefined, body: string) => fetch(app.url + '/prove', { method: 'POST', headers: origin ? { origin } : {}, body }); const ok = JSON.stringify({ id, nonce: 'n'.repeat(64) });
    assert.equal((await post(app.url, ok)).status, 200); assert.equal((await post('https://evil.test', ok)).status, 403); assert.equal((await post(undefined, ok)).status, 403); for (const b of ['', 'null', '[]', '{"id":{}}', JSON.stringify({ id, nonce: 'short' }), JSON.stringify({ id: 'x', nonce: 'n'.repeat(64) })]) assert.equal((await post(app.url, b)).status, 401, b);
  } finally { await app.close(); }
});
