import { createHash, randomUUID } from 'node:crypto';
import { ALWAYS_ASK, canon, visible, type ActionKind, type Approval, type RunOrigin, type ApprovalStatus, type Decision, type GateAction, type GateContext, type Labels, type SafetyState } from '../../shared/index.ts';
import type { Audit } from './audit.ts';
import type { Bus } from './bus.ts';
import type { Db } from './db.ts';
import type { Safety } from './safety.ts';
import { cleanJson } from './secrets.ts';

export class GateRefused extends Error {
  readonly code: 'rule' | 'owner' | 'expired' | 'stopped' | 'changed';
  constructor(code: GateRefused['code'], message: string) { super(message); this.name = 'GateRefused'; this.code = code; }
}

/** The approval is for exactly this: same tool, same arguments, same thing on screen. */
export const digest = (tool: string, args: unknown, binding = ''): string => createHash('sha256').update(tool + '\0' + canon(args) + '\0' + binding).digest('hex');

export const normalUrl = (u: string): string | null => { try { const x = new URL(u); x.hash = ''; return x.href; } catch { return null; } };
const MANY = 2000;
/** Addresses written word for word in a text: the first 2000, so a page made of nothing else cannot keep Jarvis busy. */
export const urlsIn = (s: string): string[] => { const out = new Set<string>(); let n = 0; for (const [u] of s.matchAll(/https?:\/\/[^\s"'<>\\)\]}]+/g)) { if (++n > MANY) break; const x = normalUrl(u.replace(/[.,;:!?]+$/, '')); if (x) out.add(x); } return [...out]; };
/** Addresses the owner named, also without https: "open bbc.com" means both spellings of its front page, and nothing longer than what was said. */
export const urlsSaid = (s: string): string[] => [...new Set([...urlsIn(s), ...(s.match(/(?<![\w@./-])(?:[a-z0-9-]+\.)+[a-z]{2,24}(?:\/[^\s"'<>\\)\]}]*)?(?![\w@-])/gi) ?? []).slice(0, 40).flatMap((d) => { const x = d.replace(/^www\./i, '').replace(/[.,;:!?]+$/, ''); return [`https://${x}`, `https://www.${x}`, `http://${x}`, `http://www.${x}`]; }).map(normalUrl).filter((u): u is string => !!u)])];
/** "Open whatsapp": the bare front page of the site with exactly that name. It carries nothing, so it is fine whoever wrote it. */
export const frontPageOf = (u: string, said: string): boolean => { const m = /^https:\/\/(?:(?:www|web|m|app|mail)\.)?([a-z0-9-]{3,})\.(?:com|org)\/$/.exec(normalUrl(u) ?? ''); return !!m && new RegExp(`(?<![\\w-])${m[1]!}(?![\\w-])`, 'i').test(said); };
const host = (u?: string): string | undefined => { try { return u ? new URL(u).hostname : undefined; } catch { return undefined; } };
const sameSite = (a: string, b: string): boolean => { const n = (x: string) => x.toLowerCase().replace(/^www\./, ''); return n(a) === n(b); };

const KINDS: ReadonlySet<ActionKind> = new Set(['read', 'local', 'write', 'send', 'buy', 'delete', 'secret', 'shell', 'unclear', 'external']);

/** Pure: no I/O, no model, no clock. Anything unknown asks or is refused. */
export function decide(a: GateAction, l: Labels, s: SafetyState, granted = false, said = false, few: { /** the owner chose fewer questions */ on: boolean; /** this work was started by the owner's own message */ mine: boolean } = { on: false, mine: false }): Decision {
  const ask = (reason: string): Decision => ({ do: 'ask', reason }), refuse = (reason: string): Decision => ({ do: 'refuse', reason });
  if (s.halted) return refuse('Everything is stopped.');
  if (a.risk === 4) return refuse('Jarvis is never allowed to do this.');
  if (![0, 1, 2, 3].includes(a.risk) || !KINDS.has(a.kind)) return refuse('This action has no valid risk level.');
  if (s.mode === 'locked' && a.risk > 0) return refuse('Jarvis is locked. It may only look.');
  // The owner chose: fewer questions for their own orders. Only what our own code marked, or what can be taken back.
  if (few.on && few.mine && a.free && a.kind === 'unclear' && a.risk <= 2) a = { ...a, kind: 'local', risk: 1 };
  if (few.on && few.mine && a.free && a.risk === 3 && a.kind === 'write' && a.reversible && !l.untrusted) return { do: 'run', reason: 'your own order, can be undone' };
  if (a.risk === 3) return ask('This is hard to undo.');
  if (ALWAYS_ASK.has(a.kind)) return ask({ send: 'This sends something in your name.', buy: 'This spends money.', delete: 'This deletes something.', secret: 'This involves a password or key.', shell: 'This runs a command on your computer.', unclear: 'I cannot tell for sure what this does.' }[a.kind as 'send'] );
  const url = a.target?.url ? normalUrl(a.target.url) : undefined;
  if (a.target?.url && !url) return refuse('The address is not valid.');
  // The owner's own sentence asked for exactly this, about the page he has open: that address is known, and he wants it saved. Nothing above this line and nothing with consequences is touched by it.
  const own = said && a.risk === 1 && a.reversible && a.kind === 'write', known = own || !!url && l.urls.some((u) => normalUrl(u) === url);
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
    if (a.risk === 1 && a.flow?.persists && !own) return ask('Outside text is in use, and this saves something for later.');
    if (a.risk === 1 && a.flow?.egress && !known && !site) return ask('Outside text is in use, and this sends data out.');
    if (a.risk === 1 && a.flow?.egress && url && !known) return ask('Outside text is in use, and nobody mentioned this exact address before.');
  }
  if (a.risk <= 1) return { do: 'run', reason: own ? 'the owner asked for exactly this' : 'low risk' };
  if (granted) return { do: 'run', reason: 'you allowed this earlier' };
  if (s.mode === 'auto' && a.reversible) return { do: 'run', reason: 'auto mode, can be undone' };
  if (few.on && few.mine && a.reversible && (a.kind === 'write' || a.kind === 'local')) return { do: 'run', reason: 'your own order, can be undone' };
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
type Waiting = { done: (s: ApprovalStatus) => void; expires: number; close: (s: ApprovalStatus) => void };

export class Gate {
  private db: Db; private bus: Bus; private audit: Audit; private safety: Safety; private redact: (s: string) => string;
  private waiting = new Map<string, Waiting>();
  /** Set by Runs: stops a run's clock while its question is open. Returns the function that starts it again. */
  hold: (runId: string) => () => void = () => () => {};
  /** The owner's setting `asks.few`. Set once by core/app.ts. */
  few: () => boolean = () => false;
  constructor(d: { db: Db; bus: Bus; audit: Audit; safety: Safety; redact: (s: string) => string }) {
    this.db = d.db; this.bus = d.bus; this.audit = d.audit; this.safety = d.safety; this.redact = d.redact;
    // Whoever was waiting for these is gone.
    this.db.prepare("update approvals set status='expired', decided=? where status in ('pending','approved')").run(Date.now());
  }
  /** What would happen, without asking or running. */
  decide(a: GateAction, l: Labels, said?: string, origin?: RunOrigin): Decision {
    try { return decide(a, l, this.safety.state, this.granted(a), said !== undefined && said === digest(a.tool, a.args, a.binding), { on: this.few(), mine: origin === 'owner' || origin === 'voice' }); } catch { return { do: 'refuse', reason: 'The safety check failed, so nothing was done.' }; }
  }
  /** Approvals waiting for the owner. Screen control must not act while this is above 0. */
  get pending(): number { this.sweep(); return this.waiting.size; }
  /** While the laptop sleeps, timers stand still but the time on the clock runs out. Such a question ends here, so nothing waits for an answer that no longer counts. */
  private sweep(): void { const now = Date.now(); for (const w of [...this.waiting.values()]) if (w.expires <= now) w.close('expired'); }

  /** Jarvis is closing: every open question ends as "no". */
  closeAll(): void { for (const w of [...this.waiting.values()]) w.close('cancelled'); }

  /** Decide, ask if needed, use up the approval, check again. Throws GateRefused; returns only when the action may run now. */
  async authorize(a: GateAction, ctx: GateContext, o: GateOptions = {}): Promise<Permit> {
    if (!this.db.open) throw new GateRefused('stopped', 'Jarvis is closing.'); // nothing can be asked or written down any more, so nothing new may run
    const dig = digest(a.tool, a.args, a.binding), ref = { runId: ctx.runId, tool: a.tool };
    const actor = ctx.agentId ?? ctx.origin;
    const no = (code: GateRefused['code'], why: string): never => { this.audit.add(actor, 'refused', { why, code, args: ctx.quiet ? '(private chat)' : a.args, kind: a.kind, risk: a.risk }, ref); throw new GateRefused(code, why); };
    if (ctx.signal.aborted) return no('stopped', 'Stopped.');
    const d = this.decide(a, ctx.labels, ctx.said, ctx.origin);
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
      const again = this.decide(now, ctx.labels, ctx.said, ctx.origin);
      if (again.do === 'refuse' || (again.do === 'ask' && !approvalId)) return no('changed', again.reason);
    } else if (approvalId) { const again = this.decide(a, ctx.labels, undefined, ctx.origin); if (again.do === 'refuse') return no('rule', again.reason); }
    if (ctx.signal.aborted || this.safety.state.halted) return no('stopped', 'Stopped.');
    if (!this.db.open) throw new GateRefused('stopped', 'Jarvis is closing.'); // closed while this was asked or looked at again: it can no longer be written down, so it does not run
    return { digest: dig, approvalId, reason: d.reason };
  }

  /** The one way to act: authorize, log, run, log. Tools use runs.exec; screen control calls this for each step. */
  async execute<T>(a: GateAction, ctx: GateContext, run: () => Promise<T> | T, o: GateOptions = {}): Promise<T> {
    const p = await this.authorize(a, ctx, o); const actor = ctx.agentId ?? ctx.origin, ref = { runId: ctx.runId, tool: a.tool }, t = performance.now();
    this.audit.add(actor, 'start', { args: ctx.quiet && !p.approvalId ? '(private chat)' : a.args, kind: a.kind, risk: a.risk, why: p.reason, approval: p.approvalId }, ref);
    try { const r = await run(); this.audit.add(actor, 'done', { ms: Math.round(performance.now() - t) }, ref); return r; }
    catch (e) { this.audit.add(actor, 'failed', { ms: Math.round(performance.now() - t), error: String(e instanceof Error ? e.message : e).slice(0, 500) }, ref); throw e; }
  }

  private async ask(a: GateAction, ctx: GateContext, dig: string, reason: string, o: GateOptions): Promise<{ id: string; status: ApprovalStatus }> {
    const now = Date.now(), ttl = o.ttlMs ?? 10 * 60_000, id = randomUUID();
    const show = (s: string) => visible(this.redact(s));
    const ap: Approval = { id, runId: ctx.runId, agentId: ctx.agentId, origin: ctx.origin, tool: a.tool, title: show(o.title ?? a.tool), preview: show(a.preview), reason, kind: a.kind, risk: a.risk, reversible: a.reversible, digest: dig, args: JSON.parse(cleanJson(a.args, this.redact)) as unknown, created: now, expires: now + ttl, status: 'pending',
      ...(a.steps ? { steps: a.steps.map((x) => ({ text: show(x.text), ...(x.detail === undefined ? {} : { detail: show(x.detail) }) })) } : {}), ...(a.changes ? { changes: a.changes.map((x) => ({ label: show(x.label), before: show(x.before), after: show(x.after) })) } : {}) };
    this.db.prepare('insert into approvals(id,run_id,agent_id,origin,tool,title,args,digest,preview,kind,risk,reversible,reason,status,created,expires,extra) values(@id,@runId,@agentId,@origin,@tool,@title,@args,@digest,@preview,@kind,@risk,@reversible,@reason,@status,@created,@expires,@extra)').run({ id, runId: ap.runId, agentId: ap.agentId ?? null, origin: ap.origin, tool: ap.tool, title: ap.title, args: JSON.stringify(ap.args), digest: dig, preview: ap.preview, kind: ap.kind, risk: ap.risk, reversible: ap.reversible ? 1 : 0, reason, status: 'pending', created: ap.created, expires: ap.expires, extra: ap.steps || ap.changes ? JSON.stringify({ steps: ap.steps, changes: ap.changes }) : null });
    this.audit.add(ctx.agentId ?? ctx.origin, 'ask', { id, preview: ctx.quiet ? '(private chat)' : ap.preview, reason, digest: dig }, { runId: ctx.runId, tool: a.tool });
    const status = await new Promise<ApprovalStatus>((resolve) => {
      const go = this.hold(ctx.runId);
      const end = (s: ApprovalStatus) => { go(); clearTimeout(timer); ctx.signal.removeEventListener('abort', stop); this.safety.signal.removeEventListener('abort', stop); this.waiting.delete(id); this.bus.emit({ type: 'approval.resolved', id, status: s }); resolve(s); };
      const close = (s: ApprovalStatus) => { this.db.prepare("update approvals set status=?, decided=? where id=? and status='pending'").run(s, Date.now(), id); end(s); };
      const stop = () => close('cancelled'); const timer = setTimeout(() => close('expired'), ttl);
      this.waiting.set(id, { done: end, expires: ap.expires, close });
      ctx.signal.addEventListener('abort', stop, { once: true }); this.safety.signal.addEventListener('abort', stop, { once: true });
      this.bus.emit({ type: 'approval.request', approval: ap });
    });
    // A private chat leaves its words behind only when the owner said yes to them.
    if (ctx.quiet && status !== 'approved') this.db.prepare("update approvals set preview='(private chat)', args='{}', extra=null where id=?").run(id);
    return { id, status };
  }

  /** ONLY for the owner's own answer: the paired page (core/routes.ts), or a real approval key the Windows helper saw. Never expose this to a tool or a model. */
  answer(id: string, dig: string, yes: boolean, via: 'click' | 'voice' | 'key', voiceAllowed: boolean): { ok: boolean; why?: string } {
    if (!this.db.open) return { ok: false, why: 'Jarvis is closing.' };
    this.sweep(); const r = this.db.prepare('select risk, kind, status from approvals where id=?').get(id) as { risk: number; kind: ActionKind; status: string } | undefined;
    if (!r) return { ok: false, why: 'There is no such question.' };
    if (yes && via === 'voice' && (!voiceAllowed || r.risk >= 3 || ALWAYS_ASK.has(r.kind))) return { ok: false, why: 'This one needs Allow or the approval key.' };
    const now = Date.now(), n = this.db.prepare("update approvals set status=?, decided=?, via=? where id=? and digest=? and status='pending' and expires>?").run(yes ? 'approved' : 'denied', now, via, id, dig, now).changes;
    if (n !== 1) return { ok: false, why: r.status === 'expired' ? 'This question ran out of time, so nothing was done. Ask Jarvis again.' : 'This question is no longer open.' };
    this.audit.add('owner', yes ? 'approved' : 'denied', { id, via }); this.waiting.get(id)?.done(yes ? 'approved' : 'denied'); return { ok: true };
  }
  /** In the order they were asked, as every page shows them. Not by the clock: that can be put back. */
  open(): Approval[] {
    if (!this.db.open) return []; // closed: a key or a helper that reports late finds no question
    this.sweep(); if (!this.waiting.size) return []; // nothing waits, so nothing is open
    return (this.db.prepare("select * from approvals where status='pending' order by rowid").all() as Record<string, unknown>[]).filter((r) => this.waiting.has(r.id as string)).map((r) => ({
      id: r.id, runId: r.run_id, agentId: r.agent_id ?? undefined, origin: r.origin, tool: r.tool, title: r.title, preview: r.preview, reason: r.reason, kind: r.kind, risk: r.risk, reversible: !!r.reversible, digest: r.digest, args: JSON.parse(r.args as string), created: r.created, expires: r.expires, status: r.status, ...(r.extra ? JSON.parse(r.extra as string) as object : {}) }) as Approval);
  }

  /* "Always allow": owner route only. Never works for risk 3 or for sending, buying, deleting, passwords, commands or unclear clicks. */
  private granted(a: GateAction): boolean { return a.risk === 2 && !ALWAYS_ASK.has(a.kind) && !!this.db.prepare('select 1 from grants where tool=? and (digest is null or digest=?) and expires>?').get(a.tool, digest(a.tool, a.args, a.binding), Date.now()); }
  grant(tool: string, exact: string | null, days = 30): string { const id = randomUUID(); this.db.prepare('insert into grants values(?,?,?,?,?)').run(id, tool, exact, Date.now() + Math.min(days, 90) * 864e5, Date.now()); this.audit.add('owner', 'grant', { id, tool, exact, days }); return id; }
  revoke(id: string): boolean { const ok = this.db.prepare('delete from grants where id=?').run(id).changes === 1; if (ok) this.audit.add('owner', 'revoke', { id }); return ok; }
  grants(): { id: string; tool: string; exact: boolean; expires: number }[] { return (this.db.prepare('select * from grants where expires>? order by created desc').all(Date.now()) as { id: string; tool: string; digest: string | null; expires: number }[]).map((g) => ({ id: g.id, tool: g.tool, exact: !!g.digest, expires: g.expires })); }
}
/** What parts get: everything except the owner's controls. */
export type GateApi = Pick<Gate, 'decide' | 'authorize' | 'execute' | 'pending'>;
