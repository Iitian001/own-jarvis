/**
 * Blender draws its whole window itself: Windows sees one empty area with a title. So these are the eyes for it: they look at the dots of a picture of that window.
 * Nothing here guesses letters. Jarvis types a name into Blender's own search, and the typed word itself is the pattern the result has to match. So it works for any size, theme and Blender version, and in the letters of that Blender.
 */
import type { Pic } from './jpeg.ts';
export type Rect = [x: number, y: number, w: number, h: number];
/** How bright each dot is, for a piece of the picture. x and y say where the piece lies in the picture. */
export type Grey = { x: number; y: number; w: number; h: number; d: Float32Array };
/** A written word as a pattern: how far each dot stands out from the ground. */
export type Word = { w: number; h: number; d: Float32Array };
export type Hit = { x: number; y: number; w: number; h: number; /** 1 = the same dots */ score: number; /** the worst piece of it: two names that differ in one letter differ only here */ weak: number };

export const cut = (p: { w: number; h: number }, [x, y, w, h]: Rect): Rect => { const a = Math.max(0, Math.round(x)), b = Math.max(0, Math.round(y)); return [a, b, Math.max(0, Math.min(p.w, Math.round(x + w)) - a), Math.max(0, Math.min(p.h, Math.round(y + h)) - b)]; };
export function grey(p: Pic, r: Rect = [0, 0, p.w, p.h]): Grey {
  const [x, y, w, h] = cut(p, r), d = new Float32Array(w * h);
  for (let j = 0, o = 0; j < h; j++) for (let i = 0, s = ((y + j) * p.w + x) * 3; i < w; i++, s += 3, o++) d[o] = p.d[s]! * 0.3 + p.d[s + 1]! * 0.59 + p.d[s + 2]! * 0.11;
  return { x, y, w, h, d };
}
export const colour = (p: Pic, x: number, y: number): [number, number, number] => { const i = (Math.round(y) * p.w + Math.round(x)) * 3; return [p.d[i] ?? 0, p.d[i + 1] ?? 0, p.d[i + 2] ?? 0]; };
/** The brightness most of the dots have: the ground the letters stand on. */
export function ground(g: Grey): number { const n = new Uint32Array(256); for (const v of g.d) n[v | 0]!++; let best = 0; for (let i = 0; i < 256; i++) if (n[i]! > n[best]!) best = i; return best; }

/** What is different between two pictures of the same place: how many dots, and the box around them. */
export function changed(a: Pic, b: Pic, r?: Rect, tol = 30): { n: number; share: number; box?: Rect } {
  if (a.w !== b.w || a.h !== b.h) return { n: a.w * a.h, share: 1, box: [0, 0, b.w, b.h] };
  const [x, y, w, h] = cut(a, r ?? [0, 0, a.w, a.h]); let n = 0, l = x + w, t = y + h, R = x, B = y;
  for (let j = y; j < y + h; j++) for (let i = x, s = (j * a.w + x) * 3; i < x + w; i++, s += 3) if (Math.abs(a.d[s]! - b.d[s]!) + Math.abs(a.d[s + 1]! - b.d[s + 1]!) + Math.abs(a.d[s + 2]! - b.d[s + 2]!) > tol) { n++; if (i < l) l = i; if (i >= R) R = i + 1; if (j < t) t = j; if (j >= B) B = j + 1; }
  return { n, share: n / Math.max(1, w * h), ...(n ? { box: [l, t, R - l, B - t] as Rect } : {}) };
}
/** Everything that differs between two pictures, from top to bottom, as boxes with quiet lines between them. */
export function changes(a: Pic, b: Pic, tol = 60): Rect[] {
  const w = Math.min(a.w, b.w), h = Math.min(a.h, b.h), out: Rect[] = []; let l = w, r = 0, t = -1, end = 0;
  for (let j = 0; j <= h; j++) {
    let f = -1, e = 0; if (j < h) for (let i = 0, p = j * a.w * 3, q = j * b.w * 3; i < w; i++, p += 3, q += 3) if (Math.abs(a.d[p]! - b.d[q]!) + Math.abs(a.d[p + 1]! - b.d[q + 1]!) + Math.abs(a.d[p + 2]! - b.d[q + 2]!) > tol) { if (f < 0) f = i; e = i + 1; }
    if (f >= 0) { if (t < 0) t = j; end = j + 1; l = Math.min(l, f); r = Math.max(r, e); } else if (t >= 0 && (j - end > 3 || j === h)) { out.push([l, t, r - l, end - t]); t = -1; l = w; r = 0; }
  }
  return out;
}
/** A list or window that opened between two pictures: rows and columns of which most dots are new. */
export function opened(a: Pic, b: Pic): Rect | undefined {
  if (a.w !== b.w || a.h !== b.h) return undefined; const { w, h } = b, on = new Uint8Array(w * h), rows = new Uint32Array(h), cols = new Uint32Array(w);
  for (let i = 0, s = 0; i < w * h; i++, s += 3) if (Math.abs(a.d[s]! - b.d[s]!) + Math.abs(a.d[s + 1]! - b.d[s + 1]!) + Math.abs(a.d[s + 2]! - b.d[s + 2]!) > 24) { on[i] = 1; rows[(i / w) | 0]!++; }
  const run = (c: Uint32Array, least: number, slack: number): [number, number] | undefined => { let best: [number, number] | undefined, from = -1, last = -1; for (let i = 0; i <= c.length; i++) { if (i < c.length && c[i]! >= least) { if (from < 0) from = i; last = i; } else if (from >= 0 && (i === c.length || i - last > slack)) { if (!best || last - from > best[1] - best[0]) best = [from, last]; from = -1; } } return best; };
  const y = run(rows, w * 0.12, Math.max(6, h * 0.05)); /* the marked line in it can have the very colour of the 3D view behind it */ if (!y) return undefined; for (let j = y[0]; j <= y[1]; j++) for (let i = 0; i < w; i++) cols[i]! += on[j * w + i]!;
  const x = run(cols, (y[1] - y[0]) * 0.5, 4); if (!x || x[1] - x[0] < 30) return undefined;
  // Now that its left and right are known: only rows that are new almost all the way between them.
  const full = (j: number): boolean => { let n = 0; for (let i = x[0]; i <= x[1]; i++) n += on[j * w + i]!; return n > (x[1] - x[0]) * 0.7; }; let [t, e] = y; while (t < e && !(full(t) && full(t + 1))) t++; while (e > t && !(full(e) && full(e - 1))) e--;
  return e - t > 10 ? [x[0], t, x[1] - x[0] + 1, e - t + 1] : undefined;
}

/** The lines of writing in a piece: from which row to which, counted inside the piece. */
export function lines(g: Grey, o: { from?: number; to?: number; strong?: number } = {}): [number, number][] {
  const out: [number, number][] = [], a = o.from ?? 0, b = o.to ?? g.w; let from = -1;
  for (let y = 0; y <= g.h; y++) { let has = false; if (y < g.h) { const row = g.d.subarray(y * g.w + a, y * g.w + b), n = new Uint32Array(256); for (const v of row) n[v | 0]!++; let base = 0; for (let i = 0; i < 256; i++) if (n[i]! > n[base]!) base = i; let k = 0; for (const v of row) if (Math.abs(v - base) > (o.strong ?? 60)) k++; has = k > 1 && k < row.length * 0.6; } if (has) { if (from < 0) from = y; } else if (from >= 0) { if (y - from > 3) out.push([from, y]); from = -1; } }
  return out;
}
/** The groups of dots in one line, from left to right, as columns. */
export function groups(g: Grey, [t, b]: [number, number], strong = 45): [number, number][] {
  const row = grab(g, 0, t, g.w, b - t), base = ground(row), out: [number, number][] = []; let from = -1;
  for (let x = 0; x <= g.w; x++) { let has = false; if (x < g.w) for (let y = 0; y < row.h; y++) if (Math.abs(row.d[y * row.w + x]! - base) > strong) { has = true; break; } if (has) { if (from < 0) from = x; } else if (from >= 0) { out.push([from, x]); from = -1; } }
  return out;
}
/** Cuts the groups at the `n - 1` widest gaps. undefined: there are not that many. */
export function pieces(l: [number, number][], n: number): [number, number][] | undefined {
  if (l.length < n) return undefined; const gaps = l.slice(1).map((x, i) => ({ i, w: x[0] - l[i]![1] })).sort((a, b) => b.w - a.w).slice(0, n - 1).map((x) => x.i).sort((a, b) => a - b), out: [number, number][] = []; let at = 0;
  for (const i of [...gaps, l.length - 1]) { out.push([l[at]![0], l[i]![1]]); at = i + 1; } return out;
}
export const grab = (g: Grey, x: number, y: number, w: number, h: number): Grey => { const d = new Float32Array(w * h); for (let j = 0; j < h; j++) d.set(g.d.subarray((y + j) * g.w + x, (y + j) * g.w + x + w), j * w); return { x: g.x + x, y: g.y + y, w, h, d }; };
/** Takes a word out of the picture. Rows above and below without a dot of it are left away. */
export function word(g: Grey, x: number, y: number, w: number, h: number): Word { const p = grab(g, x, y, w, h), base = ground(p); let t = 0, b = h; const has = (j: number): boolean => { for (let i = 0; i < w; i++) if (Math.abs(p.d[j * w + i]! - base) > 45) return true; return false; }; while (t < b - 1 && !has(t)) t++; while (b > t + 1 && !has(b - 1)) b--; const d = new Float32Array(w * (b - t)); for (let i = 0; i < d.length; i++) d[i] = Math.abs(p.d[t * w + i]! - base); return { w, h: b - t, d }; }

/** How alike the word and the dots at this place are, -1 to 1, for the columns from `a` to `b` of the word. The brightness does not matter: grey letters are the same letters. */
function like(k: Word, g: Grey, x: number, y: number, a: number, b: number, sign: number): number {
  let n = 0, sa = 0, sb = 0, aa = 0, bb = 0, ab = 0; for (let j = 0; j < k.h; j++) for (let i = a, p = j * k.w + a, q = (y + j) * g.w + x + a; i < b; i++, p++, q++) { const u = k.d[p]!, v = g.d[q]! * sign; n++; sa += u; sb += v; aa += u * u; bb += v * v; ab += u * v; }
  const va = aa - (sa * sa) / n, vb = bb - (sb * sb) / n; if (va < n * 6 && vb < n * 40) return 1; /* the gap between two words: both are empty but for the noise of the picture */ return va < 1 || vb < 1 ? 0 : (ab - (sa * sb) / n) / Math.sqrt(va * vb);
}
/** Looks for a word in a piece of the picture. Only places where all of it fits well enough count, best first. */
export function find(k: Word, g: Grey, o: { score?: number; weak?: number; dark?: boolean } = {}): Hit[] {
  const out: Hit[] = [], sign = o.dark ? -1 : 1, piece = Math.max(5, Math.round(k.h * 0.7)); if (k.w > g.w || k.h > g.h) return out;
  // A quick look at a few dots first: a bright one of the word must be brighter than a dark one.
  const on: number[] = [], off: number[] = []; let top = 0; for (const v of k.d) top = Math.max(top, v); for (let i = 0; i < k.d.length; i++) (k.d[i]! > top * 0.85 ? on : k.d[i]! < top * 0.06 ? off : []).push(i); const some = (l: number[], n: number): number[] => l.length <= n ? l : Array.from({ length: n }, (_, i) => l[Math.floor(((i + 0.5) * l.length) / n)]!), A = some(on, 10), B = some(off, 10), at = (l: number[]) => l.map((i) => ((i / k.w) | 0) * g.w + (i % k.w)), pa = at(A), pb = at(B);
  for (let y = 0; y + k.h <= g.h; y++) for (let x = 0; x + k.w <= g.w; x++) {
    const z = y * g.w + x; let s = 0, t = 0; for (const i of pa) s += g.d[z + i]!; for (const i of pb) t += g.d[z + i]!; if ((s / Math.max(1, pa.length) - t / Math.max(1, pb.length)) * sign < 14) continue;
    const score = like(k, g, x, y, 0, k.w, sign); if (score < (o.score ?? 0.8)) continue; let weak = 1; for (let a = 0; a < k.w; a += piece) { const e = Math.min(k.w, a + piece); weak = Math.min(weak, like(k, g, x, y, Math.max(0, e - piece), e, sign)); } if (weak < (o.weak ?? 0.6)) continue;
    out.push({ x: g.x + x, y: g.y + y, w: k.w, h: k.h, score, weak });
  }
  out.sort((a, b) => b.score - a.score); const keep: Hit[] = []; for (const h of out) if (!keep.some((q) => Math.abs(q.x - h.x) < k.w / 2 && Math.abs(q.y - h.y) < k.h)) keep.push(h); return keep;
}

/** What stands in Blender's search window: the words typed at the top as patterns, and whether the marked entry says exactly them. */
export type Found = { /** the pattern of each part of the path */ parts: Word[]; /** the entry that Enter would take is the one that was meant */ right: boolean; why: string; /** the name stands so many lines further down */ down?: number; /** the middle of that entry */ at?: [number, number]; score?: number; weak?: number };
/** `path`: the parts of the entry as they were typed, "Object", "Transform", "Move". `g`: the search window. */
export function entry(p: Pic, box: Rect, path: string[]): Found {
  const no = (why: string, parts: Word[] = []): Found => ({ parts, right: false, why }), g = grey(p, box), rows = lines(g, { from: 6, to: g.w - 6 }); if (!rows.length) return no('nothing is written in the search window');
  // The caret is the only coloured thing in the field. It is painted over with the ground.
  const [t, b] = rows[0]!, base = ground(grab(g, 0, t, g.w, b - t)); for (let y = Math.max(0, t - 3); y < Math.min(g.h, b + 3); y++) for (let x = 0; x < g.w; x++) { const [R, G, B] = colour(p, g.x + x, g.y + y); if (Math.max(R, G, B) - Math.min(R, G, B) > 34) g.d[y * g.w + x] = base; }
  const count = path.flatMap((s) => s.split(' ')), l = pieces(groups(g, [t, b]).filter(([a, e]) => a > 5 && e < g.w - 5), count.length + 1); if (!l) return no('the typed name is not all there'); const words = l.slice(1), parts: Word[] = [], spans: [number, number][] = []; let i = 0;
  for (const s of path) { const n = s.split(' ').length, a = words[i]![0], e = words[i + n - 1]![1]; i += n; spans.push([a, e]); parts.push(word(g, a, t, e - a, b - t)); }
  const dark = base > 140, high = Math.max(...parts.map((x) => x.h)), list = rows.slice(1).filter((r) => r[1] - r[0] >= high * 0.5).slice(0, 6); if (!list.length) return no('there is no such entry', parts);
  /** Does this line say the name, all of it and nothing more? */
  const says = ([p0, p1]: [number, number]): Hit[] | string => {
    const y0 = Math.max(b + 1, p0 - Math.round(high * 0.6)), y1 = Math.min(g.h, p1 + Math.round(high * 0.6)), row = grab(g, 0, y0, g.w, y1 - y0); let from = 0; const at: Hit[] = [];
    for (const [n, k] of parts.entries()) { const rest = grab(row, from, 0, row.w - from, row.h), h = find(k, rest, { dark, score: 0.72, weak: 0.5 }).sort((a, c) => a.x - c.x)[0]; if (!h) return `the entry does not say "${path[n]}"`; at.push(h); from = h.x - row.x + h.w; }
    // After the name there must be nothing for a while: "Move" is not "Move Texture Space". The shortcut stands far away at the right end.
    const last = at.at(-1)!, end = last.x - row.x + last.w, gap = Math.round(high * 1.1), sub = grab(row, end + 1, 0, Math.min(gap, row.w - end - 1), row.h), floor = ground(row); let dots = 0; for (const v of sub.d) if (Math.abs(v - floor) > 60) dots++; if (dots > 1) return 'the entry says more than that';
    if (at[0]!.x - g.x > high * 2.2) return 'the entry begins with something else'; return at;
  };
  // The line Enter would take has another ground than the others.
  const floors = list.map(([p0, p1]) => ground(grab(g, 0, p0, g.w, p1 - p0))), under = ground(grab(g, 0, Math.min(g.h - 3, list[0]![1] + Math.round(high * 0.6) + 2), g.w, 1)), lone = list.length < 3 ? -1 : floors.findIndex((f, i) => floors.every((q, j) => j === i || Math.abs(q - f) >= 6)), on = lone >= 0 ? lone : Math.abs(floors[0]! - under) >= 6 ? 0 : -1; if (on < 0) return no('the entry is not marked', parts);
  const at = says(list[on]!); if (typeof at === 'string') { const i = list.findIndex((r, i) => i > on && typeof says(r) !== 'string'); return { ...no(at, parts), ...(i > 0 ? { down: i - on } : {}) }; } const last = at.at(-1)!;
  return { parts, right: true, why: '', at: [Math.round(last.x + last.w / 2), Math.round(last.y + last.h / 2)], score: Math.min(...at.map((h) => h.score)), weak: Math.min(...at.map((h) => h.weak)) };
}
