/** Reads a saved PNG and tells whether what was drawn is really in it. Our own small reader: the program needs no picture library for it. */
import zlib from 'node:zlib';
import type { Shape } from './scene.ts';

export type Pixels = { w: number; h: number; /** three bytes for each pixel */ data: Uint8Array };
export function readPng(b: Buffer): Pixels {
  if (b.length < 45 || b.readUInt32BE(0) !== 0x89504e47) throw new Error('That is not a PNG file.'); let at = 8, w = 0, h = 0, depth = 0, kind = 0, lace = 0, pal: Buffer | undefined; const parts: Buffer[] = [];
  while (at + 12 <= b.length) { const n = b.readUInt32BE(at), t = b.toString('latin1', at + 4, at + 8), d = b.subarray(at + 8, at + 8 + n); at += n + 12; if (t === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]!; kind = d[9]!; lace = d[12]!; } else if (t === 'PLTE') pal = d; else if (t === 'IDAT') parts.push(d); else if (t === 'IEND') break; }
  const each = ({ 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 } as Record<number, number>)[kind]; if (!each || depth !== 8 || lace || w < 1 || h < 1 || w * h > 60e6 || (kind === 3 && !pal)) throw new Error('I cannot read this kind of PNG file.');
  const raw = zlib.inflateSync(Buffer.concat(parts), { maxOutputLength: h * (w * each + 1) }), row = w * each, out = new Uint8Array(w * h * 3); let prev = new Uint8Array(row), cur = new Uint8Array(row);
  for (let y = 0, p = 0; y < h; y++) {
    const f = raw[p++]!; for (let i = 0; i < row; i++) { const x = raw[p++]!, a = i >= each ? cur[i - each]! : 0, u = prev[i]!, c = i >= each ? prev[i - each]! : 0; let add = 0; if (f === 1) add = a; else if (f === 2) add = u; else if (f === 3) add = (a + u) >> 1; else if (f === 4) { const q = a + u - c, qa = Math.abs(q - a), qu = Math.abs(q - u), qc = Math.abs(q - c); add = qa <= qu && qa <= qc ? a : qu <= qc ? u : c; } cur[i] = x + add; }
    for (let x = 0; x < w; x++) { const s = x * each, o = (y * w + x) * 3; if (kind === 3) { const k = cur[s]! * 3; out[o] = pal![k]!; out[o + 1] = pal![k + 1]!; out[o + 2] = pal![k + 2]!; } else if (kind === 0 || kind === 4) out[o] = out[o + 1] = out[o + 2] = cur[s]!; else { out[o] = cur[s]!; out[o + 1] = cur[s + 1]!; out[o + 2] = cur[s + 2]!; } }
    [prev, cur] = [cur, prev];
  }
  return { w, h, data: out };
}
/** A picture as a PNG file. */
export function writePng(p: Pixels): Buffer {
  const part = (t: string, d: Buffer): Buffer => { const b = Buffer.alloc(d.length + 12); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(zlib.crc32(b.subarray(4, 8 + d.length)), 8 + d.length); return b; }, head = Buffer.alloc(13); head.writeUInt32BE(p.w, 0); head.writeUInt32BE(p.h, 4); head[8] = 8; head[9] = 2;
  const raw = Buffer.alloc(p.h * (p.w * 3 + 1)); for (let y = 0; y < p.h; y++) raw.set(p.data.subarray(y * p.w * 3, (y + 1) * p.w * 3), y * (p.w * 3 + 1) + 1);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10]), part('IHDR', head), part('IDAT', zlib.deflateSync(raw)), part('IEND', Buffer.alloc(0))]);
}
/** One filled block of colour. */
export function block(p: Pixels, c: string, x: number, y: number, w: number, h: number): void { const v = num(c); for (let b = Math.max(0, y); b < Math.min(p.h, y + h); b++) for (let a = Math.max(0, x); a < Math.min(p.w, x + w); a++) p.data.set(v, (b * p.w + a) * 3); }
export const num = (c: string): [number, number, number] => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
export const near = (p: Pixels, x: number, y: number, c: string, off = 10): boolean => { const o = (y * p.w + x) * 3, [r, g, b] = num(c); return x >= 0 && y >= 0 && x < p.w && y < p.h && Math.abs(p.data[o]! - r) <= off && Math.abs(p.data[o + 1]! - g) <= off && Math.abs(p.data[o + 2]! - b) <= off; };
/** Is this point well inside the shape? `m` pixels away from its edge, because the edge itself is soft. */
export function covers(s: Shape, x: number, y: number, m = 0): boolean {
  if (s.k === 'rect') { const [a, b, w, h] = s.at; return x >= a + m && y >= b + m && x < a + w - m && y < b + h - m; }
  if (s.k === 'oval') { const [a, b, w, h] = s.at, rx = w / 2 - m, ry = h / 2 - m; return rx > 0 && ry > 0 && ((x - a - w / 2) / rx) ** 2 + ((y - b - h / 2) / ry) ** 2 <= 1; }
  let ins = false, d = Infinity; for (let i = 0, j = s.p.length - 1; i < s.p.length; j = i++) { const [ax, ay] = s.p[i]!, [bx, by] = s.p[j]!; if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) ins = !ins; const l = (bx - ax) ** 2 + (by - ay) ** 2, t = l ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / l)) : 0; d = Math.min(d, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay))); }
  return m >= 0 ? ins && d >= m : ins || d <= -m;
}
/** The rows a shape covers: y, from x, to x. */
export function rows(s: Shape, w: number, h: number, see: (o: number, n: number) => void): void {
  if (s.k !== 'poly') {
    const [x, y, a, b] = s.at, round = s.k === 'oval'; for (let v = Math.max(0, Math.ceil(y - .5)); v < Math.min(h, y + b - .5); v++) { const t = round ? 1 - ((v + .5 - y - b / 2) / (b / 2)) ** 2 : 1; if (t <= 0) continue; const r = round ? (a / 2) * Math.sqrt(t) : a / 2, m = x + a / 2, x0 = Math.max(0, Math.ceil(m - r - .5)), x1 = Math.min(w, Math.ceil(m + r - .5)); if (x1 > x0) see(v * w + x0, x1 - x0); } return;
  }
  const p = s.p; let top = Infinity, low = -Infinity; for (const q of p) { top = Math.min(top, q[1]); low = Math.max(low, q[1]); }
  for (let v = Math.max(0, Math.ceil(top - .5)); v < Math.min(h, low); v++) { const at = v + .5, cut: number[] = []; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [ax, ay] = p[i]!, [bx, by] = p[j]!; if (ay > at !== by > at) cut.push(((bx - ax) * (at - ay)) / (by - ay) + ax); } cut.sort((a, b) => a - b); for (let i = 0; i + 1 < cut.length; i += 2) { const x0 = Math.max(0, Math.ceil(cut[i]! - .5)), x1 = Math.min(w, Math.ceil(cut[i + 1]! - .5)); if (x1 > x0) see(v * w + x0, x1 - x0); } }
}
const box = (s: Shape): [number, number, number, number] => { if (s.k !== 'poly') return s.at; const x = s.p.map((p) => p[0]), y = s.p.map((p) => p[1]); return [Math.min(...x), Math.min(...y), Math.max(...x) - Math.min(...x), Math.max(...y) - Math.min(...y)]; };
/** Which of these shapes are not in the picture as they should be: the first one on, because later ones lie on top. Points under a later shape or near its edge tell nothing. */
const AROUND = [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [2, -2], [-2, 2], [-2, -2]] as const;
export type Wrong = { i: number; /** how much of it is wrong, in pixels */ area: number };
/** How much of two pictures of one size is the same, from 0 to 1. An edge may lie one point beside its place. */
export function alike(a: Pixels, b: Pixels): number {
  if (a.w !== b.w || a.h !== b.h) return 0; const { w, h } = a, one = (x: Pixels, i: number, y: Pixels, k: number): boolean => Math.abs(x.data[i]! - y.data[k]!) + Math.abs(x.data[i + 1]! - y.data[k + 1]!) + Math.abs(x.data[i + 2]! - y.data[k + 2]!) < 60; let ok = 0;
  const near = (x: Pixels, y: Pixels, u: number, v: number): boolean => { const i = (v * w + u) * 3; if (one(x, i, y, i)) return true; for (let q = Math.max(0, v - 1); q <= Math.min(h - 1, v + 1); q++) for (let r = Math.max(0, u - 1); r <= Math.min(w - 1, u + 1); r++) if (one(x, i, y, (q * w + r) * 3)) return true; return false; };
  for (let v = 0; v < h; v++) for (let u = 0; u < w; u++) if (near(a, b, u, v) && near(b, a, u, v)) ok++; return ok / (w * h); // both ways, or a line that is missing would go unseen
}
export function missing(p: Pixels, shapes: Shape[], off = 10, /** small forms count too, and a small wrong place in a large one */ strict = false, /** what is right of this is cut off in the end and does not count */ wide = p.w): Wrong[] {
  // Which form is on top at each point: with a thousand forms, asking each one for each point held Jarvis up for 9 seconds.
  const bad: Wrong[] = [], { w: W, h: H } = p, top = new Int32Array(W * H).fill(-1); for (const [i, s] of shapes.entries()) rows(s, W, H, (o, n) => top.fill(i, o, o + n)); const own = (i: number, x: number, y: number): boolean => x < 0 || y < 0 || x >= W || y >= H || top[y * W + x] === i;
  for (const [i, s] of shapes.entries()) {
    const [x0, y0, w, h] = box(s); if (Math.min(w, h) < (strict ? 9 : 18)) continue; /* a small dot is mostly edge, and painting it again changes nothing */ const step = strict ? 2 : Math.max(2, Math.floor(Math.sqrt((w * h) / 900))); let ok = 0, all = 0;
    for (let y = Math.max(1, Math.round(y0)); y < Math.min(H - 1, y0 + h); y += step) for (let x = Math.max(1, Math.round(x0)); x < Math.min(W - 1, wide - 1, x0 + w); x += step) { if (top[y * W + x] !== i || !AROUND.every(([a, b]) => own(i, x + a, y + b))) continue; all++; if (near(p, x, y, s.c, off)) ok++; }
    if (all >= 3 && (ok < all * 0.8 || (strict && (all - ok) * step * step > 120))) bad.push({ i, area: (all - ok) * step * step });
  }
  return bad;
}
/** Which forms are painted again, in their order: the wrong ones, and of the later ones only those that lie on top of them. A camera portrait was painted nearly twice because of 16 of 300 forms (laptop, 29 Dec 2026). A form that is only a little wrong and lies under half the picture is left as it is: what would have to be painted over it costs minutes, and nobody sees the difference. */
export function mend(shapes: Shape[], bad: Wrong[], sheet: number): number[] {
  const boxes = shapes.map(box), known = new Map<number, boolean>(), on = (k: number, j: number): boolean => { const id = k * shapes.length + j; let v = known.get(id); if (v === undefined) known.set(id, (v = lies(k, j))); return v; }, lies = (k: number, j: number): boolean => { // does k lie on j?
    const [a, b, w, h] = boxes[k]!, [c, d, u, v] = boxes[j]!, x0 = Math.max(a, c), y0 = Math.max(b, d), x1 = Math.min(a + w, c + u), y1 = Math.min(b + h, d + v); if (x1 - x0 < 4 || y1 - y0 < 4) return false; const sx = Math.max(3, (x1 - x0) / 24), sy = Math.max(3, (y1 - y0) / 24);
    for (let y = y0 + 2; y < y1; y += sy) for (let x = x0 + 2; x < x1; x += sx) if (covers(shapes[k]!, x, y, 1) && covers(shapes[j]!, x, y, 1)) return true; return false; };
  const again = new Set<number>(), room = Math.max(20, shapes.length * 0.2);
  for (const { i, area } of [...bad].sort((a, b) => b.area - a.area)) { const more = new Set([...again, i]); const small = area <= sheet * 0.01; for (let k = i + 1; k < shapes.length && !(small && more.size > room); k++) if (!more.has(k) && [...more].some((j) => j < k && on(k, j))) more.add(k); if (!small || more.size <= room) for (const k of more) again.add(k); }
  return [...again].sort((a, b) => a - b);
}
/** Where the pixels of this colour are inside a box: its real edges, and how many. */
export function find(p: Pixels, c: string, [x0, y0, w, h]: [number, number, number, number], off = 24): { x: number; y: number; w: number; h: number; n: number } | undefined {
  let a = Infinity, b = Infinity, x1 = -1, y1 = -1, n = 0; for (let y = Math.max(0, Math.round(y0)); y < Math.min(p.h, y0 + h); y++) for (let x = Math.max(0, Math.round(x0)); x < Math.min(p.w, x0 + w); x++) if (near(p, x, y, c, off)) { n++; a = Math.min(a, x); x1 = Math.max(x1, x); b = Math.min(b, y); y1 = Math.max(y1, y); } return n ? { x: a, y: b, w: x1 - a + 1, h: y1 - b + 1, n } : undefined;
}
/** How wide letters are, read from the font file itself: in capitals' height = 1. Undefined: the file is not as expected. */
export function font(b: Buffer): { width(s: string): number; /** size of the font for capitals one pixel high; from the top of the line to the top of a capital; both in capitals */ em: number; above: number } | undefined {
  try {
    const n = b.readUInt16BE(4), t = new Map<string, number>(); for (let i = 0; i < n; i++) t.set(b.toString('latin1', 12 + i * 16, 16 + i * 16), b.readUInt32BE(20 + i * 16)); const head = t.get('head')!, hhea = t.get('hhea')!, hmtx = t.get('hmtx')!, cmap = t.get('cmap')!, glyf = t.get('glyf')!, loca = t.get('loca')!;
    const em = b.readUInt16BE(head + 18), long = b.readInt16BE(head + 50), many = b.readUInt16BE(hhea + 34); let sub = 0; for (let i = 0; i < b.readUInt16BE(cmap + 2); i++) { const o = cmap + b.readUInt32BE(cmap + 8 + i * 8); if (b.readUInt16BE(cmap + 4 + i * 8) === 3 && b.readUInt16BE(o) === 4) sub = o; } if (!sub) return undefined; const seg = b.readUInt16BE(sub + 6);
    const glyph = (c: number): number => { for (let i = 0; i < seg; i += 2) { const end = b.readUInt16BE(sub + 14 + i), start = b.readUInt16BE(sub + 16 + seg + i); if (c > end) continue; if (c < start) return 0; const d = b.readUInt16BE(sub + 16 + seg * 2 + i), ro = sub + 16 + seg * 3 + i, r = b.readUInt16BE(ro); return r ? b.readUInt16BE(ro + r + (c - start) * 2) && (b.readUInt16BE(ro + r + (c - start) * 2) + d) & 0xffff : (c + d) & 0xffff; } return 0; };
    const h = glyph(72), cap = b.readInt16BE(glyf + (long ? b.readUInt32BE(loca + h * 4) : b.readUInt16BE(loca + h * 2) * 2) + 8), adv = (g: number): number => b.readUInt16BE(hmtx + Math.min(g, many - 1) * 4); if (!(cap > em / 4)) return undefined; const os2 = t.get('OS/2'), up = os2 ? b.readUInt16BE(os2 + 74) : b.readInt16BE(hhea + 4);
    return { width: (s) => [...s].reduce((a, c) => a + adv(glyph(c.codePointAt(0)!)), 0) / cap, em: em / cap, above: (up - cap) / cap };
  } catch { return undefined; }
}
