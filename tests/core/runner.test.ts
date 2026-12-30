/** "npm test" on the owner's laptop: the full run covers what it always covered, the quick look fits its time, and a run that is stopped still says what passed and failed so far. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const ROOT = path.resolve(import.meta.dirname, '../..'), unix = (f: string) => f.replaceAll('\\', '/');
type Step = { t: string; file: string; name?: string; ok?: boolean; skip?: boolean; ms?: number; why?: string; text?: string; counts?: Record<string, number>; tests?: boolean };
type Tally = { take(e: Step, now?: number): string[]; line(now: number, t0: number, width?: number): string; summary(now: number, t0: number, o?: { stopped?: boolean; quick?: boolean; of?: number }): string[]; failed: boolean; problems: string[] };
const plan = (await import('../../scripts/test-plan.mjs' as string)) as { pick(all: string[], args: string[]): string[]; quick(files: string[], times?: Record<string, number>, seconds?: number, lanes?: number): string[]; FIRST: string[]; Tally: new (files: string[], root?: string, each?: boolean) => Tally };
const { default: progress } = (await import('../../scripts/test-progress.mjs' as string)) as { default: (s: AsyncIterable<unknown> | unknown[]) => AsyncGenerator<string> };
const all = (fs.readdirSync(path.join(ROOT, 'tests'), { recursive: true }) as string[]).map(String);

test('the full run covers every test file, exactly as before', () => {
  const unit = plan.pick(all, []), same = all.filter((f) => f.endsWith('.test.ts')).map((f) => path.join('tests', f)).sort(); assert.deepEqual(unit, same); assert.ok(unit.length > 100, String(unit.length)); assert.ok(unit.some((f) => unix(f) === 'tests/core/runner.test.ts'));
  const e2e = plan.pick(all, ['--e2e']); assert.deepEqual(e2e, all.filter((f) => f.endsWith('.e2e.ts')).map((f) => path.join('tests', f)).sort()); assert.ok(e2e.length > 10); assert.ok(!unit.some((f) => e2e.includes(f)));
  const core = plan.pick(all, ['tests/core/', 'poster']); assert.ok(core.length > 5 && core.every((f) => /tests\/(core\/|poster)/.test(unix(f)))); assert.deepEqual(plan.pick(all, ['--not=tests/core/', '--not=poster']), unit.filter((f) => !core.includes(f))); assert.deepEqual(plan.pick(all, ['no such file anywhere']), []);
  assert.deepEqual(plan.pick(all, ['--quick']), unit, 'the quick look chooses among the same files'); assert.deepEqual(plan.pick(all, ['--seconds=30']), unit);
  const scripts = (JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')) as { scripts: Record<string, string> }).scripts; assert.equal(scripts.test, 'node scripts/test.mjs'); assert.equal(scripts['test:e2e'], 'node scripts/test.mjs --e2e'); assert.equal(scripts['test:quick'], 'node scripts/test.mjs --quick');
});

test('the quick look: a little of every part, the most important first, slow files left to the full run, and it fits its time', () => {
  const unit = plan.pick(all, []), dir = (f: string) => unix(f).split('/')[1]!, dirs = [...new Set(unit.map(dir))];
  const cold = plan.quick(unit, {}, 120, 3); assert.ok(cold.length >= dirs.length && cold.length < unit.length, `${cold.length} of ${unit.length}`); assert.deepEqual(new Set(cold.map(dir)), new Set(dirs), 'one of every part at least'); assert.deepEqual(cold.slice(0, 4).map(dir), plan.FIRST.slice(0, 4)); assert.deepEqual(plan.quick(unit, {}, 120, 3), cold, 'the same every time');
  assert.equal(new Set(cold).size, cold.length); assert.ok(cold.every((f) => unit.includes(f)));
  // With the times of this machine: nothing slow, the fastest of each part first, and the sum fits.
  const times = Object.fromEntries(unit.map((f, i) => [unix(f), i % 7 === 0 ? 90 : 1 + (i % 5)])), warm = plan.quick(unit, times, 120, 3), sum = warm.reduce((n, f) => n + times[unix(f)]!, 0);
  assert.ok(warm.length > 20, String(warm.length)); assert.ok(warm.every((f) => times[unix(f)]! <= 25)); assert.ok(sum / 3 <= 120, `${sum} seconds on 3 lanes`); assert.ok(plan.quick(unit, times, 30, 3).length < warm.length); assert.ok(plan.quick(unit, times, 120, 1).length < warm.length);
  const core = unit.filter((f) => dir(f) === 'core' && times[unix(f)]! <= 25).sort((a, b) => times[unix(a)]! - times[unix(b)]! || unix(a).localeCompare(unix(b))); assert.equal(warm[0], core[0]);
});

test('what the runner says is counted as it happens, so a run that is stopped still knows what passed and failed', () => {
  const t = new plan.Tally(['tests/a.test.ts', 'tests/b.test.ts', 'tests/c.test.ts', 'tests/d.test.ts'], ROOT), at = (f: string) => path.join(ROOT, 'tests', f);
  assert.deepEqual(t.take({ t: 'start', file: at('a.test.ts') }, 1000), []); t.take({ t: 'start', file: at('b.test.ts') }, 1500); assert.match(t.line(4000, 0, 200), /^\[0\/4 files, 0 failed\] 0:04 \| now: a\.test\.ts 3s, b\.test\.ts 3s$/); assert.ok(t.line(4000, 0, 40).length <= 40);
  assert.deepEqual(t.take({ t: 'test', file: at('a.test.ts'), name: 'one', ok: true, ms: 5 }, 2000), []); t.take({ t: 'test', file: at('a.test.ts'), name: 'later', ok: true, skip: true, ms: 0 }, 2000);
  const bad = t.take({ t: 'test', file: at('a.test.ts'), name: 'two', ok: false, ms: 7, why: 'AssertionError: 1 !== 2\n    at x' }, 2100); assert.equal(bad[0], 'FAIL  tests/a.test.ts > two'); assert.match(bad[1]!, /^ {8}AssertionError: 1 !== 2$/);
  t.take({ t: 'said', file: at('a.test.ts'), text: 'a line on stderr\n' }, 2200); t.take({ t: 'counts', file: at('a.test.ts'), counts: { passed: 1, failed: 1, skipped: 1, cancelled: 0, todo: 0 } }, 2300);
  const done = t.take({ t: 'done', file: at('a.test.ts'), ok: false, tests: true }, 3000); assert.ok(done.some((l) => l.includes('a line on stderr'))); assert.equal(done[0], 'FAIL  tests/a.test.ts  3 tests, 1 failed, 1 skipped, 2.0 s  [1/4]'); assert.deepEqual(t.take({ t: 'done', file: at('a.test.ts'), ok: false }, 3000), [], 'said once');
  t.take({ t: 'test', file: at('b.test.ts'), name: 'fine', ok: true, ms: 1 }, 3000); assert.match(t.line(4000, 0, 200), /^\[1\/4 files, 1 failed\] 0:04 \| now: b\.test\.ts 3s$/);
  // Stopped here: b was running, c and d had not started.
  const s = t.summary(65_000, 0, { stopped: true }).join('\n'); assert.match(s, /Stopped after 1:05\./); assert.match(s, /Files: 1 of 4 finished, 0 passed, 1 failed\. Not finished: 1 that ran, 2 that had not started\./); assert.match(s, /Tests: 2 passed, 1 failed, 1 skipped\./);
  assert.match(s, /Failed:\n {2}tests\/a\.test\.ts > two\n/); assert.match(s, /Was running when it stopped \(no result\):\n {2}tests\/b\.test\.ts\n/); assert.match(s, /Had not started:\n {2}tests\/c\.test\.ts\n {2}tests\/d\.test\.ts\n/); assert.match(s, /RESULT: FAILED$/); assert.equal(t.failed, true);

  // Node reports the tests of a file only when the files before it are through. A file that ended earlier is known as passed or failed at once, its tests follow.
  const w = new plan.Tally(['tests/a.test.ts', 'tests/b.test.ts'], ROOT); w.take({ t: 'start', file: at('a.test.ts') }, 100); w.take({ t: 'start', file: at('b.test.ts') }, 100);
  assert.deepEqual(w.take({ t: 'done', file: at('b.test.ts'), ok: false, tests: true }, 600), ['FAIL  tests/b.test.ts  0.5 s  [1/2]  (which tests: comes when the files before it are through)']); assert.match(w.line(700, 100, 200), /^\[1\/2 files, 1 failed\] 0:01 \| now: a\.test\.ts 1s$/);
  const early = w.summary(1100, 100, { stopped: true }).join('\n'); assert.match(early, /Files: 1 of 2 finished, 0 passed, 1 failed\./); assert.match(early, /Without the tests of 1 finished file/); assert.match(early, /tests\/b\.test\.ts > \(which tests was not reported yet\. Run it alone: npm test tests\/b\.test\.ts\)/); assert.match(early, /RESULT: FAILED$/);
  assert.equal(w.take({ t: 'test', file: at('b.test.ts'), name: 'late news', ok: false, ms: 3, why: 'boom' }, 1200)[0], 'FAIL  tests/b.test.ts > late news'); w.take({ t: 'counts', file: at('b.test.ts'), counts: { passed: 2, failed: 1 } }, 1200); assert.match(w.summary(1300, 100).join('\n'), /Tests: 2 passed, 1 failed, 0 skipped\.\nFailed:\n {2}tests\/b\.test\.ts > late news\n/);
  // A file whose tests all pass but which crashes at its very end, as on the laptop: that is a failure, with the reason.
  const u = new plan.Tally(['tests/a.test.ts', 'tests/b.test.ts'], ROOT, true); u.take({ t: 'start', file: at('a.test.ts') }, 100); assert.deepEqual(u.take({ t: 'test', file: at('a.test.ts'), name: 'one', ok: true, ms: 5 }, 110), ['  ok    one (5 ms)'], 'the build server keeps one line per test');
  const end = u.take({ t: 'done', file: at('a.test.ts'), ok: false, why: 'test failed\nexitCode: 1' }, 1000); assert.equal(end[0], 'FAIL  tests/a.test.ts'); assert.match(end.at(-1)!, /^FAIL {2}tests\/a\.test\.ts {2}1 test, 0\.9 s {2}\[1\/2\]$/); assert.equal(u.failed, true);
  u.take({ t: 'start', file: at('b.test.ts') }, 100); u.take({ t: 'done', file: at('b.test.ts'), ok: true }, 150); assert.match(u.summary(1000, 0).join('\n'), /Failed:\n {2}tests\/a\.test\.ts > \(the file as a whole\)\n/);
  // All well. And a write into the real home, or a database used after its close, turns a green run red.
  const v = new plan.Tally(['tests/a.test.ts'], ROOT); v.take({ t: 'start', file: at('a.test.ts') }, 100); v.take({ t: 'test', file: at('a.test.ts'), name: 'one', ok: true, ms: 5 }, 110); assert.deepEqual(v.take({ t: 'done', file: at('a.test.ts'), ok: true }, 12_400), ['ok    tests/a.test.ts  1 test, 12 s  [1/1]']);
  assert.match(v.summary(1000, 0).join('\n'), /Files: 1 of 1 finished, 1 passed, 0 failed\.\nTests: 1 passed, 0 failed, 0 skipped\.\nRESULT: all passed$/); assert.equal(v.failed, false);
  assert.match(v.summary(1000, 0, { quick: true, of: 9 }).join('\n'), /Quick look finished in 0:01\.[\s\S]*This was the quick look: 1 of 9 files\. "npm test" runs all of them\.\nRESULT: all passed$/);
  v.problems.push('A test tried to change the owner\'s real folders: writeFileSync "x"'); assert.equal(v.failed, true); assert.match(v.summary(1000, 0).join('\n'), /TESTS MUST NOT TOUCH THE REAL HOME[\s\S]*A test tried to change[\s\S]*RESULT: FAILED$/);  // Tests that several test files share are written in a file of their own (tests/attack/web-chats.ts), and Node reports them under that file. It is no test file of the run: it is counted, never waited for, and a failure in it is still a failure.
  const h = new plan.Tally(['tests/a.test.ts'], ROOT); h.take({ t: 'start', file: at('a.test.ts') }, 100); assert.deepEqual(h.take({ t: 'test', file: at('shared.ts'), name: 'from the shared file', ok: true, ms: 5 }, 110), []); assert.match(h.line(200, 0, 200), /^\[0\/1 files, 0 failed\] 0:00 \| now: a\.test\.ts 0s$/);
  h.take({ t: 'counts', file: at('a.test.ts'), counts: { passed: 1 } }, 1000); assert.deepEqual(h.take({ t: 'done', file: at('a.test.ts'), ok: true }, 1100), ['ok    tests/a.test.ts  1 test, 1.0 s  [1/1]']); assert.match(h.summary(2000, 0).join('\n'), /Files: 1 of 1 finished, 1 passed, 0 failed\.\nTests: 1 passed, 0 failed, 0 skipped\.\nRESULT: all passed$/);
  assert.equal(h.take({ t: 'test', file: at('shared.ts'), name: 'breaks', ok: false, ms: 5, why: 'boom' }, 1200)[0], 'FAIL  tests/shared.ts > breaks'); assert.match(h.summary(2000, 0).join('\n'), /Failed:\n {2}tests\/shared\.ts > breaks\nRESULT: FAILED$/);
});

test('the reporter passes on what the test runner of Node says, at once', async () => {
  const file = path.join(ROOT, 'tests', 'a.test.ts'), err = Object.assign(new Error('test failed'), { failureType: 'testCodeFailure', cause: new Error('1 !== 2') }), sub = Object.assign(new Error('1 subtest failed'), { failureType: 'subtestsFailed' });
  const out: Step[] = []; for await (const l of progress([
    { type: 'test:enqueue', data: { name: 'tests/a.test.ts', file, nesting: 0 } }, { type: 'test:dequeue', data: { name: path.relative(process.cwd(), file), file, nesting: 0 } }, { type: 'test:dequeue', data: { name: 'one', file, nesting: 0 } },
    { type: 'test:complete', data: { name: 'one', file, nesting: 0, details: { passed: true, duration_ms: 4.6, type: 'test' } } }, { type: 'test:complete', data: { name: 'two', file, nesting: 1, details: { passed: false, duration_ms: 1, error: err } } },
    { type: 'test:complete', data: { name: 'group', file, nesting: 0, details: { passed: false, duration_ms: 1, type: 'suite', error: sub } } }, { type: 'test:complete', data: { name: 'not yet', file, nesting: 0, skip: 'later', details: { passed: true, duration_ms: 0 } } },
    { type: 'test:pass', data: { name: 'one', file, nesting: 0, details: { duration_ms: 4.6 } } }, { type: 'test:stderr', data: { file, message: 'said\n' } }, { type: 'test:summary', data: { file, counts: { passed: 1, failed: 1 }, success: false } },
    { type: 'test:complete', data: { name: path.relative(process.cwd(), file), file, nesting: 0, details: { passed: false, duration_ms: 9, error: sub } } }, { type: 'test:summary', data: { counts: { passed: 1, failed: 1 }, success: false } },
  ])) out.push(JSON.parse(l) as Step);
  assert.deepEqual(out.map((e) => e.t), ['start', 'test', 'test', 'test', 'said', 'counts', 'done', 'end']); assert.deepEqual(out[1], { t: 'test', file, name: 'one', ok: true, skip: false, ms: 5 }); assert.equal(out[2]!.ok, false); assert.match(out[2]!.why!, /1 !== 2/); assert.equal(out[3]!.skip, true);
  assert.deepEqual(out[6], { t: 'done', file, ok: false, tests: true }, 'the reason was said with the test that failed');
});

/** Every program a run starts carries this word, so what is left of it can be found among everything else that runs on this machine. */
const MARK = `runner-test-${process.pid}-${Date.now()}`;
const run = (args: string[], at?: (out: string, p: ReturnType<typeof spawn>) => void): Promise<{ code: number | null; out: string }> => new Promise((done) => {
  const env: NodeJS.ProcessEnv = { ...process.env, JARVIS_TEST_MARK: MARK }; for (const k of ['NODE_TEST_CONTEXT', 'CI', 'JARVIS_TEST_PROBLEMS']) delete env[k];
  const p = spawn(process.execPath, [path.join(ROOT, 'scripts', 'test.mjs'), ...args], { cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; const add = (d: Buffer) => { out += d; at?.(out, p); }; p.stdout!.on('data', add); p.stderr!.on('data', add); p.on('close', (code) => done({ code, out }));
});
test('a real run: the file and its result are named; stopped in the middle it says what it knows and leaves nothing running', { timeout: 110_000 }, async () => {
  const one = await run(['tests/tools/pure.test.ts']); assert.equal(one.code, 0, one.out); assert.match(one.out, /^1 test file, \d+ at a time\. Ctrl\+C stops it/m); assert.match(one.out, /^ok {4}tests\/tools\/pure\.test\.ts {2}\d+ tests?, [\d.]+ s {2}\[1\/1\]$/m); assert.match(one.out, /RESULT: all passed\n$/);
  assert.equal((await run(['no such test file'])).code, 1);
  if (process.platform === 'win32') return; // a signal sent from here ends the runner at once on Windows. There Ctrl+C in the terminal is the test: see docs/TESTED.md
  let sent = false; const t0 = Date.now(), cut = await run(['tests/tools/pure.test.ts', 'tests/core/closed.test.ts', 'tests/mail/', 'tests/fastlane/'], (out, p) => { if (!sent && /^(ok|FAIL) {2,4}tests\//m.test(out)) { sent = true; p.kill('SIGINT'); } });
  assert.equal(sent, true, cut.out); assert.equal(cut.code, 130, cut.out); assert.match(cut.out, /Stopped after \d+:\d\d\. This is what is known so far\./); assert.match(cut.out, /Files: [1-9]\d* of \d+ finished/); assert.match(cut.out, /(Was running when it stopped|Had not started)/); assert.ok(Date.now() - t0 < 60_000);
  if (!fs.existsSync('/proc/self/environ')) return; await new Promise((r) => setTimeout(r, 1500));
  const left = fs.readdirSync('/proc').filter((d) => /^\d+$/.test(d) && d !== String(process.pid)).filter((d) => { try { return fs.readFileSync(`/proc/${d}/environ`, 'utf8').includes(MARK); } catch { return false; } }).map((d) => { try { return fs.readFileSync(`/proc/${d}/cmdline`, 'utf8').replaceAll('\0', ' '); } catch { return d; } });
  assert.deepEqual(left, [], 'no test file and nothing a test started keeps running after the stop');
});

test('shares of a run: together everything, nothing twice, and a wrong share is said', () => {
  const all = Array.from({ length: 11 }, (_, i) => `core/${String(i).padStart(2, '0')}.test.ts`), parts = [1, 2, 3, 4].map((n) => plan.pick(all, [`--part=${n}/4`]));
  assert.deepEqual(parts.flat().sort(), plan.pick(all, [])); assert.ok(parts.every((p) => p.length >= 2)); for (const bad of ['5/4', '0/4', 'x', '']) assert.throws(() => plan.pick(all, [`--part=${bad}`]), /not a share/);
});
