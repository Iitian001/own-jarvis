/** "npm run update" and "npm run app" on a bad network, with the real git and the real npm. Whatever happens, there is a Jarvis that starts. */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { after, before, beforeEach, test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { complete, heal, lacking, renew } from '../../scripts/packages.mjs';
import { apart, clearCache, folders, registry } from './registry.ts';

let reg: Awaited<ReturnType<typeof registry>>; before(async () => { reg = await registry(); apart(reg.url); }); after(() => reg.close()); beforeEach(() => { reg.mode.now = 'ok'; });
/** The program and all it started, as when a window is closed. Windows has no groups of processes. */ const endAll = (pid: number): void => { if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(pid), '/t', '/f'], { stdio: 'ignore' }); else process.kill(-pid, 'SIGKILL'); };
type F = ReturnType<typeof folders>; const said: string[] = [], o = { say: (s: string) => { said.push(s); }, wait: 20, idle: 2000, show: () => {} };
const tars = () => reg.asked().filter((u) => u.endsWith('.tgz')), whole = (f: F, code: number, v = code) => { assert.equal(f.code(), `version ${code}`); assert.equal(lacking(f.home), ''); for (const n of ['small', 'big', 'native']) assert.equal(f.use(n), `${v}.0.0`); };

test('a new version: code and packages change together, and Jarvis is closed only when everything has arrived', async () => {
  const f = folders(); f.next(); let atClose = ''; const r = await renew(f.home, { ...o, close: () => { atClose = `${f.code()} ${tars().length > 0}`; reg.mode.now = 'portal'; } }); assert.deepEqual(r, { changed: true, no: '' }); assert.equal(atClose, 'version 1 true', 'still the old one, and all is here'); whole(f, 2);
  reg.mode.now = 'ok'; reg.forget(); assert.deepEqual(await renew(f.home, o), { changed: false, no: '' }); assert.equal(reg.asked().length, 0, 'nothing new, nothing fetched');
});
test('the packages did not change: npm is not asked at all', async () => { const f = folders(); f.next({ samePackages: true }); reg.forget(); assert.equal((await renew(f.home, o)).changed, true); assert.equal(reg.asked().length, 0); whole(f, 2, 1); });
for (const [mode, why] of [['cut:big', /slow or breaks off/], ['silent:big', /slow or breaks off/], ['cut:native', /"native" did not arrive/], ['portal', /open any page in your browser and sign in there/]] as const)
  test(`the packages do not arrive (${mode}): the old Jarvis stays whole and was never closed; the next try works`, async () => {
    const f = folders(); f.next(); reg.mode.now = mode; let closed = false; const r = await renew(f.home, { ...o, close: () => { closed = true; } }); assert.equal(r.changed, false); assert.match(r.no, why); assert.equal(closed, false); whole(f, 1);
    reg.mode.now = 'ok'; assert.equal((await renew(f.home, o)).changed, true); whole(f, 2);
  });
test('a connection that breaks off now and then is not a reason to give up, and what is here is not fetched again', async () => { const f = folders(); f.next(); clearCache(); reg.forget(); reg.mode.now = 'cut:big:2'; assert.equal((await renew(f.home, o)).changed, true); whole(f, 2); assert.equal(tars().filter((u) => u.includes('small-2')).length, 1); assert.equal(tars().filter((u) => u.includes('big-2')).length, 3); });
test('a slow download that goes on is never ended', async () => { const f = folders(); f.next(); clearCache(); reg.mode.now = 'slow:big'; assert.equal((await renew(f.home, { ...o, idle: 1000 })).changed, true); whole(f, 2); });

test('the window is closed in the middle of an update: the old Jarvis is whole, and running it again works', async () => {
  const f = folders(); f.next(); reg.mode.now = 'silent:big'; const at = pathToFileURL(path.resolve('scripts/packages.mjs')).href;
  const p = spawn(process.execPath, ['--input-type=module', '-e', `import { renew } from ${JSON.stringify(at)}; await renew(${JSON.stringify(f.home)});`], { stdio: 'ignore', detached: true }); for (let i = 0; i < 200 && !fs.existsSync(path.join(f.home, 'node_modules.new/node_modules/big')); i++) await new Promise((r) => setTimeout(r, 50));
  endAll(p.pid!); await new Promise((r) => p.once('exit', r)); whole(f, 1); reg.mode.now = 'ok'; assert.equal((await renew(f.home, o)).changed, true); whole(f, 2);
});
test('an older "npm install" was ended in the middle: it is seen, and "npm run app" repairs it', async () => {
  const f = folders(); reg.mode.now = 'silent:big'; f.next(); await new Promise<void>((ok) => { const p = spawn('sh', ['-c', 'git pull -q && exec npm install --no-audit --no-fund'], { cwd: f.home, stdio: 'ignore', detached: true }); setTimeout(() => { endAll(p.pid!); p.once('exit', () => ok()); }, 3000); });
  assert.notEqual(lacking(f.home), ''); reg.mode.now = 'ok'; assert.equal(await complete(f.home, o), ''); whole(f, 2); assert.deepEqual(fs.readdirSync(f.home).filter((x) => /^node_modules\./.test(x)), []);
});
test('something wrote into a package folder later (a tool, a virus scanner): that is no reason to fetch everything again', async () => { const f = folders(); fs.writeFileSync(path.join(f.home, 'node_modules/big/cache.tmp'), 'x'); const later = new Date(Date.now() + 60_000); fs.utimesSync(path.join(f.home, 'node_modules/big'), later, later); assert.equal(lacking(f.home), ''); fs.mkdirSync(path.join(f.home, 'node_modules/.big-Ab12Cd34')); assert.equal(lacking(f.home), 'big', 'npm was ended while it exchanged this one'); });
test('npm says all is well, but the program for this computer is missing: it is seen', async () => { const f = folders(); fs.rmSync(path.join(f.home, 'node_modules/native'), { recursive: true }); assert.equal(lacking(f.home), 'native'); assert.equal(await complete(f.home, o), ''); whole(f, 1); });
test('the power goes between the two renames: the old packages come back', () => { const f = folders(); fs.renameSync(path.join(f.home, 'node_modules'), path.join(f.home, 'node_modules.old')); heal(f.home); whole(f, 1); });
test('the owner changed a file that is new too: nothing changes, also not the packages', async () => { const f = folders(); f.next(); fs.writeFileSync(path.join(f.home, 'code.txt'), 'mine'); const r = await renew(f.home, o); assert.equal(r.changed, false); assert.match(r.no, /could not put the new files/); assert.equal(f.use('big'), '1.0.0'); assert.equal(f.code(), 'mine'); });
test('an older "npm install" rewrote package-lock.json: that does not stop the update', async () => { const f = folders(); f.next(); fs.appendFileSync(path.join(f.home, 'package-lock.json'), '\n'); assert.equal((await renew(f.home, o)).changed, true); whole(f, 2); });

test('the newer version cannot be fetched: one plain sentence that says what to do, soon, and nothing changes', async () => {
  const f = folders(); f.next(); const login = http.createServer((q, s) => { if (q.url === '/login') s.writeHead(200, { 'content-type': 'text/html' }).end('<html>'); else s.writeHead(302, { location: '/login' }).end(); }), silent = net.createServer((c) => { c.on('error', () => {}); }), on = async (s: net.Server) => { await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok)); return `http://127.0.0.1:${(s.address() as net.AddressInfo).port}/jarvis.git`; };
  try { for (const [url, why] of [[await on(login), /sign in there/], ['https://nowhere.invalid/jarvis.git', /There is no internet right now/], [await on(silent), /too slow or breaks off/]] as const) {
    execFileSync('git', ['remote', 'set-url', 'origin', url], { cwd: f.home }); const t = Date.now(), r = await renew(f.home, { ...o, idle: 1000, tries: 2 }); assert.match(r.no, why); assert.doesNotMatch(r.no, /\n/); assert.ok(Date.now() - t < 8000); whole(f, 1);
  } } finally { login.close(); silent.close(); }
});
