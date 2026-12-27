/** Pictures of the pretend screen without starting a program for each one: Xvfb keeps its dots in a file (-fbdir), and this makes the same kind of JPEG from them as the real helper does. */
import fs from 'node:fs';
const ZIG = [0, 1, 8, 16, 9, 2, 3, 10, 17, 24, 32, 25, 18, 11, 4, 5, 12, 19, 26, 33, 40, 48, 41, 34, 27, 20, 13, 6, 7, 14, 21, 28, 35, 42, 49, 56, 57, 50, 43, 36, 29, 22, 15, 23, 30, 37, 44, 51, 58, 59, 52, 45, 38, 31, 39, 46, 53, 60, 61, 54, 47, 55, 62, 63];
const LQ = [16, 11, 10, 16, 24, 40, 51, 61, 12, 12, 14, 19, 26, 58, 60, 55, 14, 13, 16, 24, 40, 57, 69, 56, 14, 17, 22, 29, 51, 87, 80, 62, 18, 22, 37, 56, 68, 109, 103, 77, 24, 35, 55, 64, 81, 104, 113, 92, 49, 64, 78, 87, 103, 121, 120, 101, 72, 92, 95, 98, 112, 100, 103, 99];
const DC = [0, 1, 5, 1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0, 0], DV = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11], AC = [0, 2, 1, 3, 3, 2, 4, 3, 5, 5, 4, 4, 0, 0, 1, 125];
const AV = [1, 2, 3, 0, 4, 17, 5, 18, 33, 49, 65, 6, 19, 81, 97, 7, 34, 113, 20, 50, 129, 145, 161, 8, 35, 66, 177, 193, 21, 82, 209, 240, 36, 51, 98, 114, 130, 9, 10, 22, 23, 24, 25, 26, 37, 38, 39, 40, 41, 42, 52, 53, 54, 55, 56, 57, 58, 67, 68, 69, 70, 71, 72, 73, 74, 83, 84, 85, 86, 87, 88, 89, 90, 99, 100, 101, 102, 103, 104, 105, 106, 115, 116, 117, 118, 119, 120, 121, 122, 131, 132, 133, 134, 135, 136, 137, 138, 146, 147, 148, 149, 150, 151, 152, 153, 154, 162, 163, 164, 165, 166, 167, 168, 169, 170, 178, 179, 180, 181, 182, 183, 184, 185, 186, 194, 195, 196, 197, 198, 199, 200, 201, 202, 210, 211, 212, 213, 214, 215, 216, 217, 218, 225, 226, 227, 228, 229, 230, 231, 232, 233, 234, 241, 242, 243, 244, 245, 246, 247, 248, 249, 250];
const codes = (n: number[], v: number[]): { c: Uint16Array; l: Uint8Array } => { const c = new Uint16Array(256), l = new Uint8Array(256); let code = 0, k = 0; for (let i = 0; i < 16; i++) { for (let j = 0; j < n[i]!; j++) { c[v[k]!] = code++; l[v[k++]!] = i + 1; } code <<= 1; } return { c, l }; };
const D = codes(DC, DV), A = codes(AC, AV), AAN = [1, 1.387039845, 1.306562965, 1.175875602, 1, 0.785694958, 0.541196100, 0.275899379], SCALE = Float32Array.from({ length: 64 }, (_, i) => AAN[i >> 3]! * AAN[i & 7]! * 8);
/** The quick way to do the cosine transform of eight numbers (Arai, Agui, Nakajima). */
function dct(d: Float32Array, o: number, s: number): void {
  const a = d[o]!, b = d[o + s]!, c = d[o + 2 * s]!, e = d[o + 3 * s]!, f = d[o + 4 * s]!, g = d[o + 5 * s]!, h = d[o + 6 * s]!, i = d[o + 7 * s]!, t0 = a + i, t7 = a - i, t1 = b + h, t6 = b - h, t2 = c + g, t5 = c - g, t3 = e + f, t4 = e - f;
  const p0 = t0 + t3, p3 = t0 - t3, p1 = t1 + t2, p2 = t1 - t2, z1 = (p2 + p3) * 0.707106781; d[o] = p0 + p1; d[o + 4 * s] = p0 - p1; d[o + 2 * s] = p3 + z1; d[o + 6 * s] = p3 - z1;
  const q0 = t4 + t5, q1 = t5 + t6, q2 = t6 + t7, z5 = (q0 - q2) * 0.382683433, z2 = 0.5411961 * q0 + z5, z4 = 1.306562965 * q2 + z5, z3 = q1 * 0.707106781, z11 = t7 + z3, z13 = t7 - z3; d[o + 5 * s] = z13 + z2; d[o + 3 * s] = z13 - z2; d[o + s] = z11 + z4; d[o + 7 * s] = z11 - z4;
}

/** `bgrx`: four bytes a dot, `stride` bytes a line. */
export function writeJpeg(px: Uint8Array, stride: number, x0: number, y0: number, w: number, h: number, q = 70): Buffer {
  const s = q < 50 ? 5000 / q : 200 - q * 2, qt = LQ.map((v) => Math.max(1, Math.min(255, Math.floor((v * s + 50) / 100)))), out = Buffer.allocUnsafe(w * h * 3 + 4096); let o = 0; const put = (...b: number[]): void => { for (const v of b) out[o++] = v; };
  put(0xff, 0xd8, 0xff, 0xdb, 0, 67, 0); for (const z of ZIG) put(qt[z]!); put(0xff, 0xc0, 0, 17, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 17, 0, 2, 17, 0, 3, 17, 0, 0xff, 0xc4, 0, 31, 0, ...DC, ...DV, 0xff, 0xc4, 0, 181, 16, ...AC, ...AV, 0xff, 0xda, 0, 12, 3, 1, 0, 2, 0, 3, 0, 0, 63, 0);
  let acc = 0, n = 0; const bits = (v: number, l: number): void => { acc = (acc << l) | v; n += l; while (n >= 8) { const b = (acc >> (n - 8)) & 255; out[o++] = b; if (b === 255) out[o++] = 0; n -= 8; } acc &= (1 << n) - 1; };
  const last = [0, 0, 0], b = [new Float32Array(64), new Float32Array(64), new Float32Array(64)], co = new Int32Array(64);
  const code = (v: number, sym: number, T: typeof D): void => { const a = v < 0 ? -v : v, l = a ? 32 - Math.clz32(a) : 0; bits(T.c[(sym << 4) | l]!, T.l[(sym << 4) | l]!); if (l) bits(v < 0 ? v + (1 << l) - 1 : v, l); };
  for (let my = 0; my < h; my += 8) for (let mx = 0; mx < w; mx += 8) {
    const [Y, B, R] = b as [Float32Array, Float32Array, Float32Array]; for (let j = 0, k = 0; j < 8; j++) { const line = (y0 + Math.min(h - 1, my + j)) * stride; for (let i = 0; i < 8; i++, k++) { const p = line + (x0 + Math.min(w - 1, mx + i)) * 4, bl = px[p]!, g = px[p + 1]!, r = px[p + 2]!; Y[k] = 0.299 * r + 0.587 * g + 0.114 * bl - 128; B[k] = -0.168736 * r - 0.331264 * g + 0.5 * bl; R[k] = 0.5 * r - 0.418688 * g - 0.081312 * bl; } }
    for (let c = 0; c < 3; c++) {
      const d = b[c]!, f = d[0]!; let flat = true; for (let i = 1; i < 64; i++) if (d[i] !== f) { flat = false; break; }
      if (flat) { const v = Math.round((f * 8) / qt[0]!); code(v - last[c]!, 0, D); last[c] = v; bits(A.c[0]!, A.l[0]!); continue; }
      for (let y = 0; y < 64; y += 8) dct(d, y, 1); for (let x = 0; x < 8; x++) dct(d, x, 8); for (let i = 0; i < 64; i++) co[i] = Math.round(d[i]! / (qt[i]! * SCALE[i]!));
      code(co[0]! - last[c]!, 0, D); last[c] = co[0]!; let run = 0; for (let k = 1; k < 64; k++) { const v = co[ZIG[k]!]!; if (!v) { run++; continue; } while (run > 15) { bits(A.c[0xf0]!, A.l[0xf0]!); run -= 16; } code(v, run, A); run = 0; } if (run) bits(A.c[0]!, A.l[0]!);
    }
  }
  if (n) bits((1 << (8 - n)) - 1, 8 - n); put(0xff, 0xd9); return Buffer.from(out.subarray(0, o));
}
/** The dots of a screen that Xvfb keeps in `<dir>/Xvfb_screen0`. */
export class Frame {
  private fd: number; private at: number; private line: number; private buf = Buffer.alloc(0); readonly w: number; readonly h: number;
  constructor(dir: string) { this.fd = fs.openSync(`${dir}/Xvfb_screen0`, 'r'); const b = Buffer.alloc(100); fs.readSync(this.fd, b, 0, 100, 0); const n = (i: number) => b.readUInt32BE(i * 4); this.w = n(4); this.h = n(5); this.line = n(12); this.at = n(0) + n(19) * 12; if (n(11) !== 32) throw new Error('only screens with 32 bits a dot'); }
  /** half: the middle of each four dots, as the real helper makes it */
  jpeg(x: number, y: number, w: number, h: number, q = 70, half = false): Buffer {
    const need = h * this.line; if (this.buf.length < need) this.buf = Buffer.allocUnsafe(need); fs.readSync(this.fd, this.buf, 0, need, this.at + y * this.line); if (!half) return writeJpeg(this.buf, this.line, x, 0, w, h, q);
    const W = w >> 1, H = h >> 1, b = this.buf, l = this.line, o = new Uint8Array(W * H * 4); for (let j = 0, k = 0; j < H; j++) for (let i = 0, p = j * 2 * l + x * 4; i < W; i++, p += 8, k += 4) for (let c = 0; c < 3; c++) o[k + c] = (b[p + c]! + b[p + 4 + c]! + b[p + l + c]! + b[p + l + 4 + c]!) >> 2; return writeJpeg(o, W * 4, 0, 0, W, H, q);
  }
  close(): void { fs.closeSync(this.fd); }
}
