/** The voice files over a bad connection: on from where it stopped, checked, and what is here is never thrown away for a page of the network. */
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { ModelStore, type ModelFile } from '../../server/voice/models.ts';
import { tempDir } from '../helpers.ts';

const data = randomBytes(4_000_000); let sent = 0, asked: (string | undefined)[] = [], way: (q: http.IncomingMessage, s: http.ServerResponse, from: number) => boolean = () => false, url = '';
const server = http.createServer((q, s) => { const from = Number(/bytes=(\d+)-/.exec(q.headers.range ?? '')?.[1] ?? 0); asked.push(q.headers.range); s.on('error', () => {}); if (way(q, s, from)) return; const b = data.subarray(from); sent += b.length; s.writeHead(from ? 206 : 200, { 'content-length': b.length, ...(from ? { 'content-range': `bytes ${from}-${data.length - 1}/${data.length}` } : {}) }).end(b); });
before(async () => { await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok)); url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/a`; }); after(() => { server.closeAllConnections(); server.close(); }); beforeEach(() => { way = () => false; sent = 0; asked = []; });
const store = () => { const dir = tempDir(), files: ModelFile[] = [{ path: 'a.bin', url, size: data.length, sha256: createHash('sha256').update(data).digest('hex') }]; return { dir, s: new ModelStore(dir, () => files, 5), part: path.join(dir, 'browser/a.bin.part'), done: () => fs.readFileSync(path.join(dir, 'browser/a.bin')).equals(data) }; };
/** gives `n` more bytes, then cuts */
const some = (n: number) => (q: http.IncomingMessage, s: http.ServerResponse, from: number): boolean => { if (from + n >= data.length) return false; sent += n; s.writeHead(from ? 206 : 200, { 'content-length': data.length - from, ...(from ? { 'content-range': `bytes ${from}-${data.length - 1}/${data.length}` } : {}) }); s.write(data.subarray(from, from + n), () => setTimeout(() => q.socket.destroy(), 20)); return true; };

test('a connection that breaks off again and again, but brings a little each time, gets there; no byte comes twice', async () => { const x = store(), pct: number[] = []; way = some(400_000); await x.s.ensure(['browser'], (p) => pct.push(p)); assert.ok(x.done()); assert.ok(asked.length >= 9, String(asked.length)); assert.ok(sent < data.length * 1.05, `${sent}`); assert.deepEqual(pct, [...pct].sort((a, b) => a - b), 'the number only goes up'); assert.equal(pct.at(-1), 100); });
test('a page of the network instead of the file: what is here stays, and the reason is plain', async () => {
  for (const answer of [(s: http.ServerResponse) => s.writeHead(200, { 'content-type': 'text/html' }).end('<html>sign in</html>'), (s: http.ServerResponse) => s.writeHead(206, { 'content-type': 'text/html' }).end('<html>sign in</html>'), (s: http.ServerResponse) => s.writeHead(403, { 'content-type': 'text/html' }).end('<html>no</html>')]) {
    const x = store(); let had = 0; way = (q, s, from) => { if (!had) { had = 1; return some(3_000_000)(q, s, from); } if (had === 1) had = from; answer(s); return true; }; await assert.rejects(x.s.ensure(['browser']), /sign in there.*What arrived so far is kept/); assert.ok(had > 2_000_000); assert.ok(fs.readFileSync(x.part).equals(data.subarray(0, had)));
    way = () => false; sent = 0; await x.s.ensure(['browser']); assert.ok(x.done()); assert.equal(sent, data.length - had);
  }
});
test('no internet: said soon, in plain words', async () => { const files: ModelFile[] = [{ path: 'a.bin', url: 'https://nowhere.invalid/a', size: 10, sha256: 'x' }], t = Date.now(); await assert.rejects(new ModelStore(tempDir(), () => files, 5).ensure(['browser']), /There is no internet right now/); assert.ok(Date.now() - t < 3000); });
test('the better voice is not fetched over a slow line without being asked for', async () => { const x = store(); way = (_q, s) => { s.writeHead(200, { 'content-length': data.length }); let i = 0; const t = setInterval(() => { s.write(data.subarray(i, (i += 20_000))); }, 50); s.on('close', () => clearInterval(t)); return true; }; await assert.rejects(x.s.ensure(['browser'], undefined, undefined, { perSecond: 1e6, after: 300 }), /too slow/); assert.ok(fs.statSync(x.part).size > 0); });
