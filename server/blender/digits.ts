/**
 * Reads the numbers in Blender's fields from the picture, so that not every one has to be copied out of its field.
 * It learns the figures from fields whose number Blender itself has copied out before, in the letters of this very window. It never says what a field shows: it only says "this is surely the expected number", or it does not know, and then the field is copied as before.
 */
import { grey, ground, type Grey, type Rect } from './eyes.ts';
import type { Pic } from './jpeg.ts';

/** One figure: how strongly each dot of the line stands out, for the full height of the field. */ type Sign = { w: number; h: number; d: Float32Array };
/** How Blender writes a number: places with their unit, sizes with three places. */
export const written = (v: number, kind: 'place' | 'turn' | 'size'): string => { const t = kind === 'size' ? v.toFixed(3) : String(+v.toFixed(3)); return `${t === '-0' ? '0' : t}${kind === 'place' ? 'm' : kind === 'turn' ? '°' : ''}`; };

/** The figures at the right end of a field, from left to right. The name of the field ("X") at its left end is left away. */
export function signs(p: Pic, r: Rect, strong = 40): Sign[] {
  const g: Grey = grey(p, r), base = ground(g), from = Math.round(g.w * 0.2), on = (x: number): boolean => { for (let y = 2; y < g.h - 2; y++) if (Math.abs(g.d[y * g.w + x]! - base) > strong) return true; return false; };
  const out: Sign[] = []; let a = -1; for (let x = from; x <= g.w - 3; x++) { const has = x < g.w - 3 && on(x); if (has) { if (a < 0) a = x; } else if (a >= 0) { const w = x - a, d = new Float32Array(w * g.h); for (let y = 0; y < g.h; y++) for (let i = 0; i < w; i++) d[y * w + i] = Math.abs(g.d[y * g.w + a + i]! - base); out.push({ w, h: g.h, d }); a = -1; } } return out;
}
/** 1 = the same dots, for the best of a few small shifts. */
export function alike(a: Sign, b: Sign): number {
  if (Math.abs(a.w - b.w) > 1 || a.h !== b.h) return 0; let best = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { let ab = 0, aa = 0, bb = 0; for (let y = 1; y < a.h - 1; y++) for (let x = -1; x <= Math.max(a.w, b.w); x++) { const u = x >= 0 && x < a.w ? a.d[y * a.w + x]! : 0, X = x + dx, Y = y + dy, v = X >= 0 && X < b.w ? b.d[Y * b.w + X]! : 0; ab += u * v; aa += u * u; bb += v * v; } if (aa && bb) best = Math.max(best, ab / Math.sqrt(aa * bb)); } return best;
}
/** Two figures can touch (2 and 4): then only their stronger dots count. */
const read = (p: Pic, r: Rect, n: number): Sign[] | undefined => { for (const strong of [40, 65, 90, 115]) { const s = signs(p, r, strong); if (s.length === n) return s; } return undefined; };
/** Measured in Blender 4.0 and 5.2: the same figure again reaches 0.99 and more, two different ones at most 0.88 (3 and 5). */ const SURE = 0.965, OTHER = 0.93;
export class Digits {
  private known = new Map<string, Sign[]>(); knows(text: string): boolean { return [...text].every((c) => this.known.has(c)); }
  /** Blender itself said that this field holds this number, and the picture was taken after that. A figure that looks like another one that is known is not believed. */
  learn(p: Pic, r: Rect, text: string): boolean {
    const s = read(p, r, text.length); if (!s || [...text].some((c, i) => [...this.known].some(([o, l]) => o !== c && l.some((q) => alike(q, s[i]!) > OTHER)))) return false;
    for (const [i, c] of [...text].entries()) { const l = this.known.get(c) ?? []; if (!l.some((q) => alike(q, s[i]!) > 0.99)) { l.push(s[i]!); if (l.length > 8) l.shift(); } this.known.set(c, l); } return true;
  }
  /** Surely this text: every figure is one that was learnt for it, and none looks like another one. */
  is(p: Pic, r: Rect, text: string): boolean {
    const s = read(p, r, text.length); return !!s && [...text].every((c, i) => (this.known.get(c) ?? []).some((q) => alike(q, s[i]!) >= SURE) && ![...this.known].some(([o, l]) => o !== c && l.some((q) => alike(q, s[i]!) > OTHER)));
  }
}
