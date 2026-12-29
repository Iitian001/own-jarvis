/** Node side of jarvis-hands.exe: starts the hands and the separate watcher once, matches answers to questions, restarts them if they die. */
import { spawn, type ChildProcess } from 'node:child_process';
import { createHash } from 'node:crypto';
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import path from 'node:path';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Msg = Record<string, any>;
/** What the rest of the screen part needs from the native side. Tests put a pretend desk behind it. */
export interface HandsApi {
  on(ev: 'paused' | 'stopped' | 'front' | 'gone' | 'watching' | 'watcher_gone' | 'answer', fn: (m: Msg) => void): unknown;
  /** Starts it if needed. Throws a plain sentence when it cannot run here. */
  ensure(): Promise<void>;
  ask(op: string, m?: Msg, ms?: number): Promise<Msg>;
  do(steps: Msg[], m?: Msg): Promise<Msg>;
  /** Number of the newest task. The helper refuses steps that carry an older one. */
  readonly task?: number;
  /** True only while the separate watcher process is alive. */
  readonly watching: boolean; /** It holds still only because the watcher was lost, not because the owner said so. Whoever goes on must first see that the owner's hands rest. */ readonly blind?: boolean; readonly pid?: number | undefined; readonly watcherPid?: number | undefined;
  /** Holds still until the watcher is alive and heard, and starts it again when it is not. Throws a plain sentence with the reason only when that keeps failing. */
  steady(signal: AbortSignal): Promise<void>;
  close(): void;
}
export type HandsOptions = { /** TESTS: the surroundings the helper gets, where those of this process are pretended */ env?: NodeJS.ProcessEnv; bin: string; track?: <P extends ChildProcess>(p: P) => P; /** tests under Wine */ wrap?: string; skipCheck?: boolean; allowed?: () => boolean; /** one line for each end of the helper or the watcher; never what is on the screen */ log?: (line: string) => void; /** how long to keep trying before it is called a failure, ms */ patience?: number };
/** Office is driven by AutomationId on the screen, never by COM. Quit and macros are refused even if a COM path is asked for. */
export function refuseCom(m: Msg): Msg {
  const id = String(m.progid ?? ''), path = JSON.stringify(m.path ?? []);
  if (/^(Word|Excel|PowerPoint|Outlook)\.Application$/i.test(id) || /\b(Quit|Run|Macro)\b/i.test(path)) return { err: 'office_com', msg: 'I do not use Office COM automation, I do not quit workbooks, and I do not run macros.' };
  return { err: 'office_com', msg: 'I do not use Office COM automation.' };
}
/** Writes to screen-helper.log in the data folder's logs. Kept small. */
export const LOG = 'screen-helper.log';
export function helperLog(dir: string): (line: string) => void {
  const file = path.join(dir, LOG); return (line) => { try { if ((fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0) > 256 << 10) fs.renameSync(file, file + '.old'); fs.appendFileSync(file, `${new Date().toISOString()} ${line}\n`, { mode: 0o600 }); } catch { /* a full disk must not stop the hands */ } };
}
type Who = 'helper' | 'watcher';
const WAY = 'The watcher for your mouse and keyboard';
const TRY = 100, QUIET = 30; // ms between two looks, and how many looks without a sign of life before the watcher is started again
const nap = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
/** Why a process ended, in words. `said`: its own last word. Nothing from the screen can be in it. */
export function whyEnded(code: number | null, signal: NodeJS.Signals | null, said?: string): string {
  if (said) return said; if (code === null) return `it was ended from outside (${signal ?? 'no code'})`; const n = code >>> 0, hex = `0x${n.toString(16).toUpperCase().padStart(8, '0')}`;
  if (n === 0) return 'it closed by itself'; if (n === 1) return 'another program ended it (code 1). Antivirus or Task Manager can do that'; if (n === 9) return 'it did not stop when told, so the watcher ended it'; if (n === 101) return 'it had an error of its own (code 101)';
  if (n === 0x40010004 || n === 0xC000013A) return 'Windows was signing out or shutting down'; if (n === 0xC0000005 || n === 0xC0000409 || n === 0xC0000374) return `it crashed (${hex})`; if (n === 0xC0000142) return `Windows could not start it (${hex})`; if (n === 0xC0000022 || n === 0xC0000428) return `Windows blocked it (${hex})`;
  return n >= 0x80000000 ? `Windows ended it (${hex})` : `it was ended with code ${n}. Antivirus can do that`;
}
/** The watcher's own words for leaving. */
const BYE: Record<string, string> = { 'no hands': 'it did not find the screen helper', 'no flag': 'it could not connect to the screen helper', 'no hook': 'Windows did not let it see the mouse and keyboard', 'hands left': 'the screen helper had closed', 'killed the hands': 'it had to end the screen helper, which did not stop when told' };

/** Trying again does not help. */
class Lasting extends Error {}

export class Hands extends EventEmitter implements HandsApi {
  private o: HandsOptions; private p?: ChildProcess; private w?: ChildProcess; private n = 0; private open = new Map<number, (m: Msg) => void>();
  private closed = false; private starting?: Promise<void>; private ends: number[] = []; private next = 0; private started = false; private said = new Map<ChildProcess, string>(); private live = false; private reborn = false; private config: Msg = {}; task = 0; watching = false; blind = false; private asked = false; hello: Msg = {}; /** the last thing that went wrong, in words */ why = '';
  constructor(o: HandsOptions) { super(); this.o = o; }
  private get exe(): string { return path.join(this.o.bin, 'jarvis-hands.exe'); }

  /** The file must be exactly the one that was built and committed. */
  private check(): void {
    if (this.o.skipCheck) return; let sums = '', bytes: Buffer;
    try { sums = fs.readFileSync(path.join(this.o.bin, 'SHA256SUMS'), 'utf8'); bytes = fs.readFileSync(this.exe); } catch { throw new Lasting('The screen helper file is missing. Antivirus may have removed it.'); }
    if (!sums.includes(`${createHash('sha256').update(bytes).digest('hex')}  jarvis-hands.exe`)) throw new Lasting('The screen helper file was changed, so it is not started. Download Jarvis again.');
  }
  private run(args: string[]): ChildProcess {
    const o = { stdio: ['pipe', 'pipe', 'ignore'] as ['pipe', 'pipe', 'ignore'], windowsHide: true, ...(this.o.env ? { env: this.o.env } : {}) };
    const p = this.o.wrap ? spawn(this.o.wrap, [this.exe, ...args], { ...o, detached: true }) : spawn(this.exe, args, o);
    p.stdin!.on('error', () => {}); p.stdout!.setEncoding('utf8'); return this.o.track ? this.o.track(p) : p;
  }
  private lines(p: ChildProcess, fn: (m: Msg) => void): void { let buf = ''; p.stdout!.on('data', (d: string) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); try { fn(JSON.parse(l) as Msg); } catch { /* not ours */ } } }); }

  /** Notes the end of one of the two, tells why, and starts it again: soon the first time, later when it keeps happening, but never "no more". */
  private ended(who: Who, p: ChildProcess, born: number, code: number | null, signal: NodeJS.Signals | null): void {
    const own = this.closed || (this.o.allowed && !this.o.allowed()), why = own ? 'Jarvis was told to stop' : whyEnded(code, signal, this.said.get(p)); this.said.delete(p); const now = Date.now();
    this.o.log?.(`${who} ended after ${Math.round((now - born) / 1000)} s: ${why}${code ? ` [code ${code}]` : ''}`); if (own) return;
    this.why = `${who === 'helper' ? 'The screen helper' : WAY} ended: ${why}.`; this.ends = [...this.ends.filter((t) => now - t < 600_000), now]; this.later();
  }
  private later(): void { const n = this.ends.length; this.next = Date.now() + this.soon(n); clearTimeout(this.again); this.again = setTimeout(() => { if (this.closed || (this.o.allowed && !this.o.allowed())) return; const old = this.starting; this.ensure().catch(() => { if (old) this.later(); /* that was the start that had just failed, not a new one */ }); }, this.idle(n)); this.again.unref(); }
  private again?: NodeJS.Timeout;
  /** Wait before the next start, ms, after n ends in ten minutes: with nobody waiting, so that a laptop whose antivirus ends it every time is left in peace; and while work waits. */
  private idle(n: number): number { return Math.min(60_000, 80 * 2 ** Math.max(0, n - 1)); }
  private soon(n: number): number { return Math.min(5000, this.idle(n)); }
  /** Ours, not the owner's: a Pause of the owner stays a Pause. */
  private hold(): Promise<Msg> { this.blind = !this.asked; return this.send('pause'); }
  /** Ends one of ours that does not answer. Its end starts the next one. */
  private end(p: ChildProcess, why: string): void { this.said.set(p, why); try { if (this.o.wrap) process.kill(-p.pid!, 'SIGKILL'); else p.kill('SIGKILL'); } catch { p.kill('SIGKILL'); } }

  ensure(): Promise<void> {
    if (this.closed) return Promise.reject(new Lasting('Screen control is closed.'));
    if (this.p && this.w && this.watching) return Promise.resolve();
    return (this.starting ??= this.start().catch((e: Error) => { this.why = e.message; this.next = Math.max(this.next, Date.now() + 1000); throw e; }).finally(() => { this.starting = undefined; }));
  }
  private async start(): Promise<void> {
    if (this.o.allowed && !this.o.allowed()) throw new Lasting('Everything is stopped.');
    if (!this.p) {
      this.check(); const p = this.run(this.started ? ['--recover'] : []), born = Date.now(); this.started = true;
      this.hello = await new Promise<Msg>((ok, no) => {
        const t = setTimeout(() => { no(new Error('The screen helper did not start in time.')); this.end(p, 'it did not start in time'); }, 30_000);
        p.once('error', (e) => { clearTimeout(t); this.o.log?.(`helper did not start: ${(e as NodeJS.ErrnoException).code ?? 'unknown reason'}`); no(new Error(/UNKNOWN|EACCES|EPERM/.test(String(e)) ? 'Windows blocked the screen helper. Check Windows Security, "Smart App Control" and your antivirus history.' : `The screen helper did not start: ${e.message}`)); });
        p.once('exit', (c, sig) => { clearTimeout(t); if (this.p !== p) this.ended('helper', p, born, c, sig); no(new Error(`The screen helper closed at once: ${whyEnded(c, sig, this.said.get(p))}.`)); });
        this.lines(p, (m) => { if (m.ev === 'stopped') this.live = false; if (m.ev === 'ready') { clearTimeout(t); ok(m); } else if (m.ev) { if (m.ev === 'error') this.said.set(p, `it had an error of its own at ${/^[\w.]+:\d+$/.test(String(m.at)) ? m.at : 'an unknown place'}`); this.emit('event', m); if (m.ev !== 'error') this.emit(m.ev as string, m); } else { const f = this.open.get(m.id as number); this.open.delete(m.id as number); f?.(m); } });
      });
      if (this.closed) { p.stdin!.end(); throw new Lasting('Screen control is closed.'); }
      this.p = p;
      p.once('exit', (c, sig) => { if (this.p === p) this.p = undefined; this.reborn = this.live; const old = this.w; this.w = undefined; this.watching = false; if (old) setTimeout(() => { if (old.exitCode === null && !old.signalCode) this.end(old, ''); }, 1000).unref(); /* it leaves by itself, after letting go of a held button */ for (const f of this.open.values()) f({ err: 'helper_gone' }); this.open.clear(); this.ended('helper', p, born, c, sig); this.emit('gone', {}); });
    }
    if (!this.w) {
      const w = this.run(['--watch', String(this.hello.pid), String(this.hello.tid), String(this.hello.tag)]), born = Date.now(); this.w = w; const gone = () => { if (this.w === w) { this.w = undefined; this.watching = false; } };
      await new Promise<void>((ok, no) => {
        const t = setTimeout(() => { no(new Error(`${WAY} did not start in time.`)); this.end(w, 'it did not start in time'); }, 15_000);
        this.lines(w, (m) => { if (m.ev === 'watching') { clearTimeout(t); if (this.w !== w) return; this.watcherNo = Number(m.pid) || 0; w.stdin!.write(JSON.stringify(this.config) + '\n'); if (Object.keys(this.config).length) void this.ask('config', this.config); ok(); return; }
          if (m.ev === 'watcher_gone') { if (!this.said.has(w)) this.said.set(w, BYE[String(m.why)] ?? 'it closed by itself'); return; } // its end tells the rest
          if (m.ev === 'killed' && this.p) this.said.set(this.p, 'it did not stop when told, so the watcher ended it');
          // The hands hung while the owner pressed Esc twice, so they were ended. That is a stop, not a crash to carry on from.
          if (m.ev === 'killed' && m.stop) { this.live = false; this.reborn = false; this.emit('stopped', { why: 'esc esc' }); } else if (m.ev && m.ev !== 'answer') /* approval keys: only the hands report them */ this.emit(m.ev as string, m); });
        w.once('error', (e) => { clearTimeout(t); if (w.pid === undefined) gone(); this.o.log?.(`watcher did not start: ${(e as NodeJS.ErrnoException).code ?? 'unknown reason'}`); no(new Error(/UNKNOWN|EACCES|EPERM/.test(String(e)) ? 'Windows blocked the watcher for your mouse and keyboard. Check Windows Security, "Smart App Control" and your antivirus history.' : `${WAY} did not start: ${e.message}`)); });
        w.once('exit', (c, sig) => { clearTimeout(t); if (this.w === w) { gone(); void this.hold(); this.ended('watcher', w, born, c, sig); } else this.said.delete(w); no(new Error(this.why || `${WAY} closed.`)); this.emit('watcher_gone', {}); });
      });
      for (let i = 0; ; i++) { const s = await this.ask('status', {}, 3000); if (s.watched) break; if (s.err === 'timeout') i += QUIET / 2; if (this.w !== w) throw new Error(this.why || `${WAY} closed.`); if (i >= QUIET) { this.end(w, 'it started, but gave no sign of life'); throw new Error(`${WAY} started, but gives no sign of life.`); } await nap(TRY); }
      if (this.w !== w) throw new Error(this.why || `${WAY} closed.`);
      // The helper died in the middle of a task: the new one gets the same task, holding still until control.ts has looked.
      if (this.live && this.reborn) { void this.ask('task', { on: true }); await this.hold(); /* sent together, so nothing gets in between */ if (this.w !== w) throw new Error(this.why || `${WAY} closed.`); } this.watching = true; this.emit('watching', {});
    }
  }
  async steady(signal: AbortSignal): Promise<void> {
    // Counted in looks, not in time on the clock: after sleep the clock has jumped, and nothing is wrong.
    let quiet = 0, deaf = 0, last = this.w;
    for (let n = 0; n * TRY < (this.o.patience ?? 15_000); n++) {
      signal.throwIfAborted(); if (this.closed || (this.o.allowed && !this.o.allowed())) throw new Error('Everything is stopped.');
      if (this.watching && this.p) {
        const p = this.p, w = this.w; if (w !== last) { last = w; quiet = 0; } const s = await this.ask('status', {}, 3000); if (s.watched) return; n += s.err === 'timeout' ? 3000 / TRY : 0;
        if (s.err === 'timeout') { if (++deaf === 2) { deaf = 0; this.end(p, 'it did not answer any more'); } } else if (!s.err && ++quiet >= QUIET && w) { quiet = 0; this.why = `${WAY} gave no sign of life.`; this.end(w, 'it gave no sign of life for 3 seconds, so I start it again'); }
      } else { quiet = 0; if (!this.starting && Date.now() >= this.next) await this.ensure().catch((e: unknown) => { if (e instanceof Lasting) throw e; }); }
      await nap(TRY);
    }
    throw new Error(`I cannot watch for your mouse and keyboard, so I do not touch anything. ${this.why} I tried again several times. "npm run doctor" tells more.`);
  }

  /** Every new task gets the next number. Only when the helper itself died in the middle of a task does that task keep its number. */
  private number(m: Msg): Msg {
    if (!m.on) { this.live = false; return m; } if (m.task) this.task = Math.max(this.task, m.task as number); else if (!(this.live && this.reborn)) this.task++;
    this.live = true; this.reborn = false; return { task: this.task, ...m };
  }
  ask(op: string, m: Msg = {}, ms = 30_000): Promise<Msg> {
    if (op === 'com') return Promise.resolve(refuseCom(m));
    if (op === 'stop') this.live = false; else if (op === 'pause') { this.asked = true; this.blind = false; } else if (op === 'resume' || (op === 'task' && !(m.on && this.live && this.reborn))) this.asked = this.blind = false; else if (op === 'config') { this.config = { ...this.config, ...m }; this.w?.stdin?.write(JSON.stringify(m) + '\n'); } else if (op === 'arm') { this.w?.stdin?.write(JSON.stringify({ arm: m.on === true }) + '\n'); }
    return this.send(op, m, ms);
  }
  private send(op: string, m: Msg = {}, ms = 30_000): Promise<Msg> {
    if ('id' in m) return Promise.reject(new Error(`"id" is the number of the question to the helper. The control goes in "of" (${op}).`)); // it was lost silently: every field was read as some other one (found on the laptop, 29 Dec 2026)
    const p = this.p; if (!p?.stdin?.writable) return Promise.resolve({ err: 'helper_gone' }); const id = ++this.n; if (op === 'task') m = this.number(m);
    return new Promise((ok) => { const t = setTimeout(() => { this.open.delete(id); ok({ err: 'timeout' }); }, ms); this.open.set(id, (r) => { clearTimeout(t); ok(r); }); p.stdin!.write(JSON.stringify({ ...m, id, op }) + '\n'); });
  }
  do(steps: Msg[], m: Msg = {}): Promise<Msg> { /* a long text is typed and checked piece by piece */ return this.ask('do', { steps, task: this.task, ...m }, 30_000 + 60 * steps.reduce((n, s) => n + String(s.text ?? '').length, 0)); }
  get pid(): number | undefined { return this.p?.pid; }
  get watcherPid(): number | undefined { return this.w?.pid; }
  /** For tests: the watcher's number inside Windows. */ watcherNo = 0;
  close(): void { this.closed = true; this.p?.stdin?.end(); this.w?.stdin?.end(); }
}
