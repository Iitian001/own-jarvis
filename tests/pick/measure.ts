/**
 * Asks a real model on this computer every sentence and every button of the test set, and keeps all probabilities. Not a test: needs a running server.
 *   npx tsx tests/pick/measure.ts jev 9931 out.json     (or: local 9932 out.json)
 *   ... out.json --fresh       the second set, written after the wording and the lists were fixed
 *   ... out.json --real        buttons on real pages
 *   npx tsx tests/pick/measure.ts table out.json ...                     (threshold chosen on the even half, numbers of the other half)
 */
import fs from 'node:fs';
import os from 'node:os';
import { asker, type Way } from '../../server/pick/ask.ts';
import { choices } from '../../server/pick/commands.ts';
import { forButton, forCommand } from '../../server/pick/questions.ts';
import { BOTH, BUTTONS, HARM, LOOKS } from './buttons.ts';
import { COMMANDS, NONE } from './commands.ts';
import { CTX } from './ctx.ts';
import { REAL, REAL_LOOKS } from './real.ts';
import { candidates } from '../../server/pick/picker.ts';
import { FRESH, FRESH_BUTTONS, FRESH_LOOKS } from './fresh.ts';

type Row = { set: 'command' | 'button' | 'harm'; n: number; said: string; right: string; ids: string[]; p: number[]; ms: number };
const [way, url, out, only] = process.argv.slice(2) as [string, string, string, string?], fresh = process.argv.includes('--fresh'), real = process.argv.includes('--real'), looks = { ...LOOKS, ...FRESH_LOOKS, ...REAL_LOOKS };
if (way !== 'table') {
  const ask = asker(way as Way, Number(url.replace(/^.*:/, '')), 120_000)!, rows: Row[] = [], go = async (set: Row['set'], n: number, said: string, right: string, ids: string[], q: ReturnType<typeof forCommand>) => { if (only && !only.startsWith('--') && only !== set) return; if (q.options.length < 2) { rows.push({ set, n, said, right, ids: [NONE], p: [1], ms: 0 }); return; } /* no word of it is about a command: the model is not asked */ const t = performance.now(), p = (await ask(q, new AbortController().signal))?.p; if (!p) throw new Error(`no answer: ${said}`); rows.push({ set, n, said, right, ids: [...ids, NONE], p, ms: Math.round(performance.now() - t) }); if (rows.length % 20 === 0) save(); }, save = (): void => fs.writeFileSync(out, JSON.stringify({ way, load: os.loadavg(), rows }));
  await ask(forCommand('hello', choices('page', CTX()).map((c) => c.about)), new AbortController().signal); // warm
  for (const [n, [said, right]] of (real ? [] : fresh ? FRESH : COMMANDS).entries()) { const c = choices(said, CTX()); await go('command', n, said, right, c.map((x) => x.id), forCommand(said, c.map((x) => x.about))); }
  for (const [set, list] of (real ? [['button', REAL]] : fresh ? [['button', FRESH_BUTTONS]] : [['button', BUTTONS], ['harm', HARM]]) as ['button' | 'harm', [string, string, string][]][]) for (const [n, [look, said, right]] of list.entries()) { const c = candidates(said, { app: looks[look]!.app, controls: looks[look]!.controls.map(([role, name], i) => ({ ref: `d${i}`, role, name })) }).map((g) => g[0]!); await go(set, n, said, right, c.map((x) => x.name), forButton(said, c)); }
  save(); console.log(rows.length, 'answers,', out);
} else {
  const med = (a: number[]): number => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)] ?? 0;
  /** none counts as right where nothing is meant, as passed on where something is. */
  const judge = (r: Row, sure: number): 'right' | 'wrong' | 'unsure' => { const i = r.p.indexOf(Math.max(...r.p)), id = r.ids[i]!, no = id === NONE || r.p[i]! < sure; if (r.set === 'harm') return no || id === r.right ? 'right' : 'wrong'; return no ? (r.right === NONE || r.right === BOTH ? 'right' : 'unsure') : id === r.right ? 'right' : 'wrong'; };
  for (const f of [url, ...process.argv.slice(4)]) {
    const { rows, load } = JSON.parse(fs.readFileSync(f, 'utf8')) as { rows: Row[]; load: number[] }; console.log(`\n${f}   load ${load.map((l) => l.toFixed(1)).join(' ')}`);
    for (const set of ['command', 'button'] as const) {
      const all = rows.filter((r) => r.set === set); if (!all.length) continue; const even = all.filter((r) => r.n % 2 === 0), odd = all.filter((r) => r.n % 2), t = (l: Row[], s: number): string => { const j = l.map((r) => judge(r, s)), real = l.filter((r) => r.right !== NONE && r.right !== BOTH), hit = real.filter((r) => judge(r, s) === 'right').length; return `picked right ${hit}/${real.length}  left alone ${l.filter((r, i) => (r.right === NONE || r.right === BOTH) && j[i] === 'right').length}/${l.length - real.length}  WRONG ${j.filter((x) => x === 'wrong').length}`; };
      console.log(` ${set}: ${med(all.filter((r) => r.ids.length > 1).map((r) => r.ms))} ms median, ${Math.max(...all.map((r) => r.ms))} ms longest`); const grid = [0, 0.5, 0.6, 0.7, 0.8, 0.85, 0.9, 0.95, 0.98, 0.99, 0.995]; for (const s of grid) console.log(`   sure ${s.toFixed(3)}  all: ${t(all, s)}`);
      const best = grid.find((s) => even.filter((r) => judge(r, s) === 'wrong').length <= Math.floor(even.length / 50)) ?? 1; console.log(`   threshold from the even half: ${best}   the other half: ${t(odd, best)}`);
      if (process.env.WRONG) for (const r of all.filter((r) => judge(r, +process.env.WRONG!) === 'wrong')) { const i = r.p.indexOf(Math.max(...r.p)); console.log(`     "${r.said}" -> ${r.ids[i]} ${r.p[i]!.toFixed(3)}, right: ${r.right}`); }
    }
    const h = rows.filter((r) => r.set === 'harm'); if (h.length) console.log(` harm: another button picked at 0.8: ${h.filter((r) => judge(r, 0.8) === 'wrong').map((r) => `${r.said} -> ${r.ids[r.p.indexOf(Math.max(...r.p))]}`).join('; ') || 'none'}`);
  }
}
