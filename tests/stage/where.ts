/** Where the time of every sentence of a take went: npx tsx tests/stage/where.ts <folder with log.json>. It only reads the log of tests/stage/chain.ts.
 * looks: the whole window is read. facts: one control or place is asked about. hands: keys, clicks and pulls, with the wait for the program's answer. ours: nobody was asked anything, so Jarvis thought or waited.
 * Looks and facts are slow here because the programs are read over the accessibility bus of Linux. The real helper keeps the window in memory, there the numbers to compare are how many. */
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

export type Row = { n: number; asked: string; all: number; looks: [number, number]; facts: [number, number]; hands: [number, number]; other: number; ours: number; /** the longest single parts */ slow: string[] };
/** `times` as chain.ts writes them: a question with the moment it began, a step ("DID …") with the moment it ended. */
export function where(s: { n: number; asked: string; doneMs?: number; times?: string[] }): Row {
  const all = s.doneMs ?? 0, r: Row = { n: s.n, asked: s.asked, all, looks: [0, 0], facts: [0, 0], hands: [0, 0], other: 0, ours: 0, slow: [] }, parts: { from: number; to: number; what: string }[] = [];
  for (const t of s.times ?? []) { const m = /^(-?\d+) (.*) (\d+)$/.exec(t); if (!m) continue; const at = +m[1]!, ms = +m[3]!, did = m[2]!.startsWith('DID '), from = did ? at - ms : at; if (from < 0 || from > all) continue; parts.push({ from, to: Math.min(all, from + ms), what: m[2]! }); }
  for (const p of parts) { const ms = p.to - p.from, k = p.what.startsWith('DID ') ? r.hands : p.what === 'list' ? (ms > 15 ? r.looks : undefined) : /^(fact|text|find|value)$/.test(p.what) ? r.facts : undefined; if (k) { k[0]++; k[1] += ms; } else r.other += ms; }
  let end = 0, busy = 0; for (const p of parts.sort((a, b) => a.from - b.from)) { if (p.to > end) busy += p.to - Math.max(end, p.from); end = Math.max(end, p.to); } r.ours = all - busy;
  r.slow = parts.filter((p) => p.to - p.from >= 300).sort((a, b) => (b.to - b.from) - (a.to - a.from)).slice(0, 4).map((p) => `${p.what.replace(/^DID /, '').replace(/^list$/, 'a look')} ${p.to - p.from}`); return r;
}
if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  const l = JSON.parse(readFileSync(join(resolve(process.argv[2] ?? '.'), 'log.json'), 'utf8')) as { steps: (Parameters<typeof where>[0] & { direct?: string[]; keys?: number })[] };
  for (const s of l.steps) { const r = where(s), k = ([n, ms]: [number, number]): string => `${n} in ${ms} ms`; console.log(`${r.n}. ${r.asked}\n   ${r.all} ms: looks ${k(r.looks)}, facts ${k(r.facts)}, hands ${k(r.hands)}, ours ${r.ours} ms${s.direct ? `\n   way: ${s.direct.length ? `direct, ${s.direct.join('; ')}` : 'keys'}${s.direct.length && s.keys ? `, and ${s.keys} steps with mouse and keys` : ''}` : ''}${r.slow.length ? `\n   longest: ${r.slow.join(', ')}` : ''}`); }
}
