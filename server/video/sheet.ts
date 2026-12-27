/** Small pictures of a video side by side, each with its time. So the model can see what is in a recording, and how a result really looks. */
import { BASE, run, type Program } from './ffmpeg.ts';
import { input, type Source } from './files.ts';
import { HDR } from './chain.ts';
import { block, writePng, type Pixels } from '../poster/picture.ts';

/** Five rows of three points for each figure. */
const FONT: Record<string, number[]> = { 0: [7, 5, 5, 5, 7], 1: [2, 6, 2, 2, 7], 2: [7, 1, 7, 4, 7], 3: [7, 1, 7, 1, 7], 4: [5, 5, 7, 1, 1], 5: [7, 4, 7, 1, 7], 6: [7, 4, 7, 5, 7], 7: [7, 1, 1, 2, 2], 8: [7, 5, 7, 5, 7], 9: [7, 5, 7, 1, 7], ':': [0, 2, 0, 2, 0], '.': [0, 0, 0, 0, 2] };
export const clock = (s: number): string => { const t = Math.max(0, Math.round(s * 10) / 10), m = Math.floor(t / 60); return `${m}:${(t - m * 60).toFixed(1).padStart(4, '0')}`; };
function label(p: Pixels, text: string, x: number, y: number, k: number): void { block(p, '#000000', x, y, (text.length * 4 + 1) * k, 7 * k); for (const [i, c] of [...text].entries()) for (const [r, row] of (FONT[c] ?? []).entries()) for (let b = 0; b < 3; b++) if (row & (4 >> b)) block(p, '#ffffff', x + (i * 4 + 1 + b) * k, y + (1 + r) * k, k, k); }
/** One picture at a time of the video, as small raw points. Black when there is none. */
async function shot(p: Program, s: Source, at: number, w: number, h: number, signal: AbortSignal): Promise<Buffer> { const r = await run(p.ffmpeg, [...BASE, ...input(s, '-ss', String(Math.max(0, Math.min(at, s.seconds - 0.05)))), '-frames:v', '1', '-an', '-vf', `${s.hdr ? HDR : ''}scale=${w}:${h}:flags=area,format=rgb24`, '-f', 'rawvideo', 'pipe:1'], { signal, ms: 60_000, max: w * h * 3 + 1000 }).catch((e: unknown) => { signal.throwIfAborted(); void e; return { out: Buffer.alloc(0) }; }); return r.out.length === w * h * 3 ? r.out : Buffer.alloc(w * h * 3); }
export type Sheet = { png: Buffer; times: number[]; /** pictures that are nothing but black, or could not be read */ dark: number[] };
export async function contactSheet(p: Program, s: Source, times: number[], signal: AbortSignal): Promise<Sheet> {
  const tall = s.h > s.w, many = times.length, across = Math.min(many, tall ? (many > 12 ? 8 : 6) : many > 12 ? 5 : many > 6 ? 4 : 3), long = Math.floor(1500 / across), w = Math.max(16, Math.floor(Math.min(long, tall ? 230 : 480) / 2) * 2), h = Math.max(16, Math.round((w * s.h) / s.w / 2) * 2), gap = 4, rows = Math.ceil(many / across), out: Pixels = { w: across * (w + gap) + gap, h: rows * (h + gap) + gap, data: new Uint8Array((across * (w + gap) + gap) * (rows * (h + gap) + gap) * 3).fill(40) }, dark: number[] = []; let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => { while (next < many) { const i = next++, b = await shot(p, s, times[i]!, w, h, signal), x = gap + (i % across) * (w + gap), y = gap + Math.floor(i / across) * (h + gap); let most = 0; for (let k = 0; k < b.length; k += 7) most = Math.max(most, b[k]!); if (most < 24) dark.push(times[i]!); for (let r = 0; r < h; r++) out.data.set(b.subarray(r * w * 3, (r + 1) * w * 3), ((y + r) * out.w + x) * 3); label(out, clock(times[i]!), x, y, w > 200 ? 3 : 2); } }));
  return { png: writePng(out), times, dark: dark.sort((a, b) => a - b) };
}
/** Moments spread evenly over the stretch, not exactly at its ends. */
export const spread = (from: number, to: number, n: number): number[] => Array.from({ length: n }, (_, i) => Math.round((from + ((to - from) * (i + 0.5)) / n) * 100) / 100);
