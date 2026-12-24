import type { Audit } from './audit.ts'; import type { Db } from './db.ts'; import type { ChildProcess } from 'node:child_process';
export type Budget = { tokens: number; toolCalls: number; wallMs: number; agents: number; depth: number };
export class BudgetError extends Error { kind: string; constructor(k: string) { super('budget:' + k); this.kind = k; } }
export class Halted extends Error { constructor() { super('halted'); } }
/** one per mission. Reserve BEFORE spending so parallel agents can never overshoot together. */
export class Meter {
  spent = { tokens: 0, toolCalls: 0, agents: 0 }; reserved = 0; deadline: number; b: Budget; save: () => void = () => {};
  constructor(b: Budget) { this.b = b; this.deadline = Date.now() + b.wallMs; }
  wall() { if (Date.now() > this.deadline) throw new BudgetError('time'); }
  reserve(n: number) { this.wall(); if (this.spent.tokens + this.reserved + n > this.b.tokens) throw new BudgetError('tokens'); this.reserved += n; return n; }
  settle(res: number, used: number) { this.reserved -= res; this.spent.tokens += used; this.save(); }
  tool() { this.wall(); if (this.spent.toolCalls >= this.b.toolCalls) throw new BudgetError('toolCalls'); this.spent.toolCalls++; this.save(); }
  agent(depth: number) { if (depth > this.b.depth) throw new BudgetError('depth'); if (this.spent.agents >= this.b.agents) throw new BudgetError('agents'); this.spent.agents++; this.save(); }
}
export class KillSwitch {
  ctl = new AbortController(); kids = new Set<ChildProcess>(); db: Db; audit: Audit;
  constructor(db: Db, audit: Audit) { this.db = db; this.audit = audit; if (this.engaged()) this.ctl.abort(new Halted()); }
  engaged() { return (this.db.prepare("SELECT v FROM kv WHERE k='halt'").get() as any)?.v === '1'; }
  get signal() { return this.ctl.signal; }
  check() { if (this.ctl.signal.aborted) throw new Halted(); }
  track(p: ChildProcess) { this.kids.add(p); p.on('close', () => this.kids.delete(p)); if (this.ctl.signal.aborted) this.killOne(p); }
  killOne(p: ChildProcess) { try { process.platform === 'win32' ? p.kill('SIGKILL') : process.kill(-p.pid!, 'SIGKILL'); } catch { } }
  halt(by: string) { // flag first (durable), then stop work, then log
    this.db.prepare("INSERT INTO kv VALUES('halt','1') ON CONFLICT(k) DO UPDATE SET v='1'").run();
    this.ctl.abort(new Halted()); const n = this.kids.size; for (const p of this.kids) this.killOne(p);
    this.db.prepare("UPDATE mission SET state='halted' WHERE state IN ('running','planning')").run();
    this.db.prepare("UPDATE agent SET state='halted' WHERE state IN ('running','queued','waiting')").run();
    this.db.prepare("UPDATE approval SET state='void', decided=? WHERE state='pending'").run(Date.now());
    this.audit.add(by, 'halt', { killedProcesses: n });
  }
  rearm(by: string) { this.db.prepare("UPDATE kv SET v='0' WHERE k='halt'").run(); this.ctl = new AbortController(); this.audit.add(by, 'rearm', {}); }
}
export class Slots { free: number; q: { go: () => void; no: (e: any) => void }[] = []; constructor(n: number) { this.free = n; }
  async run<T>(sig: AbortSignal, f: () => Promise<T>): Promise<T> {
    if (sig.aborted) throw new Halted();
    if (this.free > 0) this.free--; else await new Promise<void>((go, no) => { const e = { go, no }; this.q.push(e); sig.addEventListener('abort', () => { const i = this.q.indexOf(e); if (i >= 0) { this.q.splice(i, 1); no(new Halted()); } }, { once: true }); });
    try { return await f(); } finally { const n = this.q.shift(); n ? n.go() : this.free++; }
  } }
