/**
 * A page that is longer than its window. Windows tells only what is on the screen, so what a form asks for further down is learned by scrolling there once, as a person does.
 * Places are kept as heights on the whole page, so that each thing can be scrolled to again. Kept in memory for the page in front only, and dropped with it.
 */
import type { Control, Look } from '../../shared/index.ts';
import { sleep } from '../screen/types.ts';
import type { Reach } from './page-hand.ts';
import { box, roleOf } from './page-spots.ts';
import { page } from './web.ts';

const SCREENS = 7, middle = (l: number[]): number => [...l].sort((a, b) => a - b)[l.length >> 1]!;
export class LongPage {
  readonly url?: string; private all = new Map<string, Control>(); private down = 0; private last: Look;
  constructor(l: Look) { this.url = l.url; this.last = l; this.learn(l); }
  /** How far the page is scrolled now, told by the things that were seen before. What stays at its place while the page moves (a bar at the top) is outvoted. */
  private where(l: Look): number { const d = page(l).all.flatMap((c) => { const k = this.all.get(c.ref); return k && box(c)[3] > 1 ? [box(k)[1] - box(c)[1]] : []; }); if (!d.length) return this.down; const moved = d.filter((x) => Math.abs(x - this.down) > 4); return middle(moved.length > d.length / 3 ? moved : d); }
  private learn(l: Look): void { for (const c of page(l).all) this.all.set(c.ref, { ...c, box: [box(c)[0], box(c)[1] + this.down, box(c)[2], box(c)[3]] }); this.last = l; }
  see(l: Look): void { this.down = this.where(l); this.learn(l); }
  /** Everything seen so far as if the window were as high as the page. */
  whole(): Look { const { at } = page(this.last), doc = this.last.controls.find((c) => roleOf(c) === 'document' && String(c.box) === String(at)); return { ...this.last, controls: [{ ...(doc ?? { ref: 'page', role: 'document', name: '' }), box: [at[0], at[1], at[2], 1e6] }, ...this.all.values()] }; }
  /** Moves the page and waits until it stands still. How far it really went. */
  private async roll(r: Reach, dy: number): Promise<number> {
    const from = this.down; r.mark(this.last); await r.step({ do: 'scroll', dy }); let was = NaN, l = this.last;
    for (const start = Date.now(); ; await sleep(40, r.signal)) { l = await r.look(); if (l.url !== this.url) break; const now = this.where(l); if ((now === was && (now !== from || Date.now() - start > 350)) || Date.now() - start > 1200) break; was = now; }
    r.mark(l); this.see(l); return this.down - from;
  }
  /** Goes on to the end of the page, or until `enough`. */
  async read(r: Reach, enough: () => boolean = () => false): Promise<void> { for (let n = 0; n < SCREENS && !enough(); n++) if (Math.abs(await this.roll(r, this.step(0.75))) < 8) return; }
  /** From the top, for something above what was seen. */
  async rise(r: Reach, enough: () => boolean): Promise<void> { for (let n = 0; n < SCREENS && !enough(); n++) if (Math.abs(await this.roll(r, -this.step(0.75))) < 8) return; }
  private step(part: number): number { return Math.max(100, Math.round((page(this.last).at[3]! * part) / 100) * 100); }
  /** Is it on the screen now, with its middle? */
  shows(ref: string, l = this.last): Control | undefined { const { at } = page(l), c = l.controls.find((x) => x.ref === ref), y = c ? box(c)[1] + box(c)[3] / 2 : 0; return c && y > at[1]! + 4 && y < at[1]! + at[3]! - 4 ? c : undefined; }
  /** How far from the middle of the window. */
  off(ref: string): number { const c = this.all.get(ref), { at } = page(this.last); return c ? Math.abs(box(c)[1] - this.down - at[1]! - at[3]! / 2) : 1e9; }
  /** Scrolls until this one stands on the screen. */
  async bring(r: Reach, ref: string): Promise<{ c: Control; l: Look } | undefined> {
    this.see(await r.look()); for (let n = 0; n < 4; n++) { const c = this.shows(ref); if (c) return { c, l: this.last }; const { at } = page(this.last), k = this.all.get(ref); if (!k) return undefined; const by = Math.round((box(k)[1] + box(k)[3] / 2 - this.down - at[1]! - at[3]! / 2) / 100) * 100; if (!by || Math.abs(await this.roll(r, by)) < 8) break; }
    const c = this.shows(ref); return c && { c, l: this.last };
  }
}
