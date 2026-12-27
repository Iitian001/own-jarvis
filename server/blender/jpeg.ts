/** Reads the pictures the Windows helper sends (baseline JPEG), so our own code can look at the dots. No library: this is all a picture of a window needs. */
export type Pic = { w: number; h: number; /** three bytes for each dot: red, green, blue */ d: Uint8Array };
const ZIG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
/** cos((2x+1)·u·π/16), with the factor each row of the transform wants. */
const COS = new Float32Array(64); for (let u = 0; u < 8; u++) for (let x = 0; x < 8; x++) COS[u * 8 + x] = Math.cos(((2 * x + 1) * u * Math.PI) / 16) * (u ? 0.5 : Math.SQRT1_2 / 2);
type Huff = Int32Array; // 16 bits of what comes next -> (length << 8) | value, 0 = no such code
type Part = { id: number; h: number; v: number; /** the number of its table */ tq: number; q: Int32Array; dc: Huff; ac: Huff; last: number; w: number; out: Uint8Array };

const table = (counts: Uint8Array, vals: Uint8Array): Huff => {
  const t = new Int32Array(65536); let code = 0, k = 0;
  for (let len = 1; len <= 16; len++) { for (let i = 0; i < counts[len - 1]!; i++, code++, k++) t.fill((len << 8) | vals[k]!, code << (16 - len), (code + 1) << (16 - len)); code <<= 1; }
  return t;
};

export function readJpeg(b: Uint8Array): Pic {
  const bad = (why: string): never => { throw new Error(`I cannot read this picture: ${why}`); };
  if (b[0] !== 0xff || b[1] !== 0xd8) bad('not a JPEG');
  const qt: Int32Array[] = [], dc: Huff[] = [], ac: Huff[] = []; let parts: Part[] = [], w = 0, h = 0, every = 0, p = 2;
  for (;;) {
    while (b[p] === 0xff && b[p + 1] === 0xff) p++; if (b[p] !== 0xff) bad('broken'); const m = b[p + 1]!, n = (b[p + 2]! << 8) | b[p + 3]!, s = p + 4, end = p + 2 + n; if (m === 0xd9 || end > b.length) bad('it ends too early');
    if (m === 0xdb) for (let i = s; i < end; ) { const x = b[i++]!, wide = x >> 4, q = new Int32Array(64); for (let k = 0; k < 64; k++) { q[ZIG[k]!] = wide ? (b[i]! << 8) | b[i + 1]! : b[i]!; i += wide ? 2 : 1; } qt[x & 15] = q; }
    else if (m === 0xc4) for (let i = s; i < end; ) { const x = b[i++]!, c = b.subarray(i, i + 16), sum = c.reduce((a, v) => a + v, 0); (x >> 4 ? ac : dc)[x & 15] = table(c, b.subarray(i + 16, i + 16 + sum)); i += 16 + sum; }
    else if (m === 0xc0 || m === 0xc1) { h = (b[s + 1]! << 8) | b[s + 2]!; w = (b[s + 3]! << 8) | b[s + 4]!; if (!w || !h || w * h > 64e6) bad('its size makes no sense'); parts = Array.from({ length: b[s + 5]! }, (_, i) => { const o = s + 6 + i * 3; return { id: b[o]!, h: b[o + 1]! >> 4, v: b[o + 1]! & 15, tq: b[o + 2]!, q: undefined as never, dc: undefined as never, ac: undefined as never, last: 0, w: 0, out: undefined as never }; }); }
    else if (m === 0xdd) every = (b[s]! << 8) | b[s + 1]!;
    else if (m === 0xc2) bad('a kind I do not read'); else if (m === 0xda) { for (let i = 0; i < b[s]!; i++) { const c = parts.find((x) => x.id === b[s + 1 + i * 2]), t = b[s + 2 + i * 2]!; if (!c) return bad('broken'); c.q = qt[c.tq]!; /* only now: the Windows helper writes the tables after the size */ c.dc = dc[t >> 4]!; c.ac = ac[t & 15]!; } p = end; break; }
    p = end;
  }
  if (!parts.length || parts.some((c) => !c.q || !c.dc || !c.ac)) bad('something is missing');
  const H = Math.max(...parts.map((c) => c.h)), V = Math.max(...parts.map((c) => c.v)), across = Math.ceil(w / (8 * H)), down = Math.ceil(h / (8 * V));
  for (const c of parts) { c.w = across * c.h * 8; c.out = new Uint8Array(c.w * down * c.v * 8); }
  let bits = 0, have = 0; const co = new Float32Array(64), tmp = new Float32Array(64), acc = new Float32Array(8);
  const fill = (): void => { while (have <= 16) { let v = 0; if (p < b.length) { v = b[p]!; if (v === 0xff) { if (b[p + 1] === 0) p += 2; else v = 0; } else p++; } bits = ((bits << 8) | v) & 0xffffff; have += 8; } };
  const sym = (t: Huff): number => { fill(); const e = t[(bits >> (have - 16)) & 0xffff]!; if (!e) bad('broken'); have -= e >> 8; return e & 255; };
  const take = (n: number): number => { if (!n) return 0; fill(); have -= n; const v = (bits >> have) & ((1 << n) - 1); return v < 1 << (n - 1) ? v - (1 << n) + 1 : v; };
  const block = (c: Part, x0: number, y0: number): void => {
    co.fill(0); c.last += take(sym(c.dc)); co[0] = c.last * c.q[0]!; let any = false;
    for (let k = 1; k < 64; k++) { const rs = sym(c.ac), s = rs & 15, r = rs >> 4; if (!s) { if (r < 15) break; k += 15; continue; } k += r; if (k > 63) bad('broken'); const z = ZIG[k]!; co[z] = take(s) * c.q[z]!; any = true; }
    const o = c.out, W = c.w; if (!any) { const v = Math.max(0, Math.min(255, Math.round(co[0]! / 8 + 128))); for (let y = 0; y < 8; y++) o.fill(v, (y0 + y) * W + x0, (y0 + y) * W + x0 + 8); return; }
    // Most rows hold nothing but zeros, so only the others are worked out.
    tmp.fill(0); let rows = 0; for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) { const f = co[v * 8 + u]!; if (!f) continue; if (rows & (1 << v)) for (let x = 0; x < 8; x++) tmp[v * 8 + x]! += f * COS[u * 8 + x]!; else { rows |= 1 << v; for (let x = 0; x < 8; x++) tmp[v * 8 + x] = f * COS[u * 8 + x]!; } }
    for (let y = 0; y < 8; y++) {
      acc.fill(128.5); for (let v = 0; v < 8; v++) if (rows & (1 << v)) { const k = COS[v * 8 + y]!, r = v * 8; for (let x = 0; x < 8; x++) acc[x]! += tmp[r + x]! * k; }
      const at = (y0 + y) * W + x0; for (let x = 0; x < 8; x++) { const s = acc[x]!; o[at + x] = s < 0 ? 0 : s > 255 ? 255 : s; }
    }
  };
  for (let n = 0, all = across * down; n < all; n++) {
    if (every && n && n % every === 0) { bits = have = 0; while (p < b.length && !(b[p] === 0xff && b[p + 1]! >= 0xd0 && b[p + 1]! <= 0xd7)) p++; p += 2; for (const c of parts) c.last = 0; }
    const mx = n % across, my = (n / across) | 0; for (const c of parts) for (let v = 0; v < c.v; v++) for (let u = 0; u < c.h; u++) block(c, (mx * c.h + u) * 8, (my * c.v + v) * 8);
  }
  const d = new Uint8Array(w * h * 3), [Y, B, R] = parts as [Part, Part?, Part?]; const put = (v: number): number => (v < 0 ? 0 : v > 255 ? 255 : v);
  const sx = B ? Math.log2(Y.h / B.h) : 0, sy = B ? Math.log2(Y.v / B.v) : 0; if (B && (!Number.isInteger(sx) || !Number.isInteger(sy) || sx < 0 || sy < 0 || R!.h !== B.h || R!.v !== B.v)) bad('a kind I do not read');
  for (let y = 0, i = 0; y < h; y++) for (let x = 0, yy = y * Y.w, cc = B ? (y >> sy) * B.w : 0; x < w; x++, i += 3) {
    const l = Y.out[yy + x]!; if (!B || !R) { d[i] = d[i + 1] = d[i + 2] = l; continue; } const at = cc + (x >> sx), cb = B.out[at]! - 128, cr = R.out[at]! - 128;
    if (!cb && !cr) { d[i] = d[i + 1] = d[i + 2] = l; continue; } d[i] = put(l + 1.402 * cr + 0.5); d[i + 1] = put(l - 0.344136 * cb - 0.714136 * cr + 0.5); d[i + 2] = put(l + 1.772 * cb + 0.5);
  }
  return { w, h, d };
}
