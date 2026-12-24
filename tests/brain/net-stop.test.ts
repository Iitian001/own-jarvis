/** Stopping a request at any moment, also just after its answer is complete, must never end the program. */
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { Origin } from '../../server/providers/net.ts';

let conns = 0, o: Origin; const loose: Error[] = [], onLoose = (e: Error) => { loose.push(e); };
const srv = http.createServer((q, r) => { q.resume(); if (q.url === '/never') return; r.writeHead(200); r.write('a'); if (q.url !== '/hang') r.end('b'); });
before(async () => { srv.on('connection', () => conns++); await new Promise<void>((ok) => srv.listen(0, '127.0.0.1', ok)); o = new Origin(new URL(`http://127.0.0.1:${(srv.address() as AddressInfo).port}`), 'loopback'); process.on('uncaughtException', onLoose); });
after(() => { process.off('uncaughtException', onLoose); o.close(); srv.close(); srv.closeAllConnections(); });

test('a stop after the answer is complete does no harm and keeps the warm connection', async () => {
  const start = conns;
  for (let i = 0; i < 20; i++) { const ac = new AbortController(); assert.equal(await (await o.request('/x', { signal: ac.signal })).text(), 'ab'); ac.abort(); await new Promise((r) => setImmediate(r)); }
  assert.equal(conns - start, 1); assert.deepEqual(loose, []);
});
test('a stop while the last piece is being read does not leak an error', async () => {
  for (let i = 0; i < 40; i++) await Promise.all([0, 1, 2].map(async () => { const ac = new AbortController(), r = await o.request('/x', { signal: ac.signal }); for await (const _ of r.body) { ac.abort(); break; } }));
  await new Promise((r) => setTimeout(r, 20)); assert.deepEqual(loose, []);
});
test('a stop before or during the answer reaches the caller at once', async () => {
  for (const path of ['/never', '/hang']) { const ac = new AbortController(); setTimeout(() => ac.abort(), 30); await assert.rejects(async () => (await o.request(path, { signal: ac.signal })).text(), { name: 'AbortError' }); }
  await assert.rejects(o.request('/x', { signal: AbortSignal.abort() }), { name: 'AbortError' });
});
