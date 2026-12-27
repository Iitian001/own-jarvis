/** One file from the internet onto the disk: checked by its first bytes, limited in size, never over another file, marked as "from the internet", and no half file stays behind. */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import type net from 'node:net';
import path from 'node:path';
import { safeStream } from '../tools/net.ts';
import type { Kind } from './sources.ts';
import { closedSay, closedSite } from './words.ts';

export const LIMIT = { picture: 25e6, video: 150e6, /** in all; 20 seconds without a byte end one try long before */ time: { picture: 240_000, video: 600_000 }, /** stays free on the disk */ spare: 1e9 };
/** What it really is, whatever its name or the site says. Only these; SVG, web pages, programs and everything unknown: undefined. */
export function sniff(b: Buffer): { kind: Kind; ext: string } | undefined {
  const s = b.toString('latin1', 0, 4096), at = (n: number, x: string): boolean => s.startsWith(x, n);
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { kind: 'picture', ext: 'jpg' }; if (at(0, '\x89PNG\r\n\x1a\n') && at(12, 'IHDR')) return { kind: 'picture', ext: 'png' };
  if (/^GIF8[79]a/.test(s)) return { kind: 'picture', ext: 'gif' }; if (at(0, 'RIFF') && at(8, 'WEBPVP8')) return { kind: 'picture', ext: 'webp' };
  if (at(4, 'ftyp')) { const brand = s.slice(8, 12); return brand === 'qt  ' ? { kind: 'video', ext: 'mov' } : /^(isom|iso[2-9]|mp4[12]|avc1|M4V |M4VH|M4VP|dash|MSNV|mmp4|f4v |3gp\d)$/.test(brand) ? { kind: 'video', ext: 'mp4' } : undefined; }
  if (at(0, '\x1aE\xdf\xa3')) return s.slice(0, 80).includes('webm') ? { kind: 'video', ext: 'webm' } : s.slice(0, 80).includes('matroska') ? { kind: 'video', ext: 'mkv' } : undefined; return undefined;
}
/** A name that Windows takes, from words of any kind. */
export const fileName = (s: string): string => { const n = s.normalize('NFC').replace(/[^\p{L}\p{M}\p{N} ()_-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80).replace(/[\ud800-\udbff]$/, '').trim(); return !n || /^(con|prn|aux|nul|com[\d¹²³]|lpt[\d¹²³])$/i.test(n) ? 'Download' : n.charAt(0).toUpperCase() + n.slice(1); };
const PART = /^\.jarvis-[0-9a-f]{8}\.part$/;
/** After a power cut a half file can be left. Nobody else uses these names. */
export async function sweep(dir: string): Promise<void> { for (const f of await fs.promises.readdir(dir).catch(() => [])) if (PART.test(f)) { const p = path.join(dir, f); const s = await fs.promises.stat(p).catch(() => null); if (s && Date.now() - s.mtimeMs > 3_600_000) await fs.promises.rm(p, { force: true }).catch(() => {}); } }

export type Saved = { path: string; bytes: number; url: string; kind: Kind };
export type Opts = { kind?: Kind; name: string; dir(kind: Kind): string; signal: AbortSignal; /** `n`: bytes so far */ tick?(n: number, of?: number): void; lookup?: net.LookupFunction; headers?: Record<string, string> };
export async function save(url: string, o: Opts): Promise<Saved> {
  const quick = new AbortController(), signal = AbortSignal.any([o.signal, quick.signal]); let clock = setTimeout(() => quick.abort(new Error('It took too long.')), LIMIT.time[o.kind ?? 'picture']); let tmp = '', out: fs.promises.FileHandle | undefined, body: import('node:http').IncomingMessage | undefined;
  try {
    const see = (u: URL): void => { const no = closedSite(u.hostname); if (no) throw new Error(closedSay(no)); }, r = await safeStream(url, { signal, lookup: o.lookup, headers: o.headers, see }); body = r.body; body.on('error', () => {});
    if (r.status !== 200) throw new Error(r.status === 404 || r.status === 410 ? 'There is no file at that address any more.' : r.status === 401 || r.status === 403 ? 'That site does not give this file to me.' : r.status === 429 || r.status === 503 ? 'That site is busy and asks me to come back later.' : `The site answered ${r.status}.`);
    if (body.headers['content-encoding'] && body.headers['content-encoding'] !== 'identity') throw new Error('The site sent the file packed, so I cannot check it.');
    // The connection breaks off: it goes on where it stopped, but only when the site proves that it is still the same file.
    const sign = [r.body.headers.etag].find((x) => x && !x.startsWith('W/')) ?? r.body.headers['last-modified'];
    const parts = async function* (): AsyncGenerator<Buffer> {
      for (let tries = 0; ; tries++) {
        try { if (!body) throw new Error('cut'); for await (const c of body as AsyncIterable<Buffer>) yield c; if (r.length === undefined || !what || n >= r.length) return; throw new Error('cut'); } catch (e) {
          if (signal.aborted || !what || !sign || r.length === undefined || n >= r.length || tries >= 4) throw signal.aborted ? e : new Error(r.length !== undefined && n < r.length ? 'The connection broke off, so the file did not arrive completely.' : 'The connection broke off.', { cause: e });
          body?.destroy(); await new Promise((ok) => setTimeout(ok, 500 * (tries + 1))); signal.throwIfAborted(); const go = await safeStream(r.url, { signal, lookup: o.lookup, headers: { ...o.headers, range: `bytes=${n}-`, 'if-range': sign }, see }).catch((x: unknown) => { if (signal.aborted) throw x; return undefined; }); if (!go) { body = undefined; continue; }
          body = go.body; body.on('error', () => {}); if (go.status !== 206 || !new RegExp(`^bytes ${n}-\\d+/${r.length}$`).test(String(body.headers['content-range'] ?? ''))) throw new Error('The connection broke off, so the file did not arrive completely.', { cause: e });
        }
      }
    };
    let head: Buffer = Buffer.alloc(0), what: ReturnType<typeof sniff>, n = 0, max = 0, dir = '';
    const begin = async (): Promise<void> => {
      what = sniff(head); if (!what) throw new Error(/^\s*(?:<!doctype html|<html|<\?xml|<svg|<head|<script)/i.test(head.toString('latin1', 0, 500)) ? 'That address is a page, not a picture or a video. Give me the address of the file itself.' : 'That is not a picture or a video that I know, so I did not keep it.');
      if (o.kind && what.kind !== o.kind) throw new Error(`That is not a ${o.kind}.`); if (what.kind === 'video' && o.kind !== 'video') { clearTimeout(clock); clock = setTimeout(() => quick.abort(new Error('It took too long.')), LIMIT.time.video); }
      max = LIMIT[what.kind]; if (r.length && r.length > max) throw new Error(`That file is too large: ${mb(r.length)}. I take ${what.kind}s up to ${mb(max)}.`);
      dir = o.dir(what.kind); await fs.promises.mkdir(dir, { recursive: true }); const d = await fs.promises.statfs(dir).catch(() => null); if (d && d.bavail * d.bsize < LIMIT.spare + (r.length ?? max)) throw new Error('The disk is almost full, so I did not download it.');
      tmp = path.join(dir, `.jarvis-${randomUUID().slice(0, 8)}.part`); out = await fs.promises.open(tmp, 'wx'); await write(head);
    };
    const write = async (c: Buffer): Promise<void> => { signal.throwIfAborted(); n += c.length; if (n > max) throw new Error(`That file is larger than ${mb(max)}, so I stopped.`); for (let i = 0; i < c.length; ) i += (await out!.write(c, i)).bytesWritten; o.tick?.(n, r.length); };
    for await (const c of parts()) { signal.throwIfAborted(); if (what) await write(c); else { head = Buffer.concat([head, c]); if (head.length >= 4096) await begin(); } }
    signal.throwIfAborted(); if (!what) { if (!head.length) throw new Error('The file is empty.'); await begin(); } if (r.length !== undefined && n !== r.length) throw new Error('The file did not arrive completely.');
    await out!.close(); out = undefined;
    // Windows then knows, as with a browser, that this file came from outside.
    if (process.platform === 'win32') { const at = new URL(r.url); await fs.promises.writeFile(`${tmp}:Zone.Identifier`, `[ZoneTransfer]\r\nZoneId=3\r\nHostUrl=${at.origin}${at.pathname}\r\n`).catch(() => {}); }
    for (let i = 1; ; i++) { const f = path.join(dir, `${o.name}${i > 1 ? ` (${i})` : ''}.${what!.ext}`); if (await place(tmp, f)) return { path: f, bytes: n, url: r.url, kind: what!.kind }; if (i > 500) throw new Error('There are too many files with this name.'); }
  } catch (e) { if (o.signal.aborted) throw new Error('Stopped.'); if (quick.signal.aborted) throw quick.signal.reason as Error; throw e; }
  finally { clearTimeout(clock); body?.destroy(); await out?.close().catch(() => {}); if (tmp) await fs.promises.rm(tmp, { force: true, maxRetries: 5, retryDelay: 100 }).catch(() => {}); }
}
/** Gives the finished file its name in one step, and never takes the place of another. False: that name is taken. */
async function place(tmp: string, f: string): Promise<boolean> {
  try { await fs.promises.link(tmp, f); return true; } catch (e) { const c = (e as NodeJS.ErrnoException).code; if (c === 'EEXIST') return false; }
  try { await fs.promises.copyFile(tmp, f, fs.constants.COPYFILE_EXCL); return true; } catch (e) { if ((e as NodeJS.ErrnoException).code === 'EEXIST') return false; throw e; } // memory sticks know no links
}
export const mb = (n: number): string => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB`);
