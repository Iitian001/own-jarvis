import { fork, type ChildProcess } from 'node:child_process';
import { FakeOwner, keycode, pointer } from '../src/x11.ts';
const S = (n: number) => new Promise(r => setTimeout(r, n)), url = (f: string) => new URL(f, import.meta.url).pathname, owner = new FakeOwner();
let bad = 0; const ok = (n: string, c: boolean, x = '') => { console.log(c ? 'PASS' : 'FAIL', n, x); if (!c) bad++; };
const med = (a: number[]) => { a.sort((x, y) => x - y); return `p50 ${a[a.length >> 1]!.toFixed(1)} max ${a.at(-1)!.toFixed(1)} ms (n=${a.length})`; };
const ESC = keycode(0xff1b), CT = keycode(0xffe3), AL = keycode(0xffe9), SH = keycode(0xffe1);
/** wires hands <-> guard the way the real server would */
async function rig(job: string) { const hands = fork(url('hands-child.ts'), [job], { stdio: ['ignore', 'pipe', 'pipe', 'ipc'] }), msgs: any[] = [];
  const next = (from: ChildProcess, t: string, ms = 1500) => new Promise<any>((res, rej) => { const k = setTimeout(() => rej(new Error('timeout ' + t)), ms); from.on('message', function g(m: any) { if (m.type === t) { clearTimeout(k); from.off('message', g); res(m); } }); });
  const up = await next(hands, 'up', 8000), guardPid = up.guard as number; hands.on('message', (m: any) => msgs.push(m));
  hands.stdout!.on('data', d => { for (const l of String(d).split('\n')) if (l.startsWith('{')) msgs.push(JSON.parse(l)); }); hands.stderr!.pipe(process.stderr);
  const exit = new Promise<string>(r => hands.on('exit', (c, s) => r(String(s ?? c)))), ask = async () => { hands.send({ type: 'n' }); return (await next(hands, 'n')); };
  return { hands, guardPid, msgs, next, exit, ask, end: async () => { hands.kill('SIGKILL'); await S(120); } }; }

{ const r = await rig('move'), before = await r.ask(); await S(3000); const a = await r.ask(); ok('own movement never pauses itself', !r.msgs.some(m => m.type === 'paused') && a.n > before.n + 500, `${a.n - before.n} own moves in 3 s, false alarms ${r.msgs.filter(m => m.type === 'paused').length}`);
  const lat: number[] = []; let moved = 0;
  for (let i = 0; i < 40; i++) { const p = r.next(r.hands, 'paused'); const t = performance.now(); owner.nudge(1, 0); const m = await p; lat.push(performance.now() - t); await S(15); const x = await r.ask(); moved += x.n - m.n; if (x.state !== 'paused') moved = 1e9; r.hands.send({ type: 'resume' }); await S(60); }
  ok('1-pixel owner move pauses', moved <= 40, `${med(lat)}; actions after pause, all 40 runs: ${moved}`);
  const p0 = r.next(r.hands, 'paused'); owner.nudge(); await p0; const q = pointer(); await S(500); const q2 = pointer(); ok('stays paused, pointer is the owner\'s', q.x === q2.x && q.y === q2.y); await r.end(); }
{ const r = await rig('type'); await S(800); ok('own typing never pauses itself', !r.msgs.some(m => m.type === 'paused')); const lat: number[] = [];
  for (let i = 0; i < 20; i++) { const p = r.next(r.hands, 'paused'), t = performance.now(); owner.tap(SH); await p; lat.push(performance.now() - t); r.hands.send({ type: 'resume' }); await S(60); } ok('owner key press pauses typing', true, med(lat)); await r.end(); }
{ const lat: number[] = []; for (let i = 0; i < 10; i++) { const r = await rig('type'); await S(150); const p = r.next(r.hands, 'stopped'); owner.tap(ESC); await S(120); const t = performance.now(); owner.tap(ESC); await p; lat.push(performance.now() - t); await S(200);
    if (i === 9) { r.hands.send({ type: 'resume' }); await S(50); const a = await r.ask(); await S(100); const b = await r.ask(); ok('stop cannot be resumed', a.state === 'stopped' && a.n === b.n); ok('no needless kill after answered stop', !r.msgs.some(m => m.type === 'killed')); } await r.end(); } ok('Esc twice stops', true, med(lat)); }
{ const r = await rig('move'); owner.tap(ESC); await S(700); owner.tap(ESC); await S(100); ok('two slow Escs only pause', !r.msgs.some(m => m.type === 'stopped') && (await r.ask()).state === 'paused'); 
  await S(700); for (let i = 0; i < 6; i++) owner.key(ESC, true); owner.key(ESC, false); await S(700); ok('held Esc is not a double Esc', !r.msgs.some(m => m.type === 'stopped')); await r.end(); }
{ const r = await rig('drag'); await S(700); ok('drag is holding the button', !!(pointer().mask & 0x100)); const p = r.next(r.hands, 'paused'); owner.nudge(); await p; await S(20); ok('pause in mid-drag lets go of the button', !(pointer().mask & 0x100)); await r.end(); }
for (const how of ['chord', 'server button', 'signal', 'esc-esc while frozen'] as const) { const lat: number[] = []; let rel = '', gone = true, last: any;
  for (let i = 0; i < 5; i++) { const r = await rig('freeze'); await S(150); if (!(pointer().mask & 0x101)) gone = false; const t = performance.now();
    if (how === 'chord') { for (const k of [CT, AL, SH]) owner.key(k, true); owner.key(ESC, true); }
    if (how === 'server button') r.hands.kill('SIGKILL'); if (how === 'signal') process.kill(r.guardPid, 'SIGUSR2'); if (how.startsWith('esc')) { owner.tap(ESC); owner.tap(ESC); }
    const sig = await r.exit; lat.push(performance.now() - t); if (how === 'chord') for (const k of [ESC, SH, AL, CT]) owner.key(k, false);
    await S(120); last = r.msgs.find(m => m.type === 'killed'); rel = JSON.stringify(last?.released); if (sig !== 'SIGKILL' || (pointer().mask & 0x101)) gone = false; await S(20); }
  ok(`kill frozen hands by ${how}`, gone, `${med(lat)}; let go of ${rel}; why "${last?.why}"`); }
{ const r = await rig('move'), p = r.next(r.hands, 'stopped'), t = performance.now(); process.kill(r.guardPid, 'SIGKILL'); const m = await p; ok('guard killed -> hands stop', true, `${(performance.now() - t).toFixed(1)} ms, "${m.why}"`); await r.end(); }
{ const r = await rig('move'), p = r.next(r.hands, 'stopped', 3000), t = performance.now(); process.kill(r.guardPid, 'SIGSTOP'); const m = await p; ok('guard frozen -> hands stop', true, `${(performance.now() - t).toFixed(0)} ms, "${m.why}"`); process.kill(r.guardPid, 'SIGKILL'); await r.end(); }
console.log(bad ? `${bad} FAILED` : 'ALL PASSED'); process.kill(process.pid, 'SIGKILL');
