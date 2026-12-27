/**
 * From what the owner said to named operations for Excel. Pure: it gets the facts of the sheet and gives a list, nothing is touched here.
 * The names over the columns are data from the file: they decide which column is meant, and nothing else.
 */
import { Unsure } from '../fastlane/web.ts';
import type { Act } from '../fastlane/grammar.ts';
import type { ChartKind, Column, Op, SheetFacts, Stat, TableFacts } from './ops.ts';

export type Result = Record<string, unknown>;
/** One order as operations: what the owner is told before (when asked) and after. */
export type Part = { ops: Op[]; will: string; done(r: Result[]): string };
export type Work = Extract<Act, { do: 'work' }>;

const flat = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** The column that was named: "price" for "Price (₹)". Never a guess between two. */
export function named(t: TableFacts, name: string): Column {
  if (!t.head) throw new Unsure(`This table has no names over its columns, so I do not know which one is "${name}".`);
  const n = flat(name), is = (h: string): boolean => !!h && (h === n || h === `${n}s` || `${h}s` === n || h === `${n}es`), heads = t.cols.map((c) => [c, flat(c.name)] as const); let l = heads.filter(([, h]) => is(h)); if (!l.length) l = heads.filter(([, h]) => h.split(' ').some(is)); if (!l.length && n.includes(' ')) l = heads.filter(([, h]) => h && n.split(' ').some((w) => w === h || `${w}s` === h || w === `${h}s`));
  if (l.length !== 1) throw new Unsure(l.length ? `More than one column is called "${name}". Which one do you mean?` : `I see no column called "${name}" in this table.`); return l[0]![0];
}
const numbers = (t: TableFacts): Column[] => t.cols.filter((c) => c.kind === 'number');
/** The table that is meant: the one the cursor stands in, or the only one, or the only one with a column of that name. */
export function table(f: SheetFacts, name?: string): TableFacts {
  const l = f.tables.filter((t) => t.to >= t.from && (t.right > t.left || t.to > t.from)), [r, c] = f.cell ?? [], here = r && c ? l.find((t) => r >= t.top && r <= t.end && c >= t.left && c <= t.right) : undefined; if (here) return structuredClone(here); if (!l.length) throw new Unsure('I see no table on this sheet.'); if (l.length === 1) return structuredClone(l[0]!);
  const by = name ? l.filter((t) => { try { return !!named(t, name); } catch { return false; } }) : []; if (by.length === 1) return structuredClone(by[0]!); throw new Unsure(`There are ${l.length} tables on this sheet. Click into the one you mean, then say it again.`);
}
const LABEL: Record<Stat, [string, RegExp]> = { sum: ['Total', /^(?:grand |sub ?|net )?(?:total|sum|kul|jod|yog)\b/i], average: ['Average', /^(?:average|avg|mean)\b/i], max: ['Largest', /^(?:largest|biggest|highest|max(?:imum)?)\b/i], min: ['Smallest', /^(?:smallest|lowest|min(?:imum)?)\b/i], count: ['Count', /^count\b/i] };
/** The cell of the one total that stands under the table. */
export function lastTotal(f: SheetFacts): { r: number; c: number } {
  const t = table(f), l = t.feet.filter((x) => LABEL.sum[1].test(x.name)), num = numbers(t).map((c) => c.c), cells = l.length === 1 ? l[0]!.full.filter((c) => num.includes(c)) : []; if (cells.length === 1) return { r: l[0]!.r, c: cells[0]! };
  throw new Unsure(!l.length ? 'I see no total under this table.' : l.length > 1 || cells.length ? 'More than one total stands under this table.' : 'The total under this table shows no figure.');
}
const STATS = { total: 'sum', average: 'average', largest: 'max', smallest: 'min' } as const;

/** The orders of one sentence, one after the other, each knowing what the ones before it will have done. Undefined at an order that is not for here: the keys go on from there. */
export function sheetParts(f: SheetFacts, acts: Work[]): Part[] {
  const out: Part[] = []; let t: TableFacts | undefined, last: Column | undefined; const the = (name?: string): TableFacts => (t ??= table(f, name));
  /** The column of numbers that is meant: the one that was named, the only one, or the one this sentence was just about. */
  const figures = (t: TableFacts, of?: string): Column => {
    if (of) { const c = named(t, of); if (c.kind !== 'number') throw new Unsure(c.loose ? `${c.loose} ${c.loose === 1 ? 'cell' : 'cells'} under "${of}" ${c.loose === 1 ? 'holds a number' : 'hold numbers'} as text, so Excel cannot count with them.` : `Not every cell under "${of}" is a number.`); return c; }
    const l = numbers(t); if (l.length === 1) return l[0]!; if (last && l.includes(last)) return last; throw new Unsure(l.length ? `More than one column has numbers: ${l.map((c) => c.name || 'one without a name').slice(0, 6).join(', ')}. Tell me which one.` : 'I see no column of numbers in this table.');
  };
  const under = (t: TableFacts, c: Column, fn: Stat): Op => {
    const [label, re] = LABEL[fn], foot = t.feet.find((x) => re.test(x.name)); if (foot?.full.includes(c.c)) throw new Unsure(fn === 'sum' ? 'There is a total under this table already.' : `There is ${/^[aeiou]/i.test(label) ? 'an' : 'a'} ${label.toLowerCase()} under this table already.`);
    if (foot) { foot.full.push(c.c); return { op: 'sum', fn, col: c.c, from: t.from, to: t.to, row: foot.r }; } t.end++; const side = t.cols.find((x) => x.c !== c.c && x.kind === 'text') ?? t.cols.find((x) => x.c === c.c - 1); t.feet.push({ r: t.end, name: label, full: [c.c, ...(side ? [side.c] : [])] });
    return { op: 'sum', fn, col: c.c, from: t.from, to: t.to, row: t.end, ...(side ? { label, labelCol: side.c } : {}) };
  };
  for (const a of acts) {
    if (a.what === 'order') {
      const t = the(a.by), c = named(t, a.by), down = !!a.down; last = c; if (f.filtered) throw new Unsure('Some rows are hidden by a filter, so I do not sort. Clear the filter first.');
      out.push({ ops: [{ op: 'sort', area: [t.from, t.left, t.to, t.right], by: c.c, down }], will: `sort the table by "${a.by}"${down ? ', largest first' : ''}`, done: () => `it is sorted by ${a.by}${down ? ', largest first' : ''}` });
    } else if (a.what === 'sum') { const t = the(a.of), c = figures(t, a.of); last = c; out.push({ ops: [under(t, c, 'sum')], will: 'write the total under it', done: (r) => `the total is ${String(r[0]!.text)}` });
    } else if (a.what === 'stats') { const t = the(), c = figures(t); last = c; out.push({ ops: a.of.map((k) => under(t, c, STATS[k])), will: `write under it: ${a.of.join(', ')}`, done: (r) => a.of.map((k, i) => `the ${k} is ${String(r[i]!.text)}`).join(', ') });
    } else if (a.what === 'graph') {
      const t = the(a.of), all = numbers(t), l = a.of ? [figures(t, a.of)] : last && all.includes(last) ? [last] : all.slice(0, 6); if (!l.length) throw new Unsure('I see no column of numbers in this table.');
      const kind: ChartKind = (a as { kind?: ChartKind }).kind ?? 'column', side = t.cols.find((c) => c.kind === 'date' || c.kind === 'text'), name = l.map((c) => c.name).filter(Boolean).join(', ');
      out.push({ ops: [{ op: 'chart', kind, ...(side ? { labels: side.c } : {}), values: l.map((c) => c.c), head: t.head, from: t.from, to: t.to, right: t.right, top: t.top, title: (name && side?.name ? `${name} by ${side.name}` : name).slice(0, 100) }], will: `make a ${kind} chart beside it`, done: () => 'the chart stands beside the table' });
    } else break;
  }
  return out;
}
