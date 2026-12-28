/**
 * A whole presentation, made in the real PowerPoint while the owner watches: the model gives the content of every slide, this puts it there by the checked operations of host.ps1.
 * Without it the model pressed its way through PowerPoint's buttons, or built a web page instead (laptop, 28 Dec 2026).
 */
import fs from 'node:fs';
import path from 'node:path';
import * as z from 'zod';
import { defineTool, output, type RunHandle } from '../../shared/index.ts';
import { defineModule } from '../core/module.ts';
import { controlOf, type ScreenControl } from '../screen/control.ts';
import { ownerWords } from '../screen/module.ts';
import { Refused, Replan, type Who } from '../screen/types.ts';
import { freeFile, TAKEN, tookAnother } from '../tools/free-file.ts';
import { Places } from '../tools/places.ts';
import { officeLink, type OfficeLink } from './link.ts';
import { deckFacts, type Answer, type Item, type Op } from './ops.ts';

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
const POWER = /^powerpnt(?:\.exe)?$/i;
/** The window of PowerPoint that answers. It is started when it is not open; a presentation the owner has open stays as it is. */
async function window(c: ScreenControl, link: OfficeLink, who: Who): Promise<number> {
  const d = c.desktop, find = async (): Promise<number | undefined> => (await d.windows()).windows.find((w) => POWER.test(w.app) && !w.admin && w.title)?.hwnd; let started = false;
  if (!(await find())) {
    const app = (await d.apps()).find((a) => /^(?:microsoft )?powerpoint(?: \d+)?$/i.test(a.name)); if (!app) throw new Refused('now', 'I cannot find PowerPoint on this laptop.'); started = true;
    for (let n = 0; ; n++) try { await c.act({ do: 'app', name: app.name }, 'desktop', who); break; } catch (e) { if (!(e instanceof Replan) || n > 3) throw e; await nap(300, who.signal); }
  }
  let why = 'It did not open.'; for (const end = Date.now() + 60_000; Date.now() < end; await nap(400, who.signal)) {
    const w = await find(); if (!w) continue; const r = await link.ask('powerpoint', w, [{ op: 'facts' }], 15_000).catch((e: unknown) => ({ did: [], stop: { at: 0, code: 'closed', say: (e as Error).message, left: false } }) as Answer); if (!r.stop) return w; why = r.stop.say;
    if (r.stop.code === 'busy' && !started) throw new Refused('now', 'PowerPoint has a window open that waits for an answer. Close it, then I make the presentation.');
  }
  throw new Refused('now', `PowerPoint does not answer me. ${why}`);
}

type Deck = { hwnd: number; file: string; base: Base; count: number; /** how each slide looked when it was drawn */ marks: Map<number, string> };
const HOW = 'You are the designer: there is no template, and nothing is chosen for you. A slide is an empty sheet, 960 wide and 540 high, 0,0 at the top left; letters are in the same measure. You decide ground, colours, fonts (only ones that Windows has), sizes, places, forms, drawings and tables, to suit this subject and these readers. You get a picture of the slides back. Look at it as a strict designer would: words that are cut, too small or on top of something, crooked arrows, empty or crowded parts, wrong facts. Then draw those slides again.';

export default defineModule({
  id: 'office',
  register(ctx) {
    const places = new Places(ctx); let learned: Promise<void> | undefined; /** the one it made last: only in that one may a slide be replaced */ let last: Deck | undefined;
    const available = (): true | string => (officeLink() ? true : 'PowerPoint works on Windows only.');
    type Hand = { c: ScreenControl; who: Who; signal: AbortSignal; ask(ops: Op[]): Promise<Answer>; must(ops: Op[], what: string): Promise<Answer>; to(hwnd: number): void };
    const work = async <T>(t: { runId: string; signal: AbortSignal }, title: string, f: (h: Hand, link: OfficeLink, run: RunHandle) => Promise<T>): Promise<T> => {
      const run = ctx.runs.get(t.runId), c = controlOf(ctx.services), link = officeLink(); if (!run) throw new Error('This work has already ended.'); if (!link) throw new Error('PowerPoint works on Windows only.'); if (!c?.able) throw new Error(`I cannot do that now: ${c?.status().note ?? 'screen control is not running.'}`);
      await (learned ??= places.learn()); link.warm(); let hwnd = 0;
      return c.use(run, title, t.signal, async (signal) => {
        const ask = async (ops: Op[]): Promise<Answer> => { signal.throwIfAborted(); for (let n = 0; ; n++) { const r = await link.ask('powerpoint', hwnd, ops, 90_000); if (r.stop?.code !== 'busy' || r.stop.at > 0 || n > 20) return r; await nap(500, signal); } };
        return f({ c, signal, who: { run, by: 'model', ownerText: ownerWords(ctx, run), signal }, ask, to: (h) => { hwnd = h; }, must: async (ops, what) => { const r = await ask(ops); if (r.stop) throw new Refused('now', `PowerPoint did not ${what}: ${r.stop.say}`); return r; } }, link, run);
      });
    };
    const front = async (h: Hand, hwnd: number): Promise<void> => { for (const s of [{ do: 'focus', windowId: String(hwnd) }, { do: 'window', what: 'max', windowId: String(hwnd) }] as const) await h.c.act(s, 'desktop', h.who).catch((e: unknown) => { if (!(e instanceof Replan)) throw e; }); }; // so that the owner sees it; the work does not need it
    /** Draws slides, saves, and gives back what the program itself says about them, with pictures. */
    const draw = async (h: Hand, d: Deck, list: { number: number; slide: Slide }[], report: (s: string) => void): Promise<ReturnType<typeof output>> => {
      const said: string[] = [], done: number[] = [];
      for (const { number: n, slide: s } of list) {
        report(`Slide ${n}: ${s.items.find((q) => q.kind === 'title')?.text ?? 'without a title'}`); const r = await h.ask(slideOps(s, d.base, n, n > d.count || !d.marks.size ? undefined : d.marks.get(n) ?? 'not mine'));
        if (r.stop && r.stop.at === 0) { said.push(`Slide ${n} was NOT drawn: ${r.stop.say}${r.stop.code === 'changed' ? ' Draw your version as a new slide at the end, or leave it.' : ''}`); if (n > d.count) break; continue; } done.push(n); { const m = (r.did[0] as { mark?: unknown }).mark; if (typeof m === 'string') d.marks.set(n, m); } d.count = Math.max(d.count, n); if (r.stop) said.push(`Slide ${n}: its notes are missing: ${r.stop.say}`);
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
  },
});
