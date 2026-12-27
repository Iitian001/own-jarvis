/**
 * Works in Blender's own window as a person at the keyboard does: F3 (Blender's search), the name of the entry, Enter; then numbers. Nothing here runs code in Blender, and no setting of it is changed for good.
 * After each step it looks. Enter is only pressed on an entry that says exactly the name that was typed, numbers only after the tool has really begun, and a step only counts when the picture shows it.
 */
import { changed, changes, colour, cut, entry, find,  grab, grey, ground, groups, lines, opened, word, type Hit, type Rect, type Word } from './eyes.ts';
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
  /** Ctrl+Alt+C over a field: what Blender put on the clipboard. undefined: the clipboard cannot be used. */ copied(/** one number, not three: Ctrl+C */ one?: boolean): Promise<string | undefined>;
  /** Ctrl+V over a field: numbers alone, never words. */ dip(numbers: string): Promise<void>;
  nap(ms: number): Promise<void>;
}
/** What was found once in one window, for the next order: name -> where, and how it looks there. */
export type Memory = Map<string, { at: [number, number]; r: Rect; p: Pic }>;
/** Nobody can tell from the picture that the step worked. `did`: something was already sent. */
export class Unseen extends Error { readonly did: boolean; constructor(why: string, did = false) { super(why); this.name = 'Unseen'; this.did = did; } }

const same = (a: Pic, b: Pic): boolean => changed(a, b, undefined, 40).n < 8;
/** A time limit that also gives a slow computer its chance: not over before `looks` looks. */
export const limit = (ms: number, looks = 8): (() => boolean) => { const end = Date.now() + ms; let n = 0; return () => n++ < looks || Date.now() < end; };
const twice = (r: Rect): Rect => r.map((v) => v * 2) as Rect;

export class Hand {
  protected s: Seat; private note: (what: string) => void;
  /** The pattern of the last part of the last entry, to find it again in the picture. */ private last?: Word; private under?: [number, number]; protected scale = 1; /** where Blender writes its last step */ private sign?: Rect; /** the search window as it stood last */ private pop?: { r: Rect; p?: Pic };
  private memory: Memory; /** the colour that was given last can be seen in the view */ private shown = true;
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
      if (n) { await this.s.tap(['esc']); await this.s.nap(250); } before = await this.s.shot(undefined, true); r = cut({ w: this.w, h: this.h }, [0, y - (y % 2), this.w, Math.round(this.h * 0.31) * 2]); was = crop(before, r.map((v) => v / 2) as Rect); await this.s.tap([key]); if (key !== 'f3') { const p = await this.s.shot(r, true); for (const on = limit(2500); on() && changed(was, p).n < 1500 && changed(was, await this.s.shot(r, true)).n < 1500; ) await this.s.nap(15); await this.s.tap(['m']); /* the first letter turns the menu into a search */ }
      // The search window is always twice as wide as high. Anything else that changed is not it: an older one that was just closing, for example.
      for (const on = limit(2500); !box && on(); ) { await this.s.nap(30); const b = opened(was, await this.s.shot(r, true)); if (b && b[2] / b[3] > 1.7 && b[2] / b[3] < 2.3) box = twice(b); else if (b && at[1] > this.h * 0.85 && b[2] / b[3] >= 2.3 && b[2] > this.w * 0.12) box = twice([b[0], b[1], b[2], Math.min(Math.round(b[2] / 1.98), r[3] / 2 - b[1])]); /* over the console, which is as dark as the search itself, only the upper part of it is seen as new; its height follows from its width */ }
    }
    if (!box) { await this.s.tap(['esc']); throw new Unseen('Blender’s search did not open.'); }
    await this.s.tap([...(key === 'f3' ? [] : ['ctrl+a']), ...spell(typed(path))]); let why = '', ok = false, down = 0;
    for (const on = limit(5000); on(); ) { await this.s.nap(20); if (key !== 'f3') { const b = opened(was, await this.s.shot(r, true)); if (b && b[2] / b[3] > 1.7 && b[2] / b[3] < 2.3) box = twice(b); } /* the menu it opened from was still closing */ const p = await this.s.shot([r[0] + box[0], r[1] + box[1], box[2], box[3]]), e = entry(p, [2, 2, p.w - 4, p.h - 4], path); why = e.why; if (e.right && (ok || (e.weak ?? 0) > 0.9)) { this.last = e.parts.at(-1); this.scale = box[2] / 518; this.pop = { r: [r[0] + box[0], r[1] + box[1], box[2], Math.round(box[3] / 2)] }; this.pop.p = await this.s.shot(this.pop.r, true); return before; } ok = e.right; if (e.down && e.down === down) { for (let i = 0; i < down; i++) await this.s.tap(['down']); down = 0; } else down = e.down ?? 0; }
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
  protected async begun(marks: Pic[], ms: number): Promise<boolean> { for (const on = limit(ms); on(); ) { await this.s.nap(25); const now: Pic[] = []; for (const q of this.strips()) now.push(await this.s.shot(q, true)); if (now.some((p, i) => changed(marks[i]!, p, undefined, 60).n > 20 * this.scale)) return true; } return false; }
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
        const diff = (p: Pic): number => changed(before, p, [0, Math.round(this.h * 0.05), this.w / 2, Math.round(this.h * 0.43)], 45).n; let seen = false;
        // Until the search is gone and the step is there: its name in the corner, or (steps without anything to set have no name there) a picture that has come to rest and is another one.
        for (const on = limit(m.slow ?? 4000); !seen && on(); ) { seen = m.see === 'name' && (await this.named(this.last)) && diff(await this.s.shot(undefined, true)) >= 8 /* the same name can still stand there from the step before */; if (seen) break; const n = await this.s.shot(undefined, true); seen = same(now, n) && diff(n) >= 8; now = n; if (!seen) await this.s.nap(30); }
        if (!seen) throw new Unseen(`I pressed "${m.path.at(-1)}" in Blender, but nothing in its picture changed.`, true); return;
      }
      case 'tool': {
        await this.aim(this.view); const marks: Pic[] = []; for (const q of this.strips()) marks.push(await this.s.shot(q, true)); const all = await this.s.shot(undefined, true); await this.s.tap([m.key]);
        if (!(await this.begun(marks, 900))) { await this.s.tap(['esc']); await this.menu(m.path, { modal: true }); } // another set of keys, as some owners have: then by its name
        if (m.then.length) await this.s.tap(m.then); for (const on = limit(3000); on(); ) { const n = await this.s.shot(this.strips()[0], true); if (changed(marks[0]!, n, undefined, 60).n <= 20 * this.scale) break; await this.s.nap(25); } // the hints at the bottom are the old ones again: the tool is done
        for (const on = limit(1500); on(); await this.s.nap(25)) if (changed(all, await this.s.shot(undefined, true), [0, Math.round(this.h * 0.05), this.w / 2, Math.round(this.h * 0.45)], 45).n >= 8) return; throw new Unseen(`I tried to ${m.say}, but nothing in Blender’s picture changed.`, true);
      }
      case 'keys': { const a = await this.s.shot(undefined, true); for (let i = 0; i < m.keys.length; i += 40) await this.s.tap(m.keys.slice(i, i + 40)); if (m.see === 'nothing') return; let now = await this.s.shot(undefined, true); for (const end = Date.now() + 2000; changed(a, now, undefined, 45).n < 8; now = await this.s.shot(undefined, true)) { if (Date.now() > end) throw new Unseen(m.none ?? 'I pressed the keys, but nothing in Blender’s picture changed.', true); await this.s.nap(60); } return; }
      case 'line': return m.line.t === 'picture' ? this.picture(m.line) : this.line(m.line, m.hand);
      case 'play': return this.play(m.on);
      case 'field': return this.field(m.name, m.value);
      case 'paint': return this.paint(m.name, m.hex);
      case 'pick': return this.pick(m.name, m.which); case 'mark': return this.mark(m.name); case 'render': return this.render();
      case 'save': return this.save(m.name, m.over); case 'part': case 'panel': throw new Unseen('That is built in build.ts.');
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

  /* ---------- the panel on the right: colours and numbers ---------- */
  private get panel(): [number, number] { return [Math.round(this.w * 0.915), Math.round(this.h * 0.75)]; }
  private get list(): [number, number] { return [Math.round(this.w * 0.915), Math.round(this.h * 0.14)]; }
  /** Types a name into the search of the panel on the right. Blender then goes to the page that has it and leaves only that bright. Gives the place where the name stands. */
  private async look(name: string, /** it may also be written in grey */ dim = false, /** Blender's list of everything, not the panel */ list = false): Promise<{ at?: Hit; all?: Hit[] }> {
    await this.aim(list ? this.list : this.panel); const x0 = Math.round(this.w * 0.8), r: Rect = [x0, 0, this.w - x0, Math.round(this.h * (list ? 0.215 : 0.95))] /* not the line of hints at the bottom */, a = ((await this.calm(r, 2500)), await this.s.shot(r)); await this.s.tap(['ctrl+f']); let b = a; const d: { box?: Rect } = {};
    // The field opens: a small change high up. A little picture of a material that is painted anew at the same moment is not it.
    for (let n = 0; n < 3 && !d.box; n++) { if (n) { await this.aim([this.under![0] - 6, this.under![1] - 4 * n]); await this.s.tap(['ctrl+f']); } /* a button the pointer was over before can swallow the first one */ for (const on = limit(n ? 1500 : 700); !d.box && on(); ) { await this.s.nap(40); const old = b; b = await this.s.shot(r); const c = [...changes(old, b), ...changes(a, b)].find((c) => c[1] < this.h * 0.65 && c[3] <= 40 * this.scale && c[2] <= this.w * 0.17 && c[3] >= 11 * this.scale && (c[2] >= 17 * this.scale || c[2] <= 7 * this.scale)); if (c) d.box = c; } }
    if (!d.box) { await this.s.tap(['esc']); throw new Unseen(`I do not find ${list ? 'the list of things' : 'the panel with the properties'} on the right side of Blender.`); }
    await this.s.tap(['ctrl+a', ...spell(name)]); let p: Pic = b, rest = 0; for (const on = limit(3000); on(); ) { await this.s.nap(50); const q = await this.s.shot(r); if (!same(p, q)) rest = 0; else if (changed(b, q, undefined, 60).n > 20 && ++rest > 1) break; p = q; }
    // The typed name is the pattern: the field is the line where Ctrl+F changed something first.
    const mid = d.box[1] + d.box[3] / 2, hi = Math.round(16 * this.scale), g = grey(p, [0, mid - hi / 2, p.w, hi]), base = ground(g); for (let y = 0; y < g.h; y++) for (let x = 0; x < g.w; x++) { const [R, G, B] = colour(p, g.x + x, g.y + y); if (Math.max(R, G, B) - Math.min(R, G, B) > 34) g.d[y * g.w + x] = base; }
    const u = this.scale, runs = groups(g, [0, g.h]).filter(([s, e]) => s >= d.box![0] - 4 * u && e - s < 60 * u); if (runs[0] && runs[1] && runs[0][1] - runs[0][0] >= 11 * u && runs[1][0] - runs[0][1] >= 5 * u) runs.shift(); /* the magnifying glass */ if (!runs.length) throw new Unseen('I could not read the search field of the panel.');
    // Only the first word: up to the first gap that is as wide as a space. After the last word comes the cross that empties the field.
    let e = runs[0]![1]; const start = runs[0]![0]; for (let i = 1; i < runs.length && runs[i]![0] - e <= 3.2 * u; i++) e = runs[i]![1];
    const k = word(g, start, 0, e - start, g.h), strong = Math.max(...k.d), top = Math.round(mid + 14 * this.scale), low: Rect = [x0, top, r[2], r[3] - top]; await this.s.tap(['enter']);
    // The panel opens and closes parts of itself, one picture after the other. A place counts when it stays, "there is none" only after a moment of rest.
    let was: Hit | undefined, calm = 0, old: Pic | undefined; for (const on = limit(5000); on(); ) {
      await this.s.nap(60); const q = await this.s.shot(low), under = grey(q), floor = ground(under), hits = find(k, under, { score: 0.88, weak: 0.75, dark: floor > 140 }), clear = (h: Hit): number => { let m = 0; for (const v of grab(under, h.x, h.y, h.w, h.h).d) m = Math.max(m, Math.abs(v - floor)); return m; };
      const at = hits.map((h) => ({ h, c: clear(h) })).filter((h) => dim || h.c > strong * 0.72).sort((u, v) => v.c - u.c || u.h.y - v.h.y)[0]?.h; calm = old && same(old, q) ? calm + 1 : 0; old = q;
      if (at && was && at.x === was.x && at.y === was.y && calm) { const put = (h: Hit): Hit => ({ ...h, x: h.x + x0, y: h.y + top }); return { at: put(at), all: hits.map(put) }; } was = at; if (!at && calm >= 8) break;
    }
    return {};
  }
  /** Empties that search again: the panel looks as before. */
  private async unlook(list = false): Promise<void> { await this.aim(list ? this.list : this.panel); await this.s.tap(['alt+f']); await this.s.nap(80); }
  /** Chooses one thing in Blender's list, by a click on its name. */
  private async pick(name: string, which: 'last' | 'first'): Promise<void> {
    const { all } = await this.look(name, true, true); if (!all?.length) { await this.unlook(true); throw new Unseen(`I do not see anything called "${name}" in Blender’s list.`); }
    const left = Math.min(...all.map((h) => h.x)), own = all.filter((h) => h.x < left + 8 * this.scale).sort((a, b) => a.y - b.y) /* what belongs to a thing stands further to the right */, h = own.at(which === 'last' ? -1 : 0)!, at: [number, number] = [Math.round(h.x + h.w / 2), Math.round(h.y + h.h / 2)], line: Rect = [Math.round(this.w * 0.83), at[1] - 7, Math.round(this.w * 0.08), 14];
    const a = await this.s.shot(line), lit = (p: Pic): boolean => { const [R, , B] = colour(p, 2, 7); return B > R * 1.5 && B > 90; }; await this.s.click(...at); this.under = undefined; let on = lit(a); for (const ok = limit(1500); !on && ok(); ) { await this.s.nap(40); on = lit(await this.s.shot(line)); } await this.unlook(true); if (!on) throw new Unseen(`I clicked "${name}" in Blender’s list, but it is not marked there.`, true);
  }
  /** Writes down where, how turned or how big the chosen thing is at this moment: Blender's key I over that field. The field then turns yellow. */
  private async mark(name: string): Promise<void> {
    const { at } = await this.look(name); if (!at) { await this.unlook(); throw new Unseen(`I do not find "${name}" in the panel on the right.`); } const f = await this.beside(at); await this.unlook(); await this.calm([Math.round(this.w * 0.8), Math.round(this.h * 0.2), Math.round(this.w * 0.2), Math.round(this.h * 0.75)], 1500);
    const spot: Rect = [Math.round(f.x - f.w / 2) + 1, f.y - 6, 7, 12], yellow = (p: Pic): boolean => { const [R, G, B] = colour(p, 3, 2); return R > 110 && G > 100 && B < Math.min(R, G) * 0.75; }; this.under = undefined; await this.aim([f.x, f.y]); await this.s.nap(60); await this.s.tap(['i']);
    for (const on = limit(2000); on(); ) { await this.s.nap(40); if (yellow(await this.s.shot(spot))) return; } throw new Unseen('I pressed the key that remembers this moment, but Blender’s field did not turn yellow.', true);
  }
  /** The field that belongs to a name: the widest even part of the line to the right of it. */
  private async beside(at: Hit): Promise<{ x: number; y: number; w: number }> {
    const y = Math.round(at.y + at.h / 2), p = await this.s.shot([0, y - 2, this.w, 5]), from = Math.round(at.x + at.w), end = this.w - Math.round(14 * this.scale); let best = { x: 0, w: 0 };
    for (let x = from, s = from; x <= end; x++) { const c = colour(p, x, 2), d = colour(p, s, 2); if (x === end || Math.abs(c[0] - d[0]) + Math.abs(c[1] - d[1]) + Math.abs(c[2] - d[2]) > 24) { if (x - s > best.w) best = { x: s, w: x - s }; s = x; } } return { x: Math.round(best.x + best.w / 2), y, w: best.w };
  }
  /** A number of the chosen object, its material, light or modifier, by its name in the panel. */
  protected async field(name: string, value: string): Promise<void> {
    const { at } = await this.look(name); if (!at) { await this.unlook(); throw new Unseen(`I do not find "${name}" in the panel on the right.`); }
    const y = Math.round(at.y + at.h / 2), x = Math.round(at.x + at.w + (this.w - at.x - at.w) * 0.5), strip: Rect = [at.x, y - 9, this.w - at.x, 18]; this.under = undefined; await this.aim([x, y]); await this.s.nap(120); const a = await this.s.shot(strip); await this.s.tap(['enter']); await this.s.nap(150); if (changed(a, await this.s.shot(strip), undefined, 40).n < 8) { await this.s.tap(['esc']); await this.unlook(); throw new Unseen(`The field "${name}" did not open.`); }
    await this.s.tap(['ctrl+a', ...spell(value), 'enter']); await this.s.nap(200); await this.aim(this.panel); const b = await this.s.shot(strip); await this.unlook(); if (changed(a, b, undefined, 40).n < 4) throw new Unseen(`"${name}" looks the same as before. It may have been ${value} already.`, true);
  }
  /** The colour of the chosen object's material. It has none yet: then a new one first, by the button "New" on the page of materials. */
  protected async paint(name: string, hex: string): Promise<void> {
    const u = this.scale, side: Rect = [Math.round(this.w * 0.8), Math.round(this.h * 0.2), Math.round(this.w * 0.2), Math.round(this.h * 0.75)]; let f = await this.still(name);
    if (!f && (await this.still('New'))) { await this.fresh(); f = await this.still(name); }
    if (!f) {
      let { at } = await this.look(name); if (!at) { await this.unlook(); await this.fresh(); ({ at } = await this.look(name)); } if (!at) { await this.unlook(); throw new Unseen(`I do not find "${name}" in the panel on the right.`); }
      const q = await this.beside(at); await this.unlook(); await this.calm(side, 1500); if (q.w < 20 * u) throw new Unseen(`I do not find the colour beside "${name}".`); f = [q.x, q.y]; await this.keep(name, f, at);
    }
    const up: Rect = cut({ w: this.w, h: this.h }, [f[0] - 170 * u, f[1] - 300 * u, 150 * u, 250 * u]), view: Rect = [Math.round(this.w * 0.05), Math.round(this.h * 0.13), Math.round(this.w * 0.55), Math.round(this.h * 0.68)], seen = await this.s.shot(view, true), a = await this.s.shot(undefined, true); let box: Rect | undefined, was: Rect | undefined;
    if (await this.push(f, up, 3000 * u, 1500)) for (const on = limit(2000); !box && on(); await this.s.nap(30)) { const b = wheel(await this.s.shot(undefined, true), a); if (b && was && b.every((v, i) => v === was![i])) box = twice(b); was = b; }
    if (!box) { await this.s.tap(['esc']); throw new Unseen('Blender’s colour window did not open.'); }
    const at = await this.hexField(box); if (!(await this.push(at, [at[0] - 70 * u, at[1] - 9 * u, 140 * u, 18 * u], 6, 1500))) { await this.s.tap(['esc']); throw new Unseen('The field for the colour did not open.'); }
    const open = await this.s.shot(up, true); await this.s.tap(['ctrl+a', ...spell(hex), 'enter']); await this.s.nap(60);
    // The colour window closes when the pointer goes far away from it.
    for (let n = 0; n < 8; n++) { await this.aim([this.view[0] + n * 6, this.view[1]]); if (changed(open, await this.s.shot(up, true), undefined, 45).share > 0.5) break; }
    const [x, y] = f, now = async (): Promise<[number, number, number]> => colour(await this.s.shot([x - 2, y - 2, 5, 5]), 2, 2), want = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)), off = (c: number[]): boolean => want.some((v, i) => Math.abs(v - c[i]!) > 14); let got = await now(); for (const on = limit(3000); off(got) && on(); got = await now()) await this.s.nap(60);
    if (off(got)) throw new Unseen('I set the colour, but Blender’s panel shows another one.', true); this.shown = changed(seen, await this.s.shot(view, true), undefined, 24).n > 30;
  }
  /** Presses a button in Blender's own window: the pointer over it, then Enter, which is Blender's key for the button under the pointer. Waits until `r` looks different. */
  private async push(p: [number, number], r: Rect, least: number, ms = 3000, key: 'enter' | 'click' = 'enter'): Promise<boolean> {
    for (let n = 0; ; n++) {
      this.under = undefined; const cold = await this.s.shot([p[0] - 14, p[1] - 7, 28, 14]); await this.aim([p[0] + n * 2, p[1]]); for (const on = limit(350); on() && changed(cold, await this.s.shot([p[0] - 14, p[1] - 7, 28, 14]), undefined, 12).n < 30; ) await this.s.nap(30); // Blender lights up what is under the pointer
      const a = await this.s.shot(r, true); if (key === 'click') await this.s.click(p[0] + n * 2, p[1]); else await this.s.tap(['enter']); for (const on = limit(ms); on(); ) { await this.s.nap(40); if (changed(a, await this.s.shot(r, true), undefined, 45).n >= least) return true; }
      if (n) return false; // Before the second time: Blender may only be busy. As long as the button stays lit without the pointer on it, it has not even seen that the pointer went away.
      const lit = await this.s.shot([p[0] - 14, p[1] - 7, 28, 14]); await this.aim([p[0], p[1] + Math.round(60 * this.scale)]); for (const on = limit(30_000); on() && changed(lit, await this.s.shot([p[0] - 14, p[1] - 7, 28, 14]), undefined, 12).n < 30; ) { await this.s.nap(50); if (changed(a, await this.s.shot(r, true), undefined, 45).n >= least) return true; } if (changed(a, await this.s.shot(r, true), undefined, 45).n >= Math.max(least, 400)) return true;
    }
  }
  /** "New" on the page of materials. */
  private async fresh(): Promise<void> {
    const side: Rect = [Math.round(this.w * 0.8), Math.round(this.h * 0.2), Math.round(this.w * 0.2), Math.round(this.h * 0.75)], known = await this.still('New'); let at = known;
    if (!at) {
      await this.calm(side, 1500); let tab: [number, number] | undefined; for (const on = limit(1200); !tab && on(); await this.s.nap(40)) tab = material(await this.s.shot(), this.scale);
      if (!tab) throw new Unseen('I do not find the page for materials in the panel on the right.'); await this.push(tab, side, 60, 700); await this.calm(side, 1500);
      const h = (await this.look('New', true)).at; await this.unlook(); await this.calm(side, 1500); if (!h) throw new Unseen('I do not find the button for a new material. Only things with a surface can have a colour.'); at = [Math.round(h.x + h.w / 2), Math.round(h.y + h.h / 2)]; await this.keep('New', at, h);
    }
    if (!(await this.push(at, side, 150, 2500))) throw new Unseen('The new material did not come.'); await this.calm(side, 4000);
  }
  /** Places in the panel that were found once: next time one look at that place is enough, as long as the same word stands there. */
  private async keep(name: string, at: [number, number], h: Hit): Promise<void> { const r: Rect = [h.x - 3, h.y - 3, h.w + 6, h.h + 6]; this.memory.set(name, { at, r, p: await this.s.shot(r) }); }
  private async still(name: string): Promise<[number, number] | undefined> { const m = this.memory.get(name); return m && changed(m.p, await this.s.shot(m.r), undefined, 90).n <= 3 ? m.at : undefined; }
  /** Where the letters of the colour are typed. In Blender 5 the field is the last line of the colour window; in Blender 4 it comes after a press on the last of three buttons. */
  protected async hexField(box: Rect): Promise<[number, number]> {
    const u = this.scale, five = /Blender 5/.test(await this.s.title()); if (five) return [Math.round(box[0] + box[2] * 0.5), Math.round(box[1] + box[3] - 20 * u)];
    const b: [number, number] = [Math.round(box[0] + 180 * u), Math.round(box[1] + box[3] - 114 * u)]; const [r, , bl] = colour(await this.s.shot([b[0] - 22 * u, b[1] - 6 * u, 4, 4]), 1, 1); if (bl < r * 1.6) await this.push(b, [box[0], b[1] - 12 * u, box[2], box[1] + box[3] - b[1] + 12 * u], 60, 700); /* it is not the one that is lit */ return [Math.round(box[0] + 90 * u), Math.round(box[1] + box[3] - 82 * u)];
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
/** The window with the colour wheel, by its many strong colours that were not there before. */
export function wheel(p: Pic, before: Pic): Rect | undefined { const b = opened(before, p); return b && b[3] > b[2] * 1.1 && b[2] < p.w * 0.45 ? b : undefined; }
/** The sign of the page for materials: in the column of signs on the left of the panel, the first red one under the green one. */
export function material(p: Pic, u: number): [number, number] | undefined {
  for (let x = Math.round(p.w * 0.99); x > p.w * 0.55; x -= 2) { const rows: { y: number; k: 'g' | 'r' }[] = []; for (let y = Math.round(p.h * 0.2); y < p.h * 0.97; y++) { let g = 0, r = 0; for (let i = -7 * u; i <= 7 * u; i += 1) { const [R, G, B] = colour(p, x + i, y); if (G > 150 && G > R * 1.6 && G > B * 1.15) g++; if (R > 150 && R > G * 1.5 && R > B * 1.4 && Math.abs(G - B) < 50) r++; } if (g >= 2) rows.push({ y, k: 'g' }); else if (r >= 5 * u) rows.push({ y, k: 'r' }); }
    const gs = rows.filter((q) => q.k === 'g'); if (gs.length < 5 * u) continue; const below = gs.at(-1)!.y, rs = rows.filter((q) => q.k === 'r' && q.y > below && q.y < below + 40 * u); if (rs.length < 6 * u) continue; return [x, Math.round((rs[0]!.y + rs.at(-1)!.y) / 2)]; } return undefined;
}
/** The field for the name in the window for saving: the last line, right of the list of places. */
export function nameField(p: Pic): [number, number] | undefined { const g = grey(p, [Math.round(p.w * 0.23), Math.round(p.h * 0.8), Math.round(p.w * 0.5), Math.round(p.h * 0.2)]), l = lines(g, { strong: 80 }).at(-1); if (!l) return undefined; const s = groups(g, l, 80)[0]; return s && [g.x + s[0] + 12, Math.round(g.y + (l[0] + l[1]) / 2)]; }
