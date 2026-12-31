/** Turns a flat picture (a logo, a sign, a drawing on the computer) into clean outlines: its few real colours, one form for each patch, smooth curves and sharp corners. The same outlines are painted in Paint and written as a vector file.
 * Small strokes make a photo look right, but the edge of a letter comes out torn (laptop, 30 Dec 2026: 5,700 strokes for one logo, and every edge was ragged). */
import { fewer } from './canvas.ts';
import type { Pixels } from './picture.ts';
import type { P, Shape } from './scene.ts';

type Lab = [number, number, number];
/** four points of a curve: from, two that pull it, to */ export type Curve = [P, P, P, P];
/** One patch: its outline as curves, in points of the picture. */
/** Nearly white paper is white. */ const shade = (c: ArrayLike<number>): string => (Math.min(c[0]!, c[1]!, c[2]!) > 249 ? '#ffffff' : hex(c as never));
export type Patch = { c: string; way: Curve[]; /** it is exactly a circle or an ellipse, or an upright box */ is?: { k: 'oval' | 'rect'; at: [number, number, number, number] }; area: number };
export type Outlines = { w: number; h: number; colours: string[]; patches: Patch[]; /** how much of the picture is flat colour, 0 to 1 */ flat: number; /** how much of that really has one of the few colours, 0 to 1: nearly all of a logo, less than half of a photo with soft light */ pure: number };

const lin = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
const lab = (r: number, g: number, b: number): Lab => { const R = lin[r | 0]!, G = lin[g | 0]!, B = lin[b | 0]!, l = Math.cbrt(.4122214708 * R + .5363325363 * G + .0514459929 * B), m = Math.cbrt(.2119034982 * R + .6806995451 * G + .1073969566 * B), s = Math.cbrt(.0883024619 * R + .2817188376 * G + .6299787005 * B); return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s]; };
const gap = (a: Lab, b: Lab): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const hex = (c: number[]): string => `#${c.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('')}`;

/** The few colours of a flat picture, the most frequent first. Only points in the middle of a patch count: at an edge two colours are mixed. */
function palette(p: Pixels, most: number): { rgb: number[][]; labs: Lab[]; flat: number } {
  const { w, h, data } = p, bins = new Map<number, number[]>(); let all = 0, even = 0;
  for (let y = 2; y < h - 2; y += 1) for (let x = 2; x < w - 2; x += 1) {
    const o = (y * w + x) * 3; all++; let d = 0; for (const q of [o - 6, o + 6, o - w * 6, o + w * 6]) for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(data[o + k]! - data[q + k]!)); if (d > 16) continue; even++;
    const id = ((data[o]! >> 4) << 8) | ((data[o + 1]! >> 4) << 4) | (data[o + 2]! >> 4); let b = bins.get(id); if (!b) bins.set(id, (b = [0, 0, 0, 0])); b[0]!++; b[1]! += data[o]!; b[2]! += data[o + 1]!; b[3]! += data[o + 2]!;
  }
  const groups: { n: number; s: number[]; at: Lab }[] = []; for (const [n, r, g, b] of [...bins.values()].sort((a, b) => b[0]! - a[0]!) as [number, number, number, number][]) {
    const at = lab(r / n, g / n, b / n), like = groups.find((q) => { const d = gap(q.at, at); return d < .025 || (d < .075 && Math.hypot(q.s[0]! / q.n - r / n, q.s[1]! / q.n - g / n, q.s[2]! / q.n - b / n) < 30); }); /* the grain in a dark green looks like another colour to the eye's measure, orange and brick do not to the screen's: both have to say so */ if (like) { like.n += n; like.s[0]! += r; like.s[1]! += g; like.s[2]! += b; } else groups.push({ n, s: [r, g, b], at });
  }
  const keep = groups.filter((q) => q.n > Math.max(12, all * .00012)).sort((a, b) => b.n - a.n).slice(0, most), rgb = keep.map((q) => q.s.map((v) => v / q.n)); return { rgb, labs: rgb.map((c) => lab(c[0]!, c[1]!, c[2]!)), flat: even / Math.max(1, all) };
}

/** A blurred wall behind a person is as smooth as a logo, but its colour glides (31 Dec 2026: a portrait was copied like a logo). Measured: logos .99, also with grain; photos .09 to .46. */
function pure(p: Pixels, rgb: number[][]): number {
  const { w, h, data } = p; let all = 0, same = 0; for (let y = 4; y < h - 4; y += 2) for (let x = 4; x < w - 4; x += 2) {
    const o = (y * w + x) * 3; let d = 0; for (const q of [o - 6, o + 6, o - w * 6, o + w * 6]) for (let k = 0; k < 3; k++) d = Math.max(d, Math.abs(data[o + k]! - data[q + k]!)); if (d > 16) continue; all++;
    const m = [0, 0, 0]; for (let v = -2; v <= 2; v++) for (let u = -2; u <= 2; u++) for (let k = 0; k < 3; k++) m[k]! += data[o + (v * w + u) * 3 + k]! / 25; /* the mean, so that grain does not count */ if (rgb.some((c) => c.every((v, k) => Math.abs(v - m[k]!) < 6))) same++;
  } return same / Math.max(1, all);
}

/** Which colour each point has, on a grid `K` times as fine. A mixed point at an edge belongs to one of the two colours that meet there, never to a third one that only looks like the mixture. */
function sort(p: Pixels, pal: { rgb: number[][]; labs: Lab[] }, K: number): { w: number; h: number; id: Uint8Array } {
  const { w, h, data } = p, n = pal.labs.length, pure = new Uint8Array(w * h).fill(255), memo = new Map<number, number>(), R = 3;
  for (let i = 0; i < w * h; i++) { const r = data[i * 3]!, g = data[i * 3 + 1]!, b = data[i * 3 + 2]!, key = (r << 16) | (g << 8) | b; let v = memo.get(key); if (v === undefined) { const at = lab(r, g, b); let best = 9; v = 255; for (let k = 0; k < n; k++) { const d = gap(at, pal.labs[k]!); if (d < best) { best = d; if (d < .05) v = k; } } memo.set(key, v); } pure[i] = v; }
  // the colours that are near each point, as bits
  const bits = new Uint32Array(w * h), row = new Uint32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let b = 0; for (let q = Math.max(0, x - R); q <= Math.min(w - 1, x + R); q++) { const v = pure[y * w + q]!; if (v < 255) b |= 1 << v; } row[y * w + x] = b; }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let b = 0; for (let q = Math.max(0, y - R); q <= Math.min(h - 1, y + R); q++) b |= row[q * w + x]!; bits[y * w + x] = b; }
  const W = w * K, H = h * K, id = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) { const v = Math.max(0, Math.min(h - 1.001, (y + .5) / K - .5)), y0 = v | 0, fy = v - y0; for (let x = 0; x < W; x++) {
    const u = Math.max(0, Math.min(w - 1.001, (x + .5) / K - .5)), x0 = u | 0, fx = u - x0, i = y0 * w + x0, near = Math.round(v) * w + Math.round(u), only = bits[near]!; if (only && (only & (only - 1)) === 0) { id[y * W + x] = 31 - Math.clz32(only); continue; }
    const o = i * 3, c = [0, 1, 2].map((k) => (data[o + k]! * (1 - fx) + data[o + 3 + k]! * fx) * (1 - fy) + (data[o + w * 3 + k]! * (1 - fx) + data[o + w * 3 + 3 + k]! * fx) * fy); let best = Infinity, at = 0;
    // in the light that is mixed at an edge half way is half way, so the edge comes out where it is
    for (let k = 0; k < n; k++) { const q = pal.rgb[k]!, d = (c[0]! - q[0]!) ** 2 + (c[1]! - q[1]!) ** 2 + (c[2]! - q[2]!) ** 2, e = only & (1 << k) ? d : d * 6 + 400; if (e < best) { best = e; at = k; } } id[y * W + x] = at;
  } }
  return { w: W, h: H, id };
}

type Part = { colour: number; n: number; box: [number, number, number, number]; full: number; mask?: Uint8Array };
/** Patches of one colour that hang together. Specks go to whatever is around them. */
function parts(g: { w: number; h: number; id: Uint8Array }, speck: number, /** thinner than this is only the soft edge between two colours */ thin: number): { label: Int32Array; list: Part[] } {
  const { w, h, id } = g, label = new Int32Array(w * h), stack = new Int32Array(w * h);
  const flood = (): Part[] => { label.fill(-1); const list: Part[] = []; for (let s = 0; s < w * h; s++) { if (label[s]! >= 0) continue; const me = list.length, c = id[s]!; let top = 0, n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0; stack[top++] = s; label[s] = me;
    while (top) { const i = stack[--top]!, x = i % w, y = (i / w) | 0; n++; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (x > 0 && label[i - 1]! < 0 && id[i - 1] === c) { label[i - 1] = me; stack[top++] = i - 1; } if (x < w - 1 && label[i + 1]! < 0 && id[i + 1] === c) { label[i + 1] = me; stack[top++] = i + 1; } if (y > 0 && label[i - w]! < 0 && id[i - w] === c) { label[i - w] = me; stack[top++] = i - w; } if (y < h - 1 && label[i + w]! < 0 && id[i + w] === c) { label[i + w] = me; stack[top++] = i + w; } }
    list.push({ colour: c, n, box: [x0, y0, x1 + 1, y1 + 1], full: 0 }); } return list; };
  let list = flood(); for (let round = 0; round < 3; round++) { // thin seams and specks are given away, then what grew together is counted again
    const small = list.map((q) => q.n < speck || q.n < thin * Math.max(q.box[2] - q.box[0], q.box[3] - q.box[1])); if (!small.some(Boolean)) break; let left = true; for (let n = 0; left && n < 40; n++) { left = false; const give: number[] = []; for (let i = 0; i < w * h; i++) { if (label[i]! < 0 || !small[label[i]!]) continue; const x = i % w, votes = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w].filter((q) => q >= 0 && q < w * h && (label[q]! < 0 || !small[label[q]!])).map((q) => id[q]!); if (votes.length) { const v = votes.sort((a, b) => votes.filter((q) => q === b).length - votes.filter((q) => q === a).length)[0]!; give.push(i, v); } else left = true; } if (!give.length) break; for (let k = 0; k < give.length; k += 2) { id[give[k]!] = give[k + 1]!; label[give[k]!] = -1; } }
    list = flood();
  }
  return { label, list };
}

/** The way around a mask with a free rim of one point, along the edges between points, on the outer side only. */
function around(m: Uint8Array, w: number, h: number): P[] {
  let s = m.indexOf(1); if (s < 0) return []; const at = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && m[y * w + x] === 1, x0 = s % w, y0 = (s / w) | 0, out: P[] = []; let x = x0, y = y0, d = 0; s = 0; // starts at the top left corner of the topmost point and keeps the form on the right
  const D = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const, ahead = (q: number): [boolean, boolean] => (q === 0 ? [at(x, y - 1), at(x, y)] : q === 1 ? [at(x, y), at(x - 1, y)] : q === 2 ? [at(x - 1, y), at(x - 1, y - 1)] : [at(x - 1, y - 1), at(x, y - 1)]);
  do { out.push([x + D[d]![0] / 2, y + D[d]![1] / 2]); x += D[d]![0]; y += D[d]![1]; const [l, r] = ahead(d); d = l && r ? (d + 3) % 4 : r ? d : (d + 1) % 4; } while ((x !== x0 || y !== y0 || d !== 0) && ++s < 4 * w * h); return out;
}

const sub = (a: P, b: P): P => [a[0] - b[0], a[1] - b[1]], add = (a: P, b: P, k = 1): P => [a[0] + b[0] * k, a[1] + b[1] * k], dot = (a: P, b: P): number => a[0] * b[0] + a[1] * b[1], unit = (a: P): P => { const l = Math.hypot(a[0], a[1]) || 1; return [a[0] / l, a[1] / l]; };
const along = ([a, b, c, d]: Curve, t: number): P => { const u = 1 - t, k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t]; return [k[0]! * a[0] + k[1]! * b[0] + k[2]! * c[0] + k[3]! * d[0], k[0]! * a[1] + k[1]! * b[1] + k[2]! * c[1] + k[3]! * d[1]]; };
/** Curves through a row of points, never farther than `off` away from them (Schneider, "An algorithm for automatically fitting digitized curves"). */
function fit(p: P[], off: number, from?: P, to?: P): Curve[] {
  const n = p.length, a = p[0]!, z = p[n - 1]!, reach = Math.min(n - 1, 6), t1 = from ?? unit(sub(p[reach]!, a)), t2 = to ?? unit(sub(p[n - 1 - reach]!, z)), len = Math.hypot(z[0] - a[0], z[1] - a[1]); if (n < 4) return [[a, add(a, t1, len / 3), add(z, t2, len / 3), z]];
  { let far = 0; const s = unit(sub(z, a)); for (const q of p) { const v = sub(q, a), d = len < 1e-6 ? Math.hypot(...v) : Math.abs(v[0] * s[1] - v[1] * s[0]); far = Math.max(far, d); } if (far < off * .8) return [[a, add(a, sub(z, a), 1 / 3), add(a, sub(z, a), 2 / 3), z]]; }
  const u = [0]; for (let i = 1; i < n; i++) u.push(u[i - 1]! + Math.hypot(...sub(p[i]!, p[i - 1]!))); const total = u[n - 1]! || 1; let t = u.map((v) => v / total), c: Curve = [a, a, z, z], worst = 0, at = n >> 1;
  for (let round = 0; round < 5; round++) {
    let c00 = 0, c01 = 0, c11 = 0, x0 = 0, x1 = 0; for (let i = 0; i < n; i++) { const v = t[i]!, q = 1 - v, b1 = 3 * q * q * v, b2 = 3 * q * v * v, A1: P = [t1[0] * b1, t1[1] * b1], A2: P = [t2[0] * b2, t2[1] * b2], b0 = q * q * q + b1, b3 = b2 + v * v * v, r: P = [p[i]![0] - a[0] * b0 - z[0] * b3, p[i]![1] - a[1] * b0 - z[1] * b3]; c00 += dot(A1, A1); c01 += dot(A1, A2); c11 += dot(A2, A2); x0 += dot(A1, r); x1 += dot(A2, r); }
    const det = c00 * c11 - c01 * c01; let l = det ? (x0 * c11 - x1 * c01) / det : 0, m = det ? (c00 * x1 - c01 * x0) / det : 0; if (!(l > total * .01) || !(m > total * .01) || l > total * 2 || m > total * 2) l = m = len / 3; c = [a, add(a, t1, l), add(z, t2, m), z];
    worst = 0; for (let i = 1; i < n - 1; i++) { const d = Math.hypot(...sub(along(c, t[i]!), p[i]!)); if (d > worst) { worst = d; at = i; } } if (worst < off) return [c]; if (worst > off * 5) break;
    t = t.map((v, i) => { const q = along(c, v), e = sub(q, p[i]!), w = 1 - v, d1: P = [3 * (w * w * (c[1][0] - c[0][0]) + 2 * w * v * (c[2][0] - c[1][0]) + v * v * (c[3][0] - c[2][0])), 3 * (w * w * (c[1][1] - c[0][1]) + 2 * w * v * (c[2][1] - c[1][1]) + v * v * (c[3][1] - c[2][1]))], d2: P = [6 * (w * (c[2][0] - 2 * c[1][0] + c[0][0]) + v * (c[3][0] - 2 * c[2][0] + c[1][0])), 6 * (w * (c[2][1] - 2 * c[1][1] + c[0][1]) + v * (c[3][1] - 2 * c[2][1] + c[1][1]))], f = dot(d1, d1) + dot(e, d2); return Math.abs(f) < 1e-9 ? v : Math.max(0, Math.min(1, v - dot(e, d1) / f)); });
  }
  const k = Math.min(4, at, n - 1 - at) || 1, mid = unit(sub(p[at - k]!, p[at + k]!)); return [...fit(p.slice(0, at + 1), off, t1, mid), ...fit(p.slice(at), off, [-mid[0], -mid[1]], t2)];
}
/** Where the outline really turns. `r` is how far to look to both sides. */
function turns(p: P[], r: number): number[] {
  const n = p.length, sharp = p.map((q, i) => { const a = sub(p[(i + n - r) % n]!, q), b = sub(p[(i + r) % n]!, q); return Math.acos(Math.max(-1, Math.min(1, dot(unit(a), unit(b))))); }), out: number[] = []; // straight = pi
  for (let i = 0; i < n; i++) { if (sharp[i]! > 2.45) continue; let top = true; for (let k = -r; k <= r && top; k++) { const v = sharp[(i + k + n) % n]!; if (v < sharp[i]! || (v === sharp[i]! && k < 0)) top = false; } if (top) out.push(i); } return out;
}
/** An outline of small steps as curves with real corners. */
function smooth(raw: P[], off: number, K: number): Curve[] {
  const n = raw.length; if (n < 8) return raw.map((q, i): Curve => { const z = raw[(i + 1) % n]!; return [q, q, z, z]; }); const s = Math.min(K, Math.floor(n / 12)), p = raw.map((_, i): P => { let x = 0, y = 0, m = 0; for (let k = -s; k <= s; k++) { const f = s + 1 - Math.abs(k), q = raw[(i + k + n) % n]!; x += q[0] * f; y += q[1] * f; m += f; } return [x / m, y / m]; });
  let c = turns(p, Math.max(3, Math.min(Math.floor(n / 8), 4 * K))); if (!c.length) { let a = 0; for (let i = 0; i < n; i++) if (p[i]![0] < p[a]![0]) a = i; c = [a, (a + (n >> 1)) % n].sort((x, y) => x - y);
    const k = Math.min(4, n >> 3), dir = (i: number): P => unit(sub(p[(i + k) % n]!, p[(i - k + n) % n]!)); return c.flatMap((i, j) => { const e = c[(j + 1) % 2]!, row = Array.from({ length: ((e - i + n) % n) + 1 }, (_, q) => p[(i + q) % n]!), d = dir(i), f = dir(e); return fit(row, off, d, [-f[0], -f[1]]); }); }
  // Smoothing rounds a corner off; the two sides are followed to where they meet.
  const m = c.length, sides = c.map((i, j) => { const e = c[(j + 1) % m]!, len = m === 1 ? n : (e - i + n) % n || n, skip = Math.min(Math.floor(len / 4), s + 1); return Array.from({ length: Math.max(2, len + 1 - 2 * skip) }, (_, q) => p[(i + skip + q) % n]!); });
  const meet = sides.map((_, j): P => { const a = sides[(j + m - 1) % m]!, b = sides[j]!, u = a.at(-1)!, v = b[0]!, k = Math.min(3 * K, a.length - 1), l = Math.min(3 * K, b.length - 1), d1 = unit(sub(u, a[a.length - 1 - k]!)), d2 = unit(sub(v, b[l]!)), det = d1[0] * d2[1] - d1[1] * d2[0], q = p[c[j]!]!; if (Math.abs(det) < .2) return q; const f = ((v[0] - u[0]) * d2[1] - (v[1] - u[1]) * d2[0]) / det, x = add(u, d1, f); return Math.hypot(...sub(x, q)) < 3 * K ? x : q; });
  return sides.flatMap((side, j) => fit([meet[j]!, ...side, meet[(j + 1) % m]!], off));
}
/** Is this outline an ellipse or an upright box? Paint draws those perfectly round and straight. */
function exact(p: P[], box: [number, number, number, number], off: number): Patch['is'] {
  const [x0, y0, x1, y1] = box, w = x1 - x0, h = y1 - y0, cx = x0 + w / 2, cy = y0 + h / 2, rx = w / 2, ry = h / 2, round = Math.max(off, Math.min(w, h) * (Math.min(w, h) > 60 * off ? .012 : .006)); /* a large ring that was not drawn quite round is meant to be round */ let oval = true, rect = true;
  for (const [x, y] of p) { if (oval) { const a = Math.atan2((y - cy) / ry, (x - cx) / rx); if (Math.hypot(x - cx - Math.cos(a) * rx, y - cy - Math.sin(a) * ry) > round) oval = false; } if (rect && Math.min(x - x0, x1 - x, y - y0, y1 - y) > off * .8) rect = false; if (!oval && !rect) return undefined; }
  return { k: oval && Math.min(w, h) > 8 * off ? 'oval' : 'rect', at: [x0, y0, w, h] };
}

/** Reads the outlines of a flat picture. The patches come in the order in which they are painted: what lies inside or on top comes later, and each reaches a little under its later neighbours, so that no seam shines through. */
export function outlines(p: Pixels, most = 14): Outlines {
  const K = Math.max(1, Math.min(3, Math.round(2400 / Math.max(p.w, p.h)))), pal = palette(p, most); if (!pal.rgb.length) return { w: p.w, h: p.h, colours: [], patches: [], flat: pal.flat, pure: 0 }; const g = sort(p, pal, K), { label, list } = parts(g, 5 * K * K, 1.3 * K), { w, h } = g;
  for (const [i, q] of list.entries()) { // the patch with everything in it
    const [x0, y0, x1, y1] = q.box, W = x1 - x0 + 2, H = y1 - y0 + 2, m = new Uint8Array(W * H), todo = [0]; m[0] = 2; while (todo.length) { const a = todo.pop()!, x = a % W, y = (a / W) | 0; for (const [u, v] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]] as const) { if (u < 0 || v < 0 || u >= W || v >= H) continue; const b = v * W + u; if (m[b]) continue; const X = u + x0 - 1, Y = v + y0 - 1; if (X >= x0 && Y >= y0 && X < x1 && Y < y1 && label[Y * w + X] === i) continue; m[b] = 2; todo.push(b); } }
    let full = 0; for (let k = 0; k < m.length; k++) { m[k] = m[k] === 2 ? 0 : 1; full += m[k]!; } q.full = full; q.mask = m;
  }
  const order = [...list.keys()].sort((a, b) => list[b]!.full - list[a]!.full), rank = new Int32Array(list.length); for (const [r, i] of order.entries()) rank[i] = r; const under = K + 1, off = .42 * K, patches: Patch[] = [];
  for (const i of order) {
    const q = list[i]!, [x0, y0, x1, y1] = q.box, w0 = x1 - x0 + 2, h0 = y1 - y0 + 2, W = w0 + 2 * under, H = h0 + 2 * under; let m = new Uint8Array(W * H); for (let y = 0; y < h0; y++) m.set(q.mask!.subarray(y * w0, (y + 1) * w0), (y + under) * W + under); delete q.mask; const X0 = x0 - 1 - under, Y0 = y0 - 1 - under;
    const plain = around(m, W, H), is = exact(plain, [under + 1, under + 1, under + 1 + x1 - x0, under + 1 + y1 - y0], 1.1 * K); if (is) { patches.push({ c: shade(pal.rgb[q.colour]!), way: [], is: { k: is.k, at: [(is.at[0] + X0) / K, (is.at[1] + Y0) / K, is.at[2] / K, is.at[3] / K] }, area: q.full / K / K }); continue; }
    for (let n = 0; n < under; n++) { const next = m.slice(); for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const a = y * W + x; if (m[a] || !(m[a - 1] || m[a + 1] || m[a - W] || m[a + W])) continue; const X = x + X0, Y = y + Y0; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; if (rank[label[Y * w + X]!]! > rank[i]!) next[a] = 1; } m = next; }
    const way = smooth(around(m, W, H), off, K).map((c) => c.map(([x, y]): P => [(x + X0) / K, (y + Y0) / K]) as Curve); if (way.length) patches.push({ c: shade(pal.rgb[q.colour]!), way, area: q.full / K / K });
  }
  // A seal that came out a little too tall or too wide is meant to be round, and everything in it was drawn askew in the same way.
  const seal = patches.filter((q) => q.is?.k === 'oval').sort((a, b) => b.area - a.area)[0]?.is, lean = seal ? seal.at[2] / seal.at[3] : 1; if (seal && lean !== 1 && Math.abs(lean - 1) < .05 && seal.at[2] * seal.at[3] > p.w * p.h * .25) {
    const kx = 1 / Math.sqrt(lean), ky = Math.sqrt(lean), cx = seal.at[0] + seal.at[2] / 2, cy = seal.at[1] + seal.at[3] / 2; for (const q of patches) { if (q.is) { const [x, y, w1, h1] = q.is.at; if (w1 * h1 < p.w * p.h * .98) q.is.at = [cx + (x - cx) * kx, cy + (y - cy) * ky, w1 * kx, h1 * ky]; } q.way = q.way.map((c) => c.map(([x, y]): P => [cx + (x - cx) * kx, cy + (y - cy) * ky]) as Curve); }
  }
  // Nearly a circle is a circle, and rings around the same middle share it.
  const discs = patches.flatMap((q) => (q.is?.k === 'oval' ? [q.is] : [])); for (const q of discs) { const [x, y, a, b] = q.at; if (Math.abs(a - b) < Math.max(1.5, Math.max(a, b) * .015)) { const d = (a + b) / 2; q.at = [x + (a - d) / 2, y + (b - d) / 2, d, d]; } }
  const free = new Set(discs); for (const q of discs) { if (!free.delete(q)) continue; const mid = (z: { at: number[] }): P => [z.at[0]! + z.at[2]! / 2, z.at[1]! + z.at[3]! / 2], [cx, cy] = mid(q), same = [...free].filter((z) => { const [x, y] = mid(z); return Math.hypot(x - cx, y - cy) < Math.max(1.5, z.at[2] * .008); }); for (const z of same) { free.delete(z); z.at = [cx - z.at[2] / 2, cy - z.at[3] / 2, z.at[2], z.at[3]]; } }
  return { w: p.w, h: p.h, colours: pal.rgb.map(shade), patches, flat: pal.flat, pure: pure(p, pal.rgb) };
}

/** The corners of an outline for the mouse: as few as show the curve, `off` points of the sheet from it at most. */
export function points(way: Curve[], k: number, off: number, dx = 0, dy = 0): P[] {
  const out: P[] = []; for (const c of way) { const len = Math.hypot(...sub(c[3], c[0])) * k, straight = Math.abs((c[1][0] - c[0][0]) * (c[3][1] - c[0][1]) - (c[1][1] - c[0][1]) * (c[3][0] - c[0][0])) + Math.abs((c[2][0] - c[0][0]) * (c[3][1] - c[0][1]) - (c[2][1] - c[0][1]) * (c[3][0] - c[0][0])) < 1e-6, n = straight ? 1 : Math.max(4, Math.min(40, Math.round(len / 3))); const row = Array.from({ length: n + 1 }, (_, i): P => { const [x, y] = along(c, i / n); return [x * k + dx, y * k + dy]; }); out.push(...(straight ? row : fewer(row, off)).slice(0, -1)); }
  return out;
}
const boxOf = (q: Patch): [number, number, number, number] => { if (q.is) return q.is.at; const l = q.way.flatMap((c) => [c[0], along(c, .25), along(c, .5), along(c, .75)]), x = l.map((p) => p[0]), y = l.map((p) => p[1]), a = Math.min(...x), b = Math.min(...y); return [a, b, Math.max(...x) - a, Math.max(...y) - b]; };
/** The picture without the empty rim around what is drawn, with a small even margin: left, top, width, height. */
export function drawnPart(o: Outlines, margin = .05): [number, number, number, number] {
  const [back, ...rest] = o.patches, whole = back?.is && back.is.at[2] * back.is.at[3] > o.w * o.h * .98; if (!whole || !rest.length) return [0, 0, o.w, o.h]; const b = rest.map(boxOf), x0 = Math.min(...b.map((q) => q[0])), y0 = Math.min(...b.map((q) => q[1])), x1 = Math.max(...b.map((q) => q[0] + q[2])), y1 = Math.max(...b.map((q) => q[1] + q[3])), m = Math.max(x1 - x0, y1 - y0) * margin; return [x0 - m, y0 - m, x1 - x0 + 2 * m, y1 - y0 + 2 * m];
}
/** The patches as forms on a sheet of this size, as large as they fit. */
export function onSheet(o: Outlines, W: number, H: number, off = .5, part: [number, number, number, number] = [0, 0, o.w, o.h]): Shape[] {
  const k = Math.min(W / part[2], H / part[3]), dx = (W - part[2] * k) / 2 - part[0] * k, dy = (H - part[3] * k) / 2 - part[1] * k, out: Shape[] = []; for (const [i, q] of o.patches.entries()) {
    if (q.is) { const [x, y, w, h] = q.is.at, whole = !i && w * h > o.w * o.h * .98; if (whole && /^#f[a-f\d]f[a-f\d]f[a-f\d]$/.test(q.c)) continue; /* white on a white sheet */ out.push(whole ? { c: q.c, k: 'rect', at: [0, 0, W, H] } : { c: q.c, k: q.is.k, at: [x * k + dx, y * k + dy, w * k, h * k] }); continue; }
    const p = points(q.way, k, off, dx, dy); if (p.length > 2) out.push({ c: q.c, k: 'poly', p });
  } return out;
}
/** The same as a vector file: sharp at every size. */
export function svg(o: Outlines, title: string, part: [number, number, number, number] = [0, 0, o.w, o.h]): string {
  const f = (v: number): string => String(Math.round(v * 100) / 100), tag = (s: string): string => s.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`); return [`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${part.map(f).join(' ')}"><title>${tag(title)}</title>`, ...o.patches.map((q) => { const c = /^#f[c-f]f[c-f]f[c-f]$/.test(q.c) ? '#ffffff' : q.c;
    if (q.is) { const [x, y, w, h] = q.is.at; return q.is.k === 'oval' ? `<ellipse cx="${f(x + w / 2)}" cy="${f(y + h / 2)}" rx="${f(w / 2)}" ry="${f(h / 2)}" fill="${c}"/>` : `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" fill="${c}"/>`; }
    return `<path fill="${c}" d="M${f(q.way[0]![0][0])} ${f(q.way[0]![0][1])}${q.way.map(([, a, b, z]) => `C${[a, b, z].flat().map(f).join(' ')}`).join('')}Z"/>`; }), '</svg>'].join('\n');
}
