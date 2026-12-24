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
  on(ev: 'paused' | 'stopped' | 'front' | 'gone' | 'watching' | 'watcher_gone', fn: (m: Msg) => void): unknown;
  /** Starts it if needed. Throws a plain sentence when it cannot run here. */
  ensure(): Promise<void>;
  ask(op: string, m?: Msg, ms?: number): Promise<Msg>;
  do(steps: Msg[], m?: Msg): Promise<Msg>;
  /** Number of the newest task. The helper refuses steps that carry an older one. */
  readonly task?: number;
  /** True only while the separate watcher process is alive. */
  readonly watching: boolean;
  close(): void;
}
export type HandsOptions = { bin: string; track?: <P extends ChildProcess>(p: P) => P; /** tests under Wine */ wrap?: string; skipCheck?: boolean; allowed?: () => boolean };

export class Hands extends EventEmitter implements HandsApi {
  private o: HandsOptions; private p?: ChildProcess; private w?: ChildProcess; private n = 0; private open = new Map<number, (m: Msg) => void>();
  private closed = false; private starting?: Promise<void>; private crashes: number[] = []; private live = false; private reborn = false; private config: Msg = {}; task = 0; watching = false; hello: Msg = {};
  constructor(o: HandsOptions) { super(); this.o = o; }
  private get exe(): string { return path.join(this.o.bin, 'jarvis-hands.exe'); }

  /** The file must be exactly the one that was built and committed. */
  private check(): void {
    if (this.o.skipCheck) return; let sums = '', bytes: Buffer;
    try { sums = fs.readFileSync(path.join(this.o.bin, 'SHA256SUMS'), 'utf8'); bytes = fs.readFileSync(this.exe); } catch { throw new Error('The screen helper file is missing. Antivirus may have removed it.'); }
    if (!sums.includes(`${createHash('sha256').update(bytes).digest('hex')}  jarvis-hands.exe`)) throw new Error('The screen helper file was changed, so it is not started. Download Jarvis again.');
  }
  private run(args: string[]): ChildProcess {
    const o = { stdio: ['pipe', 'pipe', 'ignore'] as ['pipe', 'pipe', 'ignore'], windowsHide: true };
    const p = this.o.wrap ? spawn(this.o.wrap, [this.exe, ...args], { ...o, detached: true }) : spawn(this.exe, args, o);
    p.stdin!.on('error', () => {}); p.stdout!.setEncoding('utf8'); return this.o.track ? this.o.track(p) : p;
  }
  private lines(p: ChildProcess, fn: (m: Msg) => void): void { let buf = ''; p.stdout!.on('data', (d: string) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); try { fn(JSON.parse(l) as Msg); } catch { /* not ours */ } } }); }

  ensure(): Promise<void> {
    if (this.closed) return Promise.reject(new Error('Screen control is closed.'));
    if (this.p && this.w && this.watching) return Promise.resolve();
    return (this.starting ??= this.start().finally(() => { this.starting = undefined; }));
  }
  private async start(): Promise<void> {
    if (this.o.allowed && !this.o.allowed()) throw new Error('Everything is stopped.');
    if (!this.p) {
      this.check(); const p = this.run(this.crashes.length ? ['--recover'] : []);
      this.hello = await new Promise<Msg>((ok, no) => {
        const t = setTimeout(() => { no(new Error('The screen helper did not start in time.')); p.kill(); }, 30_000);
        p.once('error', (e) => { clearTimeout(t); no(new Error(/UNKNOWN|EACCES|EPERM/.test(String(e)) ? 'Windows blocked the screen helper. Check Windows Security, "Smart App Control" and your antivirus history.' : `The screen helper did not start: ${e.message}`)); });
        p.once('exit', (c) => { clearTimeout(t); no(new Error(`The screen helper closed at once (${c}).`)); });
        this.lines(p, (m) => { if (m.ev === 'stopped') this.live = false; if (m.ev === 'ready') { clearTimeout(t); ok(m); } else if (m.ev) { this.emit('event', m); if (m.ev !== 'error') this.emit(m.ev as string, m); } else { const f = this.open.get(m.id as number); this.open.delete(m.id as number); f?.(m); } });
      });
      this.p = p;
      p.once('exit', () => { if (this.p === p) this.p = undefined; this.reborn = this.live; for (const f of this.open.values()) f({ err: 'helper_gone' }); this.open.clear(); this.crashes = [...this.crashes.filter((t) => Date.now() - t < 60_000), Date.now()]; this.emit('gone', {}); this.again(); });
    }
    if (!this.w) {
      const w = this.run(['--watch', String(this.hello.pid), String(this.hello.tid), String(this.hello.tag)]); this.w = w;
      await new Promise<void>((ok, no) => {
        const t = setTimeout(() => no(new Error('The watcher for your mouse and keyboard did not start.')), 15_000);
        this.lines(w, (m) => { if (m.ev === 'watching') { clearTimeout(t); this.watching = true; w.stdin!.write(JSON.stringify(this.config) + '\n'); if (Object.keys(this.config).length) void this.ask('config', this.config); ok(); this.emit('watching', m); return; }
          // The hands hung while the owner pressed Esc twice, so they were ended. That is a stop, not a crash to carry on from.
          if (m.ev === 'killed' && m.stop) { this.live = false; this.reborn = false; this.emit('stopped', { why: 'esc esc' }); } else if (m.ev) this.emit(m.ev as string, m); });
        w.once('error', (e) => { clearTimeout(t); no(e); });
        w.once('exit', () => { clearTimeout(t); if (this.w === w) { this.w = undefined; this.watching = false; } void this.ask('pause'); no(new Error('The watcher for your mouse and keyboard closed.')); this.emit('watcher_gone', {}); this.again(); });
      });
      for (let i = 0; i < 200 && !(await this.ask('status')).watched; i++) await new Promise((r) => setTimeout(r, 10)); // first heartbeat has arrived
    }
  }
  private again(): void { if (this.closed || this.crashes.length > 4 || (this.o.allowed && !this.o.allowed())) return; const t = setTimeout(() => { this.ensure().catch(() => {}); }, 80); t.unref(); }

  /** Every new task gets the next number. Only when the helper itself died in the middle of a task does that task keep its number. */
  private number(m: Msg): Msg {
    if (!m.on) { this.live = false; return m; } if (m.task) this.task = Math.max(this.task, m.task as number); else if (!(this.live && this.reborn)) this.task++;
    this.live = true; this.reborn = false; return { task: this.task, ...m };
  }
  ask(op: string, m: Msg = {}, ms = 30_000): Promise<Msg> {
    if (op === 'stop') this.live = false; else if (op === 'config') { this.config = { ...this.config, ...m }; this.w?.stdin?.write(JSON.stringify(m) + '\n'); }
    const p = this.p; if (!p?.stdin?.writable) return Promise.resolve({ err: 'helper_gone' }); const id = ++this.n; if (op === 'task') m = this.number(m);
    return new Promise((ok) => { const t = setTimeout(() => { this.open.delete(id); ok({ err: 'timeout' }); }, ms); this.open.set(id, (r) => { clearTimeout(t); ok(r); }); p.stdin!.write(JSON.stringify({ ...m, id, op }) + '\n'); });
  }
  do(steps: Msg[], m: Msg = {}): Promise<Msg> { return this.ask('do', { steps, task: this.task, ...m }); }
  /** For tests: the hands process itself. */
  get pid(): number | undefined { return this.p?.pid; }
  get watcherPid(): number | undefined { return this.w?.pid; }
  close(): void { this.closed = true; this.p?.stdin?.end(); this.w?.stdin?.end(); }
}
