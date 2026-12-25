/** The server's side of the helper, against a pretend helper and watcher that can go quiet, die or refuse to start. The real ones are tested in tests/windows/hands-watch.ts. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { Hands, helperLog, LOG, whyEnded } from '../../server/screen/hands.ts';
import { tempDir } from '../helpers.ts';

/** Runs in Node under the helper's name. "life" in its folder says how the watcher behaves: ok, mute, dead or stuck. A sign of life is a line in "beat". */
const PRETEND = `const fs = require('fs'), path = require('path'), at = (n) => path.join(__dirname, n), life = () => { try { return fs.readFileSync(at('life'), 'utf8'); } catch { return 'ok'; } }, say = (m) => process.stdout.write(JSON.stringify(m) + '\\n'); let buf = '', task = 0, paused = false;
process.stdin.on('end', () => process.exit(0));
if (process.argv[2] === '--watch') { if (life() === 'dead') { say({ ev: 'watcher_gone', why: 'no hook' }); setTimeout(() => process.exit(0), 10); } else if (life() !== 'stuck') { const pid = process.argv[3]; process.stdin.resume(); say({ ev: 'watching' }); setInterval(() => { if (life() === 'ok') fs.writeFileSync(at('beat'), pid); try { process.kill(+pid, 0); } catch { process.exit(0); } }, 20); } else process.stdin.resume(); }
else { say({ ev: 'ready', pid: process.pid, tid: 1, tag: 1 }); process.stdin.on('data', (d) => { buf += d; for (let i; (i = buf.indexOf('\\n')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.op === 'die') { say({ ev: 'error', where: 'panic', msg: 'SECRET words', at: 'eyes.rs:12' }); setTimeout(() => process.exit(101), 10); return; } if (m.op === 'task') { task = m.on ? m.task : task; paused = false; } if (m.op === 'pause') paused = true;
  let watched = false; try { watched = Date.now() - fs.statSync(at('beat')).mtimeMs < 300 && fs.readFileSync(at('beat'), 'utf8') === String(process.pid); } catch {} say({ id: m.id, watched, task, paused }); } }); }`;
function rig(patience = 6000) {
  const dir = tempDir(), life = (s: string) => fs.writeFileSync(path.join(dir, 'life'), s); fs.writeFileSync(path.join(dir, 'jarvis-hands.exe'), PRETEND); fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"commonjs"}');
  const h = new Hands({ bin: dir, wrap: process.execPath, skipCheck: true, patience, log: helperLog(dir) }); return { h, dir, life, log: () => { try { return fs.readFileSync(path.join(dir, LOG), 'utf8'); } catch { return ''; } }, done: () => { h.close(); fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } };
}
const sg = () => new AbortController().signal, wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('a short gap: waits, keeps the same watcher, and goes on', async () => {
  const r = rig(); try { await r.h.ensure(); const w = r.h.watcherPid; r.life('mute'); await wait(500); assert.equal((await r.h.ask('status')).watched, false); setTimeout(() => r.life('ok'), 700); const t = Date.now(); await r.h.steady(sg()); assert.ok(Date.now() - t > 500); assert.equal(r.h.watcherPid, w); assert.equal(r.log(), ''); } finally { r.done(); }
});
test('a watcher that stays silent is ended and started again, and the log says why', async () => {
  const r = rig(12_000); try { await r.h.ensure(); const w = r.h.watcherPid; r.life('mute'); await wait(500); setTimeout(() => r.life('ok'), 2500); await r.h.steady(sg()); await wait(50); if (r.h.watcherPid === w) { r.life('mute'); await wait(400); const s = r.h.steady(sg()); while (r.h.watcherPid === w) await wait(20); r.life('ok'); await s; } assert.notEqual(r.h.watcherPid, w); assert.match(r.log(), /watcher ended after \d+ s: it gave no sign of life/); } finally { r.done(); }
});
test('a watcher that started but is never heard is not "ready"', async () => {
  const r = rig(); try { r.life('mute'); await assert.rejects(r.h.ensure(), /no sign of life/); assert.equal(r.h.watching, false); r.life('ok'); await r.h.steady(sg()); assert.equal(r.h.watching, true); } finally { r.done(); }
});
test('it dies again and again: never given up, not started like mad, and it works once the cause is gone', async () => {
  const r = rig(2500); try {
    r.life('dead'); await assert.rejects(r.h.ensure(), /did not let it see the mouse/); await assert.rejects(r.h.steady(sg()), /do not touch anything.*did not let it see the mouse and keyboard.*npm run doctor/); const n = r.log().trim().split('\n').length; assert.ok(n >= 4 && n <= 12, `${n} starts`);
    for (const end = Date.now() + 9000; r.log().trim().split('\n').length < 7 && Date.now() < end; ) await wait(100); assert.ok(r.log().trim().split('\n').length >= 7, 'it stopped trying'); r.life('ok'); for (const end = Date.now() + 7000; !r.h.watching && Date.now() < end; ) await wait(50); assert.ok(r.h.watching, 'nobody asked, it comes back by itself');
  } finally { r.done(); }
});
test('the helper dies in the middle of a task: same task number, holds still, reason without private words', async () => {
  const r = rig(); try { await r.h.ensure(); await r.h.ask('task', { on: true }); const no = r.h.task, p = r.h.pid; void r.h.ask('die'); while (r.h.pid === p) await wait(10); assert.equal(r.h.watching, false, 'the old watcher does not count for the new helper'); await r.h.steady(sg()); const s = await r.h.ask('status'); assert.equal(s.task, no); assert.equal(s.paused, true); assert.match(r.log(), /helper ended after \d+ s: it had an error of its own at eyes\.rs:12 \[code 101\]/); assert.ok(!/SECRET/.test(r.log())); assert.ok(!/watcher ended/.test(r.log()), r.log()); } finally { r.done(); }
});
test('stopping ends the wait at once; codes become words', async () => {
  const r = rig(); try { await r.h.ensure(); r.life('mute'); await wait(500); const c = new AbortController(), t = Date.now(); setTimeout(() => c.abort(new Error('stop')), 100); await assert.rejects(r.h.steady(c.signal)); assert.ok(Date.now() - t < 1000); } finally { r.done(); }
  assert.match(whyEnded(1, null), /Antivirus/); assert.match(whyEnded(-1073741819, null), /crashed \(0xC0000005\)/); assert.match(whyEnded(0xC0000005, null), /crashed/); assert.match(whyEnded(0x40010004, null), /signing out/); assert.match(whyEnded(null, 'SIGKILL'), /from outside/); assert.equal(whyEnded(1, null, 'x'), 'x');
});
