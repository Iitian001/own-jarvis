// From the repo root: node --import tsx tests/windows/watch-gaps.ts
// Measures how long the watcher for the owner's mouse and keyboard goes unheard under heavy load, and how late a pause arrives then. It only measures; hands-watch.ts checks.
import '../home.mjs'; // first: a home in the temporary folder for this test, and the guard in front of the owner's real one
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Hands, type Msg } from '../../server/screen/hands.ts';
import { announce, hand, hide, lastWords, rest, type Status, Tally } from './lib/laptop.ts';

const win = process.platform === 'win32', wine = process.env.JARVIS_WINE ?? 'wine', bin = path.join(import.meta.dirname, '../../native/bin'), exe = path.join(bin, 'testapp.exe');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)), now = () => performance.now(), start = (a: string[]): ChildProcess => (win ? spawn(exe, a, { stdio: ['pipe', 'pipe', 'ignore'] }) : spawn(wine, [exe, ...a], { stdio: ['pipe', 'pipe', 'ignore'] }));
announce('watch-gaps.ts', { about: 'three minutes', does: 'I measure how long the watcher for your mouse and keyboard goes unheard under load. For that the pointer moves a few pixels to and fro, the processor is filled, a browser window of my own with an empty profile opens two pages, and once the screen shows another, empty desktop for 3 seconds. None of your windows is touched.' });
// On the owner's own laptop (no CI): a real hand would be measured as load, so a measurement during which it moved is made again, and the browsers and folders of the test are gone at the end. tests/windows/lib/laptop.ts holds the rules.
const home = win && !process.env.CI, tally = new Tally('watch-gaps.ts', 'measured'), pids = new Set<number>(), dirs = new Set<string>();
/** Ends what this script started, by process id, and takes its empty browser profiles away, also when it breaks or is stopped. */
const tidy = async (): Promise<void> => { try { h.close(); owner.kill(); } catch { /* not started yet */ } for (const pid of pids) spawn('taskkill', ['/PID', String(pid), '/T', '/F'], { stdio: 'ignore' }); if (dirs.size) await sleep(1500); for (const d of dirs) { await fs.promises.rm(d, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 }).catch(() => {}); if (home && fs.existsSync(d)) tally.left.push(`An empty browser profile of the test could not be removed: ${hide(d)}. Delete it.`); } pids.clear(); dirs.clear(); };
lastWords(tally, tidy, 12_000);
const h = new Hands({ bin, ...(win ? {} : { wrap: wine }) }), status = (): Promise<Status> => h.ask('status'); await h.ensure(); await h.ask('task', { on: true }); await h.ask('watch', { on: true });
if (home && (await rest(status)) < 0) { tally.add('start', 'skipped', 'the mouse or keyboard did not rest for two minutes, so nothing was measured'); h.close(); tally.print(); process.exit(0); }
const ev: { ev: string; at: number }[] = []; h.on('event', (e: Msg) => ev.push({ ev: e.ev as string, at: now() })); const owner = start(['poke', 'x']), cores = os.cpus().length;
console.log(`${win ? `Windows ${os.release()}` : 'WINE, NOT WINDOWS'}, ${cores} cores, helper ${h.hello.version}`);
const edge = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].filter((f) => fs.existsSync(f));

async function measure(name: string, load: () => (() => void) | Promise<() => void>, ms = 9000): Promise<void> {
 for (let turn = 1; ; turn++) {
  const was = home ? hand(await status()) : 0;
  await h.ask('resume'); await sleep(400); await h.ask('status', { fresh: true }); const over = await load(), t0 = now(); let blind = 0, asks = 0, longest = 0, from = 0, gap = 0, poke = now() + 1000, next = now(); const late: number[] = [], moves: number[] = [], why = new Map<string, number>(); let sent = 0;
  while (now() - t0 < ms) {
    const s = await h.ask('status', {}, 5000); asks++; gap = Math.max(gap, s.gap ?? 0); if (!s.watched) { blind++; from ||= now(); longest = Math.max(longest, now() - from); } else from = 0;
    if (sent && s.paused) { const e = ev.findLast((x) => x.ev === 'paused' && x.at >= sent); late.push((e?.at ?? now()) - sent); sent = 0; await sleep(200); await h.ask('resume'); }
    else if (!sent && now() > next) { next = now() + 250; const a = now(), c = (await h.ask('status')).cursor as number[], r = await h.do([{ do: 'move', x: c[0]! + (moves.length % 2 ? -7 : 7), y: c[1]! }], { quiet: 0 }); if (r.ok) moves.push(now() - a); else { const k = String(r.fail?.err ?? r.err); why.set(k, (why.get(k) ?? 0) + 1); } }
    if (!sent && now() > poke) { poke = now() + 1500; sent = now(); owner.stdin!.write('mouse\n'); }
    if (sent && now() - sent > 5000) { late.push(Infinity); sent = 0; }
    await sleep(5);
  }
  over(); const f = (a: number[]) => (a.length ? `${Math.round(Math.max(...a))}` : '-');
  const moved = home && hand(await status().catch((): Status => ({}))) > was, line = `${name.padEnd(44)} longest without a beat ${String(gap).padStart(6)} ms | not watched ${blind} of ${asks} looks, at most ${Math.round(longest)} ms | pause arrives after at most ${f(late)} ms (${late.length}) | ${moves.length} moves, slowest ${f(moves)} ms${why.size ? ` | refused: ${[...why].map(([k, n]) => `${k} ${n}`).join(', ')}` : ''}`;
  if (!moved) { tally.add(name, 'ok'); console.log(line); return; }
  tally.pauses++; console.log(`${line}\n     PAUSE: you used the mouse or keyboard during this measurement, so the line above does not count: a real hand is load too.${turn < 3 ? ' I wait until they rest and measure again.' : ''}`);
  if (turn >= 3) { tally.add(name, 'skipped', 'the mouse or keyboard was used in each of three runs'); return; } await rest(status);
 }
}
const app = (...a: (string | number)[]) => (): (() => void) => { const p = start(a.map(String)); let out = ''; p.stdout!.setEncoding('utf8').on('data', (d: string) => { out += d; }); return () => { p.kill(); const n = /events (\d+)/.exec(out)?.[1]; if (n) console.log(`   ${n} window events were made`); }; };
await measure('nothing going on', () => () => {});
for (const n of [1, 4, 16]) await measure(`window events from ${n} threads`, app('flood', n, 8000));
await measure('processor full (2 per core)', app('busy', cores * 2, 9500, 0));
await measure('processor full, above normal', app('busy', cores * 2, 9500, 1));
await measure('processor full and window events', () => { const a = app('busy', cores * 2, 9500, 1)(), b = app('flood', 4, 8000)(); return () => { a(); b(); }; });
if (win) for (const b of edge) for (const url of ['https://www.youtube.com/results?search_query=music', 'https://www.msn.com']) await measure(`${path.basename(b)} opens ${new URL(url).host}`, () => { const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gap-')), p = spawn(b, [`--user-data-dir=${dir}`, '--no-first-run', '--no-default-browser-check', '--force-renderer-accessibility', '--new-window', url], { stdio: 'ignore' }); dirs.add(dir); if (p.pid) pids.add(p.pid); return () => { spawn('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore' }); if (p.pid) pids.delete(p.pid); /* ended once: Windows gives a number of a gone process to a new one */ setTimeout(() => void fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 8, retryDelay: 300 }).then(() => dirs.delete(dir), () => {}), 2000); }; }, 15_000);
await measure('watcher frozen for 3 s', app('freeze', h.watcherPid ?? 0, 3000), 6000);
await measure('another desktop in front for 3 s', app('desk', 0, 3000), 6000);
await measure('watcher ended', () => { process.kill(h.watcherPid!, 'SIGKILL'); return () => {}; }, 4000);
owner.stdin!.end(); await tidy(); tally.notes.push('this script only measures: the numbers are in the lines above, and hands-watch.ts checks them'); tally.print(); setTimeout(() => process.exit(0), 300);
