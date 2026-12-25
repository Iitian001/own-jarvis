import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NEW_TESTS } from '../../scripts/changeable.mjs';
import { pageHash } from '../../scripts/versions.mjs';
import type { ImproveCheck, ImproveGoal, ImproveNumbers } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import { killTree } from '../core/safety.ts';
import type { Change } from './look.ts';
import { compare } from './compare.ts';

type Ran = { code: number | null; out: string; ms: number };
/** Only what a program needs to run at all. No keys, no tokens, no settings of the owner. */
const PASS = /^(PATH|Path|SystemRoot|SYSTEMROOT|windir|WINDIR|SystemDrive|ComSpec|PATHEXT|OS|NUMBER_OF_PROCESSORS|PROCESSOR_[A-Z_]+|ProgramFiles(\(x86\))?|ProgramW6432|ProgramData|CommonProgramFiles(\(x86\))?|LANG|LC_\w+|TZ|PLAYWRIGHT_BROWSERS_PATH|PLAYWRIGHT_DIR)$/;
export function cleanEnv(room: string, from: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = Object.fromEntries(Object.entries(from).filter(([k]) => PASS.test(k))), at = (d: string) => { const p = path.join(room, d); fs.mkdirSync(p, { recursive: true }); return p; };
  return { ...env, HOME: at('home'), USERPROFILE: at('home'), APPDATA: at('home/AppData/Roaming'), LOCALAPPDATA: at('home/AppData/Local'), XDG_DATA_HOME: at('home/share'), TEMP: at('tmp'), TMP: at('tmp'), TMPDIR: at('tmp'), JARVIS_DATA: at('data'), JARVIS_KEYSTORE: 'file', JARVIS_NO_BROWSER: '1', FORCE_COLOR: '0', NO_COLOR: '1' };
}
/** A Node program inside a copy. Dies with the Stop button. Runs a little slower than the owner's own programs. */
export function runNode(ctx: Pick<ModuleContext, 'safety'>, args: string[], o: { cwd: string; env: NodeJS.ProcessEnv; signal: AbortSignal; ms: number; most?: number }): Promise<Ran> {
  return new Promise((yes, no) => {
    if (o.signal.aborted) return no(new Error('Stopped.')); const t0 = Date.now(), p = ctx.safety.track(spawn(process.execPath, args, { cwd: o.cwd, env: o.env, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, detached: process.platform !== 'win32' })); let out = '', late = false; const most = o.most ?? 400_000;
    try { if (p.pid) os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not allowed here */ }
    const take = (d: Buffer) => { out += d.toString(); if (out.length > most) out = out.slice(0, most / 2) + '\n...\n' + out.slice(-most / 2 + 10); }; p.stdout.on('data', take); p.stderr.on('data', take);
    const stop = () => killTree(p), timer = setTimeout(() => { late = true; stop(); }, o.ms); o.signal.addEventListener('abort', stop, { once: true });
    p.once('error', no); p.once('close', (code) => { clearTimeout(timer); o.signal.removeEventListener('abort', stop); if (o.signal.aborted) no(new Error('Stopped.')); else yes({ code: late ? null : code, out: late ? `${out}\nIt took longer than ${Math.round(o.ms / 1000)} seconds.` : out, ms: Date.now() - t0 }); });
  });
}
/** Reads the types only. No code of the copy runs. */
export async function typeCheck(ctx: Pick<ModuleContext, 'safety'>, cwd: string, env: NodeJS.ProcessEnv, signal: AbortSignal): Promise<string[]> {
  const r = await runNode(ctx, [path.join(cwd, 'node_modules', 'typescript', 'bin', 'tsc'), '--noEmit', '-p', '.', '--pretty', 'false'], { cwd, env, signal, ms: 180_000 }); if (r.code === 0) return []; const l = r.out.split('\n').filter((x) => x.trim()).slice(0, 30); return l.length ? l : ['The type check did not finish.'];
}

type Line = { file: string; name: string; ok: boolean; skip: boolean; nesting: number; ms: number; why?: string };
const TSX = ['--import', 'tsx'], slash = (s: string) => s.replaceAll('\\', '/');
export type TrialResult = { ok: boolean; checks: ImproveCheck[]; numbers: ImproveNumbers[]; /** for mending: which test and why. Program output, so it counts as outside text. */ failed?: string; /** the hash of the page that was built and tested, '' = none */ page?: string };

/** The owner said yes: now the changed code may run, first in tests with nothing of the owner in reach. Everything must pass. */
export async function trial(ctx: Pick<ModuleContext, 'safety' | 'log'>, o: { work: string; old: string; changes: Change[]; goal: ImproveGoal; webDist: string; was?: string; signal: AbortSignal; note(s: string, checks: ImproveCheck[]): void; intact(): boolean }): Promise<TrialResult> {
  const room = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-trial-')), env = cleanEnv(room), checks: ImproveCheck[] = [], numbers: ImproveNumbers[] = [], { signal } = o;
  const mine = o.changes.filter((c) => c.path.startsWith(NEW_TESTS) && c.path.endsWith('.test.ts')).map((c) => c.path), bench = o.changes.find((c) => c.path.endsWith('.bench.ts'))?.path;
  type Tested = { lines: Line[]; bad: string[]; ran: Ran };
  const test = async (cwd: string, files: string[], ms: number): Promise<Tested> => {
    // A new test may load a part of a page. That has clocks which never end and style files, so it runs by itself and ends when its tests are done.
    const own = files.filter((f) => mine.includes(f)), others = files.filter((f) => !mine.includes(f)); if (own.length && others.length) { const a = await test(cwd, own, ms), b = await test(cwd, others, ms); return { lines: [...a.lines, ...b.lines], bad: [...a.bad, ...b.bad], ran: { code: a.ran.code || b.ran.code, out: `${a.ran.out}\n${b.ran.out}`, ms: a.ran.ms + b.ran.ms } }; }
    const ran = await runNode(ctx, [...TSX, ...(own.length ? ['--import', './scripts/no-css.mjs', '--test-force-exit'] : []), '--test', '--test-reporter=./scripts/test-report.mjs', '--test-reporter-destination=stdout', '--test-timeout=240000', ...files], { cwd, env, signal, ms, most: 8_000_000 });
    const lines = ran.out.split('\n').flatMap((l): Line[] => { if (!l.startsWith('{"file"')) return []; try { return [JSON.parse(l) as Line]; } catch { return []; } }), rel = (f: string) => slash(path.relative(fs.realpathSync(cwd), f)), by = new Map<string, Line[]>(); for (const l of lines) { const f = slash(path.isAbsolute(l.file) ? rel(l.file) : l.file); by.set(f, [...(by.get(f) ?? []), l]); }
    // Every file must have said something, and every word of it must be good. A file that ends early or says nothing does not count as passed.
    const bad = files.filter((f) => { const got = by.get(slash(f)) ?? []; return !got.length || got.some((l) => !l.ok) || (mine.includes(f) && got.some((l) => l.skip)); }); if (!bad.length && ran.code !== 0) bad.push('(the test run)'); return { lines, bad, ran };
  };
  const why = (r: Awaited<ReturnType<typeof test>>): string => r.lines.filter((l) => !l.ok).slice(0, 8).map((l) => `${slash(path.relative(o.work, l.file))}: ${l.name}: ${l.why ?? ''}`).join('\n').slice(0, 6000) || r.ran.out.slice(-3000);
  const add = (c: ImproveCheck) => { checks.push(c); o.note(c.name, checks); }, no = (c: ImproveCheck, failed: string): TrialResult => { add(c); return { ok: false, checks, numbers, failed }; }, changed: ImproveCheck = { name: 'Your yes still counts', ok: false, detail: 'The files changed after your yes.' };
  try {
    if (!o.intact()) return no(changed, changed.detail!);
    o.note('Trying the new test on the old and the new code', checks); if (!mine.length) return no({ name: 'New test', ok: false, detail: 'There is no new test.' }, 'There is no new test in tests/improved.');
    const before = await test(o.old, mine, 180_000), after = await test(o.work, mine, 180_000);
    const speed = o.goal.kind === 'time'; // faster means the same answer in less time: the measurement below is the proof
    if (speed && before.bad.length) return no({ name: 'New test', ok: false, detail: 'It fails on the old code, so the answer is not the same as before.' }, `For a speed goal the new test must pass on the OLD code too: it shows that the answer stays the same.\n${why(before)}`);
    if (!speed && !before.bad.length) return no({ name: 'New test', ok: false, detail: 'It passes on the old code too, so it does not show that anything got better.' }, 'The new test passes on the OLD code too. It must fail before the change and pass after it.');
    if (after.bad.length) return no({ name: 'New test', ok: false, detail: 'It fails on the new code.' }, why(after)); add({ name: speed ? 'New test: the same answer before and after' : 'New test: fails before, passes after', ok: true, ms: after.ran.ms });

    if (o.goal.kind === 'sentence') {
      const see = async (cwd: string) => { const r = await runNode(ctx, [...TSX, 'scripts/measure.mjs', 'sentences', JSON.stringify(o.goal.kind === 'sentence' ? o.goal.sentences : [])], { cwd, env, signal, ms: 60_000 }); return (JSON.parse(r.out.trim().split('\n').at(-1) ?? '{}') as { known: boolean[] }).known.filter(Boolean).length; }, n = o.goal.sentences.length, a = await see(o.old), b = await see(o.work);
      if (b <= a || b < n) return no({ name: 'Better than before', ok: false, detail: `${b} of ${n} sentences are understood at once.` }, `Only ${b} of ${n} sentences are understood by instant(): ${o.goal.sentences.join(' | ')}`); numbers.push({ what: 'Understood at once', before: `${a} of ${n}${o.was ? ` (took ${o.was})` : ''}`, after: `${b} of ${n}` });
    }
    if (bench) {
      const time = async (cwd: string) => { const r = await runNode(ctx, [...TSX, 'scripts/measure.mjs', 'bench', bench], { cwd, env, signal, ms: 120_000 }); if (r.code !== 0) throw new Error(r.out.slice(-1500)); return (JSON.parse(r.out.trim().split('\n').at(-1)!) as { ms: number }).ms; };
      let a = Infinity, b = Infinity, fast = false; try { const r = await compare(() => time(o.old), () => time(o.work)); a = r.old; b = r.new; fast = r.faster; } catch (e) { if (signal.aborted) throw e; return no({ name: 'Time', ok: false, detail: 'It could not be measured.' }, String(e)); }
      const say = (x: number) => (x >= 1 ? `${x.toFixed(1)} ms` : `${(x * 1000).toFixed(1)} µs`); numbers.push({ what: 'Time', before: say(a), after: say(b) }); if (!fast) return no({ name: 'Faster than before', ok: false, detail: `${say(a)} before, ${say(b)} after. It must be at least a tenth faster, and that again and again.` }, `The measurement says ${say(a)} before and ${say(b)} after. It must be at least 10% faster.`);
    } else if (o.goal.kind === 'time') return no({ name: 'Faster than before', ok: false, detail: 'There is nothing to measure.' }, 'The goal is a time, so a tests/improved/<name>.bench.ts is needed.');
    if (numbers.length) add({ name: 'Better than before', ok: true });

    const dist = path.join(o.work, 'web', 'dist'), page = o.changes.some((c) => /^(web|shared)\//.test(c.path));
    if (fs.existsSync(path.join(o.work, 'web', 'vite.config.ts'))) {
      if (page || !fs.existsSync(path.join(o.webDist, 'index.html'))) { o.note('Building the page', checks); const r = await runNode(ctx, ['node_modules/vite/bin/vite.js', 'build', '--config', 'web/vite.config.ts', '--logLevel', 'warn', '--bypass-lock'], { cwd: o.work, env: { ...env, JARVIS_WEB_DIST: dist }, signal, ms: 240_000 }); if (r.code !== 0 || !pageHash(dist)) return no({ name: 'Page', ok: false, detail: 'The page could not be built.' }, r.out.slice(-3000)); add({ name: 'Page is built', ok: true, ms: r.ms }); }
      else { fs.rmSync(dist, { recursive: true, force: true }); fs.cpSync(o.webDist, dist, { recursive: true }); }
    }

    const built = pageHash(dist), whole = () => o.intact() && pageHash(dist) === built;
    const all = (end: RegExp) => fs.readdirSync(path.join(o.work, 'tests'), { recursive: true }).map((f) => slash(`tests/${String(f)}`)).filter((f) => end.test(f)).sort(), files = all(/\.test\.ts$/); o.note(`Running all ${files.length} test files`, checks);
    let r = await test(o.work, files, 20 * 60_000), again = '';
    // A busy laptop can make a test late. One more try for these files alone, never more.
    if (r.bad.length && r.bad.length <= 5 && !r.bad.includes('(the test run)')) { again = ` ${r.bad.length} needed a second try.`; const first = r; r = await test(o.work, r.bad, 5 * 60_000); if (!r.bad.length) r = { ...first, bad: [] }; }
    const count = r.lines.filter((l) => l.nesting === 0 && !l.skip).length, attack = files.filter((f) => f.startsWith('tests/attack/')).length;
    if (r.bad.length) return no({ name: 'All tests', ok: false, detail: `${r.bad.length} test file${r.bad.length === 1 ? '' : 's'} failed: ${r.bad.slice(0, 3).join(', ')}` }, why(r)); add({ name: 'All tests', ok: true, detail: `${count} tests in ${files.length} files, ${attack} of them attacks.${again}`, ms: r.ran.ms });

    if (page) {
      const e2e = all(/\.e2e\.ts$/).filter((f) => /^tests\/(core\/page|ui\/views)\.e2e\.ts$/.test(f));
      if (e2e.length) { o.note('Opening the page in a real browser', checks); const b = await test(o.work, e2e, 10 * 60_000), t = b.lines.map((l) => l.why ?? '').join('\n') + b.ran.out.slice(-4000);
        if (!b.bad.length) add({ name: 'Page in a real browser', ok: true, ms: b.ran.ms }); else if (/Executable doesn't exist|is not found at|distribution '\w+' is not found|Cannot find module 'playwright/.test(t)) add({ name: 'Page in a real browser', ok: null, detail: 'There is no browser here that tests can use, so nobody looked at the page yet.' }); else return no({ name: 'Page in a real browser', ok: false }, why(b)); }
    }
    if (!whole()) return no(changed, changed.detail!); return { ok: true, checks, numbers, page: built };
  } finally { try { fs.rmSync(room, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); } catch (e) { ctx.log.warn('trial folder', e); } }
}
