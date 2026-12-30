/**
 * The program that cuts and joins: where it lies, and how it is started. Always with a list of arguments, never through a shell,
 * and with nothing of Jarvis's keys in its surroundings. Filters go in as a file that our code wrote; no word of a person or a model is in them.
 */
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { Readable, Writable } from 'node:stream';

const win = process.platform === 'win32', exe = win ? '.exe' : '';
export type Program = { ffmpeg: string; ffprobe: string; version: string; major: number; /** where it comes from, for the owner */ from: string };
/** Without these nothing of this part works, so a very small ffmpeg counts as none. */
const NEEDS = ['perspective', 'overlay', 'scale', 'crop', 'gblur', 'loop', 'fade', 'fps', 'alimiter', 'ebur128', 'aresample', 'atempo', 'tpad'];

/** What a child process may know. FFREPORT would make ffmpeg write a file wherever it says. */
export const plainEnv = (): NodeJS.ProcessEnv => Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^JARVIS_|^FF|key|token|secret|passw|credential/i.test(k)));

export type Going = { out: Buffer; err: string };
export type RunOptions = {
  signal: AbortSignal; cwd?: string; /** the whole time it may take */ ms: number; /** nothing moved for so long: it hangs */ still?: number;
  /** seconds of the result that are done */ tick?(seconds: number): void; /** at most this much of its output is kept */ max?: number;
  /** writes into it; ends the stream itself */ feed?(to: Writable): Promise<void>; /** takes its output instead of keeping it */ take?(from: Readable): Promise<void>;
};
/** Runs one program to its end. Stop, too long, or a hang end it for good. */
export function run(file: string, args: string[], o: RunOptions): Promise<Going> {
  return new Promise((ok, no) => {
    if (o.signal.aborted) return no(new Error('Stopped.'));
    const p: ChildProcess = spawn(file, args, { cwd: o.cwd, windowsHide: true, stdio: [o.feed ? 'pipe' : 'ignore', 'pipe', 'pipe'], env: plainEnv() }), parts: Buffer[] = []; let n = 0, err = '', why = '', last = Date.now(), at = -1;
    // The owner goes on working while a video is made.
    try { if (p.pid) os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not allowed here */ }
    const end = (w: string): void => { why ||= w; p.kill('SIGKILL'); }, stop = (): void => end('Stopped.'), clock = setTimeout(() => end('It took too long, so I ended it.'), o.ms);
    const watch = o.still ? setInterval(() => { if (Date.now() - last > o.still!) end('It did not go on any more, so I ended it.'); }, 1000) : undefined; o.signal.addEventListener('abort', stop, { once: true });
    const jobs: Promise<unknown>[] = [], fail = (e: unknown): void => end(e instanceof Error ? e.message : String(e));
    if (o.take) jobs.push(o.take(p.stdout!).catch(fail)); else p.stdout!.on('data', (d: Buffer) => { n += d.length; if (n > (o.max ?? 4e6)) return end('Its answer was too long.'); parts.push(d); });
    p.stderr!.setEncoding('utf8').on('data', (d: string) => {
      for (const m of d.matchAll(/^out_time_(?:us|ms)=(\d+)/gm)) { const s = Number(m[1]) / 1e6; if (s > at) { at = s; last = Date.now(); o.tick?.(s); } }
      const t = d.replace(/^(?:frame|fps|stream_\S+|bitrate|total_size|out_time\S*|dup_frames|drop_frames|speed|progress)=.*\r?\n?/gm, ''); if (t) { err = (err + t).slice(-20_000); if (!o.tick) last = Date.now(); }
    });
    if (o.feed) { p.stdin!.on('error', () => {}); jobs.push(o.feed(p.stdin!).catch(fail)); }
    const tidy = (): void => { clearTimeout(clock); clearInterval(watch); o.signal.removeEventListener('abort', stop); };
    p.once('error', (e) => { tidy(); no(new Error(`It could not start: ${e.message}`)); });
    p.once('close', (code) => { void Promise.allSettled(jobs).then(() => { tidy(); if (why) return no(new Error(why)); if (code !== 0) return no(new FfmpegError(err)); ok({ out: Buffer.concat(parts), err }); }); });
  });
}
/** What ffmpeg says is for the log. The owner hears one plain line. */
export class FfmpegError extends Error {
  readonly full: string;
  constructor(err: string) { const l = err.split(/\r?\n/).map((x) => x.trim()).filter(Boolean); super(`The video program gave up: ${(l.find((x) => /error|invalid|cannot|unable|no such|not found/i.test(x)) ?? l.at(-1) ?? 'no reason given').replace(/^\[[^\]]*\]\s*/, '').slice(0, 300)}`); this.full = err; }
}
/** The start of every call: no questions, no banner, only files and pipes. */
export const BASE = ['-hide_banner', '-nostdin', '-loglevel', 'error'], ONLY = ['-protocol_whitelist', 'file,pipe'];
/** Progress as lines on stderr, because stdout may carry the pictures. */
export const TELL = ['-progress', 'pipe:2', '-stats_period', '0.5'];

/** Where the owner may have it: on the path, or where winget, scoop and chocolatey put it. Never the folder Jarvis happens to stand in. */
function* spots(own: string): Generator<[string, string]> {
  if (process.env.JARVIS_FFMPEG) yield [process.env.JARVIS_FFMPEG, 'set by hand']; yield [own, "Jarvis's own folder"];
  for (const d of (process.env.PATH ?? process.env.Path ?? '').split(path.delimiter)) if (path.isAbsolute(d.replace(/^"|"$/g, ''))) yield [d.replace(/^"|"$/g, ''), 'already on this computer'];
  if (!win) return; const local = process.env.LOCALAPPDATA, home = os.homedir();
  if (local) { yield [path.join(local, 'Microsoft', 'WinGet', 'Links'), 'winget']; const at = path.join(local, 'Microsoft', 'WinGet', 'Packages'); for (const d of list(at)) if (/^(Gyan|BtbN)\.FFmpeg/i.test(d)) for (const v of list(path.join(at, d))) yield [path.join(at, d, v, 'bin'), 'winget']; }
  yield [path.join(home, 'scoop', 'shims'), 'scoop']; yield [path.join(process.env.ProgramData ?? 'C:\\ProgramData', 'chocolatey', 'bin'), 'chocolatey']; yield ['C:\\ffmpeg\\bin', 'already on this computer'];
}
const list = (d: string): string[] => { try { return fs.readdirSync(d); } catch { return []; } };
let known: Program | undefined;
/** ffmpeg is here, only the computer is too busy to start it. That is no reason to fetch another one. */
export class Busy extends Error { constructor() { super('The video program ffmpeg is on this computer, but it did not start in time because the computer is very busy. Nothing has to be downloaded. Close what is not needed, then try again.'); } }
const late = (e: unknown): boolean => e instanceof Error && /took too long/.test(e.message);
/** The first one that can do all of it. Undefined: there is none. With the memory full, Windows once needed more than 30 s to start it, and Jarvis asked to download what was there (laptop, 30 Dec 2026): then it gets more time, and after that we say so. */
export async function findProgram(own: string, signal: AbortSignal, log?: (s: string) => void, times: [number, number] = [30_000, 100_000]): Promise<Program | undefined> {
  if (known && fs.existsSync(known.ffmpeg)) return known; known = undefined; const seen = new Set<string>(), slow: [string, string, string][] = [];
  for (const [dir, from] of spots(own)) {
    const f = path.join(dir, `ffmpeg${exe}`), p = path.join(dir, `ffprobe${exe}`); if (seen.has(f)) continue; seen.add(f); if (!fs.existsSync(f) || !fs.existsSync(p)) continue;
    try { const x = await look(f, p, from, signal, times[0]); if (typeof x !== 'string') return (known = x); log?.(`${f}: ${x}`); } catch (e) { signal.throwIfAborted(); log?.(`${f}: ${(e as Error).message}`); if (late(e)) slow.push([f, p, from]); }
  }
  for (const [f, p, from] of slow.slice(0, 1)) try { const x = await look(f, p, from, signal, times[1]); if (typeof x !== 'string') return (known = x); slow.shift(); } catch (e) { signal.throwIfAborted(); if (!late(e)) slow.shift(); }
  if (slow.length) throw new Busy(); return undefined;
}
export const forgetProgram = (): void => { known = undefined; able.clear(); };
/** The program, or what it lacks. */
export async function look(ffmpeg: string, ffprobe: string, from: string, signal: AbortSignal, ms = 30_000): Promise<Program | string> {
  const o = { signal, ms }, version = /^ffmpeg version (\S+)/m.exec((await run(ffmpeg, ['-version'], o)).out.toString())?.[1]; if (!version) return 'this is not ffmpeg';
  await run(ffprobe, ['-version'], o); const have = (await run(ffmpeg, ['-hide_banner', '-filters'], o)).out.toString(), gone = NEEDS.filter((n) => !new RegExp(`^ *\\S+ +${n} `, 'm').test(have)); if (gone.length) return `it cannot do: ${gone.join(', ')}`;
  // A build of a day has a date and no number. It is newer than every number we know.
  const major = Number(/^n?(\d{1,2})\./.exec(version)?.[1] ?? 99); return major < 6 ? `version ${version} is too old` : { ffmpeg, ffprobe, version, major, from };
}
/** Filters as a file. The option for it has another name since version 7. */
export const graph = (p: Program, file: string): string[] => (p.major >= 7 ? ['-/filter_complex', file] : ['-filter_complex_script', file]);

export type Quality = 'small' | 'normal' | 'high' | 'draft';
/** How each encoder is told the same thing. The chip of the graphics card is many times faster; x264 makes the smallest files and runs everywhere. */
const ENCODERS: Record<string, (q: Quality) => string[]> = {
  h264_nvenc: (q) => ['-preset', 'p5', '-rc', 'vbr', '-cq', pick(q, 28, 21, 17), '-b:v', '0', '-spatial-aq', '1'], h264_qsv: (q) => ['-preset', 'medium', '-global_quality', pick(q, 28, 21, 17)],
  h264_amf: (q) => ['-quality', 'quality', '-rc', 'cqp', '-qp_i', pick(q, 27, 20, 16), '-qp_p', pick(q, 29, 22, 18), '-qp_b', pick(q, 31, 24, 20)], libx264: (q) => ['-preset', q === 'draft' ? 'ultrafast' : q === 'high' ? 'medium' : 'veryfast', '-crf', pick(q, 27, 19, 16)],
  // Windows' own one is last: at the same size it looks worse than x264. It is for builds without x264.
  h264_mf: (q) => ['-rate_control', 'quality', '-quality', pick(q, 60, 80, 92)],
};
const pick = (q: Quality, small: number, normal: number, high: number): string => String(q === 'small' || q === 'draft' ? small : q === 'high' ? high : normal);
const able = new Map<string, boolean>();
/** The encoders that really work here, best first. Being built in says nothing, so each one has to make a picture of this size. */
export async function encoders(p: Program, w: number, h: number, signal: AbortSignal, only?: string[]): Promise<string[]> {
  const out: string[] = []; for (const name of only ?? (win || process.env.JARVIS_TRY_ENCODERS ? Object.keys(ENCODERS) : ['libx264'])) {
    const key = `${p.ffmpeg} ${name} ${w}x${h}`; if (!able.has(key)) { able.set(key, await run(p.ffmpeg, [...BASE, '-f', 'lavfi', '-i', `color=c=gray:s=${w}x${h}:r=30`, '-frames:v', '1', '-pix_fmt', 'yuv420p', '-c:v', name, ...ENCODERS[name]!('normal'), '-f', 'null', '-'], { signal, ms: 20_000 }).then(() => true, () => false)); signal.throwIfAborted(); }
    if (able.get(key)) { out.push(name); if (name === 'libx264') break; }
  } return out;
}
/** `kbps`: not more than this, when the file has a largest size. */
export const encode = (name: string, q: Quality, kbps?: number): string[] => {
  const base = ['-c:v', name], tail = ['-pix_fmt', 'yuv420p']; if (!kbps) return [...base, ...ENCODERS[name]!(q), ...tail];
  const rate = ['-b:v', `${kbps}k`, '-maxrate', `${Math.round(kbps * 1.3)}k`, '-bufsize', `${kbps * 2}k`]; return [...base, ...(name === 'libx264' ? ['-preset', 'medium'] : name === 'h264_nvenc' ? ['-preset', 'p5', '-rc', 'vbr'] : name === 'h264_amf' ? ['-rc', 'vbr_peak'] : []), ...rate, ...tail];
};
export const hash = (...x: unknown[]): string => createHash('sha256').update(JSON.stringify(x)).digest('hex').slice(0, 24);
