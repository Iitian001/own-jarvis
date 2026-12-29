/** All that is heard: the sound of the clips, music that makes room for words, and single sounds. Added up here, sample by sample, block by block; ffmpeg only reads the files and sets the loudness at the end. */
import fs from 'node:fs';
import path from 'node:path';
import type { Readable } from 'node:stream';
import { BASE, ONLY, run, type Program } from './ffmpeg.ts';
import { input, type Source } from './files.ts';
import { lead, RATE, sound, tune } from './music.ts';
import { BadPlan, type Plan } from './plan.ts';
import { duck, LISTEN, levels, speaking, type Stretch } from './speech.ts';
import { seconds, type Frame, type Part } from './timeline.ts';

const LONG = 1_800_000, STILL = 90_000, OWN_LONGEST = 600, HALF = 0.5;
type Base = { program: Program; signal: AbortSignal };
/** Speed without a change of the voice's height. One filter does at most double or half. */
const tempo = (v: number): string => { const l: string[] = []; let x = v; while (x > 2) { l.push('atempo=2'); x /= 2; } while (x < 0.5) { l.push('atempo=0.5'); x *= 2; } l.push(`atempo=${x.toFixed(6)}`); return `${l.join(',')},`; };
const pcm = (s: Source, from: number, long: number | undefined, speed = 1, out = ['-ar', String(RATE), '-ac', '2']): string[] => [...BASE, ...input(s, '-ss', String(from), ...(long ? ['-t', String(long)] : [])), '-map', '0:a:0', '-vn', '-af', `aresample=async=1:first_pts=0,${speed === 1 ? '' : tempo(speed)}anull`, ...out, '-f', 's16le', 'pipe:1'];
/** Whole samples only: a block from a pipe may end in the middle of one. */
async function* blocks(from: Readable, size = 4): AsyncGenerator<Int16Array> { let rest = Buffer.alloc(0); for await (const c of from) { const b = Buffer.concat([rest, c as Buffer]), n = b.length - (b.length % size); rest = b.subarray(n); if (n) yield new Int16Array(new Uint8Array(b.subarray(0, n)).buffer); } }
/** The loudness of a recording, stretch by stretch, to find the words in it. */
export async function listen(b: Base, s: Source, from: number, to: number): Promise<Float32Array> {
  const all: Float32Array[] = []; let left = new Int16Array(0); const step = LISTEN / 50;
  await run(b.program.ffmpeg, pcm(s, from, to - from, 1, ['-ar', String(LISTEN), '-ac', '1']), { signal: b.signal, ms: LONG, take: async (r) => { for await (const x of blocks(r, 2)) { const y = new Int16Array(left.length + x.length); y.set(left); y.set(x, left.length); const n = y.length - (y.length % step); all.push(levels(y.subarray(0, n), step)); left = y.slice(n); } } });
  const o = new Float32Array(all.reduce((a, x) => a + x.length, 0)); let at = 0; for (const x of all) { o.set(x, at); at += x.length; } return o;
}
/** Loudness as people hear it (LUFS), and the highest peak. Undefined: there is nothing to hear. */
export async function loudness(b: Base, args: string[], first = ''): Promise<{ lufs: number; peak: number } | undefined> {
  const r = await run(b.program.ffmpeg, ['-hide_banner', '-nostdin', '-loglevel', 'info', '-nostats', ...args, '-vn', '-af', `${first ? `${first},` : ''}ebur128=peak=true:framelog=quiet`, '-f', 'null', '-'], { signal: b.signal, ms: LONG }), end = r.err.slice(r.err.lastIndexOf('Summary:')), lufs = Number(/I:\s+(-?[\d.]+|-inf) LUFS/.exec(end)?.[1]), peak = Number(/Peak:\s+(-?[\d.]+|-inf) dBFS/.exec(end)?.[1]); return Number.isFinite(lufs) && lufs > -69 ? { lufs, peak: Number.isFinite(peak) ? peak : 0 } : undefined;
}
const RAW = ['-f', 's16le', '-ar', String(RATE), '-ac', '2'], raw = (f: string): string[] => [...ONLY, ...RAW, '-i', `file:${f}`], db = (x: number): number => 10 ** (x / 20);

export type Mixed = { file: string; /** filters for the last step */ last: string; speech: Stretch[]; notes: string[] };
/** Undefined: the video is silent. */
export async function mixdown(b: Base, plan: Plan, parts: Part[], starts: number[], f: Frame, dir: string, files: { music?: Source; sounds: (Source | undefined)[] }): Promise<Mixed | undefined> {
  const total = seconds(starts.at(-1)!, f.fps), n = Math.round(total * RATE), notes: string[] = [], heard = parts.some((p) => p.volume > 0); if (!heard && !plan.music && !plan.sounds.length) return undefined;
  const disk = await fs.promises.statfs(dir).catch(() => undefined); if (disk && disk.bavail * disk.bsize < n * 12 + 500e6) throw new Error('There is too little room on the disk for this video.');
  const voice = path.join(dir, 'clips.raw'); await fs.promises.writeFile(voice, ''); await fs.promises.truncate(voice, n * 4); const v = await fs.promises.open(voice, 'r+'), db20: number[] = [];
  try {
    for (const [i, p] of parts.entries()) { if (!p.volume) continue; b.signal.throwIfAborted(); const at0 = Math.round(seconds(p.start, f.fps) * RATE), long = Math.round(seconds(p.frames, f.fps) * RATE), soft = Math.round(0.005 * RATE), up = p.fade ? Math.round(seconds(p.fade, f.fps) * RATE) : soft, next = parts[i + 1]?.fade ?? 0, down = next ? Math.round(seconds(next, f.fps) * RATE) : soft; let k = 0;
      // A few thousandths of a second at both ends keep a cut from clicking. Where clips lie over each other, one goes as the other comes.
      await run(b.program.ffmpeg, pcm(p.src!, p.from, (long / RATE) * p.speed + 0.1, p.speed), { signal: b.signal, ms: LONG, take: async (r) => { for await (const x of blocks(r)) { const m = Math.min(x.length / 2, long - k, n - at0 - k); if (m <= 0) continue; for (let j = 0; j < m; j++) { const t = k + j, g = p.volume * Math.sqrt(Math.min(1, (t + 1) / up)) * Math.sqrt(Math.min(1, Math.max(0, long - t) / down)); x[j * 2] = clip(x[j * 2]! * g); x[j * 2 + 1] = clip(x[j * 2 + 1]! * g); }
        const o = Buffer.from(x.buffer, 0, m * 4), pos = (at0 + k) * 4; if (p.fade && k < up) { const old = Buffer.alloc(o.length); await v.read(old, 0, old.length, pos); for (let j = 0; j < m * 2; j++) x[j] = clip(x[j]! + old.readInt16LE(j * 2)); } await v.write(o, 0, o.length, pos); k += m; } } });
    }
    const buf = Buffer.alloc(RATE * 4); for (let at = 0; heard && at < n; at += RATE) { const { bytesRead } = await v.read(buf, 0, buf.length, at * 4); db20.push(...levels(new Int16Array(new Uint8Array(buf.subarray(0, bytesRead - (bytesRead % 4))).buffer), (RATE / 50) * 2)); }
    const speech = heard ? speaking(Float32Array.from(db20), { gap: 0.9, least: 0.2 }) : [], own = heard ? await loudness(b, raw(voice)) : undefined;
    let mus: { file: fs.promises.FileHandle; n: number; gain: number } | undefined; const m = plan.music;
    if (m) {
      const file = path.join(dir, 'music.raw'); if (m.own) { if (total > OWN_LONGEST) throw new BadPlan(`My own music is at most ${OWN_LONGEST / 60} minutes long. Use a music file, or make the video shorter.`); const x = tune(m.own, total, plan.clips[0]?.type === 'scene' && plan.clips[0].scene === 'intro' ? seconds(starts[1] ?? 0, f.fps) : 0, m.duck ? speech : []), s = new Int16Array(x.length); for (let i = 0; i < x.length; i++) s[i] = clip(x[i]! * 32_767); await fs.promises.writeFile(file, Buffer.from(s.buffer)); }
      else { if (m.from >= files.music!.seconds) throw new BadPlan(`"${files.music!.name}" is only ${files.music!.seconds.toFixed(0)} s long.`); const w = fs.createWriteStream(file); await run(b.program.ffmpeg, pcm(files.music!, m.from, total + 0.1), { signal: b.signal, ms: LONG, take: async (r) => { for await (const c of r) if (!w.write(c)) await new Promise<void>((q) => w.once('drain', q)); await new Promise<void>((q) => w.end(q)); } }); }
      const size = Math.floor((await fs.promises.stat(file)).size / 4), loud = await loudness(b, raw(file)); if (!loud) notes.push('There is nothing to hear in the music.'); if (size < n - RATE) notes.push(`The music ends after ${Math.round(size / RATE)} s, before the video does.`);
      // Eight below the voice; while somebody speaks it goes down by another ten. Alone it is simply the sound of the video.
      mus = { file: await fs.promises.open(file, 'r'), n: size, gain: loud ? Math.min(30, db((speech.length && own ? Math.max(-32, own.lufs) - 8 : own ? Math.max(-26, own.lufs - 4) : -18) - loud.lufs)) * m.volume : 0 };
    }
    const base = own ? db(Math.max(-26, Math.min(-12, own.lufs)) + 18) : 1, points: { at: number; x: Float32Array | Int16Array; two: boolean; g: number }[] = [];
    for (const [i, s] of plan.sounds.entries()) { const t = s.clip ? seconds(starts[s.clip - 1]!, f.fps) : s.at!; if (t >= total) throw new BadPlan(`Sound ${i + 1} begins at ${t} s, but the video is only ${total.toFixed(1)} s long.`); if (s.sound) points.push({ at: Math.round((t - lead(s.sound)) * RATE), x: sound(s.sound), two: false, g: s.volume * base }); else { const src = files.sounds[i]!, r = await run(b.program.ffmpeg, pcm(src, 0, Math.min(60, total - t)), { signal: b.signal, ms: 60_000, max: 60 * RATE * 4 + 1e5 }); points.push({ at: Math.round(t * RATE), x: new Int16Array(new Uint8Array(r.out.subarray(0, r.out.length - (r.out.length % 4))).buffer), two: true, g: s.volume / 32_768 }); } }
    try {
      const out = path.join(dir, 'mix.raw'), w = fs.createWriteStream(out), low = m?.duck && speech.length ? duck(speech, total) : undefined, inn = (m?.fadeIn ?? 0) * RATE, off = (m?.fadeOut ?? 0) * RATE, end = Math.min(n, mus?.n ?? n), vb = Buffer.alloc(RATE * 4), mb = Buffer.alloc(RATE * 4);
      // At half its height, so nothing is cut off when things add up. The last step brings it back.
      for (let at = 0; at < n; at += RATE) {
        b.signal.throwIfAborted(); const c = Math.min(RATE, n - at), o = new Float32Array(c * 2); await v.read(vb, 0, c * 4, at * 4); for (let i = 0; i < c * 2; i++) o[i] = vb.readInt16LE(i * 2) / 32_768;
        if (mus && at < mus.n) { const got = Math.min(c, mus.n - at); await mus.file.read(mb, 0, got * 4, at * 4); for (let i = 0; i < got; i++) { const t = at + i, d = low ? low[Math.floor((t / RATE) * 100)]! / 32_767 : 1, g = (mus.gain * d * Math.min(1, inn ? t / inn : 1) * Math.min(1, off ? (end - t) / off : 1)) / 32_768; o[i * 2]! += mb.readInt16LE(i * 4) * g; o[i * 2 + 1]! += mb.readInt16LE(i * 4 + 2) * g; } }
        for (const p of points) { const long = p.two ? p.x.length / 2 : p.x.length; for (let i = Math.max(0, p.at - at, 0); i < c; i++) { const k = at + i - p.at; if (k < 0) continue; if (k >= long) break; o[i * 2]! += p.x[p.two ? k * 2 : k]! * p.g; o[i * 2 + 1]! += p.x[p.two ? k * 2 + 1 : k]! * p.g; } }
        const s = new Int16Array(o.length); for (let i = 0; i < o.length; i++) s[i] = clip(o[i]! * HALF * 32_767); if (!w.write(Buffer.from(s.buffer))) await new Promise<void>((q) => w.once('drain', q));
      }
      await new Promise<void>((ok, no) => { w.once('error', no); w.end(ok); });
      const several = new Set(parts.filter((p) => p.volume > 0).map((p) => p.src!.path)).size > 1, even = plan.loudness === 'even' || (plan.loudness === 'auto' && (!!plan.music || plan.sounds.length > 0 || several)), now = even ? await loudness(b, raw(out)) : undefined, last = (gain: number): string => `volume=${gain.toFixed(2)}dB,alimiter=limit=${even ? 0.8 : 0.98}:attack=4:release=60:level=disabled:latency=1`; let gain = now ? Math.min(30, -14 - now.lufs) : -20 * Math.log10(HALF);
      // Taking the peaks down also makes it a little quieter. That is given back, but not without end, or it would sound squeezed.
      for (let k = 0, more = 0; now && k < 2; k++) { const x = await loudness(b, raw(out), last(gain)); if (!x || x.lufs > -14.5) break; const add = Math.min(4 - more, (-14 - x.lufs) * 1.2); more += add; gain += add; }
      return { file: out, last: last(gain), speech, notes };
    } finally { await mus?.file.close(); }
  } finally { await v.close(); }
}
const clip = (x: number): number => (x > 32_767 ? 32_767 : x < -32_768 ? -32_768 : Math.round(x));
export const rawInput = raw;
