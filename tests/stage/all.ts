/**
 * All chains of different tasks (tests/stage/tasks.ts) in a row, each on a stage of its own, and one table at the end:
 *   npx tsx tests/stage/all.ts --models=<folder with the voice files> --out=<folder> [--pick=off|words|jev|local] [--only=mail,tidy] [--tries=2]
 * Everything else after -- goes to chain.ts as it stands. The sentences are the same whatever picks the command. Out come <folder>/<task>-<try>/film.mp4 and log.json, and all.json with the seconds.
 */
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { TASKS as DESK } from './tasks.ts';
import { LOAD } from './download-chains.ts';
import { WEB } from './web-chains.ts';

const TASKS = { ...WEB, ...LOAD, ...DESK };

const arg = (k: string): string | undefined => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3), nap = (ms: number) => new Promise((r) => setTimeout(r, ms));
const busy = (): Promise<boolean> => new Promise((ok) => { execFile('pgrep', ['-f', 'tests/stage/chain\\.ts'], (_, out) => { ok(!!out?.trim()); }); });
type Row = { task: string; what: string; try: number; right: boolean; steps: { say: string; asks?: string; right: boolean; seconds?: number; why?: string }[]; folder: string };
const out = path.resolve(arg('out') ?? path.join('/tmp/jarvis-stage', arg('pick') ?? 'off')), only = arg('only')?.split(','), tries = Math.max(1, Number(arg('tries') ?? 1)), pass = process.argv.slice(2).filter((a) => a !== '--' && !/^--(?:out|only|tries)=/.test(a)), rows: Row[] = [];
for (const k of only ?? []) if (!TASKS[k]) { console.error(`There is no task "${k}". There are: ${Object.keys(TASKS).join(', ')}`); process.exit(1); }
fs.mkdirSync(out, { recursive: true });
for (const [task, t] of Object.entries(TASKS).filter(([k]) => !only || only.includes(k))) for (let n = 1; n <= tries; n++) {
  while (await busy()) await nap(2000); // two stages at once would share the processor, and no number would be worth anything
  const folder = path.join(out, `${task}-${n}`); fs.mkdirSync(folder, { recursive: true }); fs.rmSync(path.join(folder, 'log.json'), { force: true }); const w = fs.openSync(path.join(folder, 'run.log'), 'w');
  await new Promise<void>((ok) => { const p = spawn(process.execPath, ['--import', 'tsx', 'tests/stage/chain.ts', task, ...pass, `--out=${folder}`], { cwd: path.join(import.meta.dirname, '../..'), stdio: ['ignore', w, w] }), over = setTimeout(() => p.kill('SIGTERM'), 600_000); p.on('close', () => { clearTimeout(over); ok(); }); p.on('error', () => ok()); }); fs.closeSync(w);
  let l: { n: number; asked: string; right: boolean; seconds?: number; doneMs?: number; asks?: string; why?: string }[] = []; try { l = (JSON.parse(fs.readFileSync(path.join(folder, 'log.json'), 'utf8')) as { steps: typeof l }).steps; } catch { /* the stage did not open: its run.log says why */ }
  // The last word counts: a step said a second time is a step that needed a second time, and stands as such.
  const steps = t.steps.map((s, i) => { const all = l.filter((x) => x.n === i + 1), x = all[0]; return { say: s.say, ...(s.asks ? { asks: s.asks } : {}), right: !!x?.right, ...(x?.seconds !== undefined ? { seconds: x.seconds } : {}), ...(x?.why ? { why: x.why } : !x ? { why: 'not reached, see run.log' } : {}) }; }), row: Row = { task, what: t.what, try: n, right: steps.every((s) => s.right), steps, folder }; rows.push(row);
  console.log(`${row.right ? 'RIGHT' : 'WRONG'}  ${task}${tries > 1 ? ` (${n})` : ''}: ${steps.map((s) => `"${s.say}" ${s.seconds ?? '-'} s${s.asks ? ' [asks the picker]' : ''}${s.right ? '' : ` WRONG: ${s.why ?? ''}`}`).join(' | ')}`); fs.writeFileSync(path.join(out, 'all.json'), JSON.stringify({ pick: arg('pick') ?? 'off', date: new Date().toISOString(), rows }, null, 1));
}
console.log(`${rows.filter((r) => r.right).length} of ${rows.length} right. ${path.join(out, 'all.json')}`); process.exit(rows.every((r) => r.right) ? 0 : 1);
