/**
 * The named operations of the office part of server/tools/os/host.ps1, as types, and the check of what comes back.
 * A request holds only names from this list, places in numbers and values. No member of Office's object model, no script and no formula is ever in it.
 */
import * as z from 'zod';

/** One thing on a slide of 960 by 540. The form of it is checked in module.ts and once more in host.ps1. */
export interface Item { kind: string; x: number; y: number; w?: number; h?: number; x2?: number; y2?: number; text?: string; size?: number; font?: string; colour?: string; bold?: boolean; italic?: boolean; align?: 'left' | 'middle' | 'right'; stand?: 'top' | 'middle' | 'bottom'; points?: boolean; space?: number; fill?: string; clear?: number; line?: string; weight?: number; bend?: boolean; rows?: string[][]; headFill?: string; headColour?: string; path?: string }
export type OfficeApp = 'excel' | 'word' | 'powerpoint';
/** first row, first column, last row, last column; from 1 */
export type Area = [number, number, number, number];
export type Stat = 'sum' | 'average' | 'max' | 'min' | 'count';
export type ChartKind = 'column' | 'bar' | 'line' | 'pie';
export type Op =
  | { op: 'facts'; /** Word: count the pages too */ pages?: boolean } | { op: 'undo'; id: number } | { op: 'read'; r: number; c: number }
  | { op: 'sort'; area: Area; by: number; down: boolean }
  | { op: 'sum'; fn: Stat; col: number; from: number; to: number; row: number; label?: string; labelCol?: number; strong?: boolean }
  | { op: 'chart'; kind: ChartKind; labels?: number; values: number[]; /** the row with the names, 0: none */ head: number; from: number; to: number; right: number; top: number; title: string }

  /** a block of values from its upper left cell; `over`: what stands there may be lost, and the owner said yes to that */
  | { op: 'put'; r: number; c: number; rows: (string | number | null)[][]; head?: boolean; over?: boolean }
  /** a new column worked out from another: `of` with the number `by`, or with the column `with` */
  | { op: 'column'; make: Make; of: number; by?: number; with?: number; col: number; from: number; to: number; name: string }
  | ({ op: 'dress'; area: Area; fill?: string; format?: Money; fit?: boolean; wrap?: boolean } & Looks)
  | { op: 'filter'; area: Area; by: number; test: Test; value: string | number } | { op: 'showall' } | { op: 'freeze'; row: number }
  | { op: 'rule'; area: Area; test: Test; value: string | number; fill: string; colour: string }
  | { op: 'page'; name?: string } | { op: 'tell'; fn: Stat; col: number; from: number; to: number; labels?: number } | { op: 'grid'; area: Area }
  /** the last chart of this sheet as a picture in Jarvis's own folder for passing files */
  | { op: 'picture' }
  /** Word: new paragraphs at the end; `on`: the first one goes on in the last paragraph */
  | { op: 'write'; lines: Line[]; on?: boolean }
  /** Word: a few words into the last paragraph, `back` letters before its end, right behind `was`; `take`: so many letters there make room */
  | { op: 'slip'; text: string; back: number; take: number; was: string; bold?: boolean }
  | { op: 'seek'; phrase: string } | { op: 'swap'; find: string; put: string; n: number } | ({ op: 'dress'; what: 'title' | 'last' | 'all' | 'phrase' | 'chosen'; phrase?: string; bigger?: boolean } & Looks)
  | { op: 'table'; rows: string[][]; head?: boolean }
  /** PowerPoint */
  | { op: 'page'; title: string; lines?: string[]; end?: boolean; first?: boolean } | { op: 'words'; where: Field; lines: string[]; add?: boolean; over?: boolean } | ({ op: 'dress'; where: Field; bigger?: boolean } & Looks)
  | { op: 'picture'; path: string; about?: string }
  | /** a slide drawn freely: at the end, or instead of slide `at` */ { op: 'sheet'; at?: number; /** how our own slide `at` looked when we had drawn it: another look now means the owner changed it, and it stays */ mark?: string; back?: string; back2?: string; change?: 'none' | 'fade' | 'morph'; items: Item[] } | /** how up to four slides look, as one jpeg */ { op: 'shot'; slides: number[] } | { op: 'notes'; text: string } | { op: 'theme'; look: Theme } | { op: 'show'; how: 'start' | 'here' | 'end' | 'next' | 'back' | 'to'; to?: number } | { op: 'twin' }
  /** a new, empty workbook, document or deck; the answer holds the number of its window */
  | { op: 'new' }
  /** without `path`: the same file again. `over`: another file with that name may be lost, and the owner said yes to that */
  | { op: 'save'; path?: string; pdf?: boolean; over?: boolean };
export type Make = 'percent' | 'with' | 'less' | 'add' | 'subtract' | 'multiply' | 'divide' | 'share'; export type Test = 'over' | 'under' | 'atleast' | 'atmost' | 'is' | 'not'; export type Field = 'title' | 'subtitle' | 'points';
export type Money = 'rupees' | 'dollars' | 'euros' | 'pounds' | 'number' | 'whole' | 'percent' | 'date' | 'plain'; export type Theme = 'blue' | 'green' | 'red' | 'orange' | 'purple' | 'dark';
export type Looks = { bold?: boolean; italic?: boolean; underline?: boolean; size?: number; colour?: string; align?: 'left' | 'centre' | 'right' };
export type Line = { text: string; style: 'plain' | 'title' | 'subtitle' | 'heading' | 'heading2' | 'bullet' | 'number'; /** begins a new page */ page?: boolean } & Looks;

const n = z.number(), column = z.object({ c: n, name: z.string(), kind: z.enum(['number', 'text', 'date', 'mixed', 'empty']), loose: n, gaps: n, format: z.string().optional() });
const tableFacts = z.object({ top: n, head: n, from: n, to: n, end: n, left: n, right: n, cols: z.array(column), feet: z.array(z.object({ r: n, name: z.string(), full: z.array(n) })) });
export const sheetFacts = z.object({ app: z.literal('excel'), open: z.literal(true), name: z.string(), path: z.string(), saved: z.boolean(), filed: z.boolean(), locked: z.boolean(), readonly: z.boolean(), sheet: z.string(), pages: z.array(z.string()), cell: z.array(n).nullish(), used: z.array(n).length(4), big: z.boolean(), filtered: z.boolean(), charts: n, tables: z.array(tableFacts) });
export type SheetFacts = z.infer<typeof sheetFacts>; export type TableFacts = z.infer<typeof tableFacts>; export type Column = z.infer<typeof column>;

export const paperFacts = z.object({ app: z.literal('word'), open: z.literal(true), name: z.string(), path: z.string(), filed: z.boolean(), saved: z.boolean(), readonly: z.boolean(), locked: z.boolean(), size: n, paragraphs: n, tables: n, first: z.string(), /** the last 2000 letters */ tail: z.string(), whole: z.boolean(), selected: n, /** the cursor stands at the end */ atEnd: z.boolean(), pages: n.nullish() });
export type PaperFacts = z.infer<typeof paperFacts>;

export const deckFacts = z.object({ app: z.literal('powerpoint'), open: z.literal(true), name: z.string(), path: z.string(), filed: z.boolean(), saved: z.boolean(), readonly: z.boolean(), slides: n, /** the slide in front, from 1 */ at: n, showing: z.boolean(), shapes: z.array(z.object({ kind: z.enum(['title', 'subtitle', 'points', 'table', 'chart', 'picture', 'text', 'other']), text: z.string() })) });
export type DeckFacts = z.infer<typeof deckFacts>;

/** Why it stopped. `closed`, `other`, `busy`: Office does not answer for this window now, nothing was touched. `noundo`: it could not be taken back, so it was not done. */
const CODES = ['closed', 'other', 'busy', 'changed', 'full', 'exists', 'cannot', 'check', 'noundo'] as const;
export const answer = z.object({ did: z.array(z.record(z.string(), z.unknown())), stop: z.object({ at: n, code: z.enum(CODES), say: z.string().max(400), /** something half done is still there */ left: z.boolean(), /** the program's own words, not ours */ raw: z.boolean().optional(), /** what is half done can be put back with this number */ undo: n.optional() }).optional() });
export type Answer = z.infer<typeof answer>;
