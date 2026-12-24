import assert from 'node:assert/strict';
import http from 'node:http';
import { after, test } from 'node:test';
import { browser, buildPage, testApp } from '../helpers.ts';
const app = await testApp(undefined, undefined, { webDist: buildPage() }), evil = http.createServer((_q, s) => { s.setHeader('content-type', 'text/html'); s.end('<h1>other page</h1>'); }); await new Promise<void>((r) => evil.listen(0, '127.0.0.1', r)); const E = (evil.address() as { port: number }).port;
const chrome = await browser(['--host-resolver-rules=MAP rebind.test 127.0.0.1, MAP evil.test 127.0.0.1', '--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests']);
after(async () => { await chrome.close(); evil.closeAllConnections(); evil.close(); await app.close(); });

test('the link opens a paired page with no console errors; the ticket leaves the address bar; stop works', async () => {
  const c = await chrome.newContext(), p = await c.newPage(), bad: string[] = []; p.on('console', (m) => m.type() === 'error' && bad.push(m.text())); p.on('pageerror', (e: Error) => bad.push(e.message));
  await p.goto(app.link()); await p.locator('#root > *').first().waitFor({ timeout: 8000 }).catch((e: Error) => { throw new Error(e.message + '\n' + bad.join('\n')); }); assert.equal(await p.evaluate(() => location.hash), ''); assert.equal(await p.evaluate(() => crossOriginIsolated), true);
  for (let i = 0; i < 100 && !app.core.ws.pages; i++) await p.waitForTimeout(50); assert.equal(app.core.ws.pages, 1); assert.deepEqual(bad, []);
  // Attacks from other pages in the same, signed-in browser.
  for (const host of [`evil.test:${E}`, `127.0.0.1:${E}`]) { const q = await c.newPage(); await q.goto(`http://${host}/`); const r = await q.evaluate(async (P: number) => ({ ws: await new Promise((ok) => { const w = new WebSocket(`ws://127.0.0.1:${P}/ws`); w.onopen = () => ok('open'); w.onerror = () => ok('blocked'); }), get: await fetch(`http://127.0.0.1:${P}/api/state`, { credentials: 'include' }).then((x) => x.text(), () => 'blocked'), post: await fetch(`http://127.0.0.1:${P}/api/safety/kill`, { method: 'POST', mode: 'no-cors', credentials: 'include' }).then(() => 'sent', () => 'blocked') }), app.port); assert.equal(r.ws, 'blocked', host); assert.equal(r.get, 'blocked'); assert.equal(app.core.safety.state.halted, false); }
  const r = await c.newPage(); assert.equal((await r.goto(`http://rebind.test:${app.port}/`))?.status(), 421);
});
