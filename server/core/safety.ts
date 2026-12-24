import { execFile, type ChildProcess } from 'node:child_process';
import type { Mode, SafetyState } from '../../shared/index.ts';
import type { Audit } from './audit.ts';
import type { Bus } from './bus.ts';
import { kv, type Db } from './db.ts';

export class Halted extends Error { constructor() { super('Everything is stopped. Turn Jarvis back on first.'); this.name = 'Halted'; } }

/** Ends a process and everything it started. */
export function killTree(p: ChildProcess): void {
  if (!p.pid || p.exitCode !== null) return;
  if (process.platform === 'win32') { execFile('taskkill', ['/PID', String(p.pid), '/T', '/F'], { windowsHide: true }, () => { try { p.kill('SIGKILL'); } catch { /* gone */ } }); return; }
  try { process.kill(-p.pid, 'SIGKILL'); } catch { try { p.kill('SIGKILL'); } catch { /* gone */ } }
}

/** Mode and kill switch. Both survive a restart, and only the owner's own click changes them (core/routes.ts). */
export class Safety {
  private db: Db; private bus: Bus; private audit: Audit; private ctl = new AbortController(); private kids = new Set<ChildProcess>();
  private mode: Mode = 'ask'; private until = 0; private halted: boolean; private timer?: NodeJS.Timeout;
  constructor(db: Db, bus: Bus, audit: Audit) {
    this.db = db; this.bus = bus; this.audit = audit; this.halted = kv.get(db, 'halted') === '1';
    // Auto never survives a restart: it was given for that sitting.
    if (kv.get(db, 'mode') === 'locked') this.mode = 'locked';
    if (this.halted) this.ctl.abort(new Halted());
  }
  get state(): SafetyState {
    if (this.mode === 'auto' && Date.now() >= this.until) this.mode = 'ask';
    return { mode: this.mode, ...(this.mode === 'auto' ? { autoUntil: this.until } : {}), halted: this.halted };
  }
  /** Aborted by the kill switch. Give it to anything long. */
  get signal(): AbortSignal { return this.ctl.signal; }
  check(): void { if (this.halted) throw new Halted(); }
  /** Child processes that must die with the kill switch. On Linux and Mac start them with detached:true. */
  track<P extends ChildProcess>(p: P): P { this.kids.add(p); p.once('close', () => this.kids.delete(p)); if (this.halted) killTree(p); return p; }

  setMode(mode: Mode, minutes = 60): SafetyState {
    clearTimeout(this.timer); this.mode = mode; this.until = mode === 'auto' ? Date.now() + Math.min(Math.max(minutes, 5), 480) * 60_000 : 0;
    kv.set(this.db, 'mode', mode === 'locked' ? 'locked' : 'ask');
    this.audit.add('owner', 'mode', { mode, until: this.until || undefined });
    if (mode === 'auto') { this.timer = setTimeout(() => this.bus.emit({ type: 'safety', state: this.state }), this.until - Date.now() + 50); this.timer.unref(); }
    this.bus.emit({ type: 'safety', state: this.state }); return this.state;
  }
  kill(by: string): SafetyState {
    kv.set(this.db, 'halted', '1'); this.halted = true; // saved first, then stop, then log
    this.ctl.abort(new Halted()); const n = this.kids.size; for (const p of this.kids) killTree(p);
    this.db.prepare("update approvals set status='cancelled', decided=? where status in ('pending','approved')").run(Date.now());
    this.audit.add(by, 'kill', { processes: n });
    this.bus.emit({ type: 'safety', state: this.state }); this.bus.emit({ type: 'stopped', why: 'kill switch' }); return this.state;
  }
  release(): SafetyState {
    kv.set(this.db, 'halted', '0'); this.halted = false; this.ctl = new AbortController(); this.audit.add('owner', 'release', {});
    this.bus.emit({ type: 'safety', state: this.state }); return this.state;
  }
  dispose(): void { clearTimeout(this.timer); for (const p of this.kids) killTree(p); }
}
