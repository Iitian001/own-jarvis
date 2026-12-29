/**
 * Word and Excel by AutomationId on the screen. No COM, no macros, no quitting other workbooks.
 * After a change the document or formula bar is read back. A mismatch is not Done.
 */
import type { Control, Look } from '../../shared/index.ts';
import type { ScreenControl } from '../screen/control.ts';
import { cell, cellAddr, cellEdit, fontSize, formulaBar, matches, nameBox, officeApp, readBack, ribbon, wordDoc, type OfficeApp } from '../screen/office.ts';
import { Refused, Replan, sleep, type At, type By, type Step, type Who } from '../screen/types.ts';
import { even, plainWord } from './pages.ts';
import { Unsure } from './web.ts';

/** The first page of Word, Excel or PowerPoint, or what "File" shows: no paper is on show, so there is no field to write in (laptop, 28 Dec 2026). */
export const firstPage = (l: Pick<Look, 'app' | 'controls'>): boolean => /^(?:winword|excel|powerpnt)(?:\.exe)?$/i.test(l.app) && l.controls.some((c) => c.automationId === 'msotcidPlaceHome' || c.automationId === 'msotcidPlaceOfficeStart' || c.automationId === 'HomePageSearchBox');
/** Takes an empty paper from that page, as a person does before writing. The tile has another name in every language; Esc does the same in all of them.
 *  With a paper open already, Esc goes back to it. The real Excel also goes on telling Windows about its first page while the empty sheet is long on show; one Esc ends that. */
export async function takePaper(d: { look(): Promise<Look>; act(s: Step): Promise<unknown>; signal: AbortSignal }): Promise<void> {
  const look = (): Promise<Look | undefined> => d.look().catch((e: unknown) => { if (e instanceof Replan) return undefined; throw e; }), open = (l: Look): boolean => / [-–] /.test(l.title), esc = (): Promise<unknown> => d.act({ do: 'keys', chord: 'esc' });
  // Just opened, the page draws itself anew while a tile is pressed (Excel and PowerPoint, 29 Dec 2026): then it is looked at again, as a person does.
  const tile = (l: Look): Look['controls'][number] | undefined => (open(l) ? undefined : l.controls.find((c) => /^(?:item|listitem|list item|option)\b/i.test(c.role) && /^blank (?:document|workbook|presentation)$/i.test(c.name))), take = (t = undefined as ReturnType<typeof tile>): Promise<unknown> => (t ? d.act({ do: 'press', at: { ref: t.ref } }) : esc());
  // A cold Excel swallowed 23 presses on its marked tile in the live runs of 29 Dec 2026, while one Esc brings the empty sheet: so press and Esc take turns.
  let turn = 0; const go = (l: Look): Promise<unknown> => take(turn++ % 2 ? undefined : tile(l));
  for (const end = Date.now() + 8000; ; await sleep(120, d.signal)) {
    const l = await look(); if (l && !firstPage(l)) return; if (!l) { if (Date.now() > end - 6500) return; continue; } try { await go(l); break; } catch (e) { if (!(e instanceof Replan) || Date.now() > end) throw e; }
  }
  let last = Date.now(), more = 0; for (const end = last + 12_000; ; await sleep(80, d.signal)) {
    const n = await look(); if (n && !firstPage(n) && open(n)) return; if (Date.now() > end) throw new Refused('now', 'No empty page opened there, so I wrote nothing.');
    if (n && firstPage(n) && open(n) && Date.now() - last > 700 && more < 3) { more++; last = Date.now(); await esc(); }
    // Pressed, and nothing came: the other way.
    else if (n && firstPage(n) && !open(n) && Date.now() - last > 1800 && more < 4) { more++; last = Date.now(); await go(n).catch((e: unknown) => { if (!(e instanceof Replan)) throw e; }); }
  }
}

type Deps = { control: ScreenControl; who(by: By): Who };
export type OfficeAct =
  | { do: 'office'; app: OfficeApp; act: 'type'; text: string }
  | { do: 'office'; app: 'excel'; act: 'cell'; cell: string; text: string }
  | { do: 'office'; app: OfficeApp; act: 'font'; size: string }
  | { do: 'office'; app: OfficeApp; act: 'bold' }
  | { do: 'office'; app: 'excel'; act: 'goto'; cell: string };

const place = (c: { ref: string; automationId?: string; aid?: string }): At => (c.automationId || c.aid ? { automationId: (c.automationId ?? c.aid)! } : { ref: c.ref });

export class Office {
  private d: Deps; private c: ScreenControl; constructor(d: Deps) { this.d = d; this.c = d.control; }
  /** A field is found by its id, so a step refused because the owner's last key came late can be done again in the same window. Keys are not: they go wherever the cursor is by then. */
  private act(s: Step, by: By) { const go = () => this.c.act(s, 'desktop', this.d.who(by)); return (s.do === 'type' && s.into) || s.do === 'press' ? this.c.calm(s, 'desktop', go) : go(); }
  private look(by: By): Promise<Look> { const w = this.d.who(by); return this.c.look('desktop', { signal: w.signal, run: w.run, bare: true }); }
  private async until<T extends object>(by: By, f: (l: Look) => T | string, ms = this.c.pageWaitMs): Promise<T> {
    const { signal } = this.d.who(by); for (const end = Date.now() + ms; ; ) {
      let why: string; try { const r = f(await this.look(by)); if (typeof r !== 'string') return r; why = r; } catch (e) { if (!(e instanceof Replan)) throw e; why = e.message; }
      if (Date.now() > end) throw new Refused('now', why); await sleep(25, signal); await this.c.clear(signal);
    }
  }

  private async front(app: OfficeApp, by: By): Promise<void> {
    const l = await this.look(by).catch(() => undefined); if (l && officeApp(l) === app) return;
    const w = await this.c.desktop.windows(), hit = w.windows.find((x) => !x.admin && officeApp({ app: x.app, title: x.title }) === app);
    if (hit) { await this.act({ do: 'focus', windowId: String(hit.hwnd) }, by); return; }
    await this.act({ do: 'app', name: app === 'word' ? 'Word' : 'Excel' }, by);
  }

  private paper(by: By): Promise<void> { return takePaper({ look: () => this.look(by), act: (s) => this.act(s, by), signal: this.d.who(by).signal }); }
  private ready(app: OfficeApp, l: Look): string | undefined {
    return officeApp(l) === app ? undefined : `${app === 'word' ? 'Word' : 'Excel'} did not come to the front.`;
  }

  /** Read back after a change. A mismatch is not finished, and the step is not done again. */
  private async check(by: By, want: string, o: { cell?: string; font?: boolean }, miss: string): Promise<Look> {
    for (const end = Date.now() + 1500; ; ) {
      const l = await this.look(by); if (matches(l, want, o)) return l;
      if (Date.now() > end) throw new Unsure(`Not finished: ${miss}`);
      await sleep(25, this.d.who(by).signal);
    }
  }

  async run(a: OfficeAct, by: By): Promise<string> {
    if (a.act === 'type') return this.typeWord(a.text, by);
    if (a.act === 'cell') return this.putCell(a.cell, a.text, by);
    if (a.act === 'goto') return this.goto(a.cell, by).then(() => `Done. ${cellAddr(a.cell)}`);
    if (a.act === 'font') return this.setFont(a.app, a.size, by);
    return this.bold(a.app, by);
  }

  private async typeWord(text: string, by: By): Promise<string> {
    if (!text.trim()) throw new Unsure('What should I type in Word?');
    await this.front('word', by); await this.paper(by);
    const doc = await this.until(by, (l) => { const no = this.ready('word', l); if (no) return no; const d = wordDoc(l); return d ? { d, l } : 'I cannot find the Word document by its control id.'; });
    // Added at the end, never in place of what stands there. A space keeps it apart from the last word.
    const signal = this.d.who(by).signal, read = async (l: Look): Promise<string | undefined> => { const d = wordDoc(l); if (!d) return undefined; /* the letter itself tells it best: in the newest Word its page has another name than the list of fields gives it (seen 28 Dec 2026) */ return (await this.c.desktop.words(d.ref)) ?? ((await this.c.desktop.empty(d.ref)) ? '' : this.c.whole(d, 'desktop', signal, true)); }, count = (s: string): number => even(plainWord(s, text)).split(even(text)).length - 1;
    const was = await read(doc.l), t = was && /\S$/.test(was) ? ` ${text}` : text;
    await this.act({ do: 'type', into: place(doc.d), text: t, replace: false }, by);
    for (const end = Date.now() + 1500; ; await sleep(25, signal)) {
      const now = await read(await this.look(by)); if (now !== undefined && even(now).startsWith(even(was ?? '')) && count(now) > count(was ?? '')) return 'Done.';
      if (Date.now() > end) throw new Unsure(now === undefined ? 'I typed it at the end, but I cannot read the Word document back, so please check it.' : 'Not finished: the Word document shows something else than I typed.');
    }
  }

  /** `settle`: also waits until the formula bar shows this cell. It follows the jump a moment later, and until then it holds the text of the cell before. */
  private async goto(addr: string, by: By, settle = false): Promise<Look> {
    const a = cellAddr(addr); if (!a) throw new Unsure('Say the cell as A1 or B4.');
    await this.front('excel', by); await this.paper(by);
    const box = await this.until(by, (l) => { const no = this.ready('excel', l); if (no) return no; const n = nameBox(l); return n ? { n, was: formulaBar(l)?.value ?? '' } : 'I cannot find the Excel Name Box by its control id.'; });
    await this.act({ do: 'type', into: place(box.n), text: a, replace: true }, by);
    await this.act({ do: 'keys', chord: 'enter' }, by);
    const there = await this.until(by, (l) => { const n = nameBox(l); const v = (n?.value ?? '').toUpperCase(); return v === a || v.startsWith(a) || cell(l, a)?.focused ? { l } : `Excel did not go to ${a}.`; }); if (!settle) return there.l;
    let last: string | undefined, first: Look | undefined = there.l, since = 0; const t0 = Date.now(), full = (l: Look): { l: Look } | string => {
      const bar = formulaBar(l), v = bar?.value ?? '', own = (cell(l, a)?.value ?? '').trim(), same = last === v, again = same && Date.now() - since >= 90; /* two readings right after each other are one reading */ if (!same) since = Date.now(); last = v; if (!bar) return { l }; // then the cell itself is opened, and what stands in it is seen there
      if (own && !v.trim()) return `I cannot read what stands in ${a}, so I wrote nothing.`; return (own && matches(l, v, { cell: a })) || (again && v !== box.was) || (again && Date.now() - t0 > 500) ? { l } : `Excel did not show what stands in ${a}, so I wrote nothing.`;
    };
    return (await this.until(by, (l) => { const f = first; first = undefined; const got = f && full(f); return got && typeof got !== 'string' ? got : full(l); })).l; // the look that saw the cell arrive is the first reading of the bar
  }

  private async putCell(addr: string, text: string, by: By): Promise<string> {
    const at = await this.goto(addr, by, true), a = cellAddr(addr)!, bar = { f: formulaBar(at), was: cell(at, a)?.value };
    const write = async (f: Control): Promise<void> => { await this.act({ do: 'type', into: place(f), text, replace: true }, by); await this.act({ do: 'keys', chord: 'enter' }, by); };
    const inside = async (): Promise<void> => { await this.act({ do: 'keys', chord: 'f2' }, by); const e = await this.until(by, (l) => { const f = cellEdit(l); return f ? { f } : 'I cannot open this cell for writing.'; }); await write(e.f); };
    if (!bar.f) await inside();
    else { await write(bar.f); for (const end = Date.now() + 700; ; await sleep(25, this.d.who(by).signal)) { const l = await this.look(by); if (matches(l, text, { cell: a }) || !cell(l, a) || (cell(l, a)?.value ?? '') !== (bar.was ?? '')) break; if (Date.now() > end) { await this.goto(addr, by); await inside(); break; } } } // the bar took no words: the cell still shows what it did
    const l = await this.check(by, text, { cell: a }, `cell ${a} shows something else than I typed.`);
    if (readBack(l, { cell: a }) === undefined) throw new Unsure(`Not finished: cell ${a} shows something else than I typed.`);
    return `Done. ${a} = ${text}`;
  }

  private async setFont(app: OfficeApp, size: string, by: By): Promise<string> {
    if (!/^\d{1,2}(\.\d)?$/.test(size)) throw new Unsure('Say the font size as a number.');
    await this.front(app, by);
    const box = await this.until(by, (l) => { const no = this.ready(app, l); if (no) return no; const f = fontSize(l); return f ? { f } : 'I cannot find Font Size by its control id.'; });
    if (/^(combo|edit|textbox)\b/.test(box.f.role)) await this.act({ do: 'type', into: place(box.f), text: size, replace: true }, by);
    else { await this.act({ do: 'press', at: place(box.f) }, by); await this.act({ do: 'type', text: size }, by); }
    await this.act({ do: 'keys', chord: 'enter' }, by);
    await this.check(by, size, { font: true }, 'the font size shows something else than I set.');
    return `Done. Font size ${size}`;
  }

  private async bold(app: OfficeApp, by: By): Promise<string> {
    await this.front(app, by);
    await this.until(by, (l) => { const no = this.ready(app, l); if (no) return no; const x = ribbon(l, 'Bold'); return x ? { x } : 'I cannot find Bold by its control id.'; });
    await this.act({ do: 'press', at: { automationId: 'Bold' } }, by);
    if (!ribbon(await this.look(by), 'Bold')) throw new Unsure('Not finished: Bold is no longer on the ribbon.');
    return 'Done.';
  }
}

/** True when this sentence asks to run a macro or to quit other workbooks through Office. */
export function officeRefuse(said: string): string | undefined {
  // A video or a lesson about macros is something to watch, and a macro lens is a thing to buy. Only that phrase is left out: the rest of the sentence is still checked.
  const text = said.replace(/\b(?:excel |word )?(?:macros?|vba|visual basic)(?: (?:programming|coding|recording|training|beginners?|basics|editing))? (?:lessons?|videos?|tutorials?|courses?|class(?:es)?|guides?|playlists?|songs?|movies?|films?|channels?|photos?|photography|lens(?:es)?|shots?)\b/gi, ' ');
  if (/\b(run|start|execute)\b.*\bmacro|\bmacro\b.*\b(run|start)/i.test(text) || /\bvisual basic\b|\bvba\b/i.test(text)) return 'I do not run macros.';
  if (/\b(quit|close)\b.*\b(all|other|every)\b.*\b(workbook|excel|word|document)/i.test(text)) return 'I do not quit other workbooks.';
  if (/\b(com automation|office com|word\.application|excel\.application)\b/i.test(text)) return 'I do not use Office COM automation.';
  return undefined;
}
