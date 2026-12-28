import fs from 'node:fs';
import path from 'node:path';
import { areaOf, changeable, NEW_TESTS } from '../../scripts/changeable.mjs';
import { again, baseOf, copyCalmly, copySource, filesOf, inspect, manifestFile, numbers, pageHash, readManifest, readState, removeCopy, sha, treeOf, writeWhole, type Manifest, type Tree } from '../../scripts/versions.mjs';
import type { ImproveFile, ImproveNumbers } from '../../shared/index.ts';
import { sizeOf, type Change } from './look.ts';

const text = (f: string): string => fs.readFileSync(f, 'utf8');
const NEED = 700;
export const whatIs = (rel: string): string => (rel.startsWith(NEW_TESTS) ? (rel.endsWith('.bench.ts') ? 'a new measurement' : 'a new test') : areaOf(rel)?.what ?? 'something else');

/** File work for one Jarvis: `home` is the owner's download, `root` the code that runs now (the same, or a version), `dir` where versions live. */
export class Copies {
  readonly dir: string; readonly home: string; readonly root: string; private not: string[]; private rootTree?: Tree; private homeTree?: Tree;
  private free: () => number;
  constructor(o: { home: string; root: string; data: string; free?: () => number }) { this.free = o.free ?? (() => { const s = fs.statfsSync(o.data); return s.bavail * s.bsize; }); this.home = o.home; this.root = o.root; this.dir = path.join(o.data, 'versions'); this.not = [o.data]; }
  work(id: string): string { return path.join(this.dir, `work-${id}`); }
  old(id: string): string { return path.join(this.dir, `old-${id}`); }
  /** The running code cannot change under us: read once. */
  get from(): Tree { return (this.rootTree ??= treeOf(this.root, { not: this.not }).tree); }
  get homeNow(): Tree { return (this.homeTree ??= treeOf(this.home, { not: this.not }).tree); }
  /** The download as it is on the disk now: the owner can pull at any time. */
  fresh(): Tree { this.homeTree = undefined; return this.homeNow; }

  /** A full disk would hurt the owner's data, not only this. */
  private room(): void { const mb = Math.floor(this.free() / 1e6); if (mb < NEED) throw new Error(`There is too little room on the disk (${mb} MB free). I need ${NEED} MB for a copy and the tests. Make some room and start it again.`); }
  /** A finished copy has a mark, so a copy that the power cut in half is made again. */
  make(id: string): string { const w = this.work(id), mark = `${w}.ok`; if (!fs.existsSync(mark) || !fs.existsSync(w)) { this.room(); fs.rmSync(mark, { force: true }); copySource(this.root, w, this.home, this.not); fs.writeFileSync(mark, ''); } return w; }
  /** The same without standing still in between. */
  async prepare(id: string, signal?: AbortSignal): Promise<string> { const w = this.work(id), mark = `${w}.ok`; if (!fs.existsSync(mark) || !fs.existsSync(w)) { this.room(); fs.rmSync(mark, { force: true }); await copyCalmly(this.root, w, this.home, this.not, signal); fs.writeFileSync(mark, ''); } return w; }
  drop(id: string): void { for (const d of [this.work(id), this.old(id)]) { fs.rmSync(`${d}.ok`, { force: true }); removeCopy(d); } }
  /** What this copy changed compared with the code that runs now. */
  changes(id: string): Change[] {
    const w = this.work(id), { tree, links } = treeOf(w, { strict: true }), from = this.from; if (links.length) throw new Error(`The copy holds a link: ${links[0]}.`);
    return [...new Set([...Object.keys(from), ...Object.keys(tree)])].sort().filter((r) => from[r] !== tree[r]).map((r) => ({ path: r, before: from[r] ? text(path.join(this.root, r)) : null, after: tree[r] ? text(path.join(w, r)) : null }));
  }
  /** One hash for exactly these files on exactly this download. The owner's yes is tied to it. */
  shaOf(id: string): string { return this.seal(treeOf(this.work(id), { strict: true })); }
  private seal(t: { tree: Tree; links: string[] }): string { return sha(JSON.stringify([baseOf(this.homeNow), baseOf(t.tree), t.links])); }
  files(ch: Change[]): ImproveFile[] { return ch.map((c) => { const n = sizeOf(c); return { path: c.path, what: whatIs(c.path), added: n.added, removed: n.removed, isNew: c.before === null }; }); }
  /** The old code with only the new tests, to see that they fail there. */
  async makeOld(id: string, ch: Change[], signal?: AbortSignal): Promise<string> { const o = this.old(id); this.room(); await copyCalmly(this.root, o, this.home, this.not, signal); for (const c of ch) if (c.path.startsWith(NEW_TESTS) && c.after !== null) { fs.mkdirSync(path.dirname(path.join(o, c.path)), { recursive: true }); fs.writeFileSync(path.join(o, c.path), c.after); } return o; }

  /** Numbers are never used twice, also not after an old version was cleaned away. */
  nextNumber(): number { const s = readState(this.dir); return Math.max(0, ...numbers(this.dir), s.active, ...s.history.map((h) => h.v), ...Object.keys(s.bad).map(Number)) + 1; }
  /** Turns a tested copy into version n. Can be repeated after a power cut at any point. */
  install(id: string, n: number, o: { title: string; why: string; numbers: ImproveNumbers[]; titles: string[]; /** the page that was built and tested */ page: string; yes: { at: number; sha: string } }): void {
    const w = this.work(id), to = path.join(this.dir, String(n)); if (pageHash(path.join(fs.existsSync(to) ? to : w, 'web', 'dist')) !== o.page) throw new Error('The page is not the one that was built and tested.'); if (!fs.existsSync(to)) { if (this.shaOf(id) !== o.yes.sha) throw new Error('The files are not the ones you said yes to.'); again(() => fs.renameSync(w, to)); } else if (this.seal(treeOf(to, { strict: true })) !== o.yes.sha) throw new Error('The files are not the ones you said yes to.');
    const home = this.homeNow, { tree } = treeOf(to, { strict: true }), files = Object.fromEntries(Object.entries(tree).filter(([r, h]) => home[r] !== h)), dist = path.join(to, 'web', 'dist');
    const m: Manifest = { n, made: Date.now(), from: readState(this.dir).active, base: baseOf(home), title: o.title, why: o.why, files, before: Object.fromEntries(Object.keys(files).map((r) => [r, home[r] ? text(path.join(this.home, r)) : null])), page: o.page, checks: { numbers: o.numbers, titles: o.titles }, yes: o.yes };
    writeWhole(manifestFile(this.dir, n), JSON.stringify(m)); const bad = inspect(this.home, this.dir, n, home); if (bad) throw new Error(bad.why); fs.rmSync(`${w}.ok`, { force: true });
  }
  /** Keeps the newest ones, the one in use and the ones "go back" may need. */
  tidy(keep = 8): void {
    const s = readState(this.dir), all = numbers(this.dir), stay = new Set([s.active, s.aside ?? 0, ...s.stack.slice(-3), ...all.slice(-keep)]);
    for (const n of all) if (!stay.has(n) || (s.bad[n] && n !== s.active && !all.slice(-3).includes(n))) try { removeCopy(path.join(this.dir, String(n))); fs.rmSync(manifestFile(this.dir, n), { force: true }); } catch { /* still in use: next time */ }
  }
  /** Copies nobody needs any more. */
  sweep(ids: Set<string>): void { let list: string[] = []; try { list = fs.readdirSync(this.dir); } catch { return; } for (const f of list) { const m = /^(?:work|old)-([\w-]+?)(?:\.ok)?$/.exec(f); if (m && !ids.has(m[1]!)) this.drop(m[1]!); } }

  /** My earlier changes, for putting them on top of a newer download. fits = the file there is still the one I started from. */
  carry(n: number): { path: string; text: string; before: string | null; fits: boolean }[] {
    const m = readManifest(this.dir, n); if (!m) return []; const now = this.from;
    return Object.keys(m.files).flatMap((r) => { const f = path.join(this.dir, String(n), r); if (!changeable(r, m.before[r] !== null) || !fs.existsSync(f)) return []; const t = text(f); if (sha(t) !== m.files[r]) return []; return [{ path: r, text: t, before: m.before[r] ?? null, fits: m.before[r] === null ? !now[r] : now[r] === sha(m.before[r]!) }]; });
  }
  put(id: string, rel: string, t: string): void { const f = path.join(this.work(id), rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, t); }
  /** Files of a copy that may be read. Nothing outside of it can be named. */
  readable(id: string): Map<string, string> { const all = filesOf(this.work(id), { strict: true }).files; return new Map([...all].filter(([r]) => /^(server|shared|web\/src|tests|scripts)\/|^docs\/ARCHITECTURE\.md$/.test(r) && /\.(ts|tsx|mjs|css|md)$/.test(r))); }
}
