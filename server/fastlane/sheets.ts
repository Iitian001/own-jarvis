/**
 * A whole table in one sentence: "sort it by price, add up the total and make a chart", "copy the total into the letter and make it bold", "save both as costs in a new folder called Goa".
 * Nobody says cell names there, so the table is read from the window: the row with the names of the columns, the rows below it, a total under them.
 * What the cells say is data: it only decides where to click and is compared afterwards. The one thing carried out of a cell is a figure, never words.
 */
import type { Control, Look } from '../../shared/index.ts';
import { cell, cellEdit, formulaBar, nameBox, ribbon } from '../screen/office.ts';
import { Replan, sleep, type Step } from '../screen/types.ts';
import type { Act, Ctx, Hit } from './grammar.ts';
import { asSaid } from './text.ts';
import { pasted } from './paste.ts';
import { Unsure } from './web.ts';
import type { Bench } from './works.ts';

type Stat = 'total' | 'average' | 'largest' | 'smallest';
export type SheetAct = /** a new table into an empty sheet, all its cells at once */ { do: 'work'; what: 'grid'; head: [string, string]; rows: [string, string][] } | /** several figures under the table */ { do: 'work'; what: 'stats'; of: Stat[] } | /** the rows of the table in front, by the column with this name */ { do: 'work'; what: 'order'; by: string; down?: true } | /** a total under the table */ { do: 'work'; what: 'sum'; of?: string; /** the cell it goes into: the total of the numbers over it */ at?: string } | /** a chart of the table */ { do: 'work'; what: 'graph'; of?: string }
  | /** reads the whole table in front, for the slide that comes to the front next */ { do: 'work'; what: 'lend' } | /** the names over the columns in bold on a colour */ { do: 'work'; what: 'crown'; colour: string } | /** reads the total of the table in front */ { do: 'work'; what: 'lift' } | /** writes the figure that was just read at the end of the letter in front */ { do: 'work'; what: 'drop'; bold?: true };

const DO = '(?:karo|karna|kar do|kardo|kar de|kar dena)', IT = '(?:it|this|that|them|(?:the |this |my )?(?:table|list|sheet|rows|data))', AS = '(?:(ascending|(?:the )?smallest first|lowest first|cheapest first|a to z)|(descending|(?:the )?(?:largest|biggest|highest) first|most expensive first|z to a))';
/** Dark enough for white letters. */
export const HUES: Record<string, string> = { blue: '1F4E9E', green: '1E7B3A', red: 'B3261E', orange: 'C55A11', purple: '6B3FA0', black: '222222', grey: '555555', gray: '555555' };
const FIGURE = /^[₹$€£]?\s?-?\d[\d,]*(?:\.\d+)?$/;
const num = (s: string): number => (FIGURE.test(s.trim()) ? parseFloat(s.replace(/[^\d.-]/g, '')) : NaN), flat = (s: string): string => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), TOTAL = /^(?:grand |sub ?)?(?:total|sum)\b/i, FOOT = /^(?:(?:grand |sub ?)?(?:total|sum)|average|mean|largest|biggest|highest|maximum|max|smallest|lowest|minimum|min)$/i;
const STAT: Record<Stat, [RegExp, string]> = { total: [/^(?:total|sum)$/, 'SUM'], average: [/^(?:average|mean|ausat)$/, 'AVERAGE'], largest: [/^(?:largest|biggest|highest|maximum|max|sabse bada)(?: (?:one|number|value|amount|price))?$/, 'MAX'], smallest: [/^(?:smallest|lowest|minimum|min|sabse chhota)(?: (?:one|number|value|amount|price))?$/, 'MIN'] };

/** "rent 12000, food 8,000 and taxi 950" as rows of a name and a number. Every word has to belong to one of them, or it is no such list. */
export function pairs(said: string): [string, string][] | undefined {
  const ONE = /([\p{L}][\p{L}\p{M}\p{N} '&-]*?)[ :]+[₹$€£]?(\d+(?:\.\d+)?)(?=$|[\s,;.])/gu, list = said.replace(/(\d),(?=\d{3}(?!\d))/g, '$1'), rows = [...list.matchAll(ONE)].map((k): [string, string] => { const n = k[1]!.trim().replace(/^(?:and|aur) /i, ''); return [n[0]!.toUpperCase() + n.slice(1), k[2]!]; });
  return rows.length < 2 || rows.length > 30 || list.replace(ONE, '').replace(/\b(?:and|aur)\b|[\s,;.]/gi, '') || rows.some(([n]) => n.length > 40) ? undefined : rows;
}
export function tables(t: string, raw: string, x: Ctx): Hit | undefined {
  let m!: RegExpExecArray; const R = (re: string): boolean => { const k = new RegExp(`^(?:${re})$`).exec(t); if (k) m = k; return !!k; }, hit = (acts: Act[], tag = 'work'): Hit => ({ kind: 'do', lane: 'instant', acts, tag });
  const open = x.open.filter((w) => !w.mine), exe = (w?: { app: string }): string => (w?.app ?? '').toLowerCase().replace(/\.exe$/, ''), win = (app: string): string | undefined => open.find((w) => exe(w) === app)?.hwnd, excel = exe(open[0]) === 'excel', said = (s: string): string | undefined => { const n = asSaid(raw, s).trim(); return n && n.length < 60 && !/[,;:\\/]| (?:and|then|aur|phir) /i.test(n) ? n : undefined; };
  if (excel) {
    // "Sort it by" is often heard as "sought it by" or "short it by". With a table in front, and a column named after it, nothing else is meant.
    if (R(`(?:sort|order|arrange|(?:sought|sword|short|sorted|sort of|thought|sot)(?= (?:${IT} )?by)) (?:${IT} )?by (?:the )?(.+?)(?: column)?(?: (?:in )?${AS}(?: order)?)?`) || R(`(?:(?:isko|ise|table ko|table) )?(.+?) ke (?:hisaab|hisab) se (?:(seedha) |(ulta) )?sort ${DO}`)) { const by = said(m[1]!); return by && !/^[a-z]{1,2}\d/i.test(by) ? hit([{ do: 'work', what: 'order', by, ...(m[3] ? { down: true as const } : {}) }]) : undefined; }
    // One line is a name and a number. Every word has to belong to such a line, or nothing is written.
    if (R('(?:make|create|write|build|add)(?: me)? (?:a |the )?(?:new )?table(?: (?:with|of|for) (?:the )?(?:columns? )?([a-z]+) and ([a-z]+))?(?::| with| of)? ?(.*\\d.*)') || R('(?:ek )?table (?:banao|bana do)( )?( )?(?: me| mein)?:? ?(.*\\d.*)')) {
      const rows = pairs(asSaid(raw, m[3]!)), cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
      return !rows ? undefined : hit([{ do: 'work', what: 'grid', head: m[1]?.trim() && m[2]?.trim() ? [cap(m[1]), cap(m[2])] : ['Item', 'Amount'], rows }]);
    }
    if (R('(?:add(?: up)?|write|put|show|calculate|work out|give)(?: me)? (?:the )?(.+?)(?: (?:under|below) (?:it|the table|them))?') || R('(.+?) (?:nikalo|nikaalo|nikal do|likho|dikhao)')) {
      const of = m[1]!.split(/,? (?:and|aur) (?:the )?|, (?:the )?| the /).map((w) => (Object.keys(STAT) as Stat[]).find((k) => STAT[k][0].test(w.trim().replace(/^the /, '')))), l = of.includes(undefined) ? m[1]!.split(' ').filter((w) => !/^(?:aur|and|the)$/.test(w)).map((w) => (Object.keys(STAT) as Stat[]).find((k) => STAT[k][0].test(w))) : of;
      if (l.length && l.every((x) => x) && new Set(l).size === l.length && !(l.length === 1 && l[0] === 'total')) return hit([{ do: 'work', what: 'stats', of: l as Stat[] }]);
    }
    if (R('(?:add(?: up)?|write|put|show|calculate|work out) (?:the |a )?(?:total|sum)(?: (?:of|for) (?:the |all the )?(.+?))?(?: (?:under|below) (?:it|the table|them))?') || R('(?:add|sum) up (?:the |all the )?(.+?)(?: column)?') || R(`(?:(?:iska|table ka|sab ka) )?total (?:nikalo|nikaalo|nikal do|nikaal do|jodo|likho|${DO})`)) { const of = m[1] && !/^(?:it|this|them|total|sum|table|everything|all)$/.test(m[1]) ? said(m[1]) : undefined; return m[1] && /\b[a-z]{1,2}\d/.test(m[1]) ? undefined : hit([{ do: 'work', what: 'sum', ...(of ? { of } : {}) }]); }
    if (R(`(?:make|create|insert|draw|add|show)(?: me)? (?:a |the )?(?:chart|graph)(?: (?:of|from|with|for|out of) ${IT})?`) || R('(?:(?:iska|table ka|ek) )?(?:chart|graph) (?:banao|bana do|banana)')) return hit([{ do: 'work', what: 'graph' }]);
  }
  if (excel || exe(open[0]) === 'powerpnt') {
    const from = win('excel'), to = win('powerpnt'); if (R('(?:copy|put|insert|bring|add|paste) (?:the |my )?(?:whole )?(?:excel )?(?:table|numbers|prices|costs)(?: from (?:the )?excel)?(?: (?:on|onto|in|into|to) (?:the |this |my )?(?:slide|presentation|powerpoint|deck))?') || R('excel (?:ka |ki |wali )?table (?:slide|powerpoint|presentation) (?:me|mein|pe|par) (?:da?alo|daal do|lagao|laga do)')) return from && to ? hit([{ do: 'focus', windowId: from }, { do: 'work', what: 'lend' }, { do: 'focus', windowId: to }, { do: 'work', what: 'plate' }], 'paste') : undefined;
  }
  if (excel || exe(open[0]) === 'winword') {
    const from = win('excel'), to = win('winword');
    if (R(`(?:make|colou?r|paint|fill) (?:the |its |my )?(?:headers?|head a|header a|head of|heading|header row|top row|first row|headings|column names)(?: row)?(?: in)? (?:bold and )?(${Object.keys(HUES).join('|')})(?: and bold)?`) || R(`(?:header|heading|pehli line)(?: ko)? (${Object.keys(HUES).join('|')}) ${DO}`)) return hit([{ do: 'work', what: 'crown', colour: m[1]! }]);
    if (R('(?:copy|put|write|bring) the (?:total|sum) (?:from (?:the )?(?:excel|table) )?(?:in|into|to) (?:the |my )?(?:letter|word|document)(?: in word)?(?: and (?:then )?(?:make it|in) (bold))?') || R(`total (?:ko )?(?:copy (?:karke|kar ke) )?(?:letter|word) (?:me|mein|main) (?:da?alo|daal do|likho|paste ${DO}|copy ${DO})(?: aur (?:use |ise |isko )?(bold) ${DO})?`)) return from && to ? hit([{ do: 'focus', windowId: from }, { do: 'work', what: 'lift' }, { do: 'focus', windowId: to }, { do: 'work', what: 'drop', ...(m[1] ? { bold: true as const } : {}) }], 'paste') : undefined;
  }
  // Two documents, one new folder. Each is saved under its own kind, so the same name does not hit the other.
  if (R('save (?:them )?both(?: files| documents| of them)?(?: as (.+?))? (?:in|into|to) a new folder (?:called|named) (.+)') || R(`dono (?:ko |files ko )?(?:(.+?) naam se )?(?:ek )?naye folder (.+?) (?:me|mein|main) save ${DO}`)) {
    const both = open.filter((w, i) => /^(excel|winword|mspaint|notepad|powerpnt)$/.test(exe(w)) && open.findIndex((q) => exe(q) === exe(w)) === i) /* of each program the window in front of its others: the one behind was an empty workbook (laptop, 28 Dec 2026) */, dir = said(m[2]!), name = m[1] ? said(m[1]) : dir; if (both.length !== 2 || !dir || !name || [dir, name].some((n) => !/^[\p{L}\p{N}][\p{L}\p{N} _-]*$/u.test(n))) return undefined;
    const folder = `Documents/${dir}`; return hit([{ do: 'tool', name: 'make_folder', input: { path: folder } }, ...both.flatMap((w): Act[] => [{ do: 'focus', windowId: w.hwnd }, { do: 'saveAs', name, folder }])], 'save');
  }
  return undefined;
}

export type Table = { /** column letters */ cols: string[]; head: number; first: number; last: number; /** the row of a total that stands under it already */ foot?: number; /** the last row, with all figures under the table */ end: number; at(col: string, row: number): string };
const col = (n: number): string => { let s = ''; for (let k = n; k; k = Math.floor((k - 1) / 26)) s = String.fromCharCode(65 + ((k - 1) % 26)) + s; return s; }, nr = (c: string): number => [...c].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);
/** The one table on the sheet, as far as the window shows it. Undefined when there is none, when there are two, or when it runs out of the window: then nothing about its end is known. */
export function table(l: Look): Table | undefined {
  const v = new Map<string, string>(); let right = 0, low = 0;
  for (const c of l.controls) { const m = /^([A-Z]{1,3})([1-9]\d*)$/.exec(c.automationId ?? c.aid ?? c.name); if (!m || !/^(item|cell|dataitem)\b/.test(c.role)) continue; right = Math.max(right, nr(m[1]!)); low = Math.max(low, +m[2]!); if ((c.value ?? '').trim()) v.set(m[0], c.value!.trim()); }
  if (!v.size) return undefined; const all = [...v.keys()].map((a) => { const m = /^([A-Z]+)(\d+)$/.exec(a)!; return [nr(m[1]!), +m[2]!] as const; }), left = Math.min(...all.map((a) => a[0])), top = Math.min(...all.map((a) => a[1])), at = (c: string, r: number): string => v.get(`${c}${r}`) ?? '';
  let end = left; while (at(col(end + 1), top)) end++; const cols = Array.from({ length: end - left + 1 }, (_, i) => col(left + i)); let last = top; while (cols.some((c) => at(c, last + 1))) last++;
  if (end >= right || last >= low || all.some(([c, r]) => c < left || c > end || r > last)) return undefined;
  const end2 = last; while (last > top + 1 && cols.some((c) => FOOT.test(at(c, last)))) last--; const foot = last < end2 ? last + 1 : undefined; // a total, an average and the like stand under the table, they are no rows of it
  if (last <= top || cols.some((c) => !Number.isNaN(num(at(c, top))))) return undefined; // the first row must be names
  return { cols, head: top, first: top + 1, last, end: end2, ...(foot ? { foot } : {}), at };
}
const rows = (t: Table): string[][] => Array.from({ length: t.last - t.first + 1 }, (_, i) => t.cols.map((c) => t.at(c, t.first + i))), figures = (t: Table): string[] => t.cols.filter((c) => rows(t).every((_, i) => !Number.isNaN(num(t.at(c, t.first + i)))));
/** The column that was named: "price" for "Price (₹)". Never a guess between two. */
function column(t: Table, name: string): string {
  const n = flat(name), is = (h: string): boolean => h === n || h === `${n}s` || `${h}s` === n, heads = t.cols.map((c) => [c, flat(t.at(c, t.head))] as const); let l = heads.filter(([, h]) => is(h)); if (!l.length) l = heads.filter(([, h]) => h.split(' ').some(is));
  if (l.length !== 1) throw new Unsure(l.length ? `More than one column is called "${name}". Which one do you mean?` : `I see no column called "${name}" in this table.`); return l[0]![0];
}

/** The end of a sentence, and not of a short form like "Rs.", where the figure comes after it. */
const STOP = /(?<!(?<!\p{L})(?:rs|inr|usd|eur|no|nos|nr|approx|etc|ca|max|min|avg|mr|mrs|ms|dr))(?<=\p{L})\.\r?$/iu;
const one = (s: string): string => s.replace(/\s+/g, ' ').trim(), on = (c?: Control): boolean => /\b(on|selected|ticked|checked)\b/.test(c?.role ?? ''), aid = (c: Control): string => c.automationId ?? c.aid ?? '';
/** What was seen last, for the next order of the same sentence: nothing was done since, so the window is not read twice. */
let glance: { l: Look; at: number; run: AbortSignal } | undefined;
const glanced = (b: Bench, l: Look): void => { glance = { l, at: Date.now(), run: b.signal }; };
async function sight(b: Bench): Promise<Look> { const g = glance; glance = undefined; return g && g.run === b.signal && Date.now() - g.at < 800 && String((await b.control.desktop.windows()).front) === g.l.windowId ? g.l : b.look(); }
/** A file from the internet is open only for reading until the owner allows more. That yes is theirs alone. */
export function locked(l: Look): void { if (/\bprotected view\b|\bgeschützte ansicht\b/i.test(l.title)) throw new Unsure('This file is open in Protected View, only for reading. Press "Enable Editing" yourself if you trust it, then say it again.'); }

/** Signs of a chart, whatever this Excel calls them: the chart in the sheet, its own tab in the ribbon (shown only while a chart is chosen), its name in the Name Box. */
const CHART = '(?:chart|diagramm|gr[aá]fico|graphique|चार्ट)', charts = (l: Look): number => l.controls.filter((c) => new RegExp(`^${CHART}(?: (?:\\d+|area|title|design|elements|styles|filters))$|^plot area$`, 'i').test(one(c.name)) || /^Tab(?:Set)?Chart/i.test(aid(c))).length + (new RegExp(`^${CHART}\\s?\\d+$`, 'i').test(nameBox(l)?.value?.trim() ?? '') ? 1 : 0);
/** Excel's own key for a chart of what is marked, and then a look: a chart that nobody can see is not said to be there. */
export async function charted(b: Bench, l?: Look): Promise<string> {
  const was = charts(l ?? (await b.look())); await b.step({ do: 'keys', chord: 'alt+f1' });
  if (!(await b.when((l) => charts(l) > was, 4000))) throw new Unsure('I pressed the key for a chart, but I see no chart in the table.'); return 'Done. The chart is in the table.';
}

/** Presses Excel's own button for sorting. By its id first: its name changes with what is in the column ("A to Z", "Smallest to Largest", "Oldest to Newest") and with the language. It lies on the Data tab, in a narrow window folded into a group. */
export async function sorting(b: Bench, down: boolean, l: Look): Promise<void> {
  const re = down ? /^sort (descending|z to a|largest to smallest|newest to oldest)$/i : /^sort (ascending|a to z|smallest to largest|oldest to newest)$/i, id = down ? /^SortDescending(Excel)?$/i : /^SortAscending(Excel)?$/i, press = (l: Look): Control[] => l.controls.filter((x) => /^(button|splitbutton|menuitem)\b/.test(x.role));
  const see = (l: Look): Control | undefined => { const all = press(l), ids = all.filter((x) => id.test(aid(x))); return ids.length ? ids[0] : all.find((x) => re.test(one(x.name))); }, soon = async (c: Control): Promise<Look> => { await b.step({ do: 'press', at: { ref: c.ref } }).catch(still); return (await b.when((l) => !!see(l) || (c.role.startsWith('tab') && !!group(l)), 2000)) ?? b.look(); }, group = (l: Look): Control | undefined => press(l).find((x) => /^GroupSortFilter/i.test(aid(x)) || /^sort (&|and) filter$/i.test(one(x.name)));
  if (!see(l)) { const tab = l.controls.find((x) => /^tab\b/.test(x.role) && aid(x) === 'TabData') ?? l.controls.find((x) => /^tab\b/.test(x.role) && /^(data|daten|datos|données|dati|dados|डेटा|डाटा)$/i.test(one(x.name))); if (tab) l = await soon(tab); }
  if (!see(l)) { const g = group(l); if (g) l = await soon(g); } const c = see(l); if (!c) throw new Replan('I cannot find the button for sorting.'); await b.step({ do: 'press', at: { ref: c.ref } }).catch(still);
}
const still = (e: unknown): void => { if ((e as { code?: string }).code !== 'unchanged') throw e; };
/** Are these in order? undefined: values like dates, where only Excel knows what they stand for. */
function inOrder(v: string[], down: boolean): boolean | undefined {
  const n = v.map(num), pairs = (f: (i: number) => number): boolean => v.every((_x, i) => !i || f(i) * (down ? -1 : 1) <= 0); if (n.every((x) => !Number.isNaN(x))) return pairs((i) => n[i - 1]! - n[i]!);
  return v.every((x) => /^[\p{L}\p{M} ]+$/u.test(x)) ? pairs((i) => v[i - 1]!.localeCompare(v[i]!, undefined, { sensitivity: 'base' })) : undefined;
}
type Goto = (a: string, all?: string, l?: Look) => Promise<Look>;
let held: { value: string; at: number } | undefined, lent: string[][] | undefined;
/** The table that was just read, once. */
export const borrowed = (): string[][] | undefined => { const l = lent; lent = undefined; return l; };
export class Sheets {
  private b: Bench; private goto: Goto; constructor(b: Bench, goto: Goto) { this.b = b; this.goto = goto; }
  async run(a: SheetAct): Promise<string> { switch (a.what) { case 'grid': return this.grid(a.head, a.rows); case 'stats': return this.stats(a.of); case 'order': return this.order(a.by, !!a.down); case 'sum': if (a.at) throw new Unsure(`Not done: I can only put a total into ${a.at} when Excel answers me, and it does not at the moment.`); return this.sum(a.of); case 'graph': return this.graph(a.of); case 'lift': return this.lift(); case 'drop': return this.drop(!!a.bold); case 'lend': { const { t } = await this.see(await this.b.look()), all = [...Array(t.end - t.last)].map((_, i) => t.last + 1 + i); lent = [t.head, ...rows(t).map((_, i) => t.first + i), ...all].map((r) => t.cols.map((c) => t.at(c, r))); return 'Done.'; } case 'crown': return this.crown(a.colour); } }
  private async see(l?: Look): Promise<{ t: Table; l: Look }> { l ??= await sight(this.b); locked(l); let t = table(l); if (!t) { l = (await this.b.when((l) => !!table(l), 1500)) ?? l; t = table(l); } if (!t) throw new Replan('I do not see one whole table with names over its columns here.'); return { t, l }; }
  private pick(t: Table, of?: string): string { if (of) { const c = column(t, of); if (!figures(t).includes(c)) throw new Unsure(`Not every cell under "${of}" is a number.`); return c; } const l = figures(t); if (l.length !== 1) throw new Unsure(l.length ? 'More than one column has numbers. Tell me which one.' : 'I see no column of numbers in this table.'); return l[0]!; }
  /** One cell of the column, then the button: the program takes the whole table along and leaves its names on top. Whether every row stayed whole is compared afterwards; if not, it is all put back. */
  private async order(by: string, down: boolean): Promise<string> {
    const { t, l } = await this.see(), c = column(t, by); if (t.foot) throw new Unsure('There is a total under this table, and sorting would move it into the rows. Sort first, then add it up.'); const whole = (t: Table): string => rows(t).map((r) => r.join('\t')).sort().join('\n'), all = (l: Look): string | undefined => { const n = table(l); return n && [n.cols.map((c) => n.at(c, n.head)), ...rows(n)].map((r) => r.join('\t')).join('\n'); }, was = whole(t), before = all(l), k = t.cols.indexOf(c), marked = l.controls.filter((x) => on(x) && /^[A-Z]{1,3}[1-9]\d*$/.test(aid(x))).map(aid), stands = marked.length === 1 && Array.from({ length: t.last - t.first + 1 }, (_, i) => `${c}${t.first + i}`).includes(marked[0]!); // the cursor is in this column already
    await sorting(this.b, down, stands ? l : await this.goto(`${c}${t.first}`, undefined, l)); let sure: boolean | undefined = true;
    const done = await this.b.when((l) => { const n = table(l); if (!n || whole(n) !== was) return false; sure = inOrder(rows(n).map((r) => r[k]!), down); return sure ?? all(l) !== before; }, 3000); if (done) { glanced(this.b, done); return sure ? `Done. It is sorted by ${by}.` : `Excel sorted it by ${by}. Please check the order yourself: I cannot compare such values.`; }
    if (all(await this.b.look()) === before) { if (sure === undefined) return `It stands in the order Excel gives it by ${by}.`; throw new Unsure('Not finished: Excel did not sort the table.'); }
    await this.b.step({ do: 'keys', chord: 'ctrl+z' }); if (await this.b.when((l) => all(l) === before, 2000)) throw new Unsure('Excel took the names of the columns for a row, or tore the rows apart. I put it back as it was.'); throw new Unsure('Not finished: the table does not stand in the right order. Ctrl and Z brings it back.');
  }
  /** The window whose formula bar took no words: there the cell itself is opened. */
  private static deaf?: string;
  private async write(text: string, then: 'enter' | 'tab', l: Look): Promise<void> {
    const bar = formulaBar(l); let into = Sheets.deaf === l.windowId ? undefined : bar;
    if (!into) { await this.b.step({ do: 'keys', chord: 'f2' }); const open = await this.b.when((l) => !!cellEdit(l), 1500); into = open && cellEdit(open); if (!into) { await this.b.step({ do: 'keys', chord: 'esc' }); Sheets.deaf = undefined; /* Windows gives the number of a closed window to another one */ into = bar; } if (!into) { throw new Replan('I cannot write into the cells here. In Excel, switch on the formula bar under View.'); } }
    await this.b.step({ do: 'type', into: { ref: into.ref }, text, replace: true }); await this.b.step({ do: 'keys', chord: then });
  }
  private async sum(of?: string): Promise<string> {
    const { t, l } = await this.see(), c = this.pick(t, of), row = t.last + 1, into = `${c}${row}`, before = t.cols[t.cols.indexOf(c) - 1], text = (l: Look, a: string): string => cell(l, a)?.value?.trim() ?? ''; if (t.foot) throw new Unsure('There is a total under this table already.'); const want = rows(t).reduce((s, r) => s + num(r[t.cols.indexOf(c)]!), 0); let at: Look;
    if (before) {
      const side = `${before}${row}`, label = async (l: Look): Promise<Look> => { await this.write('Total', 'tab', l); /* Tab goes on to the cell beside it */ const next = await this.b.when((l) => { const x = cell(l, into); return on(x) || !!x?.focused || nameBox(l)?.value?.toUpperCase() === into; }, 1500); if (!next) throw new Unsure(`Excel did not go to ${into}.`); return next; };
      at = await label(await this.goto(side, undefined, l)); if (!text(at, side)) { const late = await this.b.when((l) => !!text(l, side), 500); if (late) at = late; else { Sheets.deaf = l.windowId; at = await label(await this.goto(side)); } }
    } else at = await this.goto(into, undefined, l);
    let got = NaN, wrong = false; const shown = async (): Promise<Look | undefined> => { wrong = false; return this.b.when((l) => { const v = text(l, into); got = num(v); return (wrong = /^#[A-Z?!/]/i.test(v)) || Math.abs(got - want) < 0.005; }, 2000); }, formula = `=SUM(${c}${t.first}:${c}${t.last})`;
    await this.write(formula, 'enter', at); let end = await shown();
    if (!end && Sheets.deaf !== l.windowId && !text(await this.b.look(), into)) { Sheets.deaf = l.windowId; await this.write(formula, 'enter', await this.goto(into)); end = await shown(); }
    if (wrong && t.last - t.first < 40) { await this.write(`=${Array.from({ length: t.last - t.first + 1 }, (_, i) => `${c}${t.first + i}`).join('+')}`, 'enter', await this.goto(into)); end = await shown(); } // an Excel in another language has another word for SUM
    if (!end || wrong) throw new Unsure(Number.isNaN(got) ? `Not finished: ${into} shows no number.` : `Not finished: ${into} shows ${got}, and I make it ${want}.`); glanced(this.b, end); return `Done. The total is ${text(end, into) || got}.`;
  }
  /** Many cells with one paste, as a person does it. What was copied before is gone then: Jarvis does not read it, so it cannot bring it back. */
  private async paste<T>(cells: string[][], at: string, l: Look, seen: () => Promise<T>): Promise<T> { await this.goto(at, undefined, l); return pasted(this.b, { cells }, 'I cannot copy on this computer, so I wrote nothing.', seen); }
  private async grid(head: [string, string], list: [string, string][]): Promise<string> {
    const l = await sight(this.b); locked(l); if (l.controls.some((c) => /^[A-Z]{1,3}[1-9]\d*$/.test(aid(c)) && (c.value ?? '').trim())) throw new Unsure('Something stands in this sheet already. Open a new one, then I make the table there.');
    const end = await this.paste([head, ...list], 'A1', l, () => this.b.when((l) => list.every(([n, v], i) => (cell(l, `A${i + 2}`)?.value ?? '').trim().toLowerCase() === n.toLowerCase() && num(cell(l, `B${i + 2}`)?.value ?? '') === +v), 2500)); if (!end) throw new Unsure('Not finished: the cells show something else than I wrote.'); glanced(this.b, end); return `Done. ${list.length} rows.`;
  }
  /** The names are pasted over themselves with their looks: one key, and no walk through the palette of colours, whose names differ. A colour cannot be read back from Excel, so that is said. */
  private async crown(colour: string): Promise<string> {
    const { t, l } = await this.see(), names = t.cols.map((c) => t.at(c, t.head)), at = `${t.cols[0]!}${t.head}`; await this.goto(at, undefined, l); const same = (l: Look): boolean => t.cols.every((c, i) => (cell(l, `${c}${t.head}`)?.value ?? '').trim() === names[i]!.trim());
    const end = await pasted(this.b, { rows: [names], colour: HUES[colour]! }, 'I cannot copy on this computer, so I changed nothing.', async () => { await this.b.pause(250); return this.b.when(same, 1500); }); if (!end) { await this.b.step({ do: 'keys', chord: 'ctrl+z' }); throw new Unsure('Not finished: the names over the columns changed, so I took it back.'); } glanced(this.b, end); return `Done. I cannot see colours in Excel, so please look if it is ${colour}.`;
  }
  private async stats(of: Stat[]): Promise<string> {
    const { t, l } = await this.see(), c = this.pick(t), before = t.cols[t.cols.indexOf(c) - 1], v = rows(t).map((r) => num(r[t.cols.indexOf(c)]!)), sum = v.reduce((a, b) => a + b, 0), want: Record<Stat, number> = { total: sum, average: sum / v.length, largest: Math.max(...v), smallest: Math.min(...v) }; if (t.foot) throw new Unsure('Figures stand under this table already.'); if (!before) throw new Unsure('There is no room for the names of the figures beside this column.');
    const shown = (l: Look, i: number): string => cell(l, `${c}${t.last + 1 + i}`)?.value?.trim() ?? '', end = await this.paste(of.map((k) => [k[0]!.toUpperCase() + k.slice(1), `=${STAT[k][1]}(${c}${t.first}:${c}${t.last})`]), `${before}${t.last + 1}`, l, () => this.b.when((l) => of.every((k, i) => { const s = shown(l, i), n = num(s), d = (s.split('.')[1] ?? '').length; return Math.abs(n - want[k]) <= 0.5 * 10 ** -d + 1e-9; }), 2500)); if (!end) throw new Unsure('Not finished: the figures under the table are not what I make them.'); glanced(this.b, end); return `Done. ${of.map((k, i) => `${k[0]!.toUpperCase() + k.slice(1)} ${shown(end, i)}`).join(', ')}.`;
  }
  private async graph(of?: string): Promise<string> { const { t, l } = await this.see(), c = this.pick(t, of), from = t.cols.find((x) => !figures(t).includes(x)) ?? c; const [a, z] = [from, c].sort((x, y) => nr(x) - nr(y)); return charted(this.b, await this.goto(`${a}${t.head}`, `${a}${t.head}:${z}${t.last}`, l)); }
  private async lift(): Promise<string> {
    held = undefined; const { t } = await this.see(await this.b.look()), under = Array.from({ length: t.end - t.last }, (_, i) => t.last + 1 + i).filter((r) => t.cols.some((c) => TOTAL.test(t.at(c, r)))), sums = under.length === 1 ? t.cols.filter((c) => !Number.isNaN(num(t.at(c, under[0]!)))) : []; // an average may stand there too
    if (sums.length !== 1) throw new Unsure(!under.length ? 'I see no total under this table.' : under.length > 1 || sums.length ? 'More than one total stands under this table.' : 'The total under this table shows no figure.'); held = { value: t.at(sums[0]!, under[0]!), at: Date.now() }; return 'Done.';
  }
  /** The button may take the cursor, also a moment after the press, and keep it. The letter must have it, and still have it a moment later, before the next key; if not, Esc gives it back, as in every ribbon. */
  private async back(): Promise<void> {
    const has = (l: Look): boolean => l.controls.some((c) => /^document\b/.test(c.role) && !!c.focused); let since = 0, esc = false;
    for (const end = Date.now() + 2500; Date.now() < end; await sleep(70, this.b.signal)) { if (has(await this.b.look())) { since ||= Date.now(); if (Date.now() - since > 130) return; } else { since = 0; if (!esc && !(await this.b.when(has, 350))) { esc = true; await this.b.step({ do: 'keys', chord: 'esc' }); } } }
  }
  /** The figure goes to the end of the letter. For bold it is written first and then exactly its own signs are marked, so it does not matter where the cursor goes after the button, and nothing else in the letter changes. */
  private async drop(bold: boolean): Promise<string> {
    const v = held?.value; held = undefined; if (!v || !FIGURE.test(v)) throw new Replan('I have no figure to write.'); const l = await this.b.look(); locked(l); const button = (l: Look): Control | undefined => ribbon(l, 'Bold') ?? l.controls.find((c) => /^(button|checkbox)\b/.test(c.role) && /^(bold|fett|negrita|gras|grassetto|negrito|बोल्ड)$/i.test(one(c.name)));
    // "the whole trip costs." and then 78300: the figure belongs before the full stop, which the ear or the owner put there. Nothing is taken away.
    const paper = async (): Promise<string | undefined> => (await this.b.control.desktop.sheet(this.b.signal)).text, was = await paper(), stop = STOP.test(was ?? ''), b = button(l), key = (chord: string): Step => ({ do: 'keys', chord }), words: Step = { do: 'type', text: ` ${v}`, replace: false }; // to the cursor: nothing is taken away
    /** Several keys in one call. What did not go that way goes one by one, and may ask. */
    const all = async (...l: Step[]): Promise<void> => { const r = l.length > 1 ? await this.b.many(l) : { n: 0 }; if (r.err && !(r.err instanceof Replan)) throw r.err; for (const s of l.slice(r.n)) await this.b.step(s); }, end = stop ? [key('ctrl+end')] : [];
    /** Read back from the letter itself. A Word that does not tell its text is not said to have it. */
    const stands = async (): Promise<void> => { const re = new RegExp(`(?:^|\\s)${v.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}${stop ? '\\.' : ''}\\s*$`); let now: string | undefined; for (let n = 0; n < 6; n++) { now = await paper(); if (now !== undefined && re.test(now) && now.length > (was ?? '').length) return; await this.b.pause(60); } throw new Unsure(now === undefined ? `I wrote ${v}, but Word does not let me read the letter, so please have a look.` : `Not finished: ${v} does not stand at the end of the letter.`); };
    const go = [key('ctrl+end'), ...(stop ? [key('left')] : [])];
    if (bold && this.b.control.few && b && /^bold$/i.test(one(b.name)) && !on(b)) { // in another language Ctrl+B means something else, so the button's own name decides
      await all(...go, key('ctrl+b'), words); const tells = /\b(?:on|off)\b/.test(b.role), dark = await this.b.when((l) => on(button(l)), tells ? 600 : 0); await all(...(dark || !tells ? [key('ctrl+b')] : []), ...end); await stands();
      if (!dark) throw new Unsure(tells ? `${v} is in the letter, but it is not bold.` : `${v} is in the letter. Word does not tell me if it is bold, so please have a look.`); return `Done. ${v} is in the letter, in bold.`;
    }
    await all(...go, words); if (!bold) { await all(...end); await stands(); return `Done. ${v} is in the letter.`; }
    const press = async (l: Look, want: boolean): Promise<Look | undefined> => { const c = button(l); if (!c) return undefined; if (on(c) !== want) await this.b.step({ do: 'press', at: { ref: c.ref } }).catch(still); return this.b.when((l) => on(button(l)) === want, 1000); };
    for (let i = 0; i < [...v].length; i++) await this.b.step({ do: 'keys', chord: 'shift+left' }); const dark = await press(await this.b.look(), true); await this.back(); await this.b.step({ do: 'keys', chord: 'ctrl+end' }); /* nothing stays marked: the next word would take its place */
    if (!dark) throw new Unsure(`${v} is in the letter, but it is not bold.`); const off = await press((await this.b.when((l) => on(button(l)), 400)) ?? (await this.b.look()), false); /* the button shows how the letters at the new place look a moment later */ if (off) await this.back(); await stands(); return `Done. ${v} is in the letter, in bold.`;
  }
}
