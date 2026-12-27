/** Small helpers of the internet (weather, search, pages) on a bad connection: soon, and in one plain sentence. */
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import { firstThatWorks, getJson, safeGet, safeStream } from '../../server/tools/net.ts';

const signal = new AbortController().signal; let s: http.Server, at = '';
before(async () => { s = http.createServer((q, r) => { if (q.url === '/portal') r.writeHead(302, { location: '/welcome' }).end(); else r.writeHead(200, { 'content-type': 'text/html' }).end('<!DOCTYPE html><html>sign in</html>'); }); await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok)); at = `http://127.0.0.1:${(s.address() as AddressInfo).port}`; }); after(() => { s.closeAllConnections(); s.close(); });
test('no internet: one sentence, not the inside of an error', async () => { const t = Date.now(), ask = () => getJson('https://nowhere.invalid/x', { signal }); await assert.rejects(firstThatWorks([['A', ask], ['B', ask]], signal), { message: 'There is no internet right now. Connect, then try again.' }); assert.ok(Date.now() - t < 3000); });
test('a sign-in page instead of the weather', async () => { for (const p of ['/portal', '/page']) for (const text of [false, true]) await assert.rejects(getJson(at + p, { signal, text }), /open any page in your browser and sign in there/); });
test('one page: a wrong address is not called "no internet"', async () => { await assert.rejects(safeGet('https://nowhere.invalid/x', { signal }), /cannot reach nowhere\.invalid\. The address is wrong, or there is no internet/); await assert.rejects(safeStream('https://nowhere.invalid/x', { signal }), /cannot reach nowhere\.invalid/); });
test('the network sends a page to its own sign-in page', async () => { const srv = http.createServer((_q, r) => r.writeHead(302, { location: 'http://10.0.0.1/login' }).end()); await new Promise<void>((ok) => srv.listen(80, '127.0.0.1', ok)).catch(() => {}); try { const lookup = ((_h: string, o: { all?: boolean }, cb: (e: null, a: unknown, f?: number) => void) => (o.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4))) as never; await assert.rejects(safeGet('http://example.com/', { signal, lookup }), /inside your own network, so I did not open it\. If this network wants a sign-in/); } finally { srv.close(); } });
