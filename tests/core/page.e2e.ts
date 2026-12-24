import assert from 'node:assert/strict';
import http from 'node:http';
import { after, test } from 'node:test';
import { browser, buildPage, testApp } from '../helpers.ts';
const app = await testApp(undefined, undefined, { webDist: buildPage() }), got: string[] = [], evil = http.createServer((q, s) => { let b = ''; q.on('data', (d) => (b += d)); q.on('end', () => got.push(JSON.stringify([q.url, q.headers, b]))); s.setHeader('content-type', 'text/html'); s.end('<h1>other page</h1>'); }); await new Promise<void>((r) => evil.listen(0, '127.0.0.1', r)); const E = (evil.address() as { port: number }).port;
const chrome = await browser(['--host-resolver-rules=MAP rebind.test 127.0.0.1, MAP evil.test 127.0.0.1', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests']);
const plain = await browser(['--disable-3d-apis']); // several pages at once: drawing them without a graphics chip is slow
after(async () => { await chrome.close(); await plain.close(); evil.closeAllConnections(); evil.close(); await app.close(); });

test('the link opens a paired page with no console errors; the ticket leaves the address bar; stop works', async () => {
  const c = await chrome.newContext(), p = await c.newPage(), bad: string[] = []; p.on('console', (m) => m.type() === 'error' && bad.push(m.text())); p.on('pageerror', (e: Error) => bad.push(e.message));
  await p.goto(app.link()); await p.locator('#root > *').first().waitFor({ timeout: 8000 }).catch((e: Error) => { throw new Error(e.message + '\n' + bad.join('\n')); }); assert.equal(await p.evaluate(() => location.hash), ''); assert.equal(await p.evaluate(() => crossOriginIsolated), true);
  for (let i = 0; i < 100 && !app.core.ws.pages; i++) await p.waitForTimeout(50); assert.equal(app.core.ws.pages, 1); assert.deepEqual(bad, []);
  // Attacks from other pages in the same, signed-in browser.
  for (const host of [`evil.test:${E}`, `127.0.0.1:${E}`]) { const q = await c.newPage(); await q.goto(`http://${host}/`); const r = await q.evaluate(async (P: number) => ({ ws: await new Promise((ok) => { const w = new WebSocket(`ws://127.0.0.1:${P}/ws`); w.onopen = () => ok('open'); w.onerror = () => ok('blocked'); }), get: await fetch(`http://127.0.0.1:${P}/api/state`, { credentials: 'include' }).then((x) => x.text(), () => 'blocked'), post: await fetch(`http://127.0.0.1:${P}/api/safety/kill`, { method: 'POST', mode: 'no-cors', credentials: 'include' }).then(() => 'sent', () => 'blocked') }), app.port); assert.equal(r.ws, 'blocked', host); assert.equal(r.get, 'blocked'); assert.equal(app.core.safety.state.halted, false); }
  const r = await c.newPage(); assert.equal((await r.goto(`http://rebind.test:${app.port}/`))?.status(), 421); await c.close();
});

test('the key lives in the tab: reload works, no cookie exists, a tab opened by hand is signed in by an open one, and stops when none is', async () => {
  const c = await plain.newContext(), p = await c.newPage(), ready = (q: typeof p) => q.locator('#root .boot, #root .hud').first().waitFor().then(() => q.waitForFunction(() => !!sessionStorage.getItem('jarvis.key'), null, { timeout: 25_000 })), key = (q: typeof p) => q.evaluate(() => sessionStorage.getItem('jarvis.key')), health = (q: typeof p) => q.evaluate(() => fetch('/api/health').then((r) => r.status));
  await p.goto(app.link()); await ready(p); const k = (await key(p))!; assert.equal(k.length, 43); assert.deepEqual(await c.cookies(), []); assert.equal(await p.evaluate(() => document.cookie), ''); assert.equal(await health(p), 401, 'nothing goes along by itself');
  const pages = app.core.ws.pages; await p.reload(); for (let i = 0; i < 400 && app.core.ws.pages < pages; i++) await p.waitForTimeout(50); assert.equal(app.core.ws.pages, pages); assert.equal(await key(p), k); assert.equal(await p.locator('.signed-out').count(), 0);
  const two = await c.newPage(); await two.goto(app.url); await ready(two); assert.notEqual(await key(two), k); assert.equal(await two.locator('.signed-out').count(), 0); await two.close();
  const stranger = await (await plain.newContext()).newPage(); await stranger.goto(app.url); await stranger.locator('.signed-out').waitFor({ timeout: 25_000 }); assert.equal(await key(stranger), null);
  app.core.sessions.clear(); await p.reload(); await p.locator('.signed-out').waitFor({ timeout: 25_000 }); assert.equal(await key(p), null); await c.close();
});
test('another server on this computer gets nothing it could use', async () => {
  const c = await plain.newContext(), p = await c.newPage(); const was = app.core.ws.pages; await p.goto(app.link()); for (let i = 0; i < 400 && app.core.ws.pages <= was; i++) await p.waitForTimeout(50); const k = (await p.evaluate(() => sessionStorage.getItem('jarvis.key'))) ?? 'no key'; got.length = 0;
  // The other server sees a visit in the same tab, one in a new tab, and requests its page makes with everything the browser is ready to send along.
  for (const q of [await c.newPage(), p]) for (const host of ['127.0.0.1', 'localhost']) { await q.goto(`http://${host}:${E}/visit`); const has = await q.evaluate(async () => { await fetch('/more', { credentials: 'include', method: 'POST', body: 'x' }); return JSON.stringify([document.cookie, { ...sessionStorage }, { ...localStorage }, document.referrer]); }); assert.doesNotMatch(has, new RegExp(k)); assert.doesNotMatch(has, /jarvis\.key/); }
  assert.ok(got.length >= 8); const all = got.join('\n'); assert.doesNotMatch(all, new RegExp(k)); assert.doesNotMatch(all, /cookie|x-jarvis|ticket/i);
  // Whatever it received, sent to Jarvis from outside the browser, opens nothing.
  for (const g of got) { const h = (JSON.parse(g) as [string, Record<string, string>])[1]; assert.equal(await new Promise((ok) => http.get({ host: '127.0.0.1', port: app.port, path: '/api/state', headers: { ...h, 'content-length': '0', host: `127.0.0.1:${app.port}` } }, (r) => { r.resume(); ok(r.statusCode); })), 401); }
  await c.close();
});
