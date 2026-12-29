/** Test videos that tell which picture they are: the number of the frame stands in it as twelve black and white fields. So a cut can be checked to the frame. */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { findProgram, type Program } from '../../server/video/ffmpeg.ts';
import { PlanInput, type PlanIn } from '../../server/video/plan.ts';
import { make, type Made } from '../../server/video/render.ts';
import type { Places } from '../../server/tools/places.ts';
import { tempDir } from '../helpers.ts';

if (process.platform !== 'win32' && fs.existsSync('/opt/pw-browsers/chromium')) process.env.JARVIS_CHECK_BROWSER ??= '/opt/pw-browsers/chromium';
export const signal = new AbortController().signal, dir = tempDir(), BITS = 12;
export const program: Program | undefined = await findProgram(path.join(dir, 'none'), signal);
/** Every test that needs ffmpeg says so, instead of passing without it. */
export const need = program ? {} : { skip: 'no ffmpeg 6 or newer on this computer' };
export const places = { own: dir, expand: (p: string) => (path.isAbsolute(p) ? p : path.join(dir, p)), allow: (p: string) => { const f = path.isAbsolute(p) ? p : path.join(dir, p); if (!f.startsWith(dir)) throw new Error('Jarvis may not use that.'); return f; }, roots: () => [dir], isOwn: () => false, hidden: () => false } as unknown as Places;
/** Frame n: the top half says n, the lower half is grey. Sound: quiet, or a tone in the stretches given. */
export async function counted(name: string, o: { frames: number; fps?: number; w?: number; h?: number; tones?: [number, number][]; code?: string[] }): Promise<string> {
  const { frames, fps = 25, w = 480, h = 320 } = o, f = path.join(dir, name), wav = path.join(dir, `${name}.raw`), n = Math.round((frames / fps) * 48_000), pcm = Buffer.alloc(n * 2); if (o.tones) { for (let i = 0; i < n; i++) if (o.tones.some(([a, b]) => i / 48_000 >= a && i / 48_000 < b)) pcm.writeInt16LE(Math.round(9000 * Math.sin((2 * Math.PI * 440 * i) / 48_000)), i * 2); fs.writeFileSync(wav, pcm); }
  const p = spawn(program!.ffmpeg, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${w}x${h}`, '-r', String(fps), '-i', 'pipe:0', ...(o.tones ? ['-f', 's16le', '-ar', '48000', '-ac', '1', '-i', wav] : []), ...(o.code ?? ['-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '12', '-g', '60']), '-pix_fmt', 'yuv420p', ...(o.tones ? ['-c:a', 'aac', '-shortest'] : []), f], { stdio: ['pipe', 'inherit', 'inherit'] });
  for (let i = 0; i < frames; i++) { const b = Buffer.alloc(w * h, 90); for (let x = 0; x < w; x++) { const on = (i >> Math.floor((x * BITS) / w)) & 1; for (let y = 0; y < h / 2; y++) b[y * w + x] = on ? 235 : 16; } if (!p.stdin.write(b)) await new Promise((q) => p.stdin.once('drain', q)); }
  p.stdin.end(); await new Promise<void>((ok, no) => p.once('close', (c) => (c ? no(new Error(`ffmpeg ${c}`)) : ok()))); fs.rmSync(wav, { force: true }); return f;
}
/** The numbers that stand in the pictures of a result. -1: no clear number (a change from one clip to the next). */
export function numbers(file: string, line = 0.25): number[] {
  const [w, h] = execFileSync(program!.ffprobe, ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file]).toString().trim().split(',').map(Number) as [number, number], b = execFileSync(program!.ffmpeg, ['-v', 'error', '-i', file, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { maxBuffer: 2e9 }), out: number[] = [];
  for (let o = 0; o + w * h <= b.length; o += w * h) { let n = 0, bad = false; for (let k = 0; k < BITS; k++) { const v = b[o + Math.floor(h * line) * w + Math.floor(((k + 0.5) * w) / BITS)]!; if (v > 170) n |= 1 << k; else if (v > 80) bad = true; } out.push(bad ? -1 : n); } return out;
}
/** Loudness of a stretch of the result, in decibels below the loudest possible. */
export function level(file: string, from: number, to: number): number { const b = execFileSync(program!.ffmpeg, ['-v', 'error', '-i', file, '-ss', String(from), '-t', String(to - from), '-ac', '1', '-ar', '48000', '-f', 's16le', '-'], { maxBuffer: 1e9 }); let s = 0; for (let i = 0; i + 1 < b.length; i += 2) s += (b.readInt16LE(i) / 32_768) ** 2; return 10 * Math.log10(s / Math.max(1, b.length / 2) + 1e-10); }
export const video = (plan: PlanIn, stop: AbortSignal = signal, note: (s: string) => void = () => {}): Promise<Made> => { const data = path.join(dir, 'data'); fs.mkdirSync(data, { recursive: true }); return make(PlanInput.parse(plan), { program: program!, places, data, signal: stop, note }); };
export const range = (a: number, b: number): number[] => Array.from({ length: b - a }, (_, i) => a + i);
