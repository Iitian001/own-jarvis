/** The last hand on a painting: it is compared with the picture it was made from, and small strokes go where the two differ most, above all in a face. Nothing is made up here and no model is asked.
 * Small ovals, and forms of four to six corners that may be long and very thin: a mouse can make both finely in Paint. Clicks that follow each other never come so near to each other that Paint takes them for a double click. */
import { byColour } from './order.ts';
import { num, rows, type Pixels } from './picture.ts';
import { dice, type P, type Shape } from './scene.ts';

type Care = [number, number, number, number];
/** Work goes on at half the size of the sheet: finer than that nobody sees, and it is four times as quick. */ const HALF = 2;
/** What a stroke has to gain so that it is worth painting: in the middle of a face about twenty points of the small picture by five steps of a colour. */ const SEEN = 20 * 5 ** 2 * 3.6;
const SHORT = 15; // sheet points between two clicks that follow each other
const hex = (c: ArrayLike<number>): string => `#${[0, 1, 2].map((i) => Math.max(0, Math.min(255, Math.round(c[i]!))).toString(16).padStart(2, '0')).join('')}`;

const scaled = (s: Shape, k: number): Shape => (s.k === 'poly' ? { ...s, p: s.p.map(([x, y]): P => [x * k, y * k]) } : { ...s, at: s.at.map((v) => v * k) as [number, number, number, number] });
/** These shapes as a picture, on white or on what is there. */
export function render(shapes: Shape[], w: number, h: number, k = 1, on?: Pixels): Pixels {
  const out: Pixels = { w, h, data: on ? on.data.slice() : new Uint8Array(w * h * 3).fill(255) }; for (const s of shapes) { const c = num(s.c); rows(scaled(s, k), w, h, (o, n) => { for (let i = o * 3, e = i + n * 3; i < e; i += 3) { out.data[i] = c[0]; out.data[i + 1] = c[1]; out.data[i + 2] = c[2]; } }); } return out;
}
/** Another size: the mean of what falls into each point. */
export function resized(p: Pixels, w: number, h: number): Pixels {
  if (p.w < w && p.h < h) { const out = new Uint8Array(w * h * 3); for (let y = 0, i = 0; y < h; y++) { const v = Math.max(0, Math.min(p.h - 1.001, ((y + .5) * p.h) / h - .5)), y0 = v | 0, fy = v - y0; for (let x = 0; x < w; x++) { const u = Math.max(0, Math.min(p.w - 1.001, ((x + .5) * p.w) / w - .5)), x0 = u | 0, fx = u - x0, a = (y0 * p.w + x0) * 3, b = a + p.w * 3; for (let c = 0; c < 3; c++) out[i++] = (p.data[a + c]! * (1 - fx) + p.data[a + 3 + c]! * fx) * (1 - fy) + (p.data[b + c]! * (1 - fx) + p.data[b + 3 + c]! * fx) * fy; } } return { w, h, data: out }; }
  const out = new Uint8Array(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const x0 = Math.floor((x * p.w) / w), x1 = Math.max(x0 + 1, Math.floor(((x + 1) * p.w) / w)), y0 = Math.floor((y * p.h) / h), y1 = Math.max(y0 + 1, Math.floor(((y + 1) * p.h) / h)); let r = 0, g = 0, b = 0, n = 0; for (let v = y0; v < Math.min(p.h, y1); v++) for (let u = x0; u < Math.min(p.w, x1); u++) { const o = (v * p.w + u) * 3; r += p.data[o]!; g += p.data[o + 1]!; b += p.data[o + 2]!; n++; } const o = (y * w + x) * 3; out[o] = r / n; out[o + 1] = g / n; out[o + 2] = b / n; } return { w, h, data: out };
}
/** The few colours that this part of the picture needs most, the same ones each time. */
export function tones(p: Pixels, weigh: Float32Array, many: number, r: () => number): number[][] {
  const some: number[] = [], total = weigh.reduce((a, b) => a + b, 0), step = total / 6000; let run = step * r(); for (let i = 0; i < weigh.length; i++) { run += weigh[i]!; while (run >= step) { some.push(i * 3); run -= step; } }
  const d = p.data, off = (i: number, c: number[]): number => (d[i]! - c[0]!) ** 2 + 1.6 * (d[i + 1]! - c[1]!) ** 2 + (d[i + 2]! - c[2]!) ** 2, c: number[][] = [[...d.subarray(some[0]!, some[0]! + 3)]], near = new Float64Array(some.length).fill(Infinity);
  while (c.length < many) { let sum = 0; for (const [j, i] of some.entries()) sum += near[j] = Math.min(near[j]!, off(i, c.at(-1)!)); if (sum < some.length * 12) break; let want = sum * r(), at = 0; for (; at < some.length - 1 && (want -= near[at]!) > 0; at++); c.push([...d.subarray(some[at]!, some[at]! + 3)]); }
  for (let n = 0; n < 10; n++) { const s = c.map(() => [0, 0, 0, 0]); for (const i of some) { let b = 0, m = Infinity; for (const [j, q] of c.entries()) { const v = off(i, q); if (v < m) { m = v; b = j; } } const t = s[b]!; t[0]! += d[i]!; t[1]! += d[i + 1]!; t[2]! += d[i + 2]!; t[3]!++; } for (const [j, t] of s.entries()) if (t[3]) c[j] = [t[0]! / t[3], t[1]! / t[3], t[2]! / t[3]]; }
  return c;
}
/** A stroke that is tried, in points of the small picture: the corners of a form, or the middle and half the size of an oval. */ type Try = P[] | [number, number, number, number];
const isOval = (t: Try): t is [number, number, number, number] => typeof t[0] === 'number';

export type Touch = { /** what it shall look like */ like: Pixels; /** what it looks like now */ now: Pixels; /** left out: as many as it takes until one more is no longer seen */ most?: number; colours: number; /** colours that are mixed already */ have?: string[]; /** where it matters most */ care?: Care[]; /** only here: the work of one painter among several, with colours of its own */ area?: Care; /** that place is a piece of the picture like any other, not a face: all of it counts, the places of `care` most */ piece?: boolean; /** Paint is zoomed in: the points of the sheet that can be hit (every one instead of every second), and how far apart two clicks have to be */ near?: { grid: number; apart: number } };
/** The strokes that bring the painting nearer to its picture, the best ones first found, ordered so that few colours have to be changed. */
export function touches(o: Touch, seen: (n: number, left: number) => void = () => {}): Shape[] {
  const GRID = o.near?.grid ?? HALF, APART = o.near?.apart ?? SHORT, close = !!o.near;
  const w = Math.round(o.now.w / GRID), h = Math.round(o.now.h / GRID), n = w * h, like = resized(o.like, w, h), now = resized(o.now, w, h), r = dice(7), d = like.data, c = now.data, care = o.care ?? [], weigh = new Float32Array(n).fill(o.area ? 0 : care.length ? .3 : .6), enough = o.near ? SEEN * .1 : o.area ? SEEN * Math.max(.03, Math.min(1, (o.area[2] - o.area[0]) * (o.area[3] - o.area[1]) * 1.5)) : SEEN * .5, largest = o.near ? 16 : o.area ? Math.max(8, Math.min(34, Math.min((o.area[2] - o.area[0]) * w, (o.area[3] - o.area[1]) * h) * .16)) : 34; // a small face needs smaller strokes than a large one
  // A face counts most in its middle, where eyes, nose and mouth are, and softly less towards its edge.
  if (o.area && o.piece) for (let i = 0; i < n; i++) { const x = (i % w + .5) / w, y = (Math.floor(i / w) + .5) / h; if (x >= o.area[0] - 7 / w && y >= o.area[1] - 7 / h && x < o.area[2] + 7 / w && y < o.area[3] + 7 / h) /* also the rim that a stroke may reach into: else it leaves spikes in the piece next to it */ weigh[i] = care.some((q) => x >= q[0] && y >= q[1] && x < q[2] && y < q[3]) ? 1.2 : .5; }
  for (const [x0, y0, x1, y1] of o.area && !o.piece ? [o.area] : []) for (let y = Math.floor(y0 * h); y < Math.min(h, y1 * h); y++) for (let x = Math.floor(x0 * w); x < Math.min(w, x1 * w); x++) { const u = ((x + .5) / w - (x0 + x1) / 2) / ((x1 - x0) / 2), v = ((y + .5) / h - (y0 + y1) / 2) / ((y1 - y0) / 2), i = y * w + x; weigh[i] = Math.max(weigh[i]!, .35 + .9 * Math.max(0, 1 - (u * u + v * v) * .8)); }
  // A colour that is mixed already is taken instead of one that looks the same.
  const mixed = (o.have ?? []).map((x) => num(x) as number[]), pal = [...mixed, ...tones(like, weigh, o.colours, r).filter((t) => !mixed.some((q) => (q[0]! - t[0]!) ** 2 + 1.6 * (q[1]! - t[1]!) ** 2 + (q[2]! - t[2]!) ** 2 < 60))], names = pal.map(hex), err = new Float32Array(n), miss = (i: number, q: ArrayLike<number>, at = 0): number => (d[i]! - q[at]!) ** 2 + 1.6 * (d[i + 1]! - q[at + 1]!) ** 2 + (d[i + 2]! - q[at + 2]!) ** 2; for (let i = 0; i < n; i++) err[i] = miss(i * 3, c, i * 3) * weigh[i]!;
  // The sheet is seen at about half its size on a laptop, so only every second point of it can be hit.
  const even = (v: number): number => Math.round(v) * GRID, shape = (t: Try, col: string): Shape => (isOval(t) ? { c: col, k: 'oval', at: [even(t[0] - t[2]), even(t[1] - t[3]), Math.max(close ? 3 : 4, even(t[2] * 2)), Math.max(close ? 3 : 4, even(t[3] * 2))] } : { c: col, k: 'poly', p: t.map(([x, y]): P => [even(x), even(y)]) }), far = (a: P, b: P): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) * GRID >= APART;
  const home = o.area && [o.area[0] * w - 6, o.area[1] * h - 6, o.area[2] * w + 6, o.area[3] * h + 6], fits = (t: Try): boolean => (!home || (isOval(t) ? [[t[0] - t[2], t[1] - t[3]], [t[0] + t[2], t[1] + t[3]]] as P[] : t).every(([x, y]) => x >= home[0]! && y >= home[1]! && x <= home[2]! && y <= home[3]!)) && (isOval(t) ? t[2] >= 1.2 && t[3] >= 1.2 && t[0] - t[2] > 1 && t[1] - t[3] > 1 && t[0] + t[2] < w - 1 && t[1] + t[3] < h - 1 : t.every((p, i) => p[0] > 9 && p[1] > 9 && p[0] < w - 9 && p[1] < h - 9 && far(p, t[(i + 1) % t.length]!) && (i < 2 || far(p, t[0]!))));
  const begin = (x: number, y: number, big: number): Try => { if (r() < (o.area ? .45 : .22)) return [x, y, r(1.3, big * .7), r(1.3, big * .7)]; const a = r(o.area ? 7.6 : 9, (o.area ? 8 : 12) + big), b = r(1, a * .6), turn = r(0, Math.PI * 2), u = Math.cos(turn), v = Math.sin(turn), m = r(-.2, .2) * a; return ([[-a, 0], [m, -b], [a, 0], [m, b]] as P[]).map(([p, q]): P => [x + u * p - v * q, y + v * p + u * q]); };
  const other = (t: Try, step: number): Try => {
    const by = 6 * step + .7, dx = r(-by, by), dy = r(-by, by); if (isOval(t)) return [t[0] + dx * r(), t[1] + dy * r(), t[2] * r(1 - .3 * step, 1 + .3 * step), t[3] * r(1 - .3 * step, 1 + .3 * step)];
    if (r() < .6) { const i = Math.floor(r(0, t.length)); return t.map((p, k): P => (k === i ? [p[0] + dx, p[1] + dy] : p)); } if (t.length < 6 && r() < .12) { const i = Math.floor(r(0, t.length)), a = t[i]!, b = t[(i + 1) % t.length]!; return [...t.slice(0, i + 1), [(a[0] + b[0]) / 2 + dx, (a[1] + b[1]) / 2 + dy] as P, ...t.slice(i + 1)]; } return t.map((p): P => [p[0] + dx, p[1] + dy]);
  };
  /** What this stroke would gain, in the best of the colours there are. */
  const gain = (t: Try): { v: number; c: number } => {
    if (!fits(t)) return { v: 0, c: 0 }; let W = 0, r0 = 0, g0 = 0, b0 = 0, was = 0, sq = 0; rows(scaled(shape(t, ''), 1 / GRID), w, h, (at, len) => { for (let i = at; i < at + len; i++) { const u = weigh[i]!, j = i * 3, x = d[j]!, y = d[j + 1]!, z = d[j + 2]!; W += u; r0 += u * x; g0 += u * y; b0 += u * z; sq += u * (x * x + 1.6 * y * y + z * z); was += err[i]!; } }); if (!W) return { v: 0, c: 0 };
    let best = Infinity, col = 0; for (let j = 0; j < pal.length; j++) { const q = pal[j]!, v = sq - 2 * (q[0]! * r0 + 1.6 * q[1]! * g0 + q[2]! * b0) + W * (q[0]! ** 2 + 1.6 * q[1]! ** 2 + q[2]! ** 2); if (v < best) { best = v; col = j; } } return { v: was - best, c: col };
  };
  const out: Shape[] = [], first = err.reduce((a, b) => a + b, 0), cell = 6, cw = Math.ceil(w / cell), sum = new Float64Array(cw * Math.ceil(h / cell)); for (let i = 0; i < n; i++) sum[Math.floor(Math.floor(i / w) / cell) * cw + Math.floor((i % w) / cell)]! += err[i]!;
  for (let dull = 0; out.length < (o.most ?? Infinity) && dull < (o.area ? 40 : 12); ) {
    let best: { t: Try; v: number; c: number } | undefined; const all = sum.reduce((a, b) => a + b * b, 0), big = Math.max(o.area ? 3 : 5, largest * (o.most ? 1 - out.length / o.most : Math.exp(-out.length / (o.area ? 350 : 1200))) ** 1.3); // small and smaller
    for (let k = 0; k < 160; k++) { let want = all * r(), at = 0; for (; at < sum.length - 1 && (want -= sum[at]! ** 2) > 0; at++); const m = begin(((at % cw) + r()) * cell, (Math.floor(at / cw) + r()) * cell, big), g = gain(m); if (g.v > (best?.v ?? 0)) best = { t: m, ...g }; }
    if (best) for (let k = 0, step = 1; k < 260; k++, step *= .988) { const m = other(best.t, step), g = gain(m); if (g.v > best.v) best = { t: m, ...g }; }
    if (!best || best.v < (o.most ? Math.min(first * .00004, enough * (o.piece ? .02 : .1)) : enough)) { dull++; continue; } dull = 0; const s = shape(best.t, names[best.c]!), q = pal[best.c]!; out.push(s); if (out.length % 100 === 0) seen(out.length, sum.reduce((a, b) => a + b, 0) / first);
    rows(scaled(s, 1 / GRID), w, h, (at, len) => { for (let i = at; i < at + len; i++) { const v = miss(i * 3, q) * weigh[i]!; sum[Math.floor(Math.floor(i / w) / cell) * cw + Math.floor((i % w) / cell)]! += v - err[i]!; err[i] = v; } });
  }
  return byColour(out);
}
