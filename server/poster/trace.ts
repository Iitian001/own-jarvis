/** Turns a real picture, such as a drawing on the wall in front of the camera, into forms that Paint can fill: its own colours, its own outlines. Nothing is made up here and no model is asked.
 * 1. cut out and straighten, 2. take the shadow of the room off the paper, 3. few colours, 4. each patch of one colour becomes one form and each thin line one ribbon, the large ones first. */
import { fewer } from './canvas.ts';
import type { Pixels } from './picture.ts';
import type { P, Shape } from './scene.ts';

export type Corners = [P, P, P, P];
export type Traced = { shapes: Shape[]; /** where the picture stands on the sheet */ at: [number, number, number, number]; /** mostly thin lines on paper */ drawing: boolean; /** the light of the room was taken off, so the colours are no longer those of the photo */ paper: boolean; colours: number };
const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
const hex = (r: number, g: number, b: number): string => `#${[r, g, b].map((v) => clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('')}`;

type Map8 = readonly [number, number, number, number, number, number, number, number];
/** The map from the unit square to four corners (Heckbert). */
function square([a, b, c, d]: Corners): Map8 {
  const sx = a[0] - b[0] + c[0] - d[0], sy = a[1] - b[1] + c[1] - d[1], dx1 = b[0] - c[0], dx2 = d[0] - c[0], dy1 = b[1] - c[1], dy2 = d[1] - c[1], det = dx1 * dy2 - dx2 * dy1; if (Math.abs(det) < 1e-6) throw new Error('These four corners are no surface.');
  const g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det; return [b[0] - a[0] + g * b[0], d[0] - a[0] + h * d[0], a[0], b[1] - a[1] + g * b[1], d[1] - a[1] + h * d[1], a[1], g, h];
}
/** Where a few points of the camera's picture lie on the straightened one: a box, each value from 0 to 1. */
export function boxIn(c: Corners, q: P[]): [number, number, number, number] {
  const [a, b, x0, d, e, y0, g, h] = square(c), uv = q.map(([x, y]) => { const A = a - g * x, B = b - h * x, C = x - x0, D = d - g * y, E = e - h * y, F = y - y0, det = A * E - B * D || 1e-9; return [clamp((C * E - B * F) / det, 0, 1), clamp((A * F - C * D) / det, 0, 1)] as const; }), us = uv.map((p) => p[0]), vs = uv.map((p) => p[1]);
  return [Math.min(...us), Math.min(...vs), Math.max(...us), Math.max(...vs)];
}
/** A model sees where a poster hangs, but only roughly. Each side moves to the strongest straight edge close by, and stays where it is when there is none. */
export function snap(p: Pixels, c: Corners, reach = .035): Corners {
  const r = Math.max(4, Math.round(Math.max(p.w, p.h) * reach)), g = (x: number, y: number, k: number): number => p.data[(clamp(Math.round(y), 0, p.h - 1) * p.w + clamp(Math.round(x), 0, p.w - 1)) * 3 + k]!;
  const lines = c.map((a, i): { a: P; b: P } => {
    const b = c[(i + 1) % 4]!, l = Math.hypot(b[0] - a[0], b[1] - a[1]); if (l < 24) return { a, b }; const nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, N = 48;
    // change of colour across the line, for every place along it and every distance from it
    const jump = Array.from({ length: N }, (_, j) => { const f = .06 + (.88 * (j + .5)) / N, x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f; return Float32Array.from({ length: 4 * r + 1 }, (_, q) => { const o = q - 2 * r; let s = 0; for (let k = 0; k < 3; k++) s += (g(x + nx * (o + 1.5), y + ny * (o + 1.5), k) + g(x + nx * (o + 2.5), y + ny * (o + 2.5), k) - g(x + nx * (o - 1.5), y + ny * (o - 1.5), k) - g(x + nx * (o - 2.5), y + ny * (o - 2.5), k)) ** 2; return Math.min(90, Math.sqrt(s) / 2); }); });
    let best = -1, at: P = [0, 0]; for (let s = -r; s <= r; s++) for (let e = -r; e <= r; e++) { let v = 0; for (let j = 0; j < N; j++) { const f = .06 + (.88 * (j + .5)) / N, o = s + (e - s) * f; v += jump[j]![Math.round(o) + 2 * r]!; } v = v / N - (Math.abs(s) + Math.abs(e)) * (6 / r) * .5; if (v > best) { best = v; at = [s, e]; } }
    return best < 9 ? { a, b } : { a: [a[0] + nx * at[0], a[1] + ny * at[0]], b: [b[0] + nx * at[1], b[1] + ny * at[1]] };
  });
  const out = lines.map(({ a, b }, i): P => { const { a: u, b: v } = lines[(i + 3) % 4]!, d1 = [b[0] - a[0], b[1] - a[1]] as const, d2 = [v[0] - u[0], v[1] - u[1]] as const, det = d1[0] * d2[1] - d1[1] * d2[0]; if (Math.abs(det) < 1e-6) return c[i]!; const f = ((u[0] - a[0]) * d2[1] - (u[1] - a[1]) * d2[0]) / det; return [clamp(a[0] + d1[0] * f, 0, p.w - 1), clamp(a[1] + d1[1] * f, 0, p.h - 1)]; });
  return out.every((q, i) => Math.hypot(q[0] - c[i]![0], q[1] - c[i]![1]) < r * 3) ? (out as Corners) : c;
}
/** The sheet for a picture: a wide one lies across, so that its small things come out larger. */
export function sheetFor(p: { w: number; h: number }): { w: number; h: number } { const k = p.w / p.h, w = k > 1.1 ? Math.min(1600, Math.round(1200 * k) + 4) : Math.min(900, Math.max(780, Math.round(1200 * k) + 4)); /* as wide as the picture, so that nothing stays white beside it; the strip with the colours needs 780 */ return { w, h: Math.round(clamp((w - 4) / k, 600, 1200)) }; }

/** The part between four corners (top left, top right, bottom right, bottom left; pixels), seen straight from the front. */
export function straighten(p: Pixels, [a, b, c, d]: Corners, most = 460): Pixels {
  const len = (u: P, v: P): number => Math.hypot(u[0] - v[0], u[1] - v[1]), wide = (len(a, b) + len(d, c)) / 2, high = (len(a, d) + len(b, c)) / 2; if (wide < 8 || high < 8) throw new Error('That part of the picture is too small.');
  const k = most / Math.max(wide, high), w = Math.max(8, Math.round(wide * k)), h = Math.max(8, Math.round(high * k)), out = new Uint8Array(w * h * 3);
  const m = square([a, b, c, d]), n = Math.max(1, Math.min(4, Math.round(1 / k)));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let r = 0, gr = 0, bl = 0; for (let q = 0; q < n * n; q++) { const u = (x + ((q % n) + .5) / n) / w, v = (y + (Math.floor(q / n) + .5) / n) / h, z = m[6] * u + m[7] * v + 1, X = clamp((m[0] * u + m[1] * v + m[2]) / z, 0, p.w - 1.001), Y = clamp((m[3] * u + m[4] * v + m[5]) / z, 0, p.h - 1.001), x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0, o = (y0 * p.w + x0) * 3, down = y0 + 1 < p.h ? p.w * 3 : 0, right = x0 + 1 < p.w ? 3 : 0;
    const at = (j: number): number => (p.data[o + j]! * (1 - fx) + p.data[o + right + j]! * fx) * (1 - fy) + (p.data[o + down + j]! * (1 - fx) + p.data[o + down + right + j]! * fx) * fy; r += at(0); gr += at(1); bl += at(2); } const o = (y * w + x) * 3; out[o] = r / (n * n); out[o + 1] = gr / (n * n); out[o + 2] = bl / (n * n); }
  return { w, h, data: out };
}

const blur = (s: Float32Array, w: number, h: number, r: number): Float32Array => { const pass = (a: Float32Array, n: number, m: number, step: number, next: number): Float32Array => { const o = new Float32Array(a.length); for (let j = 0; j < m; j++) { const at = (i: number): number => a[j * next + clamp(i, 0, n - 1) * step]!; let sum = 0; for (let i = -r; i <= r; i++) sum += at(i); for (let i = 0; i < n; i++) { o[j * next + i * step] = sum / (2 * r + 1); sum += at(i + r + 1) - at(i - r); } } return o; }; return pass(pass(s, w, h, 1, w), h, w, w, 1); };
/** Largest value nearby: what the paper would be if nothing were drawn on it. */
const widest = (s: Float32Array, w: number, h: number, r: number): Float32Array => { const pass = (a: Float32Array, n: number, m: number, step: number, next: number): Float32Array => { const o = new Float32Array(a.length); for (let j = 0; j < m; j++) { const q: number[] = []; let head = 0; const v = (i: number): number => a[j * next + i * step]!; for (let i = 0; i < n + r; i++) { if (i < n) { while (q.length > head && v(q[q.length - 1]!) <= v(i)) q.pop(); q.push(i); } if (i >= r) { while (q[head]! < i - 2 * r) head++; o[j * next + (i - r) * step] = v(q[head]!); } } } return o; }; return pass(pass(s, w, h, 1, w), h, w, w, 1); };

/** Is it something drawn on paper or a board? Then the uneven light of the room comes off, and the paper is really white. */
export function clean(p: Pixels): { pic: Pixels; paper: boolean } {
  const n = p.w * p.h, r = Math.round(Math.max(p.w, p.h) * .09), light = [0, 1, 2].map((c) => { const s = new Float32Array(n); for (let i = 0; i < n; i++) s[i] = p.data[i * 3 + c]!; return blur(widest(blur(s, p.w, p.h, 2), p.w, p.h, r), p.w, p.h, r); }), out = new Uint8Array(n * 3); let white = 0, dim = 0;
  for (let i = 0; i < n; i++) { let low = 1, top = 0; for (let c = 0; c < 3; c++) { const l = Math.max(24, light[c]![i]!), v = p.data[i * 3 + c]! / l; low = Math.min(low, v); top = Math.max(top, light[c]![i]!); out[i * 3 + c] = clamp((v - .06) / .84 * 255, 0, 255); } if (low > .86) white++; if (top < 95) dim++; }
  const paper = white > n * .5 && dim < n * .4; return { pic: paper ? { w: p.w, h: p.h, data: out } : p, paper };
}

type Lab = [number, number, number];
const lin = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; });
/** Oklab: equal steps look equally different. */
const lab = (r: number, g: number, b: number): Lab => { const R = lin[r]!, G = lin[g]!, B = lin[b]!, l = Math.cbrt(.4122214708 * R + .5363325363 * G + .0514459929 * B), m = Math.cbrt(.2119034982 * R + .6806995451 * G + .1073969566 * B), s = Math.cbrt(.0883024619 * R + .2817188376 * G + .6299787005 * B); return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s]; };
const far = (a: ArrayLike<number>, i: number, b: Lab): number => (a[i]! - b[0]) ** 2 + 1.6 * ((a[i + 1]! - b[1]) ** 2 + (a[i + 2]! - b[2]) ** 2);

/** Takes the grain off and leaves the edges: each point becomes the mean of the quarter around it that is most even (Kuwahara). */
function calm(p: Pixels, r: number): Pixels {
  const { w, h, data } = p, sums = [0, 1, 2, 3].map(() => new Float64Array((w + 1) * (h + 1))); for (let y = 0; y < h; y++) { const row = [0, 0, 0, 0]; for (let x = 0; x < w; x++) { const o = (y * w + x) * 3, [a, b, c] = [data[o]!, data[o + 1]!, data[o + 2]!]; for (const [k, v] of [a, b, c, a * a + b * b + c * c].entries()) { row[k]! += v; sums[k]![(y + 1) * (w + 1) + x + 1] = sums[k]![y * (w + 1) + x + 1]! + row[k]!; } } }
  const out = new Uint8Array(data.length), sum = (k: number, x0: number, y0: number, x1: number, y1: number): number => { const s = sums[k]!, u = w + 1; return s[y1 * u + x1]! - s[y0 * u + x1]! - s[y1 * u + x0]! + s[y0 * u + x0]!; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { let best = Infinity, m: number[] = []; for (const [a, b] of [[x - r, y - r], [x, y - r], [x - r, y], [x, y]] as const) { const x0 = Math.max(0, a), y0 = Math.max(0, b), x1 = Math.min(w, a + r + 1), y1 = Math.min(h, b + r + 1), n = (x1 - x0) * (y1 - y0), mean = [0, 1, 2].map((k) => sum(k, x0, y0, x1, y1) / n), v = sum(3, x0, y0, x1, y1) / n - mean.reduce((s, q) => s + q * q, 0); if (v < best) { best = v; m = mean; } } out.set(m, (y * w + x) * 3); }
  return { w, h, data: out };
}
/** The few colours that tell the picture best, always the same ones for the same picture. */
function palette(px: Float32Array, use: number[], k: number, first: Lab[] = []): Lab[] {
  const c: Lab[] = [...first], at = (i: number): Lab => [px[i * 3]!, px[i * 3 + 1]!, px[i * 3 + 2]!]; if (!use.length) return c; if (!c.length) c.push(at(use[use.length >> 1]!)); const near = new Float32Array(use.length).fill(Infinity);
  while (c.length < k) { let sum = 0, far0 = 0, best = -1; for (const [j, i] of use.entries()) { near[j] = Math.min(near[j]!, far(px, i * 3, c.at(-1)!)); sum += near[j]!; } const want = sum * ((c.length * .618034) % 1); let run = 0; for (const [j, v] of near.entries()) { far0 = Math.max(far0, v); run += v; if (best < 0 && run >= want && v > 0) best = j; } if (far0 < .0012 || best < 0) break; c.push(at(use[best]!)); }
  for (let n = 0; n < 9; n++) { const s = c.map(() => [0, 0, 0, 0]); for (const i of use) { let b = 0, d = Infinity; for (let j = 0; j < c.length; j++) { const v = far(px, i * 3, c[j]!); if (v < d) { d = v; b = j; } } const t = s[b]!; t[0]! += px[i * 3]!; t[1]! += px[i * 3 + 1]!; t[2]! += px[i * 3 + 2]!; t[3]!++; } for (let j = first.length; j < c.length; j++) if (s[j]![3]) c[j] = [s[j]![0]! / s[j]![3]!, s[j]![1]! / s[j]![3]!, s[j]![2]! / s[j]![3]!]; }
  return c;
}

/** Each point takes the number most points around it have: ragged edges between two shades become calm ones. */
function common(l: Int32Array, w: number, h: number, r: number, many: number, not?: Uint8Array): Int32Array {
  const out = l.slice(), c = new Uint16Array(many); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { if (not?.[y * w + x]) continue; c.fill(0); let b = l[y * w + x]!, m = 0; for (let v = Math.max(0, y - r); v <= Math.min(h - 1, y + r); v++) for (let u = Math.max(0, x - r); u <= Math.min(w - 1, x + r); u++) { const k = l[v * w + u]!, q = ++c[k]!; if (q > m) { m = q; b = k; } } out[y * w + x] = b; } return out;
}
/** Two pens of nearly the same colour are one pen in uneven light. */
const apart = (c: Lab[], least: number): Lab[] => c.reduce<Lab[]>((out, q) => (out.some((o) => far(o, 0, q) < least) ? out : [...out, q]), []);
/** Patches of the same number that touch. */
function patches(l: Int32Array, w: number, h: number): { of: Int32Array; list: { first: number; size: number; label: number }[] } {
  const of = new Int32Array(w * h).fill(-1), list: { first: number; size: number; label: number }[] = [], q = new Int32Array(w * h);
  for (let s = 0; s < w * h; s++) if (of[s]! < 0) { const label = l[s]!, id = list.length; let a = 0, b = 0; q[b++] = s; of[s] = id; while (a < b) { const i = q[a++]!, x = i % w; for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < w * h && of[j]! < 0 && l[j] === label) { of[j] = id; q[b++] = j; } } list.push({ first: s, size: b, label }); }
  return { of, list };
}
/** The outside edge of a patch along the corners of its pixels, beginning at its first (topmost, then leftmost) one. Holes are not cut out: what is in them is painted later, on top. */
function edge(of: Int32Array, w: number, h: number, id: number, first: number): P[] {
  const is = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < w && y < h && of[y * w + x] === id, out: P[] = [], x0 = first % w, y0 = (first / w) | 0; let x = x0, y = y0, d = 0;
  do { out.push([x, y]); const [a, b] = d === 0 ? [is(x, y - 1), is(x, y)] : d === 1 ? [is(x, y), is(x - 1, y)] : d === 2 ? [is(x - 1, y), is(x - 1, y - 1)] : [is(x - 1, y - 1), is(x, y - 1)]; /* a: ahead on the left, b: ahead on the right */ if (!b) d = (d + 1) % 4; else if (a) d = (d + 3) % 4; x += [1, 0, -1, 0][d]!; y += [0, 1, 0, -1][d]!; } while ((x !== x0 || y !== y0) && out.length < 4 * w * h);
  return out;
}
const area = (p: P[]): number => Math.abs(p.reduce((s, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]!; return s + x * b - a * y; }, 0)) / 2;
/** A closed way with only the corners one sees. */
const round = (p: P[], off: number): P[] => { if (p.length < 4) return p; const [x, y] = p[0]!; let i = 1; for (let k = 1, d = 0; k < p.length; k++) { const v = Math.hypot(p[k]![0] - x, p[k]![1] - y); if (v > d) { d = v; i = k; } } return [...fewer(p.slice(0, i + 1), off).slice(0, -1), ...fewer([...p.slice(i), p[0]!], off).slice(0, -1)]; };
/** Corners closer than Paint can tell apart are left out, the sharpest ones stay. */
function spread(p: P[], gap: number): P[] {
  const q = [...p]; for (;;) { let worst = -1, least = Infinity; for (let i = 0; i < q.length && q.length > 3; i++) { const a = q[(i + q.length - 1) % q.length]!, b = q[i]!, c = q[(i + 1) % q.length]!; if (Math.min(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(c[0] - b[0], c[1] - b[1])) >= gap) continue; const lost = area([a, b, c]); if (lost < least) { least = lost; worst = i; } } if (worst < 0) return q; q.splice(worst, 1); }
}

/** Thin lines become one point thin (Zhang and Suen), then ways from end to end. */
function ways(on: Uint8Array, w: number, h: number): number[][] {
  const m = on.slice(); for (let i = 0; i < w; i++) m[i] = m[(h - 1) * w + i] = 0; for (let i = 0; i < h; i++) m[i * w] = m[i * w + w - 1] = 0; const ring = [-w, -w + 1, 1, w + 1, w, w - 1, -1, -w - 1];
  for (let more = true; more; ) { more = false; for (const odd of [0, 1]) { const off: number[] = []; for (let i = w; i < w * (h - 1); i++) if (m[i]) { const r = ring.map((d) => m[i + d]!), n = r.reduce((a, b) => a + b, 0); if (n < 2 || n > 6) continue; let c = 0; for (let k = 0; k < 8; k++) if (!r[k] && r[(k + 1) % 8]) c++; if (c !== 1) continue; if (odd ? !(r[0]! * r[2]! * r[6]!) && !(r[0]! * r[4]! * r[6]!) : !(r[0]! * r[2]! * r[4]!) && !(r[2]! * r[4]! * r[6]!)) off.push(i); } for (const i of off) m[i] = 0; more ||= off.length > 0; } }
  /** How many ways go off from here: a stair in a slanted line has three neighbours and is still no crossing. */
  const done = new Uint8Array(w * h), next = (i: number): number[] => ring.filter((d) => m[i + d]).map((d) => i + d), deg = (i: number): number => { let c = 0; for (let k = 0; k < 8; k++) if (!m[i + ring[k]!] && m[i + ring[(k + 1) % 8]!]) c++; return c; }, out: number[][] = [], dots: number[] = []; for (let i = 0; i < w * h; i++) if (m[i]) dots.push(i);
  const follow = (s: number, to: number): number[] => {
    const way = [s, to]; done[to] = 1; for (let i = to; ; ) {
      if (deg(i) > 2) break; const n = next(i).filter((j) => !done[j]); if (!n.length) { const e = next(i).find((j) => !way.slice(-4).includes(j) && (deg(j) > 2 || (j === s && way.length > 8))); if (e !== undefined) way.push(e); break; }
      /* straight on rather than round the corner */ const p = way[Math.max(0, way.length - 6)]!, dx = (i % w) - (p % w), dy = ((i / w) | 0) - ((p / w) | 0), on = (j: number): number => { const a = (j % w) - (i % w), b = ((j / w) | 0) - ((i / w) | 0); return (a * dx + b * dy) / Math.hypot(a, b); }; n.sort((a, b) => on(b) - on(a)); i = n[0]!; done[i] = 1; way.push(i);
    } return way;
  };
  for (const pass of [0, 1, 2]) for (const i of dots) { const d = deg(i); if (pass === 0 ? d !== 1 || done[i] : pass === 1 ? d < 3 : done[i]) continue; done[i] = 1; for (const j of next(i)) if (!done[j]) out.push(follow(i, j)); }
  return out;
}

/** The picture as forms for a sheet of `W` x `H`, at most `most` of them, those that are seen most. */
export function trace(from: Pixels, o: { W: number; H: number; most?: number; colours?: number; /** Paint takes two clicks nearer than this for a double click */ gap?: number; /** white left around a drawing; a photo fills the sheet */ rim?: number; /** where small things matter most, such as a face: x0, y0, x1, y1 from 0 to 1 */ care?: [number, number, number, number][]; /** a person or the room itself: the light belongs to the picture, and a bright wall is no paper */ room?: boolean }): Traced {
  const { most = 120, colours = 18, gap = 14, care = [] } = o, { pic, paper } = o.room ? { pic: from, paper: false } : clean(from), rim = o.rim ?? (paper ? 24 : 0), { w, h } = pic, n = w * h, dear = new Uint8Array(n); for (const [a, b, c, d] of care) for (let y = Math.floor(b * h); y < Math.min(h, d * h); y++) dear.fill(1, y * w + Math.floor(a * w), y * w + Math.min(w, Math.ceil(c * w)));
  const k = Math.min((o.W - 2 * rim) / w, (o.H - 2 * rim) / h), left = Math.round((o.W - w * k) / 2), top = Math.round((o.H - h * k) / 2), put = ([x, y]: P): P => [Math.round(left + x * k), Math.round(top + y * k)];
  const smooth = calm(calm(pic, paper ? 1 : 2), paper ? 1 : 3); if (!paper && care.length) { const fine = calm(pic, 1); for (let i = 0; i < n; i++) if (dear[i]) smooth.data.set(fine.data.subarray(i * 3, i * 3 + 3), i * 3); } const px = new Float32Array(n * 3); for (let i = 0; i < n; i++) px.set(lab(smooth.data[i * 3]!, smooth.data[i * 3 + 1]!, smooth.data[i * 3 + 2]!), i * 3);
  const white: Lab = lab(255, 255, 255), ink = new Uint8Array(n); if (paper) for (let i = 0; i < n; i++) ink[i] = far(px, i * 3, white) > .016 ? 1 : 0;
  // What is thicker than a pen's line is a patch; the rest of the ink is lines.
  const thick = new Uint8Array(n); let drawing = false; const pen = Math.max(3, Math.round(Math.max(w, h) / 58)); if (paper) { const s = Float32Array.from(ink), core = blur(s, w, h, pen); let front: number[] = []; for (let i = 0; i < n; i++) if (core[i]! > .985) { thick[i] = 1; front.push(i); } /* back to its real size, but only through ink */ for (let d = 0; d < pen * 2; d++) { const out: number[] = []; for (const i of front) for (const j of [i % w ? i - 1 : -1, i % w < w - 1 ? i + 1 : -1, i - w, i + w]) if (j >= 0 && j < n && ink[j] && !thick[j]) { thick[j] = 1; out.push(j); } front = out; } let a = 0, b = 0; for (let i = 0; i < n; i++) { a += ink[i]!; b += thick[i]!; } drawing = b < a * .5; }
  const use: number[] = []; for (let i = 0; i < n; i += 3) if (!paper || ink[i]) { use.push(i); if (dear[i]) use.push(i, i, i); } const pal = apart(palette(px, use, colours + (paper ? 1 : 0), paper ? [white] : []), paper ? .006 : .0011), label = new Int32Array(n); for (let i = 0; i < n; i++) { if (paper && !ink[i]) continue; let b = paper ? 1 : 0, d = Infinity; for (let j = b; j < pal.length; j++) { const v = far(px, i * 3, pal[j]!); if (v < d) { d = v; b = j; } } label[i] = Math.min(b, pal.length - 1); }
  if (!paper) for (const r of [2, 1]) label.set(common(label, w, h, r, pal.length, r > 1 ? dear : undefined));
  // Patches that are seen least go to the neighbour whose colour is nearest, until as many are left as may be painted. Seen is what is large, and also what is small and stands out: an eye, a pearl.
  const flat = new Int32Array(n); for (let i = 0; i < n; i++) flat[i] = paper && !thick[i] ? 0 : label[i]!; const least = Math.max(6, Math.round((gap * gap * .8) / (k * k))), room = Math.max(8, Math.round(most * (drawing ? .4 : 1)));
  for (let go = 0; go < 40; go++) {
    const { of, list } = patches(flat, w, h), loved = new Float32Array(list.length), beside = list.map(() => new Map<number, number>()), add = (a: number, b: number): void => { if (a !== b) { beside[a]!.set(b, (beside[a]!.get(b) ?? 0) + 1); beside[b]!.set(a, (beside[b]!.get(a) ?? 0) + 1); } }; for (let i = 0; i < n; i++) { if (dear[i]) loved[of[i]!]!++; if (i % w < w - 1) add(of[i]!, of[i + 1]!); if (i + w < n) add(of[i]!, of[i + w]!); }
    const seen = list.map((x, i) => { let near = Infinity, to = -1; for (const [j, touch] of beside[i]!) { const d = far(pal[list[j]!.label]!, 0, pal[x.label]!) + .004 / touch; if (d < near) { near = d; to = j; } } return { i, to, size: x.size, v: x.size < least ? 0 : x.size ** .8 * Math.min(1, near / .03) * (1 + 7 * (loved[i]! / x.size)) }; }).filter((x) => x.to >= 0 && !(paper && list[x.i]!.label === 0 && x.size >= least)), many = seen.length - room, tiny = seen.filter((x) => !x.v).length; if (many <= 0 && !tiny) break;
    const to = new Map<number, number>(); for (const s of seen.sort((a, b) => a.v - b.v || a.size - b.size).slice(0, Math.max(tiny, Math.ceil(many / 3)))) if (!to.has(s.to)) to.set(s.i, list[s.to]!.label); for (let i = 0; i < n; i++) { const c = to.get(of[i]!); if (c !== undefined) flat[i] = c; }
  }
  const { of, list } = patches(flat, w, h), mean = list.map(() => [0, 0, 0, 0]); for (let i = 0; i < n; i++) { const m = mean[of[i]!]!; m[0]! += pic.data[i * 3]!; m[1]! += pic.data[i * 3 + 1]!; m[2]! += pic.data[i * 3 + 2]!; m[3]!++; }
  // Every patch of one colour gets the very same one: each new colour costs the painter a trip to the pots.
  const tint = pal.map(() => [0, 0, 0, 0]); for (const [i, x] of list.entries()) for (let j = 0; j < 4; j++) tint[x.label]![j]! += mean[i]![j]!; const colour = tint.map((t, j) => (paper && j === 0 ? '#ffffff' : hex(t[0]! / (t[3] || 1), t[1]! / (t[3] || 1), t[2]! / (t[3] || 1))));
  // The large ones first. Each reaches a little under those that come after it, so that no crack stays open between two outlines.
  const forms: Shape[] = [], ground = paper ? -1 : [...list.entries()].sort((a, b) => b[1].size - a[1].size)[0]![1].label; if (ground >= 0) forms.push({ c: colour[ground]!, k: 'rect', at: [left, top, Math.round(w * k), Math.round(h * k)] });
  const isPaper = (i: number): boolean => { const x = list[i]!; return paper && x.label === 0 && (of[0] === i || of[w - 1] === i || of[n - 1] === i || of[n - w] === i || x.size > n * .3); }, outline = list.map((x, i) => (isPaper(i) ? 0 : area(edge(of, w, h, i, x.first)))), rank = new Int32Array(list.length), line = list.map((_, i) => i).sort((a, b) => outline[b]! - outline[a]!); for (const [r, i] of line.entries()) rank[i] = isPaper(i) ? -1 : r; const under = Math.max(2, Math.round((paper ? 5 : 13) / k)), mine = new Int32Array(n).fill(-1);
  for (const i of line) { if (isPaper(i)) continue; let ring: number[] = [], all: number[] = [], first = list[i]!.first; for (let j = 0; j < n; j++) if (of[j] === i) { mine[j] = i; all.push(j); } ring = all; for (let d = 0; d < under; d++) { const out: number[] = []; for (const j of ring) for (const q of [j % w ? j - 1 : -1, j % w < w - 1 ? j + 1 : -1, j - w, j + w]) if (q >= 0 && q < n && mine[q] !== i && rank[of[q]!]! > rank[i]!) { mine[q] = i; out.push(q); if (q < first) first = q; } ring = out; }
    const e = edge(mine, w, h, i, first).map(put); let off = 1.8, p = spread(round(e, off), gap); while (p.length > 48) p = spread(round(e, (off *= 1.35)), gap); if (p.length >= 3 && area(p) > gap * gap * .4) forms.push({ c: colour[list[i]!.label]!, k: 'poly', p }); }
  const shapes = order(forms);
  if (paper) {
    const thin = new Uint8Array(n); let some = 0; for (let i = 0; i < n; i++) if (ink[i] && !thick[i]) { thin[i] = 1; some++; } if (some) { const lines = ways(thin, w, h).map((way) => { const c = [0, 0, 0]; let wide = 0; for (const i of way) { let r = 0; while (r < pen + 1 && [i - r, i + r, i - r * w, i + r * w].filter((j) => j >= 0 && j < n && ink[j]).length > 3) r++; wide += r * 2 - 1; let b = i, d = Infinity; for (const j of [i, i - 1, i + 1, i - w, i + w]) { const v = px[j * 3]!; if (j >= 0 && j < n && v < d) { d = v; b = j; } } for (let q = 0; q < 3; q++) c[q]! += pic.data[b * 3 + q]!; } return { p: way.map((i): P => put([(i % w) + .5, ((i / w) | 0) + .5])), wide: (wide / way.length) * k, c: c.map((v) => v / way.length) }; }).filter((l) => l.p.length * k > gap * .8);
      const pens = palette(Float32Array.from(lines.flatMap((l) => lab(...(l.c.map((v) => Math.round(v)) as Lab)))), lines.map((_, i) => i), 7), named = pens.map(() => ({ c: [0, 0, 0], n: 0 })), which = lines.map((l) => { const v = lab(...(l.c.map((x) => Math.round(x)) as Lab)); let b = 0, d = Infinity; for (const [j, q] of pens.entries()) { const e = far(v, 0, q); if (e < d) { d = e; b = j; } } const m = named[b]!; for (let q = 0; q < 3; q++) m.c[q]! += l.c[q]! * l.p.length; m.n += l.p.length; return b; });
      const typical = [...lines].map((l) => l.wide).sort((a, b) => a - b)[lines.length >> 1] ?? 4; for (const [i, l] of [...lines.entries()].sort((a, b) => b[1].p.length - a[1].p.length).slice(0, Math.max(10, most - shapes.length)).sort((a, b) => which[a[0]]! - which[b[0]]!)) { const m = named[which[i]!]!, s = penLine(l.p, clamp(l.wide, Math.max(3, typical * .7), typical * 1.8), gap); if (s) shapes.push({ c: hex(m.c[0]! / m.n, m.c[1]! / m.n, m.c[2]! / m.n), ...s }); } }
  }
  for (const s of shapes) if (s.k === 'poly') s.p = spread(s.p, gap - 1);
  return { shapes: shapes.slice(0, Math.max(most, 1)), at: [left, top, Math.round(w * k), Math.round(h * k)], drawing, paper, colours: new Set(shapes.map((s) => s.c)).size };
}

type Form = { k: 'poly'; p: P[] } | { k: 'rect'; at: [number, number, number, number] };
/** A pen line: a ribbon, or when it is too short for one a small box (level or upright) or the smallest slanted form that Paint can take. */
export function penLine(way: P[], wide: number, gap: number): Form | undefined {
  const p = ribbon(way, wide, gap); if (p) return { k: 'poly', p }; const [a, b] = [way[0]!, way.at(-1)!], dx = Math.abs(a[0] - b[0]), dy = Math.abs(a[1] - b[1]), l = Math.hypot(dx, dy); if (l < 5) return undefined; const w = Math.max(4, Math.round(wide));
  if (Math.min(dx, dy) <= wide) return { k: 'rect', at: dx > dy ? [Math.round(Math.min(a[0], b[0])), Math.round((a[1] + b[1] - w) / 2), Math.round(dx), w] : [Math.round((a[0] + b[0] - w) / 2), Math.round(Math.min(a[1], b[1])), w, Math.round(dy)] };
  const k = Math.max(1, (gap + 1) / l), m: P = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], e = (q: P): P => [Math.round(m[0] + (q[0] - m[0]) * k), Math.round(m[1] + (q[1] - m[1]) * k)], side = gap * .9; return { k: 'poly', p: [e(a), e(b), [Math.round(m[0] + ((b[1] - a[1]) / l) * side), Math.round(m[1] - ((b[0] - a[0]) / l) * side)]] };
}
/** One pen line as a form: along one side and back along the other. The sides are shifted against each other, so that also at the ends of a very thin line no two corners stand closer than Paint can tell. */
export function ribbon(way: P[], wide: number, gap: number): P[] | undefined {
  const run = [0]; for (let i = 1; i < way.length; i++) run.push(run[i - 1]! + Math.hypot(way[i]![0] - way[i - 1]![0], way[i]![1] - way[i - 1]![1])); const L = run.at(-1)!, skew = Math.min(L * .45, Math.sqrt(Math.max(0, (gap + 1) ** 2 - wide * wide))); if (L < gap) return undefined;
  const at = (s: number): P => { let i = 1; while (i < run.length - 1 && run[i]! < s) i++; const a = way[i - 1]!, b = way[i]!, f = clamp((s - run[i - 1]!) / (run[i]! - run[i - 1]! || 1), 0, 1); return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]; }, side = (s: number, d: 1 | -1): P => { const a = at(Math.max(0, s - 7)), b = at(Math.min(L, s + 7)), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, q = at(s); return [q[0] - ((b[1] - a[1]) / l) * d * wide / 2, q[1] + ((b[0] - a[0]) / l) * d * wide / 2]; };
  let off = Math.max(1.4, wide * .2), bends: number[] = []; for (; ; off *= 1.4) { const f = fewer(way, off); let j = 0; bends = f.map((q) => { while (way[j] !== q && j < way.length - 1) j++; return run[j]!; }).filter((s) => s > 0 && s < L); if (bends.length <= 20) break; }
  const row = (a: number, b: number): number[] => { const out = [a]; for (const s of bends) if (s - out.at(-1)! >= gap * 1.15 && b - s >= gap * 1.15) out.push(s); return [...out, b]; }, p = [...row(0, L - skew).map((s) => side(s, 1)), ...row(skew, L).reverse().map((s) => side(s, -1))].map(([x, y]): P => [Math.round(x), Math.round(y)]), out: P[] = [];
  for (const q of p) if (!out.length || Math.hypot(q[0] - out.at(-1)![0], q[1] - out.at(-1)![1]) >= gap - .8) out.push(q); while (out.length > 3 && Math.hypot(out[0]![0] - out.at(-1)![0], out[0]![1] - out.at(-1)![1]) < gap - .8) out.pop(); return out.length >= 3 ? out : undefined;
}
/** Forms of one colour come one after the other where nothing lies between them: a new colour takes longer than a form. */
export function order(s: Shape[]): Shape[] {
  const box = s.map((x) => { const p = x.k === 'poly' ? x.p : [[x.at[0], x.at[1]], [x.at[0] + x.at[2], x.at[1] + x.at[3]]] as P[]; return [Math.min(...p.map((q) => q[0])), Math.min(...p.map((q) => q[1])), Math.max(...p.map((q) => q[0])), Math.max(...p.map((q) => q[1]))] as const; }), over = (a: number, b: number): boolean => box[a]![0] < box[b]![2] && box[b]![0] < box[a]![2] && box[a]![1] < box[b]![3] && box[b]![1] < box[a]![3];
  const left = s.map((_, i) => i), out: Shape[] = []; let c = ''; while (left.length) { const free = (n: number): boolean => { for (let j = 0; j < n; j++) if (over(left[j]!, left[n]!)) return false; return true; }; let at = left.findIndex((i, n) => s[i]!.c === c && free(n)); if (at < 0) at = 0; const i = left.splice(at, 1)[0]!; c = s[i]!.c; out.push(s[i]!); } return out;
}
