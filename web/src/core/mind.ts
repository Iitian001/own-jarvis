/** The mind of Jarvis as points of light and threads: all of it is counted out here, nothing is loaded. x: front is left, y: up, z: towards the owner. Half its length is 1. */
export type Place = 'see' | 'hear' | 'speak' | 'plan' | 'choose' | 'move' | 'recall';
export type V3 = [number, number, number];
export interface MindShape { n: number; pos: Float32Array; nor: Float32Array; w: Float32Array; seed: Float32Array; /** place 3, along the thread 1, its own number 1 */ lines: Float32Array; /** light of its own that is always there, 0 to 1; below 0 it is one of the stars around him */ glow: Float32Array }

export const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
export const random = (seed: number) => (): number => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
/** Noise from a small table: counting out a mind must not hold up a slow computer. */
const T = 32, table = (() => { const r = random(77), t = new Float32Array(T * T * T); for (let i = 0; i < t.length; i++) t[i] = r(); return t; })();
export function noise(x: number, y: number, z: number): number {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), a = x - i, b = y - j, c = z - k, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), w = c * c * (3 - 2 * c), m = T - 1;
  const x0 = i & m, x1 = (i + 1) & m, y0 = (j & m) * T, y1 = ((j + 1) & m) * T, z0 = (k & m) * T * T, z1 = ((k + 1) & m) * T * T, t = table;
  const p = t[x0 + y0 + z0]!, q = t[x0 + y1 + z0]!, r = t[x0 + y0 + z1]!, s = t[x0 + y1 + z1]!, e = p + (t[x1 + y0 + z0]! - p) * u, f = q + (t[x1 + y1 + z0]! - q) * u, g = r + (t[x1 + y0 + z1]! - r) * u, h = s + (t[x1 + y1 + z1]! - s) * u, l = e + (f - e) * v; return l + (g + (h - g) * v - l) * w;
}
/** Ridges with thin dark grooves between them. 1 on a ridge, 0 in a groove. */
function fold(x: number, y: number, z: number, q: number, f: number): number {
  const wx = noise(x * 2.1 + q, y * 2.1, z * 2.1) * 2.2, wy = noise(x * 2.1 + 9 + q, y * 2.1 + 4, z * 2.1) * 2.2, a = noise(x * f + wx + q, y * f + wy, z * f + wx), b = noise(x * f * .8 + 40 + wy, y * f * .8 + q, z * f * .8 + wx);
  return Math.min(smooth(.02, .2, Math.abs(2 * a - 1)), smooth(.01, .16, Math.abs(2 * b - 1)));
}
/** A point on the outside of one half for a direction: the big lobe, or the one at the side under the long groove. */
function skin(dx: number, dy: number, dz: number, side: 1 | -1, lobe: boolean): { p: V3; n: V3; v: number } {
  const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l; const q = side > 0 ? 0 : 31; let x: number, y: number, z: number, n: V3;
  if (lobe) { const c = Math.cos(.2), s = Math.sin(.2), u = dx * .6, w = dy * (.185 + .03 * dx); x = -.1 + u * c - w * s; y = -.262 + u * s + w * c; z = .27 + dz * .23; n = [dx / .6, dy / .185, dz / .23]; }
  else { x = dx; y = dy * .7; z = .05 + dz * .47; if (y < 0) y *= .42 + .25 * smooth(.2, .9, x); y += .1 - .13 * x * x + (x > 0 ? -.05 * x : 0); z *= 1 - .16 * smooth(.2, -1, x); n = [dx, dy / .6, dz / .47]; }
  let v = fold(x, y, z, q, lobe ? 6.2 : 5); if (!lobe && y >= .05) v = Math.min(v, smooth(0, .045, Math.abs(x - .02 - (y - .3) * .42 + Math.sin(y * 13) * .018)));
  const k = 1 - .1 * (1 - v); return { p: [x * k, y * k, side * (.03 + z * k)], n: [n[0], n[1], n[2] * side], v };
}
const AT: Record<Place, V3> = { see: [.93, .1, .36], hear: [.1, .1, 1], speak: [-.66, .06, .72], plan: [-.86, .34, .5], choose: [-.6, .62, .6], move: [.04, .9, .5], recall: [.75, -.2, .6] };
/** Where in the mind something happens: seeing at the back, hearing at the side, planning in front, moving at the top, as in people. */
export const PLACES = Object.fromEntries(Object.entries(AT).map(([k, d]) => [k, skin(d[0], d[1], d[2], 1, k === 'hear' || k === 'recall').p])) as Record<Place, V3>;
/** Some place on the surface, always the same one for the same number. */
export function anywhere(n: number): V3 { const r = random(n * 7919 + 13); r(); const a = r() * Math.PI * 2, z = .15 + .85 * r(), s = Math.sqrt(1 - z * z); return skin(s * Math.cos(a), s * Math.sin(a), z, r() < .75 ? 1 : -1, false).p; }

export function mindShape(n: number, threads: number, steps: number): MindShape {
  const R = random(4242), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), w = new Float32Array(n), seed = new Float32Array(n * 2), glow = new Float32Array(n);
  const dir = (): V3 => { const z = R() * 2 - 1, a = R() * Math.PI * 2, s = Math.sqrt(1 - z * z); return [s * Math.cos(a), s * Math.sin(a), z]; };
  for (let i = 0; i < n; i++) {
    const q = R(); let p: V3, m: V3, b: number;
    if (q < .85) { let s; do { const d = dir(), lobe = R() < .2; s = skin(d[0], d[1], Math.abs(d[2]), R() < .5 ? 1 : -1, lobe); if (!lobe && s.p[1] < -.02 && Math.abs(s.p[0] + .1) < .45) s.v *= .25; } while (R() > .03 + .97 * s.v * s.v); p = s.p; m = s.n; b = .08 + .92 * s.v; }
    else if (q < .945) { const d = dir(), st = (.5 + .5 * Math.sin((d[1] * .8 + d[0] * .25) * 34)) ** 2; p = [.62 + d[0] * .31, -.4 + d[1] * .2, d[2] * .42]; m = d; b = .05 + .95 * st; }
    else if (q < .975) { const t = R(), a = R() * Math.PI * 2, r = .115 - t * .035; p = [.26 + t * .13 + Math.cos(a) * r, -.36 - t * .62, Math.sin(a) * r]; m = [Math.cos(a), 0, Math.sin(a)]; b = .4 * (1 - t); }
    else { const d = dir(), r = 1.25 + R() * 1.9; p = [d[0] * r * 1.3, d[1] * r * .8, d[2] * r]; m = [0, 0, 0]; b = .16; glow[i] = -1; }
    const l = Math.hypot(m[0], m[1], m[2]) || 1; pos.set(p, i * 3); nor.set([m[0] / l, m[1] / l, m[2] / l], i * 3); w[i] = b; seed[i * 2] = R(); seed[i * 2 + 1] = R();
  }
  const lines = new Float32Array(threads * (steps - 1) * 10); let o = 0;
  for (let t = 0; t < threads; t++) {
    const d = dir(), e = dir(), same = R() < .55, s1 = R() < .5 ? 1 : -1, a = skin(d[0], d[1], Math.abs(d[2]) * .9, s1, false).p, b = skin(same ? d[0] * .4 + e[0] : -d[0] * .3 + e[0], same ? d[1] * .4 + e[1] : e[1], Math.abs(e[2]) * .9, same ? s1 : s1 === 1 ? -1 : 1, false).p, own = R();
    const mid: V3 = [(a[0] + b[0]) * .22 + .08, (a[1] + b[1]) * .16 + (same ? .04 : .12), same ? s1 * .12 : 0];
    const at = (x: number): V3 => { const u = 1 - x, wave = Math.sin(x * 9 + own * 40) * .012, c = [0, 1, 2].map((k) => u * u * u * a[k]! * .97 + 3 * u * u * x * (mid[k]! * .75 + a[k]! * .25) + 3 * u * x * x * (mid[k]! * .75 + b[k]! * .25) + x * x * x * b[k]! * .97) as V3; return [c[0] + wave, c[1] + wave * .7, c[2]]; };
    let p = at(0); for (let k = 1; k < steps; k++) { const q = at(k / (steps - 1)); lines.set([p[0], p[1], p[2], (k - 1) / (steps - 1), own, q[0], q[1], q[2], k / (steps - 1), own], o); o += 10; p = q; }
  }
  return { n, pos, nor, w, seed, lines, glow };
}

/** A shape the same points can take. A colour below zero stands for the warning colour of the theme, at the strength in the second number. */
export interface Form { pos: Float32Array; col: Float32Array }
const strokes = (n: number, path: V3[][], thick: number): Form => {
  const R = random(99), pos = new Float32Array(n * 3), col = new Float32Array(n * 3), parts = path.flatMap((l) => l.slice(1).map((q, i) => ({ p: l[i]!, q, len: Math.max(.03, Math.hypot(q[0] - l[i]![0], q[1] - l[i]![1])) }))), all = parts.reduce((a, x) => a + x.len, 0);
  for (let i = 0; i < n; i++) { let at = R() * all, k = 0; while (k < parts.length - 1 && at > parts[k]!.len) at -= parts[k++]!.len; const { p, q } = parts[k]!, t = R(), j = (): number => (R() + R() + R() - 1.5) * thick; pos.set([p[0] + (q[0] - p[0]) * t + j(), p[1] + (q[1] - p[1]) * t + j(), p[2] + j() * 2], i * 3); col.set([-1, .25 + .5 * R(), 0], i * 3); }
  return { pos, col };
};
/** Something waits for the owner's yes: a question mark, or a letter when it is about mail. A shape and not only a colour, so everybody can see it. */
export function sign(kind: 'question' | 'mail', n: number): Form {
  if (kind === 'mail') { const c: V3[] = [[-.98, -.6, 0], [.98, -.6, 0], [.98, .64, 0], [-.98, .64, 0], [-.98, -.6, 0]]; return strokes(n, [c, [[-.98, .64, 0], [0, -.1, 0], [.98, .64, 0]], [[-.98, -.6, 0], [-.28, .1, 0]], [[.98, -.6, 0], [.28, .1, 0]]], .026); }
  const hook: V3[] = []; for (let i = 0; i <= 26; i++) { const a = Math.PI * (1.02 - i / 26 * 1.28); hook.push([Math.cos(a) * .36, .36 + Math.sin(a) * .33, 0]); } const e = hook.at(-1)!; hook.push([e[0] * .62, e[1] - .15, 0], [.03, -.12, 0], [0, -.3, 0]);
  return strokes(n, [hook, [[-.035, -.6, 0], [.035, -.6, 0]], [[0, -.635, 0], [0, -.565, 0]]], .05);
}
/** A picture he sees or makes, in points: bright parts stand a little nearer. `rgba` is w by h. */
export function picture(rgba: ArrayLike<number>, w: number, h: number, n: number): Form {
  const R = random(5), pos = new Float32Array(n * 3), col = new Float32Array(n * 3), k = Math.min(1.12 / w, .74 / h), lin = (v: number): number => (v / 255) ** 2.2 * 1.9;
  for (let i = 0; i < n; i++) { let x = 0, y = 0, o = 0, l = 0; for (let t = 0; t < 4; t++) { x = R() * w; y = R() * h; o = ((y | 0) * w + (x | 0)) * 4; l = (rgba[o]! * .3 + rgba[o + 1]! * .59 + rgba[o + 2]! * .11) / 255; if (R() < .25 + l) break; } pos.set([(x - w / 2) * 2 * k, -(y - h / 2) * 2 * k + .04, (l - .5) * .22 + (R() - .5) * .04], i * 3); col.set([lin(rgba[o]!), lin(rgba[o + 1]!), lin(rgba[o + 2]!)], i * 3); }
  return { pos, col };
}
/** Several jobs at once: one small mind each, in one row or two. Place of each, and how big they are. */
export function crowd(count: number): { at: { x: number; y: number }[]; size: number } {
  const c = Math.min(8, Math.max(1, count)), rows = c > 3 ? 2 : 1, per = Math.ceil(c / rows), gap = per === 1 ? 0 : Math.min(.86, 1.62 / (per - 1)), size = c === 1 ? .62 : Math.min(.37, gap * .43 || .37);
  return { size, at: Array.from({ length: c }, (_, i) => { const row = Math.floor(i / per), inRow = row === rows - 1 ? c - per * (rows - 1) : per, k = i - row * per; return { x: (k - (inRow - 1) / 2) * gap, y: rows === 1 ? .08 : row ? -.4 : .46 }; }) };
}
