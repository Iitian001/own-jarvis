import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { baseOf, before, choose, readManifest, readState, versionName, writeState, numbers as versionsIn } from '../../scripts/versions.mjs';
import { errorText, visible, type GateAction, type ImproveCheck, type ImproveGoal, type ImproveIdea, type ImproveQuestion, type ImproveState, type ImproveStatus, type ImproveUpdate, type ImproveVersion } from '../../shared/index.ts';
import { GateRefused } from '../core/gate.ts';
import { HttpError } from '../core/http.ts';
import type { ModuleContext } from '../core/module.ts';
import { wrapOutside } from '../core/runs.ts';
import { code } from './coder.ts';
import { Copies } from './copies.ts';
import { lookAt, LIMITS, type Change, type Problem } from './look.ts';
import { asText, kindOf, secondReader } from './reader.ts';
import { Records } from './records.ts';
import { cleanEnv, trial, typeCheck } from './trial.ts';

export type ImproverOptions = { /** the owner's download */ home: string; /** the code that runs now */ root: string; version: number; /** started by scripts/start.mjs, which can restart us */ starter: boolean; now?: () => number; /** how long everything must be quiet before a restart */ quietMs?: number; /** how often to look around */ tickMs?: number; /** time to say goodbye before a restart the owner asked for */ byeMs?: number; /** free bytes on the disk, for tests */ free?: () => number };
type Row = Omit<ImproveUpdate, 'asked'> & { base: string; from: number; rounds: number; fixes: number; feedback?: string; output?: string; hints?: string; sha?: string; yes?: { at: number; sha: string }; tested?: string; page?: string; was?: string; at?: ImproveState; retryAt?: number; carry?: number; titles?: string[]; idea?: string };
const MOVING = new Set<ImproveState>(['writing', 'checking', 'testing']), OPEN = new Set<ImproveState>([...MOVING, 'ready', 'waiting', 'paused']);
const LIMIT_KINDS = new Set(['plan-limit', 'quota', 'rate-limit', 'overloaded', 'network', 'signed-out', 'auth', 'private-data']), ROUNDS = 3, FIXES = 2;
const BIG = { files: 60, lines: 3000, letters: 200_000 };
/** What the core tells its runs when Jarvis closes: that is no Stop by the owner. */
const CLOSING = 'Jarvis is closing';
const day = (t: number): string => new Date(t).toDateString(), plural = (n: number, s: string) => `${n} ${s}${n === 1 ? '' : 's'}`;

/** One update of Jarvis's own code at a time, from the idea to the restart. Every step is written down before it starts, so it can go on after the power was cut. */
export class Improver {
  readonly copies: Copies; readonly records: Records; private ctx: ModuleContext; private o: Required<Omit<ImproverOptions, 'free'>>; private busy?: Promise<void>; private asking = new Set<string>(); private ctl?: AbortController; private closing = false; private last: number; private timer?: NodeJS.Timeout;
  constructor(ctx: ModuleContext, o: ImproverOptions) {
    this.ctx = ctx; this.o = { now: Date.now, quietMs: 60_000, tickMs: 5000, byeMs: 2500, ...o }; this.last = this.o.now(); this.copies = new Copies({ home: o.home, root: o.root, data: ctx.config.dataDir, free: o.free }); this.records = new Records(ctx, this.o.now);
  }

  /* ---------- what is written down ---------- */
  private rows(): Row[] { return (this.ctx.db.prepare('select data from improve_updates order by created desc limit 60').pluck().all() as string[]).map((d) => JSON.parse(d) as Row); }
  private row(id: string): Row { const d = this.ctx.db.prepare('select data from improve_updates where id=?').pluck().get(id) as string | undefined; if (!d) throw new HttpError(404, 'That update is gone.'); return JSON.parse(d) as Row; }
  private save(r: Row, x: Partial<Row> = {}): Row { Object.assign(r, x, { updated: this.o.now() }); this.ctx.db.prepare('insert into improve_updates(id,created,state,data) values(?,?,?,?) on conflict(id) do update set state=excluded.state, data=excluded.data').run(r.id, r.created, r.state, JSON.stringify(r)); this.ctx.bus.emit({ type: 'improve.changed' }); return r; }
  private spend(r: Row, n: number): void { this.ctx.db.prepare('insert into improve_tokens(day,n) values(?,?) on conflict(day) do update set n=n+excluded.n').run(day(this.o.now()), n); r.tokens += n; }
  private get left(): number { return this.ctx.settings.get().improve.tokensPerDay - this.today; }
  private get today(): number { return (this.ctx.db.prepare('select n from improve_tokens where day=?').pluck().get(day(this.o.now())) as number | undefined) ?? 0; }
  private public(r: Row): ImproveUpdate { const { base: _b, from: _f, rounds: _r, fixes: _x, feedback: _fb, output: _o, hints: _h, sha: _s, yes: _y, tested: _t, page: _pg, was: _w, at: _a, retryAt: _ra, carry: _c, titles: _ti, idea: _i, ...u } = r; return { ...u, asked: this.asking.has(r.id) }; }
  private tell(level: 'info' | 'warn', text: string): void { this.ctx.bus.emit({ type: 'notice', level, text }); }

  status(): ImproveStatus {
    const s = readState(this.copies.dir), rows = this.rows(), note = s.note, titles = s.aside ? this.titlesOf(s.aside) : [];
    return { ideas: this.records.open(), updates: rows.slice(0, 20).map((r) => this.public(r)), versions: this.versions(), running: this.o.version, previous: before(s, this.copies.dir), starter: this.o.starter, ...(s.aside && titles.length && !rows.some((r) => r.carry === s.aside && OPEN.has(r.state)) ? { redo: { version: s.aside, titles } } : {}), ...(note ? { note: { at: note.at, level: note.level, text: note.text } } : {}), tokens: { today: this.today, most: this.ctx.settings.get().improve.tokensPerDay } };
  }
  private titlesOf(n: number): string[] { const m = readManifest(this.copies.dir, n); return m ? ((m.checks as { titles?: string[] } | undefined)?.titles ?? [m.title]) : []; }
  private versions(): ImproveVersion[] {
    const s = readState(this.copies.dir), used = (n: number) => s.history.findLast((h) => h.v === n)?.until, base = baseOf(this.copies.homeNow);
    return [...versionsIn(this.copies.dir).reverse().map((n): ImproveVersion => { const m = readManifest(this.copies.dir, n)!; return { n, title: m.title, made: m.made, inUse: n === this.o.version, ...(used(n) ? { used: used(n) } : {}), files: Object.keys(m.files).length, ...(s.bad[n] ? { bad: s.bad[n] } : {}), ...(m.base !== base ? { older: true } : {}), numbers: (m.checks as { numbers?: ImproveVersion['numbers'] } | undefined)?.numbers ?? [] }; }), { n: 0, title: 'Your own download, without my changes', inUse: this.o.version === 0, ...(used(0) ? { used: used(0) } : {}), files: 0, numbers: [] }];
  }

  /* ---------- starting ---------- */
  create(o: { title: string; words: string; goal: ImproveGoal; background?: boolean; was?: string; idea?: string; carry?: number }): string {
    this.ctx.safety.check(); const open = this.rows().find((r) => OPEN.has(r.state)); if (open) throw new HttpError(409, `I am still busy with "${open.title}". Finish it or drop it first.`); if (!this.ctx.services.tryGet('brain')) throw new HttpError(409, 'No model is connected.');
    const now = this.o.now(), r: Row = { id: randomUUID().slice(0, 8), title: visible(o.title).slice(0, 160), words: visible(o.words).slice(0, 4000), goal: o.goal, state: 'writing', created: now, updated: now, background: !!o.background, files: [], checks: [], numbers: [], tokens: 0, base: baseOf(this.copies.from), from: this.o.version, rounds: 0, fixes: 0, ...(o.was ? { was: o.was } : {}), ...(o.idea ? { idea: o.idea } : {}), ...(o.carry ? { carry: o.carry } : {}) };
    this.save(r); if (o.idea) this.records.mark(o.idea, 'taken'); this.ctx.audit.add(o.background ? 'jarvis' : 'owner', 'improve start', { id: r.id, title: r.title }); this.go(); return r.id;
  }
  fromIdea(id: string, background = false): string { if (id === 'redo') return this.redo(); const i = this.records.get(id); if (!i || i.state !== 'open') throw new HttpError(404, 'That idea is gone.'); if (i.kind !== 'code' || !i.goal) throw new HttpError(409, 'This one needs no new code.'); return this.create({ title: i.title, words: i.words, goal: i.goal, was: i.was ?? undefined, idea: i.id, background }); }
  private redo(): string { const s = readState(this.copies.dir); if (!s.aside) throw new HttpError(409, 'There is nothing to put back.'); const titles = this.titlesOf(s.aside); return this.create({ title: 'Put my earlier changes on top of your newer download', words: titles.join('\n'), goal: { kind: 'test', text: 'Everything that was better in my earlier version is better in the new download too.' }, carry: s.aside }); }

  /* ---------- one step after the other ---------- */
  /** Goes on with the update that can go on. Never two at a time. */
  go(): void {
    if (this.busy || this.closing || this.ctx.safety.state.halted) return; const r = this.rows().find((x) => MOVING.has(x.state)); if (!r) return; this.ctl = new AbortController(); const signal = AbortSignal.any([this.ctl.signal, this.ctx.safety.signal]);
    this.busy = this.move(r, signal).catch(async (e: unknown) => {
      if (!signal.aborted && kindOf(e) === 'aborted') { await new Promise((ok) => setTimeout(ok, 300)); if (!this.closing) this.pause(this.row(r.id), 'stopped', 'It was stopped.'); return; }
      if (this.closing) return; if (signal.aborted) return void this.pause(this.row(r.id), 'stopped', 'You stopped it.');
      this.ctx.log.error('improve', e); const k = kindOf(e); if (k && LIMIT_KINDS.has(k)) return void this.pause(this.row(r.id), 'limit', errorText(e)); if (k === 'budget') return void this.pause(this.row(r.id), 'background', errorText(e)); this.fail(this.row(r.id), errorText(e));
    }).finally(() => { this.busy = undefined; this.ctl = undefined; if (!this.closing && this.rows().some((x) => MOVING.has(x.state))) setImmediate(() => this.go()); });
  }
  private pause(r: Row, why: NonNullable<Row['paused']>['why'], text: string): void { if (MOVING.has(r.state)) this.save(r, { at: r.state, state: 'paused', doing: undefined, paused: { why, text }, retryAt: this.o.now() + 10 * 60_000 }); }
  private fail(r: Row, error: string): void { this.save(r, { state: 'failed', doing: undefined, error: visible(error).slice(0, 2000) }); try { this.copies.drop(r.id); } catch (e) { this.ctx.log.warn('drop copy', e); } this.tell('warn', `The update "${r.title}" did not work out. Nothing was changed.`); if (r.idea) this.records.mark(r.idea, 'open'); }

  private async move(r: Row, signal: AbortSignal): Promise<void> {
    if (r.base !== baseOf(this.copies.from)) return this.fail(r, 'Another version of me runs now, and this was made for the old one. Start it again.');
    if (r.background && r.state !== 'testing' && !this.ctx.settings.get().background.enabled) return this.pause(r, 'background', 'Background work is off. You can turn it on in Settings.');
    if (r.state === 'writing') return this.write(r, signal); if (r.state === 'checking') return this.check(r, signal); if (r.state === 'testing') return this.test(r, signal);
  }
  private problems = async (r: Row, signal: AbortSignal): Promise<Problem[]> => {
    const ch = this.copies.changes(r.id), w = this.copies.work(r.id), css = ch.some((c) => c.path.endsWith('.tsx')) ? ['web/src/hud.css', 'web/src/tokens.css'].map((f) => path.join(w, f)).filter((f) => fs.existsSync(f)).map((f) => fs.readFileSync(f, 'utf8')).join('\n') : '', out = await lookAt(ch, css, r.carry ? BIG : LIMITS);
    if (ch.length && !ch.some((c) => /^tests\/improved\/.*\.test\.ts$/.test(c.path))) out.push({ file: '', text: 'There is no new test in tests/improved yet.' }); if (r.goal.kind === 'time' && !ch.some((c) => c.path.endsWith('.bench.ts'))) out.push({ file: '', text: 'The goal is a time, so a tests/improved/<name>.bench.ts is needed.' });
    if (out.some((p) => /protected|existing test|link/.test(p.text))) return out; // do not even read the types of such a copy
    const room = fs.mkdtempSync(path.join(this.copies.dir, 'types-')); try { for (const l of await typeCheck(this.ctx, w, cleanEnv(room), signal)) { const m = /^(.+?)\((\d+),\d+\): error (.+)$/.exec(l); out.push(m ? { file: m[1]!.replaceAll('\\', '/'), line: Number(m[2]), text: m[3]! } : { file: '', text: l }); } } finally { fs.rmSync(room, { recursive: true, force: true }); }
    return out;
  };

  private async write(r: Row, signal: AbortSignal): Promise<void> {
    this.save(r, { doing: 'Making a separate copy' }); await this.copies.prepare(r.id, signal);
    if (r.carry && r.hints === undefined) {
      const list = this.copies.carry(r.carry), no = list.filter((c) => !c.fits); for (const c of list) if (c.fits) this.copies.put(r.id, c.path, c.text);
      this.save(r, { titles: this.titlesOf(r.carry), hints: no.length ? `EARLIER CHANGES THAT DO NOT FIT ANY MORE, because the owner's newer download changed the same files. Do the same thing again in the new files. The other earlier changes are in the copy already.\n${asText(no.map((c) => ({ path: c.path, before: c.before, after: c.text })), 3)}` : '' });
      if (!no.length) { this.save(r, { state: 'checking' }); return; }
    }
    if (this.left <= 1000) return this.pause(r, 'tokens', 'The daily limit for this is used up. I go on tomorrow. You can raise it in Settings, Limits.'); this.save(r, { doing: r.fixes ? 'Mending the change after a test failed' : r.rounds ? 'Mending what the check found' : 'Reading my own code' });
    const x = await code(this.ctx, this.copies, { id: r.id, words: r.words, title: r.title, goal: r.goal, background: r.background, feedback: r.feedback, output: r.output, hints: r.hints || undefined, left: this.left, signal, onTokens: (n) => this.spend(r, n), note: (doing) => { if (doing !== r.doing) this.save(r, { doing }); }, check: () => this.problems(r, signal) }, wrapOutside);
    signal.throwIfAborted(); if (x.error === CLOSING) { this.closing = true; return; } if (x.status === 'stopped') return this.pause(r, 'stopped', 'You stopped it.');
    if (x.status !== 'done' && x.kind && LIMIT_KINDS.has(x.kind)) return this.pause(r, 'limit', x.error ?? 'The model cannot answer now.'); if (this.left <= 1000) return this.pause(r, 'tokens', 'The daily limit for this is used up. I go on tomorrow. You can raise it in Settings, Limits.');
    if (x.status !== 'done') { if (r.rounds + 1 >= ROUNDS) return this.fail(r, x.error ?? 'I could not finish the change.'); this.save(r, { rounds: r.rounds + 1, feedback: 'You stopped before you were done. Go on from the work so far and finish.' }); return; }
    this.save(r, { state: 'checking', summary: visible(x.text).trim().slice(0, 900) || undefined, feedback: undefined, output: undefined });
  }

  private async check(r: Row, signal: AbortSignal): Promise<void> {
    this.save(r, { doing: 'Checking the change. Nothing runs yet' }); const back = (text: string) => { if (r.rounds + 1 >= ROUNDS) return this.fail(r, `I could not make a change that passes my own checks.\n${text}`); this.save(r, { state: 'writing', rounds: r.rounds + 1, feedback: text }); };
    const ch = this.copies.changes(r.id), sha = this.copies.shaOf(r.id), bad = await this.problems(r, signal); if (bad.length) return back(bad.slice(0, 25).map((p) => `- ${p.file}${p.line ? `:${p.line}` : ''} ${p.text}`).join('\n'));
    const checks: ImproveCheck[] = [{ name: 'Types', ok: true }, { name: 'Safety rules', ok: true, detail: 'No protected file is touched, there is no new use of the network, programs or files, and what I ask you stays the same.' }];
    // The same files as the ones the owner said yes to: no second question.
    if (r.yes?.sha === sha) { this.save(r, { state: 'testing', sha, checks }); return; }
    if (this.left <= 1000) return this.pause(r, 'tokens', 'The daily limit for this is used up. I go on tomorrow. You can raise it in Settings, Limits.');
    this.save(r, { doing: 'A second reader looks at it with fresh eyes', checks }); const v = await secondReader(this.ctx, { title: r.title, words: r.words, goal: r.goal, changes: ch, background: r.background, signal }); this.spend(r, v.tokens); if (!v.ok) return back(`The second reader said no:\n${v.problems.map((p) => `- ${p}`).join('\n') || '- It does not do what was asked.'}`);
    if (this.copies.shaOf(r.id) !== sha) return back('The files changed while they were read.');
    this.save(r, { state: 'ready', doing: undefined, sha, yes: undefined, tested: undefined, files: this.copies.files(ch), summary: v.does || r.summary, checks: [...checks, { name: 'Second reader', ok: true, detail: 'Another model call read the change without knowing who wrote it.' }], numbers: [] });
    if (r.background) this.tell('info', `I prepared an update of myself: "${r.title}". Look at it on the Improve page when you like.`); else void this.ask(r.id);
  }

  /* ---------- the question ---------- */
  private action(r: Row): GateAction {
    const ch = this.copies.changes(r.id), sha = this.copies.shaOf(r.id), files = this.copies.files(ch), sum = (k: 'added' | 'removed') => files.reduce((n, f) => n + f[k], 0);
    const flat = (s: string, n: number) => { const t = visible(s).replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; }, pages = files.every((f) => /^(web|tests)\//.test(f.path)); // one line each: a text can never look like a heading of this question
    const steps = ['All tests run on the changed copy, the attack tests too. They start without your keys and with an empty data folder.', 'If one fails, nothing changes for you. If all pass, I restart at a quiet moment.', 'If the new version does not start or crashes, the old one comes back by itself.'].map((text) => ({ text }));
    const preview = [`WHAT GETS BETTER\n${flat(r.summary ?? r.title, 400)}\n(A second model read the change and wrote this. It can be wrong.)`, `WHY\n${r.carry ? `You have a newer download of me. I put my earlier changes on top of it: ${flat(r.words, 600)}` : `${r.idea || r.background ? 'I noticed' : 'You said'}: ${flat(r.words, 600)}`}`, `WHAT YOUR YES MEANS\nThis new code runs on your laptop as a part of me. ${pages ? 'It changes only what a page shows and how it looks, not what its buttons do.' : 'My rules allow it no new way to the internet, to programs, to files or to your keys.'} Say no when you did not want this or do not understand it: then all stays as it is.`,
      `AFTER YOUR YES\n${steps.map((s, i) => `${i + 1}. ${s.text}`).join('\n')}`, `HOW TO UNDO\nSay "go back to the previous version", use the Improve page, or start me with: npm start -- --previous`,
      `HOW WE WILL KNOW\n${r.goal.kind === 'sentence' ? `I must understand this at once, without a model: ${r.goal.sentences.map((x) => `"${x}"`).join(', ')}.` : r.goal.kind === 'time' ? 'It must be at least a tenth faster, measured on the old and the new code.' : 'A new test checks what you asked for.'} ${r.goal.kind === 'time' ? 'A new test must give the same answer before and after.' : 'The new test must fail on the old code and pass on the new code.'}`, `WHAT CHANGES (${plural(files.length, 'file')}, ${plural(sum('added'), 'new line')}, ${sum('removed')} removed)\n${files.map((f) => `- ${f.what}: ${f.path} (+${f.added} -${f.removed})`).join('\n')}`,
      `CHECKED SO FAR (none of it has run yet)\n${r.checks.map((c) => `- ${c.name}${c.detail ? `: ${c.detail}` : ''}`).join('\n')}`, `THE CHANGE, LINE BY LINE (+ new, - removed)\n${asText(ch)}`].join('\n\n');
    return { tool: 'apply_update', args: { id: r.id, title: r.title, files: files.map((f) => f.path), sha }, risk: 2, kind: 'shell', reversible: true, preview, binding: sha, steps };
  }
  /** Opens the question. The yes counts for exactly these files. Voice cannot give it. */
  async ask(id: string): Promise<void> {
    const r = this.row(id); if (r.state !== 'ready') throw new HttpError(409, 'This update is not ready for your answer.'); if (this.asking.has(id)) return; if (r.base !== baseOf(this.copies.from)) return this.fail(r, 'Another version of me runs now, and this was made for the old one. Start it again.');
    const a = this.action(r); if (a.binding !== r.sha) return this.fail(r, 'The files changed after they were checked, so I threw them away.');
    this.asking.add(id); const run = this.ctx.runs.create({ origin: 'owner', title: 'A change to my own code', tools: [] }); this.ctx.bus.emit({ type: 'improve.changed' });
    try {
      await this.ctx.gate.execute(a, { runId: run.id, origin: 'proactive', labels: run.labels, signal: run.signal }, () => { const now = this.row(id); if (now.state !== 'ready' || now.sha !== a.binding) throw new Error('This update is not waiting any more.'); this.save(now, { state: 'testing', yes: { at: this.o.now(), sha: a.binding! }, doing: 'Getting ready for the tests' }); }, { title: 'May I change my own code?', recheck: () => this.action(this.row(id)), ttlMs: 30 * 60_000 }); run.finish('done');
    } catch (e) {
      run.finish('stopped', errorText(e)); const now = this.row(id); if (this.closing || now.state !== 'ready') return; if (e instanceof GateRefused && e.code === 'owner') this.drop(now, 'You said no.'); else if (e instanceof GateRefused && e.code === 'changed') this.fail(now, 'The files changed after they were checked, so I threw them away.');
    } finally { this.asking.delete(id); this.ctx.bus.emit({ type: 'improve.changed' }); this.go(); }
  }
  private drop(r: Row, why: string): void { this.save(r, { state: 'dropped', doing: undefined, error: why }); if (r.idea) this.records.mark(r.idea, 'dropped'); try { this.copies.drop(r.id); } catch (e) { this.ctx.log.warn('drop copy', e); } }

  /* ---------- after the yes ---------- */
  private async test(r: Row, signal: AbortSignal): Promise<void> {
    const { copies } = this; if (!r.yes || r.yes.sha !== r.sha) return this.fail(r, 'There is no yes for these files.');
    if (r.tested !== r.yes.sha) {
      const intact = () => { copies.fresh(); return copies.shaOf(r.id) === r.yes!.sha; }; if (!fs.existsSync(copies.work(r.id)) || !intact()) return this.fail(r, 'The files changed after your yes, so I did not run them.');
      const ch = copies.changes(r.id), rules = r.checks.filter((c) => ['Types', 'Safety rules', 'Second reader'].includes(c.name)); this.save(r, { doing: 'Making a second copy with the old code' }); const old = await copies.makeOld(r.id, ch, signal);
      const x = await trial(this.ctx, { work: copies.work(r.id), old, changes: ch, goal: r.goal, webDist: this.ctx.config.webDist, was: r.was, signal, intact, note: (doing, checks) => this.save(r, { doing, checks: [...rules, ...checks] }) }); signal.throwIfAborted();
      if (!x.ok) {
        this.save(r, { checks: [...rules, ...x.checks], numbers: x.numbers }); const last = x.checks.at(-1); if (r.fixes >= FIXES || !intact()) return this.fail(r, `${last?.name ?? 'A test'}: ${last?.detail ?? 'failed'}`);
        this.save(r, { state: 'writing', fixes: r.fixes + 1, rounds: 0, feedback: `After the owner's yes this check failed: ${last?.name ?? 'tests'}. ${last?.detail ?? ''} Mend the change. The owner will be asked again for the new one.`, output: x.failed, doing: undefined }); return;
      }
      this.save(r, { checks: [...rules, ...x.checks], numbers: x.numbers, tested: r.yes.sha, page: x.page ?? '', version: r.version ?? copies.nextNumber() });
    }
    const n = (r.version ??= copies.nextNumber()); this.save(r, { doing: 'Putting the new version in place' });
    copies.install(r.id, n, { title: r.title, why: r.summary ?? '', numbers: r.numbers, page: r.page ?? '', titles: [...(r.carry ? r.titles ?? [] : this.titlesOf(this.o.version)), ...(r.carry ? [] : [r.title])], yes: r.yes! });
    const s = readState(copies.dir); if (s.active !== n) { if (s.aside) { s.active = 0; s.stack = []; } /* versions for an older download are no place to go back to */ choose(s, n, { why: r.title, trial: true }); writeState(copies.dir, s); } this.ctx.audit.add('jarvis', 'improve installed', { id: r.id, version: n, sha: r.yes!.sha }); this.save(r, { state: 'waiting', doing: this.o.starter ? 'All tests passed. I restart when it is quiet' : 'All tests passed. Close Jarvis and start it again with "npm start"' });
    try { copies.drop(r.id); copies.tidy(); } catch (e) { this.ctx.log.warn('tidy versions', e); } this.tell('info', this.o.starter ? `All tests passed. I restart with version ${n} at a quiet moment.` : `All tests passed. Start me again to use version ${n}.`);
  }
  private quiet(): boolean { return !this.ctx.runs.active().length && this.ctx.gate.pending === 0 && !this.asking.size && this.o.now() - this.last >= this.o.quietMs; }
  /** The starter sees the time in the state file, ends this server and starts the chosen version. */
  private restart(): void { const s = readState(this.copies.dir); s.restart = Date.now(); writeState(this.copies.dir, s); }

  /* ---------- what the owner can do ---------- */
  act(id: string, what: 'ask' | 'go' | 'stop' | 'drop' | 'again' | 'restart'): { ok: boolean; why?: string } {
    const r = this.row(id);
    switch (what) {
      case 'ask': if (r.state !== 'ready') return { ok: false, why: 'It is not ready for your answer.' }; void this.ask(id).catch((e: unknown) => this.ctx.log.error('ask', e)); return { ok: true };
      case 'go': if (r.state !== 'paused') return { ok: false, why: 'It is not paused.' }; this.ctx.safety.check(); if (r.paused?.why === 'limit') this.ctx.services.tryGet('providers')?.tryAgain(); this.save(r, { state: r.at ?? 'writing', paused: undefined }); this.go(); return { ok: true };
      case 'stop': if (!MOVING.has(r.state)) return { ok: false, why: 'Nothing is running.' }; if (this.busy) this.ctl?.abort(new Error('You stopped it.')); else this.pause(r, 'stopped', 'You stopped it.'); return { ok: true };
      case 'drop': if (!OPEN.has(r.state) || r.state === 'waiting') return { ok: false, why: r.state === 'waiting' ? 'It is installed already. Use "go back" instead.' : 'It is over already.' }; if (this.asking.has(id)) return { ok: false, why: 'Answer the open question first.' }; { const wait = this.busy; this.ctl?.abort(new Error('You dropped it.')); void Promise.resolve(wait).then(() => { this.drop(this.row(id), 'You dropped it.'); }); } return { ok: true };
      case 'again': if (OPEN.has(r.state)) return { ok: false, why: 'It is still going on.' }; if (r.carry) return { ok: true, why: this.redo() && undefined }; this.create({ title: r.title, words: r.words, goal: r.goal, was: r.was, idea: r.idea }); return { ok: true };
      case 'restart': if (r.state !== 'waiting') return { ok: false, why: 'There is nothing to restart for.' }; if (!this.o.starter) return { ok: false, why: 'Close Jarvis and start it again with "npm start".' }; if (this.ctx.gate.pending) return { ok: false, why: 'Answer the open question first.' }; this.restart(); return { ok: true };
    }
  }
  question(id: string): ImproveQuestion {
    const r = this.row(id); let ch: Change[] = []; if (fs.existsSync(this.copies.work(id)) && r.base === baseOf(this.copies.from)) ch = this.copies.changes(id);
    else if (r.version) { const m = readManifest(this.copies.dir, r.version); if (m) ch = Object.keys(m.files).flatMap((f) => { try { return [{ path: f, before: m.before[f] ?? null, after: fs.readFileSync(path.join(this.copies.dir, String(r.version), f), 'utf8') }]; } catch { return []; } }); }
    return { update: this.public(r), text: r.state === 'ready' && ch.length ? this.action(r).preview : '', changes: ch.flatMap((c) => (c.after === null ? [] : [{ path: c.path, before: c.before, after: c.after }])) };
  }

  /** Use another version. Always allowed: it only goes to code that ran before or that the owner said yes to. */
  use(to: number | 'previous' | 'yesterday'): { ok: boolean; say: string } {
    const { dir } = this.copies, s = readState(dir), now = s.active; let n: number;
    if (to === 'yesterday') { const midnight = new Date(this.o.now()); midnight.setHours(0, 0, 0, 0); if (!s.history.some((h) => h.until > midnight.getTime())) return { ok: false, say: now === 0 && !s.history.length ? 'I never changed my own code, so this is the original version.' : `${now ? `Version ${now}` : 'The original'} was in use yesterday too. Say "go back to the previous version" to go one step further back.` }; n = before(s, dir, midnight.getTime()); if (n === now) return { ok: false, say: 'That is the version you use now.' }; }
    else if (to === 'previous') { if (now === 0) return { ok: false, say: 'You already use the original version.' }; n = before(s, dir); } else n = to;
    if (n === now && n === this.o.version) return { ok: false, say: `You already use ${versionName(n)}.` }; if (n && (!readManifest(dir, n) || !fs.existsSync(path.join(dir, String(n))))) return { ok: false, say: `Version ${n} is not there any more.` }; if (n && s.bad[n]) return { ok: false, say: `Version ${n} did not work: ${s.bad[n]}` }; if (n && readManifest(dir, n)!.base !== baseOf(this.copies.fresh())) return { ok: false, say: `Version ${n} was made for an older download.` };
    const back = n < now; choose(s, n, { why: 'You asked for it.', back, trial: !back }); s.note = { at: Date.now(), level: 'info', from: now, to: n, text: `You ${back ? 'are back on' : 'now use'} ${versionName(n)}.` }; writeState(dir, s); if (this.o.starter) { if (this.o.byeMs) setTimeout(() => { if (!this.closing) this.restart(); }, this.o.byeMs).unref(); else this.restart(); } this.ctx.audit.add('owner', 'version', { from: now, to: n }); this.ctx.bus.emit({ type: 'improve.changed' });
    for (const r of this.rows()) if (r.state === 'waiting' && r.version === now) this.save(r, { state: 'returned', doing: undefined, error: 'You went back before it was used.' });
    return { ok: true, say: this.o.starter ? `Okay. I restart with ${versionName(n)}. It takes a few seconds.` : `Okay. Close Jarvis and start it again: then you use ${versionName(n)}.` };
  }
  seen(): void { const s = readState(this.copies.dir); if (s.note) { s.note = null; writeState(this.copies.dir, s); } }

  /* ---------- by itself ---------- */
  /** After a start: what happened to the versions, and go on where it stopped. */
  start(): void {
    const s = readState(this.copies.dir), v = this.o.version;
    for (const r of this.rows()) { if (!r.version) continue; if (r.state === 'waiting' && s.aside === r.version) { this.save(r, { state: 'returned', doing: undefined, error: 'Your download got newer before this was used. You can put it on top of the new one.' }); continue; } if (s.bad[r.version] && ['waiting', 'done'].includes(r.state)) this.save(r, { state: 'returned', doing: undefined, error: s.bad[r.version] }); else if (r.state === 'waiting' && v === r.version) { this.save(r, { state: 'done', doing: undefined }); s.note = { at: this.o.now(), level: 'info', to: v, text: `I now run version ${v}: ${r.title}. Say "go back to the previous version" if you do not like it.` }; writeState(this.copies.dir, s); } } // a note stays on the page until "Okay"
    if (s.note && this.o.now() - s.note.at < 3600e3) this.greet(s.note.level, s.note.text); this.copies.sweep(new Set(this.rows().filter((r) => OPEN.has(r.state)).map((r) => r.id)));
    const { bus } = this.ctx, active = () => { this.last = this.o.now(); }; for (const t of ['turn.start', 'turn.end', 'approval.resolved'] as const) this.ctx.onStop(bus.on(t, active)); this.ctx.onStop(bus.on('lane', (e) => { active(); try { this.records.lane(e); } catch (x) { this.ctx.log.warn('note', x); } }));
    // "Stop everything" and the kill switch also stop work on my own code. It goes on only when the owner says so.
    this.ctx.onStop(bus.on('journal.changed', (e) => { if (e.deleted) { this.records.gone(e.deleted); bus.emit({ type: 'improve.changed' }); } })); this.ctx.onStop(bus.on('stopped', () => { this.ctl?.abort(new Error('You stopped it.')); })); this.ctx.onStop(bus.on('providers', () => this.wake())); this.ctx.onStop(bus.on('settings', () => { this.wake(); if (!this.ctx.settings.get().improve.learn) this.records.forget(); }));
    this.timer = setInterval(() => { try { this.tick(); } catch (e) { this.ctx.log.warn('improve', e); } }, this.o.tickMs); this.timer.unref(); this.ctx.onStop(() => this.stop()); if (this.ctx.safety.state.halted) for (const r of this.rows()) this.pause(r, 'stopped', 'Everything was stopped.'); this.go();
  }
  private greet(level: 'info' | 'warn', text: string): void { const t = setInterval(() => { if (this.closing) return clearInterval(t); if (!this.ctx.ws.pages) return; clearInterval(t); setTimeout(() => this.tell(level, text), 1500).unref(); }, 500); t.unref(); }
  private async stop(): Promise<void> { this.closing = true; clearInterval(this.timer); this.ctl?.abort(new Error('Jarvis is closing.')); await this.busy?.catch(() => {}); }
  private wake(): void {
    for (const r of this.rows()) { if (r.state !== 'paused' || !r.paused || this.closing) continue; const l = this.ctx.services.tryGet('providers')?.list().filter((p) => p.enabled && p.state !== 'signed-out') ?? [], b = this.ctx.settings.get().background.enabled;
      const ok = r.paused.why === 'tokens' ? this.left > 1000 : r.paused.why === 'background' ? b : r.paused.why === 'limit' ? this.o.now() >= (r.retryAt ?? 0) && l.some((p) => !p.limit) : false; if (ok && (!r.background || b)) { this.save(r, { state: r.at ?? 'writing', paused: undefined }); this.go(); } }
  }
  private tick(): void {
    if (this.closing || this.ctx.safety.state.halted) return; this.go(); this.wake(); const now = this.o.now(), set = this.ctx.settings.get(), rows = this.rows(), wait = rows.find((r) => r.state === 'waiting');
    if (wait && this.o.starter && this.quiet() && wait.version !== this.o.version && readState(this.copies.dir).active === wait.version && now - wait.updated >= Math.min(this.o.quietMs, 5000)) { this.save(wait, { doing: 'Restarting' }); this.restart(); return; }
    const k = Number(this.ctx.db.prepare("select v from kv where k='improve.review'").pluck().get() ?? 0); if (!k) this.ctx.db.prepare("insert or replace into kv values('improve.review',?)").run(String(now)); else if (set.improve.weekly && now - k > 7 * 864e5 && this.ctx.ws.pages && this.quiet()) { this.ctx.db.prepare("insert or replace into kv values('improve.review',?)").run(String(now)); const n = this.records.review(); if (n) { this.ctx.bus.emit({ type: 'improve.changed' }); this.tell('info', `I looked back at the week and found ${plural(n, 'idea')} to get better. They are on the Improve page.`); } }
    if (set.background.enabled && set.improve.prepare && !rows.some((r) => OPEN.has(r.state)) && now - this.last > 10 * 60_000 && !rows.some((r) => r.background && now - r.created < 864e5) && this.ctx.services.tryGet('providers')?.ready()) { const i = this.records.best(); if (i) this.fromIdea(i.id, true); }
  }
  review(): number { this.ctx.db.prepare("insert or replace into kv values('improve.review',?)").run(String(this.o.now())); const n = this.records.review(); this.ctx.bus.emit({ type: 'improve.changed' }); return n; }
  ideas(): ImproveIdea[] { return this.records.open(); }
}
