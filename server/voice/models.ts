/** Speech models: pinned address, size and SHA-256 for every file. Downloads carry on where they stopped. */
import { createHash, type Hash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { netWords } from '../../scripts/way.mjs';
import manifest from './manifest.json' with { type: 'json' };

export type ModelId = keyof typeof manifest;
export type ModelFile = { path: string; url: string; size: number; sha256: string };
export const MODELS: Record<ModelId, { use: string; licence: string; files: ModelFile[] }> = manifest;
export const sizeOf = (id: ModelId): number => MODELS[id].files.reduce((a, f) => a + f.size, 0);
const stampOf = (files: ModelFile[]) => createHash('sha256').update(JSON.stringify(files)).digest('hex');
const feed = async (h: Hash, file: string, signal?: AbortSignal) => { for await (const c of fs.createReadStream(file, { highWaterMark: 1 << 20, signal })) h.update(c as Buffer); };
const wait = (ms: number, signal?: AbortSignal) => new Promise<void>((ok, no) => { const t = setTimeout(ok, ms); signal?.addEventListener('abort', () => { clearTimeout(t); no(signal.reason as Error); }, { once: true }); });

export class DownloadError extends Error {}
/** For files nobody asked for: given up when after `after` ms less than `perSecond` bytes arrived each second, so it does not take the whole line. */
export type Quiet = { perSecond: number; after: number };

export class ModelStore {
  readonly dir: string; private running = new Map<ModelId, Promise<string>>(); private files: (id: ModelId) => ModelFile[]; private pause: number;
  constructor(dir: string, files: (id: ModelId) => ModelFile[] = (id) => MODELS[id].files, pause = 500) { this.dir = dir; this.files = files; this.pause = pause; }
  folder(id: ModelId): string { return path.join(this.dir, id); }
  /** Checked once after download; later starts trust the stamp and the file sizes. */
  has(id: ModelId): boolean {
    const d = this.folder(id), files = this.files(id);
    try { return fs.readFileSync(path.join(d, '.ok'), 'utf8') === stampOf(files) && files.every((f) => fs.statSync(path.join(d, f.path)).size === f.size); } catch { return false; }
  }
  /** `ok` when the stamp and sizes match; `bad` when a folder is there but wrong; `missing` when nothing was downloaded. */
  state(id: ModelId): 'ok' | 'missing' | 'bad' {
    if (this.has(id)) return 'ok';
    try { return fs.existsSync(this.folder(id)) ? 'bad' : 'missing'; } catch { return 'missing'; }
  }
  /** Bytes still to fetch for these sets. */
  missing(ids: ModelId[]): number { return ids.filter((id) => !this.has(id)).reduce((a, id) => a + this.files(id).reduce((b, f) => b + f.size - (fs.statSync(path.join(this.folder(id), f.path), { throwIfNoEntry: false })?.size ?? fs.statSync(path.join(this.folder(id), f.path + '.part'), { throwIfNoEntry: false })?.size ?? 0), 0), 0); }

  async ensure(ids: ModelId[], onProgress: (pct: number) => void = () => {}, signal?: AbortSignal, quiet?: Quiet): Promise<void> {
    if (quiet) return this.quietly(ids, onProgress, signal, quiet); const need = ids.filter((id) => !this.has(id)); if (!need.length) return;
    const left = this.missing(need), disk = await fs.promises.statfs(this.dir).catch(() => undefined);
    if (disk && disk.bavail * disk.bsize < left + 300e6) throw new DownloadError(`Not enough free disk space for the voice files. They need ${Math.ceil((left + 300e6) / 1e6)} MB.`);
    const total = need.reduce((a, id) => a + this.files(id).reduce((b, f) => b + f.size, 0), 0); let before = 0;
    for (const id of need) { const size = this.files(id).reduce((b, f) => b + f.size, 0); await this.one(id, (n) => onProgress(Math.min(100, ((before + n) / total) * 100)), signal); before += size; }
    onProgress(100);
  }
  private async quietly(ids: ModelId[], onProgress: (pct: number) => void, signal: AbortSignal | undefined, q: Quiet): Promise<void> {
    const slow = new AbortController(), at = this.missing(ids), t = setTimeout(() => { if (at - this.missing(ids) < (q.perSecond * q.after) / 1000) slow.abort(new DownloadError('The internet is too slow now for the better voice, so I get it another time.')); }, q.after);
    try { await this.ensure(ids, onProgress, signal ? AbortSignal.any([signal, slow.signal]) : slow.signal); } finally { clearTimeout(t); }
  }
  private one(id: ModelId, onBytes: (n: number) => void, signal?: AbortSignal): Promise<string> {
    let p = this.running.get(id); if (!p) { p = this.fetchSet(id, onBytes, signal).finally(() => this.running.delete(id)); this.running.set(id, p); } return p;
  }
  private async fetchSet(id: ModelId, onBytes: (n: number) => void, signal?: AbortSignal): Promise<string> {
    const dir = this.folder(id), files = this.files(id); let done = 0;
    for (const f of files) {
      const out = path.join(dir, f.path); await fs.promises.mkdir(path.dirname(out), { recursive: true });
      if (fs.statSync(out, { throwIfNoEntry: false })?.size === f.size) { const h = createHash('sha256'); await feed(h, out, signal); if (h.digest('hex') === f.sha256) { done += f.size; onBytes(done); continue; } }
      // A line that breaks off again and again, but brings a little each time, gets there: only tries that brought nothing count.
      const here = () => fs.statSync(out + '.part', { throwIfNoEntry: false })?.size ?? 0; let had = here();
      for (let tries = 0; ; tries++) {
        try { await this.fetchFile(f, out, (n) => onBytes(done + n), signal); break; }
        catch (e) { if (signal?.aborted) throw signal.reason; const now = here(); if (now > had + 100_000) tries = 0; had = now; const why = netWords(e); if (tries >= 4 || (tries >= 1 && /There is no internet/.test(why ?? ''))) throw new DownloadError(`Could not download the voice files (${path.basename(f.path)}). ${why ?? 'Check the internet, then try again.'} What arrived so far is kept.`, { cause: e }); await wait(this.pause * 2 ** tries, signal); }
      }
      done += f.size; onBytes(done);
    }
    await fs.promises.writeFile(path.join(dir, '.ok'), stampOf(files)); return dir;
  }
  private async fetchFile(f: ModelFile, out: string, onBytes: (n: number) => void, signal?: AbortSignal): Promise<void> {
    const part = out + '.part'; let have = fs.statSync(part, { throwIfNoEntry: false })?.size ?? 0; if (have > f.size) { await fs.promises.rm(part); have = 0; }
    let h = createHash('sha256'); if (have) await feed(h, part, signal);
    if (have < f.size) {
      // No data for 30 s counts as a broken connection.
      const stall = new AbortController(); let t = setTimeout(() => stall.abort(new Error('stalled')), 30_000);
      const file = await fs.promises.open(part, have ? 'a' : 'w');
      try {
        const r = await fetch(f.url, { headers: have ? { range: `bytes=${have}-` } : {}, signal: signal ? AbortSignal.any([signal, stall.signal]) : stall.signal });
        const page = /text\/html/i.test(r.headers.get('content-type') ?? ''); if (!r.body || (!r.ok && !page)) throw new Error(`HTTP ${r.status}`);
        // A hotel or college page, or anything else that is not this file, must not touch what is here.
        const size = r.headers.get('content-length'), start = /^bytes (\d+)-/.exec(r.headers.get('content-range') ?? '')?.[1]; if (page || (size && Number(size) !== (r.status === 206 ? f.size - have : f.size)) || (r.status === 206 && start && Number(start) !== have)) { await r.body.cancel(); throw new Error('unexpected redirect: a page of this network came instead of the file'); }
        if (have && r.status !== 206) { await file.truncate(0); have = 0; h = createHash('sha256'); } // this server cannot resume
        for await (const c of Readable.fromWeb(r.body as never)) { const b = c as Buffer; have += b.length; if (have > f.size) throw new Error('longer than expected'); h.update(b); await file.write(b); onBytes(have); clearTimeout(t); t = setTimeout(() => stall.abort(new Error('stalled')), 30_000); }
      } finally { clearTimeout(t); await file.close(); }
      if (have < f.size) throw new Error('cut off');
    }
    if (h.digest('hex') !== f.sha256) { await fs.promises.rm(part, { force: true }); throw new Error('checksum does not match'); }
    await fs.promises.rm(out, { force: true }); await fs.promises.rename(part, out);
  }
}
