/** From what the owner said to named operations for Word. Pure, as sheet.ts. */
import { Unsure } from '../fastlane/web.ts';
import type { Act } from '../fastlane/grammar.ts';
import type { Looks, Op, PaperFacts } from './ops.ts';
import type { Part } from './sheet.ts';

/** Words of a sentence that wait for a figure: a line of dots, a currency without a number, "the total is" with nothing behind it. */
const GAP = /(?:_{2,}|\.{4,}|…+|\[(?:total|amount|sum|figure|price)\]|\bX{2,}\b)/gi, MONEY = /(?:(?<!\p{L})(?:rs\.?|inr|usd|eur|rupees|dollars)|[₹$€£])(?=\s*(?:[,;.!?]|\s(?!\d)|$))/giu;
const WAITS = /(?<!\p{L})(?:totals?|sum|cost|costs|price|amount|bill|adds up to|comes to|came to|spent|kul|kharcha)(?:\s+(?:is|was|are|will be|would be|of|comes to|came to|cost|costs|hai))?(?=\s*(?:[,;.!?](?!\d)|$|\s+(?:for|in|and|so|which|including|altogether|only)(?!\p{L})))/giu;
/** The end of a sentence, and not of a short form like "Rs.", where the figure comes after it. */
const STOP = /(?<!(?<!\p{L})(?:rs|inr|usd|eur|no|nos|nr|approx|etc|ca|max|min|avg|mr|mrs|ms|dr))(?<=[\p{L}\p{N})])[.!?]\s*$/iu;
export type Spot = { /** letters from this place to the end of the letter */ back: number; take: number; text: string; was: string };
/** Where a figure belongs in the letter: into a gap that waits for it, else behind the words that ask for it, else at the end, before the full stop. Only the last paragraph with words in it is looked at. */
export function spot(f: Pick<PaperFacts, 'tail'>, figure: string): Spot {
  const all = f.tail, end = all.replace(/\s+$/u, '').length, from = all.lastIndexOf('\n', end - 1) + 1, p = all.slice(from, end), last = (re: RegExp): RegExpMatchArray | undefined => [...p.matchAll(re)].at(-1);
  const at = (i: number, take: number): Spot => { const a = from + i, before = all.slice(Math.max(0, a - 40), a), next = all[a + take] ?? '', own = /(?:(?<!\p{L})(?:rs\.?|inr|usd|eur|rupees|dollars)|[₹$€£])\s*$/iu.test(before) ? figure.replace(/^(?:[₹$€£]|rs\.?|inr|usd|eur)\s*/iu, '') : figure; return { back: all.length - a, take, text: `${before && !/[\s(₹$€£]$/u.test(before) ? ' ' : ''}${own}${/[\p{L}\p{N}]/u.test(next) ? ' ' : ''}`, was: before.slice(before.lastIndexOf('\n') + 1) }; };
  const gap = last(GAP); if (gap) return at(gap.index!, gap[0].length); const word = last(MONEY) ?? last(WAITS); if (word) return at(word.index! + word[0].length, 0);
  const stop = STOP.exec(p); return at(stop ? stop.index : p.length, 0);
}
/** "₹ 78,300.00" and "78300" are the same figure: what the sheet shows goes into the letter, unless it cannot be read as one. */
export const figure = (text: string, value: number): string => (/^[-₹$€£\s\p{L}.]*-?\d[\d.,\s]*[%\p{L}₹$€£]*$/u.test(text.trim()) ? text.trim() : String(Math.round(value * 100) / 100));

/** "size more" of the older orders, as the operations call it. */
export const looksFor = (l: { bold?: boolean; italic?: boolean; underline?: boolean; size?: number | 'more' | 'less'; bigger?: boolean; colour?: string }): Looks & { bigger?: boolean } => ({ ...(l.bold ? { bold: true } : {}), ...(l.italic ? { italic: true } : {}), ...(l.underline ? { underline: true } : {}), ...(typeof l.size === 'number' ? { size: l.size } : l.size ? { bigger: l.size === 'more' } : l.bigger === undefined ? {} : { bigger: l.bigger }), ...(l.colour ? { colour: l.colour } : {}) });
/** One order for the letter in front. Undefined: not for here. */
export function paperPart(f: PaperFacts, a: Act): Part | undefined {
  if (a.do !== 'work') return undefined; const dress = (what: 'title' | 'last' | 'all' | 'phrase' | 'chosen', l: Parameters<typeof looksFor>[0], name: string, phrase?: string): Part => ({ ops: [{ op: 'dress', what, ...(phrase ? { phrase } : {}), ...looksFor(l) }], will: `change how ${name} looks`, done: (r) => `${name} looks as you said${phrase && (r[0]!.n as number) > 1 ? `, in ${String(r[0]!.n)} places` : ''}` });
  if (a.what === 'look') return dress(a.part === 'here' ? 'chosen' : a.part, a, { title: 'the title', last: 'the last line', all: 'the letter', here: 'what is marked' }[a.part]);
  if (a.what === 'grid') return { ops: [{ op: 'table', rows: [a.head, ...a.rows], head: true }], will: 'write a table', done: () => 'the table is in the letter' };
  if (a.what !== 'office') return undefined; const o = a.order;
  switch (o.what) {
    case 'lines': { const first = o.lines[0]!; if (first.style === 'title' && f.tail.trim()) throw new Unsure('There is text in the letter already, and a title belongs above it. I write only at the end.'); const n = o.lines.length, what = n > 1 ? `the list with ${n} points` : first.style === 'plain' ? 'the paragraph' : `the ${first.style.startsWith('heading') ? 'heading' : first.style}`; return { ops: [{ op: 'write', lines: o.lines }], will: `write ${what}`, done: () => `${what} is in the letter` }; }
    case 'part': return dress(o.part, o, { title: 'the title', last: 'the last line', all: 'the letter' }[o.part]);
    case 'phrase': return dress('phrase', o, `"${o.phrase}"`, o.phrase);
    case 'table': return { ops: [{ op: 'table', rows: o.rows, head: true }], will: 'write a table', done: () => 'the table is in the letter' };
    default: return undefined;
  }
}
export const swap = (find: string, put: string, n: number): { ops: Op[]; will: string; done: Part['done'] } => ({ ops: [{ op: 'swap', find, put, n }], will: `replace "${find}" with "${put}"${n > 1 ? ` in ${n} places` : ''}`, done: () => `"${put}" stands there now${n > 1 ? `, in ${n} places` : ''}` });
