/**
 * Builds as a person does it in the open window: Shift+A and the name, then the numbers in the panel beside the view (N), then the colour in the panel for materials.
 * Nothing here uses Blender's console. What was reached is read back from Blender's own fields: with the pointer over a field, Ctrl+C copies its number.
 */
import { Digits, written } from './digits.ts';
import { changed, colour, cut, type Rect } from './eyes.ts';
import { BUSY, Hand, limit, material, Unseen, type Memory } from './hand.ts';
import type { Pic } from './jpeg.ts';
import { hexOf, linear, skin, type Line, type Skin } from './lines.ts';
import { CALLED, numbers, type Bit, type Move } from './moves.ts';

/** What Blender copies out of a field: "2.5", "2.5 m", "24 cm", "120", "120°" (turns can also come as radians: then the picture has to do). */
export const length = (t: string | undefined, kind = 'size'): number => { const m = /^(-?\d+(?:\.\d*)?(?:e-?\d+)?)\s*(km|m|cm|mm|µm|um|°)?\s*$/.exec(t ?? ''); return m && (m[2] === '°') <= (kind === 'turn') ? +m[1]! * ({ km: 1000, cm: 0.01, mm: 0.001, 'µm': 1e-6, um: 1e-6 }[m[2] ?? ''] ?? 1) : NaN; };

/** As every new material is: nothing to set. */ const plain = (s: Skin): boolean => { const [m, r] = skin(s); return !m && r === 0.5; };
const LEARNT = new WeakMap<Memory, Digits>();
export class Builder extends Hand {
  private at?: { place: [number, number]; turn: [number, number]; size: [number, number]; high: number; left: number; step: number }; private opened = false;
  /** How many steps had to go through the console after all. */ fell = 0;
  override async do(m: Move): Promise<void> {
    if (m.do === 'line' && m.first === 'hand' && m.hand) return this.byHand(m.line, m.hand);
    if (m.do === 'part') { this.stage = 0; return this.part(m.bit, m.copy); } if (m.do === 'panel') return this.tidy();
    if (m.do === 'paint') return this.dye(m.hex); if (m.do === 'feel') { this.stage = 0; return this.finish(m.surface); } return super.do(m);
  }
  /** As a person does it. What failed is taken back with Esc and tried once more; then the line has to do it. A step that was sent and cannot be seen is never sent again. */
  private async byHand(l: Line, hand: Move[]): Promise<void> {
    for (const [i, h] of hand.entries()) for (let n = 0; ; n++) try { if (n && h.do === 'part') await this.part(h.bit, h.copy); else await this.do(h); break; } catch (e) {
      if (!(e instanceof Unseen)) throw e; const part = h.do === 'part'; if (part ? e.did && !this.stage /* a copy may stand there already: never one more */ : e.did || (n && i)) throw e; await this.s.tap(['esc']); await this.away(); if (!n) continue;
      const fix = part && this.stage && l.t === 'add' ? { ...l, t: 'set' as const } : l; await this.tidy(); this.fell++; await super.do({ do: 'line', line: fix }); await this.shut(); this.doing = false; return;
    }
  }
  /** The pointer leaves the fields (they look different under it), and everything comes to rest. */ private async away(): Promise<void> { await this.aim(this.view); await this.calm(undefined, 2000); this.at = undefined; }

  /** A part was begun and is not finished. */ get half(): boolean { return this.doing && this.stage > 0; } private doing = false;
  /** What stands of the part so far: 0 nothing, 1 it is there, 2 its numbers, 3 its colour. */ private stage = 0;
  /** One part, from nothing to its place and its colour. After a failure it goes on where it was. */
  private async part(b: Bit, copy: boolean): Promise<void> { this.doing = true; await this.piece(b, copy); this.doing = false; }
  private async piece(b: Bit, copy: boolean): Promise<void> {
    if (this.stage < 1) { if (copy) await this.twin(); else await this.menu(['Mesh', CALLED[b.shape]!], { key: 'shift+a' }); this.stage = 1; this.bare = !copy; }
    if (this.stage < 2) { if (!plainly(b) || copy) await this.fill(b, copy); this.stage = 2; }
    if (copy || (b.colour === 'clay' && plain(b.surface))) return; if (this.stage < 3) { await this.dye(b.colour === 'clay' ? undefined : hexOf(b.colour)); this.stage = 3; } if (!plain(b.surface)) await this.finish(b.surface);
  }
  /** Shift+D and Enter: the same thing once more, with its colour, in the same place. */
  private async twin(): Promise<void> { await this.aim(this.view); const marks: Pic[] = []; for (const q of this.strips()) marks.push(await this.s.shot(q, true)); await this.s.tap(['shift+d']); if (!(await this.begun(marks, BUSY, true))) { await this.s.tap(['esc']); throw new Unseen('I pressed Shift+D, but I do not see that the copy began.', true); } await this.s.tap(['enter']); }

  /** N shows the numbers of the chosen thing beside the view. It is closed again at the end when it was not open before. */
  private async panelOpen(): Promise<NonNullable<Builder['at']>> {
    if (this.at) return this.at; const r = cut({ w: this.w, h: this.h }, [this.w * 0.45, this.h * 0.08, this.w * 0.35, this.h * 0.6]);
    let was = ''; const see = async (): Promise<Builder['at']> => { const f = fields(await this.s.shot(r)), now = JSON.stringify(f), still = now === was; was = now; if (f && !still && this.opened) return undefined; /* it slides in: only where it stands still */ return f && { place: [r[0] + f.x, r[1] + f.place], turn: [r[0] + f.x, r[1] + f.turn], size: [r[0] + f.x, r[1] + f.size], high: f.high, left: r[0] + f.left, step: f.step }; };
    this.at = await see(); for (const on = limit(this.opened ? 2500 : 0); !this.at && on(); await this.s.nap(30)) this.at = await see(); for (let n = 0; n < 3 && !this.at; n++) { // a hint that stands open under the pointer can swallow the key: once more, but only when nothing moves any longer and the panel is still not there
      await this.aim([this.view[0] + n * 6, this.view[1]]); if (n) { await this.calm(undefined, 2000); if ((this.at = await see()) || (await see())) continue; } await this.s.tap(['n']); this.opened = true; for (const on = limit(2000); !this.at && on(); await this.s.nap(20)) this.at = await see(); } if (!this.at) throw new Unseen('I do not find the numbers beside the view.'); return this.at;
  }
  async tidy(): Promise<void> { if (!this.opened) return; this.opened = false; this.at = undefined; await this.aim(this.view); await this.s.tap(['n']); }

  /** A click that has to be seen to work. Blender loses one when the pointer has only just come from another part of its window; it lights the button up as soon as it knows of the pointer, so that is waited for. Once more only after a long time, and only while the place still looks the same. */
  private async press<T>(p: [number, number], seen: () => Promise<T | undefined>, /** at most */ ms: number, /** the first click went nowhere when nothing came for so long, and `idle` says that it still looks as before */ soon: number, idle: () => Promise<boolean>): Promise<T | undefined> {
    for (let n = 0; n < 4; n++) {
      const at: [number, number] = [p[0] + n * 2, p[1]]; await this.over(at); await this.s.click(...at); for (const on = limit(soon); on(); await this.s.nap(10)) { const v = await seen(); if (v !== undefined) return v; }
      if (!(await idle())) break;
    }
    for (const on = limit(ms); on(); await this.s.nap(30)) { const v = await seen(); if (v !== undefined) return v; } return undefined;
  }
  private margin(p: [number, number]): Rect { return cut({ w: this.w, h: this.h }, [p[0] - 12, p[1] - 6, 10, 12]); }
  /** The pointer goes there, and Blender knows it: the button lights up. While Blender is busy that takes a while, and a click or a key before it would go somewhere else. `ms`: then it is tried without. */
  private async over(p: [number, number], ms = 3000): Promise<void> {
    const u = this.under, near = !!u && Math.abs(u[0] - p[0]) < 24 && Math.abs(u[1] - p[1]) < 6; if (near) return this.aim(p, 10); const r = this.margin(p), before = await this.s.shot(r); await this.aim(p, 10);
    for (const on = limit(ms), t = Date.now(); on(); ) { if (changed(before, await this.s.shot(r), undefined, 6).share >= 0.4) return; await this.s.nap(8); if (Date.now() - t > 500) await this.aim([p[0] + (Math.floor((Date.now() - t) / 500) % 2), p[1]], 0); /* a very small move: the first one can be lost */ }
  }
  /** All numbers in one go: a click on the first field, then Tab goes from one to the next. */
  private async fill(b: Bit, all: boolean): Promise<void> {
    const f = await this.panelOpen(), box: Rect = [f.left + 2, f.place[1] - Math.round(f.high * 0.35), f.place[0] - f.left, Math.round(f.high * 0.7)];
    // While one writes in a field, its text is marked in blue. A field that is only pressed is dark too, but keys would still go past it.
    const open = await this.press(f.place, async () => (blue(await this.s.shot(box)) > 0.02 ? true : undefined), BUSY, 1500, async () => bright(await this.s.shot(box)) > 60);
    if (!open) throw new Unseen('The field for the place did not open.'); await this.s.tap(numbers(b, all));
    await this.check(b, f);
  }
  /** Do all nine fields hold what was typed? Figures that are known from before are read in the picture, all at once. Every other field is copied out with Ctrl+C, and its figures are learnt from that. */
  private async check(b: Bit, f: NonNullable<Builder['at']>): Promise<void> {
    const rows = ([['place', b.at], ['turn', b.turn], ['size', b.size]] as const).flatMap(([kind, v]) => v.map((n, i) => ({ y: Math.round(f[kind][1] + i * f.step), v: n, kind, text: written(n, kind) }))), box: Rect = cut({ w: this.w, h: this.h }, [f.left, f.place[1] - f.high, 2 * (f.place[0] - f.left), f.size[1] + 2 * f.step + 2 * f.high - f.place[1]]), at = (y: number): Rect => [0, y - box[1] - Math.round(f.high / 2), box[2], f.high];
    let left = rows, p!: Pic; await this.aim(this.view, 0); for (const on = limit(700, 1); left.some((r) => this.digits.knows(r.text)) && on(); await this.s.nap(15)) { p = await this.s.shot(box); left = left.filter((r) => !this.digits.is(p, at(r.y), r.text)); } if (!left.length) return;
    for (let round = 0; left.length; round++) {
      const now = round ? left : left.filter((r, i) => left.findIndex((q) => q.text === r.text) === i); // the same number once; the others are then compared with it in the picture
      for (const r of now) { let got = NaN; for (let n = 0; n < 3; n++) { await this.over([f.place[0] + n * 3, r.y], 700); got = length(await this.s.copied(), r.kind); if (Math.abs(got - r.v) < 0.003) break; if (n) await this.s.nap(200); } if (!(Math.abs(got - r.v) < 0.003)) throw new Unseen(`Blender shows another ${r.kind} than the one I typed.`, true); }
      left = left.filter((r) => !now.includes(r)); await this.aim(this.view, 0); p = (await this.steady(box)) ?? (await this.s.shot(box)); for (const r of now) this.digits.learn(p, at(r.y), r.text); left = left.filter((r) => !this.digits.is(p, at(r.y), r.text));
    }
  }
  /** Two pictures in a row are the same. */ private async steady(r: Rect): Promise<Pic | undefined> { let a = await this.s.shot(r); for (const on = limit(1500); on(); ) { await this.s.nap(40); const b = await this.s.shot(r); if (changed(a, b, undefined, 40).n < 4) return b; a = b; } return undefined; }
  /** The figures of this Blender, as they were learnt. */ private get digits(): Digits { let d = LEARNT.get(this.memory); if (!d) LEARNT.set(this.memory, (d = new Digits())); return d; }
  /** The right side of the window, without the signs at its left edge. */ private get side(): Rect { const x = this.tab ? this.tab[0] + Math.round(14 * this.scale) : Math.round(this.w * 0.82); return cut({ w: this.w, h: this.h }, [x, this.h * 0.2, this.w - x - 4, this.h * 0.76]); }
  private tab?: [number, number];
  /** A new material with this colour, on the page of materials: the button New, the bright field, the window with the colour wheel, its field for the six letters. */
  private async dye(hex?: string): Promise<void> {
    const u = this.scale, find = async (what: (p: Pic) => Rect | undefined): Promise<[number, number] | undefined> => { const r = this.side, b = what(await this.s.shot(r)); return b && [r[0] + Math.round(b[0] + b[2] / 2), r[1] + Math.round(b[1] + b[3] / 2)]; };
    const fresh = (p: Pic): Rect | undefined => bar(p, (v, w) => Math.abs(v - w) < 16 && v > 66 && v < 130, Math.round(this.w * 0.07), Math.round(13 * u)), old = (p: Pic): Rect | undefined => swatch(p, u); let at: { new?: [number, number]; old?: [number, number] } | undefined;
    const see = async (): Promise<typeof at> => { const f = this.bare ? undefined : await find(old); if (f) return { old: f }; const n = await find(fresh); return n && { new: n }; };
    if (!this.tab) { for (const on = limit(2000); !this.tab && on(); await this.s.nap(30)) this.tab = material(await this.s.shot(), u); if (!this.tab) throw new Unseen('I do not find the page for materials on the right side.'); at = await this.press(this.tab, see, 20_000, 3000, async () => true); } else for (const on = limit(5000); !at && on(); await this.s.nap(12)) at = await see();
    if (!at) throw new Unseen('I do not find the button for a new material.'); const f = at.old ?? (await this.press(at.new!, () => find(old), 60_000, 6000, async () => !!(await find(fresh)))); this.bare = false; this.made = !at.old; if (!f) throw new Unseen('The new material did not come.', true); this.dyed = f; if (!hex) return;
    // Over a coloured field Ctrl+V takes a colour, without any small window. So the pointer must really stand on it: it was found just now, and it lights up.
    const [r, g, b] = linear(hex), want = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    for (let n = 0; n < 3; n++) { await this.over([f[0] + n * 2, f[1]], 350); await this.s.dip(`[${r}, ${g}, ${b}, 1.0]`); for (const on = limit(n ? 3000 : 900); on(); await this.s.nap(12)) { const got = colour(await this.s.shot([f[0] - 12, f[1] - 3, 5, 5]), 2, 2); if (want.every((v, i) => Math.abs(v - got[i]!) <= 18)) return; } }
    throw new Unseen('I set the colour, but Blender’s panel shows another one.', true);
  }
  private made = false; private dyed?: [number, number]; /** a new thing has no material yet. A coloured field that shows now still belongs to the thing before it: Blender has not drawn the page anew */ private bare = false;
  /** Metal and rough: the two numbers right under the colour, in both versions at the same distance. */
  private async finish(kind: Skin): Promise<void> { if (this.stage < 3) await this.dye(); const [metal, rough] = skin(kind), u = this.scale, f = this.dyed!; if (metal || this.stage === 0) await this.number([f[0], f[1] + Math.round(26 * u)], metal, 'Metallic'); await this.number([f[0], f[1] + Math.round(52 * u)], rough, 'Roughness'); }
  private async number(p: [number, number], v: number, name: string): Promise<void> {
    const r: Rect = [p[0] - 24, p[1] - 6, 48, 12]; for (let n = 0; n < 3; n++) {
      await this.over([p[0] + n * 2, p[1]], 700); if ((n || !this.made) && Math.abs(length(await this.s.copied()) - v) < 0.002) return; const before = await this.s.shot(r); await this.s.dip(String(v));
      // The next copy puts something else on the clipboard, so first Blender must have taken this number: the field shows another one.
      for (const on = limit(BUSY); on() && changed(before, await this.s.shot(r), undefined, 40).n < 4; ) await this.s.nap(12);
    } if (!(Math.abs(length(await this.s.copied()) - v) < 0.002)) throw new Unseen(`I set ${name}, but Blender shows another number.`, true);
  }
}
const bright = (p: Pic): number => { let n = 0; for (const v of p.d) n += v; return n / p.d.length; };
/** How much of it is marked in blue. */ const blue = (p: Pic): number => { let n = 0; for (let i = 0; i < p.d.length; i += 3) if (p.d[i + 2]! - p.d[i]! > 35) n++; return (n * 3) / p.d.length; };
const plainly = (b: Bit): boolean => [...b.at, ...b.turn].every((v) => !v) && b.size.every((v) => v === 1);
/** The field with the colour of a material: the first bar in one bright or strong colour, about as long and as high as such a field is. Blender's own blue (the marked line, a slider, a button) is not one. */
export function swatch(p: Pic, u: number): Rect | undefined {
  const high = Math.round(12 * u), wide = Math.round(30 * u), like = (a: number[], b: number[]): boolean => a.every((v, i) => Math.abs(v - b[i]!) < 14), own = (c: number[]): boolean => like(c, [71, 114, 179]) || like(c, [86, 128, 194]) || like(c, [98, 140, 206]);
  for (let y = 0; y + high <= p.h; y += 3) for (let x = 0; x + wide < p.w; ) { const c = colour(p, x, y); let e = x + 1; while (e < p.w && like(colour(p, e, y), c)) e++; const strong = Math.max(...c) - Math.min(...c) > 40 || Math.min(...c) > 205; if (strong && !own(c) && e - x >= wide) { let a = y, b = y; const m = x + 5 /* near its left end: the pointer may stand in the middle */; while (a > 0 && like(colour(p, m, a - 1), c)) a--; while (b < p.h - 1 && like(colour(p, m, b + 1), c)) b++; const beside = (q: number): boolean => { for (let k = a + 3; k < b - 2; k++) { const c = colour(p, Math.max(0, Math.min(p.w - 1, q)), k); if (Math.max(...c) - Math.min(...c) > 14 || Math.max(...c) > 120) return false; } return true; }; /* plain grey on both sides: not a piece of a marked line in a list */ if (b - a + 1 >= high && b - a + 1 <= high * 2.5 && beside(x - 4) && beside(e + 3)) return [x, a, e - x, b - a + 1]; } x = e; }
  return undefined;
}
const lum = (p: Pic, x: number, y: number): number => { const [r, g, b] = colour(p, x, y); return (r + g + b) / 3; };
/** The first even bar from the top, at least so wide and so high. `ok`: how bright a dot is, and the first one of the run. */
export function bar(p: Pic, ok: (v: number, first: number) => boolean, wide: number, high: number): Rect | undefined {
  const row = (y: number): [number, number] | undefined => { let from = -1, first = 0; for (let x = 0; x <= p.w; x++) { const [r, g, b] = x < p.w ? colour(p, x, y) : [0, 0, 0], v = (r + g + b) / 3, even = x < p.w && Math.max(r, g, b) - Math.min(r, g, b) < 14; if (from >= 0 && !(even && ok(v, first))) { if (x - from >= wide) return [from, x - from]; from = -1; } if (from < 0 && even && ok(v, v)) { from = x; first = v; } } return undefined; };
  for (let y = 0; y + high <= p.h; y++) { const t = row(y); if (!t || !row(y + 1)) continue; /* the upper edge is free of letters; down its left edge it must go on */ const x = t[0] + 3, v0 = lum(p, x, y); let k = y; while (k + 1 < p.h && Math.abs(lum(p, x, k + 1) - v0) < 16) k++; if (k - y + 1 >= high && k - y + 1 < high * 2.5) return [t[0], y, t[1], k - y + 1]; y = k; } return undefined;
}
/** Where the numbers stand: in one column three fields, three fields, a menu, three fields and three more, all of one height. Found by that pattern alone, so it works for every theme and size. */
export function fields(p: Pic): { x: number; left: number; place: number; turn: number; size: number; high: number; step: number } | undefined {
  for (let x = p.w - 6; x > 20; x -= 5) {
    const runs: { y: number; h: number; v: number }[] = []; let from = 0; for (let y = 1; y <= p.h; y++) if (y === p.h || Math.abs(lum(p, x, y) - lum(p, x, from)) > 7) { if (y - from >= 12) runs.push({ y: from, h: y - from, v: lum(p, x, from) }); from = y; }
    for (let i = 0; i + 8 < runs.length; i++) {
      const three = (k: number): boolean => { const [a, b, c] = [runs[k], runs[k + 1], runs[k + 2]]; return !!a && !!b && !!c && Math.abs(a.v - b.v) < 5 && Math.abs(b.v - c.v) < 5 && b.y - a.y - a.h <= 3 && c.y - b.y - b.h <= 3 && Math.abs(a.h - b.h) <= 3 && Math.abs(c.h - b.h) <= 3; }, r0 = runs[i]!; if (!three(i)) continue;
      const rot = runs.findIndex((q, k) => k > i + 2 && Math.abs(q.v - r0.v) < 5 && three(k)); if (rot < 0) continue; const siz = runs.findIndex((q, k) => k > rot + 2 && Math.abs(q.v - r0.v) < 5 && three(k)); if (siz < 0) continue; const h = r0.h, d1 = runs[rot]!.y - r0.y, d2 = runs[siz]!.y - runs[rot]!.y; if (d1 < 3.5 * h || d1 > 6.5 * h || d2 < d1 || d2 > 8 * h) continue;
      // How wide the field is, on its upper edge, where no letters are.
      const e = r0.y + 2, v = lum(p, x, e); let l = x, r = x; while (l > 0 && Math.abs(lum(p, l - 1, e) - v) < 7) l--; while (r < p.w - 1 && Math.abs(lum(p, r + 1, e) - v) < 7) r++; if (r - l < 3 * h) continue; return { x: Math.round((l + r) / 2), left: l, place: Math.round(r0.y + h / 2), turn: Math.round(runs[rot]!.y + h / 2), size: Math.round(runs[siz]!.y + h / 2), high: h, step: (runs[i + 2]!.y - r0.y) / 2 };
    }
  }
  return undefined;
}

