/** The server's side of the helper, against a pretend helper and watcher that can go quiet, die or refuse to start. The real ones are tested in tests/windows/hands-watch.ts. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { Refused, Replan } from '../../server/screen/types.ts';
import { Desktop } from '../../server/screen/desktop.ts';
import { Hands, helperLog, LOG, whyEnded } from '../../server/screen/hands.ts';
import { tempDir } from '../helpers.ts';

/** Runs in Node under the helper's name. "life" in its folder says how the watcher behaves: ok, mute, dead or stuck. A sign of life is a line in "beat". */
const PRETEND = `const fs = require('fs'), path = require('path'), at = (n) => path.join(__dirname, n), life = () => { try { return fs.readFileSync(at('life'), 'utf8'); } catch { return 'ok'; } }, say = (m) => process.stdout.write(JSON.stringify(m) + '\\n'); let buf = '', task = 0, paused = false;
process.stdin.on('end', () => process.exit(0));
if (process.argv[2] === '--watch') { if (life() === 'dead') { say({ ev: 'watcher_gone', why: 'no hook' }); setTimeout(() => process.exit(0), 10); } else if (life() !== 'stuck') { const pid = process.argv[3]; process.stdin.resume(); say({ ev: 'watching' }); setInterval(() => { if (life() === 'ok') fs.writeFileSync(at('beat'), pid); try { process.kill(+pid, 0); } catch { process.exit(0); } }, 20); } else process.stdin.resume(); }
else { say({ ev: 'ready', pid: process.pid, tid: 1, tag: 1 }); process.stdin.on('data', (d) => { buf += d; for (let i; (i = buf.indexOf('\\n')) >= 0; buf = buf.slice(i + 1)) { const m = JSON.parse(buf.slice(0, i)); if (m.op === 'die') { say({ ev: 'error', where: 'panic', msg: 'SECRET words', at: 'eyes.rs:12' }); setTimeout(() => process.exit(101), 10); return; } if (m.op === 'task') { task = m.on ? m.task : task; paused = false; } if (m.op === 'pause') paused = true;
  let watched = false; try { watched = Date.now() - fs.statSync(at('beat')).mtimeMs < 300 && fs.readFileSync(at('beat'), 'utf8') === String(process.pid); } catch {} if (m.op === 'resume') paused = false; if (m.op === 'do' && (paused || !watched)) { say({ id: m.id, err: paused ? 'paused' : 'no_watcher', why: 'asked' }); continue; } say({ id: m.id, ok: true, watched, task, paused, asked: paused, stopped: false, owner: 0, foreign: 0 }); } }); }`;
function rig(patience = 6000) {
  const dir = tempDir(), life = (s: string) => fs.writeFileSync(path.join(dir, 'life'), s); fs.writeFileSync(path.join(dir, 'jarvis-hands.exe'), PRETEND); fs.writeFileSync(path.join(dir, 'package.json'), '{"type":"commonjs"}');
  const h = new Hands({ bin: dir, wrap: process.execPath, skipCheck: true, patience, log: helperLog(dir) }); return { h, dir, life, log: () => { try { return fs.readFileSync(path.join(dir, LOG), 'utf8'); } catch { return ''; } }, done: async () => { h.close(); for (let n = 0; ; n++) try { fs.rmSync(dir, { recursive: true, force: true }); return; } catch (e) { if (n > 50) throw e; await wait(100); } /* the pretend watcher may still be writing */ } };
}
/** Ends it from outside, as an antivirus does. */
const kill = (pid: number) => process.kill(process.platform === 'win32' ? pid : -pid, 'SIGKILL');
const sg = () => new AbortController().signal, wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('a short gap: waits, keeps the same watcher, and goes on', async () => {
  const r = rig(); try { await r.h.ensure(); const w = r.h.watcherPid; r.life('mute'); await wait(500); assert.equal((await r.h.ask('status')).watched, false); setTimeout(() => r.life('ok'), 700); const t = Date.now(); await r.h.steady(sg()); assert.ok(Date.now() - t > 500); assert.equal(r.h.watcherPid, w); assert.equal(r.log(), ''); } finally { await r.done(); }
});
test('a watcher that stays silent is ended and started again, and the log says why', async () => {
  const r = rig(12_000); try { await r.h.ensure(); const w = r.h.watcherPid; r.life('mute'); await wait(500); setTimeout(() => r.life('ok'), 2500); await r.h.steady(sg()); await wait(50); if (r.h.watcherPid === w) { r.life('mute'); await wait(400); const s = r.h.steady(sg()); while (r.h.watcherPid === w) await wait(20); r.life('ok'); await s; } assert.notEqual(r.h.watcherPid, w); assert.match(r.log(), /watcher ended after \d+ s: it gave no sign of life/); } finally { await r.done(); }
});
test('a watcher that started but is never heard is not "ready"', async () => {
  const r = rig(); try { r.life('mute'); await assert.rejects(r.h.ensure(), /no sign of life/); assert.equal(r.h.watching, false); r.life('ok'); await r.h.steady(sg()); assert.equal(r.h.watching, true); } finally { await r.done(); }
});
test('it dies again and again: never given up, not started like mad, and it works once the cause is gone', async () => {
  const r = rig(2500); try {
    r.life('dead'); await assert.rejects(r.h.ensure(), /did not let it see the mouse/); await assert.rejects(r.h.steady(sg()), /do not touch anything.*did not let it see the mouse and keyboard.*npm run doctor/); const n = r.log().trim().split('\n').length; assert.ok(n >= 4 && n <= 12, `${n} starts`);
    for (const end = Date.now() + 9000; r.log().trim().split('\n').length < 7 && Date.now() < end; ) await wait(100); assert.ok(r.log().trim().split('\n').length >= 7, 'it stopped trying'); r.life('ok'); for (const end = Date.now() + 7000; !r.h.watching && Date.now() < end; ) await wait(50); assert.ok(r.h.watching, 'nobody asked, it comes back by itself');
  } finally { await r.done(); }
});
test('the helper dies in the middle of a task: same task number, holds still, reason without private words', async () => {
  const r = rig(); try { await r.h.ensure(); await r.h.ask('task', { on: true }); const no = r.h.task, p = r.h.pid; void r.h.ask('die'); while (r.h.pid === p) await wait(10); assert.equal(r.h.watching, false, 'the old watcher does not count for the new helper'); await r.h.steady(sg()); const s = await r.h.ask('status'); assert.equal(s.task, no); assert.equal(s.paused, true); assert.match(r.log(), /helper ended after \d+ s: it had an error of its own at eyes\.rs:12 \[code 101\]/); assert.ok(!/SECRET/.test(r.log())); assert.ok(!/watcher ended/.test(r.log()), r.log()); } finally { await r.done(); }
});
test('the watcher is replaced just before a step: the step waits and is done, and nobody says "you took over"; a Pause of the owner still counts', async () => {
  const r = rig(12_000), d = new Desktop(r.h) as unknown as { run(s: object[], signal: AbortSignal): Promise<unknown> }, go = (signal = sg()) => d.run([{ do: 'wheel', dy: 1 }], signal); try {
    await r.h.ensure(); await r.h.ask('task', { on: true }); await go(); const w = r.h.watcherPid!; kill(w); while (r.h.watcherPid === w) await wait(1); await go(); assert.notEqual(r.h.watcherPid, w);
    // Unheard, and only then replaced.
    const v = r.h.watcherPid!; r.life('mute'); await wait(400); const p = go(); while (r.h.watcherPid === v) await wait(10); r.life('ok'); await p;
    const u = r.h.watcherPid!; kill(u); while (r.h.watcherPid === u) await wait(1); void r.h.ask('pause'); await assert.rejects(go(), { name: 'OwnerMoved' }); await r.h.steady(sg()); assert.equal((await r.h.ask('status')).paused, true, 'the owner said pause');
  } finally { await r.done(); }
});
test('closed while it is starting: nothing is left running', async () => {
  const r = rig(), pids: number[] = [], spawn = (r.h as unknown as { run(a: string[]): { pid: number } }).run.bind(r.h); (r.h as unknown as { run: unknown }).run = (a: string[]) => { const p = spawn(a); pids.push(p.pid); return p; };
  try { const s = r.h.ensure().catch((e: Error) => e); await wait(5); r.h.close(); assert.ok((await s) instanceof Error); const alive = () => pids.filter((p) => { try { process.kill(p, 0); return true; } catch { return false; } }); for (const end = Date.now() + 3000; alive().length && Date.now() < end; ) await wait(20); assert.deepEqual(alive(), []); assert.equal(pids.length, 1); } finally { await r.done(); }
});
test('ended for ever by an antivirus: with nobody waiting, the tries become rare; work tries at once', () => {
  const h = new Hands({ bin: '.' }) as unknown as { idle(n: number): number; soon(n: number): number }; assert.equal(h.idle(1), 80); assert.ok(h.idle(7) <= 6000); assert.equal(h.idle(50), 60_000); assert.equal(h.soon(50), 5000);
});
test('half-typed text is never typed again by itself', async () => {
  const r = rig(), d = new Desktop(r.h) as unknown as { run(s: object[], signal: AbortSignal): Promise<unknown> }; try {
    await r.h.ensure(); await r.h.ask('task', { on: true }); let n = 0; const real = r.h.do.bind(r.h);
    r.h.do = async () => { n++; return { ok: false, done: 0, fail: { err: 'value_differs', typed: 8, at: 0 } }; };
    await assert.rejects(d.run([{ do: 'type', text: 'Milk and bread' }], sg()), /do not type it again/); assert.equal(n, 1, 'typed twice');
    r.h.do = async () => ({ ok: false, done: 0, fail: { err: 'value_differs', at: 0 } }); await assert.rejects(d.run([{ do: 'set', text: '' }], sg()), Replan, 'emptying a field may be tried again'); await assert.rejects(d.run([{ do: 'set', text: 'Asha' }], sg()), Refused, 'words are not');
    n = 0; r.h.do = async () => { n++; return { ok: false, err: 'timeout' }; };
    await assert.rejects(d.run([{ do: 'type', text: 'Milk and bread' }], sg()), /do not type it again/); assert.equal(n, 1, 'typed twice after a timeout'); assert.equal((await r.h.ask('status')).paused, true);
    r.h.do = real;
  } finally { await r.done(); }
});
test('stopping ends the wait at once; codes become words', async () => {
  const r = rig(); try { await r.h.ensure(); r.life('mute'); await wait(500); const c = new AbortController(), t = Date.now(); setTimeout(() => c.abort(new Error('stop')), 100); await assert.rejects(r.h.steady(c.signal)); assert.ok(Date.now() - t < 1000); } finally { await r.done(); }
  assert.match(whyEnded(1, null), /Antivirus/); assert.match(whyEnded(-1073741819, null), /crashed \(0xC0000005\)/); assert.match(whyEnded(0xC0000005, null), /crashed/); assert.match(whyEnded(0x40010004, null), /signing out/); assert.match(whyEnded(null, 'SIGKILL'), /from outside/); assert.equal(whyEnded(1, null, 'x'), 'x');
});
