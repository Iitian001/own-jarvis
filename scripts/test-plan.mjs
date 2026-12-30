// What "npm test" runs and how it tells about it. Nothing is started here, so tests can check every part (tests/core/runner.test.ts).
import path from 'node:path';

const norm = (f) => f.replaceAll('\\', '/');
/** The test files of a run, always in the same order. A word picks the files whose path contains it; --not=word leaves files out; --part=2/4 is the second of four shares, together they are everything; --e2e: the tests that need a browser. */
export function pick(all, args) {
  const e2e = args.includes('--e2e'), want = args.filter((a) => !a.startsWith('--')), not = args.filter((a) => a.startsWith('--not=')).map((a) => a.slice(6)), share = args.find((a) => a.startsWith('--part='))?.slice(7), [nth, of] = (/^(\d+)\/(\d+)$/.exec(share ?? '1/1') ?? []).slice(1).map(Number);
  if (!(nth >= 1 && nth <= of)) throw new Error(`--part=${share} is not a share, write for example --part=1/4.`);
  return all.filter((f) => (e2e ? /\.e2e\.ts$/ : /\.test\.ts$/).test(f)).map((f) => path.join('tests', f)).filter((f) => !want.length || want.some((w) => norm(f).includes(w))).filter((f) => !not.some((w) => norm(f).includes(w))).sort().filter((_, i) => i % of === nth - 1);
}

/** The quick look takes these parts first. */
export const FIRST = ['core', 'tools', 'screen', 'fastlane', 'attack', 'brain', 'voice', 'memory', 'skills'];
/** Seconds: a file nobody has timed on this machine yet; a file that is left to the full run; how much of the time is planned (starting and ending take the rest). */
const UNKNOWN = 6, SLOW = 25, FILL = 0.75;
/** "npm run test:quick": a little of every part instead of all of a few. In turns one file per folder, the fastest first, until about `seconds` are planned.
 *  `times`: seconds per file from earlier runs on this machine. A file that took long is left out. */
export function quick(files, times = {}, seconds = 120, lanes = 3) {
  const secs = (f) => times[norm(f)] ?? UNKNOWN, by = new Map(); for (const f of files) { if (secs(f) > SLOW) continue; const d = norm(f).split('/')[1] ?? ''; by.set(d, [...(by.get(d) ?? []), f]); }
  for (const l of by.values()) l.sort((a, b) => secs(a) - secs(b) || norm(a).localeCompare(norm(b)));
  const rank = (d) => { const i = FIRST.indexOf(d); return i < 0 ? FIRST.length : i; }, dirs = [...by.keys()].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)), out = []; let used = 0;
  for (let i = 0, any = true; any; i++) { any = false; for (const d of dirs) { const f = by.get(d)[i]; if (!f) continue; any = true; const s = secs(f) / Math.max(1, lanes); if (used + s > seconds * FILL) continue; used += s; out.push(f); } }
  return out;
}

const clock = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }, secs = (ms) => (ms < 9950 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms / 1000)} s`), many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const indent = (s, n = 12) => { const l = String(s).replace(/\s+$/, '').split('\n'); return [...l.slice(0, n), ...(l.length > n ? [`(${l.length - n} more lines)`] : [])].map((x) => `        ${x}`); };
/** Keeps count while the run goes on: what passed, what failed, what runs now. So a run that is stopped can still say all it knows. */
export class Tally {
  /** `each`: also one line per test (the build server keeps them). */
  constructor(files, root = process.cwd(), each = false) { this.root = root; this.each = each; this.files = new Map(); for (const f of files) this.of(path.resolve(root, f)); this.problems = []; }
  /** `shared`: no test file of this run, but a file whose tests several test files run (Node reports a test under the file it is written in). It is counted, and never waited for. */
  of(file, shared = false) { const name = norm(path.relative(this.root, file)); let f = this.files.get(name); if (!f) this.files.set(name, (f = { name, state: shared ? 'shared' : 'waiting', ok: 0, bad: 0, skip: 0, fails: [], said: '', t0: 0, ms: 0 })); return f; }
  /** The test files of this run. */
  get planned() { return this.all.filter((f) => f.state !== 'shared'); }
  get all() { return [...this.files.values()]; }
  get done() { return this.all.filter((f) => f.state === 'passed' || f.state === 'failed'); }
  get running() { return this.all.filter((f) => f.state === 'running'); }
  get failed() { return this.all.some((f) => f.state === 'failed' || f.bad > 0) || this.problems.length > 0; }
  /** Finished files whose tests Node has not reported yet (it does that in the order of the files). */
  get uncounted() { return this.done.filter((f) => !f.counted && !(f.ok + f.bad + f.skip)); }
  /** Over the test files only: Node counts a test of a shared file once more in the test file that ran it. */
  sum(k) { return this.planned.reduce((n, f) => n + f[k], 0); }
  /** One step from scripts/test-progress.mjs. Gives back the lines to show for it. */
  take(e, now = Date.now()) {
    if (!e || typeof e.file !== 'string' || !e.file) return []; const f = this.of(e.file, e.t !== 'start' && e.t !== 'done'), out = [];
    if (e.t === 'start') { f.state = 'running'; f.t0 = now; }
    else if (e.t === 'said') f.said = (f.said + e.text).slice(-6000);
    else if (e.t === 'test') {
      if (f.state === 'waiting') { f.state = 'running'; f.t0 = now; }
      if (e.skip) f.skip++; else if (e.ok) f.ok++; else { f.bad++; f.fails.push(e.name); out.push(`FAIL  ${f.name} > ${e.name}`, ...(e.why ? indent(e.why) : [])); }
      if (this.each && (e.ok || e.skip)) out.push(`  ${e.skip ? 'skip' : 'ok  '}  ${e.name} (${e.ms} ms)`);
    }
    else if (e.t === 'counts' && e.counts) { f.counted = true; f.ok = e.counts.passed ?? f.ok; f.skip = (e.counts.skipped ?? 0) + (e.counts.todo ?? 0); f.bad = Math.max(f.bad, (e.counts.failed ?? 0) + (e.counts.cancelled ?? 0)); }
    else if (e.t === 'done') {
      if (f.state === 'passed' || f.state === 'failed') return []; f.ms = f.t0 ? now - f.t0 : 0; f.state = e.ok && !f.bad ? 'passed' : 'failed';
      // The file itself went wrong although its tests passed: it crashed at its end, or the guard of tests/home.mjs spoke.
      if (f.state === 'failed' && !e.tests && !f.bad) { f.whole = true; f.fails.push('(the file as a whole)'); if (e.why) out.push(`FAIL  ${f.name}`, ...indent(e.why, 6)); }
      const n = f.ok + f.bad + f.skip; out.push(`${f.state === 'passed' ? 'ok  ' : 'FAIL'}  ${f.name}  ${n ? `${many(n, 'test')}${f.bad ? `, ${f.bad} failed` : ''}${f.skip ? `, ${f.skip} skipped` : ''}, ` : ''}${secs(f.ms)}  [${this.done.length}/${this.planned.length}]${f.state === 'failed' && !f.fails.length ? '  (which tests: comes when the files before it are through)' : ''}`);
    }
    // What a failed file wrote, once: often the reason is there.
    if (f.state === 'failed' && f.said.trim() && !f.told && (e.t === 'done' || e.t === 'counts')) { f.told = true; out.push(`      what ${f.name} wrote:`, ...indent(f.said.trim().split('\n').slice(-40).join('\n'), 40)); }
    return out;
  }
  /** One line about now, for a screen that is `width` letters wide. */
  line(now, t0, width = 120) {
    const run = this.running.map((f) => `${f.name.replace(/^tests\//, '')} ${Math.round((now - f.t0) / 1000)}s`), bad = this.all.filter((f) => f.state === 'failed').length, s = `[${this.done.length}/${this.planned.length} files, ${bad} failed] ${clock(now - t0)} | now: ${run.join(', ') || (this.done.length < this.planned.length ? 'starting' : 'done')}`;
    return s.length > width - 1 ? `${s.slice(0, Math.max(10, width - 4))}...` : s;
  }
  /** What is known at the end, or at the moment the run was stopped. */
  summary(now, t0, o = {}) {
    const done = this.done, bad = this.all.filter((f) => f.bad > 0 || f.state === 'failed'), run = this.running, wait = this.all.filter((f) => f.state === 'waiting'), list = (l) => [...l.slice(0, 12).map((f) => `  ${f.name}`), ...(l.length > 12 ? [`  and ${l.length - 12} more`] : [])];
    const out = ['', o.stopped ? `Stopped after ${clock(now - t0)}. This is what is known so far.` : `${o.quick ? 'Quick look' : 'Test run'} finished in ${clock(now - t0)}.`];
    out.push(`Files: ${done.length} of ${this.planned.length} finished, ${done.filter((f) => f.state === 'passed').length} passed, ${done.filter((f) => f.state === 'failed').length} failed.${run.length || wait.length ? ` Not finished: ${run.length} that ran, ${wait.length} that had not started.` : ''}`);
    const dark = this.uncounted.length; out.push(`Tests: ${this.sum('ok')} passed, ${this.sum('bad')} failed, ${this.sum('skip')} skipped.${dark ? ` Without the tests of ${many(dark, 'finished file')}: their file passed or failed as said, the single tests were not reported yet.` : ''}`);
    if (bad.length) { out.push('Failed:'); for (const f of bad) for (const n of f.fails.length ? f.fails : [`(which tests was not reported yet. Run it alone: npm test ${f.name})`]) out.push(`  ${f.name} > ${n}`); }
    if (run.length) out.push('Was running when it stopped (no result):', ...list(run)); if (wait.length) out.push(o.quick && !o.stopped ? 'Left out, the time for a quick look was used up:' : 'Had not started:', ...list(wait));
    if (this.problems.length) out.push('', 'TESTS MUST NOT TOUCH THE REAL HOME OR A CLOSED DATABASE. This run did:', ...this.problems.flatMap((p) => indent(p, 12).map((l) => l.slice(6))));
    if (o.quick && !o.stopped) out.push(`This was the quick look: ${this.planned.length} of ${o.of} files. "npm test" runs all of them.`);
    out.push(this.failed ? 'RESULT: FAILED' : o.stopped || run.length || wait.length ? 'RESULT: nothing failed in the part that ran' : 'RESULT: all passed');
    return out;
  }
}
