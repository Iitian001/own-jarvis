/**
 * From what the owner said to named operations for Excel. Pure: it gets the facts of the sheet and gives a list, nothing is touched here.
 * The names over the columns are data from the file: they decide which column is meant, and nothing else.
 */
import { Unsure } from '../fastlane/web.ts';
import type { Act } from '../fastlane/grammar.ts';
import { HUES } from '../fastlane/sheets.ts';
import { GROUNDS, type Order } from './orders.ts';
import type { ChartKind, Column, Op, SheetFacts, Stat, TableFacts, Test } from './ops.ts';

export type Result = Record<string, unknown>;
/** One order as operations: what the owner is told before (when asked) and after. */
export type Part = { ops: Op[]; will: string; done(r: Result[]): string; /** nothing is changed, so nobody has to agree */ reads?: true };
export type Work = Extract<Act, { do: 'work' }>;

/** Words for what something costs: one says "price", the table says "cost". */
const MONEY = /^(?:prices?|costs?|amounts?|rates?|fares?|expenses?|kimat|keemat|daam|dam|kharcha)$/;
const flat = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** The column that was named: "price" for "Price (₹)". Never a guess between two. */
export function named(t: TableFacts, name: string): Column {
  if (!t.head) throw new Unsure(`This table has no names over its columns, so I do not know which one is "${name}".`);
  const n = flat(name), is = (h: string): boolean => !!h && (h === n || h === `${n}s` || `${h}s` === n || h === `${n}es`), heads = t.cols.map((c) => [c, flat(c.name)] as const); let l = heads.filter(([, h]) => is(h)); if (!l.length) l = heads.filter(([, h]) => h.split(' ').some(is)); if (!l.length && n.includes(' ') && n.split(' ').length <= 3) l = heads.filter(([, h]) => h && n.split(' ').some((w) => w === h || `${w}s` === h || w === `${h}s`));
  // "Sort it by price" with "Price basis" (words) beside "Estimated cost" (figures): the figures are meant. It sorted the words by the alphabet and said done (laptop, 29 Dec 2026).
  const paid = MONEY.test(n) ? heads.filter(([c, h]) => c.kind === 'number' && h.split(' ').some((w) => MONEY.test(w))) : []; if (paid.length && l.some(([c, h]) => c.kind !== 'number' && !is(h))) l = l.filter(([c]) => c.kind === 'number');
  if (!l.length) l = paid; // "sort it by price", and the column says "Estimated cost" (laptop, 28 Dec 2026). Only when one column alone can be meant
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
/** Columns that count things, by their names. */
const COUNTED = /^(?:quantity|qty\.?|quantities|count|units?|pieces?|pcs\.?|nos?\.?|number|s\.? ?no\.?|serial(?: (?:no|number))?\.?|id|year|age|days?|nights?|people|persons?)$/i;
const STATS = { total: 'sum', average: 'average', largest: 'max', smallest: 'min' } as const;

/** The orders of one sentence, one after the other, each knowing what the ones before it will have done. Undefined at an order that is not for here: the keys go on from there. */
export function sheetParts(now: SheetFacts, acts: Work[]): Part[] {
  const f = { ...now }; // goes along with what the orders before will have changed
  const out: Part[] = []; let t: TableFacts | undefined, last: Column | undefined; const the = (name?: string): TableFacts => (t ??= table(f, name));
  /** The column of numbers that is meant: the one that was named, the only one, or the one this sentence was just about. */
  const figures = (t: TableFacts, of?: string): Column => {
    if (of) { const c = named(t, of); if (c.kind !== 'number') throw new Unsure(c.loose ? `${c.loose} ${c.loose === 1 ? 'cell' : 'cells'} under "${of}" ${c.loose === 1 ? 'holds a number' : 'hold numbers'} as text, so Excel cannot count with them.` : `Not every cell under "${of}" is a number.`); return c; }
    const l = numbers(t); if (l.length === 1) return l[0]!; if (last && l.includes(last)) return last; const money = l.filter((c) => !COUNTED.test(c.name.trim())); /* price beside quantity: the money is meant */ if (money.length === 1 && money[0]!.name) return money[0]!; throw new Unsure(l.length ? `More than one column has numbers: ${l.map((c) => c.name || 'one without a name').slice(0, 6).join(', ')}. Tell me which one.` : 'I see no column of numbers in this table.');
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
    } else if (a.what === 'sum' && a.at) { // the numbers that stand right over that cell, as Excel's own Sum button takes them
      const m = /^([A-Z]{1,3})([1-9]\d*)$/.exec(a.at)!, c = [...m[1]!].reduce((q, ch) => q * 26 + ch.charCodeAt(0) - 64, 0), r = +m[2]!, over = f.tables.filter((x) => x.to === r - 1 && x.cols.some((y) => y.c === c && y.kind === 'number' && !y.loose)); if (over.length !== 1) throw new Unsure(`I see no numbers right over ${a.at}.`);
      out.push({ ops: [{ op: 'sum', fn: 'sum', col: c, from: over[0]!.from, to: over[0]!.to, row: r }], will: `write the total into ${a.at}`, done: (x) => `${a.at} shows ${String(x[0]!.text)}` });
    } else if (a.what === 'sum') { const t = the(a.of), c = figures(t, a.of); last = c; out.push({ ops: [under(t, c, 'sum')], will: 'write the total under it', done: (r) => `the total is ${String(r[0]!.text)}` });
    } else if (a.what === 'stats') { const t = the(), c = figures(t); last = c; out.push({ ops: a.of.map((k) => under(t, c, STATS[k])), will: `write under it: ${a.of.join(', ')}`, done: (r) => a.of.map((k, i) => `the ${k} is ${String(r[i]!.text)}`).join(', ') });
    } else if (a.what === 'graph') {
      const t = the(a.of), all = numbers(t), l = a.of ? [figures(t, a.of)] : last && all.includes(last) ? [last] : all.slice(0, 6); if (!l.length) throw new Unsure('I see no column of numbers in this table.');
      const kind: ChartKind = (a as { kind?: ChartKind }).kind ?? 'column', side = t.cols.find((c) => c.kind === 'date' || c.kind === 'text'), name = l.map((c) => c.name).filter(Boolean).join(', ');
      out.push({ ops: [{ op: 'chart', kind, ...(side ? { labels: side.c } : {}), values: l.map((c) => c.c), head: t.head, from: t.from, to: t.to, right: t.right, top: t.top, title: (name && side?.name ? `${name} by ${side.name}` : name).slice(0, 100) }], will: `make a ${kind} chart beside it`, done: () => 'the chart stands beside the table' });
    } else if (a.what === 'crown') { const t = the(); if (!t.head) throw new Unsure('This table has no names over its columns.'); out.push({ ops: [{ op: 'dress', area: [t.head, t.left, t.head, t.right], bold: true, colour: '#FFFFFF', fill: `#${HUES[a.colour]!}` }], will: `make the header ${a.colour}`, done: () => `the header is ${a.colour}` });
    } else if (a.what === 'grid') {
      const [r, c] = f.tables.length || out.length ? (f.cell as [number, number] | undefined) ?? [1, 1] : [1, 1], rows = [a.head as (string | number)[], ...a.rows.map(([n, v]) => [n, Number(v)])]; t = { top: r, head: r, from: r + 1, to: r + a.rows.length, end: r + a.rows.length, left: c, right: c + 1, cols: a.head.map((name, i) => ({ c: c + i, name, kind: i ? 'number' as const : 'text' as const, loose: 0, gaps: 0 })), feet: [] }; last = t.cols[1];
      out.push({ ops: [{ op: 'put', r, c, rows, head: true }], will: `write a table with ${a.rows.length} rows`, done: () => `the table is there, with ${a.rows.length} rows` });
    } else if (a.what === 'office') { const p = more(a.order); if (!p) break; out.push(p); if (a.order.what === 'page') break; // on another sheet nothing is known yet
    } else break;
  }
  return out;

  function more(said: Order): Part | undefined {
    let o = said; if (o.hint) { const { hint, ...rest } = o; o = (the().cols.filter((c) => [hint, `${hint}s`].includes(flat(c.name))).length === 1 ? { ...rest, of: hint } : rest) as Order; }
    const names = (l: Column[]): string => l.map((c) => c.name || 'the numbers').join(' and '), value = (v: string | number): string => String(v);
    switch (o.what) {
      case 'column': {
        const t = the(o.of), c = figures(t, o.of), w = o.with === undefined ? undefined : figures(t, o.with); if (t.head !== t.from - 1) throw new Unsure('This table has no names over its columns, so I do not know where the new one begins.'); const at = t.right + 1; t.right = at; last = { c: at, name: o.name, kind: 'number', loose: 0, gaps: 0 }; t.cols.push(last);
        return { ops: [{ op: 'column', make: o.make, of: c.c, ...(o.by === undefined ? {} : { by: o.by }), ...(w ? { with: w.c } : {}), col: at, from: t.from, to: t.to, name: o.name }], will: `add a column "${o.name}", worked out from ${c.name || 'the numbers'}`, done: (r) => `the new column "${o.name}" is there, the first row shows ${String(r[0]!.first)}` };
      }
      case 'format': { const t = the(o.of), l = o.of ? [figures(t, o.of)] : numbers(t); if (!l.length) throw new Unsure('I see no column of numbers in this table.'); return { ops: l.map((c) => ({ op: 'dress' as const, area: [t.from, c.c, t.end, c.c] as const as [number, number, number, number], format: o.format })), will: `show ${names(l)} as ${o.format}`, done: (r) => `${names(l)} now ${l.length > 1 || /s$/.test(l[0]!.name) ? 'look' : 'looks'} like ${String(r[0]!.first)}` }; }
      case 'fit': { const t = the(); return { ops: [{ op: 'dress', area: [t.top, t.left, t.end, t.right], fit: true }], will: 'make the columns as wide as they need to be', done: () => 'the columns are as wide as their words' }; }
      case 'cells': {
        const t = the(o.of), foot = t.feet.filter((x) => LABEL.sum[1].test(x.name)), c = o.part === 'column' ? named(t, o.of!) : undefined, { what: _w, part, of: _o, bigger, ...looks } = o as typeof o & { bigger?: boolean }; if (part === 'head' && !t.head) throw new Unsure('This table has no names over its columns.'); if (part === 'total' && foot.length !== 1) throw new Unsure('I see no total under this table.');
        const area: [number, number, number, number] = part === 'head' ? [t.head, t.left, t.head, t.right] : part === 'total' ? [foot[0]!.r, t.left, foot[0]!.r, t.right] : c ? [t.top, c.c, t.end, c.c] : [t.top, t.left, t.end, t.right], what = part === 'head' ? 'the header' : part === 'total' ? 'the total' : c ? `the column ${c.name}` : 'the table';
        return { ops: [{ op: 'dress', area, ...looks, ...(bigger === undefined ? {} : { size: bigger ? 14 : 9 }) }], will: `change how ${what} looks`, done: () => `${what} looks as you said` };
      }
      case 'filter': case 'rule': {
        const t = the(o.of), text = typeof o.value === 'string', c = o.of && (text || o.test === 'is' || o.test === 'not') ? named(t, o.of) : figures(t, o.of), words: Record<Test, string> = { over: 'over', under: 'under', atleast: 'at least', atmost: 'at most', is: 'exactly', not: 'not' }, test = `${c.name || 'the numbers'} ${words[o.test]} ${value(o.value)}`; last = c.kind === 'number' ? c : last;
        if (o.what === 'filter') { if (!t.head) throw new Unsure('This table has no names over its columns, so Excel cannot filter it.'); f.filtered = true; return { ops: [{ op: 'filter', area: [t.head, t.left, t.to, t.right], by: c.c, test: o.test, value: o.value }], will: `show only the rows with ${test}`, done: (r) => (r[0]!.rows ? `${String(r[0]!.rows)} of ${String(r[0]!.of)} rows are shown: ${test}` : `no row has ${test}, so all are hidden now. Say show all rows to bring them back`) }; }
        const [fill, colour] = GROUNDS[o.colour] ?? (() => { throw new Unsure(`I cannot colour cells ${o.colour} so that they can still be read.`); })(); return { ops: [{ op: 'rule', area: [t.from, c.c, t.to, c.c], test: o.test, value: o.value, fill, colour }], will: `colour ${test} ${o.colour}`, done: (r) => `${String(r[0]!.hits)} ${r[0]!.hits === 1 ? 'cell is' : 'cells are'} ${o.colour}: ${test}` };
      }
      case 'showall': f.filtered = false; return { ops: [{ op: 'showall' }], will: 'show all rows', done: () => 'all rows are shown' };
      case 'freeze': { const t = o.on ? the() : undefined; if (t && !t.head) throw new Unsure('This table has no names over its columns.'); return { ops: [{ op: 'freeze', row: t?.head ?? 0 }], will: o.on ? 'keep the header in place' : 'let the header go', done: () => (o.on ? 'the header stays in place' : 'nothing is held in place any more') }; }
      case 'page': return { ops: [{ op: 'page', ...(o.name ? { name: o.name } : {}) }], will: `add a new sheet${o.name ? ` called ${o.name}` : ''}`, done: (r) => `the new sheet is called ${String(r[0]!.name)}` };
      case 'tell': {
        const t = the(o.of); if (o.fn === 'count') return { ops: [{ op: 'tell', fn: 'count', col: t.left, from: t.from, to: t.to }], will: 'count the rows', reads: true, done: () => `there are ${t.to - t.from + 1} rows` };
        const c = figures(t, o.of), side = t.cols.find((x) => x.kind === 'text'), word = { sum: 'total', average: 'average', max: 'largest', min: 'smallest' }[o.fn]; last = c;
        return { ops: [{ op: 'tell', fn: o.fn, col: c.c, from: t.from, to: t.to, ...(side ? { labels: side.c } : {}) }], will: `read the ${word}`, reads: true, done: (r) => { const v = Math.round((r[0]!.value as number) * 100) / 100, who = String(r[0]!.who ?? ''); return `the ${word} ${flat(c.name) || 'number'} is ${v}${who ? `: ${who}` : ''}`; } };
      }
      default: return undefined;
    }
  }
}
