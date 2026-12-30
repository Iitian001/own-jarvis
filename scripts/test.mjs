// "npm test [word...] [--not=word] [--part=1/4]": unit and server tests. "npm run test:e2e": tests that need a browser (files ending .e2e.ts).
// "npm run test:quick": about two minutes, a little of every part (--seconds=N for another length).
// While it runs it says which files run and how far it is. Ctrl+C stops it at any moment and still says what passed and failed so far.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pick, quick, Tally } from './test-plan.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), args = process.argv.slice(2), e2e = args.includes('--e2e'), fast = args.includes('--quick'), win = process.platform === 'win32';
const all = pick(fs.readdirSync(path.join(root, 'tests'), { recursive: true }).map(String), args);
if (!all.length) { console.error('No test files match.'); process.exit(1); }
// How long each file took the last time on this machine: the quick look leaves the slow ones to the full run.
const timesFile = path.join(os.tmpdir(), 'jarvis-test-times.json'), readTimes = () => { try { return JSON.parse(fs.readFileSync(timesFile, 'utf8')); } catch { return {}; } };
// Also as many as there is free memory for: on a laptop with 1 GB free, 11 at a time stood still for seconds and failed for no reason of their own (28 Dec 2026).
const lanes = e2e ? 2 : Math.max(2, Math.min(os.availableParallelism() - 1, Math.floor(os.freemem() / 400e6))), seconds = Number(args.find((a) => a.startsWith('--seconds='))?.slice(10)) || 120;
const files = fast ? quick(all, readTimes()[root] ?? {}, seconds, lanes) : all, tally = new Tally(files, root, !!process.env.CI), t0 = Date.now();
// tests/home.mjs gives every test file a home of its own. Here it is only asked where the real one is, and what Jarvis has made there.
globalThis[Symbol.for('jarvis.tests.look')] = true; const guard = await import(pathToFileURL(path.join(root, 'tests', 'home.mjs')).href), before = guard.listing();
const runDir = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-test-run-')), problemsFile = path.join(runDir, 'problems.txt');
const env = { ...process.env, JARVIS_KEYSTORE: process.env.JARVIS_KEYSTORE ?? 'file', JARVIS_NO_BROWSER: '1', JARVIS_TEST_REAL: JSON.stringify(guard.real), JARVIS_TEST_PROBLEMS: problemsFile }; delete env.NODE_TEST_CONTEXT;

const tty = !!process.stdout.isTTY && !process.env.CI; let shown = false, ended = false, stopped = false, child;
const wipe = () => { if (shown) { process.stdout.write('\r\x1b[2K'); shown = false; } };
const draw = () => { if (!tty || ended) return; process.stdout.write(`\r\x1b[2K${tally.line(Date.now(), t0, process.stdout.columns || 120)}`); shown = true; };
const say = (lines) => { if (!lines.length) return; wipe(); console.log(lines.join('\n')); draw(); };
const tick = setInterval(() => (tty ? draw() : say([`... ${tally.line(Date.now(), t0, 400)}`])), tty ? 1000 : 30_000);

/** All of it: the runner, every test file, and what the tests started. */
const end = (p, hard = false) => { if (!p?.pid || p.exitCode !== null) return; if (win) { spawnSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); return; } try { process.kill(-p.pid, hard ? 'SIGKILL' : 'SIGTERM'); } catch { p.kill(hard ? 'SIGKILL' : 'SIGTERM'); } };
const run = (list) => new Promise((done) => {
  const p = (child = spawn(process.execPath, ['--import', './tests/home.mjs', '--import', 'tsx', '--test', '--test-reporter=./scripts/test-progress.mjs', '--test-reporter-destination=stdout', ...(e2e ? ['--test-concurrency=2', '--test-timeout=180000'] : [`--test-timeout=${win ? 600_000 : 300_000}`]), ...list], { cwd: root, stdio: ['ignore', 'pipe', 'inherit'], env, detached: !win, windowsHide: true }));
  // After a stop the runner calls every test that was cut off a failure. They are not: nothing more is counted.
  let rest = ''; const take = (l) => { if (!l.trim() || stopped) return; let e; try { e = JSON.parse(l); } catch { /* not ours */ } if (e && typeof e === 'object' && typeof e.t === 'string') say(tally.take(e)); else say([l]); };
  p.stdout.setEncoding('utf8'); p.stdout.on('data', (d) => { const l = (rest + d).split('\n'); rest = l.pop() ?? ''; for (const x of l) take(x); });
  p.on('error', (e) => { say([`The tests could not be started: ${e.message}`]); done(1); }); p.on('close', (code) => { take(rest); done(code ?? 1); });
});
const stop = () => { if (stopped) process.exit(130); stopped = true; wipe(); console.log('\nStopping. One moment: what is known so far comes next. (Again: end at once.)'); end(child); setTimeout(() => end(child, true), 4000).unref(); setTimeout(finish, 9000).unref(); };
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) { try { process.on(s, stop); } catch { /* this system has no such signal */ } }

let code = 0, finished = false;
function finish() {
  if (finished) return; finished = true; ended = true; clearInterval(tick); wipe();
  try { tally.problems.push(...fs.readFileSync(problemsFile, 'utf8').split(/\n(?! )/).map((s) => s.trim()).filter(Boolean)); } catch { /* none: good */ }
  // What the guard cannot see: another program (Paint, a browser, the helper) that a test made write into the real Pictures or Documents.
  const after = guard.listing(); for (const [f, v] of after) if (before.get(f) !== v) tally.problems.push(`${before.has(f) ? 'Changed' : 'New'} during this run, in a real folder of the owner: ${f}\n  (If Jarvis itself was working at the same time, it is from there. If not, a test wrote it: that is a fault.)`);
  console.log(tally.summary(Date.now(), t0, { stopped, quick: fast, of: all.length }).join('\n'));
  if (code && !stopped && !tally.failed) console.log(`The test runner itself ended with code ${code}.`);
  if (stopped) console.log(`Folders of the stopped tests may be left in ${os.tmpdir()} (names that start with "jarvis-test-"). They can be deleted.`);
  try { const t = readTimes(), mine = (t[root] ??= {}); for (const f of tally.done) if (f.ms) mine[f.name] = Math.round(f.ms / 100) / 10; fs.writeFileSync(timesFile, JSON.stringify(t)); } catch { /* the next quick look plans without them */ }
  try { fs.rmSync(runDir, { recursive: true, force: true }); } catch { /* stays in the temporary folder */ }
  process.exit(stopped ? 130 : code || tally.failed ? 1 : 0);
}
console.log(fast ? `Quick look: ${files.length} of ${all.length} test files, about ${Math.round(seconds / 60) || 1} ${seconds < 90 ? 'minute' : 'minutes'}. Ctrl+C stops it and still says what is known.` : `${all.length} test ${all.length === 1 ? 'file' : 'files'}${e2e ? ' with a browser' : ''}, ${lanes} at a time. Ctrl+C stops it and still says what passed and failed so far.`);
// The quick look starts a few files at a time, so it can end on time. The full run starts all of them at once, as before.
const step = Math.max(2, lanes * 2), groups = fast ? Array.from({ length: Math.ceil(files.length / step) }, (_, i) => files.slice(i * step, (i + 1) * step)) : [files];
for (const g of groups) { if (stopped || (fast && Date.now() - t0 > seconds * 1000)) break; code = Math.max(code, await run(g)); }
if (stopped) await new Promise((r) => setTimeout(r, 300)); // the last lines of the runner
finish();
