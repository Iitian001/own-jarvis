/**
 * Works in Blender's own window as a person at the keyboard does: F3 (Blender's search), the name of the entry, Enter; then numbers. Nothing here runs code in Blender, and no setting of it is changed for good.
 * After each step it looks. Enter is only pressed on an entry that says exactly the name that was typed, numbers only after the tool has really begun, and a step only counts when the picture shows it.
 */
import { changed, colour, cut, entry, find,  grey, ground, groups, lines, opened, type Rect, type Word } from './eyes.ts';
import type { Pic } from './jpeg.ts';
import { BYHAND, right, type Line, type Scene } from './lines.ts';
import { BACK, spell, told, typed, type Move } from './moves.ts';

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
  /** Puts the text of this line, made by lines.ts and by nothing else, on the clipboard and into Blender's console. Gives a look for the answer to exactly this line. */ paste(l: Line): Promise<() => Promise<Scene | undefined>>;
  /** Ctrl+C over a field: what Blender put on the clipboard. undefined: the clipboard cannot be used. */ copied(): Promise<string | undefined>;
  /** Ctrl+V over a field: numbers alone, never words. */ dip(numbers: string): Promise<void>;
  nap(ms: number): Promise<void>;
}
/** What was found once in one window, for the next order: name -> where, and how it looks there. */
export type Memory = Map<string, { at: [number, number]; r: Rect; p: Pic }>;
/** Nobody can tell from the picture that the step worked. `did`: something was already sent. */
export class Unseen extends Error { readonly did: boolean; constructor(why: string, did = false) { super(why); this.name = 'Unseen'; this.did = did; } }

/** So long Blender may be busy before a key of ours counts as lost. While it draws the small picture of a new material it does not look at the keys; they wait their turn, and pressing them again would do the thing twice. */ export const BUSY = 12_000;
const same = (a: Pic, b: Pic): boolean => changed(a, b, undefined, 40).n < 8;
/** A time limit that also gives a slow computer its chance: not over before `looks` looks. */
export const limit = (ms: number, looks = 8): (() => boolean) => { const end = Date.now() + ms; let n = 0; return () => n++ < looks || Date.now() < end; };
const twice = (r: Rect): Rect => r.map((v) => v * 2) as Rect;

export class Hand {
  protected s: Seat; private note: (what: string) => void;
  /** The pattern of the last part of the last entry, to find it again in the picture. */ private last?: Word; protected under?: [number, number]; protected scale = 1; /** where Blender writes its last step */ private sign?: Rect; /** the search window as it stood last */ private pop?: { r: Rect; p?: Pic };
  protected memory: Memory; /** the colour that was given last can be seen in the view */ private shown = true;
  constructor(s: Seat, note: (what: string) => void = () => {}, memory: Memory = new Map()) { this.s = s; this.note = note; this.memory = memory; }
  protected get w(): number { return this.s.size[0]; } protected get h(): number { return this.s.size[1]; }
  /** Where the 3D view is in every one of Blender's own layouts. */ protected get view(): [number, number] { return [Math.round(this.w * 0.4), Math.round(this.h * 0.47)]; }
  /** Two pictures in a row are the same: whatever was going on is over. Gives a half picture. undefined: it goes on changing. */
  async calm(r: Rect | undefined, ms = 1500, step = 60): Promise<Pic | undefined> { let a = await this.s.shot(r, true); for (const on = limit(ms); on(); ) { await this.s.nap(step); const b = await this.s.shot(r, true); if (same(a, b)) return b; a = b; } return undefined; }
  protected strips(): Rect[] { const e = (v: number): number => Math.round(v / 2) * 2, y = e(this.h * 0.96); return [[0, y, e(this.w * 0.75), e(this.h - y - 1)], [0, e(this.h * 0.07), e(this.w * 0.5), e(this.h * 0.04)]]; }

  /** Blender is there, no start picture, no open menu and no half-done tool holds the keys, and the pointer is over the 3D view. */
  async ready(playing = false, /** the first step is a line: the pointer goes to its place at once */ line = false): Promise<void> {
    if (!/ - Blender( \d|$)/.test(await this.s.title()) && !/^Blender/.test(await this.s.title())) throw new Unseen('Blender is not ready yet.');
    await this.aim(line ? this.strip : this.view, line ? 5 : 60); if (!playing) await this.s.tap(['esc']);
  }
  protected async aim(p: [number, number], ms = 60): Promise<void> { if (this.under?.[0] === p[0] && this.under[1] === p[1]) return; await this.s.point(...p); this.under = p; await this.s.nap(ms); }

  /** Opens the search under the pointer and types the name. Gives back only when the marked entry is exactly the one that was meant; Enter is not pressed yet. */
  async seek(path: string[], at: [number, number] = this.view, /** Shift+A: only what can be added; what is typed then searches in it */ key: 'f3' | 'shift+a' = 'f3'): Promise<Pic> {
    await this.aim(at); const y = Math.max(0, Math.min(at[1] - Math.round(this.h * 0.12), Math.round(this.h * 0.55))) /* near the lower edge it opens upwards */; let before!: Pic, was!: Pic, box: Rect | undefined, r!: Rect;
    for (let n = 0; n < 3 && !box; n++) {
      if (n) { await this.s.tap(['esc']); await this.s.nap(250); } before = await this.s.shot(undefined, true); r = cut({ w: this.w, h: this.h }, [0, y - (y % 2), this.w, Math.round(this.h * 0.31) * 2]); was = crop(before, r.map((v) => v / 2) as Rect); await this.s.tap([key]); if (key !== 'f3') { const p = await this.s.shot(r, true); for (const on = limit(BUSY); on() && changed(was, p).n < 1500 && changed(was, await this.s.shot(r, true)).n < 1500; ) await this.s.nap(15); await this.s.tap(['m']); /* the first letter turns the menu into a search */ }
      // The search window is always twice as wide as high. Anything else that changed is not it: an older one that was just closing, for example.
      for (const on = limit(BUSY); !box && on(); ) { await this.s.nap(30); const b = opened(was, await this.s.shot(r, true)); if (b && b[2] / b[3] > 1.7 && b[2] / b[3] < 2.3) box = twice(b); else if (b && at[1] > this.h * 0.85 && b[2] / b[3] >= 2.3 && b[2] > this.w * 0.12) box = twice([b[0], b[1], b[2], Math.min(Math.round(b[2] / 1.98), r[3] / 2 - b[1])]); /* over the console, which is as dark as the search itself, only the upper part of it is seen as new; its height follows from its width */ }
    }
    if (!box) { await this.s.tap(['esc']); throw new Unseen('Blender’s search did not open.'); }
    await this.s.tap([...(key === 'f3' ? [] : ['ctrl+a']), ...spell(typed(path))]); let why = '', ok = false, down = 0;
    for (const on = limit(BUSY); on(); ) { await this.s.nap(20); if (key !== 'f3') { const b = opened(was, await this.s.shot(r, true)); if (b && b[2] / b[3] > 1.7 && b[2] / b[3] < 2.3) box = twice(b); } /* the menu it opened from was still closing */ const p = await this.s.shot([r[0] + box[0], r[1] + box[1], box[2], box[3]]), e = entry(p, [2, 2, p.w - 4, p.h - 4], path); why = e.why; if (e.right && (ok || (e.weak ?? 0) > 0.9)) { this.last = e.parts.at(-1); this.scale = box[2] / 518; this.pop = { r: [r[0] + box[0], r[1] + box[1], box[2], Math.round(box[3] / 2)] }; this.pop.p = await this.s.shot(this.pop.r, true); return before; } ok = e.right; if (e.down && e.down === down) { for (let i = 0; i < down; i++) await this.s.tap(['down']); down = 0; } else down = e.down ?? 0; }
    await this.s.tap(['esc', 'esc']); throw new Unseen(`Blender’s search does not show "${path.join(' ▸ ')}" here (${why}).`);
  }
  /** Finds an entry, and presses Enter on it. */
  async menu(path: string[], o: { modal?: boolean; at?: [number, number]; key?: 'shift+a' } = {}): Promise<{ before: Pic }> {
    const before = await this.seek(path, o.at, o.key), marks = o.modal ? this.strips().map((r) => crop(before, r.map((v) => v / 2) as Rect)) : []; await this.s.tap(['enter']); await this.gone();
    if (o.modal) { // numbers go out only when the tool really holds the keys: X and Enter without it would ask to delete
      if (!(await this.begun(marks, 2500))) { await this.s.tap(['esc']); throw new Unseen(`"${path.at(-1)}" did not begin. Is anything selected?`); }
    }
    return { before };
  }
  /** A tool holds the keys now: Blender shows other hints at the bottom and numbers at the top. */
  protected async begun(marks: Pic[], ms: number, /** both have to change: an error that Blender reports changes the bottom only */ both = false): Promise<boolean> { for (const on = limit(ms); on(); ) { await this.s.nap(25); const now: Pic[] = []; for (const q of this.strips()) now.push(await this.s.shot(q, true)); const n = now.filter((p, i) => changed(marks[i]!, p, undefined, 60).n > 20 * this.scale).length; if (n >= (both ? now.length : 1)) return true; } return false; }
  /** The search window is gone. Until then keys would still go into it. */
  private async gone(ms = 3000): Promise<void> { const { r, p } = this.pop ?? {}; for (const on = limit(ms); r && p && on(); ) { if (changed(p, await this.s.shot(r, true), undefined, 45).share > 0.3) return; await this.s.nap(25); } }
  /** Does the picture say that the last step was this one? Blender writes its name in the lower left corner of the view. */
  private async named(k: Word | undefined): Promise<boolean> {
    if (!k) return false; const all: Rect = [0, Math.round(this.h * 0.55), Math.round(this.w * 0.35), Math.round(this.h * 0.4)];
    for (const r of [...(this.sign ? [this.sign] : []), all]) { const g = grey(await this.s.shot(r)), h = find(k, g, { score: 0.85, weak: 0.7, dark: ground(g) > 140 })[0]; if (h) { this.sign = [0, r[1] + h.y - 12, all[2], h.h + 24]; return true; } } return false;
  }

  /** Blender's window comes up empty, then with its start window in the middle. Esc closes that one; with nothing open it does nothing. */
  private async start(): Promise<void> {
    const mid: Rect = [Math.round(this.w * 0.3), Math.round(this.h * 0.25), Math.round(this.w * 0.35), Math.round(this.h * 0.45)], top: Rect = [0, 0, Math.round(this.w * 0.5), Math.round(this.h * 0.04)];
    for (const on = limit(30_000); on(); await this.s.nap(60)) if (lines(grey(await this.s.shot(top)), { strong: 60 }).length) break; // the menus at the top are drawn
    for (let n = 0; n < 4; n++) { const a = await this.calm(mid, 3000) ?? (await this.s.shot(mid, true)); await this.s.tap(['esc']); for (const on = limit(700); on(); await this.s.nap(30)) if (changed(a, await this.s.shot(mid, true), undefined, 45).share > 0.15) return; }
  }
  /** Only a scene that has a file already. Blender shows a star, or "(Unsaved)", in its title until it is written. */
  private async resave(): Promise<void> {
    const t = await this.s.title(); if (/^\*? ?\(Unsaved\)|^\*?Blender( \d|$)/.test(t)) throw new Unseen('This scene has no name yet. Say "save it as" and a name.'); await this.s.tap(['ctrl+s']);
    for (const on = limit(6000); on(); await this.s.nap(80)) if (!(await this.s.title()).startsWith('*')) return; throw new Unseen('I pressed Save, but the title of Blender’s window still says that something is not saved.', true);
  }
  async do(m: Move): Promise<void> {
    this.note(told(m));
    switch (m.do) {
      case 'start': return this.start(); case 'resave': return this.resave();
      case 'menu': {
        if (m.when === 'colourless' && this.shown) return; const { before } = await this.menu(m.path, { modal: !!m.then }); if (m.then) await this.s.tap(m.then);
        await this.s.nap(30); if (m.see === 'nothing') { await this.calm(undefined, m.slow ?? 1500); return; } let now = await this.s.shot(undefined, true);
        const look = m.path[0] === 'Shading' /* an empty scene looks the same in every way of showing it: only the button in the head of the view changes */, top = Math.round(this.h * (look ? 0.024 : 0.05)), still = Date.now() + 2500; const diff = (p: Pic): number => changed(before, p, [0, top, this.w / 2, Math.round(this.h * 0.48) - top], 45).n; let seen = false;
        // Until the search is gone and the step is there: its name in the corner, or (steps without anything to set have no name there) a picture that has come to rest and is another one.
        for (const on = limit(m.slow ?? 4000); !seen && on(); ) { seen = m.see === 'name' && (await this.named(this.last)) && diff(await this.s.shot(undefined, true)) >= 8 /* the same name can still stand there from the step before */; if (seen) break; const n = await this.s.shot(undefined, true); seen = same(now, n) && (diff(n) >= 8 || (look && Date.now() > still) /* it was shown like that already */); now = n; if (!seen) await this.s.nap(30); }
        if (!seen) throw new Unseen(`I pressed "${m.path.at(-1)}" in Blender, but nothing in its picture changed.`, true); return;
      }
      case 'tool': {
        await this.aim(this.view); const marks: Pic[] = []; for (const q of this.strips()) marks.push(await this.s.shot(q, true)); const all = await this.s.shot(undefined, true); await this.s.tap([m.key]);
        if (!(await this.begun(marks, 900))) { await this.s.tap(['esc']); await this.menu(m.path, { modal: true }); } // another set of keys, as some owners have: then by its name
        if (m.then.length) await this.s.tap(m.then); for (const on = limit(3000); on(); ) { const n = await this.s.shot(this.strips()[0], true); if (changed(marks[0]!, n, undefined, 60).n <= 20 * this.scale) break; await this.s.nap(25); } // the hints at the bottom are the old ones again: the tool is done
        for (const on = limit(1500); on(); await this.s.nap(25)) if (changed(all, await this.s.shot(undefined, true), [0, Math.round(this.h * 0.05), this.w / 2, Math.round(this.h * 0.45)], 45).n >= 8) return; throw new Unseen(`I tried to ${m.say}, but nothing in Blender’s picture changed.`, true);
      }
      case 'keys': { const a = await this.s.shot(undefined, true); for (let i = 0; i < m.keys.length; i += 40) await this.s.tap(m.keys.slice(i, i + 40)); if (m.see === 'nothing') return; let now = await this.s.shot(undefined, true); for (const end = Date.now() + BUSY; changed(a, now, undefined, 45).n < 8; now = await this.s.shot(undefined, true)) { if (Date.now() > end) throw new Unseen(m.none ?? 'I pressed the keys, but nothing in Blender’s picture changed.', true); await this.s.nap(60); } return; }
      case 'line': return m.line.t === 'picture' ? this.picture(m.line) : this.line(m.line, m.hand);
      case 'play': return this.play(m.on);
      case 'render': return this.render();
      case 'save': return this.save(m.name, m.over); case 'part': case 'panel': case 'paint': case 'feel': throw new Unseen('That is built in build.ts.');
    }
  }

  /* ---------- Blender's own console ---------- */
  /** The strip at the bottom, where the timeline is: it becomes the console for this order and then goes back. */ private get strip(): [number, number] { return [Math.round(this.w * 0.4), Math.round(this.h * 0.945)]; }
  private console?: { was?: string; /** seen to be open; nothing is pasted before that */ open: boolean }; /** what Blender said last */ scene?: Scene;
  /** Turns the strip into the console, and makes sure of it before anything is pasted. The first time Blender itself has to say so: its search, with the pointer over the strip, must show "Console ▸ Clear Line", which exists nowhere else; pressing it also empties the line. From then on the words in the head of the console are known, and one look at them is enough. */
  private async openConsole(): Promise<void> {
    const h2 = (v: number): number => Math.round(v / 2) * 2, head: Rect = [0, h2(this.h * 0.895), h2(this.w * 0.17), h2(this.h * 0.035)]; await this.aim(this.strip, 5); const a = await this.s.shot(head); this.console = { open: false }; await this.s.tap(['shift+f4']);
    const known = this.memory.get('console'); let now = a; let turned = false; const slow = Date.now() + 4000; for (const on = limit(known ? 2500 : 900); on() || (known && !turned && Date.now() < slow) /* Blender is still drawing something else */; await this.s.nap(15)) { const n = await this.s.shot(head); turned ||= changed(a, n, undefined, 40).n > 30; if (known && changed(known.p, crop(n, known.r), undefined, 90).n <= 3 && changed(a, n, undefined, 40).n > 30) { this.console.open = true; return; } if (!known && same(now, n) && changed(a, n, undefined, 40).n > 30) break; now = n; }
    this.memory.delete('console'); await this.menu(['Console', 'Clear Line'], { at: this.strip }); this.console.open = true; await this.aim(this.strip, 5);
    let p = await this.s.shot(head); for (const on = limit(1200); on(); ) { await this.s.nap(40); const n = await this.s.shot(head); if (same(p, n)) break; p = n; } // Only the line with the words: above it is the 3D view and below it what was written in the console, and both change.
    const l = lines(grey(p), { strong: 60 }).filter((q) => q[1] - q[0] >= 6).sort((x, y) => Math.abs(x[0] + x[1] - p.h) - Math.abs(y[0] + y[1] - p.h))[0]; if (changed(a, p, undefined, 40).n > 30 && l) { const r: Rect = [0, l[0], p.w, l[1] - l[0]]; this.memory.set('console', { at: this.strip, r, p: crop(p, r) }); }
  }
  /** The console only watches. Then F12, over the 3D view, starts the picture. Nothing is said before Blender itself has seen the picture begin and end. */
  private async picture(l: Line): Promise<void> {
    const { ask } = await this.send(l); let s: Scene | undefined; await this.shut(); await this.aim(this.view); await this.s.tap(['f12']); const win = await this.s.other(/^Blender Render$/, 4000);
    for (const on = limit(win ? 600_000 : 6000); !s?.picture && on(); await this.s.nap(40)) s = await ask(); if (!s?.picture && !win) return this.render(); /* F12 is another key in this Blender: then by its name */ if (!s?.picture) throw new Unseen('Blender is still working on the picture.', true); this.scene = s;
    if (win) { this.under = undefined; await this.aim([Math.round(this.w * 0.5), Math.round(this.h * 0.55)]); await this.s.tap(['home']); await this.s.nap(60); }
  }
  /** Into the console, and Blender's first answer. */
  private async send(l: Line): Promise<{ ask: () => Promise<Scene | undefined>; s: Scene }> {
    if (!this.console?.open) await this.openConsole(); if (!this.console?.open) throw new Unseen('Blender’s console did not open.'); await this.aim(this.strip, 5);
    const ask = await this.s.paste(l); let s: Scene | undefined; for (const on = limit(15_000, 20); !s && on(); ) { await this.s.nap(12); s = await ask(); }
    if (!s) throw new Unseen('Blender’s console did not answer, so I do not know whether it worked.', true); this.scene = s; this.console!.was ??= s.was; return { ask, s };
  }
  /** For play and save: the first answer says that Blender has it, the second one that it is really so. In between the strip is itself again. */
  private async late(l: Line, ms: number): Promise<void> {
    let { ask, s } = await this.send(l); await this.shut(); for (const on = limit(ms); !s.picture && on(); await this.s.nap(20)) s = (await ask()) ?? s; this.scene = s; const ok = right(l, s); if (ok !== true) throw new Unseen(ok, true);
  }
  private async line(l: Line, hand?: Move[]): Promise<void> {
    if (l.t === 'play') return this.late(l, 12_000); if (l.t === 'save') return this.late(l, 30_000); const { s } = await this.send(l), ok = right(l, s); if (ok === BYHAND && hand) { await this.shut(); await this.aim(this.view); for (const h of hand) await this.do(h); return; } if (ok !== true) throw new Unseen(ok, true); this.shown = s.view !== 'SOLID';
  }
  /** The strip becomes again what it was. */
  async shut(): Promise<void> { const c = this.console; if (!c) return; this.console = undefined; if (!c.open) { await this.aim(this.strip, 5); await this.s.tap([BACK['DOPESHEET_EDITOR']!]); await this.aim(this.view); return; } /* never seen as the console: nothing is pasted, the strip gets its usual timeline */ if (!c.was) { const ask = await this.s.paste({ t: 'look' }); for (const on = limit(1500, 20); !c.was && on(); await this.s.nap(12)) c.was = (await ask())?.was; } const k = BACK[c.was ?? '']; if (!k) return; await this.aim(this.strip, 5); await this.s.tap([k]); await this.s.nap(5); }

  /** Does something move by itself? */
  async moving(): Promise<boolean> { let a = await this.s.shot(undefined, true), n = 0; for (let i = 0; i < 12 && n < 3; i++) { await this.s.nap(120); const b = await this.s.shot(undefined, true); if (changed(a, b, undefined, 60).n > 12) n++; a = b; } return n >= 3; /* once can be the step before, still being drawn */ }
  private async play(on: boolean): Promise<void> {
    if ((await this.moving()) === on) return; await this.menu(['View', 'Play Animation']); await this.s.nap(300);
    if ((await this.moving()) !== on) throw new Unseen(on ? 'I pressed play, but nothing moves in Blender. Is there an animation?' : 'I pressed stop, but Blender still moves.', true);
  }

  /** The finished picture stands in a window of its own. While Blender works on it that window is empty, or a line above the picture counts on. It is done when that line and a picture are there and nothing changes any more. Then Home shows all of it. */
  private async render(): Promise<void> {
    await this.menu(['Render', 'Render Image']); if (!(await this.s.other(/^Blender Render$/, 20_000))) throw new Unseen('Blender’s window with the picture did not come.', true); this.under = undefined; const u = this.scale; let was = await this.s.shot(undefined, true), calm = 0;
    const written = (p: Pic): boolean => lines(grey(p, [0, 0, 160 * u, 34 * u]), { strong: 70 }).length > 1, drawn = (p: Pic): boolean => { const m = grey(p, [p.w * 0.1, p.h * 0.15, p.w * 0.8, p.h * 0.75]), g = ground(m); let n = 0; for (const v of m.d) if (Math.abs(v - g) > 6) n++; return n > m.d.length * 0.02; };
    for (const on = limit(180_000); on(); ) { await this.s.nap(120); const n = await this.s.shot(undefined, true); calm = same(was, n) && written(n) && drawn(n) ? calm + 1 : 0; was = n; if (calm >= 7) { await this.aim([Math.round(this.w * 0.5), Math.round(this.h * 0.55)]); await this.s.tap(['home']); await this.calm(undefined, 1500); return; } }
    throw new Unseen(written(was) ? 'Blender is still working on the picture.' : 'Blender’s window for the picture stays empty.', true);
  }

  /* ---------- files ---------- */
  /** A name in Blender's own window for saving. `there`: a file with that name exists already, and nothing was written. */
  private async save(name: string, over = false): Promise<void> {
    await this.menu(['File', 'Save As...']); if (!(await this.s.other(/^Blender File View$/, 6000))) throw new Unseen('Blender’s window for saving did not come.'); this.under = undefined;
    try {
      let f: [number, number] | undefined; for (const on = limit(10_000); !f && on(); await this.s.nap(40)) { const q = nameField(await this.s.shot()); if (q) { await this.calm(undefined, 1500, 40); f = nameField(await this.s.shot()) ?? q; } } /* the window comes up empty and grey first */ if (!f) throw new Unseen('I do not find the field for the name.'); await this.aim(f); await this.s.nap(120); const a = await this.s.shot([f[0] - 60, f[1] - 10, 200, 20]); let open = false; for (let n = 0; n < 2 && !open; n++) { await this.s.click(...f); for (const on = limit(600); !open && on(); await this.s.nap(30)) open = changed(a, await this.s.shot([f[0] - 60, f[1] - 10, 200, 20]), undefined, 30).n >= 15; }
      if (!open) throw new Unseen('The field for the name did not open.'); await this.s.tap(['ctrl+a', ...spell(name), 'enter']); await this.s.nap(350);
      const q = await this.s.shot([f[0], f[1] - 6, Math.round(this.w * 0.3), 12]), [R, G, B] = colour(q, q.w - 4, 6); if (!over && R > 90 && R > G * 1.8 && R > B * 1.8) { await this.s.tap(['esc']); throw new Taken(name); }
    } catch (e) { if (!(e instanceof Taken)) await this.s.tap(['esc']).catch(() => {}); await this.s.home().catch(() => {}); throw e; }
    await this.s.tap(['enter']); await this.s.home(); this.under = undefined; const want = name.replace(/\.blend$/i, '').toLowerCase(); for (const end = Date.now() + 8000; ; ) { const t = (await this.s.title()).toLowerCase(); if (!t.startsWith('*') && t.includes(want)) return; if (Date.now() > end) throw new Unseen('I pressed Save, but the title of Blender’s window does not show the new name.', true); await this.s.nap(120); }
  }
}
/** Blender shows the name in red: a file with it is there already. */
export class Taken extends Error { readonly file: string; constructor(file: string) { super(`There is already a file called ${file}.`); this.name = 'Taken'; this.file = file; } }

export const crop = (p: Pic, r: Rect): Pic => { const [x, y, w, h] = cut(p, r), d = new Uint8Array(w * h * 3); for (let j = 0; j < h; j++) d.set(p.d.subarray(((y + j) * p.w + x) * 3, ((y + j) * p.w + x + w) * 3), j * w * 3); return { w, h, d }; };
/** The sign of the page for materials: in the column of signs on the left of the panel, the first red one under the green one. */
export function material(p: Pic, u: number): [number, number] | undefined {
  for (let x = Math.round(p.w * 0.99); x > p.w * 0.55; x -= 2) { const rows: { y: number; k: 'g' | 'r' }[] = []; for (let y = Math.round(p.h * 0.2); y < p.h * 0.97; y++) { let g = 0, r = 0; for (let i = -7 * u; i <= 7 * u; i += 1) { const [R, G, B] = colour(p, x + i, y); if (G > 150 && G > R * 1.6 && G > B * 1.15) g++; if (R > 150 && R > G * 1.5 && R > B * 1.4 && Math.abs(G - B) < 50) r++; } if (g >= 2) rows.push({ y, k: 'g' }); else if (r >= 5 * u) rows.push({ y, k: 'r' }); }
    const gs = rows.filter((q) => q.k === 'g'); if (gs.length < 5 * u) continue; const below = gs.at(-1)!.y, rs = rows.filter((q) => q.k === 'r' && q.y > below && q.y < below + 40 * u); if (rs.length < 6 * u) continue; return [x, Math.round((rs[0]!.y + rs.at(-1)!.y) / 2)]; } return undefined;
}
/** The field for the name in the window for saving: the last line, right of the list of places. */
export function nameField(p: Pic): [number, number] | undefined { const g = grey(p, [Math.round(p.w * 0.23), Math.round(p.h * 0.8), Math.round(p.w * 0.5), Math.round(p.h * 0.2)]), l = lines(g, { strong: 80 }).at(-1); if (!l) return undefined; const s = groups(g, l, 80)[0]; return s && [g.x + s[0] + 12, Math.round(g.y + (l[0] + l[1]) / 2)]; }
