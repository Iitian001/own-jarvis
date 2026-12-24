import { createHash, randomUUID } from 'node:crypto';
import { ALWAYS_ASK, canon, visible, type ActionKind, type Approval, type ApprovalStatus, type Decision, type GateAction, type GateContext, type Labels, type SafetyState } from '../../shared/index.ts';
import type { Audit } from './audit.ts';
import type { Bus } from './bus.ts';
import type { Db } from './db.ts';
import type { Safety } from './safety.ts';

export class GateRefused extends Error {
  readonly code: 'rule' | 'owner' | 'expired' | 'stopped' | 'changed';
  constructor(code: GateRefused['code'], message: string) { super(message); this.name = 'GateRefused'; this.code = code; }
}

/** The approval is for exactly this: same tool, same arguments, same thing on screen. */
export const digest = (tool: string, args: unknown, binding = ''): string => createHash('sha256').update(tool + '\0' + canon(args) + '\0' + binding).digest('hex');

export const normalUrl = (u: string): string | null => { try { const x = new URL(u); x.hash = ''; return x.href; } catch { return null; } };
/** Addresses written word for word in a text. */
export const urlsIn = (s: string): string[] => [...new Set((s.match(/https?:\/\/[^\s"'<>\\)\]}]+/g) ?? []).map((u) => normalUrl(u.replace(/[.,;:!?]+$/, ''))).filter((u): u is string => !!u))];
const host = (u?: string): string | undefined => { try { return u ? new URL(u).hostname : undefined; } catch { return undefined; } };
const sameSite = (a: string, b: string): boolean => { const n = (x: string) => x.toLowerCase().replace(/^www\./, ''); return n(a) === n(b); };

const KINDS: ReadonlySet<ActionKind> = new Set(['read', 'local', 'write', 'send', 'buy', 'delete', 'secret', 'shell', 'unclear', 'external']);

/** Pure: no I/O, no model, no clock. Anything unknown asks or is refused. */
export function decide(a: GateAction, l: Labels, s: SafetyState, granted = false): Decision {
  const ask = (reason: string): Decision => ({ do: 'ask', reason }), refuse = (reason: string): Decision => ({ do: 'refuse', reason });
  if (s.halted) return refuse('Everything is stopped.');
  if (a.risk === 4) return refuse('Jarvis is never allowed to do this.');
  if (![0, 1, 2, 3].includes(a.risk) || !KINDS.has(a.kind)) return refuse('This action has no valid risk level.');
  if (s.mode === 'locked' && a.risk > 0) return refuse('Jarvis is locked. It may only look.');
  if (a.risk === 3) return ask('This is hard to undo.');
  if (ALWAYS_ASK.has(a.kind)) return ask({ send: 'This sends something in your name.', buy: 'This spends money.', delete: 'This deletes something.', secret: 'This involves a password or key.', shell: 'This runs a command on your computer.', unclear: 'I cannot tell for sure what this does.' }[a.kind as 'send'] );
  const url = a.target?.url ? normalUrl(a.target.url) : undefined;
  if (a.target?.url && !url) return refuse('The address is not valid.');
  const known = !!url && l.urls.some((u) => normalUrl(u) === url);
  const site = a.target?.site ?? host(url ?? undefined);
  if (a.flow?.egress && l.private) {
    if (url && !known) return ask('Private data is in use, and nobody mentioned this exact address before.');
    // Nothing here says where the data goes, and outside text may have asked for it.
    if (!site && l.untrusted) return ask('Private data and outside text are both in use.');
    // Data read on one site never goes to another by itself.
    if (site && !known && a.kind !== 'read') { const from = l.sites.find((x) => !sameSite(x, site)); if (from) return ask(`This could carry private data from ${from} to ${site}.`); }
  }
  if (l.untrusted) {
    if (a.risk === 2) return ask('Outside text is in use, so I check with you first.');
    if (a.risk === 1 && a.flow?.persists) return ask('Outside text is in use, and this saves something for later.');
    if (a.risk === 1 && a.flow?.egress && !known && !site) return ask('Outside text is in use, and this sends data out.');
    if (a.risk === 1 && a.flow?.egress && url && !known) return ask('Outside text is in use, and nobody mentioned this exact address before.');
  }
  if (a.risk <= 1) return { do: 'run', reason: 'low risk' };
  if (granted) return { do: 'run', reason: 'you allowed this earlier' };
  if (s.mode === 'auto' && a.reversible) return { do: 'run', reason: 'auto mode, can be undone' };
  return ask(a.reversible ? 'This changes something outside Jarvis.' : 'This cannot be undone by itself.');
}

export type Permit = { digest: string; approvalId?: string; reason: string };
export type GateOptions = {
  /** Shown as the question's title. */
  title?: string;
  /** Read the world again after approval and just before acting. A different action, binding or higher risk is refused. */
  recheck?: () => Promise<GateAction> | GateAction;
  ttlMs?: number;
};
type Waiting = { done: (s: ApprovalStatus) => void };

export class Gate {
  private db: Db; private bus: Bus; private audit: Audit; private safety: Safety; private redact: (s: string) => string;
  private waiting = new Map<string, Waiting>();
  constructor(d: { db: Db; bus: Bus; audit: Audit; safety: Safety; redact: (s: string) => string }) {
    this.db = d.db; this.bus = d.bus; this.audit = d.audit; this.safety = d.safety; this.redact = d.redact;
    // Whoever was waiting for these is gone.
    this.db.prepare("update approvals set status='expired', decided=? where status in ('pending','approved')").run(Date.now());
  }
  /** What would happen, without asking or running. */
  decide(a: GateAction, l: Labels): Decision {
    try { return decide(a, l, this.safety.state, this.granted(a)); } catch { return { do: 'refuse', reason: 'The safety check failed, so nothing was done.' }; }
  }
  /** Approvals waiting for the owner. Screen control must not act while this is above 0. */
  get pending(): number { return this.waiting.size; }

  /** Decide, ask if needed, use up the approval, check again. Throws GateRefused; returns only when the action may run now. */
  async authorize(a: GateAction, ctx: GateContext, o: GateOptions = {}): Promise<Permit> {
    const dig = digest(a.tool, a.args, a.binding), ref = { runId: ctx.runId, tool: a.tool };
    const actor = ctx.agentId ?? ctx.origin;
    const no = (code: GateRefused['code'], why: string): never => { this.audit.add(actor, 'refused', { why, code, args: a.args, kind: a.kind, risk: a.risk }, ref); throw new GateRefused(code, why); };
    if (ctx.signal.aborted) return no('stopped', 'Stopped.');
    const d = this.decide(a, ctx.labels);
    if (d.do === 'refuse') return no('rule', d.reason);
    let approvalId: string | undefined;
    if (d.do === 'ask') {
      const { id, status } = await this.ask(a, ctx, dig, d.reason, o);
      if (status === 'denied') return no('owner', 'The owner said no. Do not try this again.');
      if (status === 'expired') return no('expired', 'The owner did not answer in time.');
      if (status !== 'approved') return no('stopped', 'Stopped.');
      // Use it up BEFORE running, in one step, tied to the exact digest.
      const used = this.db.prepare("update approvals set status='used' where id=? and status='approved' and digest=? and expires>?").run(id, dig, Date.now()).changes === 1;
      if (!used) return no('expired', 'That approval can no longer be used.');
      approvalId = id;
    }
    if (o.recheck) {
      let now: GateAction; try { now = await o.recheck(); } catch (e) { return no('changed', `Could not check again before acting: ${e instanceof Error ? e.message : String(e)}`); }
      if (digest(now.tool, now.args, now.binding) !== dig || now.risk > a.risk || (now.kind !== a.kind && ALWAYS_ASK.has(now.kind))) return no('changed', 'The target changed, so nothing was done.');
      const again = this.decide(now, ctx.labels);
      if (again.do === 'refuse' || (again.do === 'ask' && !approvalId)) return no('changed', again.reason);
    } else if (approvalId) { const again = this.decide(a, ctx.labels); if (again.do === 'refuse') return no('rule', again.reason); }
    if (ctx.signal.aborted || this.safety.state.halted) return no('stopped', 'Stopped.');
    return { digest: dig, approvalId, reason: d.reason };
  }

  /** The one way to act: authorize, log, run, log. Tools use runs.exec; screen control calls this for each step. */
  async execute<T>(a: GateAction, ctx: GateContext, run: () => Promise<T> | T, o: GateOptions = {}): Promise<T> {
    const p = await this.authorize(a, ctx, o); const actor = ctx.agentId ?? ctx.origin, ref = { runId: ctx.runId, tool: a.tool }, t = performance.now();
    this.audit.add(actor, 'start', { args: a.args, kind: a.kind, risk: a.risk, why: p.reason, approval: p.approvalId }, ref);
    try { const r = await run(); this.audit.add(actor, 'done', { ms: Math.round(performance.now() - t) }, ref); return r; }
    catch (e) { this.audit.add(actor, 'failed', { ms: Math.round(performance.now() - t), error: String(e instanceof Error ? e.message : e).slice(0, 500) }, ref); throw e; }
  }

  private async ask(a: GateAction, ctx: GateContext, dig: string, reason: string, o: GateOptions): Promise<{ id: string; status: ApprovalStatus }> {
    const now = Date.now(), ttl = o.ttlMs ?? 10 * 60_000, id = randomUUID();
    const show = (s: string) => visible(this.redact(s));
    const ap: Approval = { id, runId: ctx.runId, agentId: ctx.agentId, origin: ctx.origin, tool: a.tool, title: show(o.title ?? a.tool), preview: show(a.preview), reason, kind: a.kind, risk: a.risk, reversible: a.reversible, digest: dig, args: JSON.parse(this.redact(JSON.stringify(a.args ?? null))) as unknown, created: now, expires: now + ttl, status: 'pending' };
    this.db.prepare('insert into approvals values(@id,@runId,@agentId,@origin,@tool,@title,@args,@digest,@preview,@kind,@risk,@reversible,@reason,@status,@created,@expires,null,null)').run({ ...ap, agentId: ap.agentId ?? null, args: JSON.stringify(ap.args), reversible: ap.reversible ? 1 : 0 });
    this.audit.add(ctx.agentId ?? ctx.origin, 'ask', { id, preview: ap.preview, reason, digest: dig }, { runId: ctx.runId, tool: a.tool });
    const status = await new Promise<ApprovalStatus>((resolve) => {
      const end = (s: ApprovalStatus) => { clearTimeout(timer); ctx.signal.removeEventListener('abort', stop); this.safety.signal.removeEventListener('abort', stop); this.waiting.delete(id); this.bus.emit({ type: 'approval.resolved', id, status: s }); resolve(s); };
      const close = (s: ApprovalStatus) => { this.db.prepare("update approvals set status=?, decided=? where id=? and status='pending'").run(s, Date.now(), id); end(s); };
      const stop = () => close('cancelled'); const timer = setTimeout(() => close('expired'), ttl);
      this.waiting.set(id, { done: end });
      ctx.signal.addEventListener('abort', stop, { once: true }); this.safety.signal.addEventListener('abort', stop, { once: true });
      this.bus.emit({ type: 'approval.request', approval: ap });
    });
    return { id, status };
  }

  /** ONLY for the owner's own answer in the paired page (core/routes.ts). Never expose this to a tool or a model. */
  answer(id: string, dig: string, yes: boolean, via: 'click' | 'voice', voiceAllowed: boolean): { ok: boolean; why?: string } {
    const r = this.db.prepare('select risk, status from approvals where id=?').get(id) as { risk: number; status: string } | undefined;
    if (!r) return { ok: false, why: 'There is no such question.' };
    if (yes && via === 'voice' && (!voiceAllowed || r.risk >= 3)) return { ok: false, why: 'This one needs a click.' };
    const now = Date.now(), n = this.db.prepare("update approvals set status=?, decided=?, via=? where id=? and digest=? and status='pending' and expires>?").run(yes ? 'approved' : 'denied', now, via, id, dig, now).changes;
    if (n !== 1) return { ok: false, why: 'This question is no longer open.' };
    this.audit.add('owner', yes ? 'approved' : 'denied', { id, via }); this.waiting.get(id)?.done(yes ? 'approved' : 'denied'); return { ok: true };
  }
  open(): Approval[] {
    return (this.db.prepare("select * from approvals where status='pending' order by created").all() as Record<string, unknown>[]).filter((r) => this.waiting.has(r.id as string)).map((r) => ({
      id: r.id, runId: r.run_id, agentId: r.agent_id ?? undefined, origin: r.origin, tool: r.tool, title: r.title, preview: r.preview, reason: r.reason, kind: r.kind, risk: r.risk, reversible: !!r.reversible, digest: r.digest, args: JSON.parse(r.args as string), created: r.created, expires: r.expires, status: r.status }) as Approval);
  }

  /* "Always allow": owner route only. Never works for risk 3 or for sending, buying, deleting, passwords, commands or unclear clicks. */
  private granted(a: GateAction): boolean { return a.risk === 2 && !ALWAYS_ASK.has(a.kind) && !!this.db.prepare('select 1 from grants where tool=? and (digest is null or digest=?) and expires>?').get(a.tool, digest(a.tool, a.args, a.binding), Date.now()); }
  grant(tool: string, exact: string | null, days = 30): string { const id = randomUUID(); this.db.prepare('insert into grants values(?,?,?,?,?)').run(id, tool, exact, Date.now() + Math.min(days, 90) * 864e5, Date.now()); this.audit.add('owner', 'grant', { id, tool, exact, days }); return id; }
  revoke(id: string): boolean { const ok = this.db.prepare('delete from grants where id=?').run(id).changes === 1; if (ok) this.audit.add('owner', 'revoke', { id }); return ok; }
  grants(): { id: string; tool: string; exact: boolean; expires: number }[] { return (this.db.prepare('select * from grants where expires>? order by created desc').all(Date.now()) as { id: string; tool: string; digest: string | null; expires: number }[]).map((g) => ({ id: g.id, tool: g.tool, exact: !!g.digest, expires: g.expires })); }
}
/** What parts get: everything except the owner's controls. */
export type GateApi = Pick<Gate, 'decide' | 'authorize' | 'execute' | 'pending'>;
