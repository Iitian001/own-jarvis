/** The list of model providers: saved settings, keys, who answers for which job, and what went wrong last time. */
import { randomUUID } from 'node:crypto';
import type { BrainError, Effort, ProviderDraft, ProviderInfo, ProviderKind, ProviderModels, ProviderTest, Usage } from '../../shared/index.ts';
import { kv } from '../core/db.ts';
import type { ModuleContext } from '../core/module.ts';
import { BrainFailure, fromBody, toBrainError, WireError } from './errors.ts';
import { baseText, networkOf, Origin, parseBase, type NetClass } from './net.ts';
import { lowestEffort, parseEfforts } from './effort.ts';
import { quirkIn, step, type Quirk, type StepEvent, type StepRequest, type Wire, type WireKind } from './wire.ts';

export const PLAN = 'chatgpt';
export type Role = 'chat' | 'quick' | 'build' | 'fast' | 'vision' | 'swarm';
export type ModelInfo = { id: string; label: string; context?: number; vision?: boolean; efforts?: Effort[] };
type Extra = { net?: NetClass; models?: ModelInfo[]; lastTest?: { at: number; ok: boolean; tools?: boolean; vision?: boolean; message: string } };
type Row = { id: string; label: string; kind: ProviderKind; base_url: string | null; models: string; enabled: number; ord: number; state: string; note: string | null; created: number; extra: string };
export type Route = { provider: string; label: string; model: string; by: string; plan: boolean; local: boolean; context?: number; efforts?: Effort[] };
export type Options = { planBase?: string; /** ms without a word from the model */ idleMs?: number; /** tests only */ now?: () => number };
/** A used-up plan or credit. `owner` and `helper`: from when on each may knock again. `probe`: one helper is knocking right now, the others wait for what it hears. */
type Limit = { since: number; seen: number; owner: number; helper: number; error: BrainError; probe?: { over: Promise<void>; end(): void } };
const MIN = 60_000, OWNER_AGAIN = 10 * MIN, HELPER_AGAIN = 30 * MIN, SLOW = 2 * MIN, ENDED = 'chatgpt.ended';
const used = (k: BrainError['kind']): k is 'plan-limit' | 'quota' => k === 'plan-limit' || k === 'quota';

const DEFAULT_BASE: Partial<Record<ProviderKind, string>> = { 'openai-responses': 'https://api.openai.com/v1', anthropic: 'https://api.anthropic.com/v1', google: 'https://generativelanguage.googleapis.com/v1beta/openai' };
const WIRE: Record<ProviderKind, WireKind> = { 'chatgpt-plan': 'responses', 'openai-responses': 'responses', 'openai-chat': 'chat', google: 'chat', anthropic: 'anthropic' };
const SMALL = /luna|mini|nano|flash|haiku|instant|small|lite|fast|\b[1-9]b\b/i, BIG = /\bsol\b|opus|sonnet|large|pro\b|grok|deepseek|maverick/i, NOT_CHAT = /embed|whisper|tts|image|dall|moderation|rerank|realtime|audio|transcri|guard|sora|veo|imagen/i;

/** First guesses from the provider's own list. The owner can change them. */
export function guessModels(list: ModelInfo[]): ProviderModels {
  const ok = list.map((m) => m.id).filter((m) => !NOT_CHAT.test(m)); const smart = ok.find((m) => BIG.test(m) && !SMALL.test(m)) ?? ok.find((m) => !SMALL.test(m)) ?? ok[0]; const quick = ok.find((m) => /\bterra\b/i.test(m)), build = ok.find((m) => /\bastra\b/i.test(m)); return { smart, fast: ok.find((m) => SMALL.test(m)) ?? smart, ...(quick ? { quick } : {}), ...(build ? { build } : {}) };
}

export class Providers {
  private c: ModuleContext; private o: Options; private origins = new Map<string, Origin>(); private quirks = new Map<string, Set<Quirk>>();
  private cool = new Map<string, { until: number; error: BrainError }>(); private limits = new Map<string, Limit>();
  private busy = new Map<string, number>(); private slow = new Map<string, number>(); private line: { x: Route; go(): void }[] = []; private helping = new Map<string, number>(); private now: () => number; private on = false;
  constructor(c: ModuleContext, o: Options = {}) {
    this.c = c; this.o = o; this.now = o.now ?? Date.now;
    c.db.prepare("insert into providers(id,label,kind,enabled,ord,state,created) values(?,?,?,1,0,'untested',?) on conflict(id) do nothing").run(PLAN, 'ChatGPT plan', 'chatgpt-plan', Date.now());
  }
  private rows(): Row[] { return this.c.db.prepare('select * from providers order by ord, created').all() as Row[]; }
  private row(id: string): Row { const r = this.c.db.prepare('select * from providers where id=?').get(id) as Row | undefined; if (!r) throw new Error('That provider is gone.'); return r; }
  private extra(r: Row): Extra { return JSON.parse(r.extra) as Extra; }
  private patch(id: string, p: Partial<Row>): void { const k = Object.keys(p); this.c.db.prepare(`update providers set ${k.map((x) => `${x}=@${x}`).join(', ')} where id=@id`).run({ ...p, id }); }
  private key(r: Row): string | undefined { return r.base_url ? this.c.secrets.get(`provider:${r.id}`, new URL(r.base_url).origin) : undefined; }
  private signedIn(): boolean { return !!this.c.services.tryGet('auth')?.status().signedIn; }
  redact = (s: string): string => this.c.secrets.redact(s);

  info(r: Row): ProviderInfo {
    const plan = r.kind === 'chatgpt-plan', on = plan && this.signedIn(), cooled = this.cool.get(r.id), limit = this.limits.get(r.id), stuck = limit?.error.message ?? (cooled && cooled.until > this.now() ? cooled.error.message : undefined), x = this.extra(r);
    return { id: r.id, label: r.label, kind: r.kind, ...(r.base_url ? { baseUrl: r.base_url } : {}), hasKey: plan ? on : this.c.secrets.has(`provider:${r.id}`), enabled: !!r.enabled, order: r.ord, models: JSON.parse(r.models) as ProviderModels,
      ...(x.models?.length ? { available: x.models.map((m) => ({ id: m.id, label: m.label })) } : {}), state: plan && !on ? 'signed-out' : stuck ? 'error' : (r.state as ProviderInfo['state']), ...(stuck ?? r.note ? { note: stuck ?? r.note! } : {}),
      ...(limit && used(limit.error.kind) ? { limit: { kind: limit.error.kind, since: limit.since, ...(limit.error.link ? { link: limit.error.link } : {}) } } : {}), ...(this.seesPrivate(r.id) ? { seesPrivate: true } : {}) };
  }
  list(): ProviderInfo[] { return this.rows().map((r) => this.info(r)); }
  changed(): void {
    this.c.bus.emit({ type: 'providers', providers: this.list() }); const ready = this.ready();
    this.c.health.set({ part: 'providers', label: 'Models', status: ready ? 'ok' : 'needs-setup', detail: `${ready ? this.chain('chat').map((x) => `${x.label} (${x.model})`).join(', then ') : 'No model is connected yet.'} ${this.lastTestLine()}`.trim(), ...(ready ? {} : { fix: 'Sign in with ChatGPT, or add a provider in Settings.' }) });
  }
  ready(): boolean { return this.chain('chat').length > 0; }
  /** Last Test of any enabled provider, without names or keys. */
  lastTestLine(): string {
    const tests = this.rows().filter((r) => r.enabled).map((r) => this.extra(r).lastTest).filter((t): t is NonNullable<Extra['lastTest']> => !!t).sort((a, b) => b.at - a.at);
    const t = tests[0]; if (!t) return 'Last Test: not run yet. Open Settings, Accounts, and press Test.';
    const when = new Date(t.at).toISOString().slice(0, 16).replace('T', ' ');
    const bits = [t.ok ? 'talking passed' : 'talking failed', t.tools === true ? 'tools passed' : t.tools === false ? 'tools failed' : '', t.vision === true ? 'pictures passed' : t.vision === false ? 'pictures failed' : ''].filter(Boolean);
    return `Last Test ${when} UTC: ${bits.join(', ')}.`;
  }

  /* ---------- who may see private things ---------- */
  /** The first one in the owner's list. When the ChatGPT sign-in only ran out, it keeps its place, so nothing private moves on by itself. */
  private first(): string | undefined { for (const r of this.rows()) { if (!r.enabled) continue; if (r.kind !== 'chatgpt-plan' || this.signedIn() || kv.get(this.c.db, ENDED) === '1') return r.id; } return undefined; }
  seesPrivate(id: string): boolean { return id === this.first() || this.c.settings.get().brain.privateProviders.includes(id); }
  /** `ended`: the sign-in ran out by itself. Signing out by hand gives the place to the next one. */
  signIn(on: boolean, ended = false): void { if (on || ended || this.on) kv.set(this.c.db, ENDED, !on && ended ? '1' : '0'); this.on = on; }

  async add(d: ProviderDraft): Promise<ProviderInfo> {
    if (d.kind === 'chatgpt-plan') throw new Error('The ChatGPT plan is already in the list. Sign in there.');
    const typed = d.baseUrl?.trim() || DEFAULT_BASE[d.kind]; if (!typed) throw new Error('This kind needs an address.');
    const u = this.base(typed, d.kind), net = await networkOf(u), id = randomUUID().slice(0, 8), top = (this.c.db.prepare('select max(ord) from providers').pluck().get() as number | null) ?? 0;
    this.c.db.prepare('insert into providers(id,label,kind,base_url,models,enabled,ord,created,extra,note) values(?,?,?,?,?,?,?,?,?,?)').run(id, d.label.trim() || u.hostname, d.kind, baseText(u), JSON.stringify(d.models ?? {}), d.enabled === false ? 0 : 1, d.order ?? top + 10, Date.now(), JSON.stringify({ net }), this.warnings(u, net));
    if (d.key?.trim()) this.c.secrets.set(`provider:${id}`, d.key.trim(), u.origin);
    this.c.audit.add('owner', 'provider added', { id, kind: d.kind, address: u.origin }); this.changed(); return this.info(this.row(id));
  }
  private base(typed: string, kind: ProviderKind): URL { const u = parseBase(typed); if (kind === 'google' && /\/v1(beta)?$/.test(u.pathname)) u.pathname += '/openai'; if (kind !== 'google' && u.pathname === '/') u.pathname = '/v1'; return u; }
  private warnings(u: URL, net: NetClass): string | null { return net === 'lan' && u.protocol === 'http:' ? 'This is a device on your network. What you say travels there without encryption.' : null; }
  async update(id: string, d: Partial<ProviderDraft>): Promise<ProviderInfo> {
    const r = this.row(id), p: Partial<Row> = {}, plan = r.kind === 'chatgpt-plan';
    if (d.label !== undefined && d.label.trim()) p.label = d.label.trim(); if (d.enabled !== undefined) p.enabled = d.enabled ? 1 : 0; if (d.order !== undefined) { const least = this.c.db.prepare('select min(ord) from providers where id<>?').pluck().get(id) as number | null; p.ord = d.order === 0 && least !== null && least <= 0 ? least - 1 : d.order; } // 0 = really the first
    if (d.models) p.models = JSON.stringify(Object.fromEntries(Object.entries({ ...(JSON.parse(r.models) as ProviderModels), ...d.models }).filter(([, v]) => v)));
    if (!plan && d.kind && d.kind !== r.kind && d.kind !== 'chatgpt-plan') { p.kind = d.kind; p.state = 'untested'; }
    let origin = r.base_url ? new URL(r.base_url).origin : '';
    if (!plan && d.baseUrl?.trim()) {
      const u = this.base(d.baseUrl, p.kind ?? r.kind);
      if (baseText(u) !== r.base_url) { const net = await networkOf(u); Object.assign(p, { base_url: baseText(u), state: 'untested', note: this.warnings(u, net), extra: JSON.stringify({ net }) }); if (u.origin !== origin && !d.key) this.c.secrets.delete(`provider:${id}`); origin = u.origin; } // a key belongs to one address
    }
    if (Object.keys(p).length) this.patch(id, p); if (!plan && d.key?.trim()) { this.c.secrets.set(`provider:${id}`, d.key.trim(), origin); this.patch(id, { state: 'untested' }); }
    const had = this.limits.get(id); this.forget(id, true); if (had && !d.key && !p.base_url) this.limits.set(id, had); // a new name does not fill up the plan again
    this.changed(); return this.info(this.row(id));
  }
  remove(id: string): boolean { if (id === PLAN) throw new Error('Sign out of ChatGPT instead, or switch it off.'); this.forget(id, true); this.c.secrets.delete(`provider:${id}`); const ok = this.c.db.prepare('delete from providers where id=?').run(id).changes === 1; if (ok) this.c.audit.add('owner', 'provider removed', { id }); this.changed(); return ok; }
  private forget(id: string, close = false): void { this.limits.get(id)?.probe?.end(); this.limits.delete(id); if (close) { this.origins.get(id)?.close(); this.origins.delete(id); } for (const k of [...this.quirks.keys(), ...this.cool.keys()]) if (k === id || k.startsWith(id + '/')) { this.quirks.delete(k); this.cool.delete(k); } }
  forgive(): void { this.forget(PLAN); }
  /** Signed in, but the list of models never arrived: then there is nobody to ask, and that is not the same as "not signed in". */
  private listless(): boolean { return this.rows().some((r) => r.id === PLAN && !!r.enabled && !Object.keys(JSON.parse(r.models) as object).length) && this.signedIn(); }
  /** Who answers. Gets the list of models first when it is still missing. */
  async chainFor(role: Role, signal: AbortSignal): Promise<Route[]> {
    const now = this.chain(role); if (now.length || !this.listless()) return now;
    try { await this.models(PLAN, AbortSignal.any([signal, AbortSignal.timeout(15_000)])); this.changed(); } catch (e) { this.nolist = toBrainError(e, { id: PLAN, label: 'ChatGPT plan', plan: true }, this.redact, signal.aborted); } return this.chain(role);
  }
  private nolist?: BrainError;
  /** Why nobody can answer. */
  nobody(): BrainError { return this.listless() ? { kind: 'network', message: `You are signed in with ChatGPT, but its list of models did not arrive. ${this.nolist?.message ?? 'Check the internet connection.'}`, providerId: PLAN } : { kind: 'signed-out', message: 'No model is connected yet. Sign in with ChatGPT in Settings, or add another provider there.', providerId: '' }; }
  /** After signing in: forget old trouble and read which models this account has. */
  async planReady(): Promise<void> { this.forgive(); this.changed(); if (!this.signedIn()) return; try { await this.models(PLAN); } catch (e) { this.c.log.warn('model list', toBrainError(e, { id: PLAN, label: 'ChatGPT plan', plan: true }, this.redact).message); } this.changed(); }

  /* ---------- talking to one provider ---------- */
  private wire(id: string): Wire {
    const r = this.row(id), plan = r.kind === 'chatgpt-plan', x = this.extra(r); let origin = this.origins.get(id);
    if (!origin) { const u = new URL(plan ? (this.o.planBase ?? 'https://api.openai.com/v1') : r.base_url!); this.origins.set(id, (origin = new Origin(u, plan ? (/^127\./.test(u.hostname) ? 'loopback' : 'public') : (x.net ?? 'public')))); }
    const headers = async (force: boolean, signal: AbortSignal): Promise<Record<string, string>> => {
      if (plan) { try { return { authorization: `Bearer ${await this.c.services.get('auth').accessToken(signal, force)}` }; } catch (e) { signal.throwIfAborted(); const x = e as { again?: boolean; message: string }; throw new BrainFailure({ kind: x.again ? 'signed-out' : 'network', message: x.message, providerId: id }); } }
      const key = this.key(r); if (r.kind === 'anthropic') return { 'anthropic-version': '2023-06-01', ...(key ? { 'x-api-key': key } : {}) }; return key ? { authorization: `Bearer ${key}` } : {};
    };
    return { kind: WIRE[r.kind], plan, origin, headers, ...(plan ? { firstMs: this.o.idleMs ?? 25_000 /* a started answer is told at once, also when the model thinks long */ } : {}), idleMs: this.o.idleMs ?? (x.net === 'loopback' || x.net === 'lan' ? 600_000 : 120_000) };
  }
  async models(id: string, signal: AbortSignal = AbortSignal.timeout(15_000)): Promise<ModelInfo[]> {
    const r = this.row(id), w = this.wire(id); const get = async (p: string) => { let res = await w.origin.request(p, { headers: await w.headers(false, signal), signal }); if (res.status === 401 && w.plan) { res.body.resume(); res = await w.origin.request(p, { headers: await w.headers(true, signal), signal }); } const t = await res.text(8_000_000); if (res.status !== 200 || !/^\s*[[{]/.test(t)) throw fromBody(res.status, t, res.headers['retry-after']); return JSON.parse(t) as unknown; };
    if (/(^|\.)openrouter\.ai$/.test(w.origin.base.hostname)) await get('/key'); // its model list is public, so it proves nothing about the key
    const j = (await get(r.kind === 'anthropic' ? '/models?limit=1000' : '/models')) as Record<string, unknown> | unknown[]; type M = Record<string, any>;
    const arr = (w.plan ? (((j as M).models ?? []) as M[]).filter((m) => m.visibility === 'list') : Array.isArray(j) ? j : ((j as M).data ?? (j as M).models ?? [])) as M[];
    const out = arr.map((m): ModelInfo => ({ id: String(m.slug ?? m.id ?? m.name).replace(/^models\//, ''), label: String(m.display_name ?? m.name ?? m.id ?? m.slug), context: m.max_input_tokens ?? m.context_length ?? m.context_window ?? m.max_context_length, vision: m.architecture?.input_modalities?.includes('image') ?? m.capabilities?.image_input?.supported, efforts: parseEfforts(m) })).filter((m) => m.id !== 'undefined').slice(0, 1000);
    const had = JSON.parse(r.models) as ProviderModels, ids = new Set(out.map((m) => m.id)), guess = guessModels(out); // a model the plan no longer has is replaced; the owner's own typing elsewhere is kept
    const next = { ...had, smart: had.smart && (!w.plan || ids.has(had.smart)) ? had.smart : guess.smart, fast: had.fast && (!w.plan || ids.has(had.fast)) ? had.fast : guess.fast }; for (const k of ['quick', 'build'] as const) if (w.plan && next[k] && !ids.has(next[k]!)) delete next[k];
    this.patch(id, { models: JSON.stringify(next), extra: JSON.stringify({ ...this.extra(r), models: out }) }); return out;
  }

  /** Who answers, best first. One entry when fallback is off. */
  chain(role: Role): Route[] {
    const out: Route[] = [];
    for (const r of this.rows()) {
      if (!r.enabled || (r.kind === 'chatgpt-plan' && !this.signedIn())) continue; const m = JSON.parse(r.models) as ProviderModels, x = this.extra(r);
      const plan = r.kind === 'chatgpt-plan', own = plan ? { ...guessModels(x.models ?? []), ...m } : m; // the plan's list is known, so a sign-in from before has them too
      const model = role === 'chat' ? (m.smart ?? m.fast) : role === 'quick' ? (own.quick ?? m.smart ?? m.fast) : role === 'build' ? (own.build ?? m.smart ?? m.fast) : role === 'fast' ? (m.fast ?? m.smart) : role === 'vision' ? (m.vision ?? m.smart ?? m.fast) : (m.swarm ?? m.fast ?? m.smart); if (!model) continue;
      const info = x.models?.find((y) => y.id === model); out.push({ provider: r.id, label: r.label, model, by: `${r.id}/${model}`, plan: r.kind === 'chatgpt-plan', local: x.net === 'loopback' || x.net === 'lan', context: info?.context, efforts: info?.efforts });
    }
    const now = this.now(), cold = (y: Route) => (this.trouble(y)?.until ?? 0) > now || (this.limits.get(y.provider)?.owner ?? 0) > now; if (!this.c.settings.get().brain.fallback) return out.slice(0, 1); out.sort((a, b) => Number(cold(a)) - Number(cold(b))); // the ones that just failed go last, but are still there
    return out;
  }
  private trouble(x: Route) { const a = this.cool.get(x.provider), b = this.cool.get(x.by); return a && b ? (a.until > b.until ? a : b) : (a ?? b); }
  /** While the plan or credit is used up, helpers and background work do not try. Now and then ONE of them looks whether it works again; the others wait for that. */
  async closed(x: Route, signal: AbortSignal): Promise<BrainError | undefined> {
    for (;;) {
      const l = this.limits.get(x.provider); if (!l) return undefined; signal.throwIfAborted();
      if (l.probe) { await Promise.race([l.probe.over, new Promise<void>((ok) => signal.addEventListener('abort', () => ok(), { once: true }))]); continue; }
      if (this.now() < l.helper) return l.error;
      let end!: () => void; const over = new Promise<void>((ok) => { end = ok; }), probe = { over, end: () => { if (l.probe === probe) l.probe = undefined; end(); } }; l.probe = probe; return undefined;
    }
  }
  /** The helper that looked is done, whatever came out of it. */
  looked(x: Route): void { this.limits.get(x.provider)?.probe?.end(); }
  tryAgain(): void { for (const l of this.limits.values()) l.helper = 0; }
  time(): number { return this.now(); }
  isLimited(id: string): boolean { return this.limits.has(id); }
  /** OpenAI's hosted search exists on the plan and on OpenAI's own address. */
  searchChain(): Route[] { return this.chain('fast').filter((x) => x.plan || (this.row(x.provider).kind === 'openai-responses' && new URL(this.row(x.provider).base_url!).hostname === 'api.openai.com')).filter((x) => !this.limits.has(x.provider)).filter((x) => !this.quirks.get(x.by)?.has('no-search')); }

  /** Lowest reasoning effort this live model accepts. Spoken turns use this. Without a model there is nothing to ask; the turn then says that none is connected. */
  spokenEffort(x: Route | undefined): Effort { return lowestEffort(x?.efforts, x && this.quirks.get(x.by)); }
  error(e: unknown, x: Route, aborted = false): BrainError { return toBrainError(e, { id: x.provider, label: x.label, plan: x.plan }, this.redact, aborted); }
  /** It said nothing at all a few seconds ago, so for this wish it was already waited for. */
  silent(x: Route): boolean { const c = this.cool.get(x.provider); return !!c?.error.silent && c.until - this.now() > 25_000; }
  failed(x: Route, e: BrainError): void {
    if (['aborted', 'bad-request', 'context-too-long', 'unsupported', 'unknown', 'budget'].includes(e.kind)) return;
    if (used(e.kind)) {
      const now = this.now(), old = this.limits.get(x.provider), wait = e.kind === 'quota' ? Math.min(e.retryAfterMs ?? OWNER_AGAIN, HELPER_AGAIN) : HELPER_AGAIN;
      this.limits.set(x.provider, { since: old?.since ?? now, seen: now, owner: now + Math.min(wait, OWNER_AGAIN), helper: now + wait, error: e }); old?.probe?.end();
      if (x.plan) this.c.services.tryGet('auth')?.trouble(e.message); return this.changed();
    }
    const whole = ['auth', 'signed-out', 'network', 'blocked-address'].includes(e.kind), ms = e.retryAfterMs ?? (e.kind === 'auth' ? OWNER_AGAIN : 30_000);
    this.cool.set(whole ? x.provider : x.by, { until: this.now() + Math.min(ms, 3600_000), error: e }); if (x.plan && e.kind === 'auth') this.c.services.tryGet('auth')?.trouble(e.message);
    if (e.kind === 'rate-limit' || e.kind === 'overloaded') { this.slow.set(x.provider, this.now() + SLOW); setTimeout(() => this.seat(), SLOW + 50).unref(); } this.changed();
  }
  /** `asked`: when the request was sent. An answer to a question from before the limit says nothing about now. */
  worked(x: Route, asked = Infinity): void {
    const l = this.limits.get(x.provider), over = !!l && asked >= l.seen; if (over) { this.limits.delete(x.provider); l.probe?.end(); }
    if (x.plan && (!l || over)) this.c.services.tryGet('auth')?.trouble(undefined); const had = this.cool.delete(x.provider), had2 = this.cool.delete(x.by); const r = this.row(x.provider); if (r.state !== 'ready') this.patch(r.id, { state: 'ready' }); if (had || had2 || over || r.state !== 'ready') this.changed();
  }

  /** Helper agents share a few places per provider, so they never crowd out the owner's own question. */
  async slot(x: Route, signal: AbortSignal): Promise<() => void> {
    signal.throwIfAborted();
    await new Promise<void>((ok, no) => { const me = { x, go: () => { signal.removeEventListener('abort', stop); ok(); } }, stop = () => { this.line.splice(this.line.indexOf(me), 1); no(signal.reason as Error); }; signal.addEventListener('abort', stop, { once: true }); this.line.push(me); this.seat(); });
    let gone = false; return () => { if (gone) return; gone = true; this.busy.set(x.provider, this.busy.get(x.provider)! - 1); this.seat(); };
  }
  /** Gives free places to those who wait, in order. Also called when the owner changes the number. */
  seat(): void {
    let total = [...this.busy.values()].reduce((a, n) => a + n, 0);
    for (const w of [...this.line]) { if (total >= this.atOnce) return; const n = this.busy.get(w.x.provider) ?? 0; if (n >= this.cap(w.x)) continue; this.line.splice(this.line.indexOf(w), 1); this.busy.set(w.x.provider, n + 1); total++; w.go(); }
  }
  private get atOnce(): number { return this.c.settings.get().limits.agentsAtOnce; }
  /** A model on this laptop or network answers one at a time. Two minutes after "too many requests" a provider gets half. */
  private cap(x: Route): number { return x.local ? 1 : (this.slow.get(x.provider) ?? 0) > this.now() ? Math.max(1, this.atOnce >> 1) : this.atOnce; }

  /** Helpers side by side: the provider with the most room comes first. The rest of the order stays the way out when it fails. */
  spread(chain: Route[]): Route[] {
    if (!this.c.settings.get().brain.spreadAgents) return chain; const now = this.now(), open = (x: Route) => !this.limits.has(x.provider) && (this.trouble(x)?.until ?? 0) <= now, load = (x: Route) => (this.helping.get(x.provider) ?? 0) / this.cap(x);
    return [...chain.filter(open).sort((a, b) => load(a) - load(b)), ...chain.filter((x) => !open(x))];
  }
  /** Counts a helper on a provider, from its first to its last step there. */
  join(x: Route): () => void { const add = (n: number) => this.helping.set(x.provider, (this.helping.get(x.provider) ?? 0) + n); add(1); let gone = false; return () => { if (!gone) { gone = true; add(-1); } }; }
  together(): number { const all = this.chain('swarm'), pool = this.c.settings.get().brain.spreadAgents ? all : all.slice(0, 1); return pool.length ? Math.min(this.atOnce, pool.reduce((n, x) => n + (x.local ? 1 : this.atOnce), 0)) : this.atOnce; }

  /** One step. Learns by itself which optional fields a server refuses, and leaves them out from then on. */
  async *step(x: Route, r: Omit<StepRequest, 'model' | 'without'>): AsyncGenerator<StepEvent> {
    let q = this.quirks.get(x.by); if (!q) this.quirks.set(x.by, (q = new Set()));
    for (let i = 0; ; i++) {
      let sent: Record<string, unknown> = {}, started = false;
      try { for await (const e of step(this.wire(x.provider), { ...r, model: x.model, without: q }, x.by, (b) => { sent = b; })) { started = true; yield e; } return; }
      catch (e) { const found = !started && i < 5 && e instanceof WireError && !(e.status === 404 && /model/i.test(e.code + e.message)) ? quirkIn(e, sent, q) : undefined; if (!found) throw e; q.add(found); this.c.log.info(`${x.label}: leaving out "${found}"`); }
    }
  }
  /** Opens the connection before the question is finished. Uses no plan allowance: it only reads the model list. */
  warm(): void {
    const x = this.chain('fast')[0]; if (!x) return; try { const w = this.wire(x.provider); if (Date.now() - w.origin.lastUsed < 25_000) return; w.origin.lastUsed = Date.now(); const s = AbortSignal.timeout(8000); void w.headers(false, s).then((h) => w.origin.request('/models', { headers: h, signal: s })).then((r) => r.body.resume(), () => {}); } catch { /* the real request will say what is wrong */ }
  }
  count(x: Route, u: Usage): void {
    const day = new Date().toLocaleDateString('sv'); this.c.db.prepare('insert into usage(day,provider,model,calls,tokens_in,tokens_out) values(?,?,?,1,?,?) on conflict(day,provider,model) do update set calls=calls+1, tokens_in=tokens_in+excluded.tokens_in, tokens_out=tokens_out+excluded.tokens_out').run(day, x.provider, x.model, u.input, u.output);
    const t = this.c.db.prepare('select tokens_in i, tokens_out o from usage where day=? and provider=? and model=?').get(day, x.provider, x.model) as { i: number; o: number }; this.c.bus.emit({ type: 'usage', providerId: x.provider, model: x.model, usage: u, today: { input: t.i, output: t.o } });
  }
  usage(): { providerId: string; model: string; today: Usage }[] { return (this.c.db.prepare('select * from usage where day=? order by tokens_in desc').all(new Date().toLocaleDateString('sv')) as { provider: string; model: string; tokens_in: number; tokens_out: number }[]).map((u) => ({ providerId: u.provider, model: u.model, today: { input: u.tokens_in, output: u.tokens_out } })); }

  /** Real requests: model list, one word, one tool call, one picture. */
  async test(id: string, signal: AbortSignal): Promise<ProviderTest> {
    const r = this.row(id), label = r.label, plan = r.kind === 'chatgpt-plan', steps: NonNullable<ProviderTest['steps']> = [], t0 = performance.now(); this.forget(id); let first: BrainError | undefined, found: ModelInfo[] = [];
    if (plan && !this.signedIn()) { const message = 'Sign in with ChatGPT first.'; this.saveTest(id, { at: Date.now(), ok: false, message }); this.changed(); return { ok: false, message }; }
    const s = AbortSignal.any([signal, AbortSignal.timeout(120_000)]);
    const go = async (name: (typeof steps)[number]['step'], f: () => Promise<string>) => { const t = performance.now(); try { const detail = await f(); steps.push({ step: name, ok: true, ms: Math.round(performance.now() - t), detail }); return true; } catch (e) { const b = toBrainError(e, { id, label, plan }, this.redact, signal.aborted); if (name === 'chat') first = b; steps.push({ step: name, ok: false, ms: Math.round(performance.now() - t), detail: b.message }); return false; } };
    await go('list', async () => { found = await this.models(id, s); return `${found.length} models`; });
    const m = JSON.parse(this.row(id).models) as ProviderModels, model = m.smart ?? m.fast;
    const route = (mod: string): Route => ({ provider: id, label, model: mod, by: `${id}/${mod}`, plan, local: false });
    const ask = async (mod: string, text: string, more: Partial<StepRequest> = {}, image?: string) => { let out = ''; let calls: unknown[] = []; for await (const e of this.step(route(mod), { instructions: 'Answer in one or two words.', msgs: [{ role: 'user', parts: [{ type: 'text', text }, ...(image ? [{ type: 'image' as const, mediaType: 'image/png', data: image }] : [])] }], tools: [], effort: 'low', signal: s, ...more })) { if (e.t === 'text') out += e.d; if (e.t === 'done') { calls = e.calls; this.count(route(mod), e.usage); } } return { out: out.trim(), calls }; };
    if (!model) { const why = steps[0]!.ok ? 'It answers, but has no model list. Type the name of a model.' : steps[0]!.detail; this.patch(id, { state: 'error', note: why }); this.saveTest(id, { at: Date.now(), ok: false, message: why }); this.changed(); return { ok: false, message: why, steps, ms: Math.round(performance.now() - t0) }; }
    const chat = await go('chat', async () => { const a = await ask(model, 'Say the word: ready'); if (!a.out) throw new Error('It answered with nothing.'); return a.out.slice(0, 60); });
    if (chat) await Promise.all([
      go('tools', async () => { const a = await ask(model, 'Use the tool to look up the weather in Paris.', { instructions: 'Use the tool.', tools: [{ name: 'weather', description: 'Look up the weather in a city.', inputSchema: { type: 'object', properties: { city: { type: 'string' } }, required: ['city'], additionalProperties: false } }] }); if (!a.calls.length) throw new Error('It answered without using the tool, so it can only talk.'); return 'It can use tools.'; }),
      go('vision', async () => { const a = await ask(m.vision ?? model, 'Which colour fills this picture?', {}, RED); if (!/\bred\b|rouge|rot\b|rojo/i.test(a.out)) throw new Error('It cannot see pictures.'); return 'It can see pictures.'; }),
    ]);
    const weak = steps.filter((x) => !x.ok && x.step !== 'list').map((x) => x.detail), names = found.map((x) => x.id); steps.sort((a, b) => ORDER.indexOf(a.step) - ORDER.indexOf(b.step));
    const u = r.base_url ? new URL(r.base_url) : undefined, small = chat && u?.port === '11434' ? ' Ollama reads only about 4,000 tokens unless you raise OLLAMA_CONTEXT_LENGTH; Jarvis needs at least 16,000.' : '';
    const message = !chat ? (first?.message ?? 'It did not work.') : weak.length ? `${model} works for talking. ${weak.join(' ')}${small}` : `${model} works, with tools and pictures.${small}`;
    this.patch(id, { state: chat ? 'ready' : 'error', note: !chat || weak.length || small ? message : this.warnings(u ?? new URL('https://x'), this.extra(r).net ?? 'public') });
    this.saveTest(id, { at: Date.now(), ok: chat, tools: steps.find((x) => x.step === 'tools')?.ok, vision: steps.find((x) => x.step === 'vision')?.ok, message });
    if (chat && plan) this.c.services.tryGet('auth')?.trouble(undefined); if (first && plan) this.failed(route(model), first); this.changed();
    return { ok: chat, message, ms: Math.round(performance.now() - t0), models: names, steps };
  }
  private saveTest(id: string, lastTest: NonNullable<Extra['lastTest']>): void { this.patch(id, { extra: JSON.stringify({ ...this.extra(this.row(id)), lastTest }) }); }
  close(): void { for (const o of this.origins.values()) o.close(); }
}
const ORDER = ['list', 'chat', 'tools', 'vision'];
/** A 64 x 64 red square, for the Test button. */
const RED = 'iVBORw0KGgoAAAANSUhEUgAAAEAAAABACAIAAAAlC+aJAAAAT0lEQVR42u3PQQkAAAgEsAtx/ZMZxgi+hcEKLNO+FgEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQGBywKqxUDxqh7TUQAAAABJRU5ErkJggg==';
