/**
 * A whole table in one sentence: "sort it by price, add up the total and make a chart", "copy the total into the letter and make it bold", "save both as costs in a new folder called Goa".
 * Nobody says cell names there, so the table is read from the window: the row with the names of the columns, the rows below it, a total under them.
 * What the cells say is data: it only decides where to click and is compared afterwards. The one thing carried out of a cell is a figure, never words.
 */
import type { Control, Look } from '../../shared/index.ts';
import { cell, formulaBar } from '../screen/office.ts';
import { Replan } from '../screen/types.ts';
import type { Act, Ctx, Hit } from './grammar.ts';
import { asSaid } from './text.ts';
import { Unsure } from './web.ts';
import type { Bench } from './works.ts';

export type SheetAct = /** the rows of the table in front, by the column with this name */ { do: 'work'; what: 'order'; by: string; down?: true } | /** a total under the table */ { do: 'work'; what: 'sum'; of?: string } | /** a chart of the table */ { do: 'work'; what: 'graph'; of?: string }
  | /** reads the total of the table in front */ { do: 'work'; what: 'lift' } | /** writes the figure that was just read at the end of the letter in front */ { do: 'work'; what: 'drop'; bold?: true };

const DO = '(?:karo|karna|kar do|kardo|kar de|kar dena)', IT = '(?:it|this|that|them|(?:the |this |my )?(?:table|list|sheet|rows|data))', AS = '(?:(ascending|smallest first|lowest first|cheapest first|a to z)|(descending|largest first|biggest first|highest first|most expensive first|z to a))';
export const FIGURE = /^[₹$€£]?\s?-?\d[\d,]*(?:\.\d+)?$/;
const num = (s: string): number => (FIGURE.test(s.trim()) ? parseFloat(s.replace(/[^\d.-]/g, '')) : NaN), flat = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), TOTAL = /^(?:grand |sub ?)?(?:total|sum)\b/i;

export function tables(t: string, raw: string, x: Ctx): Hit | undefined {
  let m!: RegExpExecArray; const R = (re: string): boolean => { const k = new RegExp(`^(?:${re})$`).exec(t); if (k) m = k; return !!k; }, hit = (acts: Act[], tag = 'work'): Hit => ({ kind: 'do', lane: 'instant', acts, tag });
  const open = x.open.filter((w) => !w.mine), exe = (w?: { app: string }): string => (w?.app ?? '').toLowerCase().replace(/\.exe$/, ''), win = (app: string): string | undefined => open.find((w) => exe(w) === app)?.hwnd, excel = exe(open[0]) === 'excel', said = (s: string): string | undefined => { const n = asSaid(raw, s).trim(); return n && n.length < 60 && !/[,;:\\/]| (?:and|then|aur|phir) /i.test(n) ? n : undefined; };
  if (excel) {
    // "Sort it by" is often heard as "sought it by" or "short it by". With a table in front, and a column named after it, nothing else is meant.
    if (R(`(?:sort|order|arrange|(?:sought|sword|short|sorted|sort of|thought|sot)(?= (?:${IT} )?by)) (?:${IT} )?by (?:the )?(.+?)(?: column)?(?: (?:in )?${AS}(?: order)?)?`) || R(`(?:(?:isko|ise|table ko|table) )?(.+?) ke (?:hisaab|hisab) se (?:(seedha) |(ulta) )?sort ${DO}`)) { const by = said(m[1]!); return by && !/^[a-z]{1,2}\d/i.test(by) ? hit([{ do: 'work', what: 'order', by, ...(m[3] ? { down: true as const } : {}) }]) : undefined; }
    if (R('(?:add(?: up)?|write|put|show|calculate|work out) (?:the |a )?(?:total|sum)(?: (?:of|for) (?:the |all the )?(.+?))?(?: (?:under|below) (?:it|the table|them))?') || R('(?:add|sum) up (?:the |all the )?(.+?)(?: column)?') || R(`(?:(?:iska|table ka|sab ka) )?total (?:nikalo|nikaalo|nikal do|nikaal do|jodo|likho|${DO})`)) { const of = m[1] && !/^(?:it|this|them|total|sum|table|everything|all)$/.test(m[1]) ? said(m[1]) : undefined; return m[1] && /\b[a-z]{1,2}\d/.test(m[1]) ? undefined : hit([{ do: 'work', what: 'sum', ...(of ? { of } : {}) }]); }
    if (R(`(?:make|create|insert|draw|add|show)(?: me)? (?:a |the )?(?:chart|graph)(?: (?:of|from|with|for|out of) ${IT})?`) || R('(?:(?:iska|table ka|ek) )?(?:chart|graph) (?:banao|bana do|banana)')) return hit([{ do: 'work', what: 'graph' }]);
  }
  if (excel || exe(open[0]) === 'winword') {
    const from = win('excel'), to = win('winword');
    if (R('(?:copy|put|write|bring) the (?:total|sum) (?:from (?:the )?(?:excel|table) )?(?:in|into|to) (?:the |my )?(?:letter|word|document)(?: in word)?(?: and (?:then )?(?:make it|in) (bold))?') || R(`total (?:ko )?(?:copy (?:karke|kar ke) )?(?:letter|word) (?:me|mein|main) (?:da?alo|daal do|likho|paste ${DO}|copy ${DO})(?: aur (?:use |ise |isko )?(bold) ${DO})?`)) return from && to ? hit([{ do: 'focus', windowId: from }, { do: 'work', what: 'lift' }, { do: 'focus', windowId: to }, { do: 'work', what: 'drop', ...(m[1] ? { bold: true as const } : {}) }], 'paste') : undefined;
  }
  // Two documents, one new folder. Each is saved under its own kind, so the same name does not hit the other.
  if (R('save (?:them )?both(?: files| documents| of them)?(?: as (.+?))? (?:in|into|to) a new folder (?:called|named) (.+)') || R(`dono (?:ko |files ko )?(?:(.+?) naam se )?(?:ek )?naye folder (.+?) (?:me|mein|main) save ${DO}`)) {
    const both = [...new Map(open.filter((w) => /^(excel|winword|mspaint|notepad|powerpnt)$/.test(exe(w))).map((w) => [exe(w), w])).values()], dir = said(m[2]!), name = m[1] ? said(m[1]) : dir; if (both.length !== 2 || !dir || !name || [dir, name].some((n) => !/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(n))) return undefined;
    const folder = `Documents/${dir}`; return hit([{ do: 'tool', name: 'make_folder', input: { path: folder } }, ...both.flatMap((w): Act[] => [{ do: 'focus', windowId: w.hwnd }, { do: 'saveAs', name, folder }])], 'save');
  }
  return undefined;
}

export type Table = { /** column letters */ cols: string[]; head: number; first: number; last: number; /** the row of a total that stands under it already */ foot?: number; at(col: string, row: number): string };
const col = (n: number): string => { let s = ''; for (let k = n; k; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + ((k - 1) % 26)) + s; return s; }, nr = (c: string): number => [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
/** The one table on the sheet, as far as the window shows it. Undefined when there is none, when there are two, or when it runs out of the window: then nothing about its end is known. */
export function table(l: Look): Table | undefined {
  const v = new Map<string, string>(); let right = 0, low = 0;
  for (const c of l.controls) { const m = /^([A-Z]{1,3})([1-9]\d*)$/.exec(c.automationId ?? c.aid ?? c.name); if (!m || !/^(item|cell|dataitem)\b/.test(c.role)) continue; right = Math.max(right, nr(m[1]!)); low = Math.max(low, +m[2]!); if ((c.value ?? '').trim()) v.set(m[0], c.value!.trim()); }
  if (!v.size) return undefined; const all = [...v.keys()].map((a) => { const m = /^([A-Z]+)(\d+)$/.exec(a)!; return [nr(m[1]!), +m[2]!] as const; }), left = Math.min(...all.map((a) => a[0])), top = Math.min(...all.map((a) => a[1])), at = (c: string, r: number): string => v.get(`${c}${r}`) ?? '';
  let end = left; while (at(col(end + 1), top)) end++; const cols = Array.from({ length: end - left + 1 }, (_, i) => col(left + i)); let last = top; while (cols.some((c) => at(c, last + 1))) last++;
  if (end >= right || last >= low || all.some(([c, r]) => c < left || c > end || r > last)) return undefined;
  const foot = last > top + 1 && cols.some((c) => TOTAL.test(at(c, last))) ? last : undefined; if (foot) last--; if (last <= top || cols.some((c) => !Number.isNaN(num(at(c, top))))) return undefined; // the first row must be names
  return { cols, head: top, first: top + 1, last, ...(foot ? { foot } : {}), at };
}
const rows = (t: Table): string[][] => Array.from({ length: t.last - t.first + 1 }, (_, i) => t.cols.map((c) => t.at(c, t.first + i))), figures = (t: Table): string[] => t.cols.filter((c) => rows(t).every((_, i) => !Number.isNaN(num(t.at(c, t.first + i)))));
/** The column that was named: "price" for "Price (₹)". Never a guess between two. */
function column(t: Table, name: string): string {
  const n = flat(name), is = (h: string): boolean => h === n || h === `${n}s` || `${h}s` === n, heads = t.cols.map((c) => [c, flat(t.at(c, t.head))] as const); let l = heads.filter(([, h]) => is(h)); if (!l.length) l = heads.filter(([, h]) => h.split(' ').some(is));
  if (l.length !== 1) throw new Unsure(l.length ? `More than one column is called "${name}". Which one do you mean?` : `I see no column called "${name}" in this table.`); return l[0]![0];
}

/** Excel's own key for a chart of what is marked, and then a look: a chart that nobody can see is not said to be there. */
export async function charted(b: Bench): Promise<string> {
  const all = (l: Look): number => l.controls.filter((c) => /^chart (?:\d+|area|design)$/i.test(c.name.trim())).length, was = all(await b.look()); await b.step({ do: 'keys', chord: 'alt+f1' });
  if (!(await b.when((l) => all(l) > was, 4000))) throw new Unsure('I pressed the key for a chart, but I see no chart in the table.'); return 'Done. The chart is in the table.';
}
let held: { value: string; at: number } | undefined;
export class Sheets {
  private b: Bench; private goto: (a: string, all?: string) => Promise<void>; constructor(b: Bench, goto: (a: string, all?: string) => Promise<void>) { this.b = b; this.goto = goto; }
  async run(a: SheetAct): Promise<string> { switch (a.what) { case 'order': return this.order(a.by, !!a.down); case 'sum': return this.sum(a.of); case 'graph': return this.graph(a.of); case 'lift': return this.lift(); case 'drop': return this.drop(!!a.bold); } }
  private async see(): Promise<Table> { const l = await this.b.look(), t = table(l) ?? table((await this.b.when((l) => !!table(l), 1500)) ?? l); if (!t) throw new Replan('I do not see one whole table with names over its columns here.'); return t; }
  private pick(t: Table, of?: string): string { if (of) { const c = column(t, of); if (!figures(t).includes(c)) throw new Unsure(`Not every cell under "${of}" is a number.`); return c; } const l = figures(t); if (l.length !== 1) throw new Unsure(l.length ? 'More than one column has numbers. Tell me which one.' : 'I see no column of numbers in this table.'); return l[0]!; }
  /** One cell of the column, then the button: the program takes the whole table along and leaves its names on top. Whether every row stayed whole is compared afterwards. */
  private async order(by: string, down: boolean): Promise<string> {
    const t = await this.see(), c = column(t, by); if (t.foot) throw new Unsure('There is a total under this table, and sorting would move it into the rows. Sort first, then add it up.'); const was = rows(t).map((r) => r.join('\t')).sort().join('\n'), k = t.cols.indexOf(c); await this.goto(`${c}${t.first}`);
    const re = down ? /^sort (descending|z to a|largest to smallest)$/i : /^sort (ascending|a to z|smallest to largest)$/i, see = (l: Look): Control | undefined => l.controls.find((x) => /^(button|splitbutton|menuitem)\b/.test(x.role) && re.test(x.name.replace(/\s+/g, ' ').trim()));
    let b = see(await this.b.look()); if (!b) { await this.b.named({ do: 'press', at: { name: 'Data', role: 'tab' } }); b = see((await this.b.when((l) => !!see(l), 2000)) ?? (await this.b.look())); } if (!b) throw new Replan('I cannot find the button for sorting.');
    const right = (l: Look): boolean => { const n = table(l); if (!n) return false; const r = rows(n), v = r.map((x) => x[k]!), up = v.every((x, i) => !i || (Number.isNaN(num(x)) || Number.isNaN(num(v[i - 1]!)) ? v[i - 1]!.localeCompare(x, undefined, { sensitivity: 'base' }) : num(v[i - 1]!) - num(x)) * (down ? -1 : 1) <= 0); return up && r.map((x) => x.join('\t')).sort().join('\n') === was; };
    await this.b.step({ do: 'press', at: { ref: b.ref } }).catch((e: unknown) => { if ((e as { code?: string }).code !== 'unchanged') throw e; }); if (!(await this.b.when(right, 3000))) throw new Unsure('Not finished: the table does not stand in the right order. Ctrl and Z brings it back.'); return `Done. It is sorted by ${by}.`;
  }
  private async write(text: string, then: 'enter' | 'tab'): Promise<void> { const bar = formulaBar(await this.b.look()); if (!bar) throw new Replan('I cannot find the Excel formula bar.'); await this.b.step({ do: 'type', into: { ref: bar.ref }, text, replace: true }); await this.b.step({ do: 'keys', chord: then }); }
  private async sum(of?: string): Promise<string> {
    const t = await this.see(), c = this.pick(t, of), row = t.last + 1, into = `${c}${row}`, before = t.cols[t.cols.indexOf(c) - 1]; if (t.foot) throw new Unsure('There is a total under this table already.'); const want = rows(t).reduce((s, r) => s + num(r[t.cols.indexOf(c)]!), 0);
    if (before) { await this.goto(`${before}${row}`); await this.write('Total', 'tab'); /* Tab goes on to the cell beside it: no second jump */ } else await this.goto(into);
    await this.write(`=SUM(${c}${t.first}:${c}${t.last})`, 'enter'); let got = NaN; if (!(await this.b.when((l) => { got = num(cell(l, into)?.value ?? ''); return Math.abs(got - want) < 0.005; }, 2000))) throw new Unsure(Number.isNaN(got) ? `Not finished: nothing stands in ${into}.` : `Not finished: ${into} shows ${got}, and I make it ${want}.`); return `Done. The total is ${cell(await this.b.look(), into)?.value?.trim() ?? got}.`;
  }
  private async graph(of?: string): Promise<string> { const t = await this.see(), c = this.pick(t, of), from = t.cols.find((x) => !figures(t).includes(x)) ?? c; const [a, z] = [from, c].sort((x, y) => nr(x) - nr(y)); await this.goto(`${a}${t.head}`, `${a}${t.head}:${z}${t.last}`); return charted(this.b); }
  private async lift(): Promise<string> { held = undefined; const t = await this.see(), sums = t.foot ? t.cols.filter((c) => !Number.isNaN(num(t.at(c, t.foot!)))) : []; if (sums.length !== 1) throw new Unsure(t.foot ? 'More than one total stands under this table.' : 'I see no total under this table.'); const value = t.at(sums[0]!, t.foot!); held = { value, at: Date.now() }; return 'Done.'; }
  /** The button may take the cursor, also a moment after the press, and keep it. The letter must have it, and still have it a moment later; if not, Esc gives it back, as in every ribbon. */
  private async back(): Promise<void> {
    const has = (l: Look): boolean => l.controls.some((c) => /^document\b/.test(c.role) && !!c.focused); let since = 0, esc = false;
    for (const end = Date.now() + 2500; Date.now() < end; ) { const l = await this.b.look(); if (has(l)) { since ||= Date.now(); if (Date.now() - since > 220) return; } else { since = 0; if (!esc && !(await this.b.when(has, 350))) { esc = true; await this.b.step({ do: 'keys', chord: 'esc' }); } } await this.b.when(() => false, 60); }
  }
  /** The figure goes to the end of the letter. Bold is on only while it is written, so nothing else in the letter changes. */
  private async drop(bold: boolean): Promise<string> {
    const v = held?.value; held = undefined; if (!v || !FIGURE.test(v)) throw new Replan('I have no figure to write.'); await this.b.step({ do: 'keys', chord: 'ctrl+end' });
    const press = async (want: boolean): Promise<void> => { const is = (l: Look): Control | undefined => l.controls.find((c) => /^(button|checkbox)\b/.test(c.role) && /^bold$/i.test(c.name.trim())), on = (l: Look): boolean => /\bon\b/.test(is(l)?.role ?? ''); const l = await this.b.look(), c = is(l); if (!c) throw new Replan('I cannot find the button for bold.'); if (on(l) !== want) await this.b.step({ do: 'press', at: { ref: c.ref } }); };
    if (bold) { await press(true); await this.back(); } await this.b.step({ do: 'type', text: ` ${v}`, replace: false }); /* to the cursor: nothing is taken away */ if (bold) { /* a click for the cursor in between takes the bold away again: the button tells how the letters at the cursor really are */ if (!(await this.b.when((l) => l.controls.some((c) => /^(button|checkbox)\b/.test(c.role) && /^bold$/i.test(c.name.trim()) && /\bon\b/.test(c.role)), 700))) throw new Unsure(`${v} is in the letter, but it is not bold.`); await press(false); } return `Done. ${v} is in the letter.`;
  }
}
