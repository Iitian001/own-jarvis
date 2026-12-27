/**
 * Works in Blender's own window as a person at the keyboard does: F3 (Blender's search), the name of the entry, Enter; then numbers. Nothing here runs code in Blender, and no setting of it is changed for good.
 * After each step it looks. Enter is only pressed on an entry that says exactly the name that was typed, numbers only after the tool has really begun, and a step only counts when the picture shows it.
 */
import { changed, colour, cut, entry, find, firstChange, grab, grey, ground, groups, lines, opened, word, type Hit, type Rect, type Word } from './eyes.ts';
import type { Pic } from './jpeg.ts';
import type { Move } from './moves.ts';

/** What the hand may use. `seat.ts` makes one for one order and one window, and lets through only the keys of that order. All places count from the corner of the window. */
export interface Seat {
  readonly size: [number, number];
  /** half: every second dot, for a quick look at a large part. */ shot(r?: Rect, half?: boolean): Promise<Pic>;
  tap(keys: string[]): Promise<void>;
  /** Only moves the pointer: Blender sends keys to the part of its window that is under it. */ point(x: number, y: number): Promise<void>;
  click(x: number, y: number): Promise<void>;
  title(): Promise<string>;
  /** Waits for a window that Blender opened (saving, a finished picture) and works in that one. */ other(name: RegExp, ms: number): Promise<boolean>;
  /** Back to Blender's main window. */ home(): Promise<void>;
  nap(ms: number): Promise<void>;
}
/** What was found once in one window, for the next order: name -> where, and how it looks there. */
export type Memory = Map<string, { at: [number, number]; r: Rect; p: Pic }>;
/** Nobody can tell from the picture that the step worked. `did`: something was already sent. */
export class Unseen extends Error { readonly did: boolean; constructor(why: string, did = false) { super(why); this.name = 'Unseen'; this.did = did; } }

/** The key for one letter. Blender gets real keys, not text: letters that only exist as text do not reach it. Signs above the numbers are pressed with Shift, as on an English or Indian keyboard. */
export const keyOf = (c: string): string | undefined => c === ' ' ? 'space' : c === '.' ? 'period' : c === '-' ? 'minus' : c === ',' ? 'comma' : /[a-z0-9/]/.test(c) ? c : /[A-Z]/.test(c) ? `shift+${c.toLowerCase()}` : /[&()_*]/.test(c) ? `shift+${c}` : undefined;
export const spell = (t: string): string[] => [...t].map((c) => { const k = keyOf(c); if (!k) throw new Error(`There is no key for "${c}".`); return k; });
/** What is typed to find an entry: all parts of its path. "Save As..." without the dots, they are no letters. */
export const typed = (path: string[]): string => path.join(' ');

const same = (a: Pic, b: Pic): boolean => changed(a, b, undefined, 40).n < 8;
const twice = (r: Rect): Rect => r.map((v) => v * 2) as Rect;

export class Hand {
  private s: Seat; private note: (what: string) => void;
  /** The pattern of the last part of the last entry, to find it again in the picture. */ private last?: Word; private under?: [number, number]; private scale = 1; /** where Blender writes its last step */ private sign?: Rect; /** the search window as it stood last */ private pop?: { r: Rect; p?: Pic };
  private memory: Memory;
  constructor(s: Seat, note: (what: string) => void = () => {}, memory: Memory = new Map()) { this.s = s; this.note = note; this.memory = memory; }
  private get w(): number { return this.s.size[0]; } private get h(): number { return this.s.size[1]; }
  /** Where the 3D view is in every one of Blender's own layouts. */ private get view(): [number, number] { return [Math.round(this.w * 0.4), Math.round(this.h * 0.47)]; }
  /** Two pictures in a row are the same: whatever was going on is over. Gives a half picture. undefined: it goes on changing. */
  async calm(r: Rect | undefined, ms = 1500, step = 60): Promise<Pic | undefined> { let a = await this.s.shot(r, true); for (const end = Date.now() + ms; Date.now() < end; ) { await this.s.nap(step); const b = await this.s.shot(r, true); if (same(a, b)) return b; a = b; } return undefined; }
  private strips(): Rect[] { const e = (v: number): number => Math.round(v / 2) * 2, y = e(this.h * 0.96); return [[0, y, e(this.w * 0.75), e(this.h - y - 1)], [0, e(this.h * 0.07), e(this.w * 0.5), e(this.h * 0.04)]]; }

  /** Blender is there, no start picture, no open menu and no half-done tool holds the keys, and the pointer is over the 3D view. */
  async ready(playing = false): Promise<void> {
    if (!/ - Blender( \d|$)/.test(await this.s.title()) && !/^Blender/.test(await this.s.title())) throw new Unseen('Blender is not ready yet.');
    await this.aim(this.view); if (!playing) await this.s.tap(['esc']);
  }
  private async aim(p: [number, number]): Promise<void> { if (this.under?.[0] === p[0] && this.under[1] === p[1]) return; await this.s.point(...p); this.under = p; await this.s.nap(60); }

  /** Opens the search under the pointer and types the name. Gives back only when the marked entry is exactly the one that was meant; Enter is not pressed yet. */
  async seek(path: string[], at: [number, number] = this.view): Promise<Pic> {
    await this.aim(at); const y = Math.max(0, at[1] - Math.round(this.h * 0.12)); let before!: Pic, box: Rect | undefined, r!: Rect;
    for (let n = 0; n < 3 && !box; n++) {
      if (n) { await this.s.tap(['esc']); await this.s.nap(250); } before = await this.s.shot(undefined, true); r = cut({ w: this.w, h: this.h }, [0, y - (y % 2), this.w, Math.round(this.h * 0.31) * 2]); const was = crop(before, r.map((v) => v / 2) as Rect); await this.s.tap(['f3']);
      // The search window is always twice as wide as high. Anything else that changed is not it: an older one that was just closing, for example.
      for (const end = Date.now() + 2500; !box && Date.now() < end; ) { await this.s.nap(30); const b = opened(was, await this.s.shot(r, true)); if (b && b[2] / b[3] > 1.7 && b[2] / b[3] < 2.3) box = twice(b); }
    }
    if (!box) { await this.s.tap(['esc']); throw new Unseen('Blender’s search did not open.'); }
    await this.s.tap(spell(typed(path))); let why = '', ok = false;
    for (const end = Date.now() + 5000; Date.now() < end; ) { await this.s.nap(30); const p = await this.s.shot([r[0] + box[0], r[1] + box[1], box[2], box[3]]), e = entry(p, [2, 2, p.w - 4, p.h - 4], path); why = e.why; if (e.right && (ok || (e.weak ?? 0) > 0.9)) { this.last = e.parts.at(-1); this.scale = box[2] / 518; this.pop = { r: [r[0] + box[0], r[1] + box[1], box[2], Math.round(box[3] / 2)] }; this.pop.p = await this.s.shot(this.pop.r, true); return before; } ok = e.right; }
    await this.s.tap(['esc', 'esc']); throw new Unseen(`Blender’s search does not show "${path.join(' ▸ ')}" here (${why}).`);
  }
  /** Finds an entry, and presses Enter on it. */
  async menu(path: string[], o: { modal?: boolean; at?: [number, number] } = {}): Promise<{ before: Pic }> {
    const before = await this.seek(path, o.at), marks = o.modal ? this.strips().map((r) => crop(before, r.map((v) => v / 2) as Rect)) : []; await this.s.tap(['enter']); await this.gone();
    if (o.modal) { // numbers go out only when the tool really holds the keys: X and Enter without it would ask to delete
      for (const end = Date.now() + 2500; ; ) { await this.s.nap(30); const now: Pic[] = []; for (const q of this.strips()) now.push(await this.s.shot(q, true)); if (now.some((p, i) => changed(marks[i]!, p, undefined, 60).n > 20 * this.scale)) break; if (Date.now() > end) { await this.s.tap(['esc']); throw new Unseen(`"${path.at(-1)}" did not begin. Is anything selected?`); } }
    }
    return { before };
  }
  /** The search window is gone. Until then keys would still go into it. */
  private async gone(ms = 3000): Promise<void> { const { r, p } = this.pop ?? {}; for (const end = Date.now() + ms; r && p && Date.now() < end; ) { if (changed(p, await this.s.shot(r, true), undefined, 45).share > 0.3) return; await this.s.nap(25); } }
  /** Does the picture say that the last step was this one? Blender writes its name in the lower left corner of the view. */
  private async named(k: Word | undefined): Promise<boolean> {
    if (!k) return false; const all: Rect = [0, Math.round(this.h * 0.55), Math.round(this.w * 0.35), Math.round(this.h * 0.4)];
    for (const r of [...(this.sign ? [this.sign] : []), all]) { const g = grey(await this.s.shot(r)), h = find(k, g, { score: 0.85, weak: 0.7, dark: ground(g) > 140 })[0]; if (h) { this.sign = [0, r[1] + h.y - 12, all[2], h.h + 24]; return true; } } return false;
  }

  async do(m: Move): Promise<void> {
    switch (m.do) {
      case 'menu': {
        this.note(m.path.join(' ▸ ')); const { before } = await this.menu(m.path, { modal: !!m.then }); if (m.then) await this.s.tap(m.then);
        await this.s.nap(30); if (m.see === 'nothing') { await this.calm(undefined, m.slow ?? 1500); return; } let now = await this.s.shot(undefined, true);
        const diff = (p: Pic): number => changed(before, p, [0, Math.round(this.h * 0.05), this.w / 2, Math.round(this.h * 0.43)], 45).n; let seen = false;
        // Until the search is gone and the step is there: its name in the corner, or (steps without anything to set have no name there) a picture that has come to rest and is another one.
        for (const end = Date.now() + (m.slow ?? 4000); !seen && Date.now() < end; ) { seen = m.see === 'name' && (await this.named(this.last)); if (seen) break; const n = await this.s.shot(undefined, true); seen = same(now, n) && diff(n) >= 8; now = n; if (!seen) await this.s.nap(30); }
        if (!seen) throw new Unseen(`I pressed "${m.path.at(-1)}" in Blender, but nothing in its picture changed.`, true); return;
      }
      case 'keys': { this.note(m.say); const a = await this.s.shot(undefined, true); for (let i = 0; i < m.keys.length; i += 40) await this.s.tap(m.keys.slice(i, i + 40)); if (m.see === 'nothing') return; let now = await this.s.shot(undefined, true); for (const end = Date.now() + 2000; changed(a, now, undefined, 45).n < 8; now = await this.s.shot(undefined, true)) { if (Date.now() > end) throw new Unseen(m.none ?? 'I pressed the keys, but nothing in Blender’s picture changed.', true); await this.s.nap(60); } return; }
      case 'play': return this.play(m.on);
      case 'field': return this.field(m.name, m.value);
      case 'paint': return this.paint(m.name, m.hex);
      case 'save': return this.save(m.name);
    }
  }

  /** Does something move by itself? */
  async moving(): Promise<boolean> { const a = await this.s.shot(undefined, true); for (let i = 0; i < 4; i++) { await this.s.nap(120); if (changed(a, await this.s.shot(undefined, true), undefined, 60).n > 12) return true; } return false; }
  private async play(on: boolean): Promise<void> {
    this.note(on ? 'Play' : 'Stop'); if ((await this.moving()) === on) return; await this.menu(['View', 'Play Animation']); await this.s.nap(300);
    if ((await this.moving()) !== on) throw new Unseen(on ? 'I pressed play, but nothing moves in Blender. Is there an animation?' : 'I pressed stop, but Blender still moves.', true);
  }

  /* ---------- the panel on the right: colours and numbers ---------- */
  private get panel(): [number, number] { return [Math.round(this.w * 0.915), Math.round(this.h * 0.75)]; }
  /** Types a name into the search of the panel on the right. Blender then goes to the page that has it and leaves only that bright. Gives the place where the name stands. */
  private async look(name: string, /** it may also be written in grey */ dim = false): Promise<{ at?: Hit }> {
    await this.aim(this.panel); const x0 = Math.round(this.w * 0.8), r: Rect = [x0, 0, this.w - x0, Math.round(this.h * 0.95)] /* not the line of hints at the bottom */, a = await this.s.shot(r); await this.s.tap(['ctrl+f']); let b = a; const d: { box?: Rect } = {}; for (const end = Date.now() + 1500; !d.box && Date.now() < end; ) { await this.s.nap(50); b = await this.s.shot(r); d.box = firstChange(a, b); }
    if (!d.box || d.box[3] > 40 * this.scale || d.box[2] > this.w * 0.17) { await this.s.tap(['esc']); throw new Unseen('I do not find the panel with the properties on the right side of Blender.'); }
    await this.s.tap(['ctrl+a', ...spell(name)]); let p: Pic = b; for (const end = Date.now() + 3000; Date.now() < end; ) { await this.s.nap(80); const q = await this.s.shot(r); if (same(p, q) && changed(b, q, undefined, 60).n > 20) { p = q; break; } p = q; }
    // The typed name is the pattern: the field is the line where Ctrl+F changed something first.
    const mid = d.box[1] + d.box[3] / 2, hi = Math.round(16 * this.scale), g = grey(p, [0, mid - hi / 2, p.w, hi]), base = ground(g); for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { const [R, G, B] = colour(p, g.x + x, g.y + y); if (Math.max(R, G, B) - Math.min(R, G, B) > 34) g.d[y * g.w + x] = base; }
    const u = this.scale, runs = groups(g, [0, g.h]).filter(([s, e]) => s >= d.box![0] - 4 * u && e - s < 60 * u); if (runs[0] && runs[1] && runs[0][1] - runs[0][0] >= 11 * u && runs[1][0] - runs[0][1] >= 5 * u) runs.shift(); /* the magnifying glass */ if (!runs.length) throw new Unseen('I could not read the search field of the panel.');
    // Only the first word: up to the first gap that is as wide as a space. After the last word comes the cross that empties the field.
    let e = runs[0]![1]; const start = runs[0]![0]; for (let i = 1; i < runs.length && runs[i]![0] - e <= 3.2 * u; i++) e = runs[i]![1];
    const k = word(g, start, 0, e - start, g.h), strong = Math.max(...k.d), top = Math.round(mid + 14 * this.scale), low: Rect = [x0, top, r[2], r[3] - top]; await this.s.tap(['enter']);
    // The panel opens and closes parts of itself, one picture after the other. A place counts when it stays, "there is none" only after a moment of rest.
    let was: Hit | undefined, calm = 0, old: Pic | undefined; for (const end = Date.now() + 5000; Date.now() < end; ) {
      await this.s.nap(60); const q = await this.s.shot(low), under = grey(q), floor = ground(under), hits = find(k, under, { score: 0.88, weak: 0.75, dark: floor > 140 }), clear = (h: Hit): number => { let m = 0; for (const v of grab(under, h.x, h.y, h.w, h.h).d) m = Math.max(m, Math.abs(v - floor)); return m; };
      const at = hits.map((h) => ({ h, c: clear(h) })).filter((h) => dim || h.c > strong * 0.72).sort((u, v) => v.c - u.c || u.h.y - v.h.y)[0]?.h; calm = old && same(old, q) ? calm + 1 : 0; old = q;
      if (at && was && at.x === was.x && at.y === was.y && calm) return { at: { ...at, x: at.x + x0, y: at.y + top } }; was = at; if (!at && calm >= 8) break;
    }
    return {};
  }
  /** Empties that search again: the panel looks as before. */
  private async unlook(): Promise<void> { await this.aim(this.panel); await this.s.tap(['alt+f']); await this.s.nap(80); }
  /** The field that belongs to a name: the widest even part of the line to the right of it. */
  private async beside(at: Hit): Promise<{ x: number; y: number; w: number }> {
    const y = Math.round(at.y + at.h / 2), p = await this.s.shot([0, y - 2, this.w, 5]), from = Math.round(at.x + at.w), end = this.w - Math.round(14 * this.scale); let best = { x: 0, w: 0 };
    for (let x = from, s = from; x <= end; x++) { const c = colour(p, x, 2), d = colour(p, s, 2); if (x === end || Math.abs(c[0] - d[0]) + Math.abs(c[1] - d[1]) + Math.abs(c[2] - d[2]) > 24) { if (x - s > best.w) best = { x: s, w: x - s }; s = x; } } return { x: Math.round(best.x + best.w / 2), y, w: best.w };
  }
  /** A number of the chosen object, its material, light or modifier, by its name in the panel. */
  private async field(name: string, value: string): Promise<void> {
    this.note(`${name}: ${value}`); const { at } = await this.look(name); if (!at) { await this.unlook(); throw new Unseen(`I do not find "${name}" in the panel on the right.`); }
    const y = Math.round(at.y + at.h / 2), x = Math.round(at.x + at.w + (this.w - at.x - at.w) * 0.5), strip: Rect = [at.x, y - 9, this.w - at.x, 18]; this.under = undefined; await this.aim([x, y]); await this.s.nap(120); const a = await this.s.shot(strip); await this.s.tap(['enter']); await this.s.nap(150); if (changed(a, await this.s.shot(strip), undefined, 40).n < 8) { await this.s.tap(['esc']); await this.unlook(); throw new Unseen(`The field "${name}" did not open.`); }
    await this.s.tap(['ctrl+a', ...spell(value), 'enter']); await this.s.nap(200); await this.aim(this.panel); const b = await this.s.shot(strip); await this.unlook(); if (changed(a, b, undefined, 40).n < 4) throw new Unseen(`"${name}" looks the same as before. It may have been ${value} already.`, true);
  }
  /** The colour of the chosen object's material. It has none yet: then a new one first, by the button "New" on the page of materials. */
  private async paint(name: string, hex: string): Promise<void> {
    this.note(`${name} ${hex}`); const u = this.scale, side: Rect = [Math.round(this.w * 0.8), Math.round(this.h * 0.2), Math.round(this.w * 0.2), Math.round(this.h * 0.75)]; let f = await this.still(name);
    if (!f && (await this.still('New'))) { await this.fresh(); f = await this.still(name); }
    if (!f) {
      let { at } = await this.look(name); if (!at) { await this.unlook(); await this.fresh(); ({ at } = await this.look(name)); } if (!at) { await this.unlook(); throw new Unseen(`I do not find "${name}" in the panel on the right.`); }
      const q = await this.beside(at); await this.unlook(); await this.calm(side, 1500); if (q.w < 20 * u) throw new Unseen(`I do not find the colour beside "${name}".`); f = [q.x, q.y]; await this.keep(name, f, at);
    }
    const up: Rect = cut({ w: this.w, h: this.h }, [f[0] - 170 * u, f[1] - 300 * u, 150 * u, 250 * u]), a = await this.s.shot(undefined, true); let box: Rect | undefined, was: Rect | undefined;
    if (await this.push(f, up, 3000 * u, 1500)) for (const end = Date.now() + 2000; !box && Date.now() < end; await this.s.nap(30)) { const b = wheel(await this.s.shot(undefined, true), a); if (b && was && b.every((v, i) => v === was![i])) box = twice(b); was = b; }
    if (!box) { await this.s.tap(['esc']); throw new Unseen('Blender’s colour window did not open.'); }
    const at = await this.hexField(box); if (!(await this.push(at, [at[0] - 70 * u, at[1] - 9 * u, 140 * u, 18 * u], 6, 1500))) { await this.s.tap(['esc']); throw new Unseen('The field for the colour did not open.'); }
    const open = await this.s.shot(up, true); await this.s.tap(['ctrl+a', ...spell(hex), 'enter']); await this.s.nap(60);
    // The colour window closes when the pointer goes far away from it.
    for (let n = 0; n < 8; n++) { await this.aim([this.view[0] + n * 6, this.view[1]]); if (changed(open, await this.s.shot(up, true), undefined, 45).share > 0.5) break; }
    const [x, y] = f, now = async (): Promise<[number, number, number]> => colour(await this.s.shot([x - 2, y - 2, 5, 5]), 2, 2), want = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)), off = (c: number[]): boolean => want.some((v, i) => Math.abs(v - c[i]!) > 14); let got = await now(); for (const end = Date.now() + 3000; off(got) && Date.now() < end; got = await now()) await this.s.nap(60);
    if (off(got)) throw new Unseen('I set the colour, but Blender’s panel shows another one.', true);
  }
  /** Presses a button in Blender's own window: the pointer over it, then Enter, which is Blender's key for the button under the pointer. Waits until `r` looks different. */
  private async push(p: [number, number], r: Rect, least: number, ms = 3000, key: 'enter' | 'click' = 'enter'): Promise<boolean> {
    for (let n = 0; n < 2; n++) {
      this.under = undefined; const cold = await this.s.shot([p[0] - 14, p[1] - 7, 28, 14]); await this.aim([p[0] + n * 2, p[1]]); for (const end = Date.now() + 350; Date.now() < end && changed(cold, await this.s.shot([p[0] - 14, p[1] - 7, 28, 14]), undefined, 12).n < 30; ) await this.s.nap(30); // Blender lights up what is under the pointer
      const a = await this.s.shot(r, true); if (key === 'click') await this.s.click(p[0] + n * 2, p[1]); else await this.s.tap(['enter']); for (const end = Date.now() + ms; Date.now() < end; ) { await this.s.nap(40); if (changed(a, await this.s.shot(r, true), undefined, 45).n >= least) return true; }
    } return false;
  }
  /** "New" on the page of materials. */
  private async fresh(): Promise<void> {
    const side: Rect = [Math.round(this.w * 0.8), Math.round(this.h * 0.2), Math.round(this.w * 0.2), Math.round(this.h * 0.75)], known = await this.still('New'); let at = known;
    if (!at) {
      await this.calm(side, 1500); let tab: [number, number] | undefined; for (const end = Date.now() + 1200; !tab && Date.now() < end; await this.s.nap(40)) tab = material(await this.s.shot(), this.scale);
      if (!tab) throw new Unseen('I do not find the page for materials in the panel on the right.'); await this.push(tab, side, 60, 700); await this.calm(side, 1500);
      const h = (await this.look('New', true)).at; await this.unlook(); await this.calm(side, 1500); if (!h) throw new Unseen('I do not find the button for a new material. Only things with a surface can have a colour.'); at = [Math.round(h.x + h.w / 2), Math.round(h.y + h.h / 2)]; await this.keep('New', at, h);
    }
    if (!(await this.push(at, side, 150, 6000))) throw new Unseen('The new material did not come.'); await this.calm(side, 4000);
  }
  /** Places in the panel that were found once: next time one look at that place is enough, as long as the same word stands there. */
  private async keep(name: string, at: [number, number], h: Hit): Promise<void> { const r: Rect = [h.x - 3, h.y - 3, h.w + 6, h.h + 6]; this.memory.set(name, { at, r, p: await this.s.shot(r) }); }
  private async still(name: string): Promise<[number, number] | undefined> { const m = this.memory.get(name); return m && changed(m.p, await this.s.shot(m.r), undefined, 90).n <= 3 ? m.at : undefined; }
  /** Where the letters of the colour are typed. In Blender 5 the field is the last line of the colour window; in Blender 4 it comes after a press on the last of three buttons. */
  private async hexField(box: Rect): Promise<[number, number]> {
    const u = this.scale, five = /Blender 5/.test(await this.s.title()); if (five) return [Math.round(box[0] + box[2] * 0.5), Math.round(box[1] + box[3] - 20 * u)];
    const b: [number, number] = [Math.round(box[0] + 180 * u), Math.round(box[1] + box[3] - 114 * u)]; const [r, , bl] = colour(await this.s.shot([b[0] - 22 * u, b[1] - 6 * u, 4, 4]), 1, 1); if (bl < r * 1.6) await this.push(b, [box[0], b[1] - 12 * u, box[2], box[1] + box[3] - b[1] + 12 * u], 60, 700); /* it is not the one that is lit */ return [Math.round(box[0] + 90 * u), Math.round(box[1] + box[3] - 82 * u)];
  }

  /* ---------- files ---------- */
  /** A name in Blender's own window for saving. `there`: a file with that name exists already, and nothing was written. */
  private async save(name: string): Promise<void> {
    this.note(`Save as ${name}`); await this.menu(['File', 'Save As...']); if (!(await this.s.other(/^Blender File View$/, 6000))) throw new Unseen('Blender’s window for saving did not come.'); this.under = undefined;
    try {
      await this.calm(undefined, 3000); const f = nameField(await this.s.shot()); if (!f) throw new Unseen('I do not find the field for the name.'); await this.aim(f); await this.s.nap(120); const a = await this.s.shot([f[0] - 60, f[1] - 10, 200, 20]); await this.s.click(...f); await this.s.nap(200);
      if (changed(a, await this.s.shot([f[0] - 60, f[1] - 10, 200, 20]), undefined, 30).n < 15) throw new Unseen('The field for the name did not open.'); await this.s.tap(['ctrl+a', ...spell(name), 'enter']); await this.s.nap(350);
      const q = await this.s.shot([f[0], f[1] - 6, Math.round(this.w * 0.3), 12]), [R, G, B] = colour(q, q.w - 4, 6); if (R > 90 && R > G * 1.8 && R > B * 1.8) { await this.s.tap(['esc']); throw new Taken(name); }
    } catch (e) { if (!(e instanceof Taken)) await this.s.tap(['esc']).catch(() => {}); await this.s.home().catch(() => {}); throw e; }
    await this.s.tap(['enter']); await this.s.home(); this.under = undefined; const want = name.replace(/\.blend$/i, '').toLowerCase(); for (const end = Date.now() + 8000; ; ) { const t = (await this.s.title()).toLowerCase(); if (!t.startsWith('*') && t.includes(want)) return; if (Date.now() > end) throw new Unseen('I pressed Save, but the title of Blender’s window does not show the new name.', true); await this.s.nap(120); }
  }
}
/** Blender shows the name in red: a file with it is there already. */
export class Taken extends Error { readonly file: string; constructor(file: string) { super(`There is already a file called ${file}.`); this.name = 'Taken'; this.file = file; } }

export const crop = (p: Pic, r: Rect): Pic => { const [x, y, w, h] = cut(p, r), d = new Uint8Array(w * h * 3); for (let j = 0; j < h; j++) d.set(p.d.subarray(((y + j) * p.w + x) * 3, ((y + j) * p.w + x + w) * 3), j * w * 3); return { w, h, d }; };
/** The window with the colour wheel, by its many strong colours that were not there before. */
export function wheel(p: Pic, before: Pic): Rect | undefined { const b = opened(before, p); return b && b[3] > b[2] * 1.1 && b[2] < p.w * 0.45 ? b : undefined; }
/** The sign of the page for materials: in the column of signs on the left of the panel, the first red one under the green one. */
export function material(p: Pic, u: number): [number, number] | undefined {
  for (let x = Math.round(p.w * 0.99); x > p.w * 0.55; x -= 2) { const rows: { y: number; k: 'g' | 'r' }[] = []; for (let y = Math.round(p.h * 0.2); y < p.h * 0.97; y++) { let g = 0, r = 0; for (let i = -7 * u; i <= 7 * u; i += 1) { const [R, G, B] = colour(p, x + i, y); if (G > 150 && G > R * 1.6 && G > B * 1.15) g++; if (R > 150 && R > G * 1.5 && R > B * 1.4 && Math.abs(G - B) < 50) r++; } if (g >= 2) rows.push({ y, k: 'g' }); else if (r >= 5 * u) rows.push({ y, k: 'r' }); }
    const gs = rows.filter((q) => q.k === 'g'); if (gs.length < 5 * u) continue; const below = gs.at(-1)!.y, rs = rows.filter((q) => q.k === 'r' && q.y > below && q.y < below + 40 * u); if (rs.length < 6 * u) continue; return [x, Math.round((rs[0]!.y + rs.at(-1)!.y) / 2)]; } return undefined;
}
/** The field for the name in the window for saving: the last line, right of the list of places. */
export function nameField(p: Pic): [number, number] | undefined { const g = grey(p, [Math.round(p.w * 0.23), Math.round(p.h * 0.8), Math.round(p.w * 0.5), Math.round(p.h * 0.2)]), l = lines(g, { strong: 80 }).at(-1); if (!l) return undefined; const s = groups(g, l, 80)[0]; return s && [g.x + s[0] + 12, Math.round(g.y + (l[0] + l[1]) / 2)]; }
