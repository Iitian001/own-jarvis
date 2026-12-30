/**
 * ffmpeg for a computer that has none. Only after the owner's yes (module.ts asks), from the publisher the ffmpeg project names for Windows,
 * one exact version, and only when the file is byte for byte the one we know. Two programs are taken out of it, nothing is installed in Windows.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';
import { createInflateRaw } from 'node:zlib';
import { safeStream } from '../tools/net.ts';
import { Busy, forgetProgram, look, type Program } from './ffmpeg.ts';

/** Address, size and checksum as the publisher's page showed them on 27 Dec 2026 (ffmpeg-9.1-essentials_build.zip.sha256). To take a newer one, read all of them again on https://www.gyan.dev/ffmpeg/builds/. */
export const PINNED = { version: '9.1', url: 'https://www.gyan.dev/ffmpeg/builds/packages/ffmpeg-9.1-essentials_build.zip', bytes: 119_467_219, sha256: 'b9bbbb3acece000cbeec994f856649354e52c773807841e78908374b24d658fd', publisher: 'Gyan Doshi, gyan.dev', licence: 'GPL version 3', wants: ['ffmpeg.exe', 'ffprobe.exe', 'LICENSE'] };
export type Pinned = typeof PINNED;
export const question = (dir: string, p = PINNED): string => `Get the video program ffmpeg ${p.version}\n\nSize: ${Math.round(p.bytes / 1e6)} MB to download, about 220 MB on the disk\nPublisher: ${p.publisher} (named by the ffmpeg project for Windows)\nLicence: ${p.licence}, free\nFrom: ${p.url}\nInto: ${dir}\n\nJarvis checks that it is exactly this file. Nothing is installed in Windows; to be rid of it, delete the folder.`;

/** What tests put in the place of the publisher. */
type Fake = { pinned?: Pinned; stream?: typeof safeStream };
export async function fetchProgram(dir: string, o: { signal: AbortSignal; note(s: string): void } & Fake): Promise<Program> {
  const pin = o.pinned ?? PINNED; await fs.promises.mkdir(dir, { recursive: true }); const d = await fs.promises.statfs(dir).catch(() => null); if (d && d.bavail * d.bsize < 1e9) throw new Error('The disk is almost full, so I did not fetch ffmpeg.');
  const zip = path.join(dir, 'download.part');
  try {
    const r = await (o.stream ?? safeStream)(pin.url, { signal: o.signal });
    // No other place is tried: an address nobody looked at would be a guess.
    if (r.status !== 200) { r.body.destroy(); throw new Error(r.status === 404 || r.status === 410 ? `The publisher does not offer ffmpeg ${pin.version} any more, and I take no other file by myself. Either update Jarvis, or install it yourself: open the Terminal and type  winget install "FFmpeg (Essentials Build)"  . I find it then.` : `The publisher's site answered ${r.status}. Please try again later.`); }
    if (r.length !== undefined && r.length !== pin.bytes) { r.body.destroy(); throw new Error('The publisher offers another file under this address than the one I know, so I did not take it.'); }
    const h = createHash('sha256'); let n = 0, told = 0; const count = new Transform({ transform(c: Buffer, _e, next) { n += c.length; if (n > pin.bytes) return next(new Error('The file is larger than it should be, so I stopped.')); h.update(c); if (Date.now() - told > 500) { told = Date.now(); o.note(`Getting ffmpeg: ${Math.round((n / pin.bytes) * 100)}%`); } next(null, c); } });
    await pipeline(r.body, count, fs.createWriteStream(zip), { signal: o.signal }).catch((e: unknown) => { throw o.signal.aborted ? new Error('Stopped.') : /larger/.test(String(e)) ? e : new Error('The connection broke off while I got ffmpeg. Please try again.', { cause: e }); });
    if (n !== pin.bytes || h.digest('hex') !== pin.sha256) throw new Error('The file I got for ffmpeg is not the one I know, so I threw it away.');
    o.note('Unpacking ffmpeg'); for (const name of pin.wants) await unpack(zip, name, path.join(dir, name), o.signal);
    forgetProgram(); const at = await look(path.join(dir, 'ffmpeg.exe'), path.join(dir, 'ffprobe.exe'), "Jarvis's own folder", o.signal, 100_000).catch((e: unknown) => { if (e instanceof Error && /took too long/.test(e.message)) throw new Busy(); throw new Error('ffmpeg is there, but Windows does not let it start. Smart App Control or an antivirus may block it.', { cause: e }); }); if (typeof at === 'string') throw new Error(`The ffmpeg I got does not work: ${at}.`); return at;
  } finally { await fs.promises.rm(zip, { force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {}); }
}
/** One file out of a zip, by the last part of its name. Our own few lines, because nothing else in Jarvis needs a packing program. */
export async function unpack(zip: string, name: string, to: string, signal: AbortSignal): Promise<void> {
  const f = await fs.promises.open(zip, 'r'), part = `${to}.part`; try {
    const size = (await f.stat()).size, read = async (at: number, n: number): Promise<Buffer> => { const b = Buffer.alloc(n); const { bytesRead } = await f.read(b, 0, n, at); return b.subarray(0, bytesRead); };
    const tail = await read(Math.max(0, size - 65_557), Math.min(size, 65_557)), e = tail.lastIndexOf(Buffer.from('PK\x05\x06', 'latin1')); if (e < 0) throw new Error('The packed file is damaged.');
    const dir = await read(tail.readUInt32LE(e + 16), tail.readUInt32LE(e + 12)); let at = 0;
    while (at + 46 <= dir.length && dir.readUInt32LE(at) === 0x02014b50) {
      const way = dir.readUInt16LE(at + 10), packed = dir.readUInt32LE(at + 20), whole = dir.readUInt32LE(at + 24), n = dir.readUInt16LE(at + 28), who = dir.toString('utf8', at + 46, at + 46 + n), off = dir.readUInt32LE(at + 42); at += 46 + n + dir.readUInt16LE(at + 30) + dir.readUInt16LE(at + 32);
      if (who.split('/').at(-1) !== name) continue; if (way !== 8 && way !== 0) throw new Error('The packed file is of a kind I do not know.');
      const head = await read(off, 30), from = off + 30 + head.readUInt16LE(26) + head.readUInt16LE(28), src = fs.createReadStream(zip, { start: from, end: from + packed - 1 }), out = fs.createWriteStream(part);
      await (way === 8 ? pipeline(src, createInflateRaw(), out, { signal }) : pipeline(src, out, { signal })); if ((await fs.promises.stat(part)).size !== whole) throw new Error('The packed file is damaged.');
      await fs.promises.rename(part, to); return;
    } throw new Error(`${name} is not in the packed file.`);
  } finally { await f.close(); await fs.promises.rm(part, { force: true }).catch(() => {}); }
}
