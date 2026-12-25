/** The files of a project: what an AI may write and where, how its answer is read, and every version that ever was. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Db } from '../core/db.ts';
import { inside, real } from '../tools/places.ts';

/** path with / -> text */
export type Files = Record<string, string>;
export const MOST = { files: 60, one: 300_000, all: 2_000_000 };
/** Plain text that a browser or Node reads. Nothing that Windows starts by a double click. */
const MAY = /\.(html?|css|m?js|cjs|json|txt|md|svg|csv|tsv|xml|webmanifest)$/i;
/** In a folder that was there before: other source text too, never scripts that Windows starts by itself. */
const SOURCE = /\.(html?|css|scss|sass|less|m?[jt]sx?|c[jt]s|json|txt|md|svg|csv|tsv|xml|webmanifest|ya?ml|toml|ini|py|rb|php|java|kt|kts|go|rs|c|h|cc|cpp|hpp|cs|swift|dart|lua|sql|r|vue|svelte|astro|graphql|tex)$/i;
const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
export const isText = (p: string, folder = false): boolean => (folder ? SOURCE : MAY).test(p);

/** A plain path below the project folder, or an error in plain words. */
export function safePath(p: string, folder = false): string {
  const s = p.trim().replace(/\\/g, '/').replace(/^\.\//, ''), parts = s.split('/'), bad = (why: string): never => { throw new Error(`"${p.slice(0, 120)}" ${why}`); };
  if (!s || s.length > 160 || path.win32.isAbsolute(s) || path.posix.isAbsolute(s) || parts.some((x) => x === '..')) return bad('is outside the project folder, so it was not written.');
  if (parts.length > 6 || parts.some((x) => !x || x === '.' || !/^[\p{L}\p{M}\p{N}_()+@ .[\]-]+$/u.test(x) || /^[ .]|[ .]$/.test(x) || RESERVED.test(x))) return bad('is not a plain file name.');
  if (parts.some((x) => /^(node_modules|results)$/i.test(x)) || /^(package(-lock)?|npm-shrinkwrap)\.json$/i.test(s)) return bad(folder ? 'is a file that I do not change in a folder of yours.' : 'is written by Jarvis itself, not by an agent.');
  if (!isText(s, folder)) return bad('is a kind of file that agents may not write.'); return s;
}

export type Answer = { files: { path: string; text: string }[]; edits: { path: string; old: string; now: string }[]; /** checks that the agent says are wrong */ wrong: { name: string; why: string }[]; /** the end was missing: the answer was cut off */ cut: boolean };
const HEAD = /^={3,} ?(FILE|EDIT|WRONG CHECK|END) ?(?:: ?(.*?))? ?={3,}\s*$/;
const fence = (s: string): string => { const m = /^\s*```[\w-]*\n([\s\S]*?)\n?```\s*$/.exec(s); return m ? m[1]! : s; };
/** Reads what an agent wrote: whole files, or exact replacements. */
export function readAnswer(text: string): Answer {
  const out: Answer = { files: [], edits: [], wrong: [], cut: true }; let at: { kind: string; name: string; lines: string[] } | undefined;
  const put = () => {
    if (!at) return; const body = at.lines.join('\n');
    if (at.kind === 'FILE') { const t = fence(body).replace(/^\n+/, '').replace(/\s+$/, ''); out.files.push({ path: at.name, text: t + '\n' }); }
    else if (at.kind === 'WRONG CHECK') out.wrong.push({ name: at.name, why: body.trim().slice(0, 300) });
    else for (const x of fence(body).split(/^-{3,} ?OLD ?-{3,}[ \t]*$/m).slice(1)) { const [old, now] = x.split(/^-{3,} ?NEW ?-{3,}[ \t]*$/m); if (now !== undefined) out.edits.push({ path: at.name, old: old!.replace(/^\n/, '').replace(/\n$/, ''), now: now.replace(/^\n/, '').replace(/\n$/, '') }); }
    at = undefined;
  };
  for (const l of text.replace(/\r\n?/g, '\n').split('\n')) { const m = HEAD.exec(l); if (!m) { at?.lines.push(l); continue; } put(); if (m[1] === 'END') { out.cut = false; break; } at = { kind: m[1]!, name: (m[2] ?? '').trim(), lines: [] }; }
  // Cut off: the last file is not whole, so it does not count.
  if (out.cut) at = undefined; return out;
}
/** Puts an answer on top of the files. `only`: the files this agent may touch. Says what could not be done. */
export function apply(files: Files, a: Answer, o: { only?: string[]; folder?: boolean } = {}): { files: Files; problems: string[]; touched: string[] } {
  const out = { ...files }, problems: string[] = [], touched = new Set<string>(), low = new Map(Object.keys(out).map((k) => [k.toLowerCase(), k]));
  const place = (p: string): string | undefined => { try { const s = safePath(p, o.folder), k = low.get(s.toLowerCase()) ?? s; if (o.only && !o.only.some((x) => x.toLowerCase() === k.toLowerCase())) { problems.push(`${k} belongs to another agent, so it was left as it is.`); return undefined; } return k; } catch (e) { problems.push((e as Error).message); return undefined; } };
  for (const f of a.files) { const p = place(f.path); if (!p) continue; if (f.text.length > MOST.one) { problems.push(`${p} is too long.`); continue; } out[p] = out[p]?.includes('\r\n') ? f.text.replace(/\n/g, '\r\n') : f.text; // the line ends stay as they were
    low.set(p.toLowerCase(), p); touched.add(p); }
  for (const e of a.edits) {
    const p = place(e.path); if (!p) continue; const t = out[p]; if (t === undefined) { problems.push(`${p} does not exist, so it could not be edited.`); continue; } const crlf = t.includes('\r\n'), was = crlf ? t.replace(/\r\n/g, '\n') : t;
    const n = e.old ? was.split(e.old).length - 1 : 0; if (n !== 1) { problems.push(`In ${p} the text to replace was found ${n} times instead of once: "${e.old.slice(0, 80)}"`); continue; } const now = was.replace(e.old, () => e.now); if (now.length > MOST.one) { problems.push(`${p} is too long.`); continue; } out[p] = crlf ? now.replace(/\n/g, '\r\n') : now; touched.add(p);
  }
  if (Object.keys(out).length > (o.folder ? 5000 : MOST.files)) throw new Error(`That would be more than ${MOST.files} files.`); if (!o.folder && Object.values(out).reduce((n, t) => n + t.length, 0) > MOST.all) throw new Error('The project got too big.');
  return { files: out, problems, touched: [...touched] };
}

export const sha = (s: string): string => createHash('sha256').update(s).digest('hex');
/** The place of a file in a folder. No link on the way may lead out of it. */
export function place(dir: string, p: string): string { const top = real(dir), f = path.join(top, ...p.split('/')); if (!inside(f, top) || !inside(real(f), top) || (fs.existsSync(f) && real(f).toLowerCase() !== f.toLowerCase())) throw new Error(`${p} leads out of the project folder, so I left it alone.`); return f; }
/** On Windows a file that was just written is often held for a moment by the virus scanner or OneDrive. */
function rename(from: string, to: string): void { for (let go = 1; ; go++) try { fs.renameSync(from, to); return; } catch (e) { if (go >= 8 || !/^(EPERM|EACCES|EBUSY)$/.test((e as NodeJS.ErrnoException).code ?? '')) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25 * go); } }
export function put(dir: string, p: string, text: string): void { const f = place(dir, p); fs.mkdirSync(path.dirname(f), { recursive: true }); place(dir, p); const part = `${f}.${process.pid}.part`; try { fs.writeFileSync(part, text); rename(part, f); } catch (e) { try { fs.rmSync(part, { force: true }); } catch { /* gone */ } throw new Error(`${p} could not be saved. Is it open in another program?`, { cause: e }); } }
const SKIP = /^(node_modules|results|dist|build|out|target|vendor|bower_components|__pycache__|venv|coverage)$/i;
/** Text files below a folder. Links, hidden files and what `no` names are left out. */
export function readAll(dir: string, o: { folder?: boolean; no?(name: string): boolean; most?: number } = {}): { files: Files; left: string[] } {
  const top = real(dir), files: Files = {}, left: string[] = []; let all = 0, n = 0;
  const go = (d: string, rel: string, deep: number): void => { let l: fs.Dirent[]; try { l = fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => Number(a.isDirectory()) - Number(b.isDirectory()) || a.name.localeCompare(b.name)); } catch { return; }
    for (const f of l) { const p = rel ? `${rel}/${f.name}` : f.name; if (f.name.startsWith('.') || o.no?.(f.name) || f.isSymbolicLink()) continue; if (f.isDirectory()) { if (SKIP.test(f.name) || deep > 8) left.push(p + '/'); else go(path.join(d, f.name), p, deep + 1); continue; }
      if (!f.isFile()) continue; if (++n > 5000) return; const at = path.join(d, f.name); if (!isText(f.name, o.folder) || (!rel && /^(package-lock|npm-shrinkwrap)\.json$/.test(f.name))) { left.push(p); continue; } try { const size = fs.statSync(at).size; if (size > MOST.one || all + size > (o.most ?? MOST.all)) { left.push(p); continue; } const t = fs.readFileSync(at, 'utf8'); if (t.includes('\0') || t.includes('\uFFFD')) { left.push(p); continue; } files[p] = t; all += size; } catch { left.push(p); } } };
  go(top, '', 0); return { files, left };
}

/** null = the file was not there. */
export type Version = Record<string, string | null>;
/** Texts by their fingerprint, so many versions of a file cost little. */
export class Versions {
  private dir: string; constructor(dir: string) { this.dir = dir; }
  private at(h: string): string { return path.join(this.dir, h.slice(0, 2), h); }
  keep(files: Files): Version { const out: Version = {}; for (const [p, t] of Object.entries(files)) { const h = sha(t), f = this.at(h); if (fs.statSync(f, { throwIfNoEntry: false })?.size !== Buffer.byteLength(t)) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(`${f}.part`, t, { mode: 0o600 }); rename(`${f}.part`, f); } out[p] = h; } return out; }
  text(h: string): string { let t: string | undefined; try { t = fs.readFileSync(this.at(h), 'utf8'); } catch { /* said below */ } if (t === undefined || sha(t) !== h) throw new Error('An old version is missing or damaged on the disk, so I did not use it.'); return t; }
  files(v: Version): Files { return Object.fromEntries(Object.entries(v).filter((x): x is [string, string] => x[1] !== null).map(([p, h]) => [p, this.text(h)])); }
  /** Makes the folder look like `to`. Reads everything first, so a damaged version changes nothing. */
  write(dir: string, from: Version, to: Version): string[] { const next = this.files(to), changed: string[] = []; for (const [p, t] of Object.entries(next)) { if (this.now(dir, p) === t) continue; put(dir, p, t); changed.push(p); } for (const [p, h] of Object.entries(from)) if (h !== null && next[p] === undefined) { fs.rmSync(place(dir, p), { force: true }); changed.push(p); } return changed; }
  now(dir: string, p: string): string | null { try { return fs.readFileSync(place(dir, p), 'utf8'); } catch (e) { if ((e as NodeJS.ErrnoException).code) return null; throw e; } }
}
export type Row = { id: string; data: string };
/** Small JSON records in the database. */
export class Records<T extends { id: string }> { private db: Db; private table: string; constructor(db: Db, table: string) { this.db = db; this.table = table; }
  all(): T[] { return (this.db.prepare(`select data from ${this.table} order by updated desc`).pluck().all() as string[]).flatMap((d) => { const x = this.read(d); return x ? [x] : []; }); }
  /** One damaged line must not hide all the others. */
  private read(d: string): T | undefined { try { const x = JSON.parse(d) as T | null; return x && typeof x === 'object' && x.id ? x : undefined; } catch { return undefined; } }
  get(id: string): T | undefined { const d = this.db.prepare(`select data from ${this.table} where id=?`).pluck().get(id) as string | undefined; return d ? this.read(d) : undefined; }
  save(x: T & { updated: number }): void { this.db.prepare(`insert into ${this.table}(id,updated,data) values(?,?,?) on conflict(id) do update set updated=excluded.updated, data=excluded.data`).run(x.id, x.updated, JSON.stringify(x)); }
  drop(id: string): void { this.db.prepare(`delete from ${this.table} where id=?`).run(id); } }
