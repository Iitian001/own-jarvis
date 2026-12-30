import { randomUUID } from 'node:crypto';
import type * as z from 'zod';
import { BACKGROUND_ORIGINS, errorText, type Agent, type Block, type BrainEvent, type Budget, type CompleteResult, type GuidePlace, type Labels, type Mission, type MissionState, type RunHandle, type RunOrigin, type Spent, type StartMission, type SwarmService, type Tier, type ToolResult, type Usage } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import { kv } from '../core/db.ts';
import { wrapOutside } from '../core/runs.ts';
import { BudgetError, Meter, Slots } from './budget.ts';
import * as say from './prompts.ts';
import { buildReport, Findings, hasQuote, hostOf, isUrl, pageKey, Plan, readJson, Review, schemaOf, sortClaims, type Claim } from './research.ts';

type Setup = { by: 'owner' | 'model'; origin: RunOrigin; labels: Labels; width: number; /** paused because these providers were used up */ waitFor?: string[]; /** another way of working than research, see plug() */ kind?: string; data?: unknown };
type ScoutOut = { ok: boolean; summary: string; claims: Claim[]; problems: string[] };
type Live = { m: Mission; setup: Setup; root: RunHandle; meter: Meter; runs: Map<string, RunHandle>; claims: Claim[]; problems: string[]; title: string };
type Out<S extends z.ZodType> = z.output<S>;
type Evidence = { url?: string; tool: string; text: string };
export type LaunchOptions = StartMission & { by: Setup['by']; parent?: RunHandle; kind?: string; data?: unknown };
type Task = Plan['tasks'][number] & { /** other instructions than those of a scout */ how?: string; slug?: string; label?: string; input?: string };
type Look = { state?: Agent['state']; doing?: string; result?: string; error?: string; started?: number; ended?: number };
/** What another way of working gets: agents that are shown live, metered and stoppable, and steps that are not done twice after a break. */
export type Crew = {
  id: string; goal: string; data: unknown; conversationId?: string; signal: AbortSignal; root: RunHandle; msLeft(): number; tokensLeft(): number; toolsLeft(): number; most: number;
  agent(slug: string, name: string, task: string, parent?: string): string; set(id: string, x: Look): void; running(title?: string): void;
  ask<S extends z.ZodType>(id: string, o: { system: string; input: string; schema: S; tier: Tier; max: number; private?: boolean; ms?: number; /** shown to the model before the text */ images?: Block[]; /** exactly the model of this tier, also for pictures */ own?: boolean }): Promise<z.output<S>>;
  write(id: string, o: { system: string; input: string; tier: Tier; max: number; private?: boolean; ms?: number; onText?(d: string): void }): Promise<string>;
  once<T>(key: string, agentId: string, fn: () => Promise<T>): Promise<T>; readers: Swarm['readers'];
  scout(lead: string, t: Task, i: number, share: number, calls: number, keep: number): Promise<ScoutOut>; verify(id: string, claims: Claim[]): Promise<Claim[]>;
  /** What was found so far. When time or tokens run out, this much is still reported. */ found(claims: Claim[], problems: string[]): void;
  /** a ready-made guide for this goal, or '' */ guide(place: GuidePlace): string;
  report(o: { body?: string; left?: string[] }): void; done(o: { md: string; title: string; source: string; result?: string }): void;
};
export type Flow = (c: Crew) => Promise<void>;
/** The mission waits for the owner, or Jarvis closes: nothing is over. */
export const waits = (e: unknown, signal: AbortSignal): boolean => e instanceof Pause || (signal.aborted && errorText(signal.reason) === CLOSING);

/** Work that must wait for the owner: a usage limit, or an action that may already have happened. */
class Pause extends Error { unsure?: string; /** a usage limit is the reason */ full = false; constructor(message: string, unsure?: string) { super(message); this.name = 'Pause'; this.unsure = unsure; } }

const CLOSING = 'Jarvis is closing', NO_LABELS: Labels = { untrusted: false, private: false, urls: [], sites: [] };
/** Never given to an agent: tools that start more agents, change skills, or talk to the owner directly. */
export const NOT_FOR_AGENTS = new Set(['ask_council', 'project_status', 'build_project', 'change_project', 'look_at_project', 'open_project', 'start_project', 'undo_project', 'start_mission', 'stop_mission', 'continue_mission', 'mission_status', 'mission_report', 'make_skill', 'enable_skill', 'use_skill', 'find_tools', 'ask_owner', 'show_card', 'read_artifact', 'read_clipboard', 'tidy_downloads', 'sort_downloads']);
const today = (): string => new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const cut = (s: string, n: number): string => (s.length > n ? s.slice(0, n - 1) + '…' : s);
/** Re-read cached text costs about a tenth, so it counts as a tenth. */
const cost = (u: Usage): number => u.input - Math.min(u.cached ?? 0, u.input) * 0.9 + u.output;
const guess = (s: string): number => Math.ceil(s.length / 3.5);
const kindOf = (e: unknown): string => { const x = e as { kind?: unknown; error?: { kind?: unknown }; info?: { kind?: unknown } } | undefined; return String(x?.kind ?? x?.info?.kind ?? x?.error?.kind ?? ''); };
const isLimit = (e: unknown): boolean => /^(plan-limit|quota|rate-limit)$/.test(kindOf(e)) || /usage limit|rate.?limit|too many requests|\b429\b/i.test(errorText(e));
const cannotRetry = (e: unknown): boolean => /^(signed-out|auth|plan-limit|private-data|quota|blocked-address|model-not-found|aborted|budget)$/.test(kindOf(e)) || /not running|background/i.test(errorText(e));
const until = <T>(signal: AbortSignal, p: Promise<T>): Promise<T> => new Promise((ok, no) => { const out = () => no(signal.reason as Error); if (signal.aborted) { p.catch(() => {}); return out(); } signal.addEventListener('abort', out, { once: true }); p.then(ok, no).finally(() => signal.removeEventListener('abort', out)); });
const textOf = (r: ToolResult): string => r.content.map((b) => (b.type === 'text' ? b.text : '')).join('\n');
/** Agents that search at the same time. More of them only find the same pages again; a team that builds something may be larger. */ const SCOUTS = 8;

export class Swarm implements SwarmService {
  private c: ModuleContext; private live = new Map<string, Live>(); private slots: Slots; private late = new Map<string, NodeJS.Timeout>(); private agentOf = new Map<string, { missionId: string; id: string }>(); private waiting = new Map<string, string>();
  /** Set in tests to shorten waits. */ callTimeoutMs = 240_000; private flows = new Map<string, Flow>();
  /** Another way of working with the same agents, limits, Stop and Continue. */
  plug(kind: string, flow: Flow): void { this.flows.set(kind, flow); }
  constructor(c: ModuleContext) {
    this.c = c; this.slots = new Slots(() => {
      // A model on this laptop usually answers one request at a time.
      return c.services.tryGet('providers')?.together() ?? c.settings.get().limits.agentsAtOnce;
    });
    // A plan or credit that was used up answers again: missions that wait for it go on, or the owner hears that they can.
    const used = new Set<string>();
    c.onStop(c.bus.on('providers', (e) => { const back = e.providers.filter((p) => !p.limit && p.enabled && p.state !== 'signed-out' && used.has(p.id)); used.clear(); for (const p of e.providers) if (p.limit) { used.add(p.id); this.lately.set(p.id, Date.now()); } if (back.length) setImmediate(() => { try { this.wake(back); } catch (x) { c.log.warn('wake', x); } }); }));
    // What an agent is doing comes from its real tool calls, not from what it says.
    const call = new Map<string, string>();
    c.onStop(c.bus.on('tool.start', (e) => { if (!e.agentId || !this.agentOf.has(e.agentId)) return; call.set(e.callId, e.agentId); this.doing(e.agentId, /https?:\/\//.test(e.preview) ? `${e.title}: ${hostOf(e.preview.match(/https?:\/\/\S+/)![0])}` : cut(`${e.title}: ${e.preview.split('\n')[0]}`, 120)); this.emitAgent(e.agentId); }));
    c.onStop(c.bus.on('tool.progress', (e) => { const id = call.get(e.callId); if (id) this.doing(id, cut(e.note, 120)); }));
    c.onStop(c.bus.on('tool.end', (e) => { call.delete(e.callId); }));
    c.onStop(c.bus.on('approval.request', (e) => { const id = e.approval.agentId; if (id && this.agentOf.has(id)) { this.waiting.set(e.approval.id, id); this.agent(id, { state: 'waiting', doing: 'waiting for your OK' }); } }));
    c.onStop(c.bus.on('approval.resolved', (e) => { const id = this.waiting.get(e.id); if (id) { this.waiting.delete(e.id); if (this.agentRow(id)?.state === 'waiting') this.agent(id, { state: 'running', doing: 'working' }); } }));
    c.onStop(() => { for (const t of this.late.values()) clearTimeout(t); }); c.onStop(async () => { await Promise.race([Promise.allSettled([...this.going]), new Promise((ok) => setTimeout(ok, 1000))]); });
  }

  /* ---------- for the owner and other parts ---------- */
  start(o: StartMission): Promise<Mission> { return this.launch({ ...o, by: 'model' }); }

  /** Saves the mission and starts it. Returns at once; progress comes as events. */
  async launch(o: LaunchOptions): Promise<Mission> {
    const c = this.c, lim = c.settings.get().limits; c.safety.check();
    if (!c.services.tryGet('brain')) throw new Error('The thinking part of Jarvis is not running.');
    if (this.live.size >= 2) throw new Error('Two missions are already running. Stop one or wait.');
    if (this.dayLeft() < 5000) throw new BudgetError('day');
    const origin = o.parent?.origin ?? 'owner'; if (BACKGROUND_ORIGINS.has(origin) && !c.settings.get().background.enabled) throw new Error('Background work is off. The owner can turn it on in Settings.');
    const most = Math.max(6, lim.agentsAtOnce), width = o.width === undefined ? 0 : Math.min(SCOUTS, most, Math.max(3, Math.round(o.width))), b = o.budget ?? {}, top = (v: number | undefined, d: number, max: number) => Math.max(1, Math.min(Math.round(v ?? d), max));
    // A model may ask for less than the owner's limits, never for more.
    const budget: Budget = { tokens: top(b.tokens, lim.missionTokens, lim.missionTokens), toolCalls: top(b.toolCalls, 80, 200), wallMs: top(b.wallMs, lim.missionMinutes * 60_000, lim.missionMinutes * 60_000), agents: top(b.agents, most + 10, 32), depth: 1 };
    const spent: Spent = { tokens: 0, toolCalls: 0, agents: 0, startedAt: Date.now(), activeMs: 0 }, id = randomUUID(), goal = o.goal.trim(); if (goal.length < 3) throw new Error('The goal is empty.');
    const setup: Setup = { by: o.by, origin, labels: o.parent?.labels ?? NO_LABELS, width, ...(o.kind ? { kind: o.kind, data: o.data } : {}) };
    c.db.prepare('insert into missions(id,goal,finish_test,plan,budget,spent,state,conversation_id,created,deadline) values(?,?,?,?,?,?,?,?,?,?)').run(id, goal, o.finishTest ?? null, JSON.stringify(setup), JSON.stringify(budget), JSON.stringify(spent), 'planning', o.conversationId ?? o.parent?.conversationId ?? null, Date.now(), Date.now() + budget.wallMs);
    c.audit.add(o.by === 'owner' ? 'owner' : 'jarvis', 'mission.start', { id, goal, budget });
    this.go(id); return this.get(id)!;
  }

  /** Stops one agent, or the whole mission. Open model requests are aborted. */
  stop(id: string, agentId?: string): boolean {
    const l = this.live.get(id);
    if (!l) { if (agentId || !['needs-owner', 'planning', 'running'].includes(this.row(id)?.state as string)) return false; this.set(id, 'stopped', { error: 'Stopped by you.' }); return true; }
    this.c.audit.add('owner', 'mission.stop', { id, agentId });
    const a = agentId ? this.agentRow(agentId) : undefined; if (agentId && (!a || a.mission_id !== id)) return false;
    if (agentId && !agentId.endsWith(':lead') && !agentId.endsWith(':writer')) { const r = l.runs.get(agentId); if (!r) return false; r.stop('stopped by the owner'); return true; }
    l.root.stop('stopped by the owner'); return true;
  }

  /** Go on after a restart, a usage limit or an unsure action. Finished steps are not done again. */
  resume(id: string, unsure?: 'skip' | 'again'): Mission {
    const r = this.row(id); if (!r) throw new Error('There is no such mission.');
    if (this.live.has(id)) return this.get(id)!;
    if (r.state !== 'needs-owner') throw new Error('This mission is already over.');
    this.c.safety.check(); this.c.services.tryGet('providers')?.tryAgain();
    const open = this.c.db.prepare("select key from steps where mission_id=? and effect='outside' and state='started'").all(id) as { key: string }[];
    if (open.length && !unsure) throw new Error('One action may already have happened. Choose whether to skip it or do it again.');
    for (const s of open) { if (unsure === 'again') this.c.db.prepare('delete from steps where mission_id=? and key=?').run(id, s.key); else this.saveStep(id, s.key, 'I was closed during this action, and you told me to skip it. It may or may not have happened.'); }
    this.c.audit.add('owner', 'mission.resume', { id, unsure }); this.go(id); return this.get(id)!;
  }

  /** When each provider was last seen at its limit, and when a mission last went on at once. */
  private lately = new Map<string, number>(); private atOnce = new Map<string, number>();
  private wake(back: { id: string; label: string }[]): void {
    const c = this.c, rows = (c.db.prepare("select id, plan from missions where state='needs-owner' order by created").all() as { id: string; plan: string | null }[]).filter((r) => (JSON.parse(r.plan ?? '{}') as Setup).waitFor?.some((w) => back.some((b) => b.id === w))); let left = 0;
    for (const r of rows) { if (this.live.has(r.id)) continue; if (c.settings.get().background.enabled && !c.safety.state.halted && this.live.size < 2) { try { this.resume(r.id); continue; } catch (e) { c.log.warn('mission not resumed', e); } } left++; this.waitFor(r.id, undefined); }
    if (left) c.bus.emit({ type: 'notice', level: 'info', text: `${back.map((b) => b.label).join(' and ')} can be used again. ${left === 1 ? 'One mission is' : `${left} missions are`} waiting for you to press Continue.` });
  }
  private waitFor(id: string, ids: string[] | undefined): void { const s = JSON.parse(this.row(id)?.plan ?? '{}') as Setup; this.c.db.prepare('update missions set plan=? where id=?').run(JSON.stringify({ ...s, waitFor: ids }), id); }

  list(): Mission[] { return (this.c.db.prepare('select id from missions order by created desc limit 60').pluck().all() as string[]).map((id) => this.get(id)!); }
  get(id: string): Mission | undefined {
    const r = this.row(id); if (!r) return undefined; const rep = this.step(id, 'report') as { artifactId?: string } | undefined;
    const agents = (this.c.db.prepare('select * from agents where mission_id=? order by rowid').all(id) as AgentRow[]).map(toAgent), labels = this.live.get(id)?.root.labels ?? merge([(JSON.parse(r.plan ?? '{}') as Setup).labels ?? NO_LABELS, ...agents.map((a) => a.labels ?? NO_LABELS)]);
    const open = r.state === 'needs-owner' ? this.c.db.prepare("select key from steps where mission_id=? and effect='outside' and state='started'").get(id) as { key: string } | undefined : undefined;
    return { id, goal: r.goal, ...((k) => (k ? { kind: k } : {}))((JSON.parse(r.plan ?? '{}') as Setup).kind), finishTest: r.finish_test ?? undefined, state: r.state, budget: JSON.parse(r.budget) as Budget, spent: JSON.parse(r.spent) as Spent, created: r.created, ended: r.ended ?? undefined, agents, answer: r.answer ?? undefined, error: r.error ?? undefined, conversationId: r.conversation_id ?? undefined, reportId: rep?.artifactId, labels: { ...labels, urls: [] }, ...(open ? { unsure: (this.step(id, 'plan') as Plan | undefined)?.action ?? 'The last action' } : {}) };
  }

  /** After a start: missions that were cut off. They go on by themselves only when the owner allows background work. */
  recover(): void {
    const auto = this.c.settings.get().background.enabled && !this.c.safety.state.halted;
    for (const id of this.c.db.prepare("select id from missions where state in ('planning','running') order by created").pluck().all() as string[]) {
      if (this.live.has(id)) continue;
      const unsure = this.c.db.prepare("select 1 from steps where mission_id=? and effect='outside' and state='started'").get(id);
      this.c.db.prepare("update agents set state='queued', doing=null where mission_id=? and state in ('running','waiting','queued')").run(id);
      this.set(id, 'needs-owner', { error: unsure ? 'Jarvis was closed during an action. It may already have happened. Please check it first.' : 'Jarvis was closed while this was running. Press Continue to go on where it stopped.' });
      if (auto && !unsure && this.live.size < 2) { try { this.resume(id); } catch (e) { this.c.log.warn('mission not resumed', e); } }
    }
  }
  remove(id: string): boolean {
    if (this.live.has(id)) this.stop(id); const ok = this.c.db.prepare('delete from missions where id=?').run(id).changes === 1;
    if (ok) this.c.audit.add('owner', 'mission.delete', { id }); return ok;
  }
  get running(): number { return this.live.size; }

  /** The owner's one number decides how many helpers there can be; six are always allowed, they then take turns. */
  private get most(): number { return Math.max(6, this.c.settings.get().limits.agentsAtOnce); }

  /* ---------- one mission ---------- */
  private go(id: string): void {
    const r = this.row(id)!, setup = JSON.parse(r.plan ?? '{}') as Setup, budget = JSON.parse(r.budget) as Budget, spent = JSON.parse(r.spent) as Spent, c = this.c;
    const meter = new Meter(budget, spent, () => this.dayLeft(), (n) => { if (n) this.useDay(n); c.db.prepare('update missions set spent=? where id=?').run(JSON.stringify(spent), id); this.show(id); });
    const root = c.runs.create({ origin: setup.origin, title: cut(r.goal, 100), missionId: id, conversationId: r.conversation_id ?? undefined, ownerText: setup.by === 'owner' ? r.goal : undefined, maxToolCalls: budget.toolCalls, maxMs: Math.max(1, meter.msLeft) }); meter.waited = () => root.waitedMs ?? 0;
    // What earlier agents read still counts after a restart.
    root.mark(setup.labels); for (const a of c.db.prepare('select labels from agents where mission_id=? and labels is not null').pluck().all(id) as string[]) root.mark(JSON.parse(a) as Labels);
    const l: Live = { m: this.get(id)!, setup, root, meter, runs: new Map(), claims: [], problems: [], title: cut(r.goal, 80) }; this.live.set(id, l);
    const end = this.flow(l).then(() => this.over(l), (e: unknown) => this.over(l, e)).catch((e: unknown) => { c.log.error('mission', e); }).finally(() => { this.going.delete(end); }); this.going.add(end);
  }

  /** Missions that still have to write down how they ended. */ private going = new Set<Promise<void>>();
  private over(l: Live, e?: unknown): void {
    if (!this.c.db.open) return; // it ended too late: what was spent is known up to the last step, and the next start finds the mission
    const id = l.m.id, c = this.c, why = l.root.signal.aborted ? l.root.signal.reason as unknown : e; l.meter.tick();
    c.db.prepare('update missions set spent=? where id=?').run(JSON.stringify(l.meter.spent), id);
    const closing = errorText(why) === CLOSING, pause = e instanceof Pause ? e : undefined;
    const agents = (s: 'stopped' | 'queued' | 'failed') => { for (const a of c.db.prepare("select id from agents where mission_id=? and state in ('running','waiting','queued')").pluck().all(id) as string[]) this.agent(a, { state: s, doing: undefined, ...(s === 'queued' ? {} : { ended: Date.now() }) }); };
    const last = () => { for (const [a] of l.runs) this.agentOf.delete(a); this.agentOf.delete(`${id}:lead`); this.live.delete(id); };
    if (!e) { l.root.finish('done'); last(); this.show(id, true); return; }
    if (closing) { last(); return; } // stays 'running' in the database, so the next start finds it
    const stopped = !pause && l.root.signal.aborted && errorText(why) !== 'time is up';
    // Time or tokens ran out, but there is something to show: hand over what was checked, and say it is not complete.
    if (!pause && !stopped && l.claims.some((x) => x.found)) {
      const partial = e instanceof BudgetError ? e.message : errorText(why) === 'time is up' ? 'The time budget is used up.' : `Something went wrong: ${errorText(e)}`;
      try { const body = (this.step(id, 'draft-2') ?? this.step(id, 'draft')) as string | undefined; this.finish(l, { partial, body }); agents('stopped'); l.root.finish('done', 'partial'); last(); this.show(id, true); return; } catch (x) { c.log.error('partial report', x); }
    }
    agents(pause ? 'queued' : stopped ? 'stopped' : 'failed'); l.root.finish(pause || stopped ? 'stopped' : 'failed', errorText(why)); last();
    let again: { id: string; label: string }[] = [];
    if (pause && !pause.unsure) {
      const all = c.services.tryGet('providers')?.list() ?? [], used = all.filter((p) => p.limit).map((p) => p.id); if (used.length) this.waitFor(id, used);
      // The last helper got an answer after another one had met the limit: it is over already, and nobody will say so later. Once in ten minutes, so it cannot go round and round.
      else if (pause.full && Date.now() - (this.atOnce.get(id) ?? 0) > 600_000) { again = all.filter((p) => p.enabled && p.state !== 'signed-out' && Date.now() - (this.lately.get(p.id) ?? 0) < 600_000); if (again.length) { this.atOnce.set(id, Date.now()); this.waitFor(id, again.map((p) => p.id)); } }
    }
    this.set(id, pause ? 'needs-owner' : stopped ? 'stopped' : 'failed', { error: pause ? pause.message : stopped ? (c.safety.state.halted ? 'Stopped by the kill switch.' : 'Stopped by you.') : errorText(why) === 'time is up' ? 'The time budget is used up.' : errorText(e) });
    c.audit.add('jarvis', 'mission.end', { id, state: pause ? 'needs-owner' : stopped ? 'stopped' : 'failed', why: errorText(why) });
    if (!stopped) c.bus.emit({ type: 'notice', level: 'warn', text: `Mission "${cut(l.title, 60)}": ${pause ? pause.message : errorText(e)}` });
    if (again.length) setImmediate(() => { try { this.wake(again); } catch (x) { c.log.warn('wake', x); } });
  }

  private crew(l: Live): Crew {
    const id = l.m.id, { root, meter } = l;
    return { id, goal: l.m.goal, data: l.setup.data, conversationId: l.m.conversationId, signal: root.signal, root, most: this.most, msLeft: () => meter.msLeft, tokensLeft: () => meter.left, toolsLeft: () => meter.toolsLeft,
      agent: (slug, name, task, parent) => this.spawn(l, slug, name, task, parent ? 1 : 0, parent), set: (a, x) => this.agent(a, x), running: (title) => { if (title) l.title = cut(title, 100); this.set(id, 'running'); },
      ask: (a, o) => this.ask(l, a, o), write: async (a, o) => (await this.call(l, a, o)).text, once: (key, a, fn) => this.once(l, key, a, 'none', fn), readers: (r) => this.readers(r), scout: (lead, t, i, share, calls, keep) => this.scout(l, lead, t, i, share, calls, keep), verify: (a, claims) => this.verify(l, a, claims), guide: (place) => this.guide(l.m.goal, place),
      found: (claims, problems) => { l.claims = claims; l.problems = problems; }, report: (o) => this.finish(l, o), done: (o) => { l.title = cut(o.title, 100); this.deliver(l, o); } };
  }

  private async flow(l: Live): Promise<void> {
    const { m, root, meter } = l, id = m.id, c = this.c; this.set(id, 'planning', { error: null });
    if (l.setup.kind) { const own = this.flows.get(l.setup.kind); if (!own) throw new Error('The part of Jarvis for this work is not running.'); return own(this.crew(l)); }
    const lead = this.spawn(l, 'lead', 'Lead', m.goal, 0); this.agent(lead, { state: 'running', doing: 'making a plan' });
    const canWeb = this.readers('web'), canLocal = this.readers('laptop');
    if (!canWeb.length && !canLocal.length) throw new Error('No tools for looking things up are working right now, so I cannot do this.');

    const plan = await this.once(l, 'plan', lead, 'none', async () => {
      const acts = c.tools.info().filter((t) => t.available === true && t.risk !== 0 && !NOT_FOR_AGENTS.has(t.name)).map((t) => `${t.name}: ${t.title}`).slice(0, 120);
      const ask = `GOAL (from the owner):\n${m.goal}\n\n${m.finishTest ? `FINISH TEST: ${m.finishTest}\n\n` : ''}Number of tasks: ${l.setup.width ? l.setup.width : `as few as the goal needs, between 3 and ${Math.min(SCOUTS, this.most)}`}.\nReach that works now: ${[canWeb.length && 'web', canLocal.length && 'laptop'].filter(Boolean).join(', ')}.\nTools for an action:\n${acts.join('\n') || '(none)'}`;
      const p = await this.ask(l, lead, { system: say.planner(today()) + this.guide(m.goal, 'missions'), input: ask, schema: Plan, tier: 'smart', max: 2500 });
      const tasks = p.tasks.filter((t) => t.task.trim()).slice(0, Math.max(1, Math.min(SCOUTS, this.most, m.budget.agents - 4, l.setup.width || this.most))).map((t) => ({ ...t, name: cut(t.name.trim() || 'Scout', 40), reach: t.reach === 'laptop' ? (canLocal.length ? 'laptop' as const : 'web' as const) : (canWeb.length ? 'web' as const : 'laptop' as const) }));
      if (!tasks.length) throw new Error('I could not make a plan for this goal.');
      // Tools for the action are fixed now, before any outside text is read.
      return { ...p, tasks, action: p.action?.trim() || null, actionTools: p.action ? [...new Set(p.actionTools)].filter((t) => c.tools.usable(t) === true && !NOT_FOR_AGENTS.has(t)).slice(0, 8) : [] };
    });
    l.title = cut(plan.title || m.goal, 100); const finish = m.finishTest ?? plan.finish; this.set(id, 'running'); this.agent(lead, { doing: `${plan.tasks.length} scouts at work` });

    // Scouts: side by side, look-only, and each with its own share, so one cannot use up what the others need.
    const keep = meter.msLeft * 0.3, share = Math.floor((meter.left * 0.62) / plan.tasks.length), calls = Math.max(3, Math.floor((meter.toolsLeft * 0.8) / plan.tasks.length));
    // When a model is used up, scouts on another one still finish and save their work before the mission waits.
    const ends = await Promise.allSettled(plan.tasks.map((t, i) => this.scout(l, lead, t, i, share, calls, keep))); root.signal.throwIfAborted();
    const bad = ends.filter((x) => x.status === 'rejected').map((x) => x.reason as unknown); if (bad.length) throw bad.find((x) => x instanceof Pause) ?? bad[0];
    const outs = ends.map((x) => (x as PromiseFulfilledResult<ScoutOut>).value);
    outs.forEach((o, i) => { l.claims.push(...o.claims); l.problems.push(...o.problems.map((p) => `${plan.tasks[i]!.name}: ${p}`)); });
    if (!outs.some((o) => o.ok)) throw new Error(`No scout came back with anything. ${outs[0]?.problems[0] ?? ''}`.trim());

    // Checker, first half: open the pages of quotes the scout did not have in front of it.
    this.agent(lead, { doing: 'waiting for the checker' }); const check = this.spawn(l, 'checker', 'Checker', 'Check every quote against its page, then look for mistakes in the text.', 1, lead);
    l.claims = await this.once(l, 'verify', check, 'none', () => this.verify(l, check, l.claims)); const sorted = sortClaims(l.claims);
    let body: string | undefined, left: string[] = [];
    if (sorted.confirmed.length) {
      const facts = wrapOutside(sorted.confirmed.map((x) => `[${x.n}] ${x.text}${x.date ? ` (source date: ${x.date})` : ''}\n    quote: "${cut(x.quote, 400)}"`).join('\n'), 'confirmed facts from scouts'), notes = wrapOutside(outs.map((o, i) => `${plan.tasks[i]!.name}: ${cut(o.summary, 900)}${o.problems.length ? `\n  Problems: ${o.problems.join('; ')}` : ''}`).join('\n'), 'scout summaries, not checked');
      const brief = `GOAL (from the owner):\n${m.goal}\n\nFINISH TEST: ${finish}\n\nCONFIRMED FACTS:\n${facts}\n\nSUMMARIES (for context only):\n${notes}`;
      const pen = this.spawn(l, 'writer', 'Writer', 'Write the answer from the confirmed facts only.', 1, lead); this.agent(lead, { doing: 'waiting for the writer' });
      body = await this.once(l, 'draft', pen, 'none', () => this.write(l, pen, brief));
      for (let round = 1; round <= 2; round++) {
        const r = await this.once(l, `review-${round}`, check, 'none', async () => { this.agent(check, { state: 'running', doing: 'checking the text' }); return this.ask(l, check, { system: say.checker, input: `GOAL: ${m.goal}\nFINISH TEST: ${finish}\n\nCONFIRMED FACTS:\n${facts}\n\nTEXT TO CHECK:\n${wrapOutside(body!, 'draft')}`, schema: Review, tier: 'smart', max: 1500 }); });
        left = r.ok ? [] : r.problems.filter((p) => p.trim()).slice(0, 8); if (!left.length || round === 2) break;
        const old: string = body!; body = await this.once(l, 'draft-2', pen, 'none', () => this.write(l, pen, `${brief}\n\nYOUR DRAFT:\n${old}\n\nThe checker found problems. Fix them and give the whole text again:\n${wrapOutside(left.map((p) => `- ${p}`).join('\n'), 'checker')}`));
      }
      this.agent(pen, { state: 'done', doing: undefined, ended: Date.now(), result: `${(body ?? '').split(/\s+/).length} words` });
    }
    this.agent(check, { state: 'done', doing: undefined, ended: Date.now(), result: `${sorted.confirmed.length} facts confirmed, ${sorted.open.length} not. ${left.length ? `${left.length} open points.` : 'No open points in the text.'}` });

    let did: string | undefined;
    if (plan.action) {
      if (!plan.actionTools.length) l.problems.push(`I have no working tool for this part: ${plan.action}`);
      else { const report = buildReport({ title: l.title, body, sorted, problems: left, when: new Date() }); did = await this.act(l, lead, plan.action, plan.actionTools, report); }
    }
    this.finish(l, { body, left, did });
  }

  /** Writes the report, saves it, and tells the owner. No model involved. */
  private finish(l: Live, o: { body?: string; left?: string[]; did?: string; partial?: string }): void {
    const sorted = sortClaims(l.claims), md = buildReport({ title: l.title, body: o.body, sorted, problems: [...(o.left ?? []), ...l.problems], done: o.did, partial: o.partial, when: new Date() });
    this.deliver(l, { md, title: l.title, source: `${sorted.sources.length} sources, checked by Jarvis`, result: `Report ready: ${sorted.sources.length} sources`, log: { sources: sorted.sources.length, open: sorted.open.length, partial: o.partial } });
  }
  private deliver(l: Live, o: { md: string; title: string; source: string; result?: string; log?: object }): void {
    const id = l.m.id, lab = l.root.labels, { md } = o;
    const a = this.c.artifacts.save({ name: `${l.title.replace(/[^\p{L}\p{M}\p{N} -]+/gu, '').trim().slice(0, 60) || 'report'}.md`, mime: 'text/plain', data: md, runId: l.root.id, untrusted: lab.untrusted, private: lab.private });
    this.c.db.prepare("insert into steps(id,mission_id,key,effect,state,out) values(?,?,'report','none','done',?) on conflict(mission_id,key) do update set state='done', out=excluded.out").run(randomUUID(), id, JSON.stringify({ artifactId: a.id }));
    this.agent(`${id}:lead`, { state: 'done', doing: undefined, ended: Date.now(), result: o.result ?? 'Ready.' });
    this.set(id, 'done', { answer: md, error: null }); this.c.audit.add('jarvis', 'mission.end', { id, state: 'done', spent: l.meter.spent, ...o.log });
    this.c.bus.emit({ type: 'card', conversationId: l.m.conversationId, card: { id: `mission-${id}`, kind: 'mission', title: l.title, text: cut(md.replace(/^# .*\n+/, ''), 1200), data: { missionId: id, reportId: a.id }, source: o.source } });
  }

  private async scout(l: Live, lead: string, t: Task, i: number, share: number, calls: number, /** time that must be left for the checker and the writer */ keep: number): Promise<ScoutOut> {
    const key = t.slug ?? `scout-${i + 1}`, id = this.spawn(l, key, t.label ?? `Scout ${i + 1}: ${t.name}`, t.task, 1, lead), c = this.c;
    const old = this.step(l.m.id, key) as ScoutOut | undefined; if (old) return old;
    const tools = this.readers(t.reach), run = c.runs.create({ origin: 'agent', title: t.name, parent: l.root, missionId: l.m.id, agentId: id, tools, maxToolCalls: calls }); l.runs.set(id, run);
    const none = (why: string): ScoutOut => ({ ok: false, summary: '', claims: [], problems: [why] }), end = (s: 'done' | 'failed' | 'stopped', x: { result?: string; error?: string }) => { this.agent(id, { state: s, doing: undefined, ended: Date.now(), labels: run.labels, ...x }); run.finish(s, x.error); };
    try {
      if (!tools.length) { end('failed', { error: 'No tools for this work right now.' }); return none('no tools for this work right now'); }
      const out = await this.once(l, key, id, 'none', () => this.slots.run(run.signal, async (): Promise<ScoutOut> => {
        const seen: Evidence[] = [], room = l.meter.reserve(share, Math.min(share, 2000)); let timeUp = false, f: Findings | undefined, bad = '';
        let timer: NodeJS.Timeout | undefined; const look = () => { const left = l.meter.msLeft - keep; if (left <= 0) { timeUp = true; run.stop('time is up'); } else timer = setTimeout(look, Math.max(left, 100)).unref(); }; look(); // the mission's clock stands still while the owner is asked
        try {
          this.agent(id, { state: 'running', doing: 'starting', started: Date.now() });
          for (let go = 1; go <= 2; go++) {
            try {
              const r = await this.work(l, id, run, room, seen, { instructions: t.how ?? say.scout(today(), t.reach), input: t.input ?? `TASK: ${t.task}`, tier: 'fast', maxSteps: 14, schema: schemaOf(Findings), private: t.reach === 'laptop' });
              if (r.status === 'failed') throw Object.assign(new Error(r.error ?? 'The model stopped with an error.'), { kind: r.kind });
              f = readJson(Findings, r.text); bad = r.status === 'done' ? 'its answer was not in the right form' : 'it ran out of budget'; if (!f && r.text.trim()) seen.push({ tool: 'own notes', text: r.text }); break;
            } catch (e) { if (run.signal.aborted) break; if (isLimit(e)) throw this.limit(e); if (go === 2 || cannotRetry(e)) throw this.gone(e); await until(run.signal, new Promise((r) => setTimeout(r, 1200))); }
          }
        } finally { clearTimeout(timer); room.close(); }
        l.root.signal.throwIfAborted();
        if (run.signal.aborted && !timeUp && !/budget/.test(errorText(run.signal.reason))) return { ok: false, summary: '', claims: [], problems: ['stopped by you'] };
        // Out of time, tokens or shape: use what it already read instead of throwing it away.
        if (!f && seen.length) { this.agent(id, { doing: 'saving what it found' }); f = await this.ask(l, id, { system: say.salvage, input: `TASK: ${t.task}\n\nNOTES:\n${seen.slice(-6).map((s) => wrapOutside(cut(s.text, 7000), s.url ?? s.tool)).join('\n')}`, schema: Findings, tier: 'fast', max: 1800, private: run.labels.private }).catch((e: unknown) => { if (l.root.signal.aborted || e instanceof Pause) throw e; return undefined; }); if (f) f.problems.push(timeUp ? 'ran out of time, so this may be incomplete' : `${bad || 'ran out of budget'}, so this may be incomplete`); }
        if (!f) return none(timeUp ? 'ran out of time' : bad || 'found nothing');
        // Code, not the model, says whether a quote was really in what the scout read.
        const claims = f.claims.slice(0, 10).map((x): Claim => { const web = isUrl(x.source), k = web ? pageKey(x.source) : undefined; const found = seen.some((s) => s.tool !== 'own notes' && (web ? !!s.url && pageKey(s.url) === k : true) && hasQuote(s.text, x.quote)); return { ...x, scout: t.name, web, ...(found ? { found } : { why: web ? 'the quote was not on the page the scout read' : 'the quote was not in what the scout read' }) }; });
        return { ok: true, summary: f.summary, claims, problems: f.problems.slice(0, 5) };
      }));
      if (out.ok) end('done', { result: `${out.summary}\n\n${out.claims.length} facts, ${out.claims.filter((x) => x.found).length} confirmed so far.` });
      else end(out.problems[0] === 'stopped by you' ? 'stopped' : 'failed', { error: cut(out.problems[0] ?? 'found nothing', 300) });
      return out;
    } catch (e) {
      if (l.root.signal.aborted) { run.finish('stopped'); throw l.root.signal.reason as Error; }
      if (e instanceof Pause) { this.agent(id, { state: 'queued', doing: 'waits for the model', labels: run.labels }); run.finish('stopped', e.message); throw e; }
      const own = run.signal.aborted, why = own ? 'stopped by you' : errorText(e); end(own ? 'stopped' : 'failed', { error: cut(why, 300) });
      const out = none(cut(why, 300)); if (own) this.saveStep(l.m.id, key, out, id); return out; // other failures are tried again after a Continue
    }
  }

  /** Opens pages for quotes that are not proven yet. Only addresses somebody really saw, and never with a question to the owner. */
  private async verify(l: Live, id: string, claims: Claim[]): Promise<Claim[]> {
    this.agent(id, { state: 'running', doing: 'checking quotes', started: Date.now() }); const page = 'read_page', out = claims.map((x) => ({ ...x }));
    const known = new Set(l.root.labels.urls.map(pageKey)), todo = new Map<string, Claim[]>();
    for (const x of out) { if (x.found || !x.web) continue; const k = pageKey(x.source); if (!k || !known.has(k)) { x.why = 'this address did not come from any page or search'; continue; } todo.set(k, [...(todo.get(k) ?? []), x]); }
    if (!todo.size || this.c.tools.usable(page) !== true || this.c.tools.get(page)?.risk !== 0) return out;
    const run = this.c.runs.create({ origin: 'agent', title: 'Checker', parent: l.root, missionId: l.m.id, agentId: id, tools: [page], maxToolCalls: Math.min(12, Math.max(1, l.meter.toolsLeft)) }); l.runs.set(id, run);
    try {
      await Promise.all([...todo.values()].slice(0, 12).map(async (xs) => {
        l.meter.tool(); const url = xs[0]!.source.trim(), r = await run.exec({ callId: randomUUID(), name: page, input: { url } }); if (!r.ok) { for (const x of xs) x.why = 'the page did not open for the checker'; return; }
        const t = this.whole(r, run); for (const x of xs) { if (hasQuote(t, x.quote)) { x.found = true; delete x.why; } else x.why = 'the quote is not on the page'; }
      })); l.root.signal.throwIfAborted(); this.agent(id, { labels: run.labels }); return out;
    } finally { run.finish('done'); l.runs.delete(id); }
  }

  /** A ready-made guide that fits the goal, only text: tools, limits and the gate stay as they are. */
  private guide(goal: string, place: GuidePlace): string { return this.c.services.tryGet('skills')?.guide(goal, place) ?? ''; }
  private async write(l: Live, id: string, input: string): Promise<string> {
    this.agent(id, { state: 'running', doing: 'writing', started: Date.now() }); let n = 0;
    const r = await this.call(l, id, { system: say.writer + this.guide(l.m.goal, 'missions'), input, tier: 'smart', max: 4000, onText: (d) => { n += d.length; this.doing(id, `writing, ${Math.round(n / 6)} words`); } });
    if (!r.text.trim()) throw new Error('The writer gave an empty answer.'); return r.text.trim();
  }

  /** The one agent that may change something. Its tools were fixed in the plan, every action passes the gate, and outside text is already marked. */
  private async act(l: Live, lead: string, what: string, tools: string[], report: string): Promise<string> {
    const id = this.spawn(l, 'hands', 'Hands', what, 1, lead), old = this.step(l.m.id, 'action'); if (typeof old === 'string') return old;
    const run = this.c.runs.create({ origin: 'agent', title: 'Hands', parent: l.root, missionId: l.m.id, agentId: id, tools, maxToolCalls: Math.min(12, Math.max(1, l.meter.toolsLeft)) }); l.runs.set(id, run); this.agent(lead, { doing: 'waiting for the action' });
    try {
      const text = await this.once(l, 'action', id, 'outside', async () => {
        this.agent(id, { state: 'running', doing: 'starting', started: Date.now() }); const room = l.meter.reserve(20_000 + 2 * guess(report), 3000), seen: Evidence[] = [];
        try { const r = await this.work(l, id, run, room, seen, { instructions: say.hands(today()), input: `INSTRUCTION: ${what}\n\nTHE REPORT:\n${wrapOutside(report, 'report made from outside sources')}`, tier: 'smart', maxSteps: 10 }); if (r.status === 'done') return r.text.trim() || 'Finished.'; return `This part did not finish: ${r.error ?? r.status}. ${r.text}`.trim(); } finally { room.close(); }
      });
      this.agent(id, { state: 'done', doing: undefined, ended: Date.now(), labels: run.labels, result: text }); run.finish('done'); return text;
    } catch (e) { run.finish('failed', errorText(e)); this.agent(id, { state: 'failed', ended: Date.now(), error: cut(errorText(e), 300) }); if (l.root.signal.aborted) throw e; const t = `This part failed: ${errorText(e)}`; this.saveStep(l.m.id, 'action', t, id); return t; }
  }

  /* ---------- model calls, all metered and all stoppable ---------- */
  /** Full tool loop for one agent. Records what its tools really returned. */
  private async work(l: Live, id: string, run: RunHandle, room: ReturnType<Meter['reserve']>, seen: Evidence[], o: { instructions: string; input: string; tier: Tier; maxSteps: number; schema?: object; private?: boolean }) {
    const calls = new Map<string, { name: string; input: unknown }>(); let failed: unknown, base = room.used, step = guess(o.instructions + o.input);
    const add = (n: number) => { step += n; room.seen(base + step); this.tokens(l, id, room.used); if (room.used > room.size * 1.25) run.stop('token budget'); };
    const onEvent = (e: BrainEvent) => {
      if (e.type === 'text' || e.type === 'reasoning') add(e.delta.length / 3.5);
      else if (e.type === 'usage') { base = Math.max(base + cost(e.usage), 0); step = 0; room.seen(base); this.tokens(l, id, room.used); if (room.used > room.size * 1.25) run.stop('token budget'); }
      else if (e.type === 'tool-call') { calls.set(e.call.callId, e.call); l.meter.tool(); }
      else if (e.type === 'tool-result') { const x = calls.get(e.callId); if (x && e.result.ok) seen.push({ tool: x.name, url: typeof (x.input as { url?: unknown })?.url === 'string' ? (x.input as { url: string }).url : undefined, text: this.whole(e.result, run) }); this.doing(id, 'thinking'); }
      else if (e.type === 'model') this.model(id, e.label);
      else if (e.type === 'switched') this.doing(id, `goes on with ${e.to}`);
      else if (e.type === 'end') failed = e.error;
    };
    const r = await until(run.signal, this.c.services.get('brain').agent({ run, instructions: o.instructions, input: [{ type: 'text', text: o.input }], tier: o.tier, maxSteps: o.maxSteps, maxTokens: room.size, outputSchema: o.schema, private: o.private, onEvent }));
    room.seen(cost(r.usage)); this.tokens(l, id, room.used); return { ...r, kind: kindOf(failed) || undefined };
  }
  /** One call without tools. One retry; a usage limit pauses the whole mission. */
  private async call(l: Live, id: string, o: { system: string; input: string; schema?: object; tier: Tier; max: number; private?: boolean; /** for long answers */ ms?: number; images?: Block[]; own?: boolean; onText?(d: string): void }): Promise<CompleteResult> {
    const signal = l.root.signal, input: string | Block[] = o.images?.length ? [...o.images, { type: 'text', text: o.input }] : o.input;
    for (let go = 1; ; go++) {
      const room = l.meter.reserve(guess(o.system + o.input) + o.max, guess(o.system + o.input) + 400), start = this.agentRow(id)?.tokens ?? 0; let est = guess(o.system + o.input);
      try {
        const limit = AbortSignal.any([signal, AbortSignal.timeout(o.ms ?? this.callTimeoutMs)]);
        const r = await this.slots.run(limit, () => until(limit, this.c.services.get('brain').complete({ system: o.system, input, tier: o.tier, own: o.own, schema: o.schema, maxTokens: o.max, signal: limit, helper: true, private: o.private ?? l.root.labels.private, background: BACKGROUND_ORIGINS.has(l.setup.origin) || undefined, onText: (d) => { est += d.length / 3.5; room.seen(est); this.tokens(l, id, start + room.used); o.onText?.(d); } })));
        const u = cost(r.usage); room.close(u > 0 ? u : est); this.tokens(l, id, start + room.used); const who = this.c.services.tryGet('providers')?.list().find((p) => p.id === r.providerId)?.label; if (who) this.model(id, who); return r;
      } catch (e) {
        room.close(est); signal.throwIfAborted(); if (isLimit(e)) throw this.limit(e); if (go >= 2 || cannotRetry(e)) throw this.gone(e); await until(signal, new Promise((r) => setTimeout(r, 1200)));
      }
    }
  }
  private async ask<S extends z.ZodType>(l: Live, id: string, o: { system: string; input: string; schema: S; tier: Tier; max: number; private?: boolean; ms?: number; images?: Block[]; own?: boolean }): Promise<Out<S>> {
    const schema = schemaOf(o.schema); let r = await this.call(l, id, { ...o, schema }), v = readJson(o.schema, r.text, r.json); if (v) return v as Out<S>;
    r = await this.call(l, id, { ...o, schema, input: `${o.input}\n\nYour last answer could not be read. Answer with one JSON object that fits this schema and nothing else:\n${JSON.stringify(schema)}` }); v = readJson(o.schema, r.text, r.json);
    if (!v) throw new Error('The model did not give an answer in the right form.'); return v as Out<S>;
  }
  private limit(e: unknown): Pause { return Object.assign(new Pause(/^(plan-limit|quota)$/.test(kindOf(e)) && /limit|credit/i.test(errorText(e)) ? `${errorText(e)} This mission goes on where it stopped when you press Continue.` : `The model's usage limit is reached (${cut(errorText(e), 140)}). Continue when it is available again.`), { full: true }); }
  /** No connection is no reason to throw a mission away: what is done is saved, and it goes on from there. */
  private gone(e: unknown): unknown { return kindOf(e) === 'network' ? new Pause(`The model could not be reached (${cut(errorText(e), 200)}). This mission goes on where it stopped when you press Continue.`) : e; }
  /** Complete text of a tool result, also when the model got a shortened one. */
  private whole(r: ToolResult, run: RunHandle): string {
    const t = textOf(r), id = t.match(/Use read_artifact with id "([\w-]{8,40})"/)?.[1], a = id ? this.c.artifacts.info(id) : undefined;
    return a && a.runId === run.id ? (this.c.artifacts.read(a.id)?.toString('utf8') ?? t) : t;
  }

  /** Look-only tools. "web" agents get nothing that reads the owner's things; "laptop" agents get nothing that sends data out. */
  readers(reach: 'web' | 'laptop'): string[] {
    return this.c.tools.names().filter((n) => { const t = this.c.tools.get(n)!; const f = t.flow ?? {}; if (NOT_FOR_AGENTS.has(n) || t.risk !== 0 || t.kind !== 'read' || f.persists || this.c.tools.usable(n) !== true) return false; return reach === 'web' ? !f.readsPrivate && !!f.egress : !!f.readsPrivate && !f.egress; });
  }

  /* ---------- saved state ---------- */
  /** Runs a step once. After a crash, finished steps are read back; a cut-off action that reached outside waits for the owner. */
  private async once<T>(l: Live, key: string, agentId: string, effect: 'none' | 'outside', fn: () => Promise<T>): Promise<T> {
    l.root.signal.throwIfAborted(); const q = this.c.db.prepare('select state, effect, out from steps where mission_id=? and key=?').get(l.m.id, key) as { state: string; effect: string; out: string | null } | undefined;
    if (q?.state === 'done') return JSON.parse(q.out ?? 'null') as T;
    if (q?.state === 'started' && q.effect === 'outside') throw new Pause('An action may already have happened. Please check it first.');
    this.c.db.prepare("insert into steps(id,mission_id,agent_id,key,effect,state) values(?,?,?,?,?,'started') on conflict(mission_id,key) do update set state='started'").run(randomUUID(), l.m.id, agentId, key, effect);
    const out = await fn(); this.saveStep(l.m.id, key, out, agentId); return out;
  }
  private saveStep(id: string, key: string, out: unknown, agentId?: string): void { this.c.db.prepare("insert into steps(id,mission_id,agent_id,key,effect,state,out) values(?,?,?,?,'none','done',?) on conflict(mission_id,key) do update set state='done', out=excluded.out").run(randomUUID(), id, agentId ?? null, key, JSON.stringify(out ?? null)); }
  private step(id: string, key: string): unknown { const s = this.c.db.prepare("select out from steps where mission_id=? and key=? and state='done'").pluck().get(id, key) as string | undefined; return s ? JSON.parse(s) as unknown : undefined; }

  private spawn(l: Live, slug: string, name: string, task: string, depth: number, parent?: string): string {
    const id = `${l.m.id}:${slug}`; this.agentOf.set(id, { missionId: l.m.id, id });
    if (!this.agentRow(id)) { l.meter.agent(depth); this.c.db.prepare("insert into agents(id,mission_id,parent_id,name,task,state) values(?,?,?,?,?,'queued')").run(id, l.m.id, parent ?? null, name, task); this.c.audit.add(parent ?? 'jarvis', 'agent.start', { id, name, task }, { runId: l.root.id }); this.emitAgent(id); }
    return id;
  }
  private agentRow(id: string): AgentRow | undefined { return this.c.db.prepare('select * from agents where id=?').get(id) as AgentRow | undefined; }
  private agent(id: string, x: Partial<Pick<Agent, 'state' | 'doing' | 'result' | 'error' | 'labels' | 'started' | 'ended'>>): void {
    const r = this.agentRow(id); if (!r) return; const has = (k: string) => k in x;
    this.c.db.prepare('update agents set state=?, doing=?, result=?, error=?, labels=?, started=?, ended=? where id=?').run(x.state ?? r.state, has('doing') ? x.doing ?? null : r.doing, x.result ?? r.result, x.error ?? (x.state === 'running' || x.state === 'done' ? null : r.error), x.labels ? JSON.stringify({ ...x.labels, urls: x.labels.urls.slice(0, 800) }) : r.labels, r.started ?? x.started ?? null, x.ended ?? (x.state === 'running' ? null : r.ended), id); this.emitAgent(id);
  }
  private emitAgent(id: string): void { const t = this.late.get(id); if (t) { clearTimeout(t); this.late.delete(id); } const r = this.agentRow(id); if (r) this.c.bus.emit({ type: 'agent', agent: toAgent(r) }); }
  /** Many small changes become at most four events a second. */
  private soon(key: string, fn: () => void): void { if (this.late.has(key)) return; const t = setTimeout(() => { this.late.delete(key); try { fn(); } catch { /* closed */ } }, 250); t.unref(); this.late.set(key, t); }
  private model(id: string, label: string): void { if (this.agentRow(id)?.model === label) return; this.c.db.prepare('update agents set model=? where id=?').run(label, id); this.soon(id, () => this.emitAgent(id)); }
  private doing(id: string, note: string): void { this.c.db.prepare("update agents set doing=? where id=? and state in ('running','waiting','queued')").run(note, id); this.soon(id, () => this.emitAgent(id)); }
  private tokens(_l: Live, id: string, n: number): void { this.c.db.prepare('update agents set tokens=max(tokens,?) where id=?').run(Math.round(n), id); this.soon(id, () => this.emitAgent(id)); }

  private row(id: string): MissionRow | undefined { return this.c.db.prepare('select * from missions where id=?').get(id) as MissionRow | undefined; }
  private set(id: string, state: MissionState, x: { answer?: string; error?: string | null } = {}): void {
    const over = ['done', 'failed', 'stopped'].includes(state), r = this.row(id); if (!r) return;
    this.c.db.prepare('update missions set state=?, answer=?, error=?, ended=? where id=?').run(state, x.answer ?? r.answer, x.error === undefined ? r.error : x.error, over ? Date.now() : null, id); this.show(id, true);
  }
  private show(id: string, now = false): void { const f = () => { const m = this.get(id); if (m) this.c.bus.emit({ type: 'mission', mission: m }); }; if (now) { clearTimeout(this.late.get(id)); this.late.delete(id); f(); } else this.soon(id, f); }

  private day(): { day: string; used: number } { const d = new Date(), day = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; try { const v = JSON.parse(kv.get(this.c.db, 'swarm.day') ?? '') as { day: string; used: number }; if (v.day === day) return v; } catch { /* first use */ } return { day, used: 0 }; }
  private useDay(n: number): void { const d = this.day(); kv.set(this.c.db, 'swarm.day', JSON.stringify({ day: d.day, used: d.used + n })); }
  dayLeft(): number { return Math.max(0, this.c.settings.get().limits.missionTokensPerDay - this.day().used); }
}

type MissionRow = { id: string; goal: string; finish_test: string | null; plan: string | null; budget: string; spent: string; state: MissionState; answer: string | null; error: string | null; conversation_id: string | null; created: number; ended: number | null };
type AgentRow = { id: string; mission_id: string; parent_id: string | null; name: string; task: string; state: Agent['state']; doing: string | null; tokens: number; labels: string | null; result: string | null; error: string | null; started: number | null; ended: number | null; model: string | null };
const toAgent = (r: AgentRow): Agent => ({ id: r.id, missionId: r.mission_id, parentId: r.parent_id ?? undefined, name: r.name, task: r.task, state: r.state, doing: r.doing ?? undefined, tokens: r.tokens, model: r.model ?? undefined, labels: r.labels ? { ...(JSON.parse(r.labels) as Labels), urls: [] } : undefined, result: r.result ?? undefined, error: r.error ?? undefined, started: r.started ?? undefined, ended: r.ended ?? undefined });
const merge = (ls: Labels[]): Labels => ({ untrusted: ls.some((l) => l.untrusted), private: ls.some((l) => l.private), urls: [], sites: [...new Set(ls.flatMap((l) => l.sites))] });
