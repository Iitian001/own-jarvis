/** Paints a poster in the real Microsoft Paint, the new one of Windows 11 and the older one, with the mouse and the keyboard. Every move goes through ScreenControl: the owner's hands pause it, Esc twice stops it, and server/screen/review.ts allows only what a painter needs, only in the window opened here. */
import fs from 'node:fs';
import path from 'node:path';
import type { Control, Look } from '../../shared/index.ts';
import type { ScreenControl } from '../screen/control.ts';
import type { Win } from '../screen/desktop.ts';
import { Refused, Replan, sleep, Stopped, type Found, type Step, type Who } from '../screen/types.ts';
import { find, missing, readPng, type font } from './picture.ts';
import { H, W, type Line, type P, type Poster, type Shape } from './scene.ts';

/** Under the poster the sheet has a strip with paint pots: one block of every colour. The brush is dipped there with Paint's own colour picker. At the end the strip is cut off. */
export const STRIP = 40, POT = 24, TALL = H + STRIP;
/** This much of the right edge is cut off at the end, because no corner of a shape can be set there. */
export const EDGE = 4;
export const pots = (p: Poster): Map<string, P> => new Map([...new Set([...p.shapes, ...p.lines].map((s) => s.c.toLowerCase()))].map((c, i) => [c, [i * POT + POT / 2 + 8, H + STRIP / 2]]));
type Letters = ReturnType<typeof font>; type Role = RegExp;
const BUTTON: Role = /^(button|splitbutton|item|radio)\b/;
/** The owner or another program came in between. What was begun has to be done again from its start. */
class Again extends Error {}
const exact = (s: string): string => s.replace(/[\u200b-\u200f\u202a-\u202e]/g, '').trim();

export class Painter {
  private c: ScreenControl; private who: Who; private note: (s: string) => void; private mine = new Set<string>(); private easel = { windows: this.mine as ReadonlySet<string>, save: '', open: '' }; private main?: Win; private old = false;
  private spots = new Map<string, P>(); private at: P = [0, 0]; private zoom = 0.5; private rest: P = [0, 0]; /** 1.5 when Windows shows everything at 150% */ private big = 1; /** the largest letters this Paint takes, once it refused a size */ private most = Infinity; private dipped = ''; private tool = ''; private second?: boolean; private styled = false; private lettered = false; private bad: string[] = [];
  /** Learned from the first line of text: how much wider letters come out than computed, and where the text starts inside its box. */
  private fit = { k: 1, r: 1, dx: 0, dy: 0 };
  constructor(c: ScreenControl, who: Who, note: (s: string) => void = () => {}) { this.c = c; this.note = note; this.who = { ...who, easel: this.easel }; }
  private get signal(): AbortSignal { return this.who.signal; }
  private nap(ms: number): Promise<void> { return sleep(ms, this.signal); }

  /* ---------- the window ---------- */
  /** Brings our own Paint, or a dialog of it, to the front. Nothing is ever done to a window that was there before. */
  private async front(): Promise<void> {
    for (let n = 0; ; n++) {
      const w = await this.c.desktop.windows(), m = w.windows.find((x) => x.hwnd === this.main!.hwnd); if (!m) throw new Refused('now', 'The Paint window was closed, so I stopped painting.');
      const f = w.windows.find((x) => x.hwnd === w.front), box = w.windows.find((x) => x.hwnd !== m.hwnd && x.pid === m.pid && x.class === '#32770'); if (box) this.mine.add(String(box.hwnd));
      if (f && (f.hwnd === m.hwnd ? !box : f.hwnd === box?.hwnd)) return; if (n > 8) throw new Refused('now', 'Another window stays in front of Paint, so I stopped painting.');
      if (f || n > 2 || !w.front) await this.c.act({ do: 'focus', windowId: String((box ?? m).hwnd) }, 'desktop', this.who).catch((e: unknown) => { if (!(e instanceof Replan)) throw e; }); await this.nap(120);
    }
  }
  /** One step. When the owner's hands or another window came in between, our window is fetched again and the step is repeated: `whole` = only together with what belongs to it. */
  private async do(s: Step, whole = false): Promise<Found> {
    for (let n = 0; ; n++) try { return await this.c.act(s, 'desktop', this.who); } catch (e) {
      if (e instanceof Stopped || e instanceof Refused || this.signal.aborted || !(e instanceof Error) || !/^(Replan|OwnerMoved)$/.test(e.name) || n > 12) throw e; this.note(`${s.do}: ${e.message}`);
      await this.front(); if (whole) throw new Again(e.message); if (n > 2) await this.nap(200);
    }
  }
  private async look(): Promise<Look> { for (let n = 0; ; n++) try { return await this.c.look('desktop', { signal: this.signal, run: this.who.run }); } catch (e) { if (!(e instanceof Replan) || n > 20) throw e; await this.nap(120); } }
  private find(l: Look, name: RegExp, role: Role): Control | undefined { return l.controls.find((c) => name.test(exact(c.name)) && role.test(c.role)); }
  /** A control, waited for. */
  private async see(name: RegExp, role: Role, ms = 4000): Promise<Control> { for (const end = Date.now() + ms; ; await this.nap(60)) { const c = this.find(await this.look(), name, role); if (c?.box) return c; if (Date.now() > end) throw new Replan(`I cannot find "${name.source.replace(/[\^$\\?]/g, '')}" in Paint.`); } }
  private click(x: number, y: number, whole = false, count: 1 | 2 = 1): Promise<Found> { return this.do({ do: 'press', at: { x: Math.round(x), y: Math.round(y) }, ...(count === 2 ? { count } : {}) }, whole); }
  private keys(chord: string): Promise<Found> { return this.do({ do: 'keys', chord }); }
  /** Presses a button of the toolbar with the mouse. Its place is remembered, and what was really pressed is compared with what was meant. */
  private async button(name: RegExp, role: Role = BUTTON): Promise<void> {
    for (let n = 0; ; n++) {
      const k = name.source; let p = this.spots.get(k); if (!p) { const [x, y, w, h] = (await this.see(name, role)).box!; p = [x + w / 2, y + Math.min(h / 2, h > 60 ? 20 : h / 2)]; this.spots.set(k, p); }
      const f = await this.click(...p).catch((e: unknown) => { if (!(e instanceof Refused) || n > 1) throw e; }); if (f && name.test(exact(f.name))) return; this.spots.delete(k); if (n > 2) throw new Refused('now', `Paint does not let me press "${k.replace(/[\^$\\?]/g, '')}".`); await this.front();
    }
  }

  /** Opens Paint with an empty sheet of its own. Pictures the owner has open stay as they are. */
  async open(): Promise<void> {
    const d = this.c.desktop, app = (await d.apps()).find((a) => /^(microsoft )?paint$/i.test(a.name)); if (!app) throw new Refused('now', 'I cannot find Paint on this laptop. It is free in the Microsoft Store.');
    const had = new Set((await d.windows()).windows.map((w) => w.hwnd)), real = (w: Win & { pkg?: string; path?: string }) => !had.has(w.hwnd) && w.class === 'MSPaintApp' && /^mspaint\.exe$/i.test(w.app);
    for (let n = 0; ; n++) try { await this.c.act({ do: 'app', name: app.name }, 'desktop', this.who); break; } catch (e) { if (!(e instanceof Replan) || n > 3) throw e; await this.nap(300); }
    let w: (Win & { pkg?: string }) | undefined; for (const end = Date.now() + 45_000; !(w = (await d.windows()).windows.find(real)); await this.nap(200)) if (Date.now() > end) throw new Refused('now', 'Paint did not open a new window.');
    await this.c.landed(this.signal); this.main = w; this.mine.add(String(w.hwnd)); this.old = !w.pkg; this.note(`Paint: ${this.old ? 'older' : 'new'}`); await this.nap(this.old ? 400 : 1200); await this.front();
    await this.do({ do: 'window', what: 'max', windowId: String(w.hwnd) }); await this.nap(500);
  }
  /** Writes a file name into a window for opening or saving, letter by letter, and presses its button. */
  private async file(title: RegExp, name: string): Promise<void> {
    for (let n = 0; ; n++) { // the window takes a moment, and tells its fields a little later
      await this.front(); const l = await this.look(), f = title.test(l.title) ? l.controls.find((c) => /^edit\b/.test(c.role) && /^file name:?$/i.test(c.name)) : undefined; if (!f?.box) { if (n > 60) throw new Refused('now', 'The window for choosing a file did not open in Paint.'); await this.nap(100); continue; }
      await this.front(); /* now it is known as ours */ const [x, y, w, h] = f.box; await this.click(x + Math.min(w / 2, 200), y + h / 2); await this.keys('ctrl+a'); await this.do({ do: 'type', text: name }); await this.nap(150);
      const now = await this.look(), value = now.controls.find((c) => /^edit\b/.test(c.role) && /^file name:?$/i.test(c.name))?.value ?? ''; if (value.toLowerCase() !== name.slice(0, value.length).toLowerCase() || !value) { if (n > 4) throw new Refused('now', 'Paint did not take the file name.'); continue; }
      const b = now.controls.filter((c) => /^(button|splitbutton)\b/.test(c.role) && title.test(c.name === 'Save' ? 'Save as' : c.name) && c.box && c.box[2] > 60).sort((a, z) => z.box![1] - a.box![1])[0]; if (!b) throw new Refused('now', 'I cannot find the button in the window for files.');
      const [a, t, p, q] = b.box!; await this.click(a + p / 2, t + q / 2); return;
    }
  }
  private async title(has: string, ms = 12_000): Promise<boolean> { for (const end = Date.now() + ms; Date.now() < end; await this.nap(100)) { const w = (await this.c.desktop.windows()).windows; if (w.find((x) => x.hwnd === this.main!.hwnd)?.title.toLowerCase().includes(has.toLowerCase()) && !w.some((x) => x.pid === this.main!.pid && x.class === '#32770')) return true; } return false; }

  /** Loads the sheet with the paint pots, shows all of it, and finds out where it lies on the screen. */
  async sheet(file: string): Promise<void> {
    this.easel.open = file; await this.front(); await this.keys('ctrl+o'); await this.file(/^open$/i, file); if (!(await this.title(path.parse(file).name))) throw new Refused('now', 'Paint did not open the sheet.'); this.spots.clear(); this.dipped = this.tool = ''; this.second = undefined; await this.nap(300); await this.front();
    const size = (): Promise<string> => this.look().then((l) => l.controls.map((c) => exact(c.name)).find((n) => /^\d+ ?[×x] ?\d+ ?px$/.test(n) && !/^\d+,/.test(n)) ?? '');
    for (let n = 0; !new RegExp(`${W}\\D+${TALL}`).test(await size()); n++) { if (n > 30) throw new Refused('now', 'The sheet in Paint has another size than I made it.'); await this.nap(100); }
    const canvas = (await this.c.desktop.windows()).windows.find((x) => x.hwnd === this.main!.hwnd)!.rect, slider = async (): Promise<Control | undefined> => (await this.look()).controls.find((x) => /^slider\b/.test(x.role) && /^zoom/i.test(x.name)), zoom = async (): Promise<number> => parseFloat((await slider())?.value ?? '0');
    const tall = (await slider())?.box?.[3] ?? 32; this.big = this.old ? 1 : Math.max(1, Math.min(4, tall / 32)); // the slider is 32 high at 100%, so it tells how large Windows shows things
    // As large as fits: half size on a normal screen, smaller on a small one. What Paint really shows is measured, because a scaled screen can show the sheet larger than the number says.
    const room = canvas[3]! - (this.old ? 175 : 211 * this.big), steps = (this.old ? [100, 50, 25] : [100, 50, 40, 30, 25]).filter((k) => this.fits(room, (TALL * k) / 100, k / 100) || k === 25);
    for (const [i, want] of steps.entries()) {
      let now = await zoom(); const step = async (key: string): Promise<void> => { await this.keys(key); for (const end = Date.now() + 700, was = now; now === was && Date.now() < end; ) { await this.nap(40); now = await zoom(); } };
      for (let n = 0; now < want && n < 24; n++) await step('ctrl+pageup'); for (let n = 0; now > want && n < 24; n++) await step('ctrl+pagedown'); if (!now || now > want) throw new Refused('now', 'I could not set the zoom in Paint.');
      this.zoom = now / 100; await this.nap(250); if (await this.place(canvas, room, i === steps.length - 1)) return;
    }
    throw new Refused('now', 'The poster does not fit on this screen. Make the scale in Windows smaller, or use a larger screen.');
  }
  /** Is there room for the whole sheet, and in the new Paint also for the bar with the letters, which hangs over its top? */
  private fits(room: number, tall: number, zoom: number): boolean { return this.old ? tall + 4 <= room : (room - tall) / 2 >= 48 * this.big - 40 * zoom; }
  /** The corner of the sheet, read from Paint itself. */
  private async place([x, y, w, h]: number[], room: number, last: boolean): Promise<boolean> {
    const mid: P = [this.old ? x! + 5 + 100 : x! + w! / 2, y! + h! / 2]; let f: Found | undefined;
    for (let n = 0; n < 20; n++) { f = await this.c.desktop.fact({ do: 'drag', from: { x: mid[0], y: mid[1] + n * 7 }, to: { x: mid[0] + 9, y: mid[1] + n * 7 + 9 } }, this.signal).catch(() => undefined); const b = f?.ticket.box; if (b && /on canvas$/i.test(f!.name) && (this.old || Math.abs(b[3] / b[2] - TALL / W) < 0.02)) break; f = undefined; await this.nap(80); }
    const b = f?.ticket.box; if (b && !this.old) { this.zoom = b[2] / W; if (!this.fits(room, b[3], this.zoom) && (!last || b[3] > room - 8)) return false; } else if (!b && !this.old && this.big > 1.01) { if (last) throw new Refused('now', 'I cannot see where the sheet lies in Paint.'); return false; }
    this.at = b ? (this.old ? [b[0] + 5, b[1] + 5] : [b[0], b[1]]) : this.old ? [x! + 5, y! + 144] : [Math.round(mid[0] - (W * this.zoom) / 2), Math.round(y! + 173 + (h! - 173 - 38 - TALL * this.zoom) / 2)];
    this.rest = [x! + w! - (this.old ? 200 : 160), y! + h! - 130 * this.big]; this.note(`sheet at ${this.at.join(',')} size ${b?.join(',') ?? 'not read'} zoom ${this.zoom} scale ${this.big}`); return true;
  }
  private on(x: number, y: number): P { return [this.at[0] + x * this.zoom, this.at[1] + y * this.zoom]; }
  /** Is this close to one of the small squares with which the sheet itself is made larger or smaller? */
  private handle(x: number, y: number): boolean { const near = (10 * this.big) / this.zoom; return [0, W / 2, W].some((a) => Math.abs(x - a) < near) && [0, TALL / 2, TALL].some((b) => Math.abs(y - b) < near); }
  /** A click on the grey around the sheet: it finishes what was drawn. */
  private settle(whole = false): Promise<Found> { return this.click(...this.rest, whole); }

  /** Dips the brush into the pot with this colour. `text`: letters take the first colour, filled shapes the second. */
  private async dip(c: string, map: Map<string, P>, text = false): Promise<void> {
    if (this.dipped === c && this.second === !text) return; if (this.second !== !text) { await this.button(text ? /^Color ?1\b/ : /^Color ?2\b/); this.second = !text; }
    await this.button(/^Color picker$/); this.tool = ''; await this.click(...this.on(...map.get(c)!)); this.dipped = c;
  }
  private async take(name: 'Rectangle' | 'Oval' | 'Polygon' | 'Text'): Promise<void> { if (this.tool === name) return; await this.button(new RegExp(`^${name}$`), name === 'Text' ? /^button\b/ : /^(button|item)\b/); this.tool = name; }
  /** Shapes without a line around them, filled with one colour. */
  private async style(): Promise<void> {
    if (this.styled) return; await this.take('Rectangle'); await this.nap(200);
    for (const [menu, item] of [[this.old ? /^outline$/i : /^shape outline$/i, /^no outline$/i], [this.old ? /^fill$/i : /^shape fill$/i, /^solid (fill|color)$/i]] as const) for (let n = 0; ; n++) try { const [x, y, w, h] = (await this.see(menu, /^(split)?button\b/)).box!; await this.click(x + w / 2, y + h / 2); await this.nap(250); const i = (await this.see(item, /^menuitem\b/, 2000)).box!; await this.click(i[0] + i[2] / 2, i[1] + i[3] / 2); await this.nap(250); break; } catch (e) { if (!(e instanceof Replan) || n > 3) throw e; await this.front(); }
    this.styled = true;
  }
  private async stroke(s: Shape): Promise<void> {
    // In the new Paint a sheet has handles at its corners and in the middle of its sides, so a rectangle that reaches the edge begins well outside. The corners of other shapes stay inside: a click beside the sheet would end them.
    const out = (16 * this.big) / this.zoom, edge = ([x, y]: P): P => (this.old ? [x, y] : [x <= 0 ? -out : x >= W ? W + out : x, y <= 0 ? -out : y]), inside = ([x, y]: P): P => [Math.max(0, Math.min(W - EDGE, x)), Math.max(1 / this.zoom, y)], pull = async (a: P, b: P, ms: number): Promise<Found> => { const [p, q] = [this.on(...a), this.on(...b)]; return this.do({ do: 'drag', from: { x: p[0], y: p[1] }, to: { x: q[0], y: q[1] }, ms }, true); };
    const right = (f: Found): void => { const t = /^using (\w+) tool on canvas$/i.exec(exact(f.name))?.[1]; if (t && t.toLowerCase() !== this.tool.toLowerCase()) { this.tool = ''; throw new Again(`Paint holds the ${t} tool.`); } };
    if (s.k !== 'poly') { const [x, y, w, h] = s.at, c: P[] = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]], free = c.findIndex(([a, b]) => a >= 0 && b >= 0 && a < W - EDGE && b < H && !this.handle(a, b)), i = Math.max(0, free); right(await pull(s.k === 'rect' ? edge(c[i]!) : c[i]!, s.k === 'rect' ? edge(c[3 - i]!) : c[3 - i]!, 70)); }
    else { const p = s.p.map(inside); right(await pull(p[0]!, p[1]!, 50)); for (const q of p.slice(2, -1)) await this.click(...this.on(...q), true); const z = this.on(...p.at(-1)!); if (this.old) await this.click(...z, true, 2); else { await this.click(...z, true); await this.click(...this.on(...p[0]!), true); } }
    await this.settle(true);
  }
  /** Draws one shape, from its colour to its last corner, and once more from the start when something came in between. */
  private async shape(s: Shape, map: Map<string, P>): Promise<void> {
    for (let n = 0; ; n++) try { await this.dip(s.c.toLowerCase(), map); await this.take(s.k === 'rect' ? 'Rectangle' : s.k === 'oval' ? 'Oval' : 'Polygon'); await this.stroke(s); return; } catch (e) {
      if (!(e instanceof Again) || n > 6) throw e; this.note(`again: ${e.message}`); this.spots.clear(); this.dipped = this.tool = ''; this.second = undefined; await this.front(); await this.keys('esc'); await this.settle();
    }
  }
  /** Saves under the planned name, which is new, so nothing is ever replaced. After that Ctrl+S keeps the same file. */
  private async save(file: string): Promise<ReturnType<typeof readPng>> {
    this.easel.save = file; await this.front(); const was = fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;
    if (was) await this.keys('ctrl+s'); else { await this.keys('f12'); await this.file(/^save as$/i, file); }
    let last = -1; for (const end = Date.now() + 20_000; Date.now() < end; await this.nap(120)) { const s = fs.statSync(file, { throwIfNoEntry: false }); if (s && s.mtimeMs > was && s.size > 0 && s.size === last) try { const p = readPng(fs.readFileSync(file)); await this.front(); return p; } catch { /* still being written */ } last = s?.size ?? -1; }
    throw new Refused('now', 'Paint did not save the poster.');
  }

  /* ---------- letters ---------- */
  /** Sets the size of the letters and gives back the one that Paint really holds. */
  private async sized(pt: number): Promise<number> {
    const role = /^(combo|edit)\b/, value = async (): Promise<string> => { const l = await this.look(); return exact(l.controls.filter((c) => /^font size$/i.test(c.name) && c.value).map((c) => c.value!)[0] ?? ''); }; if ((await value()) === String(pt)) return pt;
    for (const way of this.old ? ['enter', 'digits'] : ['digits', 'tab', 'enter']) {
      const [x, y, , h] = (await this.see(/^font size$/i, role)).box!; await this.click(x + 16, y + h / 2); await this.nap(150); await this.keys('ctrl+a'); if (way === 'digits') for (const d of String(pt)) { await this.keys(d); await this.nap(30); } else await this.do({ do: 'type', text: String(pt) }); await this.nap(100);
      await this.keys(way === 'tab' ? 'tab' : 'enter'); await this.nap(250); const v = await value(); this.note(`font size ${pt} by ${way}: ${v}`); if (v === String(pt)) return pt;
    }
    // The last way: the list of sizes, opened with its arrow. It ends at 72.
    const [x, y, w, h] = (await this.see(/^font size$/i, role)).box!; await this.click(x + w - 14, y + h / 2); await this.nap(350);
    const near = (await this.look()).controls.filter((c) => /^item\b/.test(c.role) && /^\d{1,3}$/.test(exact(c.name)) && c.box && c.box[3] > 8).sort((a, b) => Math.abs(+exact(a.name) - pt) - Math.abs(+exact(b.name) - pt))[0]; if (!near) { await this.keys('esc'); return +(await value()) || 0; }
    const [a, b, c, d] = near.box!; await this.click(a + c / 2, b + d / 2); await this.nap(250); const v = await value(); this.note(`font size ${pt} from the list: ${v}`); return +v || 0;
  }
  private async family(name: string): Promise<void> {
    const [x, y, , h] = (await this.see(/^font family$/i, /^combo\b/)).box!; await this.click(x + 40, y + h / 2); await this.nap(300); if (this.old) { await this.keys('ctrl+a'); await this.do({ do: 'type', text: name }); await this.keys('enter'); await this.nap(200); return; }
    // A list: the first letter goes to the first name with it, and again to the next one.
    for (let n = 0; n < 12; n++) { await this.keys(name[0]!.toLowerCase()); await this.nap(180); const on = (await this.look()).controls.find((c) => /^item selected/.test(c.role) && c.box && c.box[2] > 100); if (on?.name === name) break; } await this.keys('enter'); await this.nap(200);
  }
  /** One line of letters: a box, the font, the text. Then the picture is saved and measured, and the line is written again when it is not where it belongs. */
  private async line(t: Line, map: Map<string, P>, face: string, letters: Letters, file: string, before: ReturnType<typeof readPng>): Promise<ReturnType<typeof readPng>> {
    let p = before; const est = letters ?? { width: (s: string) => s.length * 0.75, em: 1.27, above: 0.28 }; let cap = t.cap, y = t.y, wide = est.width(t.text) * cap;
    for (let n = 0; ; n++) {
      const x0 = t.x - (wide * this.fit.r) / 2, pt = Math.max(8, Math.round((cap * est.em * 0.75) / this.fit.k)); if (pt > this.most) { this.smaller(this.most / pt); y += cap * (1 - this.most / pt) * 0.5; cap *= this.most / pt; wide = est.width(t.text) * cap; n--; continue; }
      const px = (pt / 0.75 / est.em) * this.fit.k, left = Math.max(6, x0 - 8 - this.fit.dx), top = Math.max(6, y - est.above * px - 4 - this.fit.dy), bottom = Math.min(H - 6, top + Math.max(px * 2.1, 44));
      await this.dip(t.c.toLowerCase(), map, true); await this.take('Text'); const [a, b] = [this.on(left, top), this.on(W - 8, bottom)]; await this.do({ do: 'drag', from: { x: a[0], y: a[1] }, to: { x: b[0], y: b[1] }, ms: 90 }); await this.nap(250); this.spots.clear();
      if (!this.lettered) { await this.family(face); this.lettered = true; } const got = await this.sized(pt);
      if (got >= 8 && got < pt - 1 && this.most === Infinity) { this.note(`Paint did not take the font size ${pt}, it holds ${got}`); this.most = got; await this.settle(); await this.nap(200); this.spots.clear(); if (this.old) this.tool = ''; n--; continue; } // begun again in the middle, with letters of that size
      const e = (await this.see(/^text edit box$/i, /^(edit|document)\b/)).box!; await this.click(e[0] + Math.min(24, e[2] / 2), e[1] + Math.min(14, e[3] / 2)); await this.do({ do: 'type', text: t.text }); await this.nap(120); await this.settle(); await this.nap(200); this.spots.clear(); if (this.old) this.tool = '';
      p = await this.save(file); const g = this.wrote(before, p, t); this.note(`"${t.text}" ${pt} pt: wanted ${Math.round(x0)},${Math.round(y)} ${Math.round(wide)}x${Math.round(cap)}, got ${g ? [g.x, g.y, g.w, g.h].join(' ') : 'nothing'}`);
      if (!g) { if (n > 2) throw new Refused('now', 'Paint did not write the title.'); this.lettered = false; continue; }
      const off = Math.abs(g.x + g.w / 2 - t.x), low = Math.abs(g.y - y), k = g.h / cap; if ((off < 10 && low < 8 && k > 0.93 && k < 1.07 && g.w < t.max + 20)) return p; if (n > 3) { this.bad.push(`the line "${t.text}" is not exactly where and how large I wanted it`); return p; }
      this.fit.k *= Math.max(0.1, Math.min(8, k)); if (g.h > 8) this.fit.r = Math.max(0.3, Math.min(3, g.w / g.h / (wide / cap))); this.fit.dx += g.x - x0; this.fit.dy += g.y - y; await this.keys('ctrl+z'); await this.nap(250); this.spots.clear(); this.tool = '';
    }
  }
  /** Said once for each poster, and only when it can be seen. */
  private smaller(k: number): void { const s = 'Paint took only smaller letters than I wanted'; if (k < 0.85 && !this.bad.includes(s)) this.bad.push(s); }
  /** Where the picture changed: that is the line that was just written. */
  private wrote(a: ReturnType<typeof readPng>, b: ReturnType<typeof readPng>, t: Line): ReturnType<typeof find> { const m = { w: b.w, h: b.h, data: new Uint8Array(b.data.length) }; for (let i = 0; i < b.data.length; i += 3) if (Math.abs(a.data[i]! - b.data[i]!) + Math.abs(a.data[i + 1]! - b.data[i + 1]!) + Math.abs(a.data[i + 2]! - b.data[i + 2]!) > 40) m.data[i] = 255; void t; return find(m, '#ff0000', [0, 0, W, H]); }

  /** The whole poster. Gives back what is not as planned, in plain words; empty when all is right. */
  async paint(p: Poster, sheet: string, file: string, face: string, letters: Letters, say: (s: string) => void = () => {}): Promise<string[]> {
    const map = pots(p), bad: string[] = (this.bad = []); await this.sheet(sheet); await this.style(); let n = 0; for (const s of p.shapes) { await this.shape(s, map); if (++n % 10 === 0) say(`${n} of ${p.shapes.length} shapes`); }
    let pic = await this.save(file); for (let tries = 0; ; tries++) {
      const gone = missing(pic, p.shapes); if (!gone.length) break; this.note(`not as planned: ${gone.map((i) => `${i}:${p.shapes[i]!.k}`).join(' ')}`); if (tries === 2) { bad.push(`${gone.length} of ${p.shapes.length} shapes look a little different than planned`); break; }
      this.styled = tries < 1 && gone.length < p.shapes.length / 2; this.dipped = this.tool = ''; await this.style(); for (const s of p.shapes.slice(gone[0])) await this.shape(s, map); pic = await this.save(file); // what lies on top of it is drawn again too
    }
    say('the title'); for (const t of p.lines) pic = await this.line(t, map, face, letters, file, pic);
    // The strip with the pots is cut off by giving the picture its final height.
    await this.keys('ctrl+e'); for (const [name, n] of [[/^width/i, W - EDGE], [/^height/i, H]] as const) { const f = await this.see(name, /^edit\b/, 6000); await this.do({ do: 'type', into: { ref: f.ref }, text: String(n) }); } await this.button(/^OK$/, /^button\b/); this.spots.clear(); await this.nap(500); await this.front(); pic = await this.save(file); if (pic.w !== W - EDGE || pic.h !== H) bad.push('the strip with the colours is still under it'); return bad;
  }
}
