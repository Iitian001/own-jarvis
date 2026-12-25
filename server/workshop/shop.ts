/** The projects: what is saved, every version, going back, opening, and running a program for real. The agents work in flow.ts. */
import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { canon, errorText, type Project, type ProjectChange, type ProjectCheck, type ProjectDetail, type ProjectKind, type ProjectRound, type RunHandle } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import type { LaunchOptions, Swarm } from '../swarm/engine.ts';
import { pick } from '../fastlane/text.ts';
import { laptop } from '../tools/os/os.ts';
import { inside, Places, real } from '../tools/places.ts';
import { Box } from './box.ts';
import { place, readAll, Records, sha, Versions, type Files, type Version } from './files.ts';
import { folderName, splitArgs } from './words.ts';

/** One state of a project. For a folder of the owner `files` holds only what Jarvis changed; null = it was not there. */
export type Ver = { n: number; files: Version; contract: string; checks: ProjectCheck[]; summary: string; how: string; entry: string; open: string[]; picture?: string };
export type Rec = { id: string; name: string; kind: ProjectKind; dir: string; created: number; updated: number; version: number; versions: Ver[]; rounds: ProjectRound[]; mayRun: boolean; busy?: { missionId: string }; conversationId?: string; last?: Project['last'] };
export type Job = { project: string; words: string; mode: 'new' | 'change' | 'look' };
export type Who = { by: 'owner' | 'model'; parent?: RunHandle; conversationId?: string };
type Live = { ctl: AbortController; since: number; out: string };
const hash = (x: unknown): string => createHash('sha256').update(canon(x as never)).digest('hex'), short = (s: string, n: number): string => (s.length > n ? s.slice(0, n - 1).trimEnd() + '…' : s);
export const EMPTY: Omit<Ver, 'n'> = { files: {}, contract: '', checks: [], summary: '', how: '', entry: '', open: [] };

export class Shop {
  readonly c: ModuleContext; readonly recs: Records<Rec>; readonly texts: Versions; readonly places: Places; readonly box: Box; private live = new Map<string, Live>(); private soon = new Map<string, NodeJS.Timeout>();
  constructor(c: ModuleContext) {
    this.c = c; const home = path.join(c.config.dataDir, 'workshop'); this.recs = new Records<Rec>(c.db, 'projects'); this.texts = new Versions(path.join(home, 'texts')); this.places = new Places(c); this.box = new Box({ track: (p) => c.safety.track(p), home });
    c.onStop(() => { for (const l of this.live.values()) l.ctl.abort(); for (const t of this.soon.values()) clearTimeout(t); });
    c.onStop(c.bus.on('stopped', () => { for (const l of this.live.values()) l.ctl.abort(new Error('Stopped.')); }));
    // How a piece of work ended is known by the agents' engine: also after Stop, a limit or a restart.
    c.onStop(c.bus.on('mission', ({ mission: m }) => { if (m.kind !== 'workshop' || ['planning', 'running'].includes(m.state)) return; const r = this.recs.all().find((x) => x.busy?.missionId === m.id); if (r) { this.settle(r); this.told(r.id); } }));
  }
  get swarm(): Swarm { return this.c.services.get('swarm') as Swarm; }
  /** "Jarvis Projects" next to the owner's other documents. */
  get home(): string { return path.join(path.dirname(this.places.own), 'Jarvis Projects'); }
  told(id: string): void { if (this.soon.has(id)) return; const t = setTimeout(() => { this.soon.delete(id); this.c.bus.emit({ type: 'workshop.changed', id }); }, 200); t.unref(); this.soon.set(id, t); }
  save(r: Rec): void { r.updated = Date.now(); this.recs.save(r); this.told(r.id); }
  need(id: string): Rec { const r = this.recs.get(id); if (!r) throw new Error('That project is not in the list any more.'); return r; }
  now(r: Rec): Ver { return r.versions.find((v) => v.n === r.version) ?? { n: 0, ...EMPTY }; }
  /** The work ended without saying so itself. */
  private settle(r: Rec): void {
    if (!r.busy) return; const m = this.swarm.get(r.busy.missionId), x = r.rounds.find((y) => y.missionId === r.busy!.missionId); if (m && ['planning', 'running', 'needs-owner'].includes(m.state)) return;
    if (x?.state === 'working') { const some = x.version !== x.from; x.state = m?.state === 'failed' && !/budget/.test(m.error ?? '') ? 'failed' : 'stopped'; x.note = `${m?.error ?? 'It was stopped.'} ${some ? 'What was made so far is kept. Press Go on to finish it.' : 'Nothing was changed.'}`; }
    r.busy = undefined; this.save(r);
  }
  /** After a start: nothing may look busy that is not. */
  recover(): void { for (const r of this.recs.all()) this.settle(r); }

  /* ---------- for the page and the tools ---------- */
  view(r: Rec): Project {
    const v = this.now(r), m = r.busy && this.swarm.get(r.busy.missionId), l = this.live.get(r.id), url = r.kind === 'page' && v.entry && r.dir ? pathToFileURL(path.join(r.dir, v.entry)).href : undefined;
    return { id: r.id, name: r.name, kind: r.kind, dir: r.dir, created: r.created, updated: r.updated, version: r.version, summary: v.summary || undefined, how: v.how || undefined, entry: v.entry || undefined, packages: [], rounds: r.rounds, mayRun: r.mayRun, picture: v.picture, ...(url ? { url } : {}), ...(r.last ? { last: r.last } : {}),
      ...(m ? { busy: { missionId: m.id, state: m.state, doing: m.state === 'needs-owner' ? m.error : m.agents.find((a) => a.id.endsWith(':lead'))?.doing } } : {}), ...(l ? { running: { since: l.since, out: l.out.slice(-8000) } } : {}) };
  }
  list(): Project[] { return this.recs.all().map((r) => { this.settle(r); return this.view(r); }); }
  detail(r: Rec): ProjectDetail {
    this.settle(r); const files = r.kind === 'folder' ? this.now(r).files : r.dir ? { ...this.now(r).files, ...Object.fromEntries(this.also(r).map((p) => [p, ''])) } : {}, size = (p: string) => { try { return fs.statSync(place(r.dir, p)).size; } catch { return undefined; } };
    return { ...this.view(r), files: Object.keys(files).sort().flatMap((p) => { const n = size(p); return n === undefined ? [] : [{ path: p, size: n }]; }), walls: this.walls(r) };
  }
  walls(r: Rec): string[] {
    if (r.kind === 'folder') return ['I read this folder and propose changes. I never run anything in it, and nothing is saved before you have seen every line and said yes.'];
    if (r.kind === 'page') return ['A page runs only inside your browser. It cannot open your files. The test looks at it in a hidden browser without internet.', 'When you open it yourself, it is an ordinary page on your computer and could use the internet like any page.'];
    return ['Tests use made-up files only.', ...this.box.walls('closed'), 'When you start it for real, I ask every time. It still runs in the closed box, and may only use the folder you choose.'];
  }
  text(r: Rec, p: string): string { const keys = [...Object.keys(this.now(r).files), ...this.also(r)]; if (!keys.includes(p)) throw new Error('That file is not part of the project.'); const t = this.texts.now(r.dir, p); if (t === null) throw new Error('That file is gone.'); if (t.includes('\0') || t.includes('\uFFFD')) return '(This is not a text file. Press "Show its folder" to look at it.)'; return t.length > 400_000 ? t.slice(0, 400_000) + '\n…' : t; }
  /** Text files the owner added, and pictures and other things that no agent writes. */
  private also(r: Rec): string[] { if (r.kind === 'folder' || !fs.existsSync(r.dir)) return []; const a = readAll(r.dir, { no: (n) => this.places.hidden(n) }); return [...Object.keys(a.files).filter((p) => this.now(r).files[p] === undefined), ...a.left.filter((p) => !p.endsWith('/'))].slice(0, 200); }
  others(r: Rec): string[] { return fs.existsSync(r.dir) && r.kind !== 'folder' ? readAll(r.dir, { no: (n) => this.places.hidden(n) }).left.filter((p) => !p.endsWith('/')).slice(0, 100) : []; }
  changes(r: Rec, version: number): ProjectChange[] {
    const x = r.rounds.find((y) => y.version === version && y.from !== version), b = r.versions.find((v) => v.n === version); if (!x || !b) return []; const a = r.versions.find((v) => v.n === x.from)?.files ?? {};
    return [...new Set([...Object.keys(a), ...Object.keys(b.files)])].sort().filter((p) => (a[p] ?? null) !== (b.files[p] ?? null)).map((p) => ({ path: p, before: a[p] ? this.texts.text(a[p]) : null, after: b.files[p] ? this.texts.text(b.files[p]) : null }));
  }
  /** Which project is meant: its name, the one of this chat, or the one worked on last. */
  find(name: string | undefined, conversationId?: string): Rec {
    const all = this.recs.all(); if (!all.length) throw new Error('There is no project yet.'); const n = name?.trim();
    if (n) { const id = all.find((r) => r.id === n); if (id) return id; const m = pick(n, all.map((r) => ({ names: [r.name, path.basename(r.dir)], r })), 0.7); if (m.kind === 'one') return m.item.r; throw new Error(`${m.kind === 'many' ? `Several projects fit "${n}"` : `There is no project called "${n}"`}. The projects are: ${all.slice(0, 20).map((r) => r.name).join(', ')}.`); }
    return (conversationId && all.find((r) => r.conversationId === conversationId)) || all[0]!;
  }
  names(): string[] { return this.recs.all().map((r) => r.name); }
  lately(conversationId: string): boolean { const r = this.recs.all().find((x) => x.conversationId === conversationId); return !!r && Date.now() - r.updated < 45 * 60_000; }

  /* ---------- starting work ---------- */
  /** Writing files is more than looking, also when the owner clicks. */
  private mayWork(): void { this.c.safety.check(); if (this.c.safety.state.mode === 'locked') throw new Error('Jarvis is locked, so it may only look. Unlock it first.'); }
  private async launch(r: Rec, job: Omit<Job, 'project'>, w: Who): Promise<Rec> {
    if (job.mode !== 'look') this.mayWork();
    if (w.conversationId) r.conversationId = w.conversationId; this.recs.save(r); const o: LaunchOptions = { goal: job.words, by: w.by, parent: w.parent, conversationId: w.conversationId, kind: 'workshop', data: { project: r.id, ...job } satisfies Job };
    await this.swarm.launch(o); return this.need(r.id);
  }
  private rec(name: string, kind: ProjectKind, dir: string): Rec { return { id: randomUUID().slice(0, 13), name, kind, dir, created: Date.now(), updated: Date.now(), version: 0, versions: [], rounds: [], mayRun: false }; }
  async build(words: string, w: Who): Promise<Rec> { const r = this.rec(short(words.replace(/\s+/g, ' ').trim(), 60), 'page', ''); try { return await this.launch(r, { words, mode: 'new' }, w); } catch (e) { this.recs.drop(r.id); throw e; } }
  /** A folder the owner named. Reading it is his wish; whole drives, "Documents" and secret places stay closed. */
  folder(p: string): string {
    const f = this.places.allow(p); if (!fs.statSync(f, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`There is no folder "${p}".`);
    if (this.places.isRoot(f)) throw new Error('That is a whole collection of folders. Name the one folder of the project.'); return f;
  }
  async look(p: string, w: Who): Promise<Rec> {
    const dir = this.folder(p), low = (s: string) => s.toLowerCase(), old = this.recs.all().find((r) => r.dir && low(r.dir) === low(dir)); if (old && old.kind !== 'folder') return old; if (old) this.free(old);
    const r = old ?? this.rec(path.basename(dir), 'folder', dir), words = `Read the folder ${dir} and explain it`; try { return await this.launch(r, { words, mode: 'look' }, w); } catch (e) { if (!old) this.recs.drop(r.id); throw e; }
  }
  private free(r: Rec): void { this.settle(r); if (r.busy) throw new Error(this.swarm.get(r.busy.missionId)?.state === 'needs-owner' ? 'The last work on this project waits for you. Press Go on or Stop first.' : 'I am still working on this project. Wait until it is ready, or stop it first.'); if (this.live.has(r.id)) throw new Error('This program is running now. Stop it first.'); }
  async change(r: Rec, words: string, w: Who): Promise<Rec> { this.free(r); this.sync(r); return this.launch(r, { words, mode: r.kind !== 'folder' && !r.version ? 'new' : 'change' }, w); }
  /** Go on after a limit, a stop, or a result that was not good enough. */
  async goOn(r: Rec, w: Who): Promise<Rec> {
    this.settle(r); if (r.busy) { if (!this.swarm.get(r.busy.missionId) || this.swarm.get(r.busy.missionId)!.state === 'needs-owner') this.sync(r); this.swarm.resume(r.busy.missionId); this.told(r.id); return r; } const x = r.rounds.find((y) => !y.own); if (!x || x.state === 'done') throw new Error('Nothing is unfinished here.');
    if (r.kind === 'folder' && /^Read the folder /.test(x.words)) return this.look(r.dir, w); if (x.version === x.from) return this.change(r, x.words, w); const bad = x.checks.filter((k) => !k.ok);
    return this.change(r, `This was begun and is not finished yet. Finish it: ${x.words.replace(/^This was begun and is not finished yet\. Finish it: /, '').split('\n\nThese checks')[0]}${bad.length ? `\n\nThese checks failed:\n${bad.map((k) => `- ${k.name}: ${k.detail ?? ''}`).join('\n')}` : ''}`, w);
  }
  stop(r: Rec): boolean { const l = this.live.get(r.id); if (l) { l.ctl.abort(new Error('Stopped.')); return true; } if (!r.busy) return false; const ok = this.swarm.stop(r.busy.missionId); this.told(r.id); return ok; }
  forget(r: Rec): void { this.stop(r); this.recs.drop(r.id); this.c.bus.emit({ type: 'workshop.changed', id: r.id }); }

  /* ---------- versions ---------- */
  /** What the owner changed himself becomes a version of its own, so no undo can lose it. */
  sync(r: Rec): void {
    const v = this.now(r); if (!r.version && r.kind !== 'folder') return; if (!r.dir || !fs.existsSync(r.dir) || !r.versions.length) return; const next: Files = {}; let same = true;
    for (const [p, h] of Object.entries(v.files)) { const t = this.texts.now(r.dir, p); if (t !== null) next[p] = t; if ((h === null) !== (t === null) || (h && t !== null && sha(t) !== h)) same = false; }
    if (r.kind !== 'folder') for (const [p, t] of Object.entries(readAll(r.dir, { no: (n) => this.places.hidden(n) }).files)) if (next[p] === undefined) { next[p] = t; same = false; }
    if (same) return; const n = this.next(r), files: Version = { ...(r.kind === 'folder' ? Object.fromEntries(Object.keys(v.files).map((p) => [p, null])) : {}), ...this.texts.keep(next) };
    r.versions.push({ ...v, n, files, picture: undefined }); r.rounds.unshift({ version: n, words: 'You changed files yourself', state: 'done', made: Date.now(), from: r.version, files: Object.keys({ ...v.files, ...files }).filter((p) => (v.files[p] ?? null) !== (files[p] ?? null)).length, checks: [], own: true }); r.version = n; this.save(r);
  }
  next(r: Rec): number { return Math.max(0, ...r.versions.map((v) => v.n)) + 1; }
  /** A folder of the owner: remembers how these files were before Jarvis touched them, in every version. */
  track(r: Rec, paths: string[]): void {
    if (!r.versions.length) r.versions.push({ n: 0, ...EMPTY });
    for (const p of paths) { if (r.versions.every((v) => p in v.files)) continue; const t = this.texts.now(r.dir, p), h = t === null ? null : this.texts.keep({ [p]: t })[p]!; for (const v of r.versions) if (!(p in v.files)) v.files[p] = h; }
  }
  /** Puts files into the folder as the version of this round. Called again and again while agents work, so a stop keeps what is there. */
  put(r: Rec, x: ProjectRound, files: Files, more: Partial<Omit<Ver, 'n' | 'files'>>): void {
    this.mayWork(); if (r.kind === 'folder') { this.sync(r); if (x.version === x.from) x.version = x.from = r.version; } else this.rescue(r, x, files); // what the owner changed while the agents worked is never lost
    const was = this.now(r).files, base = r.kind === 'folder' ? was : {}, next: Version = { ...base, ...this.texts.keep(files) }; let v = x.version !== x.from ? r.versions.find((y) => y.n === x.version) : undefined;
    if (!v) { v = { ...(r.versions.find((y) => y.n === x.from) ?? { ...EMPTY }), n: this.next(r), files: {}, picture: undefined }; r.versions.push(v); x.version = v.n; } this.texts.write(r.dir, was, next);
    Object.assign(v, more, { files: next }); r.version = v.n; const before = r.versions.find((y) => y.n === x.from)?.files ?? {}; x.files = Object.keys({ ...before, ...next }).filter((p) => (before[p] ?? null) !== (next[p] ?? null)).length; this.save(r);
  }
  /** The owner changed a file himself in the middle of the work, and it would be written over now: his text becomes a version of its own first. */
  private rescue(r: Rec, x: ProjectRound, files: Files): void {
    const was = this.now(r).files, mine: Files = {}; for (const p of new Set([...Object.keys(was), ...Object.keys(files)])) { const t = this.texts.now(r.dir, p); if (t !== null && t !== files[p] && sha(t) !== was[p]) mine[p] = t; } if (!Object.keys(mine).length) return;
    const n = this.next(r); r.versions.push({ ...this.now(r), n, files: { ...was, ...this.texts.keep(mine) }, picture: undefined }); r.rounds.splice(r.rounds.indexOf(x) + 1, 0, { version: n, words: `You changed ${Object.keys(mine).slice(0, 3).join(', ')} yourself while the agents were working`, state: 'done', made: Date.now(), from: r.version, files: Object.keys(mine).length, checks: [], own: true, note: 'The agents wrote over it. Your text is kept in this version.' });
  }
  /** One step back, or to any version. What the owner changed since then is kept as a version first. */
  back(r: Rec, version?: number): string {
    this.mayWork(); this.free(r); this.sync(r); const to = version ?? r.rounds.find((x) => x.version === r.version && x.from !== x.version)?.from, v = r.versions.find((x) => x.n === to);
    if (to === undefined || !v) throw new Error('There is no earlier version of this project.'); if (to === r.version) return `${r.name} is already like that.`;
    const n = this.texts.write(r.dir, this.now(r).files, v.files).length; r.version = v.n; this.save(r); this.c.audit.add('owner', 'workshop.back', { id: r.id, version: v.n }); return `${r.name} is back to ${v.n ? `version ${v.n}` : 'how it was before I changed anything'}. ${n} ${n === 1 ? 'file' : 'files'} changed.`;
  }

  /* ---------- using it ---------- */
  async open(r: Rec, show = false): Promise<string> {
    const v = this.now(r), can = laptop().can('open'); if (can !== true) throw new Error(`I cannot open it here: ${can}. It is in ${r.dir || 'no folder yet'}.`); if (!r.dir || !fs.existsSync(r.dir)) throw new Error('There is nothing to open yet.');
    if (show || r.kind !== 'page' || !v.entry) { await laptop().open(r.dir); return `Opened the folder of ${r.name}.`; } await laptop().open(place(r.dir, v.entry)); return `Opened ${r.name} in the browser.`;
  }
  /** Everything the yes is for: what runs, with which options, in which folder, and what it could do there. */
  plan(r: Rec, args: string, folder?: string): { line: string[]; work: string; preview: string; mark: string } {
    if (r.kind !== 'program' || !r.version) throw new Error(r.kind === 'page' ? 'This is a page. Open it instead.' : 'This is not a program I can start.'); this.settle(r); if (r.busy) throw new Error('The agents are still working on this program. Wait until it is ready, or stop them first.'); const v = this.now(r), work = folder ? this.places.allow(folder) : path.join(r.dir, 'results');
    if (folder && !fs.statSync(work, { throwIfNoEntry: false })?.isDirectory()) throw new Error(`There is no folder "${folder}".`); if (inside(real(this.c.config.dataDir), work)) throw new Error('That folder holds the files of Jarvis itself.'); const line = splitArgs(args), now = readAll(r.dir).files, bad = r.rounds.find((x) => x.version === r.version)?.checks.filter((k) => !k.ok) ?? [];
    return { line, work, mark: hash([now, work, v.entry]), preview: [`Start the program "${r.name}" that Jarvis wrote.`, `Command: node ${[v.entry, ...line].join(' ')}`, `It works in: ${work}`, '', 'What it could do on this computer:', ...this.box.walls('closed', [work]).map((x) => `- ${x}`), '- I cannot undo what it does to files there.', ...(bad.length ? ['', `Careful: ${bad.length} of its checks failed.`] : []), ...(r.rounds.find((x) => x.version === r.version)?.own ? ['', 'Its files were changed by hand since the last checks.'] : [])].join('\n') };
  }
  /** Runs it. Answers when it ended, or after `wait` when it is still running. */
  async start(r: Rec, args: string, folder: string | undefined, wait: number, signal: AbortSignal): Promise<string> {
    if (this.live.has(r.id)) throw new Error('It is running already.'); const p = this.plan(r, args, folder); fs.mkdirSync(p.work, { recursive: true }); const l: Live = { ctl: new AbortController(), since: Date.now(), out: '' }, names = () => { try { return fs.readdirSync(p.work); } catch { return [] as string[]; } }, before = new Set(names()); this.live.set(r.id, l); this.told(r.id);
    const run = this.box.run({ args: [path.join(r.dir, this.now(r).entry), ...p.line], cwd: p.work, read: [r.dir], write: [p.work], wall: 'closed', ms: 60 * 60_000, memoryMb: 1024, signal: AbortSignal.any([l.ctl.signal, this.c.safety.signal]), onText: (t) => { l.out = (l.out + t).slice(-20_000); this.told(r.id); } })
      .then((x) => ({ ok: x.code === 0, out: x.out.slice(-20_000), note: x.note ?? (x.code ? `It ended with code ${x.code}.` : undefined) }), (e: unknown) => ({ ok: false, out: l.out, note: l.ctl.signal.aborted ? 'You stopped it.' : errorText(e) }))
      .then((x) => { this.live.delete(r.id); const y = this.recs.get(r.id); if (y) { y.last = { at: Date.now(), ...x, made: names().filter((n) => !before.has(n)).slice(0, 50) }; this.save(y); } return `${x.ok ? 'It is finished.' : 'It did not finish well.'} ${x.note ?? ''}\nIt wrote:\n${short(x.out.trim(), 6000) || '(nothing)'}`; });
    let t: NodeJS.Timeout | undefined; const end = () => l.ctl.abort(new Error('Stopped.')); signal.addEventListener('abort', end, { once: true }); if (signal.aborted) end(); try { return await Promise.race([run, new Promise<string>((ok) => { t = setTimeout(() => ok('It is still running. The Workshop page shows what it writes and has a Stop button.'), wait); t.unref(); })]); } finally { clearTimeout(t); signal.removeEventListener('abort', end); }
  }
  /** A free folder for a new project. */
  newDir(title: string): string { const n = folderName(title); for (let i = 1; ; i++) { const d = path.join(this.home, i === 1 ? n : `${n} ${i}`); if (fs.existsSync(d)) continue; fs.mkdirSync(d, { recursive: true }); return real(d); } }
}
