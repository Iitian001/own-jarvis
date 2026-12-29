/**
 * A whole presentation, made in the real PowerPoint while the owner watches: the model gives the content of every slide, this puts it there by the checked operations of host.ps1.
 * Without it the model pressed its way through PowerPoint's buttons, or built a web page instead (laptop, 28 Dec 2026).
 */
import fs from 'node:fs';
import path from 'node:path';
import * as z from 'zod';
import { defineTool, output, type RunHandle } from '../../shared/index.ts';
import { defineModule } from '../core/module.ts';
import { takePaper } from '../fastlane/office.ts';
import { controlOf, type ScreenControl } from '../screen/control.ts';
import { ownerWords } from '../screen/module.ts';
import { Refused, Replan, type Who } from '../screen/types.ts';
import { Unsure } from '../fastlane/web.ts';
import { freeFile, TAKEN, tookAnother } from '../tools/free-file.ts';
import { Places } from '../tools/places.ts';
import { officeLink, type OfficeLink } from './link.ts';
import { deckFacts, paperFacts, sheetFacts, type Answer, type Item, type Line, type Op } from './ops.ts';
import { sheetParts, type Work } from './sheet.ts';

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'a colour like #1A2B3C'), num = (lo: number, hi: number) => z.number().min(lo).max(hi), spot = num(-960, 1920);
const KINDS = ['title', 'text', 'box', 'round', 'oval', 'triangle', 'diamond', 'hexagon', 'chevron', 'pointer', 'line', 'arrow', 'table', 'picture'] as const, FLAT = new Set<string>(['line', 'arrow']);
const item = z.object({
  kind: z.enum(KINDS).describe('title: the title of the slide, at most one; text: words without a form; box, round (corners), oval, triangle, diamond, hexagon, chevron, pointer (block arrow): forms, with or without words; line, arrow: from x,y to x2,y2'),
  x: spot, y: spot, w: num(1, 1920).optional(), h: num(1, 1920).optional(), x2: spot.optional(), y2: spot.optional(), bend: z.boolean().optional().describe('line or arrow with a corner'),
  text: z.string().max(1500).optional().describe('a line break starts a new paragraph'), size: num(6, 300).optional(), font: z.string().max(60).optional(), colour: hex.optional().describe('of the letters, or of a line or arrow'), bold: z.boolean().optional(), italic: z.boolean().optional(), align: z.enum(['left', 'middle', 'right']).optional(), stand: z.enum(['top', 'middle', 'bottom']).optional(), points: z.boolean().optional().describe('a bullet before each paragraph'), space: num(0, 100).optional().describe('after each paragraph'),
  fill: hex.optional(), clear: num(0, 1).optional().describe('how much shines through the fill'), line: hex.optional().describe('the edge'), weight: num(0.25, 30).optional(),
  rows: z.array(z.array(z.string().max(300)).min(1).max(8)).min(1).max(15).optional().describe('table: the first row holds the names'), headFill: hex.optional(), headColour: hex.optional(), path: z.string().max(260).optional().describe('picture: full path of a file on this laptop'),
}).superRefine((q, c) => {
  const no = (m: string): void => { c.addIssue({ code: 'custom', message: `${q.kind}: ${m}` }); }; if (FLAT.has(q.kind)) { if (q.x2 === undefined || q.y2 === undefined || !q.colour) no('needs x2, y2 and colour'); return; } if (q.w === undefined || q.h === undefined) no('needs w and h');
  if ((q.kind === 'title' || q.kind === 'text') && !q.text?.trim()) no('needs text'); if (q.kind === 'picture' && !q.path) no('needs path'); if (q.kind === 'table') { if (!q.rows) no('needs rows'); else if (q.rows.some((r) => r.length !== q.rows![0]!.length)) no('all rows are equally long'); }
});
const slide = z.object({ back: hex.optional(), back2: hex.optional().describe('the ground runs from back at the top to back2 at the bottom'), items: z.array(item).min(1).max(80).describe('what comes later lies on top'), notes: z.string().max(3000).optional().describe('what the speaker says'), change: z.enum(['none', 'fade', 'morph']).optional().describe('how the show comes to this slide') }).refine((s) => s.items.filter((q) => q.kind === 'title').length < 2, 'A slide has one title.');
const base = z.object({ back: hex.optional(), font: z.string().max(60).optional(), titleFont: z.string().max(60).optional(), colour: hex.optional() }).describe('what holds for all slides where nothing else is said');
export const deckInput = z.object({ title: z.string().trim().min(1).max(110).describe('what it is about, for the owner'), name: z.string().trim().min(1).max(80).describe('name of the file, without .pptx'), base: base.default({}), slides: z.array(slide).min(1).max(6) });
export type Slide = z.infer<typeof slide>; export type Base = z.infer<typeof base>;

/** The operations of one slide: the drawing, then what the speaker says. */
export function slideOps(s: Slide, b: Base = {}, at?: number, mark?: string): Op[] {
  const items = s.items.map((q): Item => ({ ...q, ...(FLAT.has(q.kind) || q.kind === 'picture' ? {} : { font: q.font ?? (q.kind === 'title' ? b.titleFont : undefined) ?? b.font, colour: q.colour ?? b.colour }), ...(q.path ? { path: path.win32.normalize(q.path) } : {}) })), back = s.back ?? b.back;
  return JSON.parse(JSON.stringify([{ op: 'sheet', at, mark, back, back2: s.back2, change: s.change, items }, ...(s.notes?.trim() ? [{ op: 'notes', text: s.notes }] : [])])) as Op[]; // what is not said is left out
}
const nap = (ms: number, signal: AbortSignal): Promise<void> => new Promise((ok, no) => { const t = setTimeout(ok, ms); signal.addEventListener('abort', () => { clearTimeout(t); no(signal.reason as Error); }, { once: true }); });
const PROGRAM = { powerpoint: { exe: /^powerpnt(?:\.exe)?$/i, menu: /^(?:microsoft )?powerpoint(?: \d+)?$/i, name: 'PowerPoint', what: 'the presentation' }, excel: { exe: /^excel(?:\.exe)?$/i, menu: /^(?:microsoft )?excel(?: \d+)?$/i, name: 'Excel', what: 'the table' }, word: { exe: /^winword(?:\.exe)?$/i, menu: /^(?:microsoft )?word(?: \d+)?$/i, name: 'Word', what: 'the document' } } as const;
type Program = keyof typeof PROGRAM;
/** The window of PowerPoint, Excel or Word that answers. It is started when it is not open; what the owner has open there stays as it is. */
async function window(c: ScreenControl, link: OfficeLink, who: Who, app: Program = 'powerpoint'): Promise<number> {
  const P = PROGRAM[app], d = c.desktop, find = async (): Promise<number | undefined> => (await d.windows()).windows.find((w) => P.exe.test(w.app) && !w.admin && w.title)?.hwnd; let started = false;
  if (!(await find())) {
    const it = (await d.apps()).find((a) => P.menu.test(a.name)); if (!it) throw new Refused('now', `I cannot find ${P.name} on this laptop.`); started = true;
    for (let n = 0; ; n++) try { await c.act({ do: 'app', name: it.name }, 'desktop', who); break; } catch (e) { if (!(e instanceof Replan) || n > 3) throw e; await nap(300, who.signal); }
  }
  let why = 'It did not open.'; for (const end = Date.now() + 60_000; Date.now() < end; await nap(400, who.signal)) {
    const w = await find(); if (!w) continue; if (app !== 'powerpoint') await takePaper({ look: () => c.look('desktop', { signal: who.signal, run: who.run, bare: true }), act: (s) => c.act(s, 'desktop', who), signal: who.signal }); // on their first page Excel and Word answer nobody
    const r = await link.ask(app, w, [{ op: 'facts' }], 15_000).catch((e: unknown) => ({ did: [], stop: { at: 0, code: 'closed', say: (e as Error).message, left: false } }) as Answer); if (!r.stop) return w; why = r.stop.say;
    if (r.stop.code === 'busy' && !started) throw new Refused('now', `${P.name} has a window open that waits for an answer. Close it, then I make ${P.what}.`);
  }
  throw new Refused('now', `${P.name} does not answer me. ${why}`);
}

const label = z.string().trim().min(1).max(60);
export const tableInput = z.object({
  name: label.describe('name of the file, without .xlsx'), rows: z.array(z.array(z.union([z.string().max(300), z.number(), z.null()])).min(1).max(20)).min(2).max(300).describe('the first row holds the names over the columns'),
  sort: z.object({ by: label.describe('name of the column'), down: z.boolean().optional().describe('largest first') }).optional(), total: label.optional().describe('name of the column that gets a total under it'),
  chart: z.object({ of: label.describe('name of the column with the figures'), kind: z.enum(['column', 'bar', 'line', 'pie']).optional() }).optional(),
}).refine((a) => a.rows.every((r) => r.length === a.rows[0]!.length), 'All rows are equally long.').refine((a) => a.rows[0]!.every((h) => typeof h === 'string' && h.trim()), 'Every column needs a name.');

const part = z.object({
  style: z.enum(['title', 'subtitle', 'heading', 'heading2', 'plain', 'bullet', 'number']).optional().describe('plain when left out'), text: z.string().max(6000).optional(), rows: z.array(z.array(z.string().max(300)).min(1).max(8)).min(2).max(40).optional().describe('a table instead of text; the first row holds the names'),
  page: z.boolean().optional().describe('begins a new page'), bold: z.boolean().optional(), italic: z.boolean().optional(), colour: hex.optional(), size: z.number().int().min(6).max(72).optional(), align: z.enum(['left', 'centre', 'right']).optional(),
}).refine((q) => !!q.text?.trim() !== !!q.rows, 'Each part has either text or rows.').refine((q) => !q.rows || q.rows.every((r) => r.length === q.rows![0]!.length), 'All rows of a table are equally long.').refine((q) => !q.rows || !q.page, 'A table cannot begin a page: give that to the heading before it.');
export const paperInput = z.object({ name: z.string().trim().min(1).max(80).describe('name of the file, without .docx'), parts: z.array(part).min(1).max(150).describe('the whole document from top to bottom, one part for each paragraph, bullet or table'), pages: z.number().int().min(1).max(60).optional().describe('how many pages it must have, when the owner said so') });
/** The operations of a document: a few paragraphs at a time, so that it grows before the owner's eyes; a table is one of its own. */
export function paperOps(parts: z.infer<typeof paperInput>['parts']): Op[] {
  const l: Op[] = []; let lines: Line[] = []; const end = (): void => { if (lines.length) l.push({ op: 'write', lines }); lines = []; };
  for (const { rows, text, style, ...looks } of parts) if (rows) { end(); l.push({ op: 'table', rows, head: true }); } else { if (lines.length && (lines.length >= 5 || style === 'heading' || looks.page)) end(); lines.push({ text: text!.trim(), style: style ?? 'plain', ...looks }); }
  end(); return JSON.parse(JSON.stringify(l)) as Op[];
}

type Deck = { hwnd: number; file: string; base: Base; count: number; /** how each slide looked when it was drawn */ marks: Map<number, string> };
const HOW = 'You are the designer: there is no template, and nothing is chosen for you. A slide is an empty sheet, 960 wide and 540 high, 0,0 at the top left; letters are in the same measure. You decide ground, colours, fonts (only ones that Windows has), sizes, places, forms, drawings and tables, to suit this subject and these readers. Words on one plain colour are not a slide: nearly every slide shows something that explains or carries its point, drawn large from many forms with light and dark tones in layers (a scene, an object, a diagram that is really about this subject), or a table, or a picture of the owner; the cover and the end are the strongest. No two slides after each other have the same layout, yet all belong together by colours, type and one idea that runs through them. You get a picture of the slides back. Look at it as a strict designer would: too plain, words that are cut, too small or on top of something, crooked arrows, empty or crowded parts, wrong facts. Then draw those slides again.';

export default defineModule({
  id: 'office',
  register(ctx) {
    const places = new Places(ctx); let learned: Promise<void> | undefined; /** the one it made last: only in that one may a slide be replaced */ let last: Deck | undefined;
    const available = (): true | string => (officeLink() ? true : 'PowerPoint works on Windows only.');
    type Hand = { c: ScreenControl; who: Who; signal: AbortSignal; ask(ops: Op[]): Promise<Answer>; must(ops: Op[], what: string): Promise<Answer>; to(hwnd: number): void };
    const work = async <T>(t: { runId: string; signal: AbortSignal }, title: string, f: (h: Hand, link: OfficeLink, run: RunHandle) => Promise<T>, app: Program = 'powerpoint'): Promise<T> => {
      const P = PROGRAM[app];
      const run = ctx.runs.get(t.runId), c = controlOf(ctx.services), link = officeLink(); if (!run) throw new Error('This work has already ended.'); if (!link) throw new Error(`${P.name} works on Windows only.`); if (!c?.able) throw new Error(`I cannot do that now: ${c?.status().note ?? 'screen control is not running.'}`);
      await (learned ??= places.learn()); link.warm(); let hwnd = 0;
      return c.use(run, title, t.signal, async (signal) => {
        const ask = async (ops: Op[]): Promise<Answer> => { signal.throwIfAborted(); for (let n = 0; ; n++) { const r = await link.ask(app, hwnd, ops, 90_000); if (r.stop?.code !== 'busy' || r.stop.at > 0 || n > 20) return r; await nap(500, signal); } };
        return f({ c, signal, who: { run, by: 'model', ownerText: ownerWords(ctx, run), signal }, ask, to: (h) => { hwnd = h; }, must: async (ops, what) => { const r = await ask(ops); if (r.stop) throw new Refused('now', `${P.name} did not ${what}: ${r.stop.say}`); return r; } }, link, run);
      });
    };
    const front = async (h: Hand, hwnd: number): Promise<void> => { for (const s of [{ do: 'focus', windowId: String(hwnd) }, { do: 'window', what: 'max', windowId: String(hwnd) }] as const) await h.c.act(s, 'desktop', h.who).catch((e: unknown) => { if (!(e instanceof Replan)) throw e; }); }; // so that the owner sees it; the work does not need it
    /** Draws slides, saves, and gives back what the program itself says about them, with pictures. */
    const draw = async (h: Hand, d: Deck, list: { number: number; slide: Slide }[], report: (s: string) => void): Promise<ReturnType<typeof output>> => {
      const said: string[] = [], done: number[] = [];
      for (const { number: n, slide: s } of list) {
        report(`Slide ${n}: ${s.items.find((q) => q.kind === 'title')?.text ?? 'without a title'}`); const r = await h.ask(slideOps(s, d.base, n, n > d.count || !d.marks.size ? undefined : d.marks.get(n) ?? 'not mine'));
        if (r.stop && r.stop.at === 0) { said.push(`Slide ${n} was NOT drawn: ${r.stop.say}${r.stop.code === 'changed' ? ' Draw your version as a new slide at the end, or leave it.' : ''}`); if (n > d.count) break; if (!d.marks.has(n) && r.stop.code !== 'changed') d.marks.set(n, 'empty'); continue; } done.push(n); { const m = (r.did[0] as { mark?: unknown }).mark; if (typeof m === 'string') d.marks.set(n, m); } d.count = Math.max(d.count, n); if (r.stop) said.push(`Slide ${n}: its notes are missing: ${r.stop.say}`);
        const a = r.did[0] as { tight?: string[]; missing?: string[] }; for (const x of [a.tight ?? []].flat()) said.push(`Slide ${n}, ${x}`); for (const x of [a.missing ?? []].flat()) said.push(`Slide ${n}: this laptop has no font "${x}", so it shows another one.`);
      }
      if (!done.length) throw new Refused('now', said.join('\n') || 'Nothing was drawn.'); await h.must([{ op: 'save' }], 'save it');
      const f = deckFacts.safeParse((await h.must([{ op: 'facts' }], 'answer')).did[0]); if (!f.success || f.data.slides !== d.count || !f.data.saved || !fs.existsSync(d.file)) throw new Error(`It is not as planned: ${f.success ? `${f.data.slides} slides instead of ${d.count}` : 'PowerPoint gave no answer'}.`);
      const pics: string[] = []; for (let i = 0; i < done.length; i += 4) { const r = await h.ask([{ op: 'shot', slides: done.slice(i, i + 4) }]); const j = r.did[0]?.jpeg; if (typeof j === 'string') pics.push(j); }
      return output([{ type: 'text', text: [`Drawn and saved: slide ${done.join(', ')}. The presentation has ${d.count} slides now: ${d.file}${tookAnother(d.file) ? `.${TAKEN}` : ''}`, ...said, pics.length ? `The picture shows slide ${done.join(', ')}, row by row.` : 'I could not take a picture of them.'].join('\n') }, ...pics.map((data) => ({ type: 'image' as const, mediaType: 'image/jpeg', data }))], `Drew ${done.length === 1 ? 'slide' : 'slides'} ${done.join(', ')} of ${path.basename(d.file)}`);
    };
    ctx.tools.register(defineTool({
      name: 'make_presentation', title: 'Start a presentation in PowerPoint', core: true,
      description: `Starts a new presentation in the real PowerPoint, draws its first slides while the owner watches (one call takes up to 6; a whole talk is usually longer, so go on with draw_slides until the story is told), and saves it as .pptx in Documents/Jarvis. For every wish for a presentation, PPT or slides; never press through PowerPoint for that. Plan the whole story and its look first; look up facts that matter. ${HOW}`,
      input: deckInput, risk: 1, kind: 'local', reversible: true, timeoutMs: 15 * 60_000, available, preview: (a) => `Make a presentation in PowerPoint: ${a.title}\nSaved as ${a.name}.pptx in Documents/Jarvis`,
      run: (a, t) => work(t, `Making the presentation "${a.title.slice(0, 50)}"`, async (h, link) => {
        h.to(await window(h.c, link, h.who)); const hwnd = Number((await h.must([{ op: 'new' }], 'open a new presentation')).did[0]!.hwnd); h.to(hwnd); await front(h, hwnd);
        const dir = places.own; fs.mkdirSync(dir, { recursive: true }); const file = freeFile(dir, a.name, '.pptx'); await h.must([{ op: 'save', path: file }], 'save it');
        last = { hwnd, file, base: a.base, count: 1, marks: new Map() }; return draw(h, last, a.slides.map((s, i) => ({ number: i + 1, slide: s })), t.report);
      }),
    }));
    ctx.tools.register(defineTool({
      name: 'draw_slides', title: 'Draw slides in PowerPoint', core: true,
      description: 'Goes on with the presentation that make_presentation started: draws more slides at its end, or draws a slide again instead of the old one with that number (then give the whole slide). At most 6 at once. Same sheet, same freedom, and again a picture of them comes back.',
      input: z.object({ slides: z.array(z.object({ number: z.number().int().min(1).max(60), slide })).min(1).max(6) }), risk: 1, kind: 'local', reversible: false, timeoutMs: 15 * 60_000, available, preview: (a) => `Draw slide ${a.slides.map((s) => s.number).join(', ')} of ${last ? path.basename(last.file) : 'the presentation'}`,
      run: (a, t) => { const d = last; if (!d) throw new Error('There is no presentation of mine yet. Start with make_presentation.'); return work(t, `Drawing slides of ${path.basename(d.file)}`, async (h) => {
        h.to(d.hwnd); const f = deckFacts.safeParse((await h.must([{ op: 'facts' }], 'answer')).did[0]); if (!f.success || path.win32.basename(f.data.path).toLowerCase() !== path.basename(d.file).toLowerCase()) throw new Refused('now', 'My presentation is not open in that window any more.');
        d.count = f.data.slides; const list = [...a.slides].sort((x, y) => x.number - y.number); let n = d.count; for (const s of list) if (s.number > n) { if (s.number !== n + 1) throw new Error(`The next slide is number ${n + 1}.`); n++; } await front(h, d.hwnd); return draw(h, d, list, t.report);
      }); },
    }));
    ctx.tools.register(defineTool({
      name: 'make_document', title: 'Write a document in Word', core: true,
      description: 'Writes a whole new document in the real Word while the owner watches, with real headings, lists and tables, and saves it as .docx in Documents/Jarvis. For every wish for a Word document, letter, plan or report; never type it through the screen and never write an .rtf for that. Give the whole text, finished and in good order. How many pages Word counts comes back: about 450 words fill a page. When it is not as many as the owner wants, make it again with more or less text.',
      input: paperInput, risk: 1, kind: 'local', reversible: true, timeoutMs: 5 * 60_000, available, preview: (a) => `Write a document in Word: ${(a.parts.find((q) => q.text)?.text ?? a.name).slice(0, 80)} (${a.parts.length} parts)\nSaved as ${a.name}.docx in Documents/Jarvis`,
      run: (a, t) => work(t, `Writing "${a.name.slice(0, 50)}"`, async (h, link) => {
        let hwnd = await window(h.c, link, h.who, 'word'); h.to(hwnd); const facts = async () => { const f = paperFacts.safeParse((await h.must([{ op: 'facts', pages: true }], 'answer')).did[0]); if (!f.success) throw new Error('Word gave no answer that I understand.'); return f.data; };
        // The empty page Word has just opened is taken as it is; otherwise a new document, and what is open stays.
        const at = paperFacts.safeParse((await h.ask([{ op: 'facts' }])).did[0]).data, fresh = !!at && !at.filed && at.saved && at.size === 0 && !at.tables; if (!fresh) { hwnd = Number((await h.must([{ op: 'new' }], 'open a new document')).did[0]!.hwnd); h.to(hwnd); } await front(h, hwnd);
        const dir = places.own; fs.mkdirSync(dir, { recursive: true }); const file = freeFile(dir, a.name, '.docx'), ops = paperOps(a.parts); for (const [i, o] of ops.entries()) { t.report(`Part ${i + 1} of ${ops.length}`); await h.must([o], 'take the text'); } await h.must([{ op: 'save', path: file }], 'save it');
        const f = await facts(); if (!f.saved || !fs.existsSync(file) || f.tables !== a.parts.filter((q) => q.rows).length) throw new Error('It is not as planned: Word shows another document than I wrote.');
        return output([{ type: 'text', text: [`Written and saved: ${file}${tookAnother(file) ? `.${TAKEN}` : ''}`, `Word counts ${f.pages ?? '?'} ${f.pages === 1 ? 'page' : 'pages'}.${a.pages && f.pages && f.pages !== a.pages ? ` The owner wants ${a.pages}: NOT as wanted yet.` : ''}`].join('\n') }], `Wrote ${path.basename(file)} in Word`);
      }, 'word'),
    }));
    ctx.tools.register(defineTool({
      name: 'make_table', title: 'Make a table in Excel', core: true,
      description: 'Makes a new Excel file with one table in the real Excel while the owner watches, and saves it as .xlsx in Documents/Jarvis. For every wish for an Excel file, a table or a list with figures; never press through Excel or write a .csv for that. Figures are numbers, not text. It can also sort it, write a total under a column and put a chart beside it. For a small everyday list your own fair estimates are fine: say that they are estimates. What Excel itself shows afterwards comes back.',
      input: tableInput, risk: 1, kind: 'local', reversible: true, timeoutMs: 5 * 60_000, available, preview: (a) => `Make a table in Excel: ${a.rows[0]!.join(', ')} (${a.rows.length - 1} rows)\nSaved as ${a.name}.xlsx in Documents/Jarvis`,
      run: (a, t) => work(t, `Making the table "${a.name.slice(0, 50)}"`, async (h, link) => {
        let hwnd = await window(h.c, link, h.who, 'excel'); h.to(hwnd); const at = sheetFacts.safeParse((await h.ask([{ op: 'facts' }])).did[0]).data;
        // The empty sheet Excel has just opened is taken as it is. Nobody has touched it: it has no file, nothing to save and nothing in it. Otherwise a new workbook, and what is open stays.
        const fresh = !!at && !at.filed && at.saved && !at.tables.length && !at.charts && at.pages.length === 1 && at.used.join() === '1,1,1,1'; if (!fresh) { hwnd = Number((await h.must([{ op: 'new' }], 'open a new workbook')).did[0]!.hwnd); h.to(hwnd); } await front(h, hwnd);
        await h.must([{ op: 'put', r: 1, c: 1, rows: a.rows, head: true }], 'take the table');
        const facts = async () => { const f = sheetFacts.safeParse((await h.must([{ op: 'facts' }], 'answer')).did[0]); if (!f.success) throw new Error('Excel gave no answer that I understand.'); return f.data; }, said: string[] = [];
        const wish: Work[] = [...(a.sort ? [{ do: 'work', what: 'order', by: a.sort.by, down: a.sort.down ?? false } as Work] : []), ...(a.total ? [{ do: 'work', what: 'sum', of: a.total } as Work] : []), ...(a.chart ? [{ do: 'work', what: 'graph', of: a.chart.of, kind: a.chart.kind ?? 'column' } as unknown as Work] : [])];
        for (const w of wish) try { const p = sheetParts(await facts(), [w])[0]; if (!p) continue; const r = await h.ask(p.ops); said.push(r.stop ? `NOT done, ${p.will}: ${r.stop.say}` : p.done(r.did)); } catch (e) { if (!(e instanceof Unsure)) throw e; said.push(`NOT done: ${e.message}`); }
        const dir = places.own; fs.mkdirSync(dir, { recursive: true }); const file = freeFile(dir, a.name, '.xlsx'); await h.must([{ op: 'save', path: file }], 'save it');
        const f = await facts(), tb = f.tables[0]; if (!f.saved || !fs.existsSync(file) || !tb || tb.cols.length !== a.rows[0]!.length || tb.to - tb.from + 1 !== a.rows.length - 1) throw new Error('It is not as planned: Excel shows another table than I wrote.');
        return output([{ type: 'text', text: [`Made and saved: ${file}${tookAnother(file) ? `.${TAKEN}` : ''}`, `${a.rows.length - 1} rows under ${a.rows[0]!.join(', ')}.`, ...said].join('\n') }], `Made ${path.basename(file)} in Excel`);
      }, 'excel'),
    }));
  },
});
