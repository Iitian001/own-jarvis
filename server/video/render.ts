/** From a checked plan to one finished file: reads what is there, draws, cuts, joins, mixes, and looks at the result. Whatever happens, the owner's files are only read. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Places } from '../tools/places.ts';
import { chain, reading } from './chain.ts';
import { Studio } from './draw.ts';
import { BASE, encode, encoders, FfmpegError, graph, hash, ONLY, run, TELL, type Program, type Quality } from './ffmpeg.ts';
import { input, keep, locate, outDir, probe, type Sort, type Source } from './files.ts';
import { listen, mixdown, rawInput } from './mix.ts';
import { BadPlan, lint, type ClipPlan, type Plan } from './plan.ts';
import { sceneSheet } from './scenes.ts';
import { contactSheet, spread, type Sheet } from './sheet.ts';
import { speaking, withWords } from './speech.ts';
import { frameOf, lay, pieces, seconds, type Frame, type Piece, type Ready } from './timeline.ts';
import { layers } from './titles.ts';

export type Desk = { program: Program; places: Places; /** Jarvis's own folder for this work */ data: string; signal: AbortSignal; note(s: string): void; log?(s: string): void };
export type Made = { /** where it lies; a draft has none */ file?: string; seconds: number; w: number; h: number; fps: number; bytes: number; sheet: Sheet; /** start of each clip */ starts: number[]; used: string[]; encoder: string; notes: string[] };
const HOUR = 3_600_000, KEPT = 3e9;

export async function make(plan: Plan, d: Desk): Promise<Made> {
  lint(plan); const { signal, note } = d, room = path.join(d.data, 'pieces'); await fs.promises.mkdir(room, { recursive: true }); await tidy(room); const dir = await fs.promises.mkdtemp(path.join(d.data, 'work-')), notes: string[] = []; let studio: Studio | undefined; const draw = async (): Promise<Studio> => (studio ??= await Studio.open(signal));
  try {
    note('Looking at the files'); const known = new Map<string, Promise<Source>>(), open = (said: string, sort: Sort): Promise<Source> => { const k = `${sort} ${said}`; let x = known.get(k); if (!x) known.set(k, (x = locate(d.places, said, sort, signal).then((f) => probe(d.program, f, sort, signal)))); return x; };
    const src: (Source | undefined)[] = []; for (const c of plan.clips) src.push(c.type === 'video' || c.type === 'picture' ? await open(c.file, c.type) : undefined); const music = plan.music?.file ? await open(plan.music.file, 'sound') : undefined, sounds: (Source | undefined)[] = []; for (const s of plan.sounds) sounds.push(s.file ? await open(s.file, 'sound') : undefined);
    const f = frameOf(plan, src.find((s, i) => plan.clips[i]!.type === 'video')), ready: Ready[] = [];
    for (const [i, c] of plan.clips.entries()) {
      if (c.type === 'video') { const s = src[i]!, to = Math.min(c.to ?? s.seconds, s.seconds), r: Ready = { src: s }; if (c.silence === 'cut' && to > c.from) { if (!s.hasSound) notes.push(`"${s.name}" has no sound, so I found no pauses in it.`); else { note('Looking for pauses'); const l = withWords(speaking(await listen(d, s, c.from, to), { gap: 0.45 }).map((x) => ({ from: x.from + c.from, to: x.to + c.from })), c.from, to); if (l.length) { r.cuts = l; notes.push(`Clip ${i + 1}: took ${(to - c.from - l.reduce((a, x) => a + x.to - x.from, 0)).toFixed(1)} s of pauses out of ${(to - c.from).toFixed(1)} s, in ${l.length} pieces.`); } else notes.push(`Clip ${i + 1}: I heard nobody speak, so I left it whole.`); } } ready.push(r); }
      else if (c.type === 'scene' || c.type === 'drawing') ready.push({ src: await drawn(c, plan, f, d, draw, room, i) }); else ready.push(src[i] ? { src: src[i]! } : {});
    }
    const t = lay(plan, ready, f), long = seconds(t.frames, f.fps); notes.push(...t.notes); let over: Awaited<ReturnType<typeof layers>> = { layers: [], notes: [] }; if (plan.titles.length || plan.steps) { note('Setting the titles'); over = await layers(await draw(), plan, t.parts, t.starts, f, path.join(dir, 'titles')); notes.push(...over.notes); } await studio?.close(); studio = undefined;
    note('Mixing the sound'); const heard = await mixdown(d, plan, t.parts, t.starts, f, dir, { ...(music ? { music } : {}), sounds }); if (heard) notes.push(...heard.notes);
    const quality: Quality = plan.draft ? 'draft' : plan.quality, list = pieces(t.parts, Math.max(60, Math.round((12 * f.fps.n) / f.fps.d))), sound = quality === 'small' || plan.draft ? 96 : 192, able = await encoders(d.program, f.w, f.h, signal, plan.draft ? ['libx264', 'h264_nvenc', 'h264_qsv', 'h264_amf', 'h264_mf'] : undefined); if (!able.length) throw new Error('None of the encoders of this ffmpeg works here, so I can write no video.');
    let out = '', used = able[0]!; for (let kbps: number | undefined, round = 0; ; round++) {
      for (let k = Math.max(0, able.indexOf(used)); ; k++) { used = able[k]!; try { const done = await drawAll(list, over.layers, f, plan, d, dir, room, encode(used, quality, kbps)); note('Putting it together'); out = await join(done, list, f, t.frames, heard, sound, d, dir); break; } catch (e) { signal.throwIfAborted(); if (!(e instanceof FfmpegError) || k + 1 >= able.length) throw e; d.log?.(`${used} gave up, going on with ${able[k + 1]}: ${e.full.slice(-600)}`); } }
      const mb = (await fs.promises.stat(out)).size / 1e6; if (plan.draft || !plan.maxMb || mb <= plan.maxMb) break; if (round > 2) { notes.push(`It is ${mb.toFixed(1)} MB; I did not get it under ${plan.maxMb} MB.`); break; }
      kbps = kbps ? Math.floor(kbps * (plan.maxMb / mb) * 0.94) : Math.floor(((plan.maxMb * 8000) / long) * 0.94 - (heard ? sound : 0)); if (kbps < 120) throw new BadPlan(`${long.toFixed(0)} s do not fit into ${plan.maxMb} MB in a way one can look at. Make it shorter, or allow more MB.`); note(`It is ${mb.toFixed(0)} MB. Making it smaller`);
    }
    note('Looking at the result'); const made = await probe(d.program, out, 'video', signal), n = await count(d, made); if (Math.abs(n - t.frames) > 1) throw new Error(`Something went wrong while joining: ${n} pictures instead of ${t.frames}.`);
    const starts = t.starts.map((x) => seconds(x, f.fps)), mids = plan.clips.length <= 24 ? plan.clips.flatMap((_, i) => { const a = starts[i]!, b = starts[i + 1]!; return plan.clips.length <= 8 ? [a + Math.min(0.9, (b - a) * 0.4), a + (b - a) * 0.85] : [a + (b - a) * 0.55]; }) : [], look = mids.length >= 6 ? mids : spread(0, long, 12), sheet = await contactSheet(d.program, made, look.map((x) => Math.round(x * 100) / 100), signal);
    signal.throwIfAborted(); const file = plan.draft ? undefined : await keep(out, outDir(d.places), plan.name ?? nameFor(plan, src)); return { ...(file ? { file } : {}), seconds: long, w: f.w, h: f.h, fps: f.fps.n / f.fps.d, bytes: made.bytes, sheet, starts: starts.slice(0, -1), used: [...new Set([...src, music, ...sounds].filter((x) => !!x).map((x) => x.name))], encoder: used, notes };
  } finally { await studio?.close(); await fs.promises.rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {}); }
}
const nameFor = (p: Plan, s: (Source | undefined)[]): string => { const v = s.find((x) => x); return v ? `${path.parse(v.name).name} - ${p.shape === 'tall' ? 'reel' : p.shape === 'square' ? 'square' : 'edit'}` : p.clips.find((c) => c.type === 'scene')?.text ?? 'Video'; };

/** A scene or a drawing as a video of single JPEGs, so it can be cut like any other. The same one is drawn only once. */
async function drawn(c: Extract<ClipPlan, { type: 'scene' | 'drawing' }>, p: Plan, f: Frame, d: Desk, studio: () => Promise<Studio>, room: string, i: number): Promise<Source> {
  const pictures: Record<string, string> = {}; if (c.type === 'drawing') for (const [k, said] of Object.entries(c.pictures)) { const s = await probe(d.program, await locate(d.places, said, 'picture', d.signal), 'picture', d.signal), clear = /png|webp|gif/.test(s.read), most = Math.max(f.w, f.h), turn = ['', 'transpose=clock,', 'hflip,vflip,', 'transpose=cclock,'][s.turn]!, r = await run(d.program.ffmpeg, [...BASE, ...input(s), '-frames:v', '1', '-vf', `${turn}scale=${most}:${most}:force_original_aspect_ratio=decrease:force_divisible_by=2:flags=lanczos`, ...(clear ? ['-c:v', 'png'] : ['-c:v', 'mjpeg', '-q:v', '3', '-pix_fmt', 'yuvj420p']), '-f', 'image2pipe', 'pipe:1'], { signal: d.signal, ms: 60_000, max: 40e6 }); pictures[k] = `data:image/${clear ? 'png' : 'jpeg'};base64,${r.out.toString('base64')}`; }
  const frames = Math.max(1, Math.round((c.seconds * f.fps.n) / f.fps.d)), sheet = c.type === 'scene' ? sceneSheet(c, p, f) : { w: f.w, h: f.h, html: c.html, css: c.css, js: c.js, pictures, ground: p.background }, file = path.join(room, `${hash('film 2', sheet, frames, f.fps)}.mkv`);
  if (!fs.existsSync(file)) { const s = await studio(), part = `${file}.${process.pid}.part`; try { await run(d.program.ffmpeg, [...BASE, '-y', ...ONLY, '-f', 'mjpeg', '-framerate', `${f.fps.n}/${f.fps.d}`, '-i', 'pipe:0', '-map_metadata', '-1', '-c', 'copy', '-f', 'matroska', `file:${part}`], { signal: d.signal, ms: HOUR, feed: (to) => s.film(sheet, { frames, fps: f.fps.n / f.fps.d, to, tick: (n) => { if (n % 10 === 0) d.note(`Drawing clip ${i + 1}: ${Math.round((n / frames) * 100)}%`); } }) }); await fs.promises.rename(part, file); } catch (e) { d.signal.throwIfAborted(); if (e instanceof BadPlan) throw e; throw new BadPlan(`Clip ${i + 1}: ${(e as Error).message}`); } finally { await fs.promises.rm(part, { force: true }).catch(() => {}); } } else await touch(file);
  return { ...(await probe(d.program, file, 'video', d.signal)), seconds: c.seconds, fps: f.fps, stamp: path.basename(file) };
}
const touch = async (f: string): Promise<void> => { const n = new Date(); await fs.promises.utimes(f, n, n).catch(() => {}); };
/** Every piece as a small video of its own, two at a time. One that was made before with the very same things in it is taken again, so a correction is quick. */
async function drawAll(list: Piece[], all: Awaited<ReturnType<typeof layers>>['layers'], f: Frame, p: Plan, d: Desk, dir: string, room: string, code: string[]): Promise<string[]> {
  const total = list.reduce((a, x) => a + x.frames, 0), done = new Map<number, number>(), out: string[] = []; let next = 0, told = -1; const tell = (i: number, n: number): void => { done.set(i, n); const k = Math.round(([...done.values()].reduce((a, x) => a + x, 0) / total) * 100); if (k !== told) d.note(`Making the video: ${(told = k)}%`); }, stop = new AbortController(), signal = AbortSignal.any([d.signal, stop.signal]);
  const one = async (): Promise<void> => { while (next < list.length) {
    const i = next++, x = list[i]!, mine = all.filter((l) => l.start < x.start + x.frames && l.end > x.start), args: string[] = [], who: unknown[] = []; for (const [part, at] of [x.from, ...(x.over ? [x.over] : [])]) { if (part.what === 'colour') continue; const s = part.src!; who.push(part.what === 'still' || s.stamp.endsWith('.mkv') ? s.stamp : [s.path, s.stamp]); if (part.what === 'still') args.push(...input(s)); else args.push(...input(s, '-ss', reading(part, at, f).ss.toFixed(6), '-t', (seconds(x.frames, f.fps) * part.speed + 1).toFixed(3), '-an')); }
    for (const l of mine) { who.push(path.basename(l.png)); args.push(...ONLY, '-f', 'png_pipe', '-i', `file:${l.png}`); } const g = chain(x, mine, f, p.background), key = hash('piece 3', d.program.version, g, who, args.filter((a) => /^[\d.]+$/.test(a)), code, f.fps, x.frames), file = path.join(room, `${key}.mp4`), here = path.join(dir, `p${String(i).padStart(4, '0')}.mp4`);
    if (!fs.existsSync(file)) { const text = path.join(dir, `p${i}.txt`), part = path.join(dir, `p${i}.part`); await fs.promises.writeFile(text, g); await run(d.program.ffmpeg, [...BASE, ...TELL, '-y', ...args, ...graph(d.program, text), '-map', '[v]', '-frames:v', String(x.frames), '-r', `${f.fps.n}/${f.fps.d}`, ...code, '-g', String(Math.round((2 * f.fps.n) / f.fps.d)), '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-an', '-map_metadata', '-1', '-f', 'mp4', `file:${part}`], { signal, ms: HOUR, still: 120_000, cwd: dir, tick: (s) => tell(i, Math.min(x.frames, Math.round((s * f.fps.n) / f.fps.d))) }); await fs.promises.rename(part, file); } else await touch(file);
    await fs.promises.link(file, here).catch(() => fs.promises.copyFile(file, here)); out[i] = here; tell(i, x.frames);
  } };
  const hands = Array.from({ length: os.cpus().length >= 4 ? 2 : 1 }, one); try { await Promise.all(hands); } catch (e) { stop.abort(); await Promise.allSettled(hands); throw e; } return out;
}
/** Pieces one after the other, without making them anew, and the sound under them. The list is ours and names only files beside it. */
async function join(files: string[], list: Piece[], f: Frame, frames: number, heard: Awaited<ReturnType<typeof mixdown>>, kbps: number, d: Desk, dir: string): Promise<string> {
  const text = path.join(dir, 'list.txt'), out = path.join(dir, 'done.mp4'); await fs.promises.writeFile(text, `ffconcat version 1.0\n${files.map((x, i) => `file ${path.basename(x)}\nduration ${seconds(list[i]!.frames, f.fps).toFixed(9)}\n`).join('')}`);
  await run(d.program.ffmpeg, [...BASE, ...TELL, '-y', ...ONLY, '-f', 'concat', '-safe', '1', '-i', `file:${text}`, ...(heard ? rawInput(heard.file) : []), '-map', '0:v:0', ...(heard ? ['-map', '1:a:0', '-af', heard.last, '-c:a', 'aac', '-b:a', `${kbps}k`, '-ar', '48000', '-t', seconds(frames, f.fps).toFixed(6)] : []), '-c:v', 'copy', '-map_metadata', '-1', '-movflags', '+faststart', '-f', 'mp4', `file:${out}`], { signal: d.signal, ms: HOUR, still: 300_000, cwd: dir }); return out;
}
const count = async (d: Desk, s: Source): Promise<number> => Number((await run(d.program.ffprobe, ['-v', 'error', ...ONLY, '-f', 'mov', '-count_packets', '-select_streams', 'v:0', '-show_entries', 'stream=nb_read_packets', '-of', 'csv=p=0', '-i', `file:${s.path}`], { signal: d.signal, ms: 120_000 })).out.toString().replace(/\D/g, ''));
/** Old pieces go: after three days, or when all of them together are too large. */
async function tidy(room: string): Promise<void> { const l = (await Promise.all((await fs.promises.readdir(room)).map(async (n) => { const p = path.join(room, n), s = await fs.promises.stat(p).catch(() => undefined); return s ? { p, at: s.mtimeMs, n: s.size } : undefined; }))).filter((x) => !!x).sort((a, b) => b.at - a.at); let all = 0; for (const x of l) if ((all += x.n) > KEPT || Date.now() - x.at > 72 * HOUR) await fs.promises.rm(x.p, { force: true }).catch(() => {}); }

