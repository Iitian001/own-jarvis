import fs from 'node:fs';
import path from 'node:path';
import { inside, type Places } from './places.ts';
import { laptop } from './os/os.ts';

export const SKIP = new Set(['node_modules', '.git', 'appdata', '$recycle.bin', 'system volume information', '.cache', '__pycache__', '.venv', 'venv']);
export const TEXT = /(?:\.(?:txt|md|markdown|csv|tsv|log|json|jsonl|xml|ya?ml|toml|ini|cfg|conf|html?|css|scss|js|mjs|cjs|jsx|ts|tsx|py|rb|go|rs|java|kt|c|h|cpp|hpp|cs|php|sql|sh|ps1|bat|cmd|tex|srt|vtt|ics|vcf|rtf|svg|env\.example|vue|svelte|astro|mts|cts|kts|swift|dart|scala|less|sass|cshtml|razor|csproj|gradle|tf|erb|ejs|hbs|twig|graphql|prisma)|(?:^|[\\/])dockerfile)$/i;
export const TYPES: Record<string, RegExp> = { document: /\.(pdf|docx?|odt|rtf|txt|md|epub)$/i, spreadsheet: /\.(xlsx?|xlsm|ods|csv)$/i, presentation: /\.(pptx?|odp)$/i, picture: /\.(jpe?g|png|gif|webp|bmp|heic|tiff?|svg)$/i, video: /\.(mp4|mkv|mov|avi|webm|wmv)$/i, music: /\.(mp3|wav|flac|m4a|ogg|aac|wma)$/i, archive: /\.(zip|7z|rar|tar|gz)$/i };

export type FindAsk = { name?: string; containing?: string; type?: string; folder?: string; days?: number; max: number };
export type FindHit = { path: string; size: number; changed: number; score: number };
export type FindOut = { hits: FindHit[]; found: number; cut: boolean; how: 'windows' | 'index' | 'walk'; ms: number };
type Entry = { path: string; name: string; low: string; dir: boolean; size: number; changed: number };
type Cache = { key: string; at: number; list: Entry[]; cut: boolean };

const wordsOf = (name?: string) => (name ?? '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
const need = (words: string[]) => Math.ceil(words.length * 0.6);
const scoreOf = (low: string, words: string[]) => words.filter((w) => low.includes(w)).length;
const rootsOf = (places: Places, folder?: string) => {
  const all = folder ? [places.allow(folder)] : places.roots();
  return all.filter((d) => !all.some((o) => o !== d && inside(d, o)));
};
const skipName = (places: Places, name: string) => places.hidden(name) || SKIP.has(name.toLowerCase());
const typeOk = (name: string, isDir: boolean, a: FindAsk, words: string[], inText: boolean) => {
  if (a.type === 'folder') return isDir;
  if (isDir) return !(a.type || inText || !words.length);
  return !(a.type && !TYPES[a.type]?.test(name));
};

type Walk = { hits: FindHit[]; cut: boolean; list: Entry[] };

/** Walk allowed folders. `keepAll` stores every file for the name index. Name searches skip a stat until the name matches. */
async function walk(places: Places, a: FindAsk, signal: AbortSignal, end: number, keepAll: boolean): Promise<Walk> {
  const words = wordsOf(a.name), inText = a.containing?.toLowerCase(), since = a.days ? Date.now() - a.days * 864e5 : 0;
  const hits: FindHit[] = [], list: Entry[] = []; let looked = 0, cut = false;
  const todo = rootsOf(places, a.folder).map((d) => ({ d, depth: 0 }));
  while (todo.length) {
    if (signal.aborted) throw new Error('Stopped.'); if (Date.now() > end || looked > 200_000) { cut = true; break; }
    const { d, depth } = todo.shift()!; const dirents = await fs.promises.readdir(d, { withFileTypes: true }).catch(() => []);
    for (const e of dirents) {
      looked++; const full = path.join(d, e.name); if (e.isSymbolicLink() || skipName(places, e.name)) continue; const isDir = e.isDirectory();
      if (isDir && depth < 12 && !e.name.startsWith('.')) todo.push({ d: full, depth: depth + 1 });
      const low = e.name.toLowerCase(), found = scoreOf(low, words), named = !words.length || found >= need(words);
      if (!keepAll && !inText && !named) continue;
      if (!keepAll && !typeOk(e.name, isDir, a, words, !!inText)) continue;
      let s: fs.Stats; try { s = await fs.promises.stat(full); } catch { continue; }
      if (keepAll) list.push({ path: full, name: e.name, low, dir: isDir, size: isDir ? 0 : s.size, changed: s.mtimeMs });
      if (!typeOk(e.name, isDir, a, words, !!inText)) continue;
      if (words.length && found < need(words)) continue;
      if (s.mtimeMs < since) continue;
      if (inText) { if (isDir || !TEXT.test(e.name) || s.size > 2e6) continue; const t = await fs.promises.readFile(full, 'utf8').catch(() => ''); if (!t.toLowerCase().includes(inText)) continue; }
      hits.push({ path: full, size: s.size, changed: s.mtimeMs, score: found });
    }
  }
  hits.sort((x, y) => y.score - x.score || y.changed - x.changed);
  return { hits, cut, list };
}

export const walkFind = (places: Places, a: FindAsk, signal: AbortSignal, end: number) => walk(places, a, signal, end, false);

async function windowsHits(places: Places, a: FindAsk, folders: string[]): Promise<FindHit[] | null> {
  const words = wordsOf(a.name); if (!words.length || a.containing || process.platform !== 'win32' || !laptop().searchFiles) return null;
  try {
    const raw = await laptop().searchFiles!({ words, folders, max: Math.min(100, Math.max(a.max * 4, 20)) });
    const since = a.days ? Date.now() - a.days * 864e5 : 0, hits: FindHit[] = [];
    for (const h of raw) {
      let full: string; try { full = places.allow(h.path); } catch { continue; }
      const name = path.basename(full); if (skipName(places, name)) continue;
      let s: fs.Stats; try { s = await fs.promises.stat(full); } catch { continue; }
      const isDir = s.isDirectory(); if (!typeOk(name, isDir, a, words, false)) continue;
      const found = scoreOf(name.toLowerCase(), words); if (found < need(words) || s.mtimeMs < since) continue;
      hits.push({ path: full, size: isDir ? 0 : s.size, changed: s.mtimeMs, score: found });
    }
    hits.sort((x, y) => y.score - x.score || y.changed - x.changed);
    return hits;
  } catch { return null; }
}

function fromIndex(list: Entry[], places: Places, a: FindAsk): FindHit[] {
  const words = wordsOf(a.name), since = a.days ? Date.now() - a.days * 864e5 : 0, hits: FindHit[] = [];
  const roots = rootsOf(places, a.folder);
  for (const e of list) {
    if (!roots.some((d) => inside(e.path, d) || e.path === d)) continue;
    if (!typeOk(e.name, e.dir, a, words, false)) continue;
    const found = scoreOf(e.low, words); if (words.length && found < need(words)) continue;
    if (e.changed < since) continue;
    try { places.allow(e.path); if (!fs.existsSync(e.path)) continue; } catch { continue; }
    hits.push({ path: e.path, size: e.size, changed: e.changed, score: found });
  }
  hits.sort((x, y) => y.score - x.score || y.changed - x.changed);
  return hits;
}

export class FileFinder {
  private places: Places; private cache?: Cache; private building?: Promise<Cache>;
  constructor(places: Places) { this.places = places; }
  warm(): void { void this.index(AbortSignal.timeout(20_000)).catch(() => {}); }
  private key(folder?: string): string { return JSON.stringify(rootsOf(this.places, folder)); }
  private fresh(key: string): Cache | undefined { return this.cache && this.cache.key === key && Date.now() - this.cache.at < 8_000 && this.cache.list.length ? this.cache : undefined; }
  private async index(signal: AbortSignal, folder?: string): Promise<Cache> {
    const key = this.key(folder), hit = this.fresh(key); if (hit) return hit;
    if (this.building) { const c = await this.building; if (c.key === key && c.list.length) return c; }
    this.building = (async () => {
      const built = await walk(this.places, { max: 100, folder }, signal, Date.now() + 20_000, true);
      const cache = { key, at: Date.now(), list: built.list, cut: built.cut }; this.cache = cache; return cache;
    })();
    try { return await this.building; } finally { this.building = undefined; }
  }
  async find(a: FindAsk, signal: AbortSignal): Promise<FindOut> {
    const t0 = Date.now(), end = t0 + 20_000, folders = rootsOf(this.places, a.folder);
    if (!a.containing) {
      const win = await windowsHits(this.places, a, folders);
      if (win?.length) { this.warm(); return { hits: win.slice(0, a.max), found: win.length, cut: false, how: 'windows', ms: Date.now() - t0 }; }
      const cached = this.fresh(this.key(a.folder)) ?? (this.building ? await this.building.catch(() => undefined) : undefined);
      if (cached?.list.length && cached.key === this.key(a.folder)) {
        const hits = fromIndex(cached.list, this.places, a);
        return { hits: hits.slice(0, a.max), found: hits.length, cut: cached.cut, how: 'index', ms: Date.now() - t0 };
      }
    }
    const walked = await walkFind(this.places, a, signal, end);
    if (!a.containing) this.warm();
    return { hits: walked.hits.slice(0, a.max), found: walked.hits.length, cut: walked.cut, how: 'walk', ms: Date.now() - t0 };
  }
}

const held = new WeakMap<Places, FileFinder>();
export const finderOf = (places: Places): FileFinder => { let f = held.get(places); if (!f) held.set(places, (f = new FileFinder(places))); return f; };
