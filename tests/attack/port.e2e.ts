/** The real page while another program takes the port of Jarvis. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { WebSocketServer } from 'ws';
import { browser, buildPage, tempDir, testApp } from '../helpers.ts';

const ready = fs.readFileSync(path.resolve(import.meta.dirname, '../../web/src/lib/link.ts'), 'utf8').includes("fetch('/prove'");
test('an open page tells a program that took the port nothing, and comes back by itself when Jarvis does', { skip: ready ? false : 'web/src/lib/link.ts does not use shared/prove.ts yet', timeout: 110_000 }, async () => {
  const dir = tempDir(), webDist = buildPage(), over = { webDist }; let app = await testApp([], dir, over); const chrome = await browser(['--disable-3d-apis']), heard: string[] = [], sockets: string[] = [];
  const p = await (await chrome.newContext()).newPage(), pages = async (n: number) => { for (let i = 0; i < 600 && app.core.ws.pages !== n; i++) await new Promise((r) => setTimeout(r, 50)); assert.equal(app.core.ws.pages, n); };
  const bad = http.createServer((q, s) => { let b = ''; q.on('data', (d: Buffer) => { b += d.toString(); }); q.on('end', () => { heard.push(JSON.stringify([q.url, q.headers, b])); s.end('{}'); }); }), wss = new WebSocketServer({ server: bad }); wss.on('error', () => {}); wss.on('connection', (w) => { sockets.push('open'); w.on('message', (d) => sockets.push((d as Buffer).toString())); });
  try {
    await p.goto(app.link()); await pages(1); const key = (await p.evaluate(() => sessionStorage.getItem('jarvis.key')))!, port = app.port; assert.equal(key.length, 43);
    await app.stop(); await new Promise<void>((r) => bad.listen(port, '127.0.0.1', r)); for (let i = 0; i < 400 && heard.length < 3 && sockets.length < 2; i++) await new Promise((r) => setTimeout(r, 50));
    assert.deepEqual(sockets, [], 'no socket without a proof'); assert.ok(heard.length >= 3, 'the page tried to come back'); for (const h of heard) { assert.match(h, /^\["\/prove"/); assert.ok(!h.includes(key)); assert.doesNotMatch(h, /x-jarvis-key/); }
    wss.close(); await new Promise<void>((r) => { bad.close(() => r()); bad.closeAllConnections(); }); app = await testApp([], dir, { ...over, port }); await pages(1); assert.equal(await p.locator('.signed-out').count(), 0); assert.equal(await p.evaluate(() => sessionStorage.getItem('jarvis.key')), key);
  } finally { await chrome.close(); bad.closeAllConnections(); bad.close(); await app.close(); }
});
