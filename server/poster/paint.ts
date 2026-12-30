/** Paints a poster in the real Microsoft Paint, the new one of Windows 11 and the older one, with the mouse and the keyboard. Every move goes through ScreenControl: the owner's hands pause it, Esc twice stops it, and server/screen/review.ts allows only what a painter needs, only in the window opened here. */
import fs from 'node:fs';
import path from 'node:path';
import type { Control, Look } from '../../shared/index.ts';
import type { ScreenControl } from '../screen/control.ts';
import type { Win } from '../screen/desktop.ts';
import { readJpeg } from '../blender/jpeg.ts';
import { Moved, OwnerMoved, Refused, Replan, sleep, Stopped, nothing, type Easel, type Found, type Step, type Who } from '../screen/types.ts';
import { pictureIn } from '../screen/review.ts';
import { find, mend, missing, num, readPng, rows, type font, type Pixels } from './picture.ts';
import { byColour } from './order.ts';
import { H, W, type Line, type P, type Poster, type Shape } from './scene.ts';

/** Under the poster the sheet has a strip with paint pots: one block of every colour. The brush is dipped there with Paint's own colour picker. At the end the strip is cut off. */
export const STRIP = 40, POT = 24, TALL = H + STRIP;
/** Posters and free pictures stand upright on this sheet. A traced picture gets one of its own shape. */
export type Size = { w: number; h: number }; export const SHEET: Size = { w: W, h: H };
/** This much of the right edge is cut off at the end, because no corner of a shape can be set there. */
export const EDGE = 4;
export const pots = (p: Poster): Map<string, P> => new Map([...new Set([...p.shapes, ...p.lines].map((s) => s.c.toLowerCase()))].map((c, i) => [c, [i * POT + POT / 2 + 8, p.h + STRIP / 2]]));
type Letters = ReturnType<typeof font>; type Role = RegExp;
const BUTTON: Role = /^(button|splitbutton|item|radio)\b/;
/** Painters who write while Paint opens: the colours they may use, their strokes, and what is to be repaired once somebody has looked at the picture. */
export type Team = { colours: string[]; first: Promise<Shape[]>; then: (png: Pixels) => Promise<Shape[]> };
/** The close work after a picture is done: places on the sheet (0 to 1), and who thinks out the small strokes for a box in points, when two clicks have to be `apart` points from each other. */
export type Near = { places: [number, number, number, number][]; think: (now: Pixels, box: [number, number, number, number], apart: number) => Promise<Shape[]>; /** the forms themselves are known (a logo): all that fit on the screen from near are painted there, twice as exactly */ exact?: boolean };
/** A form that is too high for the screen from near is cut into pieces that lie a little over each other, so that its edge gets as exact as the rest. */
export function pieces(shapes: Shape[], room: number): Shape[] {
  const clip = (p: P[], y: number, below: boolean): P[] => p.flatMap((a, i) => { const b = p[(i + 1) % p.length]!, inn = (q: P): boolean => (below ? q[1] >= y : q[1] <= y), out: P[] = inn(a) ? [a] : []; if (inn(a) !== inn(b) && a[1] !== y && b[1] !== y) out.push([a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1]), y]); return out; });
  return shapes.flatMap((s): Shape[] => { if (s.k !== 'poly') return [s]; const ys = s.p.map((q) => q[1]), y0 = Math.min(...ys), y1 = Math.max(...ys), n = Math.ceil((y1 - y0) / (room - 8)); if (n < 2) return [s]; const at = (i: number): number => Math.round(y0 + ((y1 - y0) * i) / n);
    return Array.from({ length: n }, (_, i) => { let p = s.p as P[]; if (i) p = clip(p, at(i) - 3, true); if (i < n - 1) p = clip(p, at(i + 1) + 3, false); return { ...s, p }; }).filter((q) => q.p.length > 2); });
}
/** Which forms are painted from far, because they are too high for the screen from near, and in which order the others are done: view by view, and nothing before what lies under it. */
export function views(shapes: Shape[], high: number, H: number): { far: Shape[]; near: { box: Box4; forms: Shape[] }[] } {
  const box = shapes.map((s): Box4 => { if (s.k !== 'poly') return [s.at[0], s.at[1], s.at[0] + s.at[2], s.at[1] + s.at[3]]; const x = s.p.map((q) => q[0]), y = s.p.map((q) => q[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; }), meet = (a: Box4, b: Box4): boolean => a[0] < b[2] + 3 && b[0] < a[2] + 3 && a[1] < b[3] + 3 && b[1] < a[3] + 3;
  const room = high - 140, /* a turn of the wheel goes about 100 points at once */ big = new Set<number>(); for (const [i, b] of box.entries()) if (b[3] - b[1] > room || b[1] < 12 || b[3] > H - 12 || b[0] < 24) big.add(i); for (let i = shapes.length - 1, top = Math.max(-1, ...big); i >= 0; i--) if (i < top && [...big].some((k) => k > i && meet(box[i]!, box[k]!))) big.add(i); // what lies under a form painted from far is painted from far too
  const left = shapes.map((_, i) => i).filter((i) => !big.has(i)), near: { box: Box4; forms: Shape[] }[] = [], tops: number[] = []; for (let y = 0; y < H - room; y += 24) tops.push(y); tops.push(Math.max(0, H - room));
  const now = (y: number): number[] => { const wait: number[] = [], can: number[] = []; for (const i of left) { const b = box[i]!; if (b[1] >= y && b[3] <= y + room && !wait.some((k) => meet(box[k]!, b))) can.push(i); else wait.push(i); } return can; };
  while (left.length) { const can = tops.map(now).reduce((a, b) => (b.length > a.length ? b : a)); if (!can.length) break; for (const i of can) left.splice(left.indexOf(i), 1); near.push({ box: [0, Math.min(...can.map((i) => box[i]![1])), 0, Math.max(...can.map((i) => box[i]![3]))], forms: can.map((i) => shapes[i]!) }); }
  return { far: shapes.filter((_, i) => big.has(i) || left.includes(i)), near: left.length ? [] : near };
}
type Box4 = [number, number, number, number];
/** The owner or another program came in between. What was begun has to be done again from its start. */
class Again extends Error {}
/** Paint is zoomed in, and it is not sure where the sheet lies. */
class Lost extends Error {}
const exact = (s: string): string => s.replace(/[\u200b-\u200f\u202a-\u202e]/g, '').trim();

export class Painter {
  /** the sheet of this picture, in points */ wide: number; high: number; private get tall(): number { return this.high + STRIP; }
  private c: ScreenControl; private who: Who; private note: (s: string) => void; private mine = new Set<string>(); private easel: Easel = { windows: this.mine, save: '', open: '' }; /** no paint pots under the sheet: colours are mixed by their code */ private plain = false; private main?: Win; private old = false; /** The picture that has to be in our window. The owner can open one of theirs in it, and that one is never painted over or saved. */ private holds?: string;
  private spots = new Map<string, P>(); private at: P = [0, 0]; private zoom = 0.5; private rest: P = [0, 0]; /** 1.5 when Windows shows everything at 150% */ private big = 1; /** the largest letters this Paint takes, once it refused a size */ private most = Infinity; private dipped = ''; /** colours that stand in a pot under the picture, how many pots there are, and how often each colour is still needed */ private potted = new Map<string, P>(); private pots = 0; private later = new Map<string, number>(); private tool = ''; /** which of Paint's two colours is switched on */ private slot?: 1 | 2; /** Which of the two fills a form, and which has to be on while it is drawn. This differs between versions of Paint, so it is tried out once. */ private fills: [1 | 2, 1 | 2] = [2, 1]; private tried = false; private styled = false; private lettered = false; private bad: string[] = [];
  /** Paint is zoomed in: what the sheet looks like now, how much of it can be seen (rows, in points), and colours that could not be dipped there. */ private close?: { pic: Pixels; from: number; to: number; not: Set<string>; exact?: boolean }; /** what the sheet should look like by now, when all of it is shown: colours without a pot of their own are dipped there */ private live?: Pixels; /** what the zoom said when all of the sheet was shown */ private said = 50;
  /** Learned from the first line of text: how much wider letters come out than computed, and where the text starts inside its box. */
  private fit = { k: 1, r: 1, dx: 0, dy: 0 };
  constructor(c: ScreenControl, who: Who, note: (s: string) => void = () => {}, size: Size = SHEET) { this.wide = size.w; this.high = size.h; this.c = c; this.note = note; this.who = { ...who, easel: this.easel }; }
  /** The same window again for the next order. False: it was closed, so a new painter is needed. */
  async resume(who: Who): Promise<boolean> { this.who = { ...who, easel: this.easel }; const w = this.main && (await this.c.desktop.windows()).windows.find((x) => x.hwnd === this.main!.hwnd); if (!w || this.holds === undefined || pictureIn(w.title) !== this.holds) return false; this.easel.save = this.easel.open = ''; this.spots.clear(); this.dipped = this.tool = ''; this.slot = undefined; this.lettered = false; /* the way forms are filled stays as it was set in this window */ await this.front(); return true; }
  /** Can it mix any colour by its code? Then a picture begins on Paint's own empty sheet, and nothing is loaded. */
  get mixes(): boolean { return !this.old; }
  private get signal(): AbortSignal { return this.who.signal; }
  private nap(ms: number): Promise<void> { return sleep(ms, this.signal); }

  /* ---------- the window ---------- */
  /** Brings our own Paint, or a dialog of it, to the front. Nothing is ever done to a window that was there before. */
  private async front(): Promise<void> {
    for (let n = 0; ; n++) {
      const w = await this.c.desktop.windows(), m = w.windows.find((x) => x.hwnd === this.main!.hwnd); if (!m) throw new Refused('now', 'The Paint window was closed, so I stopped painting.');
      if (this.holds !== undefined && pictureIn(m.title) !== this.holds) throw new Refused('now', 'Another picture was opened in the Paint window I was painting in, so I stopped and left it alone.');
      const f = w.windows.find((x) => x.hwnd === w.front), box = w.windows.find((x) => x.hwnd !== m.hwnd && x.pid === m.pid && x.class === '#32770'); if (box) this.mine.add(String(box.hwnd));
      if (f && (f.hwnd === m.hwnd ? !box : f.hwnd === box?.hwnd)) return; if (n > 8) throw new Refused('now', 'Another window stays in front of Paint, so I stopped painting.');
      if (f || n > 2 || !w.front) await this.c.act({ do: 'focus', windowId: String((box ?? m).hwnd) }, 'desktop', this.who).catch((e: unknown) => { if (!(e instanceof Replan || e instanceof OwnerMoved)) throw e; }); await this.nap(120);
    }
  }
  /** One step. When the owner's hands or another window came in between, our window is fetched again and the step is repeated: `whole` = only together with what belongs to it. */
  private async do(s: Step, whole = false): Promise<Found> {
    for (let n = 0; ; n++) try { return await this.c.act(s, 'desktop', this.who); } catch (e) {
      if (await this.back(e)) { await this.front(); if (whole) throw new Again('the helper was started again'); if (n < 12) continue; }
      if (e instanceof Stopped || e instanceof Refused || this.signal.aborted || !(e instanceof Error) || !/^(Replan|OwnerMoved)$/.test(e.name) || n > 12) throw e; if (whole && s.do === 'press' && (e as { code?: string }).code === 'unchanged') return nothing('desktop', 'mspaint.exe', '') as Found; // a corner on the very edge of the sheet, or the grey beside it: it was pressed, only nothing can be seen this.note(`${s.do}: ${e.message}`);
      await this.front(); if (whole) throw new Again(e.message); if (n > 2) await this.nap(200);
    }
  }
  /** The helper for screen, mouse and keyboard ended in the middle: it is started again by itself, and only the form that was being drawn is drawn once more. */
  private async back(e: unknown): Promise<boolean> { if ((e as { code?: string }).code !== 'helper_gone' || this.signal.aborted) return false; this.note('the helper ended, waiting for the new one'); for (const end = Date.now() + 15_000; Date.now() < end; await this.nap(150)) if (this.c.able) { await this.nap(300); return true; } return false; }
  private async look(): Promise<Look> { for (let n = 0; ; n++) try { return await this.c.look('desktop', { signal: this.signal, run: this.who.run }); } catch (e) { if (!(e instanceof Replan) || n > 20) throw e; await this.nap(120); } }
  private find(l: Look, name: RegExp, role: Role): Control | undefined { return l.controls.find((c) => name.test(exact(c.name)) && role.test(c.role)); }
  /** A control, waited for. */
  private async see(name: RegExp, role: Role, ms = 4000): Promise<Control> { for (const end = Date.now() + ms; ; await this.nap(60)) { const c = this.find(await this.look(), name, role); if (c?.box) return c; if (Date.now() > end) throw new Replan(`I cannot find "${name.source.replace(/[\^$\\?]/g, '')}" in Paint.`); } }
  private click(x: number, y: number, whole = false, count: 1 | 2 = 1): Promise<Found> { return this.do({ do: 'press', at: { x: Math.round(x), y: Math.round(y) }, ...(count === 2 ? { count } : {}) }, whole); }
  /** A press that opens a menu: once. A menu that comes late looks like "nothing changed", and a second press would hit the surface that closes it: a question nobody expects (laptop, 29 Dec 2026). */
  private async tap(x: number, y: number): Promise<void> { await this.c.act({ do: 'press', at: { x: Math.round(x), y: Math.round(y) } }, 'desktop', this.who).catch((e: unknown) => { if ((e as { code?: string }).code !== 'unchanged') throw e; }); }
  private keys(chord: string): Promise<Found> { return this.do({ do: 'keys', chord }); }
  /** Presses a button of the toolbar with the mouse. Its place is remembered, and what was really pressed is compared with what was meant. */
  private async button(name: RegExp, role: Role = BUTTON): Promise<void> {
    for (let n = 0; ; n++) {
      const k = name.source; let p = this.spots.get(k); if (!p) { const [x, y, w, h] = (await this.see(name, role)).box!; p = [x + w / 2, y + Math.min(h / 2, h > 60 ? 20 : h / 2)]; this.spots.set(k, p); }
      const f = await this.click(...p).catch((e: unknown) => { if (!(e instanceof Refused) || n > 1) throw e; }); if (f && name.test(exact(f.name))) return; this.spots.delete(k); if (n > 2) throw new Refused('now', `Paint does not let me press "${k.replace(/[\^$\\?]/g, '')}".`); await this.front();
    }
  }

  /** The sheet may be decided while Paint is still opening, but before anything is painted. */
  onSheet(s: Size): void { this.wide = s.w; this.high = s.h; }
  /** Opens Paint with an empty sheet of its own. Pictures the owner has open stay as they are. */
  async open(): Promise<void> {
    const d = this.c.desktop, app = (await d.apps()).find((a) => /^(microsoft )?paint$/i.test(a.name)); if (!app) throw new Refused('now', 'I cannot find Paint on this laptop. It is free in the Microsoft Store.');
    const had = new Set((await d.windows()).windows.map((w) => w.hwnd)), real = (w: Win & { pkg?: string; path?: string }) => !had.has(w.hwnd) && w.class === 'MSPaintApp' && /^mspaint\.exe$/i.test(w.app);
    const own: Who = { ...this.who, since: Date.now() }; // never the window of the last picture, however short ago that was
    for (let n = 0; ; n++) try { await this.c.act({ do: 'app', name: app.name }, 'desktop', own); break; } catch (e) { if (!(e instanceof Replan) || n > 3) throw e; await this.nap(300); }
    let w: (Win & { pkg?: string }) | undefined; for (const end = Date.now() + 45_000; !(w = (await d.windows()).windows.find(real)); await this.nap(200)) if (Date.now() > end) throw new Refused('now', 'Paint did not open a new window.');
    await this.c.landed(this.signal); this.main = w; this.mine.add(String(w.hwnd)); this.old = !w.pkg; this.note(`Paint: ${this.old ? 'older' : 'new'}`); await this.nap(this.old ? 400 : 1200); await this.front();
    await this.do({ do: 'window', what: 'max', windowId: String(w.hwnd) }); await this.nap(500);
  }
  /** Writes a file name into a window for opening or saving, letter by letter, and presses its button. */
  private async file(title: RegExp, name: string): Promise<void> {
    for (let n = 0; ; n++) { // the window takes a moment, and tells its fields a little later
      await this.front(); const l = await this.look(), f = title.test(l.title) ? l.controls.find((c) => /^edit\b/.test(c.role) && /^file name:?$/i.test(c.name)) : undefined; if (!f?.box) { if (n > 60) throw new Refused('now', 'The window for choosing a file did not open in Paint.'); await this.nap(100); continue; }
      await this.front(); /* now it is known as ours */ const [x, y, w, h] = f.box; await this.c.act({ do: 'press', at: { x: Math.round(x + Math.min(w / 2, 200)), y: Math.round(y + h / 2) } }, 'desktop', this.who).catch((e: unknown) => { if (!(e instanceof Replan)) throw e; }); /* it often has the cursor already, and then nothing changes */ await this.keys('ctrl+a'); await this.do({ do: 'type', text: name }); await this.nap(150);
      const now = await this.look(), value = now.controls.find((c) => /^edit\b/.test(c.role) && /^file name:?$/i.test(c.name))?.value ?? ''; if (value.toLowerCase() !== name.slice(0, value.length).toLowerCase() || !value) { if (n > 4) throw new Refused('now', 'Paint did not take the file name.'); continue; }
      const b = now.controls.filter((c) => /^(button|splitbutton)\b/.test(c.role) && title.test(c.name === 'Save' ? 'Save as' : c.name) && c.box && c.box[2] > 60).sort((a, z) => z.box![1] - a.box![1])[0]; if (!b) throw new Refused('now', 'I cannot find the button in the window for files.');
      const [a, t, p, q] = b.box!; await this.click(a + p / 2, t + q / 2); return;
    }
  }
  private async title(has: string, ms = 12_000): Promise<boolean> { for (const end = Date.now() + ms; Date.now() < end; await this.nap(100)) { const w = (await this.c.desktop.windows()).windows; if (w.find((x) => x.hwnd === this.main!.hwnd)?.title.toLowerCase().includes(has.toLowerCase()) && !w.some((x) => x.pid === this.main!.pid && x.class === '#32770')) return true; } return false; }

  /** Works in one of Paint's own windows, for the size or for a colour. They tell nobody what is in them, and asking makes Paint stand still for seconds, so this goes by place: `spots` are measured from the middle of the Paint window at 100%. Whether it worked is checked afterwards. */
  private async blind(open: Step, fields: [P, string][], ok: P, wait: number, seen?: { at: P; want: number[] }): Promise<void> {
    const r = (await this.c.desktop.windows()).windows.find((w) => w.hwnd === this.main!.hwnd)!.rect, k = Math.round(this.big * 4) / 4, place = ([x, y]: P): P => [r[0]! + r[2]! / 2 + x * k, r[1]! + r[3]! / 2 + (12 + y) * k], spot = (p: P): Step => { const [x, y] = place(p); return { do: 'press', at: { x: Math.round(x), y: Math.round(y) } }; };
    let wrong = false; const once = async (s: Step): Promise<void> => {
      if (s.do !== 'press' && String((await this.c.desktop.windows()).front) !== String(this.main!.hwnd)) throw new Again('another window came in front'); // a code is never typed into something of the owner
      await this.c.act(s, 'desktop', this.who).catch(async (e: unknown) => { if (await this.back(e)) throw new Again('the helper was started again'); if (e instanceof Moved || e instanceof OwnerMoved) throw new Again(e.message); if (s.do === 'type' && (e as { code?: string }).code === 'value_differs') { wrong = true; return; } if (!(e instanceof Replan)) throw e; });
    }; // nobody sees whether something changed, so nothing is repeated here
    // Is the window there? The left end of its OK button tells: it looks different as soon as the window is open, and as before once it is closed.
    const mark = place([ok[0] - 105, ok[1]]), was = await this.dot(mark), far = (a: number[], b: number[]): number => Math.max(...a.map((v, i) => Math.abs(v - b[i]!)));
    const until = async (shown: boolean, ms: number): Promise<boolean> => { if (!was) { await this.nap(wait); return true; } let last: number[] | undefined; for (const end = Date.now() + ms; Date.now() < end; await this.nap(40)) { const d = await this.dot(mark); if (d && (shown ? far(d, was) > 40 && !!last && far(d, last) < 6 : far(d, was) < 12)) return true; last = d; } return false; };
    // The eyes read a window again after every change. With the window for colours open that makes Paint stand still for many seconds (laptop, 28 Dec 2026), so they rest until it is closed.
    this.easel.blind = true; try {
      await this.c.hands.ask('watch', { on: false }); this.c.desktop.resting = true; await once(open); if (!(await until(true, 2500))) { this.note('the window did not open'); return; }
      await this.nap(60); for (let n = 0; ; n++) {
        // Paint sometimes puts a "#" of its own in front, and "##0A0A0" is no colour (laptop, 29 Dec 2026: a whole portrait was given up for it). So every second try leaves ours out. The field is marked whole before each try: nothing is typed twice.
        wrong = false; for (const [at, code] of fields) { const text = n % 2 ? code.replace(/^#/, '') : code; await once(spot(at)); await this.nap(60); await once({ do: 'keys', chord: 'ctrl+a' }); await once({ do: 'type', text }); await this.nap(80); }
        const now = seen && (await this.dot(place(seen.at))); if (!wrong && (!now || far(now, seen.want) < 24)) break; this.note(`the code did not arrive: ${now ? now.join(' ') : 'not seen'}`); if (n > 4) { await once({ do: 'keys', chord: 'esc' }); await until(false, 3000); return; } /* whoever asked looks at what came of it */ await this.nap(200); // the bar in the window shows the colour as soon as the code is in
      }
      await once({ do: 'keys', chord: 'enter' }); /* not a click on OK: reading a button that is just vanishing ended the helper once */ if (await until(false, 3000)) return; this.note('the window did not close'); await once({ do: 'keys', chord: 'esc' }); await until(false, 3000);
    } finally { this.easel.blind = this.c.desktop.resting = false; await this.c.hands.ask('watch', { on: true }).catch(() => {}); }
  }
  private size(): Promise<string> { return this.look().then((l) => l.controls.map((c) => exact(c.name)).find((n) => /^\d+ ?[×x] ?\d+ ?px$/.test(n) && !/^\d+,/.test(n)) ?? ''); }
  /** Gives the picture this size, in points. What is there stays where it is. */
  private async resize(w: number, h: number): Promise<boolean> {
    const right = async (): Promise<boolean> => new RegExp(`^${w}\\D+${h}\\D`).test(await this.size()); await this.scale(); if (await right()) return true;
    for (let n = 0; n < 4; n++) { await this.front(); try { await this.blind({ do: 'keys', chord: 'ctrl+e' }, [[[-163, 191], String(w)], [[35, 191], String(h)]], [-126, 274], 300 + n * 500); } catch (e) { if (!(e instanceof Again)) throw e; this.note(`again: ${e.message}`); await this.front(); } for (let i = 0; i < 12; i++) { if (await right()) return true; await this.nap(120); } this.note(`the size is ${await this.size()}, not ${w} x ${h}`); await this.keys('esc'); }
    return false;
  }
  /** What the middle of this spot looks like now, or nothing when no picture can be taken. */
  private async dot([x, y]: P): Promise<[number, number, number] | undefined> {
    for (let n = 0; ; n++) { // the first picture after a pause can be all black: that one is not believed
      const s = await this.c.hands.ask('shot', { rect: [Math.round(x) - 8, Math.round(y) - 8, 16, 16], q: 95 }); if (typeof s.jpeg !== 'string') return undefined;
      try { const p = readJpeg(Buffer.from(s.jpeg, 'base64')), i = ((p.h >> 1) * p.w + (p.w >> 1)) * 3, c: [number, number, number] = [p.d[i]!, p.d[i + 1]!, p.d[i + 2]!]; if (n > 2 || c.some((v) => v > 6)) return c; } catch { return undefined; } // the saved picture is looked at in the end anyway
      await this.nap(80);
    }
  }
  /** Mixes a colour by its code, as a person does under "Edit colours". */
  private async mix(c: string): Promise<void> {
    const want = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    for (let n = 0; ; n++) {
      const which = this.fills[0]; this.slot = undefined; await this.colour(which); if (!this.spots.has('^Edit colou?rs')) { const [x, y, w, h] = (await this.see(/^Edit colou?rs/, BUTTON)).box!; this.spots.set('^Edit colou?rs', [x + w / 2, y + h / 2]); } const [ex, ey] = this.spots.get('^Edit colou?rs')!; await this.blind({ do: 'press', at: { x: Math.round(ex), y: Math.round(ey) } }, [[[118, -241], c.toUpperCase()]], [-157, 284], 300 + n * 500, { at: [-18, -129], want });
      const sample = this.spots.get(`^Colou?r ?${which}\\b`)!, good = (d?: number[]): boolean => !d || want.every((v, i) => Math.abs(v - d[i]!) < 24); let got = await this.dot(sample); for (let i = 0; i < 12 && !good(got); i++) { await this.nap(60); got = await this.dot(sample); } /* Paint shows it a moment later */ if (!got || good(got)) break; this.note(`colour ${c} came out as ${got.join(' ')}`); if (n > 3) throw new Refused('now', 'Paint did not take the colour.'); await this.keys('esc'); this.spots.clear();
    }
    await this.colour(this.fills[1]); this.dipped = c;
  }
  private async colour(slot: 1 | 2): Promise<void> { if (this.slot === slot) return; await this.button(slot === 1 ? /^Colou?r ?1\b/ : /^Colou?r ?2\b/); this.slot = slot; }
  private async scale(): Promise<void> { const tall = (await this.look()).controls.find((x) => /^slider\b/.test(x.role) && /^zoom/i.test(x.name))?.box?.[3] ?? 32; this.big = this.old ? 1 : Math.max(1, Math.min(4, tall / 32)); } // the slider is 32 high at 100%, so it tells how large Windows shows things

  /** An empty sheet of the right size in the Paint window that is open. Nothing is loaded into it. */
  private async blank(): Promise<void> { this.plain = true; this.potted.clear(); this.pots = 0; this.spots.clear(); this.dipped = this.tool = ''; this.slot = undefined; await this.front(); this.holds ??= pictureIn((await this.c.desktop.windows()).windows.find((x) => x.hwnd === this.main!.hwnd)!.title); if (!(await this.resize(this.wide, this.tall))) throw new Refused('now', 'I could not set the size of the picture in Paint.'); await this.show(); }
  /** Loads the sheet with the paint pots, shows all of it, and finds out where it lies on the screen. */
  async sheet(file: string): Promise<void> {
    this.plain = false; this.easel.open = file; await this.front(); this.holds = undefined; await this.keys('ctrl+o'); await this.file(/^open$/i, file); if (!(await this.title(path.parse(file).name))) throw new Refused('now', 'Paint did not open the sheet.'); this.holds = pictureIn(`${path.basename(file)} - Paint`); this.spots.clear(); this.dipped = this.tool = ''; this.slot = undefined; await this.nap(300); await this.front();
    for (let n = 0; !new RegExp(`${this.wide}\\D+${this.tall}`).test(await this.size()); n++) { if (n > 30) throw new Refused('now', 'The sheet in Paint has another size than I made it.'); await this.nap(100); }
    await this.show();
  }
  /** Shows all of the sheet, and finds out where it lies on the screen. */
  private async show(): Promise<void> {
    const canvas = (await this.c.desktop.windows()).windows.find((x) => x.hwnd === this.main!.hwnd)!.rect, slider = async (): Promise<Control | undefined> => (await this.look()).controls.find((x) => /^slider\b/.test(x.role) && /^zoom/i.test(x.name)), zoom = async (): Promise<number> => parseFloat((await slider())?.value ?? '0');
    await this.scale();
    // As large as fits: half size on a normal screen, smaller on a small one. What Paint really shows is measured, because a scaled screen can show the sheet larger than the number says.
    const room = canvas[3]! - (this.old ? 175 : 211 * this.big), steps = (this.old ? [100, 50, 25] : [100, 50, 40, 30, 25]).filter((k) => this.fits(room, (this.tall * k) / 100, k / 100) || k === 25);
    for (const [i, want] of steps.entries()) {
      let now = await zoom(); const step = async (key: string): Promise<void> => { await this.keys(key); for (const end = Date.now() + 700, was = now; now === was && Date.now() < end; ) { await this.nap(40); now = await zoom(); } };
      for (let n = 0; now < want && n < 24; n++) await step('ctrl+pageup'); for (let n = 0; now > want && n < 24; n++) await step('ctrl+pagedown'); if (!now || now > want) throw new Refused('now', 'I could not set the zoom in Paint.');
      this.zoom = now / 100; this.said = now; await this.nap(250); if (await this.place(canvas, room, i === steps.length - 1)) return;
    }
    throw new Refused('now', 'The poster does not fit on this screen. Make the scale in Windows smaller, or use a larger screen.');
  }
  /** Is there room for the whole sheet, and in the new Paint also for the bar with the letters, which hangs over its top? */
  private fits(room: number, tall: number, zoom: number): boolean { return this.old ? tall + 4 <= room : (room - tall) / 2 >= 48 * this.big - 40 * zoom; }
  /** The corner of the sheet, read from Paint itself. */
  private async place([x, y, w, h]: number[], room: number, last: boolean): Promise<boolean> {
    const mid: P = [this.old ? x! + 5 + 100 : x! + w! / 2, y! + h! / 2]; let f: Found | undefined;
    for (let n = 0; n < 20; n++) { f = await this.c.desktop.fact({ do: 'drag', from: { x: mid[0], y: mid[1] + n * 7 }, to: { x: mid[0] + 9, y: mid[1] + n * 7 + 9 } }, this.signal).catch(() => undefined); const b = f?.ticket.box; if (b && /on canvas$/i.test(f!.name) && (this.old || Math.abs(b[3] / b[2] - this.tall / this.wide) < 0.02)) break; f = undefined; await this.nap(80); }
    const b = f?.ticket.box; if (b && !this.old) { this.zoom = b[2] / this.wide; if (Math.abs(this.zoom * this.wide - (this.said / 100) * this.wide) < 2) this.zoom = this.said / 100; /* its width is told without what comes after the point: 599 for 600, and from near everything was a point beside its place (laptop, 30 Dec 2026) */ if (!this.fits(room, b[3], this.zoom) && (!last || b[3] > room - 8)) return false; } else if (!b && !this.old && this.big > 1.01) { if (last) throw new Refused('now', 'I cannot see where the sheet lies in Paint.'); return false; }
    this.at = b ? (this.old ? [b[0] + 5, b[1] + 5] : [b[0], b[1]]) : this.old ? [x! + 5, y! + 144] : [Math.round(mid[0] - (this.wide * this.zoom) / 2), Math.round(y! + 173 + (h! - 173 - 38 - this.tall * this.zoom) / 2)];
    this.rest = [this.old ? x! + w! - 200 : x! + 190 * this.big /* on the left: at the right edge the notes of Windows come up, also our own */, y! + h! - 130 * this.big]; this.note(`sheet at ${this.at.join(',')} size ${b?.join(',') ?? 'not read'} zoom ${this.zoom} scale ${this.big}`); return true;
  }
  private on(x: number, y: number): P { return [this.at[0] + x * this.zoom, this.at[1] + y * this.zoom]; }
  /** Is this close to one of the small squares with which the sheet itself is made larger or smaller? */
  /** The corners of a form, none of them on a handle of the sheet: there the newest Paint swallows the click, and a wall that filled a corner of the picture was cut off slantwise (laptop, 29 Dec 2026). A corner of the sheet becomes two points close beside it, a point at the middle of a side moves along that side. */
  private besideHandles(p: P[]): P[] {
    if (this.old) return p; const d = (14 * this.big) / this.zoom, W = this.wide - EDGE, H = this.tall, out: P[] = [];
    for (const [i, [x, y]] of p.entries()) {
      if (!this.handle(x, y, 12)) { out.push([x, y]); continue; } const prev = p[(i + p.length - 1) % p.length]!, side = (v: number, max: number): number => (v < max / 4 ? 0 : v > (max * 3) / 4 ? 1 : -1), a = side(x, W), b = side(y, H);
      if (a >= 0 && b >= 0) { const one: P = [x, b ? H - d : d], two: P = [a ? W - d : d, y], near = (q: P): number => Math.hypot(q[0] - prev[0], q[1] - prev[1]); out.push(...(near(one) < near(two) ? [one, two] : [two, one])); }
      else if (a < 0) out.push([x + (prev[0] < x ? -d : d), y]); else out.push([x, y + (prev[1] < y ? -d : d)]);
    }
    return out.filter((q, i) => { const o = out[(i + out.length - 1) % out.length]!; return Math.hypot(q[0] - o[0], q[1] - o[1]) > (this.handle(q[0], q[1], 26) ? 12 : 1.2 / this.zoom); }); // the same point twice is one corner; the points beside a handle are far apart anyway
  }
  private handle(x: number, y: number, far = 10): boolean { const near = (far * this.big) / this.zoom, a = [0, this.wide / 2, this.wide].findIndex((v) => Math.abs(x - v) < near), b = [0, this.tall / 2, this.tall].findIndex((v) => Math.abs(y - v) < near); return a >= 0 && b >= 0 && !(a === 1 && b === 1); /* eight handles: there is none in the middle of the sheet, where two columns came out slanted (laptop, 30 Dec 2026) */ }
  /** A click on the grey around the sheet: it finishes what was drawn. */
  private settle(whole = false): Promise<Found> { return this.click(...this.rest, whole); }

  /** Dips the brush into the pot with this colour. `text`: letters take the first colour, filled shapes the second. */
  private async dip(c: string, map: Map<string, P>, text = false, next?: 'Rectangle' | 'Oval' | 'Polygon'): Promise<void> {
    const [into, on] = text ? [1, 1] as const : this.fills; if (this.dipped === c && this.slot === on) return; if (this.plain) return (await this.fromPot(c, next)) ? undefined : this.mix(c); await this.colour(into);
    await this.button(/^Colou?r picker$/); this.tool = ''; await this.click(...this.on(...map.get(c)!)); await this.colour(on); this.dipped = c;
  }
  /** Has this colour been mixed before, so that it stands in a pot under the picture? Dipping there takes a fraction of the time that "Edit colours" takes. A portrait of 320 forms changes its colour far more than a hundred times (laptop, 29 Dec 2026: 14 minutes, most of it in that window). */
  private async fromPot(c: string, next?: 'Rectangle' | 'Oval' | 'Polygon'): Promise<boolean> {
    const pot = this.close ? this.onPicture(c) : (this.potted.get(c) ?? this.onPicture(c)); if (!pot) return false; const [into, on] = this.fills, want = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), good = (d?: number[]): boolean => !d || want.every((v, i) => Math.abs(v - d[i]!) < 12); /* no picture to look at: the saved file is checked at the end */
    if (!(await this.press([into === this.slot ? undefined : this.slotName(into), /^Colou?r picker$/]))) { await this.colour(into); await this.button(/^Colou?r picker$/); } this.slot = into; this.tool = ''; await this.holding(/colou?r/i); const all = next && (await this.press([this.slotName(on), new RegExp(`^${next}$`)], this.on(...pot))); if (all) { this.slot = on; this.tool = next; } else await this.click(...this.on(...pot)); const sample = this.spots.get(`^Colou?r ?${into}\\b`); let got = sample && (await this.dot(sample)); for (let i = 0; i < 10 && !good(got); i++) { await this.nap(40); got = sample && (await this.dot(sample)); }
    if (!good(got)) { this.note(`the pot of ${c} gave ${got?.join(' ') ?? 'nothing'}`); this.potted.delete(c); this.close?.not.add(c); return false; } await this.colour(on); /* the pot is dipped, the slot and the tool taken in one go when their places are known */ this.dipped = c; return true;
  }
  private slotName(slot: 1 | 2): RegExp { return slot === 1 ? /^Colou?r ?1\b/ : /^Colou?r ?2\b/; }
  /** Several buttons of the toolbar in one go, when their places are known. False: nothing was pressed, or not surely all of them. */
  private async press(names: (RegExp | undefined)[], /** a place on the sheet to press before them */ first?: P): Promise<boolean> {
    const l = names.filter((n): n is RegExp => !!n), at = l.map((n) => this.spots.get(n.source)); if (this.old || l.length < 2 || at.some((p) => !p)) return false;
    const k = first ? 1 : 0; return (await this.send([...(first ? [first] : []), ...at].map((p) => ({ do: 'press', at: { x: Math.round(p![0]), y: Math.round(p![1]) } }) as Step), (f) => { for (const [i, x] of f.slice(k).entries()) if (!l[i]!.test(exact(x.name))) { this.spots.clear(); throw new Again(`"${x.name}" is where a button was`); } })) === l.length + k;
  }
  /** Waits until the sheet itself says that this tool is on. Paint tells it a moment after the press. */
  private async holding(tool: RegExp): Promise<void> {
    if (this.old) return; const [x, y] = this.on(this.wide * 0.37, this.close ? (this.close.from + this.close.to) / 2 : this.high * 0.41), s: Step = { do: 'press', at: { x: Math.round(x), y: Math.round(y) } }; for (let n = 0; n < 14; n++) { const name = await this.c.desktop.fact(s, this.signal).then((f) => /^using (.+) tool on canvas$/i.exec(exact(f.name))?.[1], () => undefined); if (name === undefined || tool.test(name)) return; await this.nap(20); }
  }
  /** Puts the colour that is on the brush into a pot of its own, when it is needed again later. The strip with the pots is cut off at the end. */
  private async fillPot(c: string): Promise<void> {
    if (!this.plain || this.close || this.potted.has(c) || !((this.later.get(c) ?? 0) > 0)) return; const n = this.pots, place = n < 26 ? n * POT + POT / 2 + 8 : 760 + (n - 26) * POT, full = place + POT > this.wide - 20, empty = full ? [...this.potted.keys()].find((k) => !((this.later.get(k) ?? 0) > 0)) : undefined; if (full && !empty) return; /* a colour that is not needed again gives its pot to the next one */ const x = empty ? this.potted.get(empty)![0] : place; if (empty) this.potted.delete(empty); else this.pots++; // the box between them is the one that tried the colours
    const y = this.high + STRIP / 2, at = (d: number): P => [x + d, y + d]; await this.take('Rectangle'); const [a, b] = [this.on(...at(-9)), this.on(...at(9))]; const pull: Step = { do: 'drag', from: { x: a[0], y: a[1] }, to: { x: b[0], y: b[1] }, ms: 40 }; if (this.old || (await this.send([pull, { do: 'press', at: { x: Math.round(this.rest[0]), y: Math.round(this.rest[1]) } }])) < 2) { await this.do(pull, true); await this.settle(true); }
    const want = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); for (let i = 0; i < 8; i++) { const got = await this.dot(this.on(x, y)); if (!got || want.every((v, k) => Math.abs(v - got[k]!) < 12)) { this.potted.set(c, [x, y]); return; } await this.nap(40); } this.note(`no pot for ${c}`);
  }
  private async take(name: 'Rectangle' | 'Oval' | 'Polygon' | 'Text'): Promise<void> { if (this.tool === name) return; await this.button(new RegExp(`^${name}$`), name === 'Text' ? /^button\b/ : /^(button|item)\b/); this.tool = name; }
  /** Waits until a menu that is closing no longer lies over this spot. In the new Paint its cover is a button called "Close", and pressing that asked the owner. */
  private async free(x: number, y: number): Promise<boolean> { for (let n = 0; n < 25; n++) { const f = await this.c.desktop.fact({ do: 'press', at: { x: Math.round(x), y: Math.round(y) } }, this.signal).catch(() => undefined); if (f && !/^close$/i.test(exact(f.name))) return true; await this.nap(80); } return false; }
  /** Shapes without a line around them, filled with one colour. */
  private async style(): Promise<void> {
    if (this.styled) return; await this.take('Rectangle'); await this.nap(200);
    for (const [menu, item] of [[this.old ? /^outline$/i : /^shape outline$/i, /^no outline$/i], [this.old ? /^fill$/i : /^shape fill$/i, /^solid (fill|colou?r)$/i]] as const) for (let n = 0; ; n++) try { if (!this.find(await this.look(), item, /^menuitem\b/)?.box) { const [x, y, w, h] = (await this.see(menu, /^(split)?button\b/)).box!; if (!(await this.free(x + w / 2, y + h / 2))) { await this.keys('esc'); throw new Replan('A menu lies over it.'); } await this.tap(x + w / 2, y + h / 2); } await this.nap(250); const i = (await this.see(item, /^menuitem\b/, 2000)).box!; await this.click(i[0] + i[2] / 2, i[1] + i[3] / 2); await this.nap(250); break; } catch (e) { if (!(e instanceof Replan) || n > 3) throw e; await this.front(); }
    this.styled = true;
  }
  /** One small box in the strip that is cut off at the end: does it get the colour that was dipped? If not, the other of Paint's two colours is taken. */
  private async learn(map: Map<string, P>): Promise<void> {
    if (this.tried) return; const grey = (c: string): number => Math.abs([1, 3, 5].reduce((a, i) => a + parseInt(c.slice(i, i + 2), 16), 0) - 382), some = this.plain ? ['#3a7bd5', '#d5563a', '#3ab56b', '#a23ad5'] : [...map.keys()].sort((a, b) => grey(a) - grey(b));
    for (const [n, way] of ([[2, 1], [2, 2], [1, 2], [1, 1]] as const).entries()) { // each time another colour, so that one left over from the try before cannot look right
      const c = some[n % some.length]!, want = [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)); this.fills = [...way]; this.dipped = ''; await this.shape({ k: 'rect', c, at: [650, this.high + 6, 90, STRIP - 12] }, map); await this.nap(200); const got = await this.dot(this.on(695, this.high + STRIP / 2)); if (!got || want.every((v, i) => Math.abs(v - got[i]!) < 30)) { this.tried = true; this.note(`forms take colour ${way[0]}, with colour ${way[1]} on`); return; } this.note(`with colour ${way.join(' and ')} a form came out as ${got.join(' ')}, not ${want.join(' ')}`);
    }
    throw new Refused('now', 'Paint does not fill forms with the colour I choose.');
  }
  /** A list of steps in one go. Each is checked, allowed and written down by itself. Gives back how many are done; 0 when they have to go one by one. */
  private async send(l: Step[], sure?: (f: Found[]) => void): Promise<number> {
    // The helper keeps 200 permits at most and each for five seconds, so a form with very many corners goes in portions; it stays open in between (laptop, 30 Dec 2026).
    if (l.length > 50) { let done = 0; while (done < l.length) { const rest = l.length - done, some = l.slice(done, done + (rest === 51 ? 49 : 50)), n = await this.send(some, done ? undefined : sure); done += Math.max(0, n); if (n < some.length) return done || n; } return done; }
    const { n, err } = await this.c.together(l, this.who, sure).catch((e: unknown) => { if (e instanceof Stopped || e instanceof Refused || this.signal.aborted || !(e instanceof Error)) throw e; return { n: -1, err: e }; });
    if (err) { if (err instanceof Stopped || err instanceof Refused) throw err; await this.back(err); await this.front(); throw err instanceof Again ? err : new Again(err.message); } return n;
  }
  /** The corners in the order in which they are set. Paint ends a form as soon as the button goes down or up within some 14 points of the sheet from its first corner, at any zoom, and the strokes of a small letter are thinner than that: it ended early and got a tail (laptop, 30 Dec 2026). So the first corner has nothing near it; when there is none like that, the form begins at a free place beside it and goes back there the same way, a line without any width that paints nothing. */
  private turned(p: P[]): P[] {
    const px = Math.max(1, this.big / 1.28) / this.zoom, room = (a: P, but = -1): number => p.reduce((m, b, i) => (i === but ? m : Math.min(m, Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])))), Infinity), fits = ([x, y]: P): boolean => x > 8 * px && y > Math.max(8 * px, (this.close?.from ?? 0) + 8 * px) && x < this.wide - EDGE - 8 * px && y < Math.min(this.high, this.close?.to ?? this.high) - 8 * px && !this.handle(x, y, 26);
    const from = (k: number): P[] => [...p.slice(k), ...p.slice(0, k)], first = Math.max(0, p.findIndex(([a, b]) => !this.handle(a, b, 26))), free = p.findIndex((a, i) => !this.handle(a[0], a[1], 26) && room(a, i) > Math.max(12 * px, 19)); if (free >= 0) return from(free);
    for (let far = 14; far <= 100; far += 4) for (let k = 0; k < p.length; k += Math.max(1, Math.floor(p.length / 12))) for (let n = 0; n < 8; n++) { const a = p[k]!, s: P = [a[0] + Math.cos((n * Math.PI) / 4) * far * px, a[1] + Math.sin((n * Math.PI) / 4) * far * px]; if (fits(s) && !this.handle(a[0], a[1], 26) && room(s) > Math.max(13 * px, 19)) return [s, ...from(k), a]; }
    return from(first);
  }
  /** The corners after the first side, and back to the first one. Two clicks close together would be a double click for Paint, and that ends the form; so a corner close to the one before is not clicked but pulled there from far away: the button goes down elsewhere and comes up exactly on the corner. Before that no corner could be nearer than 14 points to the next, and every small letter came out torn (laptop, 30 Dec 2026). */
  private ways(p: P[]): Step[] {
    const at = (q: P): { x: number; y: number } => { const [x, y] = this.on(...q); return { x: Math.round(x), y: Math.round(y) }; }, near = 7 * Math.max(1, this.big / 1.28), far = 34 * this.big, start = at(p[0]!), out: Step[] = []; let down = start, last = at(p[1]!), before = last;
    for (const [i, q] of [...p.slice(2), p[0]!].entries()) {
      const c = at(q), end = i === p.length - 2; if (!end && c.x === last.x && c.y === last.y) continue; const close = (a: { x: number; y: number }): boolean => Math.abs(a.x - c.x) < near && Math.abs(a.y - c.y) < near; before = last; last = c;
      if (!close(down) && !close(before)) { out.push({ do: 'press', at: c }); down = c; continue; }
      const from = [[1, 0], [0, 1], [-1, 0], [0, -1], [.7, .7], [-.7, .7], [-.7, -.7], [.7, -.7]].map(([a, b]) => ({ x: Math.round(c.x + a! * far), y: Math.round(c.y + b! * far) })).filter((s) => { const x = (s.x - this.at[0]) / this.zoom, y = (s.y - this.at[1]) / this.zoom, e = 6 / this.zoom; return x > e && y > Math.max(e, (this.close?.from ?? 0) + e) && x < this.wide - EDGE - e && y < Math.min(this.high, this.close?.to ?? this.high) - e && !this.handle(x, y, 26) && Math.max(Math.abs(s.x - start.x), Math.abs(s.y - start.y)) > Math.max(near * 2.5, 19 * this.zoom) && Math.hypot(s.x - down.x, s.y - down.y) > near * 2; })[0];
      if (!from) { out.push({ do: 'press', at: c }); down = c; continue; } out.push({ do: 'drag', from, to: c, ms: 12 }); down = from;
    } return out;
  }
  /** A whole form in the new Paint: pulled, closed, and finished with a click beside the sheet, all in one go. Waiting after each click took three quarters of its time (laptop, 29 Dec 2026). */
  private steps(s: Shape): Step[] {
    const at = (p: P): { x: number; y: number } => { const [x, y] = this.on(...p); return { x: Math.round(x), y: Math.round(y) }; }, out = (16 * this.big) / this.zoom, edge = ([x, y]: P): P => [x <= 0 ? -out : x >= this.wide ? this.wide + out : x, y <= 0 ? -out : y], pull = (a: P, b: P, ms: number): Step => ({ do: 'drag', from: at(a), to: at(b), ms }), rest: Step = { do: 'press', at: { x: Math.round(this.rest[0]), y: Math.round(this.rest[1]) } };
    if (s.k === 'rect') {
      const [x, y, w, h] = s.at, free = (v: number, max: number): boolean => v > 8 && v < max - 8, from = (a: number, len: number, max: number, split = false): [number, number[]] => (!split && free(a, max) ? [a, [a + len]] : !split && free(a + len, max) ? [a + len, [a]] : [Math.round(a + len * 0.4), [a, a + len]]);
      let [sx, ex] = from(x, w, this.wide); const [sy, ey] = from(y, h, this.tall); if (this.handle(sx, sy, 26)) [sx, ex] = from(x, w, this.wide, true); return ex.flatMap((a) => ey.flatMap((b) => [pull([sx, sy], edge([a, b]), 48), rest]));
    }
    if (s.k === 'oval') { const [x, y, w, h] = s.at, c: P[] = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]], i = Math.max(0, c.findIndex(([a, b]) => a >= 0 && b >= 0 && a < this.wide - EDGE && b < this.high && !this.handle(a, b))); return [pull(c[i]!, c[3 - i]!, 48), rest]; }
    const inner = this.besideHandles(s.p.map(([x, y]): P => [Math.max(0, Math.min(this.wide - EDGE, x)), Math.max(1 / this.zoom, y)])), p = this.turned(inner); return p.length < 3 ? [] : [pull(p[0]!, p[1]!, 24), ...this.ways(p), rest];
  }
  /** As many of these forms as fit into one go: they have the same colour and the same tool. Gives back how many are painted; fewer than one: the first has to be painted step by step. */
  private async several(l: Shape[]): Promise<number> {
    const tool = l[0]!.k === 'rect' ? 'Rectangle' : l[0]!.k === 'oval' ? 'Oval' : 'Polygon', list: Step[] = [], ends: number[] = []; for (const s of l) { const x = this.steps(s); if (ends.length && list.length + x.length > 60) break; list.push(...x); ends.push(list.length); }
    const n = await this.send(list, (f) => { const t = /^using (\w+) tool on canvas$/i.exec(exact(f[0]!.name))?.[1]; if (t && t.toLowerCase() !== tool.toLowerCase()) { this.tool = ''; throw new Again(`Paint holds the ${t} tool.`); } }); const done = ends.filter((e) => e <= n).length; if (n > 0 && !ends.includes(n)) { await this.keys('esc'); await this.settle(); } return done;
  }
  /** The corners between the first side and the last corner, sent to the helper together: each one is checked, allowed and written down by itself, only nobody waits for a change of the picture that cannot come before the form is closed. That wait was more than half of the time of a portrait (laptop, 29 Dec 2026). Gives back how many are done. */
  private async corners(l: Step[]): Promise<number> {
    return this.old || l.length < 2 ? 0 : this.send(l);
  }
  private async stroke(s: Shape): Promise<void> {
    // In the new Paint a sheet has handles at its corners and in the middle of its sides, so a rectangle that reaches the edge begins well outside. The corners of other shapes stay inside: a click beside the sheet would end them.
    const out = (16 * this.big) / this.zoom, edge = ([x, y]: P): P => (this.old ? [x, y] : [x <= 0 ? -out : x >= this.wide ? this.wide + out : x, y <= 0 ? -out : y]), inside = ([x, y]: P): P => [Math.max(0, Math.min(this.wide - EDGE, x)), Math.max(1 / this.zoom, y)], pull = async (a: P, b: P, ms: number): Promise<Found> => { const [p, q] = [this.on(...a), this.on(...b)]; return this.do({ do: 'drag', from: { x: p[0], y: p[1] }, to: { x: q[0], y: q[1] }, ms }, true); };
    const right = (f: Found): void => { const t = /^using (\w+) tool on canvas$/i.exec(exact(f.name))?.[1]; if (t && t.toLowerCase() !== this.tool.toLowerCase()) { this.tool = ''; throw new Again(`Paint holds the ${t} tool.`); } };
    // The newest Paint draws nothing when a pull begins beside the sheet, and near a corner it makes the sheet smaller instead (laptop, 28 Dec 2026). So a box is pulled from a point inside, over the edge where it reaches it: at once, or in two or four parts when both sides reach an edge.
    if (s.k === 'rect' && !this.old) {
      const [x, y, w, h] = s.at, free = (v: number, max: number): boolean => v > 8 && v < max - 8, from = (a: number, len: number, max: number, split = false): [number, number[]] => (!split && free(a, max) ? [a, [a + len]] : !split && free(a + len, max) ? [a + len, [a]] : [Math.round(a + len * 0.4), [a, a + len]]);
      let [sx, ex] = from(x, w, this.wide); const [sy, ey] = from(y, h, this.tall); if (this.handle(sx, sy, 26)) [sx, ex] = from(x, w, this.wide, true); for (const a of ex) for (const b of ey) { right(await pull([sx, sy], edge([a, b]), 70)); await this.settle(true); }
      return;
    }
    if (s.k !== 'poly') { const [x, y, w, h] = s.at, c: P[] = [[x, y], [x + w, y], [x, y + h], [x + w, y + h]], free = c.findIndex(([a, b]) => a >= 0 && b >= 0 && a < this.wide - EDGE && b < this.high && !this.handle(a, b)), i = Math.max(0, free); right(await pull(s.k === 'rect' ? edge(c[i]!) : c[i]!, s.k === 'rect' ? edge(c[3 - i]!) : c[3 - i]!, 70)); }
    else { const in0 = this.besideHandles(s.p.map(inside)), p = this.old ? in0 : this.turned(in0); right(await pull(p[0]!, p[1]!, 50)); if (this.old) { for (const q of p.slice(2, -1)) await this.click(...this.on(...q), true); await this.click(...this.on(...p.at(-1)!), true, 2); } else { const rest = this.ways(p), k = await this.corners(rest); for (const s of rest.slice(k)) await this.do(s, true); } }
    await this.settle(true);
  }
  /** Draws one shape, from its colour to its last corner, and once more from the start when something came in between. */
  private async shape(s: Shape, map: Map<string, P>): Promise<void> {
    for (let n = 0; ; n++) try { await this.dip(s.c.toLowerCase(), map); await this.take(s.k === 'rect' ? 'Rectangle' : s.k === 'oval' ? 'Oval' : 'Polygon'); await this.stroke(s); return; } catch (e) {
      if (!(e instanceof Again) || n > 6) throw e; this.note(`again: ${e.message}`); this.spots.clear(); this.dipped = this.tool = ''; this.slot = undefined; await this.front(); await this.keys('esc'); await this.settle(); await this.again();
    }
  }
  /** All these forms, in their order. In the new Paint those of one colour go together. */
  private async all(l: Shape[], map: Map<string, P>, say: (n: number) => void = () => {}, each: (i: number) => Promise<void> = async () => {}): Promise<void> {
    for (let i = 0, slips = 0; i < l.length; ) {
      const s = l[i]!, c = s.c.toLowerCase(), held = this.dipped; let k = 0; if (!this.old && slips < 3) try {
        const tool = s.k === 'rect' ? 'Rectangle' : s.k === 'oval' ? 'Oval' : 'Polygon', was = this.tool; await this.dip(c, map, false, tool); if (this.tool !== tool) await this.take(tool); if (was !== tool || this.dipped !== held) await this.holding(new RegExp(`^${tool}$`, 'i'));
        let to = i + 1; while (to < l.length && to - i < 12 && l[to]!.k === s.k && l[to]!.c.toLowerCase() === c) to++; k = await this.several(l.slice(i, to)); if (k) slips = 0;
      } catch (e) { if (!(e instanceof Again)) throw e; slips++; this.note(`again: ${e.message}`); await this.over(); continue; }
      if (k < 1) { await this.shape(s, map); k = 1; } for (let n = 0; n < k; n++) await each(i + n); i += k; say(i);
    }
  }
  /** Something came in between: nothing that was known of Paint's buttons and colours counts any more, and the form that was begun is dropped. */
  private async over(): Promise<void> { this.spots.clear(); this.dipped = this.tool = ''; this.slot = undefined; await this.front(); await this.keys('esc'); await this.settle(); await this.again(); }
  /* ---------- from near ---------- */
  /** The brush is dipped in the picture itself, where this colour lies: the pots cannot be seen from near, and there are fewer of them than a portrait has colours. What was dipped is looked at before it is used. */
  private onPicture(c: string): P | undefined {
    const k = this.close, p = k?.pic ?? this.live; if (!p || k?.not.has(c)) return undefined; const from = k?.from ?? 0, to = k?.to ?? this.high, [r, g, b] = num(c); for (const far of k ? [3, 2, 1] : [5, 4]) for (let y = Math.ceil(from) + far + 6; y < Math.min(this.high, to) - far - 6; y++) next: for (let x = far + 14; x < this.wide - EDGE - far - 14; x++) {
      for (let v = -far; v <= far; v++) for (let u = -far; u <= far; u++) { const i = ((y + v) * p.w + x + u) * 3; if (p.data[i] !== r || p.data[i + 1] !== g || p.data[i + 2] !== b) continue next; } return [x + 0.5, y + 0.5]; }
    return undefined;
  }
  private drawn(p: Pixels, s: Shape): void { const c = num(s.c); rows(s, p.w, p.h, (at, n) => { for (let q = at * 3, e = q + n * 3; q < e; q += 3) p.data.set(c, q); }); }
  /** Where does the sheet lie now? The screen is compared with the picture that is on it, so nothing has to be believed about how far a turn of the wheel goes. Undefined: not surely found. `sure`: something is painted here next, so it has to be clear; on the way there a smooth part of the picture may be in sight, where little tells one place from another, and a wrong guess only costs another turn of the wheel. */
  private async locate(sure = true): Promise<P | undefined> {
    const [x, y, w, h] = (await this.c.desktop.windows()).windows.find((v) => v.hwnd === this.main!.hwnd)!.rect as [number, number, number, number], z = this.zoom, p = this.close!.pic, wide = Math.round(this.wide * z), left = Math.round(x + w / 2 - wide / 2), top = Math.round(y + 173 * this.big + 6), tall = Math.round(h - 211 * this.big - 14);
    const s = await this.c.hands.ask('shot', { rect: [left + 40, top, wide - 80, tall], half: true, q: 90 }); if (typeof s.jpeg !== 'string') return undefined; let j; try { j = readJpeg(Buffer.from(s.jpeg, 'base64')); } catch { return undefined; }
    const off = (dx: number, oy: number, many: number): number => { let sum = 0, n = 0; for (let v = 0.5; v < many; v++) for (let u = 0.5; u < many; u++) { const a = Math.floor((u * j.w) / many), b = Math.floor((v * j.h) / many), sx = Math.floor((a * 2 + 41 - dx) / z), sy = Math.floor(oy + (b * 2 + 1) / z), i = (b * j.w + a) * 3, k = (sy * p.w + sx) * 3; n++; if (sx < 0 || sy < 0 || sx >= p.w || sy >= p.h) { sum += 60; continue; } sum += Math.min(80, (Math.abs(j.d[i]! - p.data[k]!) + Math.abs(j.d[i + 1]! - p.data[k + 1]!) + Math.abs(j.d[i + 2]! - p.data[k + 2]!)) / 3); } return sum / n; };
    let best: [number, number, number] = [0, 0, Infinity]; const all: [number, number][] = []; for (let oy = -tall / z / 2; oy < this.tall; oy += 2) { const e = off(0, oy, 30); all.push([oy, e]); if (e < best[2]) best = [0, oy, e]; }
    for (const [step, reach] of [[2, 6], [1, 2], [0.5, 1]] as const) { const [cx, cy] = best; for (let dx = cx - reach; dx <= cx + reach; dx += step) for (let oy = cy - reach / z; oy <= cy + reach / z; oy += step / z) { const e = off(dx, oy, 64); if (e < best[2] || (dx === cx - reach && oy === cy - reach / z)) best = [dx, oy, e]; } }
    const other = Math.min(...all.filter(([oy]) => Math.abs(oy - best[1]) > 8).map(([, e]) => e));
    // Much white, or a shield with straight sides: that looks the same a little higher up, and half of a logo was missing (laptop, 30 Dec 2026). Paint itself says on which point of the sheet the mouse stands, and that is also exact enough for two views to fit together.
    const clear = best[2] < 9 && other > best[2] * 1.4 + 0.3; if (!clear || (sure && this.close!.exact)) {
      const told = await this.told([left, top, wide, tall]); if (told) { const at: [number, number, number] = [told[0] - left, (top - told[1]) / z, 0]; at[2] = off(at[0], at[1], 64); if (at[2] >= 9) { this.note(`the sheet does not look as it should: ${at[2].toFixed(1)}`); return undefined; } best = at; }
      else if (sure ? !clear : best[2] >= 9) { this.note(`the sheet was not found from near: ${best[2].toFixed(1)}, elsewhere ${other.toFixed(1)}`); return undefined; }
    }
    this.at = [left + best[0], top - best[1] * z]; this.close!.from = Math.max(0, best[1] + 4 / z); this.close!.to = Math.min(this.high, best[1] + (tall - 4) / z); this.rest = [Math.round(this.at[0] - 40 * this.big), Math.round(top + tall * 0.3)]; return this.at;
  }
  /** After the owner or another window came in between, the sheet may lie somewhere else. */
  /** Where the corner of the sheet is on the screen, by the places of the mouse that Paint shows at the bottom. Every place allows less than one point of play; together they leave about a quarter. */
  private async told([left, top, wide, tall]: number[]): Promise<P | undefined> {
    const z = this.zoom; let lo: number[] = [], hi: number[] = [], good = 0; for (const [u, v] of [[0.3, 0.38], [0.7, 0.62], [0.12, 0.2], [0.88, 0.8], [0.46, 0.53]] as const) {
      const at = [Math.round(left! + wide! * u), Math.round(top! + tall! * v)] as const; await this.c.desktop.point(at[0], at[1], this.signal); let got: number[] | undefined; for (let n = 0; n < 4 && !got; n++) { await this.nap(80); const m = (await this.look()).controls.map((c) => /^(\d+), ?(\d+) ?px$/.exec(exact(c.name))).find(Boolean); if (m && Math.abs(+m[1]! - (at[0] - left!) / z) < 5) got = [+m[1]!, +m[2]!]; }
      if (!got) continue; const l = got.map((q, k) => at[k]! - (q + 1) * z), h = got.map((q, k) => at[k]! - q * z); if (!good || [0, 1].some((k) => l[k]! > hi[k]! + 0.3 || h[k]! < lo[k]! - 0.3)) { if (good) this.note(`Paint shows the mouse at ${got.join(', ')}, that does not fit`); lo = l; hi = h; good = 1; continue; } good++; lo = lo.map((q, k) => Math.max(q, l[k]!)); hi = hi.map((q, k) => Math.min(q, h[k]!));
    }
    if (good < 2) return undefined; this.note(`by the mouse the sheet is at ${lo.map((q, k) => `${q.toFixed(2)} to ${hi[k]!.toFixed(2)}`).join(', ')}`); const place = (k: number): number => { const n = Math.floor(hi[k]! + 0.02); return n > lo[k]! ? n : (lo[k]! + hi[k]!) / 2; }; return [place(0), place(1)]; // Windows puts it on whole points of the screen
  }
  private async again(): Promise<void> { if (this.close && !(await this.locate())) throw new Lost(); }
  /** Zooms in and paints small strokes at the places that count most, as a painter goes near for a face. Everything is measured on the screen; when the sheet is not surely found, nothing is painted from near. Gives back the strokes. */
  /** The zoom from near, and how much of the sheet can be seen there. */
  private async reach(): Promise<{ num1: number; z: number; high: number } | undefined> {
    const r = (await this.c.desktop.windows()).windows.find((x) => x.hwnd === this.main!.hwnd)!.rect, real = this.zoom / (this.said / 100), num1 = [200, 100].find((k) => this.wide * (k / 100) * real + 300 * this.big <= r[2]! && (k / 100) * real > this.zoom * 1.4); return num1 ? { num1, z: (num1 / 100) * real, high: (r[3]! - 211 * this.big - 14) / ((num1 / 100) * real) } : undefined;
  }
  private async nearer(o: Near, pic: Pixels, map: Map<string, P>, say: (s: string) => void, ready?: { box: Box4; forms: Shape[] }[]): Promise<Shape[]> {
    const m = await this.reach(); if (!m) { this.note('no room to go nearer'); return []; } const { num1, z, high } = m, apart = Math.max(8, Math.ceil((7 * this.big) / z) + 1), W = this.wide - EDGE; if (!ready) say('thinking about the face from near');
    const flat = (p: Pixels): Pixels => { const data = new Uint8Array(W * this.high * 3); for (let y = 0; y < this.high; y++) data.set(p.data.subarray(y * p.w * 3, (y * p.w + W) * 3), y * W * 3); return { w: W, h: this.high, data }; }, now = flat(pic);
    const boxes = ready ? ready.map((v) => v.box) : o.places.flatMap(([a, b, c, d]): [number, number, number, number][] => { const n = Math.max(1, Math.ceil(((d - b) * this.high) / (high * 0.7))); return Array.from({ length: n }, (_, i): [number, number, number, number] => [Math.max(20, a * W), Math.max(20, (b + ((d - b) * i) / n) * this.high), Math.min(W - 20, c * W), Math.min(this.high - 20, (b + ((d - b) * (i + 1)) / n) * this.high)]); });
    const plans = ready ? ready.map((v) => v.forms) : await Promise.all(boxes.map((b) => o.think(now, b, apart))), done: Shape[] = [], all = plans.reduce((a, l) => a + l.length, 0); if (!all) return [];
    let notch = 120; /* how far one turn goes on the screen: measured, because every mouse setting differs */ const was = { at: this.at, zoom: this.zoom, rest: this.rest }; await this.front(); await this.settle(); try {
      for (let n = 0; n < 24; n++) { const v = parseFloat((await this.look()).controls.find((x) => /^slider\b/.test(x.role) && /^zoom/i.test(x.name))?.value ?? '0'); if (v >= num1) { if (v > num1) throw new Lost(); break; } await this.keys('ctrl+pageup'); await this.nap(120); } await this.nap(300); this.zoom = z; this.close = { pic: { ...pic, data: pic.data.slice() }, from: 0, to: 0, not: new Set(), exact: !!ready }; this.spots.clear(); this.dipped = '';
      for (const [i, l] of plans.entries()) {
        if (!l.length) continue; const [, top, , low] = boxes[i]!; let far = NaN, turns = 0; for (let n = 0; ; n++) { // the wheel is turned until the place is in sight
          if (!(await this.locate(false))) throw new Lost(); const { from, to } = this.close, y = this.at[1]; if (turns && Math.abs(y - far) > 8) notch = Math.max(20, Math.min(900, Math.abs(y - far) / turns)); if (from <= Math.max(5, top - 8) && to >= Math.min(this.high - 5, low + 8)) { if (!(await this.locate())) throw new Lost(); break; } if (n > 14) throw new Lost(); const by = ((top + low) / 2 - (from + to) / 2) * z; turns = Math.max(1, Math.min(6, Math.round(Math.abs(by) / notch))); far = y; await this.do({ do: 'scroll', dy: Math.sign(by) * turns * 100 }); await this.nap(350);
        }
        for (let k = 0; k < l.length; k += 150) { const some = l.slice(k, k + 150); if (k && !(await this.locate())) throw new Lost(); await this.all(some, map, (n) => say(`from near: ${done.length + n} of ${all}`), async (j) => { this.drawn(this.close!.pic, some[j]!); }); done.push(...some); }
      }
    } catch (e) { if (!(e instanceof Lost)) throw e; this.note(`from near: stopped after ${done.length} of ${all}`); if (done.length < all && !ready) this.bad.push(done.length ? `only ${done.length} of the ${all} small strokes from near were painted` : 'I could not go nearer in Paint, so the smallest details are missing'); }
    finally { this.close = undefined; Object.assign(this, was); this.spots.clear(); this.dipped = this.tool = ''; this.slot = undefined; if (!this.signal.aborted) { await this.front(); await this.show(); } } return done;
  }
  /** Mixes the colours of a team into their pots while the painters still write, so that nobody waits for it later. */
  private async premix(colours: string[]): Promise<void> {
    for (const c of new Set(colours.map((x) => x.toLowerCase()))) { this.later.set(c, 1); for (let n = 0; n < 2 && !this.potted.has(c); n++) try { await this.mix(c); await this.fillPot(c); } catch (e) { if (!(e instanceof Again)) throw e; this.note(`again: ${e.message}`); await this.over(); } }
  }
  /** Saves under the planned name, which is new, so nothing is ever replaced. After that Ctrl+S keeps the same file. */
  private async save(file: string): Promise<ReturnType<typeof readPng>> {
    this.easel.save = file; await this.front(); const was = fs.statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;
    if (was) await this.keys('ctrl+s'); else { this.holds = undefined; await this.keys('f12'); await this.file(/^save as$/i, file); }
    let last = -1; for (const end = Date.now() + 20_000; Date.now() < end; await this.nap(120)) { const s = fs.statSync(file, { throwIfNoEntry: false }); if (s && s.mtimeMs > was && s.size > 0 && s.size === last) try { const p = readPng(fs.readFileSync(file)); if (this.holds === undefined) { if (!(await this.title(path.parse(file).name))) throw new Refused('now', 'Paint saved the picture, but shows another one now.'); this.holds = pictureIn(`${path.basename(file)} - Paint`); } await this.front(); return p; } catch (e) { if (e instanceof Refused || e instanceof Stopped) throw e; /* else it is still being written */ } last = s?.size ?? -1; }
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
      const px = (pt / 0.75 / est.em) * this.fit.k, left = Math.max(6, x0 - 8 - this.fit.dx), top = Math.max(6, y - est.above * px - 4 - this.fit.dy), bottom = Math.min(this.high - 6, top + Math.max(px * 2.1, 44));
      await this.dip(t.c.toLowerCase(), map, true); await this.take('Text'); const [a, b] = [this.on(left, top), this.on(this.wide - 8, bottom)]; await this.do({ do: 'drag', from: { x: a[0], y: a[1] }, to: { x: b[0], y: b[1] }, ms: 90 }); await this.nap(250); this.spots.clear();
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
  private wrote(a: ReturnType<typeof readPng>, b: ReturnType<typeof readPng>, t: Line): ReturnType<typeof find> { const m = { w: b.w, h: b.h, data: new Uint8Array(b.data.length) }; for (let i = 0; i < b.data.length; i += 3) if (Math.abs(a.data[i]! - b.data[i]!) + Math.abs(a.data[i + 1]! - b.data[i + 1]!) + Math.abs(a.data[i + 2]! - b.data[i + 2]!) > 40) m.data[i] = 255; void t; return find(m, '#ff0000', [0, 0, this.wide, this.high]); }

  /** The whole poster. No `sheet`: on an empty sheet, or on what is already there, with colours mixed by their code. Gives back what is not as planned, in plain words; empty when all is right. */
  async paint(p: Poster, sheet: string, file: string, face: string, letters: Letters, say: (s: string) => void = () => {}, team?: Team, near?: Near): Promise<string[]> {
    const map = pots(p), bad: string[] = (this.bad = []); await (sheet ? this.sheet(sheet) : this.blank()); await this.style(); await this.learn(map); this.later.clear();
    if (team) { const t = Date.now(); say('mixing the colours'); await this.premix(team.colours); this.note(`${this.potted.size} of ${team.colours.length} colours stand in their pots after ${Math.round((Date.now() - t) / 1000)} s`); p.shapes = await team.first; this.note(`the strokes were there ${Math.round((Date.now() - t) / 1000)} s after the first colour`); } let plan: { box: Box4; forms: Shape[] }[] | undefined; if (near?.exact && this.plain && !this.old) { const m = await this.reach(), v = m && views(pieces(p.shapes, m.high - 140), m.high, this.high); if (v?.near.length) { p.shapes = v.far; plan = v.near.map((q) => ({ ...q, forms: byColour(q.forms) })); this.note(`${v.far.length} forms from far, then ${plan.map((q) => q.forms.length).join(' + ')} from near`); } } if (this.plain) p.shapes = byColour(p.shapes); this.later.clear(); const fresh = (i: number): boolean => p.shapes[i]!.c.toLowerCase() !== p.shapes[i - 1]?.c.toLowerCase(), left = (c: string, by: number): void => { this.later.set(c, (this.later.get(c) ?? 0) + by); }; for (const [i, s] of p.shapes.entries()) if (fresh(i)) left(s.c.toLowerCase(), 1);
    this.live = undefined; if (this.plain) try { this.live = fs.existsSync(file) ? readPng(fs.readFileSync(file)) : { w: this.wide, h: this.high, data: new Uint8Array(this.wide * this.high * 3).fill(255) }; } catch { /* then only the pots are used */ }
    await this.all(p.shapes, map, (n) => say(`${n} of ${p.shapes.length} shapes`), async (i) => { if (this.live) this.drawn(this.live, p.shapes[i]!); if (!fresh(i)) return; const c = p.shapes[i]!.c.toLowerCase(); left(c, -1); if (this.dipped === c) try { await this.fillPot(c); } catch (e) { if (!(e instanceof Again)) throw e; this.note(`no pot: ${e.message}`); await this.over(); } });
    let pic = await this.save(file), done = new Set<number>(); /* repaired once and still so: Paint makes it this way, and a third time looks the same (laptop, 29 Dec 2026) */ for (let tries = 0; ; tries++) {
      const all = missing(pic, p.shapes, 10, false, this.wide - EDGE), gone = team ? all.filter((g) => g.area > this.wide * this.high * 0.003) : all; /* a team has testers who look at the whole picture; repainting what is a hair off took 48 s and changed nothing (laptop, 30 Dec 2026) */ if (!gone.length) break; let again = tries === 2 ? [] : mend(p.shapes, gone.filter((g) => !done.has(g.i)), this.wide * this.high); if (team) { const { i } = gone[0]!, s = p.shapes[i]!; this.note(`form ${i} was to be ${s.c} ${JSON.stringify(s.k === 'poly' ? s.p.map((q) => q.map(Math.round)) : s.at).slice(0, 700)}`); if (again.length > 15) again = []; /* 93 forms for one that looked the same afterwards took 57 s; the testers see it anyway */ } for (const g of gone) if (again.includes(g.i)) done.add(g.i); this.note(`not as planned: ${gone.map(({ i, area }) => `${i}:${p.shapes[i]!.k} ${Math.round(area)}`).join(', ')}; ${again.length} of ${p.shapes.length} are painted again`); if (!again.length) { bad.push(`${gone.length} of ${p.shapes.length} shapes look a little different than planned`); break; }
      this.styled = tries < 1 && gone.length < p.shapes.length / 2; this.dipped = this.tool = ''; await this.style(); await this.all(again.map((i) => p.shapes[i]!), map); pic = await this.save(file); // what lies on top of it is drawn again too
    }
    // Somebody looks at it while the pots still stand under it, so the repairs need no new colours.
    if (team) { const t = Date.now(); say('looking at the picture'); const more = byColour(await team.then(pic)); this.note(`${more.length} strokes to repair, thought out in ${Math.round((Date.now() - t) / 1000)} s`); if (more.length) { await this.front(); await this.all(more, map, (n) => say(`repairing: ${n} of ${more.length}`)); p.shapes = [...p.shapes, ...more]; pic = await this.save(file); done = new Set(); const gone = missing(pic, p.shapes, 10, false, this.wide - EDGE).filter((g) => g.i >= p.shapes.length - more.length && g.area > this.wide * this.high * 0.003); if (gone.length) { await this.all(mend(p.shapes, gone, this.wide * this.high).map((i) => p.shapes[i]!), map); pic = await this.save(file); } } }
    if (near && (plan || near.places.length) && !this.old && this.plain) { const t = Date.now(), l = await this.nearer(near, pic, map, say, plan), rest = plan?.flatMap((v) => v.forms).slice(l.length) ?? []; if (rest.length && !this.signal.aborted) { await this.all(rest, map, (n) => say(`${n} of the last ${rest.length} shapes`)); bad.push(`${rest.length} shapes were painted from far, a little less exactly`); } if (l.length || rest.length) { p.shapes = [...p.shapes, ...l, ...rest]; pic = await this.save(file); }
      if (plan && l.length) { const gone = missing(pic, p.shapes, 10, true, this.wide - EDGE); if (gone.length) { const m = await this.reach(), v = m && views(mend(p.shapes, gone, this.wide * this.high).map((i) => p.shapes[i]!), m.high, this.high); this.note(`from near not as planned: ${gone.map((g) => `${g.i}:${Math.round(g.area)}`).join(', ')}`); if (v?.near.length && (await this.nearer(near, pic, map, say, v.near)).length) pic = await this.save(file); const left = missing(pic, p.shapes, 10, true, this.wide - EDGE); if (left.length) bad.push(`${left.length} of ${p.shapes.length} shapes look a little different than planned`); } }
      this.note(`from near: ${l.length} strokes in ${Math.round((Date.now() - t) / 1000)} s`); }
    say('the title'); for (const t of p.lines) pic = await this.line(t, map, face, letters, file, pic);
    // The strip with the pots is cut off by giving the picture its final height.
    if (!this.old) { if (!(await this.resize(this.wide - EDGE, this.high))) bad.push('the strip under it is still there'); this.spots.clear(); await this.front(); await this.save(file); return bad; }
    await this.keys('ctrl+e'); for (const [name, n] of [[/^width/i, this.wide - EDGE], [/^height/i, this.high]] as const) { const f = await this.see(name, /^edit\b/, 6000); await this.do({ do: 'type', into: { ref: f.ref }, text: String(n) }); } await this.button(/^OK$/, /^button\b/); this.spots.clear(); await this.nap(500); await this.front(); pic = await this.save(file); if (pic.w !== this.wide - EDGE || pic.h !== this.high) bad.push('the strip with the colours is still under it'); return bad;
  }
}
