import { createHash, randomUUID } from 'node:crypto'; import type { Db } from './db.ts'; import type { Audit } from './audit.ts'; import { KillSwitch, type Meter } from './governor.ts';
export type Risk = 'read' | 'reversible' | 'dangerous' | 'forbidden';
/** A = returns untrusted text, B = touches owner's private data, C = changes state or talks to the outside */
export type Tool = { name: string; risk: Risk | ((a: any) => Risk); caps: { A?: boolean; B?: boolean; C?: boolean }; preview: (a: any) => string; undo?: string; run: (a: any, ctx: { signal: AbortSignal; idem: string }) => Promise<any> };
export type AgentCtx = { id: string; mission: string; tools: Set<string>; taint: boolean; priv: boolean; meter: Meter };
export const canon = (v: any): string => v === null || typeof v !== 'object' ? JSON.stringify(v) ?? 'null' : Array.isArray(v) ? '[' + v.map(canon).join(',') + ']' : '{' + Object.keys(v).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
export const hashCall = (mission: string, agent: string, tool: string, args: any) => createHash('sha256').update(canon([mission, agent, tool, args])).digest('hex');
export class Denied extends Error { }
export class Broker {
  tools = new Map<string, Tool>(); waiting = new Map<string, (ok: boolean) => void>(); db: Db; audit: Audit; kill: KillSwitch; ttl: number; emit: (e: any) => void;
  constructor(db: Db, audit: Audit, kill: KillSwitch, emit: (e: any) => void = () => {}, ttl = 10 * 60_000) { this.db = db; this.audit = audit; this.kill = kill; this.emit = emit; this.ttl = ttl; }
  add(t: Tool) { this.tools.set(t.name, t); }
  /** pure decision, no I/O, no model involved */
  decide(a: AgentCtx, t: Tool, args: any): { d: 'allow' | 'ask' | 'deny'; why: string } {
    if (!a.tools.has(t.name)) return { d: 'deny', why: 'not in this agent\'s tool list' };
    const r = typeof t.risk === 'function' ? t.risk(args) : t.risk;
    if (r === 'forbidden') return { d: 'deny', why: 'forbidden tool' };
    const A = a.taint || !!t.caps.A, B = a.priv || !!t.caps.B, C = !!t.caps.C;
    if (r === 'dangerous') return { d: 'ask', why: 'dangerous action' };
    if (A && B && C) return { d: 'ask', why: 'rule of two: untrusted text + private data + outward action' };
    return { d: 'allow', why: r };
  }
  async call(a: AgentCtx, name: string, args: any): Promise<any> {
    this.kill.check(); const t = this.tools.get(name); if (!t) throw new Denied('unknown tool ' + name);
    a.meter.tool(); const { d, why } = this.decide(a, t, args); const hash = hashCall(a.mission, a.id, name, args);
    if (d === 'deny') { this.audit.add(a.id, 'deny', { tool: name, args, why }); throw new Denied(why); }
    if (d === 'ask') { const ok = await this.ask(a, t, args, hash, why); this.kill.check(); if (!ok) throw new Denied('owner said no or it expired'); }
    const idem = hash.slice(0, 32); this.audit.add(a.id, 'tool.start', { tool: name, args, idem });
    try { const out = await t.run(args, { signal: this.kill.signal, idem }); if (t.caps.A) a.taint = true; if (t.caps.B) a.priv = true;
      this.db.prepare('UPDATE agent SET taint=?, priv=? WHERE id=?').run(+a.taint, +a.priv, a.id); this.audit.add(a.id, 'tool.end', { tool: name, idem, bytes: JSON.stringify(out ?? null).length }); return out;
    } catch (e: any) { this.audit.add(a.id, 'tool.fail', { tool: name, idem, err: String(e.message) }); throw e; }
  }
  async ask(a: AgentCtx, t: Tool, args: any, hash: string, why: string): Promise<boolean> {
    const id = randomUUID(), now = Date.now(); this.db.prepare("INSERT INTO approval VALUES(?,?,?,?,?,?,?,'pending',?,?,NULL)").run(id, a.mission, a.id, t.name, canon(args), hash, why, now, now + this.ttl);
    this.audit.add(a.id, 'approval.ask', { id, tool: t.name, args, why }); this.emit({ t: 'approval', id, agent: a.id, tool: t.name, preview: t.preview(args), undo: t.undo ?? 'cannot be undone', why, expires: now + this.ttl });
    const ok = await new Promise<boolean>(res => { const done = (v: boolean) => { clearTimeout(tm); this.waiting.delete(id); res(v); }; const tm = setTimeout(() => { this.db.prepare("UPDATE approval SET state='expired' WHERE id=? AND state='pending'").run(id); done(false); }, this.ttl); this.waiting.set(id, done); this.kill.signal.addEventListener('abort', () => done(false), { once: true }); });
    if (!ok) return false; // consume exactly once, bound to the exact arguments
    return this.db.prepare("UPDATE approval SET state='used' WHERE id=? AND state='approved' AND hash=? AND expires>?").run(id, hash, Date.now()).changes === 1;
  }
  /** only ever called from the owner's authenticated UI route, never exposed as a tool */
  resolve(id: string, ok: boolean) {
    const n = this.db.prepare("UPDATE approval SET state=?, decided=? WHERE id=? AND state='pending' AND expires>?").run(ok ? 'approved' : 'denied', Date.now(), id, Date.now()).changes;
    if (n) { this.audit.add('owner', ok ? 'approval.yes' : 'approval.no', { id }); this.waiting.get(id)?.(ok); } return n === 1;
  }
}
