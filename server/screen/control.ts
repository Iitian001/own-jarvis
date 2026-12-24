/** The one way to the mouse, the keyboard and Jarvis's browser: fact -> review -> gate -> act. Nothing outside this file calls a driver's emit(). */
import { ALWAYS_ASK, type GateAction, type Lane, type Look, type RunHandle, type ScreenState, type ScreenStatus } from '../../shared/index.ts';
import { normalUrl } from '../core/gate.ts';
import type { ModuleContext, ServiceMap } from '../core/module.ts';
import type { HandsApi, Msg } from './hands.ts';
import { Desktop } from './desktop.ts';
import { BLOCKED, BROWSERS, describe, gateAction, host, norm, review, type Policy } from './review.ts';
import { Moved, OwnerMoved, Refused, Replan, sleep, Stopped, type By, type Driver, type Found, type Step, type Who } from './types.ts';

export type BrowserLane = Driver & { close(): Promise<void>; readonly open: boolean };
type Task = { run: RunHandle; label: string; ctl: AbortController };
const REST = 1200;
/** A tab shows the page title without the browser's name. */
const pageTitle = (t: string): string => t.replace(/ [-–—] (Google Chrome|Mozilla Firefox|Brave|Opera|Vivaldi|(\w+ [-–—] )?Microsoft\S* Edge)$/, '').replace(/ and \d+ more pages?$/, '');

export class ScreenControl {
  readonly desktop: Desktop; readonly browser: BrowserLane; readonly hands: HandsApi; private x: ModuleContext;
  private task?: Task; private queue: Promise<unknown> = Promise.resolve(); private state: ScreenState = 'off'; private note?: string; private broken?: string; private held = false; private stoppedRuns = new WeakSet<RunHandle>();
  /** How long a prepared page may take to show the message and its Send button. */ pageWaitMs = 15_000;
  /** How long a program may take to come to the front after it was opened. */ openWaitMs = 10_000;
  /** Something was just opened from this window. Until the new window is in front, nothing may be pressed or typed: it would land in the old one. */
  private opening?: { what: string; web: boolean; path: boolean; hwnd: number; title: string };
  private linger?: NodeJS.Timeout; private watchOff?: NodeJS.Timeout; private frontWin?: { app: string; title: string }; private asked = new Map<string, string>(); private halts = 0;
  /** The run that used the hands last, until it ends; and runs whose picture of the screen is out of date because other work came in between. */
  private lately?: RunHandle; private stale = new WeakSet<RunHandle>(); private used = new WeakSet<RunHandle>(); private fronts = 0;

  constructor(x: ModuleContext, hands: HandsApi, browser: BrowserLane) {
    this.x = x; this.hands = hands; this.browser = browser; this.desktop = new Desktop(hands);
    hands.on('stopped', (m) => { if (m.why === 'esc esc') this.stop('You pressed Esc twice.'); });
    hands.on('front', () => void this.readFront());
    hands.on('gone', () => this.publish()); hands.on('watching', () => { this.broken = undefined; this.publish(); }); hands.on('watcher_gone', () => this.publish());
  }

  /* ---------- state ---------- */
  /** Starts the helper and the watcher. Says plainly why it cannot. */
  async start(): Promise<boolean> {
    if (this.task && this.hands.watching) return true;
    if (!this.x.settings.get().screen.enabled) { this.broken = undefined; this.set('off', 'Screen control is switched off in Settings.'); return false; }
    try { await this.hands.ensure(); this.broken = undefined; this.set('ready'); void this.desktop.apps().catch(() => {}); return true; }
    catch (e) { this.broken = e instanceof Error ? e.message : String(e); this.set('unavailable', this.broken); return false; }
  }
  private set(s: ScreenState, note?: string): void { this.state = s; this.note = note; this.publish(); }
  status(): ScreenStatus {
    const w = this.hands.watching, state: ScreenState = this.state !== 'off' && this.state !== 'unavailable' && this.state !== 'stopped' && !w ? 'unavailable' : this.state === 'running' && this.x.gate.pending > 0 ? 'waiting-for-ok' : this.state;
    const why = this.broken ?? this.note ?? 'The watcher for your mouse and keyboard is not running.';
    return { state, ...(this.note || this.broken ? { note: this.note ?? this.broken } : {}), watchingOwner: w, lanes: { desktop: w ? 'works' : why, browser: w ? 'works' : why }, ...(this.task ? { task: this.task.label } : {}) };
  }
  /** Owner input counted by the helper up to the last time we looked at it. More than this = the owner did something since. */
  private inputs = 0;
  private last = '';
  publish(): void {
    const s = this.status(), j = JSON.stringify(s); if (j === this.last) return; this.last = j; this.x.bus.emit({ type: 'screen.status', status: s });
    this.x.health.set({ part: 'screen', label: 'Screen control', status: s.state === 'off' ? 'off' : s.state === 'unavailable' ? 'needs-setup' : 'ok', detail: s.state === 'unavailable' || s.state === 'off' ? s.note : 'Your mouse or keyboard pauses it. Esc twice stops it.' });
  }
  /** A window that just opened often has no title yet, and Windows then leaves it out of the list. So look again for a moment. */
  private async readFront(): Promise<void> {
    const mine = ++this.fronts;
    for (const wait of [0, 60, 120, 250, 500, 1000, 2000]) {
      if (wait) await new Promise((r) => { setTimeout(r, wait).unref(); }); if (mine !== this.fronts) return;
      const w = await this.desktop.windows().catch(() => null); if (!w || mine !== this.fronts) return;
      const f = w.windows.find((i) => i.hwnd === w.front); this.frontWin = f && { app: f.app.replace(/\.exe$/i, ''), title: f.title }; if (f || !w.front) return;
    }
  }
  front(): { app: string; title: string } | undefined { return this.frontWin; }
  get busy(): boolean { return !!this.task; }
  get heldByOwner(): boolean { return this.held; }
  /** Owner's Stop, Esc twice, kill switch. Ends the running work, also the chat turn that asked for it. */
  stop(why: string): void {
    this.halts++; void this.hands.ask('stop'); const t = this.task ?? (this.lately && { run: this.lately, ctl: undefined }); this.held = false; this.lately = undefined;
    if (t) { this.stoppedRuns.add(t.run); t.ctl?.abort(new Stopped(why)); t.run.stop(why); this.x.audit.add('owner', 'screen.stop', { why }, { runId: t.run.id }); }
    this.set('stopped', why);
  }
  /** Owner's Pause: hold still until Resume. */
  pause(): void { this.held = true; void this.hands.ask('pause'); this.set('owner-has-control', 'Paused. Press Resume when you are ready.'); }
  async resume(): Promise<void> { this.held = false; if (!this.task) { await this.start(); return; } await this.hands.ask('resume'); this.set('running'); }
  /** The owner began to speak or type: have the control list of the front window ready. */
  warm(): void { if (!this.hands.watching) return; void this.hands.ask('watch', { on: true }); clearTimeout(this.watchOff); this.watchOff = setTimeout(() => { if (!this.task) void this.hands.ask('watch', { on: false }); }, 60_000); this.watchOff.unref(); }
  async close(): Promise<void> { clearTimeout(this.linger); clearTimeout(this.watchOff); this.hands.close(); await this.browser.close(); }

  /* ---------- work ---------- */
  /** One piece of screen work at a time; others wait their turn. */
  async use<T>(run: RunHandle, label: string, signal: AbortSignal, fn: (signal: AbortSignal) => Promise<T>): Promise<T> {
    if (this.task?.run === run) return fn(AbortSignal.any([signal, this.task.ctl.signal]));
    const before = this.queue; let done!: () => void; this.queue = new Promise<void>((r) => { done = r; });
    try {
      await Promise.race([before, new Promise((_, no) => { const f = () => no(new Stopped()); if (signal.aborted) f(); else signal.addEventListener('abort', f, { once: true }); })]);
      if (this.stoppedRuns.has(run)) throw new Stopped('You stopped this. Ask again to start over.');
      if (!this.x.settings.get().screen.enabled) throw new Refused('now', 'Screen control is switched off in Settings.');
      if (!this.hands.watching && !(await this.start())) throw new Refused('now', this.broken ?? 'Screen control is not available.');
      clearTimeout(this.linger); const ctl = new AbortController(); this.task = { run, label, ctl }; this.held = false; if (this.lately !== run) this.opening = undefined;
      if (this.lately && this.lately !== run) this.stale.add(this.lately); if (!this.used.has(run)) { this.used.add(run); run.signal.addEventListener('abort', () => { if (this.lately === run) this.lately = undefined; }, { once: true }); } this.lately = run;
      await this.hands.ask('task', { on: true }); const now = await this.hands.ask('status'); this.inputs = (now.owner ?? 0) + (now.foreign ?? 0); this.warm(); this.set('running');
      try { return await fn(AbortSignal.any([signal, ctl.signal, run.signal])); }
      finally {
        this.task = undefined; if (this.state === 'running' || this.state === 'owner-has-control') this.set('ready');
        if (run.signal.aborted && this.lately === run) this.lately = undefined;
        // Esc twice keeps working between two steps of the same answer: as long as that answer is not finished, and a moment longer.
        const rest = () => { this.linger = setTimeout(() => { if (this.lately && !this.task) rest(); else void this.hands.ask('task', { on: false }); }, 15_000); this.linger.unref(); }; clearTimeout(this.linger); rest();
      }
    } finally { void before.then(done, done); }
  }
  private driver(lane: Lane): Driver { return lane === 'browser' ? this.browser : this.desktop; }

  /** Holds still while the owner uses the mouse or keyboard, or while a question is open. Says what it waited for. */
  async clear(signal: AbortSignal): Promise<'owner' | 'question' | false> {
    let waited: 'owner' | 'question' | false = false;
    for (;;) {
      signal.throwIfAborted(); const s: Msg = await this.hands.ask('status');
      if (s.err) { await this.hands.ensure().catch((e: unknown) => { throw new Refused('now', e instanceof Error ? e.message : String(e)); }); await this.hands.ask('task', { on: true }); waited = 'owner'; continue; }
      if (s.stopped) throw new Stopped('Stopped.');
      if (!s.watched) throw new Refused('now', 'I cannot watch for your mouse and keyboard, so I do not touch anything.');
      if (this.x.gate.pending > 0) { waited ||= 'question'; this.publish(); await sleep(40, signal); continue; }
      if (this.held) { waited = 'owner'; await sleep(80, signal); continue; }
      if (!s.paused && s.owner + s.foreign === this.inputs) { if (this.state === 'owner-has-control' && this.task) this.set('running'); return waited; }
      waited = 'owner'; if (this.state !== 'owner-has-control') this.set('owner-has-control', 'You have control. I go on when you stop moving.');
      for (let n = s.owner + s.foreign, still = Date.now(); Date.now() - still < REST; ) { await sleep(60, signal); const t = await this.hands.ask('status'); if (t.stopped) throw new Stopped('Stopped.'); if (t.owner + t.foreign !== n) { n = t.owner + t.foreign; still = Date.now(); } this.inputs = n; }
      if (!this.held) await this.hands.ask('resume');
    }
  }

  /** After an answer: the owner may have gone on typing somewhere else. Their click on the answer is over at once; wait until nothing has moved for a moment. */
  private async quiet(signal: AbortSignal, ms = 350): Promise<void> {
    for (let n = -1, since = Date.now(); ; await sleep(40, signal)) { const s = await this.hands.ask('status'); if (s.stopped) throw new Stopped('Stopped.'); if (s.err) return; const k = (s.owner ?? 0) + (s.foreign ?? 0); if (k !== n) { if (n >= 0) since = Date.now(); n = k; } if (Date.now() - since >= ms) { this.inputs = n; if (s.paused && !this.held) await this.hands.ask('resume'); return; } }
  }

  /** Waits until what was just opened is really in front. False: it did not come. */
  private async arrived(signal: AbortSignal, ms: number): Promise<boolean> {
    const t0 = Date.now(), o = this.opening, name = o?.what.toLowerCase() ?? '';
    for (const end = t0 + ms; o && this.opening === o; await sleep(25, signal)) {
      const w = await this.desktop.windows(), f = w.windows.find((x) => x.hwnd === w.front && x.title);
      if (f && (o.web ? BROWSERS.test(f.app) && (f.hwnd !== o.hwnd || f.title !== o.title) : f.hwnd !== o.hwnd || (o.path && f.title !== o.title))) { this.opening = undefined; return true; }
      // It was in front already (the same program, or a page with the same title), so nothing changes.
      if (f && Date.now() - t0 > (o.web ? 3000 : 700) && (o.web ? BROWSERS.test(f.app) : !o.path && (f.title.toLowerCase().endsWith(name) || f.app.toLowerCase() === name + '.exe'))) { this.opening = undefined; return true; }
      if (Date.now() > end) { this.opening = undefined; return false; }
    }
    return true;
  }

  async look(lane: Lane, o: { picture?: boolean; signal: AbortSignal; run?: RunHandle }): Promise<Look> {
    if (o.picture && lane === 'desktop' && (await this.desktop.windows()).windows.some((w) => !w.min && BLOCKED.test(w.app))) throw new Refused('block', 'A password, security or terminal window is open, so I take no picture of the screen.');
    if (lane === 'desktop') await this.arrived(o.signal, Math.min(2500, this.openWaitMs)); // still not there: then the look shows what is
    const l = await this.driver(lane).look(o); if (lane === 'desktop' && BLOCKED.test(l.app)) throw new Refused('block', `${l.app} is off limits.`); this.labels(o.run, l); if (o.run) this.stale.delete(o.run);
    if (l.jpeg) this.x.ws.broadcastBinary(3, l.epoch, Buffer.from(l.jpeg.data, 'base64'));
    return l;
  }
  /** Whatever is on screen is private, and it is outside text. */
  labels(run: RunHandle | undefined, l: Pick<Look, 'url'>): void { run?.mark({ private: true, untrusted: true, sites: [host(l.url) || 'laptop'] }); }

  /** One step, start to finish. Every caller (grammar, plan, macro, model tool) comes through here. */
  async act(s: Step, lane: Lane, who: Who): Promise<Found> {
    const t0 = performance.now(), d = this.driver(lane), signal = who.signal, run = who.run; s = structuredClone(s);
    // A recipe address made from the owner's words alone needs no second look. Once the run has seen anything private or from outside, the gate judges every address the owner did not dictate.
    if (s.do === 'open' && s.built && who.by !== 'owner' && (run.labels.untrusted || run.labels.private)) delete s.built;
    if (await this.clear(signal) === 'owner' && ['press', 'type', 'keys'].includes(s.do)) throw new Moved(); // the others do not depend on what was seen before
    if (this.stale.has(run)) { if (['press', 'type', 'keys'].includes(s.do)) throw new Replan('Other work used the screen in between, so I look again first.'); this.stale.delete(run); }
    if (lane === 'desktop' && ['press', 'type', 'keys', 'scroll', 'window'].includes(s.do)) { const what = this.opening?.what; if (!(await this.arrived(signal, this.openWaitMs))) throw new Replan(`${what} did not come to the front.`); }
    const policy: Policy = { ownerText: who.ownerText, by: who.by, ownPort: this.x.config.port };
    let f = await d.fact(s, signal); const build = (f: Found): GateAction => this.judge(s, f, policy, run);
    let ok = false, asked = false;
    try {
      let a = build(f); asked = this.x.gate.decide(a, run.labels).do === 'ask';
      if (asked) { f = await d.fact(s, signal, true); a = build(f); if (s.do === 'press' && a.kind === 'unclear') this.remember(f); this.publish(); }
      await this.x.gate.execute(a, { runId: run.id, origin: run.origin, labels: run.labels, signal, agentId: run.agentId }, async () => {
        if (signal.aborted) throw new Stopped(); if (this.x.gate.pending > 0) throw new Replan('Another question is open.');
        if (lane === 'desktop' && (s.do === 'open' || s.do === 'app' || s.do === 'path')) { const w = await this.desktop.windows(); this.opening = { what: s.do === 'app' ? s.name : s.do === 'path' ? 'The file' : 'The page', web: s.do === 'open' && /^https?:/i.test(s.url), path: s.do === 'path', hwnd: w.front, title: w.windows.find((x) => x.hwnd === w.front)?.title ?? '' }; } else if (s.do === 'focus') this.opening = undefined;
        await d.emit(s, f, { approved: asked, signal });
      }, { title: describe(s, f), ttlMs: 2 * 60_000, ...(asked ? { recheck: async () => { await this.quiet(signal); if (lane === 'desktop' && f.ticket.windowId) await this.desktop.bring({ windowId: f.ticket.windowId, title: new RegExp('^' + pageTitle(f.title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }, signal); f = await d.fact(s, signal, true); return build(f); } } : {}) });
      ok = true; return f;
    } catch (e) { if (signal.aborted && !(e instanceof Stopped)) throw new Stopped(signal.reason instanceof Error ? signal.reason.message : 'Stopped.'); throw e; }
    finally { if (!ok && ['open', 'app', 'path'].includes(s.do)) this.opening = undefined; const ms = performance.now() - t0; this.x.bus.emit({ type: 'screen.action', runId: run.id, text: describe(s, f), ms: Math.round(ms), ok }); this.time(`${lane}.${s.do}`, asked ? 'asked' : who.by, ms, ok); }
  }
  private judge(s: Step, f: Found, p: Policy, run: RunHandle): GateAction {
    if (f.disabled) throw new Replan(`"${f.name}" is switched off right now.`);
    let v = review(s, f, p);
    // A new address made by the model, with room in it to carry something out. Plain site addresses, addresses the owner gave and links already seen do not ask.
    if (v.level === 'go' && s.do === 'open' && !s.built && p.by !== 'owner' && /^https?:/i.test(s.url)) { const u = new URL(s.url); if ((u.search || u.hash.length > 1 || u.pathname.length > 60) && !run.labels.urls.includes(normalUrl(s.url)!)) v = { level: 'ask', kind: 'external', why: 'nobody gave me this exact address, and it carries extra text' }; }
    if (v.level === 'block' || v.level === 'handoff') { this.x.audit.add(run.agentId ?? run.origin, 'refused', { why: v.why, step: describe(s, f) }, { runId: run.id, tool: 'screen' }); throw new Refused(v.level, v.why); }
    if (v.level === 'ask' && v.kind === 'unclear' && s.do === 'press' && !f.opaque && f.name && this.trusted(f)) v = { level: 'go' };
    return gateAction(s, f, v, p);
  }
  /** For the final button of a prepared message: asks once with the exact content, then checks the screen shows exactly that and presses. */
  async finish(o: { title: string; preview: string; want: string[]; buttons: string[]; args: unknown; /** Title of the page or tab */ page: RegExp; /** Host the page must be on. */ site?: string }, lane: Lane, who: Who): Promise<void> {
    const d = this.driver(lane), { run, signal } = who, t0 = performance.now(); let ok = false; const flat = (s: string) => norm(s).toLowerCase().replace(/[^\p{L}\p{N}@.+]+/gu, ' ');
    try {
      await this.x.gate.execute({ tool: 'screen_send', args: o.args, risk: 2, kind: 'send', reversible: false, preview: o.site ? `${o.preview}\nOn: ${o.site}` : o.preview }, { runId: run.id, origin: run.origin, labels: run.labels, signal, agentId: run.agentId }, async () => {
        const end = Date.now() + this.pageWaitMs; let why = 'The page did not load in time.';
        for (;;) {
          await this.clear(signal);
          try {
            if (lane === 'desktop') await this.desktop.bring({ title: o.page }, signal); const l = await d.look({ signal }); this.labels(run, l); if (o.site && host(l.url) !== o.site) throw new Replan(`This page is not ${o.site}.`); const seen = flat(l.controls.map((c) => `${c.name} ${c.value ?? ''}`).join(' ') + ' ' + (l.text ?? ''));
            const hits = l.controls.filter((c) => /button/.test(c.role) && o.buttons.some((b) => norm(c.name).toLowerCase() === b.toLowerCase() || norm(c.name).toLowerCase().startsWith(b.toLowerCase() + ' ('))), missing = o.want.find((w) => !seen.includes(flat(w).trim()));
            if (hits.length === 1 && !missing) { const s: Step = { do: 'press', at: { ref: hits[0]!.ref } }, f = await d.fact(s, signal); const v = review(s, f, { ownerText: who.ownerText, by: who.by, ownPort: this.x.config.port }); if (v.level === 'block' || v.level === 'handoff') throw new Refused(v.level, v.why); if (norm(f.name) !== norm(hits[0]!.name)) throw new Replan('The button changed.'); await d.emit(s, f, { approved: true, signal }); ok = true; return; }
            why = hits.length > 1 ? 'I see more than one Send button.' : hits.length ? `I could not see "${missing!.slice(0, 60)}" on the page.` : 'I could not find the Send button.';
          } catch (e) { if (!(e instanceof Replan || e instanceof OwnerMoved)) throw e; why = e.message; }
          if (Date.now() > end) throw new Refused('now', `${why} I did not send it. It is open for you to check.`); await sleep(120, signal);
        }
      }, { title: o.title });
    } finally { const ms = performance.now() - t0; this.x.bus.emit({ type: 'screen.action', runId: run.id, text: o.title, ms: Math.round(ms), ok }); this.time('finish', 'asked', ms, ok); }
  }

  /* ---------- controls the owner chose to trust ---------- */
  private key(f: Found): string { return JSON.stringify([f.lane, f.app.toLowerCase(), host(f.url), f.role, norm(f.name)]); }
  private trusted(f: Found): boolean { return this.x.db.prepare('update trusted_controls set last_used=? where key=?').run(Date.now(), this.key(f)).changes === 1; }
  private remember(f: Found): void { if (f.opaque || !f.name) return; this.asked.set(this.key(f), `"${f.name}" in ${host(f.url) || f.app}`); if (this.asked.size > 50) this.asked.delete(this.asked.keys().next().value!); }
  /** Only buttons Jarvis really asked about can be trusted, never sending, buying, deleting or passwords (review decides that first). */
  trustable(): { key: string; label: string }[] { return [...this.asked].map(([key, label]) => ({ key, label })).reverse(); }
  trust(key: string): boolean { const label = this.asked.get(key); if (!label) return false; this.x.db.prepare('insert or replace into trusted_controls values(?,?,?,null)').run(key, label, Date.now()); this.asked.delete(key); this.x.audit.add('owner', 'screen.trust', { label }); return true; }
  distrust(key: string): boolean { const ok = this.x.db.prepare('delete from trusted_controls where key=?').run(key).changes === 1; if (ok) this.x.audit.add('owner', 'screen.distrust', { key }); return ok; }
  trustedList(): { key: string; label: string; created: number; last_used: number | null }[] { return this.x.db.prepare('select * from trusted_controls order by created desc').all() as never; }

  time(command: string, lane: string, ms: number, ok: boolean): void { this.x.db.prepare('insert into screen_timings(ts,command,lane,ms,ok) values(?,?,?,?,?)').run(Date.now(), command.slice(0, 80), lane, Math.round(ms * 10) / 10, ok ? 1 : 0); if (Math.random() < 0.01) this.x.db.exec('delete from screen_timings where id < (select max(id) from screen_timings) - 5000'); }
  timings(): { command: string; lane: string; n: number; p50: number; p95: number }[] {
    const rows = this.x.db.prepare('select command, lane, ms from screen_timings where ts>? and ok=1 order by ms').all(Date.now() - 7 * 864e5) as { command: string; lane: string; ms: number }[]; const g = new Map<string, number[]>();
    for (const r of rows) { const k = r.command + '\0' + r.lane; g.set(k, [...(g.get(k) ?? []), r.ms]); }
    return [...g].map(([k, v]) => { const [command, lane] = k.split('\0') as [string, string]; return { command, lane, n: v.length, p50: v[v.length >> 1]!, p95: v[Math.min(v.length - 1, Math.floor(v.length * 0.95))]! }; });
  }
}
export { ALWAYS_ASK, type By };

/** The fast lane and the tools share one control per running app. */
const live = new WeakMap<ServiceMap, ScreenControl>();
export const setControl = (s: ServiceMap, c: ScreenControl): void => { live.set(s, c); };
export const controlOf = (s: ServiceMap): ScreenControl | undefined => live.get(s);
