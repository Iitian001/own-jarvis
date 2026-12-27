/** Pictures and videos over a bad connection: on where it stopped, never a wrong or half file, and plain words. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { syncBuiltinESMExports } from 'node:module';
import { after, before, beforeEach, test } from 'node:test';
import { save } from '../../server/media/save.ts';
import { tempDir } from '../helpers.ts';

const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom'), Buffer.from(Array.from({ length: 900_000 }, (_, i) => (i * 31 + (i >> 8)) % 251))]), real = http.get; let server: http.Server, sent = 0, asked: string[] = [], etag = '"one"', cuts = 0, again: 'part' | 'page' | 'other' = 'part';
before(async () => {
  server = http.createServer((q, r) => {
    r.on('error', () => {}); const range = /^bytes=(\d+)-/.exec(q.headers.range ?? ''), from = range ? +range[1]! : 0; asked.push(q.headers.range ?? ''); if (range && again === 'page') return void r.writeHead(200, { 'content-type': 'text/html' }).end('<html>sign in</html>'); if (range && again === 'other') return void r.writeHead(200, { 'content-length': MP4.length, etag: '"two"' }).end(MP4);
    r.writeHead(range ? 206 : 200, { 'content-length': MP4.length - from, ...(etag ? { etag } : {}), ...(range ? { 'content-range': `bytes ${from}-${MP4.length - 1}/${MP4.length}` } : {}) }); if (cuts > 0) { cuts--; const p = MP4.subarray(from, from + 200_000); sent += p.length; r.write(p, () => setTimeout(() => q.socket.destroy(), 30)); return; } sent += MP4.length - from; r.end(MP4.subarray(from));
  }); await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok)); const { port } = server.address() as { port: number };
  (http as { get: unknown }).get = (u: URL, o: object, f: never) => real(u, { ...o, port, lookup: (_h: string, x: { all?: boolean }, cb: (...a: unknown[]) => void) => (x.all ? cb(null, [{ address: '127.0.0.1', family: 4 }]) : cb(null, '127.0.0.1', 4)) } as never, f); syncBuiltinESMExports();
});
after(() => { (http as { get: unknown }).get = real; syncBuiltinESMExports(); server.closeAllConnections(); server.close(); }); beforeEach(() => { sent = 0; asked = []; etag = '"one"'; cuts = 0; again = 'part'; });
const go = async () => { const d = tempDir(); try { return { d, s: await save('http://files.example.org/a.mp4', { kind: 'video', name: 'Sky', dir: () => d, signal: new AbortController().signal }), e: '' }; } catch (e) { return { d, s: undefined, e: (e as Error).message }; } };

test('it breaks off three times: it goes on where it stopped, and the file is right', async () => { cuts = 3; const r = await go(); assert.ok(r.s, r.e); assert.ok(fs.readFileSync(r.s.path).equals(MP4)); assert.equal(asked.length, 4); assert.ok(sent < MP4.length * 1.1, `${sent}`); });
test('the rest is another file now, or a page of the network: nothing is glued together, no half file stays, plain words', async () => { for (const a of ['other', 'page'] as const) { cuts = 1; again = a; const r = await go(); assert.equal(r.s, undefined, a); assert.match(r.e, /broke off, so the file did not arrive completely/); assert.deepEqual(fs.readdirSync(r.d), []); } });
test('a site that does not tell which file it is: no guess, plain words', async () => { cuts = 1; etag = ''; const r = await go(); assert.match(r.e, /broke off, so the file did not arrive completely/); assert.equal(asked.length, 1); assert.deepEqual(fs.readdirSync(r.d), []); });
