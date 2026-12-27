/** The files of a plan: where they lie, whether they may be used, and what is in them. And the place for what comes out, which never takes the place of another file. */
import fs from 'node:fs';
import path from 'node:path';
import type { Places } from '../tools/places.ts';
import { finderOf } from '../tools/find.ts';
import { fileName } from '../media/save.ts';
import { ONLY, run, type Program } from './ffmpeg.ts';
import { BadPlan } from './plan.ts';

export type Sort = 'video' | 'picture' | 'sound';
/**
 * What a file really is, by its first bytes. Its name says nothing: a list of other files that calls itself .mp4 would make ffmpeg open those.
 * `read` is the only reader ffmpeg may use for it, so nothing is guessed there either.
 */
export function kindOf(b: Buffer): { sort: Sort; read: string } | undefined {
  const s = b.toString('latin1', 0, 64), at = (n: number, x: string): boolean => s.startsWith(x, n);
  if (/^(ftyp|moov|mdat|wide|free|skip)/.test(s.slice(4, 8))) { const brand = s.slice(8, 12); return /^(heic|heix|mif1|msf1|avif|hevc)$/.test(brand) && at(4, 'ftyp') ? undefined : { sort: at(4, 'ftypM4A') || at(4, 'ftypM4B') ? 'sound' : 'video', read: 'mov' }; }
  if (at(0, '\x1aE\xdf\xa3')) return { sort: 'video', read: 'matroska' }; if (at(0, 'RIFF') && at(8, 'AVI ')) return { sort: 'video', read: 'avi' }; if (at(0, '\x30\x26\xb2\x75\x8e\x66\xcf\x11')) return { sort: 'video', read: 'asf' };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { sort: 'picture', read: 'jpeg_pipe' }; if (at(0, '\x89PNG\r\n\x1a\n')) return { sort: 'picture', read: 'png_pipe' }; if (at(0, 'RIFF') && at(8, 'WEBP')) return { sort: 'picture', read: 'webp_pipe' };
  if (at(0, 'BM')) return { sort: 'picture', read: 'bmp_pipe' }; if (/^GIF8[79]a/.test(s)) return { sort: 'picture', read: 'gif' };
  if (at(0, 'RIFF') && at(8, 'WAVE')) return { sort: 'sound', read: 'wav' }; if (at(0, 'fLaC')) return { sort: 'sound', read: 'flac' }; if (at(0, 'OggS')) return { sort: 'sound', read: 'ogg' };
  if (at(0, 'ID3') || (b[0] === 0xff && (b[1]! & 0xe6) === 0xe2)) return { sort: 'sound', read: 'mp3' }; if (b[0] === 0xff && (b[1]! & 0xf6) === 0xf0) return { sort: 'sound', read: 'aac' }; return undefined;
}
export type Fps = { n: number; d: number };
export type Source = {
  path: string; name: string; sort: Sort; read: string; bytes: number; /** changes when the file does */ stamp: string; seconds: number;
  /** as a person sees it, turned upright */ w: number; h: number; fps: Fps; hasPicture: boolean; hasSound: boolean; hdr: boolean; /** the matrix of its colours is written in it */ matrix?: string; full: boolean; /** quarter turns to the right for a picture that lies on its side */ turn: number;
};
const MORE: Record<Sort, string[]> = { video: ['Videos', 'Videos/Captures', 'Desktop', 'Downloads', 'Documents'], picture: ['Pictures'], sound: ['Music'] };
const TYPE = { video: 'video', picture: 'picture', sound: 'music' } as const, ENDS = { video: 'mp4, mkv, webm, mov, avi or wmv', picture: 'jpg, png, webp, bmp or gif', sound: 'mp3, wav, m4a, flac or ogg' } as const;
const plain = (s: string): string => s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
/** "latest", a path, or words of the name. A path goes through the same check as everywhere: allowed folders, links followed, no devices, no network. */
export async function locate(places: Places, said: string, sort: Sort, signal: AbortSignal): Promise<string> {
  const word = plain(said), latest = /^(?:my |the )*(?:latest|newest|last)(?: (?:video|recording|picture|photo|song|music))?$/.test(word);
  if (!latest && /[\\/]|\.\w{2,5}$/.test(said)) { let at: string | undefined; try { at = places.allow(said); } catch (e) { if (/[\\/]/.test(said)) throw new BadPlan((e as Error).message); } if (at && fs.existsSync(at)) return at; if (/[\\/]/.test(said)) throw new BadPlan(`There is no file "${said}".`); }
  const finder = finderOf(places), name = word.replace(/ (?:mp4|mkv|webm|mov|avi|wmv|jpe?g|png|webp|bmp|gif|mp3|wav|m4a|flac|ogg)$/, ''), hits = (await finder.find({ type: TYPE[sort], max: 100, ...(latest ? {} : { name }) }, signal)).hits.map((h) => ({ path: h.path, at: h.changed }));
  // The index of Windows can be some minutes behind, and "latest" is often a recording that has just ended.
  if (latest) for (const d of MORE[sort]) try { const dir = places.allow(d); for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isFile() && !hits.some((h) => h.path === path.join(dir, e.name)) && KNOWN[sort].test(e.name)) hits.push({ path: path.join(dir, e.name), at: fs.statSync(path.join(dir, e.name)).mtimeMs }); } catch { /* closed, or not there */ }
  const same = latest ? [] : hits.filter((h) => plain(path.parse(h.path).name) === name), l = (same.length ? same : hits).filter((h) => { try { return places.allow(h.path) && fs.statSync(h.path).size > 0; } catch { return false; } }).sort((a, b) => b.at - a.at);
  if (!l.length) throw new BadPlan(latest ? `I find no ${sort === 'sound' ? 'music' : sort} in your folders.` : `I find no ${sort === 'sound' ? 'music or sound' : sort} called "${said}".`); return places.allow(l[0]!.path);
}
const KNOWN: Record<Sort, RegExp> = { video: /\.(mp4|mkv|webm|mov|avi|wmv|m4v)$/i, picture: /\.(jpe?g|png|webp|bmp|gif)$/i, sound: /\.(mp3|wav|m4a|flac|ogg|aac)$/i };

type Raw = { streams?: { index: number; codec_type: string; width?: number; height?: number; r_frame_rate?: string; avg_frame_rate?: string; color_transfer?: string; color_space?: string; color_range?: string; pix_fmt?: string; duration?: string; disposition?: { attached_pic?: number }; side_data_list?: { rotation?: number }[]; sample_aspect_ratio?: string }[]; format?: { duration?: string } };
const ratio = (s?: string): Fps | undefined => { const m = /^(\d+)\/(\d+)$/.exec(s ?? ''); return m && Number(m[1]) > 0 && Number(m[2]) > 0 ? { n: Number(m[1]), d: Number(m[2]) } : undefined; };
/** Opens the file with the one reader that fits, for a few seconds at most, and tells what is in it. */
export async function probe(p: Program, file: string, want: Sort | undefined, signal: AbortSignal): Promise<Source> {
  const st = await fs.promises.stat(file), name = path.basename(file); if (!st.isFile()) throw new BadPlan(`"${name}" is not a normal file.`); const f = await fs.promises.open(file, 'r'), head = Buffer.alloc(65_536); let got = 0; try { got = (await f.read(head, 0, head.length, 0)).bytesRead; } finally { await f.close(); }
  const k = kindOf(head.subarray(0, got)); if (!k) throw new BadPlan(/^....ftyp(heic|heix|mif1)/s.test(head.toString('latin1', 0, 12)) ? `"${name}" is a HEIC picture from a phone, and I cannot read that kind yet. Save it as JPG first.` : `"${name}" is not a video, picture or sound that I know.`);
  if (want === 'picture' ? k.sort !== 'picture' : want === 'video' ? k.sort !== 'video' : want === 'sound' && k.sort === 'picture') throw new BadPlan(`"${name}" is a ${k.sort}. Here I need ${ENDS[want!]}.`);
  let raw: Raw; try { raw = JSON.parse((await run(p.ffprobe, ['-v', 'error', ...ONLY, '-format_whitelist', readers(k.read), '-f', k.read, '-show_streams', '-show_format', '-of', 'json', '-i', `file:${file}`], { signal, ms: 20_000 })).out.toString()) as Raw; } catch (e) { signal.throwIfAborted(); throw new BadPlan(`I cannot read "${name}". It may be damaged, or still being recorded. ${(e as Error).message}`); }
  const v = raw.streams?.find((s) => s.codec_type === 'video' && !s.disposition?.attached_pic && (s.width ?? 0) > 0), a = raw.streams?.some((s) => s.codec_type === 'audio') ?? false; if (want !== 'sound' && !v) throw new BadPlan(`There is no picture in "${name}".`); if (want === 'sound' && !a) throw new BadPlan(`There is no sound in "${name}".`);
  const turned = Math.round((v?.side_data_list?.find((x) => x.rotation !== undefined)?.rotation ?? 0) / 90), turn = k.read === 'jpeg_pipe' ? exifTurn(head.subarray(0, got)) : 0, side = (Math.abs(turned) + turn) % 2 === 1; const [sw, sh] = (ratio(v?.sample_aspect_ratio?.replace(':', '/')) ? v!.sample_aspect_ratio!.split(':').map(Number) : [1, 1]) as [number, number], w = Math.round((v?.width ?? 0) * (sw / sh)), h = v?.height ?? 0;
  const seconds = k.sort === 'picture' ? 0 : Number(raw.format?.duration ?? v?.duration) || await lengthOf(p, file, k.read, signal); if (v && w * h > 80e6) throw new BadPlan(`"${name}" is too large: ${w} x ${h}.`);
  const tidy = (x?: Fps): boolean => !!x && x.n / x.d >= 10 && x.n / x.d <= 121, r = ratio(v?.r_frame_rate), g = ratio(v?.avg_frame_rate);
  return { path: file, name, sort: k.sort, read: k.read, bytes: st.size, stamp: `${st.size}:${st.mtimeMs}`, seconds, w: side ? h : w, h: side ? w : h, fps: rate(tidy(r) ? r! : tidy(g) ? g! : { n: 30, d: 1 }), hasPicture: !!v, hasSound: a, hdr: /^(smpte2084|arib-std-b67)$/.test(v?.color_transfer ?? ''), ...(v?.color_space && !/unknown|reserved/.test(v.color_space) ? { matrix: v.color_space } : {}), full: v?.color_range === 'pc' || /^yuvj/.test(v?.pix_fmt ?? ''), turn };
}
/** The names ffmpeg itself uses for the reader, and nothing else. */
const readers = (r: string): string => ({ mov: 'mov,mp4,m4a,3gp,3g2,mj2', matroska: 'matroska,webm' })[r] ?? r;
/** Every use of a file of the owner starts like this. */
export const input = (s: Source, ...more: string[]): string[] => [...ONLY, '-format_whitelist', readers(s.read), '-f', s.read, ...(s.sort === 'picture' ? ['-noautorotate'] : []), ...more, '-i', `file:${s.path}`];
/** A recording that was never closed properly tells no length: then it is counted. */
async function lengthOf(p: Program, file: string, read: string, signal: AbortSignal): Promise<number> { const r = await run(p.ffprobe, ['-v', 'error', ...ONLY, '-format_whitelist', readers(read), '-f', read, '-select_streams', 'v:0', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', '-i', `file:${file}`], { signal, ms: 60_000, max: 60e6 }); let most = 0; for (const l of r.out.toString().split('\n')) most = Math.max(most, Number.parseFloat(l) || 0); return most; }
/** 29.97 stays exactly that. Odd rates of phones and screen recorders become the next usual one. */
const USUAL: Fps[] = [{ n: 24000, d: 1001 }, { n: 24, d: 1 }, { n: 25, d: 1 }, { n: 30000, d: 1001 }, { n: 30, d: 1 }, { n: 50, d: 1 }, { n: 60000, d: 1001 }, { n: 60, d: 1 }];
export function rate(f: Fps): Fps { const x = f.n / f.d; if (x < 22) return { n: x > 14.5 && x < 15.5 ? 30 : 25, d: 1 }; return USUAL.reduce((a, b) => (Math.abs(b.n / b.d - x) < Math.abs(a.n / a.d - x) - 1e-6 ? b : a)); }
/** Quarter turns that the camera wrote into a JPG. Mirrored ones do not come from cameras and stay. */
export function exifTurn(b: Buffer): number {
  try { for (let i = 2; i + 10 < b.length && b[i] === 0xff; i += 2 + b.readUInt16BE(i + 2)) { if (b[i + 1] !== 0xe1 || b.toString('latin1', i + 4, i + 8) !== 'Exif') continue; const t = i + 10, le = b.toString('latin1', t, t + 2) === 'II', u16 = (o: number) => (le ? b.readUInt16LE(o) : b.readUInt16BE(o)), d = t + (le ? b.readUInt32LE(t + 4) : b.readUInt32BE(t + 4)); for (let k = 0; k < u16(d); k++) if (u16(d + 2 + k * 12) === 0x112) return ({ 3: 2, 6: 1, 8: 3 } as Record<number, number>)[u16(d + 10 + k * 12)] ?? 0; } } catch { /* cut off */ } return 0;
}
/** Videos/Jarvis, or Jarvis's own folder when the owner closed that one. */
export const outDir = (p: Places): string => { try { return p.allow(path.join(p.expand('Videos'), 'Jarvis')); } catch { return p.allow(path.join(p.own, 'Videos')); } };
/** Puts the finished file there under the next free name, in one step. An older file is never touched. */
export async function keep(tmp: string, dir: string, name: string): Promise<string> {
  await fs.promises.mkdir(dir, { recursive: true }); const n = fileName(name); for (let i = 1; i < 1000; i++) { const f = path.join(dir, `${n === 'Download' ? 'Video' : n}${i > 1 ? ` (${i})` : ''}.mp4`);
    try { await fs.promises.link(tmp, f); return f; } catch (e) { if ((e as NodeJS.ErrnoException).code === 'EEXIST') continue; } // another drive, or a drive that knows no links: copied
    try { await fs.promises.copyFile(tmp, f, fs.constants.COPYFILE_EXCL); return f; } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'EEXIST') { await fs.promises.rm(f, { force: true }).catch(() => {}); throw e; } } } throw new Error('There are too many files with this name.');
}
