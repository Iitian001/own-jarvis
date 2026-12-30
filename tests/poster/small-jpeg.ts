/** Writes a picture as a baseline JPEG, as the Windows helper does. TESTS ONLY: every colour in full size, fine tables, no hurry. */
import type { Pixels } from '../../server/poster/picture.ts';
const ZIG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63], Q = 6;
const COS = Array.from({ length: 64 }, (_, i) => Math.cos(((2 * (i & 7) + 1) * (i >> 3) * Math.PI) / 16) * (i >> 3 ? 0.5 : Math.SQRT1_2 / 2));
/** Two tables with codes of one length: 12 sizes in 4 bits, and all pairs of run and size in 8 bits. */
const DC = Array.from({ length: 12 }, (_, i) => i), AC = [0x00, 0xf0, ...Array.from({ length: 160 }, (_, i) => ((i / 10) | 0) * 16 + (i % 10) + 1)];
export function jpeg({ w, h, data }: Pixels): Buffer {
  const seg = (m: number, b: number[]): number[] => [0xff, m, (b.length + 2) >> 8, (b.length + 2) & 255, ...b], counts = (len: number, n: number): number[] => Array.from({ length: 16 }, (_, i) => (i + 1 === len ? n : 0));
  const head = [0xff, 0xd8, ...seg(0xdb, [0, ...Array<number>(64).fill(Q)]), ...seg(0xc0, [8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0]), ...seg(0xc4, [0, ...counts(4, 12), ...DC]), ...seg(0xc4, [0x10, ...counts(8, AC.length), ...AC]), ...seg(0xda, [3, 1, 0, 2, 0, 3, 0, 0, 63, 0])];
  const out: number[] = []; let acc = 0, have = 0; const put = (v: number, n: number): void => { for (let i = n - 1; i >= 0; i--) { acc = (acc << 1) | ((v >> i) & 1); if (++have === 8) { out.push(acc); if (acc === 255) out.push(0); acc = have = 0; } } };
  const place = new Map(AC.map((v, i) => [v, i])), size = (v: number): number => (v ? 32 - Math.clz32(Math.abs(v)) : 0), bits = (v: number, n: number): void => { put(v < 0 ? v + (1 << n) - 1 : v, n); }, last = [0, 0, 0], s = new Float64Array(64), t = new Float64Array(64), F = new Float64Array(64);
  for (let y = 0; y < h; y += 8) for (let x = 0; x < w; x += 8) for (let c = 0; c < 3; c++) {
    let flat = true; for (let i = 0; i < 64; i++) { const o = (Math.min(h - 1, y + (i >> 3)) * w + Math.min(w - 1, x + (i & 7))) * 3, r = data[o]!, g = data[o + 1]!, b = data[o + 2]!; s[i] = c === 0 ? 0.299 * r + 0.587 * g + 0.114 * b - 128 : c === 1 ? -0.168736 * r - 0.331264 * g + 0.5 * b : 0.5 * r - 0.418688 * g - 0.081312 * b; if (s[i] !== s[0]) flat = false; }
    if (flat) { F.fill(0); F[0] = s[0]! * 8; } else { for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) { let a = 0; for (let k = 0; k < 8; k++) a += s[v * 8 + k]! * COS[u * 8 + k]!; t[v * 8 + u] = a; } for (let v = 0; v < 8; v++) for (let u = 0; u < 8; u++) { let a = 0; for (let k = 0; k < 8; k++) a += t[k * 8 + u]! * COS[v * 8 + k]!; F[v * 8 + u] = a; } }
    const z = ZIG.map((k) => Math.round(F[k]! / Q)), d = z[0]! - last[c]!; last[c] = z[0]!; const n = size(d); put(n, 4); bits(d, n); let run = 0, end = 63; while (end > 0 && !z[end]) end--;
    for (let k = 1; k <= end; k++) { if (!z[k]) { run++; continue; } while (run > 15) { put(place.get(0xf0)!, 8); run -= 16; } const m = size(z[k]!); put(place.get(run * 16 + m)!, 8); bits(z[k]!, m); run = 0; } if (end < 63) put(0, 8);
  }
  if (have) put(127, 8 - have); return Buffer.concat([Buffer.from(head), Buffer.from(out), Buffer.from([0xff, 0xd9])]);
}
