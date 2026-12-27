/** What may be opened, and with what. The owner's file could have been made by anybody. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import { Readable } from 'node:stream';
import path from 'node:path';
import { test } from 'node:test';
import zlib from 'node:zlib';
import { fetchProgram, PINNED, question, unpack, type Pinned } from '../../server/video/fetch.ts';
import { plainEnv, run } from '../../server/video/ffmpeg.ts';
import { exifTurn, keep, kindOf, locate, probe, rate } from '../../server/video/files.ts';
import { counted, dir, need, places, program, signal } from './helpers.ts';

const put = (n: string, b: string | Buffer): string => { const f = path.join(dir, n); fs.writeFileSync(f, b); return f; };
test('a file is what its first bytes say, not its name', async () => {
  for (const [n, t] of [['list.mp4', "ffconcat version 1.0\nfile '/etc/passwd'\n"], ['m3u.mp4', '#EXTM3U\n#EXTINF:1,\nhttp://127.0.0.1:9/x.ts\n'], ['sdp.mov', 'v=0\no=- 0 0 IN IP4 127.0.0.1\n'], ['sub.mkv', '1\n00:00:00,000 --> 00:00:01,000\nhi\n'], ['svg.png', '<svg xmlns="http://www.w3.org/2000/svg"/>'], ['dash.mp4', '<?xml version="1.0"?><MPD/>'], ['empty.mp4', '']] as const) { assert.equal(kindOf(Buffer.from(t)), undefined, n); if (program) await assert.rejects(probe(program, put(n, t), 'video', signal), /not a video/, n); }
  assert.equal(kindOf(Buffer.from('\0\0\0\x18ftypheic', 'latin1')), undefined); assert.deepEqual(kindOf(Buffer.from('\0\0\0\x18ftypisom', 'latin1')), { sort: 'video', read: 'mov' }); assert.deepEqual(kindOf(Buffer.from('ID3\x04', 'latin1')), { sort: 'sound', read: 'mp3' });
});
test('a video that points to other files or to the internet opens nothing', need, async () => {
  let asked = 0; const s = http.createServer((_q, r) => { asked++; r.end('x'); }); await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok)); const port = (s.address() as { port: number }).port;
  // Even with the right first bytes of another kind: the reader is fixed, and it may open files and pipes only.
  try { const real = fs.readFileSync(await counted('real.mp4', { frames: 5 })), f = put('mixed.mp4', Buffer.concat([Buffer.from('\0\0\0\x08free', 'latin1'), Buffer.from(`#EXTM3U\n#EXTINF:1,\nhttp://127.0.0.1:${port}/x.ts\n`)])); await assert.rejects(probe(program!, f, 'video', signal), /cannot read/); assert.equal(asked, 0); assert.ok(real.length); }
  finally { s.close(); }
});
test('only the allowed places, and the words of a name', need, async () => {
  const a = await counted('Rocket build एक दो.mp4', { frames: 5 }), b = await counted("it's; a $(test) & [x].mp4", { frames: 5 }); assert.equal(await locate(places, a, 'video', signal), a); assert.equal(await locate(places, path.basename(b), 'video', signal), b); await assert.rejects(locate(places, '/etc/passwd', 'video', signal), /may not/); await assert.rejects(locate(places, '../../x/y.mp4', 'video', signal), /may not|no file/);
  const s = await probe(program!, b, 'video', signal); assert.deepEqual([s.w, s.h, s.fps, s.hasSound, s.read], [480, 320, { n: 25, d: 1 }, false, 'mov']); await assert.rejects(probe(program!, b, 'sound', signal), /no sound/); await assert.rejects(probe(program!, b, 'picture', signal), /is a video/);
});
test('a result never takes the place of another file', async () => {
  const d = path.join(dir, 'out'), a = put('t1', 'one'), b = put('t2', 'two'); const x = await keep(a, d, 'My: reel?'), y = await keep(b, d, 'My: reel?'); assert.notEqual(x, y); assert.match(path.basename(y), / \(2\)\.mp4$/); assert.equal(fs.readFileSync(x, 'utf8'), 'one'); assert.equal(path.dirname(await keep(a, d, '../../evil')), d); assert.ok(!/^con\.mp4$/i.test(path.basename(await keep(a, d, 'con'))));
});
test('speeds and turns', () => { assert.deepEqual(rate({ n: 30_000, d: 1001 }), { n: 30_000, d: 1001 }); assert.deepEqual(rate({ n: 2997, d: 100 }), { n: 30_000, d: 1001 }); assert.deepEqual(rate({ n: 299, d: 10 }), { n: 30_000, d: 1001 }); assert.deepEqual(rate({ n: 10, d: 1 }), { n: 25, d: 1 }); const e = Buffer.from('ffd8ffe1002045786966000049492a0008000000010012010300010000000600000000000000', 'hex'); assert.equal(exifTurn(e), 1); assert.equal(exifTurn(Buffer.from('ffd8ffe1')), 0); });
test('a program that hangs or never stops is ended, and it learns no keys', async () => {
  process.env.MY_API_KEY = 'x'; process.env.FFREPORT = 'file=/tmp/x'; try { const e = plainEnv(); assert.equal(e.MY_API_KEY, undefined); assert.equal(e.FFREPORT, undefined); } finally { delete process.env.MY_API_KEY; delete process.env.FFREPORT; }
  await assert.rejects(run(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { signal, ms: 400 }), /too long/); await assert.rejects(run(process.execPath, ['-e', 'setInterval(()=>process.stdout.write("x".repeat(1e5)),1)'], { signal, ms: 20_000, max: 1e6 }), /too long/); const c = new AbortController(); setTimeout(() => c.abort(), 200); await assert.rejects(run(process.execPath, ['-e', 'setInterval(()=>{},1000)'], { signal: c.signal, ms: 20_000 }), /Stopped/);
});

/** A small zip with these files in it, made by hand. */
function zip(files: Record<string, Buffer>): Buffer { const out: Buffer[] = [], dirs: Buffer[] = []; let at = 0; for (const [n, b] of Object.entries(files)) { const p = zlib.deflateRawSync(b), name = Buffer.from(n), h = Buffer.alloc(30), d = Buffer.alloc(46); h.writeUInt32LE(0x04034b50); h.writeUInt16LE(8, 8); h.writeUInt32LE(p.length, 18); h.writeUInt32LE(b.length, 22); h.writeUInt16LE(name.length, 26); d.writeUInt32LE(0x02014b50); d.writeUInt16LE(8, 10); d.writeUInt32LE(p.length, 20); d.writeUInt32LE(b.length, 24); d.writeUInt16LE(name.length, 28); d.writeUInt32LE(at, 42); out.push(h, name, p); dirs.push(d, name); at += 30 + name.length + p.length; } const dir2 = Buffer.concat(dirs), e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50); e.writeUInt32LE(dir2.length, 12); e.writeUInt32LE(at, 16); return Buffer.concat([...out, dir2, e]); }
test('fetching ffmpeg: only the very file we know, and one clear sentence when it is gone', async () => {
  const z = zip({ 'ff/bin/ffmpeg.exe': Buffer.from('not a program'), 'ff/bin/ffprobe.exe': Buffer.from('nor this'), 'ff/LICENSE': Buffer.from('GPL') }), pin: Pinned = { ...PINNED, bytes: z.length, sha256: createHash('sha256').update(z).digest('hex') }, d = path.join(dir, 'ff'), asked: string[] = [];
  const from = (b: Buffer, status = 200, length: number | undefined = b.length) => (url: string) => { asked.push(url); return Promise.resolve({ url, status, type: '', length, body: Readable.from([b.subarray(0, 100), b.subarray(100)]) as unknown as http.IncomingMessage }); }, get = (stream: ReturnType<typeof from>) => fetchProgram(d, { signal, note: () => {}, pinned: pin, stream });
  await assert.rejects(get(from(z, 404)), /does not offer ffmpeg 9\.1 any more.*take no other file.*winget install/); assert.equal(asked.length, 1, 'no second address is tried'); await assert.rejects(get(from(z, 503)), /answered 503/); await assert.rejects(get(from(Buffer.concat([z, z]))), /another file/); await assert.rejects(get(from(Buffer.concat([z, z]), 200, z.length)), /larger/);
  const wrong = Buffer.from(z); wrong[40]! ^= 1; await assert.rejects(get(from(wrong)), /not the one I know/); assert.deepEqual(fs.readdirSync(d), [], 'nothing stays of a wrong file'); await assert.rejects(get(from(z.subarray(0, 200), 200, z.length)), /not the one I know/);
  await assert.rejects(get(from(z)), /does not let it start|does not work/); assert.equal(fs.readFileSync(path.join(d, 'LICENSE'), 'utf8'), 'GPL'); await assert.rejects(unpack(put('z.zip', z), 'other.exe', path.join(d, 'o'), signal), /not in the packed file/);
  const q = question('C:\\x'); for (const w of ['119 MB', 'Gyan Doshi', 'GPL version 3', 'https://www.gyan.dev/']) assert.ok(q.includes(w), w);
});
