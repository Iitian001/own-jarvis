/**
 * Runs a protocol without any model. Steps that need no screen run side by side; the screen has one lane, where all programs are started at once and
 * each window is put in its place the moment it appears. Everything goes through the gate, so sending, paying and deleting ask every time.
 */
import { randomUUID } from 'node:crypto';
import type { Labels, Protocol, ProtocolPlace, ProtocolRow, ProtocolRun, ProtocolStep, ProtocolTry, RunHandle } from '../../shared/index.ts';
import { GateRefused } from '../core/gate.ts';
import type { ModuleContext } from '../core/module.ts';
import { appNames, instant, windowNames, type Act, type Ctx } from '../fastlane/grammar.ts';
import { lanes } from '../fastlane/module.ts';
import type { Job } from '../fastlane/plan.ts';
import { Unsure } from '../fastlane/web.ts';
import { siteNamed } from '../fastlane/sites.ts';
import { controlOf, type ScreenControl } from '../screen/control.ts';
import { isOwnPage, type Win } from '../screen/desktop.ts';
import { offLimits } from '../screen/review.ts';
import { BROWSERS, Moved, Refused, Replan, sleep, Stopped, type By, type Program } from '../screen/types.ts';
import { makeBriefing } from '../tools/briefing.ts';
import { dayStart, hhmm } from '../tools/calendar.ts';
import { zone } from '../tools/info.ts';
import { shareTools } from '../tools/shared.ts';
import { target } from './words.ts';

export type How = { origin: 'owner' | 'voice' | 'schedule'; /** the reason, when it starts by itself */ because?: string; conversationId?: string; signal?: AbortSignal; /** a model asked for it: what it has seen counts for every step, and the steps are not the owner's own words */ parent?: RunHandle };
export type Result = { run: ProtocolRun; /** what was asked to be told, without the rest */ said: string; labels?: Labels };
type Step = Protocol['steps'][number]; type Hand = Job & { by: By };
/** Nothing else may be used, and none of these can reach a model. */
const TOOLS = ['volume', 'media', 'set_volume', 'media_control', 'set_brightness', 'lock_laptop', 'weather', 'sort_downloads', 'make_folder', 'move_file'];
/** What an order may do when nobody asked just now: open, show, look for, play. Never write, press, close, send or change files. */
const ALONE = new Set<Act['do']>(['app', 'path', 'open', 'folder', 'front', 'focus', 'site', 'use', 'play', 'volume', 'media', 'brightness']);
/** These go to whatever is in front, so they are left out when the step before did not bring the right thing there. */
const BLIND = new Set<Act['do']>(['press', 'type', 'keys', 'scroll', 'drag', 'save', 'saveAs', 'blank', 'newFolder', 'rename', 'finish', 'sum']);
const EMPTY: Ctx = { apps: [], open: [], people: () => [], files: [] };
const words = (e: unknown): string => (e instanceof Error ? e.message : String(e)).replace(/^It did not work: /, ''), low = (l: string[]): string[] => l.map((n) => n.toLowerCase());
const secs = (ms: number): string => (ms < 950 ? 'under a second' : ms < 9950 ? `${(ms / 1000).toFixed(1)} seconds` : ms < 90_000 ? `${Math.round(ms / 1000)} seconds` : `${Math.round(ms / 60_000)} minutes`);
class Skip extends Error {}
/** Why a step on the screen failed can hold the name of a button, a window or a page. Like the fast lane: once the run has seen the screen, or when the text quotes something that is not in the step itself. */
const outside = (e: unknown, main: RunHandle, own: string): boolean => (e instanceof Replan || e instanceof Refused || e instanceof Unsure) && !(e instanceof Moved) && (main.labels.untrusted || [...e.message.matchAll(/"([^"]+)"/g)].some((m) => !own.toLowerCase().includes(m[1]!.toLowerCase())));
/** A new window that very likely belongs to the program just started, although it calls itself a little differently. */
const akin = (name: string, w: Win): boolean => { const first = name.toLowerCase().split(/[^\p{L}\p{N}]+/u).find((y) => y.length > 2 && !/^(the|microsoft|google|adobe)$/.test(y)); return !!first && (w.app.toLowerCase().startsWith(first) || w.title.toLowerCase().split(/[^\p{L}\p{N}]+/u).includes(first)); };
type Kind = 'hand' | 'screen' | 'late' | 'end' | 'bar';
const KIND: Record<ProtocolStep['do'], Kind> = { open: 'screen', place: 'screen', close: 'screen', closeAll: 'screen', order: 'screen', volume: 'hand', brightness: 'hand', media: 'hand', say: 'hand', event: 'hand', briefing: 'hand', weather: 'hand', sort: 'late', wait: 'bar', lock: 'end' };

export class Runner {
  private x: ModuleContext; private live = new Map<string, { run: ProtocolRun; handle: RunHandle }>(); /** windows that came up because of a protocol */ private opened = new Set<number>();
  /** When a protocol last touched programs. What opens or closes right then is its own doing and starts nothing else. */ touched = 0;
  /** The owner's hands must rest this long before something that starts by itself takes the screen. */ restMs = 8000; /** and this long it waits for that */ patienceMs = 10 * 60_000; /** how long a program may take to show its window */ windowMs = 20_000;
  constructor(x: ModuleContext) { this.x = x; }
  running(id?: string): ProtocolRun | undefined { return id ? this.live.get(id)?.run : [...this.live.values()][0]?.run; }
  /** Something of a protocol is at work now, or was a moment ago. */
  get stirring(): boolean { return this.live.size > 0 || Date.now() - this.touched < 5000; }
  stop(why = 'You said stop.'): boolean { const l = [...this.live.values()]; for (const r of l) { controlOf(this.x.services)?.stop(why); r.handle.stop(why); } return l.length > 0; }
  private control(): ScreenControl | undefined { const c = controlOf(this.x.services); return c?.able ? c : undefined; }
  async around(fresh = true): Promise<Ctx> { return (await lanes.get(this.x.db)?.context(fresh)) ?? EMPTY; }

  /* ---------- one run ---------- */
  async go(p: Protocol, how: How): Promise<Result> {
    if (this.live.has(p.id)) throw new Error(`${p.name} is running already.`); const t0 = performance.now(), x = this.x, alone = how.origin === 'schedule' || !!how.because;
    const run: ProtocolRun = { id: randomUUID(), protocolId: p.id, name: p.name, ...(how.because ? { because: how.because } : {}), started: Date.now(), state: 'running', rows: p.steps.map((s) => ({ text: s.text, state: 'waiting' })) };
    const make = (title: string, signal: AbortSignal | undefined): RunHandle => x.runs.create({ origin: how.origin, noModel: true, title, conversationId: how.conversationId, ...(how.parent ? { parent: how.parent } : { ownerText: p.steps.map((s) => s.text).join('. ') }), signal, tools: TOOLS, maxToolCalls: 60 });
    const main = make(p.name, how.signal), said: string[] = [], seen: Labels[] = []; this.live.set(p.id, { run, handle: main }); const tell = (): void => x.bus.emit({ type: 'protocol.run', run: structuredClone(run) }); tell();
    const row = async (i: number, f: () => Promise<string | void>): Promise<boolean> => {
      const r = run.rows[i]!, t = performance.now(); if (main.signal.aborted) return false; r.state = 'running'; tell();
      try { const n = await f(); r.state = 'done'; if (n) r.note = n; } catch (e) { r.state = e instanceof Skip || (e instanceof GateRefused && e.code === 'owner') || main.signal.aborted ? 'skipped' : 'failed'; r.note = main.signal.aborted ? 'stopped' : e instanceof GateRefused && e.code === 'owner' ? 'you said no' : words(e); if (KIND[p.steps[i]!.do] === 'screen' && !main.signal.aborted && outside(e, main, r.text)) seen.push({ ...main.labels, untrusted: true, private: true }); }
      r.ms = Math.round(performance.now() - t); tell(); return r.state === 'done';
    };
    /** Each of these has a run of its own: what the calendar or a song title brings in must not colour the steps on the screen, which never see it. */
    const hand = async (i: number, s: Step): Promise<boolean> => row(i, async () => { const r = make(s.text, main.signal); try { const out = await this.hand(s, r, run.rows[i]!); if (['say', 'event', 'briefing', 'weather'].includes(s.do)) { said[i] = out; seen.push(r.labels); return s.do === 'briefing' ? undefined : out; } return out; } finally { r.finish('done'); } });
    try {
      for (let a = 0; a < p.steps.length && !main.signal.aborted; ) {
        let b = a; while (b < p.steps.length && KIND[p.steps[b]!.do] !== 'bar') b++; const part = p.steps.slice(a, b).map((s, k) => ({ s, i: a + k })), of = (k: Kind) => part.filter((y) => KIND[y.s.do] === k), chains = new Map<string, typeof part>();
        const screens = of('screen'), first = screens[0]?.i ?? Infinity, screen = screens.length ? this.screen(screens, main, run, row, alone, tell, how.parent ? 'model' : 'owner') : Promise.resolve();
        for (const y of of('hand')) { const k = ['volume', 'brightness'].includes(y.s.do) ? y.s.do : y.s.do === 'media' ? (y.s.what !== 'pause' && y.i > first ? 'after' : 'media') : String(y.i); chains.set(k, [...(chains.get(k) ?? []), y]); } // "open Spotify and play" waits for Spotify
        await Promise.all([screen, ...[...chains].map(async ([k, l]) => { if (k === 'after') await screen; for (const y of l) await hand(y.i, y.s); })]);
        for (const y of [...of('late'), ...of('end')]) { if (alone && (y.s.do === 'sort' || y.s.do === 'lock')) { await row(y.i, () => Promise.reject(new Skip('it starts by itself, so I do not send, pay, delete or lock'))); continue; } await hand(y.i, y.s); }
        const w = p.steps[b]; if (w?.do === 'wait') await row(b, async () => { await sleep(w.seconds * 1000, main.signal); }); a = b + 1;
      }
    } catch (e) { x.log.error('protocol', e); }
    finally {
      const stopped = main.signal.aborted; for (const r of run.rows) if (r.state === 'waiting' || r.state === 'running') { r.state = 'skipped'; r.note ??= stopped ? 'stopped' : 'not started'; }
      run.ms = Math.round(performance.now() - t0); run.state = stopped ? 'stopped' : run.rows.every((r) => r.state === 'done') ? 'done' : 'failed'; delete run.holds; run.summary = summary(run, said.filter(Boolean));
      const rest = said.filter(Boolean).join(' '); this.live.delete(p.id); main.finish(run.state, seen.some((l) => l.private) ? summary(run, []) : run.summary);
      try { x.db.prepare('insert into protocol_runs(id, protocol_id, started, body) values(?,?,?,?)').run(run.id, p.id, run.started, JSON.stringify({ ...run, summary: summary(run, []), rows: run.rows.map((r) => (r.note && seen.some((l) => l.private) && said.includes(r.note) ? { ...r, note: undefined } : r)) })); // what stood in the calendar is not kept
      x.db.prepare('delete from protocol_runs where id not in (select id from protocol_runs order by started desc limit 100)').run(); } catch (e) { x.log.error('protocol', e); }
      if (rest && !how.conversationId) run.said = rest; tell();
    }
    const l = seen.filter((y) => y.untrusted || y.private); return { run, said: said.filter(Boolean).join(' '), ...(l.length ? { labels: { untrusted: l.some((y) => y.untrusted), private: l.some((y) => y.private), urls: [...new Set(l.flatMap((y) => y.urls))], sites: [...new Set(l.flatMap((y) => y.sites))] } } : {}) };
  }

  /* ---------- without the screen ---------- */
  private async tool(run: RunHandle, name: string, input: object, row?: ProtocolRow): Promise<string> {
    const callId = `protocol-${randomUUID()}`; let undo = false; const off = this.x.bus.on('tool.end', (e) => { if (e.callId === callId) undo = e.undoable; });
    try { const r = await run.exec({ callId, name, input }), text = r.content.map((b) => (b.type === 'text' ? b.text : '')).join('\n'); if (r.refused === 'owner') throw new Skip('you said no'); if (r.refused === 'expired') throw new Skip('nobody answered my question'); if (!r.ok) throw new Error(words(new Error(text))); if (undo && row) row.callId = callId; return text; } finally { off(); }
  }
  private has(...names: string[]): string { return names.find((n) => this.x.tools.usable(n) === true) ?? names[0]!; }
  private async hand(s: Step, run: RunHandle, row: ProtocolRow): Promise<string> {
    switch (s.do) {
      case 'volume': { const n = this.has('volume', 'set_volume'), { level, by, mute } = s; return this.tool(run, n, { ...(level !== undefined ? { level } : {}), ...(by !== undefined ? { [n === 'volume' ? 'by' : 'change']: by } : {}), ...(mute !== undefined ? { mute } : {}) }, row); }
      case 'media': { const n = this.has('media', 'media_control'); try { await this.tool(run, n, { do: n === 'media' || s.what !== 'prev' ? s.what : 'previous' }); } catch (e) { if (s.what !== 'pause' || !/nothing is playing/i.test(words(e))) throw e; return 'Nothing was playing.'; } return ''; }
      case 'brightness': { let level = s.level; if (level === undefined) { const now = /\d+/.exec(await this.tool(run, 'set_brightness', {}))?.[0]; if (!now) throw new Error('I cannot read the brightness.'); level = Math.max(0, Math.min(100, +now + (s.by ?? 0))); } return this.tool(run, 'set_brightness', { level }, row); }
      case 'lock': return this.tool(run, 'lock_laptop', {}); case 'sort': return this.tool(run, 'sort_downloads', {}, row); case 'say': return s.words;
      case 'weather': return this.tool(run, 'weather', { days: 1 }).then((t) => t.replace(/\n+/g, '. '));
      case 'event': {
        const { cals } = shareTools.get(this.x), tz = zone(this.x), n = s.day === 'tomorrow' ? 1 : 0; if (!cals.list().length) throw new Error('No calendar is connected. Add its link in Settings.');
        const r = await this.look(run, 'calendar_events', `Look at ${s.day}'s calendar`, () => cals.events(Math.max(dayStart(tz, n), n ? 0 : Date.now()), dayStart(tz, n + 1), run.signal)); run.mark({ untrusted: true, private: true, sites: ['laptop'] });
        const e = r.events.filter((y) => !y.allDay).sort((a, b) => a.start - b.start)[0] ?? r.events[0]; if (!e && r.problems.length) throw new Error(`I could not read the calendar. ${r.problems.join('; ')}`); if (!e) return n ? 'Nothing is in your calendar tomorrow.' : 'Nothing more is in your calendar today.';
        return `${n ? 'Tomorrow' : 'Today'} ${e.allDay ? 'all day' : `at ${hhmm(e.start, tz)}`}: ${e.title}${e.where ? `, ${e.where}` : ''}.`;
      }
      case 'briefing': { const b = await this.look(run, 'morning_briefing', 'Put together your briefing', () => makeBriefing(this.x, shareTools.get(this.x).cals, run.signal)); run.mark({ untrusted: b.outside, private: b.private, ...(b.private ? { sites: ['laptop'] } : {}) }); this.x.bus.emit({ type: 'card', ...(run.conversationId ? { conversationId: run.conversationId } : {}), card: { kind: 'text', title: b.title, text: b.text, id: randomUUID() } }); return b.spoken; }
      default: throw new Error('That step needs the screen.');
    }
  }
  private look<T>(run: RunHandle, tool: string, preview: string, fn: () => Promise<T>): Promise<T> { return this.x.gate.execute({ tool, args: {}, risk: 0, kind: 'read', reversible: true, flow: { readsPrivate: true, returnsUntrusted: true }, preview }, { runId: run.id, origin: run.origin, labels: run.labels, signal: run.signal }, fn); }

  /* ---------- on the screen ---------- */
  /** Waits until the owner's hands have rested, so nothing that starts by itself takes the screen away from them. The answer says why not; empty: they rest. */
  private async rest(main: RunHandle, run: ProtocolRun, tell: () => void, ms = this.restMs): Promise<string> {
    const c = this.control(); if (!c) return ''; let locked = false; let n = -1, since = Date.now(); const end = Date.now() + this.patienceMs;
    try { for (;;) { const s = await c.hands.ask('status'), k = (s.owner ?? 0) + (s.foreign ?? 0); /* a hand on the mouse leaves the helper paused until the next step wakes it, so only the count tells whether it rests; a pause by button stays one */ if (k !== n || c.heldByOwner || this.x.gate.pending > 0 || s.desktop_ok === false) { n = k; since = Date.now(); locked = s.desktop_ok === false; } if (Date.now() - since >= ms) return ''; if (Date.now() > end) return locked ? 'the laptop was locked' : 'you were using the laptop'; const holds = locked ? 'I wait until the laptop is unlocked.' : 'I wait until you are not using the mouse and keyboard.'; if (run.holds !== holds) { run.holds = holds; tell(); } await sleep(Math.min(200, ms / 4 + 1), main.signal); } }
    finally { if (run.holds) { delete run.holds; tell(); } }
  }
  private async screen(list: { s: Step; i: number }[], main: RunHandle, run: ProtocolRun, row: (i: number, f: () => Promise<string | void>) => Promise<boolean>, alone: boolean, tell: () => void, by: By): Promise<void> {
    if (alone) { const why = 'it starts by itself, so I do not take the mouse'; for (const y of list) await row(y.i, () => Promise.reject(new Skip(why))); return; }
    const c = this.control(); if (!c) { const why = controlOf(this.x.services)?.status().note ?? 'Screen control is not running.'; for (const y of list) await row(y.i, () => Promise.reject(new Error(why))); return; }
    try {
      const why = alone ? await this.rest(main, run, tell) : ''; if (why) { for (const y of list) await row(y.i, () => Promise.reject(new Skip(why))); return; }
      if (!c.desktop.knownApps.length) await c.programs(6000);
      await c.use(main, run.name, main.signal, async (signal) => {
        const job: Hand = Object.assign(lanes.get(this.x.db)!.job(main, by === 'owner' ? list.map((y) => y.s.text).join('. ') : main.ownerText ?? '', signal), { by }), had = new Set((await c.desktop.windows()).windows.map((w) => w.hwnd)); let lost = '';
        const counts = async (): Promise<number> => { const s = await c.hands.ask('status'); return (s.owner ?? 0) + (s.foreign ?? 0); }; let hands = alone ? await counts() : 0;
        const calm = async (): Promise<void> => { if (!alone) return; const n = await counts(); if (n === hands) return; const why = await this.rest(main, run, tell); if (why) throw new Skip(why); hands = await counts(); };
        for (let k = 0; k < list.length && !signal.aborted; k++) {
          const { s, i } = list[k]!; this.touched = Date.now(); const did = async (f: () => Promise<string | void>): Promise<boolean> => { const ok = await row(i, async () => { await calm(); return f(); }); if (!ok) lost = s.text; return ok; };
          if (s.do === 'open') { let e = k; while (e < list.length && list[e]!.s.do === 'open') e++; if (!(await this.opens(list.slice(k, e) as { s: Step & { do: 'open' }; i: number }[], c, job, signal, row, calm))) lost = s.text; k = e - 1; }
          else if (s.do === 'place') await did(async () => { const w = this.named(s.name, (await c.desktop.windows()).windows)[0]; if (!w) throw new Error(`${s.name} is not open.`); await this.put(job, w, s.place); });
          else if (s.do === 'close' || s.do === 'closeAll') await did(() => this.shut(s, c, job, main, signal, alone));
          else if (s.do === 'order') await did(async () => {
            const h = instant(s.words, await this.around()); if (h?.kind === 'which') throw new Error(`I do not know which one: ${h.choices.join(', ')}.`); if (h?.kind !== 'do') throw new Error('I cannot do this now. What it needs is not open or not on this laptop.');
            if (alone && !h.acts.every((a) => ALONE.has(a.do))) throw new Skip('it needs you, so I do not do it by myself'); if (lost && h.acts.some((a) => BLIND.has(a.do)) && !['app', 'front', 'focus', 'path'].includes(h.acts[0]!.do)) throw new Skip(`"${lost}" did not work before it`);
            for (const a of h.acts) await this.twice(() => job.act(a, job.by), c, signal); const what = await c.landed(signal); if (what) throw new Error(`${what} did not come to the front.`); return job.saidBack && !job.fromPage ? job.saidBack : undefined;
          });
        }
        for (const w of (await c.desktop.windows()).windows) if (!had.has(w.hwnd)) this.opened.add(w.hwnd);
      });
    } catch (e) { if (!(e instanceof Stopped) && !main.signal.aborted) { for (const y of list) if (run.rows[y.i]!.state === 'waiting') await row(y.i, () => Promise.reject(e instanceof Error ? e : new Error(String(e)))); } else if (!main.signal.aborted) main.stop('stopped'); }
    this.touched = Date.now();
  }
  /** The owner moved the mouse just before a step: nothing was done yet, so it is tried once more when they rest. */
  private async twice<T>(f: () => Promise<T>, c: ScreenControl, signal: AbortSignal): Promise<T> { try { return await f(); } catch (e) { if (!(e instanceof Moved)) throw e; await c.clear(signal); return f(); } }
  /** Open windows of a program by its name, front first. Never the page of Jarvis itself. */
  private named(name: string, all: Win[]): Win[] { const n = new Set(low([name, ...appNames(name)])); return all.filter((w) => w.title && !w.admin && !isOwnPage(w) && !/^(progman|workerw|shell_traywnd)$/i.test(w.class) && (low(windowNames(w.app, w.title)).some((y) => n.has(y)) || [...n].some((y) => w.title.toLowerCase() === y))); }
  private async put(job: Hand, w: { hwnd: number }, what: ProtocolPlace): Promise<void> { const windowId = String(w.hwnd); if (what !== 'min') await job.act({ do: 'focus', windowId }, job.by); await job.act({ do: 'window', what, windowId }, job.by); }
  /** All programs are started one right after the other, then each window is taken as it comes. True: every one is there. */
  private async opens(list: { s: Step & { do: 'open' }; i: number }[], c: ScreenControl, job: Hand, signal: AbortSignal, row: (i: number, f: () => Promise<string | void>) => Promise<boolean>, calm: () => Promise<void>): Promise<boolean> {
    const x = await this.around(), start = (await c.desktop.windows()).windows, had = new Set(start.map((w) => w.hwnd)), given = new Set<number>(), t0 = Date.now(); let fired!: () => void; const all = new Promise<void>((r) => { fired = r; }), placed: { name: string; place: ProtocolPlace; hwnd: number; rect: number[] }[] = [], open = new Set<string>(); let line: Promise<unknown> = Promise.resolve();
    /** The mouse and the front window are one: placing goes in turn, waiting does not. */
    const turn = <T>(f: () => Promise<T>): Promise<T> => { const p = line.then(f); line = p.catch(() => {}); return p; };
    const place = (name: string, w: Win, p: ProtocolPlace): Promise<void> => turn(async () => { await this.put(job, w, p); await sleep(30, signal); const now = (await c.desktop.windows()).windows.find((y) => y.hwnd === w.hwnd); placed.push({ name, place: p, hwnd: w.hwnd, rect: now?.rect ?? [] }); });
    const wait = async (name: string): Promise<Win> => {
      for (;;) {
        await sleep(40, signal); const now = (await c.desktop.windows()).windows, l = this.named(name, now).filter((w) => !given.has(w.hwnd)), fresh = l.find((w) => !had.has(w.hwnd)); if (fresh) { given.add(fresh.hwnd); open.delete(name); return fresh; }
        if (Date.now() - t0 > 1500 && l[0]) { given.add(l[0].hwnd); open.delete(name); return l[0]; } // it has one window only and brought that one
        const other = now.filter((w) => w.title && !had.has(w.hwnd) && !given.has(w.hwnd) && !w.admin && !isOwnPage(w) && !/^explorer\.exe$/i.test(w.app) && !list.some((y) => y.s.name !== name && this.named(y.s.name, [w]).length)); // a folder, or a second window of a neighbour in the list, is not it
        const like = other.filter((w) => akin(name, w)), one = like.length === 1 ? like[0] : undefined; if (Date.now() - t0 > 2500 && one) { given.add(one.hwnd); open.delete(name); return one; } // "Telegram Desktop" calls its window and its program just Telegram. Any other new window proves nothing: that was a tick for a program that never came
        if (Date.now() - t0 > this.windowMs) throw new Error('its window did not come in time');
      }
    };
    const jobs = list.map(({ s, i }) => {
      let go!: (a: Act | Error) => void; const mine = new Promise<Act | Error>((r) => { go = r; });
      const done = row(i, async () => {
        const t = target(s.name, x); if (!t.act) { go(new Error('')); throw new Error(t.which ? `it can mean ${t.which.join(' or ')}` : 'it is not on this laptop'); }
        const a = await mine; if (a instanceof Error) throw a; await all; if (a.do === 'app') { open.add(s.name); const w = await wait(s.name).finally(() => open.delete(s.name)); if (s.place) await place(s.name, w, s.place); return; }
        if (a.do === 'front') { const w = this.named(s.name, start)[0] ?? start.find((y) => y.app === a.app); if (s.place && w) await place(s.name, w, s.place); return 'was open already'; }
        if (!s.place) return; for (const end = Date.now() + 10_000; ; await sleep(50, signal)) { const w = await c.desktop.windows(), f = w.windows.find((y) => y.hwnd === w.front && !isOwnPage(y)); if (f && (a.do === 'site' || a.do === 'open' ? BROWSERS.test(f.app) : !had.has(f.hwnd))) { await place(s.name, f, s.place); return; } if (Date.now() > end) throw new Error('it did not come to the front'); }
      });
      return { s, go, done, act: target(s.name, x).act };
    });
    for (const j of jobs) { if (!j.act) continue; try { signal.throwIfAborted(); await calm(); await this.twice(() => job.act(j.act!, job.by), c, signal); if (j.act.do === 'folder' || j.act.do === 'path') { const what = await c.landed(signal); if (what) throw new Error('it did not come to the front'); } j.go(j.act); } catch (e) { j.go(e instanceof Error ? e : new Error(String(e))); } }
    fired(); const ok = (await Promise.all(jobs.map((j) => j.done))).every(Boolean);
    // Some programs put their window back where it was last time, or replace a first small window. So look once more, and put it right.
    for (let n = 0; n < 2 && placed.length && !signal.aborted; n++) { await sleep(250, signal); const now = (await c.desktop.windows()).windows; for (const p of placed.filter((y) => y.place !== 'min')) { const w = now.find((y) => y.hwnd === p.hwnd) ?? this.named(p.name, now).find((y) => !placed.some((q) => q.hwnd === y.hwnd)); if (!w || (w.hwnd === p.hwnd && String(w.rect) === String(p.rect))) continue; await this.put(job, w, p.place).catch(() => {}); p.hwnd = w.hwnd; p.rect = (await c.desktop.windows()).windows.find((y) => y.hwnd === w.hwnd)?.rect ?? []; } }
    return ok;
  }
  private closable(all: Win[]): { can: Win[]; not: Win[] } { const l = all.filter((w) => w.title && !isOwnPage(w) && !/^(progman|workerw|shell_traywnd)$/i.test(w.class) && !/^(textinputhost|shellexperiencehost|searchhost|startmenuexperiencehost|lockapp|jarvis-hands)\.exe$/i.test(w.app)), no = (w: Win): boolean => w.admin || offLimits({ ...w, program: w as Program }); return { can: l.filter((w) => !no(w)), not: l.filter(no) }; }
  /** Asks each window to close, as its X does, and looks which ones are still there. Unsaved work is never thrown away: the program asks the owner. */
  private async shut(s: Extract<ProtocolStep, { do: 'close' | 'closeAll' }>, c: ScreenControl, job: Hand, main: RunHandle, signal: AbortSignal, alone: boolean): Promise<string> {
    const all = (await c.desktop.windows()).windows; let list: Win[], not: Win[] = [];
    if (s.do === 'closeAll') { const l = this.closable(all); list = s.mine ? l.can.filter((w) => this.opened.has(w.hwnd)) : l.can; not = s.mine ? [] : l.not; if (!list.length) return 'Nothing was open.'; }
    else {
      list = this.closable(this.named(s.name, all)).can;
      if (!list.length) { const h = siteNamed(s.name) ? instant(`close ${s.name}`, await this.around()) : null; if (h?.kind !== 'do' || h.acts[0]?.do !== 'closeSite') return 'It was not open.'; if (alone) throw new Skip('it needs you, so I do not do it by myself'); await job.act(h.acts[0], job.by); return /no |not /i.test(job.saidBack ?? '') ? 'It was not open.' : ''; }
    }
    const name = (w: Win): string => windowNames(w.app, w.title)[0] ?? w.app.replace(/\.exe$/i, ''), titles = list.map((w) => w.title.slice(0, 120));
    if (alone || job.by !== 'owner') await this.x.gate.execute({ tool: 'protocol_close', args: { windows: titles }, risk: 2, kind: 'unclear', reversible: false, preview: `Close ${list.length === 1 ? 'this window' : `these ${list.length} windows`}?\n${titles.join('\n')}\nA program with unsaved work asks you first.`, binding: JSON.stringify(list.map((w) => w.hwnd)) }, { runId: main.id, origin: main.origin, labels: main.labels, signal }, () => {}, { title: `Close ${list.length === 1 ? titles[0]! : `${list.length} windows`}?` });
    const refused: string[] = []; for (const w of list) { try { await c.act({ do: 'window', what: 'close', windowId: String(w.hwnd) }, 'desktop', { run: main, by: 'owner', ownerText: main.ownerText ?? '', signal }); } catch (e) { if (signal.aborted || e instanceof Stopped) throw e; refused.push(name(w)); } }
    let left = list; for (const end = Date.now() + 4000; ; await sleep(60, signal)) { const now = new Set((await c.desktop.windows()).windows.map((w) => w.hwnd)); left = list.filter((w) => now.has(w.hwnd)); if (!left.length || Date.now() > end) break; }
    if (left.length) throw new Error(`still open: ${[...new Set(left.map(name))].join(', ')}. ${left.length === 1 ? 'It' : 'They'} probably ask${left.length === 1 ? 's' : ''} whether to save your work`);
    return `Closed ${list.length === 1 ? 'one window' : `${list.length} windows`}.${not.length ? ` Left open, because I may not touch it: ${[...new Set(not.map(name))].join(', ')}.` : ''}`;
  }

  /* ---------- without effect ---------- */
  /** What would happen now. Looks at the list of programs and windows, and touches nothing. */
  async rehearse(p: Protocol): Promise<ProtocolTry> {
    const c = this.control(), x = await this.around(), all = c ? (await c.desktop.windows()).windows : []; const at = (s: { place?: ProtocolPlace }): string => (s.place ? ' and puts it in its place' : ''), rows: ProtocolTry['rows'] = [];
    for (const s of p.steps) {
      let note = 'works', ok = true; const no = (why: string): void => { ok = false; note = why; };
      if (KIND[s.do] === 'screen' && !c) no('Screen control is not running here.');
      else if (s.do === 'open') { const t = target(s.name, x); if (!t.act) no(t.which ? `Can mean ${t.which.join(' or ')}.` : 'This is not on the laptop.'); else note = t.act.do === 'front' ? `Is open. Brings it to the front${at(s)}.` : t.act.do === 'site' ? `Opens the page${at(s)}.` : `Starts it${at(s)}.`; }
      else if (s.do === 'place') note = this.named(s.name, all).length ? 'Moves its window.' : 'Is not open now. It must be open before this step.'; else if (s.do === 'close') { const n = this.closable(this.named(s.name, all)).can.length; note = n ? `Closes ${n === 1 ? 'one window' : `${n} windows`}.` : 'Is not open now, so there is nothing to do.'; }
      else if (s.do === 'closeAll') { const l = this.closable(all).can.filter((w) => !s.mine || this.opened.has(w.hwnd)); note = l.length ? `Closes: ${[...new Set(l.map((w) => windowNames(w.app, w.title)[0] ?? w.app))].join(', ')}.` : 'Nothing is open now.'; }
      else if (s.do === 'order') { const h = instant(s.words, x); if (h?.kind !== 'do') note = 'Depends on what is open then.'; else if (h.acts.some((a) => a.do === 'finish' || a.do === 'chat')) note = 'Prepares it, shows you everything, and sends only after your yes.'; }
      else if (s.do === 'event') { if (!shareTools.get(this.x).cals.list().length) no('No calendar is connected. Add its link in Settings.'); } else if (s.do === 'sort') { const u = this.x.tools.usable('sort_downloads'); if (u !== true) no(u); else note = 'Shows you the list and asks once.'; }
      else if (s.do === 'brightness' || s.do === 'volume' || s.do === 'lock' || s.do === 'media') { const n = s.do === 'volume' ? this.has('volume', 'set_volume') : s.do === 'media' ? this.has('media', 'media_control') : s.do === 'lock' ? 'lock_laptop' : 'set_brightness', u = this.x.tools.usable(n); if (u !== true) no(u); }
      rows.push({ text: s.text, note, ok });
    } return { rows };
  }
}
/** One short, honest answer: what is said, then what did not work and why. */
export function summary(run: ProtocolRun, said: string[]): string {
  const n = run.rows.length, done = run.rows.filter((r) => r.state === 'done').length, bad = run.rows.filter((r) => r.state !== 'done'), time = run.ms === undefined ? '' : ` in ${secs(run.ms)}`, tail = said.length ? ` ${said.join(' ')}` : '';
  if (run.state === 'stopped') return `${run.name}: stopped. ${done} of ${n} ${n === 1 ? 'step was' : 'steps were'} done.${tail}`;
  if (!bad.length) return `${run.name}: ${n === 1 ? 'done' : `all ${n} steps done`}${time}.${tail}`;
  return `${run.name}: ${done} of ${n} ${n === 1 ? 'steps' : 'steps'} done${time}. Not done: ${bad.map((r) => `${r.text} (${(r.note ?? 'no reason known').replace(/\.$/, '')})`).join('; ')}.${tail}`;
}
