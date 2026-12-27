// From the repo root on Windows: node --import tsx tests/windows/hands-watch.ts
// The watcher for the owner's mouse and keyboard in a hard life: thousands of window events a second, a full processor, the watcher frozen or ended, another desktop in front.
// Nothing may move without a watcher; a short gap means wait and go on; a dead or silent watcher is started again; only a lasting failure is told, with its reason. Ends with exit code 1 if anything fails.
// On Linux it runs under Wine when JARVIS_WINE names the wine program. That is not a test of Windows.
import assert from 'node:assert/strict';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ModuleContext } from '../../server/core/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { Hands, helperLog, LOG, type Msg } from '../../server/screen/hands.ts';
import { screenModule } from '../../server/screen/module.ts';
import { sleep, type Step } from '../../server/screen/types.ts';
import { testApp } from '../helpers.ts';
import { announce, codes, hand, hide, lastWords, Mine, reason, rest, Skip, type Status, Tally } from './lib/laptop.ts';

const win = process.platform === 'win32', wine = process.env.JARVIS_WINE; if (!win && !wine) { console.error('This needs Windows (or JARVIS_WINE for a partial run on Linux).'); process.exit(1); }
// On the owner's own laptop (no CI): it starts when the hands rest, a check during which they moved is run again, and the wheel and the drag only ever go to the practice window. tests/windows/lib/laptop.ts holds the rules.
const home = win && !process.env.CI, tally = new Tally('hands-watch.ts'); lastWords(tally, () => { mine.kill(); owner.kill(); }); // the two are started further down: before that there is nothing to end
announce('hands-watch.ts', { about: 'two minutes', does: 'It gives the watcher for your mouse and keyboard a hard life: thousands of window events a second, a full processor for five seconds, the watcher frozen and ended many times. In the small practice window of the test the wheel is turned and the mouse is dragged once, and the pointer is nudged a few times. For three seconds the screen shows another, empty desktop: that belongs to the test, and your windows come back by themselves.' });
const bin = path.join(import.meta.dirname, '../../native/bin'), exe = path.join(bin, 'testapp.exe'), now = () => performance.now();
const start = (...a: (string | number)[]): ChildProcess => { const p = win ? spawn(exe, a.map(String), { stdio: ['pipe', 'pipe', 'ignore'] }) : spawn(wine!, [exe, ...a.map(String)], { stdio: ['pipe', 'pipe', 'ignore'] }); p.stdout!.setEncoding('utf8'); return p; };
/** Starts trouble and waits until it is there. `end` is over when it has passed. */
const trouble = async (...a: (string | number)[]): Promise<{ end: Promise<string> }> => { const p = start(...a); let out = ''; const end = new Promise<string>((r) => p.once('close', () => r(out))); await new Promise<void>((ok) => { p.stdout!.on('data', (d: string) => { out += d; if (/^(on|no|refused)/m.test(out)) ok(); }); p.once('close', () => ok()); }); if (/^(no|refused)/m.test(out)) throw new Mine(`test tool: ${out.trim()}`); return { end }; };
let bad = 0, h!: Hands, ctx!: ModuleContext; const said: string[] = [], status = (): Promise<Status> => h.ask('status');
/** One check. On a laptop it starts when the hands rest. When it failed and the owner's hand moved meanwhile, it counts neither way: the troubles of that run are left to pass, and it is run again, three times at most. A helper that was started again counts from nothing, so then the hand is not blamed. */
const check = async (name: string, f: () => Promise<string | void>): Promise<void> => {
  for (let turn = 1; ; turn++) {
    await sleep(300); let was: { pid: number | undefined; n: number } | undefined;
    if (home) { if ((await rest(status)) < 0) { console.log('SKIP', name, '(the mouse or keyboard did not rest for two minutes)'); tally.add(name, 'skipped', 'the mouse or keyboard did not rest for two minutes'); return; } was = { pid: h.pid, n: hand(await status()) }; }
    const t = now(); let note: string | void = undefined, err: unknown, failed = false; try { note = await f(); } catch (e) { err = e; failed = true; }
    if (!failed || err instanceof Skip) { const skip = failed ? (err as Skip).message : note?.startsWith('SKIP') ? note.replace(/^SKIP\s*/, '') : undefined; console.log(skip === undefined ? 'ok  ' : 'SKIP', name, skip !== undefined ? `(${hide(skip)})` : note ? `(${note})` : ''); tally.add(name, skip === undefined ? 'ok' : 'skipped', hide(skip ?? '')); return; }
    const moved = !!was && h.pid === was.pid && hand(await status().catch((): Status => ({}))) > was.n;
    if (moved && turn < 3) { tally.pauses++; console.log('     PAUSE: you used the mouse or keyboard during this check, so it does not count. I wait until they rest and run it again.'); await sleep(12_500); await h.ask('resume'); continue; }
    if (moved) { console.log('SKIP', name, '(the mouse or keyboard was used in each of three runs)'); tally.add(name, 'skipped', 'the mouse or keyboard was used in each of three runs'); return; }
    bad++; console.log('FAIL', name, '::', reason(err), `after ${Math.round(now() - t)} ms`); tally.add(name, 'failed', reason(err)); return;
  }
};
const app = await testApp([screenModule({ hands: (x) => { ctx = x; h = new Hands({ bin, ...(win ? { track: (p) => x.safety.track(p) } : { wrap: wine! }), log: helperLog(x.config.logsDir) }); return h; } })]), c = controlOf(ctx.services)!, log = () => { try { return fs.readFileSync(path.join(ctx.config.logsDir, LOG), 'utf8'); } catch { return ''; } };
const mine = start(...(win ? [] : ['--uia'])), owner = start('poke', 'x'); let hwnd = 0; mine.stdout!.on('data', (d: string) => { said.push(...d.split(/\r?\n/).filter(Boolean)); hwnd ||= +(/hwnd (\d+)/.exec(d)?.[1] ?? 0); });
for (const end = now() + 30_000; !hwnd && now() < end; ) await sleep(50); assert.ok(hwnd, 'practice window did not open');
/** The wheel turns in the window in front, and the drag presses the mouse where the practice window should be. On a laptop the practice window is fetched first, and when it does not come the check is skipped: nothing is turned or pressed in a window of the owner. */
const inFront = async (): Promise<boolean> => (await h.ask('windows')).front === hwnd, ours = async (act: (s: Step) => Promise<void>): Promise<void> => { if (!home || (await h.ask('status')).desktop_ok === false /* another desktop is in front: the step itself waits for ours to come back */ || (await inFront())) return; await act(front).catch(() => {}); if (!(await inFront())) throw new Skip('the practice window did not come to the front, and the wheel or the mouse would have reached a window of yours'); };
/** One piece of work, as an order of the owner gives it. */
const work = async <T>(f: (go: (s: Step) => Promise<void>, signal: AbortSignal) => Promise<T>): Promise<T> => { const run = ctx.runs.create({ origin: 'owner', ownerText: 'x' }); try { return await c.use(run, 'x', run.signal, (signal) => { const act = async (s: Step): Promise<void> => { await c.act(s, 'desktop', { run, by: 'owner', ownerText: 'x', signal }); }; return f(async (s) => { if (s.do === 'scroll') await ours(act); await act(s); }, signal); }); } finally { run.finish('done'); } };
const wheel: Step = { do: 'scroll', dy: 100 }, front: Step = { do: 'focus', windowId: String(hwnd) }, wheels = () => said.filter((s) => /^wheel/.test(s)).length;
const pauseTime = async (): Promise<number> => { await h.ask('resume'); const t = now(), p = new Promise<number>((r) => { h.once('paused', () => r(now() - t)); }); owner.stdin!.write('mouse\n'); const x = await Promise.race([p, sleep(5000).then(() => Infinity)]); await h.ask('resume'); return x; };
const at = async (): Promise<number[]> => (await h.ask('status')).cursor as number[];

console.log(`\n${win ? `Windows ${os.release()}` : 'WINE, NOT WINDOWS'}, ${os.cpus().length} cores`);
await check('starts and is heard', async () => { assert.ok(await c.start(), codes(c.status())); await work((go) => go(front)); await work((go) => go(wheel)); await sleep(200); assert.ok(wheels(), 'the practice window saw no wheel'); return `helper ${h.hello.version}`; });
for (const n of [4, 16]) await check(`window events from ${n} threads: always heard, a pause comes at once, work goes on`, () => work(async (go) => {
  await h.ask('status', { fresh: true }); const f = await trouble('flood', n, 6000), late: number[] = []; for (let i = 0; i < 3; i++) { late.push(await pauseTime()); await sleep(200); }
  const w = h.watcherPid, before = wheels(); await go(wheel); const s = await h.ask('status'), made = await f.end; await sleep(200); assert.ok(Math.max(...late) < 700, `a pause took ${late.map(Math.round).join(', ')} ms`); assert.ok(s.gap < 800, `unheard for ${s.gap} ms`); assert.equal(h.watcherPid, w); assert.ok(wheels() > before, 'no wheel'); return `longest without a beat ${s.gap} ms, slowest pause ${Math.round(Math.max(...late))} ms, ${/events \d+/.exec(made)?.[0]}`;
}));
await check('processor full: work goes on', () => work(async (go) => { await h.ask('status', { fresh: true }); const f = await trouble('busy', os.cpus().length * 2, 5000, 0); await go(wheel); await sleep(2000); await go(wheel); const s = await h.ask('status'); await f.end; return `longest without a beat ${s.gap} ms`; }));
await check('watcher frozen for 2 s: nothing moves, then it goes on with the same watcher', () => work(async (go) => {
  await go(wheel); const w = h.watcherPid!, f = await trouble('freeze', h.watcherNo, 2000), t = now(); await sleep(1000); const was = await at(), r = await h.do([{ do: 'move', x: was[0]! + 40, y: was[1]! }], { quiet: 0 }); assert.equal(r.err, 'no_watcher', codes(r)); assert.deepEqual(await at(), was, 'the pointer moved');
  await go(wheel); const ms = now() - t; await f.end; assert.equal(h.watcherPid, w); assert.ok(ms > 1500, `went on after ${ms} ms`); return `went on after ${Math.round(ms)} ms`;
}));
await check('watcher frozen while a button is held: the drag ends and the button comes up', () => work(async (go) => {
  await go(front); if (home && !(await inFront())) throw new Skip('the practice window did not come to the front, and the mouse would have been pressed in a window of yours'); const r = ((await h.ask('windows')).windows as Msg[]).find((x) => x.hwnd === hwnd)!.rect as number[], y = r[1]! + r[3]! - 40, step = { do: 'drag', from: [r[0]! + 300, y], to: [r[0]! + 600, y - 10], ms: 4000 }, k = (await h.do([step], { dry: true })).dry[0].ticket as string, n = said.length, p = h.do([{ ...step, ticket: k }]);
  for (const end = now() + 3000; !said.slice(n).some((s) => /^down/.test(s)) && now() < end; ) await sleep(5); const f = await trouble('freeze', h.watcherNo, 2500), x = await p; assert.match(String(x.fail?.err), /^(no_watcher|hook_lost)$/, codes(x)); await sleep(200); assert.ok(said.slice(n).some((s) => /^up/.test(s)), 'the button stayed down'); await f.end; await go(wheel);
}));
await check('watcher frozen for good: a new one is started, and the work goes on', () => work(async (go) => { await go(wheel); const w = h.watcherPid!, f = await trouble('freeze', h.watcherNo, 12_000), t = now(); await sleep(900); await go(wheel); const ms = now() - t; assert.notEqual(h.watcherPid, w); assert.match(log(), /watcher ended after \d+ s: it gave no sign of life/); void f.end.catch(() => {}); return `went on after ${Math.round(ms)} ms`; }));
if (win) await check('helper and watcher both frozen for 4 s, as in sleep: goes on', () => work(async (go) => { await go(wheel); const w = h.watcherPid!, p = h.pid!, a = await trouble('freeze', w, 4000), b = await trouble('freeze', p, 4000), t = now(); await sleep(900); await go(wheel); const ms = now() - t; await Promise.all([a.end, b.end]); assert.equal(h.pid, p); return `went on after ${Math.round(ms)} ms, ${h.watcherPid === w ? 'the same watcher' : 'a new watcher'}`; }));
await check('watcher ended by another program: started again, and the work goes on', () => work(async (go) => { await go(wheel); const w = h.watcherPid!; process.kill(win ? w : -w, 'SIGKILL'); const t = now(); await sleep(30); await go(wheel); assert.notEqual(h.watcherPid, w); assert.match(log().trim().split('\n').at(-1)!, /watcher ended after \d+ s: /); return `went on after ${Math.round(now() - t)} ms; log: ${log().trim().split('\n').at(-1)!.slice(25)}`; }));
await check('watcher ended after the last look and before the step: the step waits and is done, no "you took over"', () => work(async (go) => {
  await go(wheel); await sleep(300); /* the turn before must have arrived */ const real = h.do.bind(h), w = h.watcherPid!, n = wheels(), got: string[] = []; let cut = 0; h.do = async (s, m) => { if (!cut++) { process.kill(win ? w : -w, 'SIGKILL'); while (h.watcherPid === w) await sleep(1); } const r = await real(s, m); got.push(r.ok ? 'done' : `refused: ${r.err ?? r.fail?.err}`); return r; }; const t = now(); try { await go(wheel); } finally { h.do = real; } await sleep(200); assert.notEqual(h.watcherPid, w); assert.equal(wheels() - n, 1, `${wheels() - n} turns arrived; ${got.join(', ')}`); assert.equal(got.filter((x) => x === 'done').length, 1); return `done after ${Math.round(now() - t)} ms; ${got.join(', ')}`;
}));
await check('ended 7 times in a row: still comes back', () => work(async (go) => { for (let i = 0; i < 7; i++) { await h.steady(AbortSignal.timeout(30_000)); const w = h.watcherPid; assert.ok(w, `round ${i + 1}: none`); process.kill(win ? w : -w, 'SIGKILL'); await sleep(40); } const t = now(); await go(wheel); return `went on after ${Math.round(now() - t)} ms`; }));
await check('helper ended between two steps: the same work goes on', () => work(async (go) => { await go(wheel); const p = h.pid!; process.kill(win ? p : -p, 'SIGKILL'); await sleep(30); const t = now(); await go(wheel); assert.notEqual(h.pid, p); return `went on after ${Math.round(now() - t)} ms`; }));
if (win) await check('another desktop in front for 3 s, as the lock screen does: nothing moves, then it goes on', () => work(async (go) => { await go(wheel); const f = await trouble('desk', 0, 3000).catch((e: Error) => e); if (f instanceof Error) return `SKIP ${f.message}`; assert.equal((await h.ask('status')).desktop_ok, false); const n = wheels(), t = now(); let back = 0; void f.end.then(() => { back = now(); }); await go(wheel); assert.ok(back || now() - t > 2500, 'did not wait'); await sleep(200); assert.ok(wheels() > n); return `went on after ${Math.round(now() - t)} ms`; }));
mine.kill(); owner.kill(); console.log('\nscreen-helper.log\n' + hide(log())); await app.close(); if (!win) tally.notes.push('this run was under Wine, not Windows'); tally.print(); console.log(`${bad ? bad + ' FAILED' : 'ALL PASSED'}${win ? '' : ' (Wine, not Windows)'}`); process.exit(bad ? 1 : 0);
