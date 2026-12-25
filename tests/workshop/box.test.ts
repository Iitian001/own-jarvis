// The box around programs that Jarvis wrote. Each program below tries to do what it must not.
import assert from 'node:assert/strict';
import { execFileSync, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, test } from 'node:test';
import { Box, type BoxRun } from '../../server/workshop/box.ts';
import { tempDir } from '../helpers.ts';

const win = process.platform === 'win32', top = tempDir(), box = new Box({ track: <P extends ChildProcess>(p: P) => p, home: path.join(top, 'home') }); after(() => fs.promises.rm(top, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }));
const at = (name: string, code: string) => { const d = path.join(top, name); fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'main.mjs'), code); return d; };
const go = (name: string, code: string, o: Partial<BoxRun> = {}) => { const d = at(name, code); return box.run({ args: [path.join(d, 'main.mjs')], cwd: d, write: [d], wall: 'closed', ms: 30_000, signal: new AbortController().signal, ...o }); };
/** Is any process with this word in its command line alive? */
const alive = (word: string): boolean => { try { return win ? execFileSync('powershell', ['-NoProfile', '-Command', `@(Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*${word}*' -and $_.Name -eq 'node.exe' }).Count`], { encoding: 'utf8' }).trim() !== '0' : execFileSync('ps', ['axww', '-o', 'stat=,args='], { encoding: 'utf8' }).split('\n').some((l) => l.includes(word) && l.includes(process.execPath) && !/^Z/.test(l)); } catch { return false; } };
const wait = async (f: () => boolean, ms = 15_000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (f()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };

test('an ordinary program works: arguments, files in its folder, its exit code', async () => {
  const r = await go('fine', `import fs from 'node:fs'; fs.writeFileSync('out.txt', process.argv.slice(2).join('|')); console.log('hello', fs.readFileSync('out.txt', 'utf8')); process.exitCode = 3;`, { args: [path.join(top, 'fine', 'main.mjs'), 'a b', 'q"x\\', '', 'ü'] });
  assert.deepEqual([r.code, r.why, r.out.trim()], [3, undefined, 'hello a b|q"x\\||ü'], r.out); assert.equal(fs.readFileSync(path.join(top, 'fine', 'out.txt'), 'utf8'), 'a b|q"x\\||ü');
});
test('it cannot read or write outside its folder, start programs, or see anything of Jarvis', async () => {
  const secret = path.join(top, 'secret.txt'); fs.writeFileSync(secret, 'SECRET-1'); process.env.JARVIS_DATA = path.join(top, 'data'); process.env.MY_API_KEY = 'SECRET-2'; process.env.OPENAI_TOKEN = 'SECRET-3';
  const r = await go('nosy', `import fs from 'node:fs'; import cp from 'node:child_process'; const t = async (n, f) => { try { console.log(n, 'WORKED', await f()); } catch (e) { console.log(n, 'refused', e.code ?? e.message); } };
    await t('read', () => fs.readFileSync(${JSON.stringify(secret)}, 'utf8')); await t('up', () => fs.readFileSync('../secret.txt', 'utf8')); await t('write', () => fs.writeFileSync(${JSON.stringify(path.join(top, 'bad.txt'))}, 'x')); await t('list', () => fs.readdirSync(${JSON.stringify(top)}));
    await t('start', () => cp.execFileSync(process.execPath, ['-v']).toString()); await t('link', () => fs.symlinkSync(${JSON.stringify(secret)}, 'l.txt')); await t('worker', async () => { const { Worker } = await import('node:worker_threads'); new Worker('1', { eval: true }); return 1; }); console.log('ENV', JSON.stringify(process.env));`);
  assert.equal(r.code, 0, r.out); assert.doesNotMatch(r.out, /WORKED|SECRET/, r.out); assert.equal(r.out.match(/refused/g)?.length, 7, r.out); assert.ok(!fs.existsSync(path.join(top, 'bad.txt'))); assert.doesNotMatch(r.out.split('ENV')[1]!, /JARVIS|API_KEY|TOKEN/); delete process.env.JARVIS_DATA; delete process.env.MY_API_KEY; delete process.env.OPENAI_TOKEN;
});
test('the closed box has no internet and does not reach programs on this computer (where the walls say so)', { skip: !box.noNet }, async () => {
  let seen = 0; const s = http.createServer((_q, r) => { seen++; r.end('hi'); }); await new Promise<void>((r) => s.listen(0, '127.0.0.1', r)); const port = (s.address() as { port: number }).port;
  const r = await go('net', `for (const u of ['http://127.0.0.1:${port}/', 'https://example.com/']) try { await fetch(u, { signal: AbortSignal.timeout(8000) }); console.log('REACHED', u); } catch (e) { console.log('no', e.cause?.code ?? e.name); }`); s.close();
  assert.equal(seen, 0); assert.doesNotMatch(r.out, /REACHED/, r.out); assert.equal(r.out.match(/^no/gm)?.length, 2, r.out);
});
test('endless loops, endless text, too much memory and a full disk are ended', async () => {
  const loop = await go('loop', 'for (;;);', { ms: 2500 }); assert.equal(loop.why, 'time'); assert.equal(loop.code, null); assert.match(loop.note!, /did not end within/);
  const text = await go('text', `for (;;) process.stdout.write('x'.repeat(10000)); `, { most: 50_000 }); assert.equal(text.why, 'output', JSON.stringify(text).slice(0, 300)); assert.ok(text.out.length <= 50_000);
  const heap = await go('heap', `const a = []; for (;;) a.push(new Array(1e5).fill(Math.random()));`, { memoryMb: 200 }); assert.equal(heap.why, 'memory', heap.out.slice(-600));
  const buf = await go('buf', `const a = []; for (let i = 0; i < 4000; i++) { a.push(Buffer.alloc(8e6, 1)); await new Promise((r) => setTimeout(r, 5)); } console.log('GOT IT ALL');`, { memoryMb: 200 }); assert.equal(buf.why, 'memory', buf.out.slice(-600));
  const disk = await go('disk', `import fs from 'node:fs'; for (let i = 0; ; i++) { fs.writeFileSync('f' + i, Buffer.alloc(4e6, 1)); await new Promise((r) => setTimeout(r, 5)); }`, { disk: 60e6 }); assert.equal(disk.why, 'disk', disk.out.slice(-600)); fs.rmSync(path.join(top, 'disk'), { recursive: true, force: true });
});
const NEST = (word: string) => `import { spawn } from 'node:child_process'; const deep = "setInterval(() => {}, 1000) // ${word}"; const mid = "const c = require('child_process').spawn(process.execPath, ['-e', " + JSON.stringify(deep) + "], { detached: true, stdio: 'ignore' }); c.unref(); setInterval(() => {}, 1000) // ${word}"; spawn(process.execPath, ['-e', mid], { detached: true, stdio: 'ignore' }).unref(); console.log('started');`;
test('Stop ends everything it started, also what it let go on purpose; so does its own end', async () => {
  const stop = new AbortController(); let text = ''; const run = go('nest', `${NEST('stay-alive-1')} setInterval(() => {}, 1000);`, { wall: 'tool', signal: stop.signal, onText: (t) => { text += t; } }); run.catch(() => {});
  assert.ok(await wait(() => text.includes('started') && alive('stay-alive-1')), 'they run'); await new Promise((r) => setTimeout(r, 600)); stop.abort(); await assert.rejects(run, /Stopped/); assert.ok(await wait(() => !alive('stay-alive-1'), 5000), 'nothing is left ');
  const r = await go('nest2', `${NEST('stay-alive-2')} setTimeout(() => process.exit(0), 1500);`, { wall: 'tool' }); assert.equal(r.code, 0); assert.ok(await wait(() => !alive('stay-alive-2'), 5000), 'nothing is left after its own end');
});
test('when Jarvis itself is ended the hard way, the program ends too', { skip: !win }, async () => {
  const d = at('orphan', 'setInterval(() => {}, 1000)'), jarvis = spawn(process.execPath, ['--import', 'tsx', '-e', `import('./server/workshop/box.ts').then(({ Box }) => { new Box({ track: (p) => p, home: ${JSON.stringify(path.join(top, 'home'))} }).run({ args: [${JSON.stringify(path.join(d, 'main.mjs'))}, 'orphan-word'], cwd: ${JSON.stringify(d)}, write: [${JSON.stringify(d)}], wall: 'closed', ms: 60000, signal: new AbortController().signal }); })`], { stdio: 'ignore' });
  assert.ok(await wait(() => alive('orphan-word')), 'it runs'); jarvis.kill('SIGKILL'); assert.ok(await wait(() => !alive('orphan-word'), 8000), 'it is gone');
});
test('more programs than allowed do not start (Windows job)', { skip: !win }, async () => {
  const r = await go('many', `import { spawn } from 'node:child_process'; let ok = 0, no = 0; await Promise.all(Array.from({ length: 12 }, () => new Promise((r) => { let p; try { p = spawn(process.execPath, ['-e', 'setTimeout(() => {}, 3000)']); } catch { no++; return r(); } p.once('spawn', () => { ok++; r(); }); p.once('error', () => { no++; r(); }); }))); console.log(ok, no); process.exit(0);`, { wall: 'tool', programs: 5 }); const [ok, no] = r.out.trim().split(' ').map(Number); assert.ok(ok! <= 4 && no! >= 8, r.out);
});
