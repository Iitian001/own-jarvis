/** The one way to the mouse, the keyboard and Jarvis's browser: fact -> review -> gate -> act. Nothing outside this file calls a driver's emit(). */
import type { Memory } from '../blender/hand.ts';
import { drive, type Clip, type Order } from '../blender/seat.ts';
import { ALWAYS_ASK, type Control, type GateAction, type Lane, type Look, type RunHandle, type ScreenState, type ScreenStatus, type Verdict } from '../../shared/index.ts';
import { normalUrl } from '../core/gate.ts';
import type { ModuleContext, ServiceMap } from '../core/module.ts';
import type { HandsApi, Msg } from './hands.ts';
import { laptop } from '../tools/os/os.ts';
import { Desktop, isOwnPage, maybeDone, type Strip, type Tab, type Win } from './desktop.ts';
import { extras, fields } from './extras.ts';
import { findPlace } from './find.ts';
import { programId } from './programs.ts';
import { block, BROWSERS, chord, describe, fileName, goes, inFolder, gateAction, host, norm, OFFICE, offLimits, one, ownWords, freely, review, theirs, type Policy } from './review.ts';
import { Moved, OwnerMoved, Pressed, Refused, Replan, sleep, Stopped, type By, type Driver, type Found, type Program, type Step, type Who } from './types.ts';

/** How long a program that was started counts as still coming. */
const AGAIN = 25_000;
const SETTINGS = /^(applicationframehost|systemsettings)\.exe$/i;
/** The same site: the name that was asked for, with or without "www." or another name in front of it. */
const sameSite = (a?: string, b?: string): boolean => { const x = host(a).replace(/^www\./, ''), y = host(b).replace(/^www\./, ''); return !!x && !!y && (x === y || x.endsWith('.' + y) || y.endsWith('.' + x)); };
export type BrowserLane = Driver & { close(): Promise<void>; readonly open: boolean };
type Task = { run: RunHandle; label: string; ctl: AbortController };
const REST = 1200;
/** How long Excel may take after a jump until the formula bar shows the new cell. */
const LATE = 500;
/** A tab shows the page title without the browser's name. */
const pageTitle = (t: string): string => t.replace(/ [-–—] (Google Chrome|Mozilla Firefox|Brave|Opera|Vivaldi|(\w+ [-–—] )?Microsoft\S* Edge)$/, '').replace(/ and \d+ more pages?$/, '');
/** The window's title without a number of new messages or a "changed" star in front. */
const calmTitle = (t: string): string => t.replace(/^[*•]?\s*(\(\d+\+?\)\s*)?/, '');
/** The same control in the same place of the same window. */
/** "Tick Breakfast and Airport pickup, untick Parking": every box, and what it becomes. */
const ticks = (l: string[]): string => { const by = new Map<string, string[]>(); for (const x of l) { const [, how, name] = /^(\w+) "(.*)"$/s.exec(x)!; by.set(how!, [...(by.get(how!) ?? []), name!.slice(0, 40)]); } return [...by].map(([how, n], i) => `${i ? how.toLowerCase() : how} ${n.length > 1 ? `${n.slice(0, -1).join(', ')} and ${n.at(-1)}` : n[0]}`).join(', '); };
const spot = (f: Found): string => JSON.stringify([f.lane, f.app, f.program?.pkg ?? '', f.program?.path ?? '', f.ticket.windowId ?? '', f.url ?? '', f.id, f.role, f.labels, f.href ?? '', f.secret, f.editable, f.opaque, ...(f.ticked === undefined ? [] : [f.ticked])]);
/** What a step does, apart from where. */
const deed = (s: Step): string => { switch (s.do) { case 'press': return `press ${s.button ?? 'left'} ${s.count ?? 1}`; case 'type': return `type ${s.replace !== false && !!s.into} ${s.text}`; case 'keys': return `keys ${s.chord}`; case 'scroll': return `scroll ${s.dy}`; default: return JSON.stringify(s); } };
const pressed = (f: Found): string => JSON.stringify([f.lane, f.app, f.role, f.name]);
const lines = (c = ''): string[] => c.split('\n').filter(Boolean);
/** One yes for several steps: exactly these, in this order, in this window, once. */
type Cover = { run: RunHandle; list: { s: Step; f: Found }[]; i: number; until: number; seen: Set<string>; title: string; typed: { name: string; text: string; whole: boolean }[] };

/** Goes to whatever has the cursor. */
export const loose = (s: Step): boolean => s.do === 'keys' || (s.do === 'type' && !s.into);
/** the only program where together() takes a chain, and the keys that put the cursor somewhere and let go of what was marked */
const WORD = /^winword(\.exe)?$/i, SETS = /^(ctrl\+)?(up|down|left|right|home|end)$/;
const office = (f: Found): boolean => f.lane === 'desktop' && OFFICE.test(f.app.replace(/\.exe$/i, ''));
/** Editors with one document per window or tab. Word and Excel have their own rules (OFFICE). */
const PADS = /^(notepad|wordpad)(\.exe)?$/i;
/** A new document without a name, by the title of its window. English only: under another language nothing counts as new, and Jarvis says so and types nothing. */
const NEW = /^(untitled|document)( - |$)/i;
/** Only line ends: nothing stands there. And one way to write a line end, so two readings can be compared. */
const bare = (t: string): boolean => !/[^\r\n]/.test(t), even = (t: string): string => t.replace(/\r\n?/g, '\n');
/** Keys that change the text where the cursor is and never bring another document. After every other key the text must still be the same to be Jarvis's own. */
const EDITS = /^((shift\+)?enter|tab|space|backspace|delete|ctrl\+(v|x|z|y|backspace|delete))$/;
/** Keys that mark text, and keys after which nothing is marked any more: they move the cursor or write over the mark. After every other key (a copy, a save, a search) the text is still marked, and the next letter would replace it. */
const MARKS = /^(ctrl\+a|(ctrl\+)?shift\+(up|down|left|right|home|end|pageup|pagedown))$/, UNMARKS = /^((ctrl\+)?(up|down|left|right|home|end|pageup|pagedown)|(ctrl\+)?(backspace|delete)|ctrl\+[vx]|(shift\+)?enter|space)$/;
/** How many letters two texts share at the start, and at the end. */
const shared = (a: string, b: string): [number, number] => { const n = Math.min(a.length, b.length); let i = 0, j = 0; while (i < n && a[i] === b[i]) i++; while (j < n && a[a.length - 1 - j] === b[b.length - 1 - j]) j++; return [i, j]; };
/** `now` is `was` with exactly `put` written at one place, over marked text or not. Anything else means the text is not the one Jarvis left: another tab, or another hand. */
export const wrote = (was: string, now: string, put: string): boolean => {
  const rest = now.length - put.length, [a, b] = shared(was, now); if (rest < 0 || rest > was.length) return false;
  for (let p = Math.max(0, rest - b), n = 0; p <= Math.min(a, rest) && n < 4096; p++, n++) if (now.startsWith(put, p)) return true; return false;
};
/** `now` is `was` with something put in at one place, or something taken out at one place: what one key does. */
export const edited = (was: string, now: string): boolean => { const [a, b] = shared(was, now); return a + b >= Math.min(was.length, now.length); };
/** Said when no new, empty document could be made sure of. It never repeats what stands in the one that is there. */
const NO_PAPER = (app: string, empty = false): string => `I typed nothing: ${/^wordpad/i.test(app) ? 'WordPad' : 'Notepad'} shows ${empty ? 'an empty document, but its title does not tell me that it is a new one and not a file of yours' : 'a document of yours, and I could not make sure of a new, empty one to write in'}.`;
/** The conversation a piece of work belongs to, or that work alone. */
const talk = (run: RunHandle): string => run.conversationId ?? run.id;
export class ScreenControl {
  readonly desktop: Desktop; readonly browser: BrowserLane; readonly hands: HandsApi; private x: ModuleContext;
  private task?: Task; /** work that holds still because nobody watches yet; Stop ends it too */ private waiting?: Task; private queue: Promise<unknown> = Promise.resolve(); private state: ScreenState = 'off'; private note?: string; private broken?: string; private held = false; private stoppedRuns = new WeakSet<RunHandle>();
  /** How long a prepared page may take to show the message and its Send button. */ pageWaitMs = 15_000;
  /** How long a program may take to come to the front after it was opened. */ openWaitMs = 10_000;
  /** How long the screen may stay locked, or a permission window of Windows open, before the work ends. */ lockWaitMs = 30_000;
  /** How long the owner has to answer a question about the screen, and how long a yes for several steps lasts. */ askMs = 2 * 60_000;
  private cover?: Cover;
  /** Something was just opened from this window. Until the new window is in front, nothing may be pressed or typed: it would land in the old one. */
  /** An address, a program or a file is on its way and its window is not here yet. */ get coming(): boolean { return !!this.opening; }
  /** Its address was seen in the window it belongs to: nothing waits for it any more. */ here(): void { if (this.opening?.web) { this.opening = this.late = undefined; this.came = Date.now(); } }
  private opening?: { what: string; /** the full path of a file that was opened */ file?: string; web: boolean; /** the address that was asked for */ url?: string; /** a page of Windows Settings */ settings: boolean; path: boolean; hwnd: number; title: string; /** the windows that were there before, with their titles */ had: Map<number, string>; /** how often and when we fetched its window from behind another */ tries: number; next: number; /** when it was opened */ at: number; /** the browser windows that were there before were gone through once */ swept?: boolean; /** the conversation that started a program by its name */ talk?: string }; /** when something last came to the front because of us */ private came = 0;
  /** Programs started a moment ago, by name. Word takes seconds to show its window: whoever asks again meanwhile gets that one, never a second (the owner saw it open three or four times, 29 Dec 2026). */
  private started = new Map<string, NonNullable<ScreenControl['opening']>>();
  /** A page that did not come while one look waited: its browser may need longer, so each later look tries once more. */ private late?: ScreenControl['opening'];
  /** Windows kept another window in front of the browser that got the page opened last. Whoever tells the owner says so. */ kept = false; /** the run that just opened the name of a file or folder for writing, and did nothing but type since */ private naming?: RunHandle;
  /** when our own last step was done, and where a step of ours marked text and none has written or set the cursor since: "window field" */ private acted = 0; private marked = new Set<string>();
  /** How long Jarvis's own document stays its own after its last step there, and how long an editor it fetched still owes a new document. */ paperMs = 10 * 60_000;
  /** Jarvis's own document: all its text as it stood after Jarvis's last step there. A window that shows other text shows somebody else's document, also when it is the same window. */ private paper?: { talk: string; hwnd: string; text: string; until: number; /** its text field, and the title of its window without the star: another tab of the same window can hold the same words */ ref?: string; title: string };
  /** Editors Jarvis itself started or brought to the front, and has not written in since. What they show is the owner's: tabs of last time, a file that was open. */ private fetched = new Map<string, { talk: string; until: number }>();
  /** A conversation asked for an editor, and the windows that were there then: until its window has come. The wait for it can end before that (a slow start, a step for another window in between): an editor window that was not there then is still one Jarvis fetched. */ private wanted?: { talk: string; had: Set<number>; until: number };
  private linger?: NodeJS.Timeout; private watchOff?: NodeJS.Timeout; private frontWin?: { app: string; title: string }; private asked = new Map<string, string>(); private halts = 0; /** letters of the owner's own words a run has typed */ private typed = new WeakMap<RunHandle, number>();
  /** The run that used the hands last, until it ends; and runs whose picture of the screen is out of date because other work came in between. */
  private lately?: RunHandle; private stale = new WeakSet<RunHandle>(); private used = new WeakSet<RunHandle>(); private fronts = 0;

  constructor(x: ModuleContext, hands: HandsApi, browser: BrowserLane) {
    this.x = x; this.hands = hands; this.browser = browser; this.desktop = new Desktop(hands);
    hands.on('stopped', (m) => { if (m.why === 'esc esc') this.stop('You pressed Esc twice.'); });
    hands.on('front', () => void this.readFront());
    hands.on('gone', () => this.publish()); hands.on('watching', () => { this.broken = undefined; this.seen = true; if (this.state === 'unavailable') this.set('ready'); else this.publish(); }); hands.on('watcher_gone', () => this.publish());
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
  /** Has the owner used neither mouse nor keyboard since Jarvis did something last? Then what "undo" takes back is Jarvis's own. */
  async untouched(): Promise<boolean> { const s = await this.hands.ask('status'); return !s.err && !!s.watched && !s.paused && s.owner + s.foreign === this.inputs; }
  /** Owner input counted by the helper up to the last time we looked at it. More than this = the owner did something since. */
  private inputs = 0;
  private last = '';
  publish(): void {
    const s = this.status(), j = JSON.stringify(s); if (j === this.last) return; this.last = j; this.x.bus.emit({ type: 'screen.status', status: s });
    this.x.health.set({ part: 'screen', label: 'Screen control', status: s.state === 'off' ? 'off' : s.state === 'unavailable' ? 'needs-setup' : 'ok', detail: s.state === 'unavailable' || s.state === 'off' ? s.note : 'Your mouse or keyboard pauses it. Esc twice stops it.' });
  }
  private toldSlow = 0;
  /** A page needs long: the owner hears that Jarvis waits for it, once. */
  slow(): void { if (Date.now() - this.toldSlow < 40_000) return; this.toldSlow = Date.now(); this.x.bus.emit({ type: 'notice', level: 'info', text: 'The page loads slowly. I am waiting for it.' }); }
  /** Right after a start the list of programs is still being read. Waits for it, but never longer than `ms`. False: it is not there yet. */
  async programs(ms: number): Promise<boolean> {
    if (this.desktop.knownApps.length) return true; if (!this.x.settings.get().screen.enabled) return false; let t: NodeJS.Timeout | undefined;
    const load = (async () => { if (!this.hands.watching && !(await this.start())) return; await this.desktop.apps(); })().catch(() => {}); await Promise.race([load, new Promise((r) => { t = setTimeout(r, ms); t.unref(); })]); clearTimeout(t); return this.desktop.knownApps.length > 0;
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
  private seen = false;
  /** It works, or it worked and is being started again right now: work then waits for it. */
  get able(): boolean { return this.state !== 'off' && (this.hands.watching || (this.seen && !this.broken)); }
  get busy(): boolean { return !!this.task; }
  get heldByOwner(): boolean { return this.held; }
  /** Owner's Stop, Esc twice, kill switch. Ends the running work, also the chat turn that asked for it. */
  stop(why: string): void {
    this.halts++; void this.hands.ask('stop'); const t = this.task ?? this.waiting ?? (this.lately && { run: this.lately, ctl: undefined }); this.held = false; this.lately = undefined; this.cover = undefined;
    if (t) { this.stoppedRuns.add(t.run); t.ctl?.abort(new Stopped(why)); t.run.stop(why); this.x.audit.add('owner', 'screen.stop', { why }, { runId: t.run.id }); }
    this.set('stopped', why);
  }
  /** The switch in Settings works at once, also in the middle of something and while a question is open. */
  switched(on: boolean): void { if (on === (this.state !== 'off')) return; if (on) { void this.start(); return; } if (this.task) this.stop('Screen control was switched off.'); this.set('off', 'Screen control is switched off in Settings.'); }
  /** Owner's Pause: hold still until Resume. */
  pause(): void { this.held = true; this.cover = undefined; void this.hands.ask('pause'); this.set('owner-has-control', 'Paused. Press Resume when you are ready.'); }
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
      const ctl = new AbortController(); if (!this.hands.watching) { this.waiting = { run, label, ctl }; try { if (!(await this.start())) { await this.sight(AbortSignal.any([signal, ctl.signal])); ctl.signal.throwIfAborted(); this.broken = undefined; this.set('ready'); } ctl.signal.throwIfAborted(); } finally { this.waiting = undefined; } }
      clearTimeout(this.linger); this.task = { run, label, ctl }; this.held = false; if (this.lately !== run) { this.opening = this.late = this.cover = undefined; this.kept = false; }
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

  /** The watcher is not heard. Holds still until it is, and says why only when that lasts. True: the helper or the watcher is a new one, so the owner may have done something unseen. After a short gap the helper's own count of the owner's input still tells. */
  private async sight(signal: AbortSignal): Promise<boolean> {
    const pair = () => `${this.hands.pid} ${this.hands.watcherPid}`, was = pair(); if (this.task && this.state === 'running') this.set('owner-has-control', 'I cannot see your mouse and keyboard for a moment, so I hold still.');
    try { await this.hands.steady(signal); } catch (e) { signal.throwIfAborted(); throw new Refused('now', e instanceof Error ? e.message : String(e)); } return pair() !== was;
  }
  /** Holds still while the owner uses the mouse or keyboard, or while a question is open. Says what it waited for. */
  async clear(signal: AbortSignal): Promise<'owner' | 'question' | false> {
    let waited: 'owner' | 'question' | false = false, locked = 0;
    for (;;) {
      signal.throwIfAborted(); const s: Msg = await this.hands.ask('status', {}, 5000);
      if (s.stopped) throw new Stopped('Stopped.');
      if (s.err || !s.watched) { if (await this.sight(signal)) waited = 'owner'; continue; }
      if (s.desktop_ok === false) { if (++locked * 100 > this.lockWaitMs) throw new Refused('now', 'The screen is locked, or Windows is asking for permission.'); waited = 'owner'; if (this.state !== 'owner-has-control') this.set('owner-has-control', 'The screen is locked, or Windows is asking for permission. I go on after that.'); await sleep(100, signal); continue; }
      if (this.x.gate.pending > 0) { waited ||= 'question'; this.publish(); await sleep(40, signal); continue; }
      if (this.held) { waited = 'owner'; await sleep(80, signal); continue; }
      if (this.x.services.tryGet('overlay')?.typing) { waited = 'owner'; if (this.state !== 'owner-has-control') this.set('owner-has-control', 'You are typing to me. I go on after that.'); await sleep(80, signal); continue; } // our keys would land in the command bar
      if (!s.paused && s.owner + s.foreign === this.inputs) { if (this.state === 'owner-has-control' && this.task) this.set('running'); return waited; }
      waited = 'owner'; if (this.state !== 'owner-has-control') this.set('owner-has-control', 'You have control. I go on when you stop moving.');
      for (let n = s.owner + s.foreign, still = Date.now(); Date.now() - still < REST; ) { await sleep(60, signal); const t = await this.hands.ask('status'); if (t.stopped) throw new Stopped('Stopped.'); if (t.err) break; if (t.owner + t.foreign !== n) { n = t.owner + t.foreign; still = Date.now(); } this.inputs = n; }
      if (!this.held) await this.hands.ask('resume');
    }
  }

  /** After an answer: the owner may have gone on typing somewhere else. Their click on the answer is over at once; wait until nothing has moved for a moment. */
  private async quiet(signal: AbortSignal, ms = 350): Promise<void> {
    for (let n = -1, since = Date.now(); ; await sleep(40, signal)) { const s = await this.hands.ask('status'); if (s.stopped) throw new Stopped('Stopped.'); if (s.err) return; const k = (s.owner ?? 0) + (s.foreign ?? 0); if (k !== n) { if (n >= 0) since = Date.now(); n = k; } if (Date.now() - since >= ms) { this.inputs = n; if (s.paused && !this.held) await this.hands.ask('resume'); return; } }
  }

  /* ---------- web versions in the owner's own browser ---------- */
  /** Goes to a tab that is already open, so there is never a second copy. The title only says where to look; the address decides. undefined: no such tab, or the browser does not tell. */
  async visit(o: { name: string; /** only one copy of it may be open: a second one signs the first out */ once?: boolean; titled(tab: string): boolean; fits(url: string): boolean }, who: Who): Promise<(Strip & { /** it was the tab the owner had before their eyes */ shown: boolean; /** windows of browsers behind it that also seem to show this service */ others: number }) | undefined> {
    const { run, signal } = who, d = this.desktop, up = new Set<number>(); // minimised windows that were fetched to look, and are not the one
    const found = await this.x.gate.execute({ tool: 'screen', args: { step: { do: 'tab', name: o.name }, lane: 'desktop' }, risk: 1, kind: 'local', reversible: true, preview: `Go to the open ${o.name} tab` }, { runId: run.id, origin: run.origin, labels: run.labels, signal, agentId: run.agentId }, async () => {
      await this.clear(signal); this.cover = undefined; await this.arrived(signal, this.openWaitMs); const w = await d.windows(), others = (h: number): number => w.windows.filter((x) => x.hwnd !== h && x.hwnd !== w.front && BROWSERS.test(x.app) && !x.admin && o.titled(x.title) && !isOwnPage(x)).length, hint = (x: Win): number => (x.hwnd === w.front ? 4 : 0) + (o.titled(x.title) ? 2 : 0) + (x.min ? 0 : 1);
      for (const b of w.windows.filter((x) => BROWSERS.test(x.app) && !x.admin && (!x.min || o.once || o.titled(x.title))).sort((a, b) => hint(b) - hint(a)).slice(0, 6)) { // fetching a minimised window puts it back on the screen: only when its title names the service, or when a second copy would do harm
        try {
          if (b.min) up.add(b.hwnd); await d.raise(b.hwnd, signal); const s = await d.strip(signal); if (s.hwnd !== b.hwnd) continue; if (s.url && o.fits(s.url)) { up.delete(b.hwnd); return { ...s, shown: b.hwnd === w.front, others: others(b.hwnd) }; }
          const from = s.tabs.find((t) => t.on), may = s.tabs.filter((t) => !t.on && o.titled(t.name)).slice(0, 4); if (!s.tabs.length) continue;
          for (const t of may) { const url = await d.showTab(t.id, o.fits, signal); if (url && o.fits(url)) { up.delete(b.hwnd); return { ...(await d.strip(signal)), shown: false, others: others(b.hwnd) }; } }
          if (may.length && from) await d.showTab(from.id, () => true, signal, 600); // none of them was it
        } catch (e) { if (!(e instanceof Replan)) throw e; }
      }
      // It is open nowhere, so a new tab comes next, and Windows gives it to the browser used last: that must be the one the owner had, not the one looked through last.
      const mine = w.windows.find((x) => BROWSERS.test(x.app) && !x.admin && !x.min); if (mine && (await d.windows()).front !== mine.hwnd) try { await d.raise(mine.hwnd, signal); } catch (e) { if (!(e instanceof Replan)) throw e; }
      return undefined;
    });
    for (const h of up) try { await this.act({ do: 'window', what: 'min', windowId: String(h) }, 'desktop', who); } catch (e) { if (!(e instanceof Replan)) throw e; } // back where the owner had it
    return found;
  }
  /** Closes the one tab that shows this service, and only when its address says so at the last moment. Never the last tab of a window: a new one is opened first. A number: so many are open, and one of them is in front now; asked again, that one is closed. */
  async closeTab(o: { name: string; titled(tab: string): boolean; fits(url: string): boolean }, who: Who): Promise<'closed' | 'none' | 'unsure' | 'open' | number> {
    if (who.by !== 'owner') throw new Refused('block', 'Only you can ask me to close a tab.'); const { run, signal } = who, d = this.desktop, at = await this.visit(o, who); if (!at) return 'none';
    const mine = at.tabs.find((t) => t.on);
    if (!mine) { // a web app in a window of its own has no tabs and no browser name in its title
      if (at.tabs.length || pageTitle(at.title) !== at.title || !/^(chrome|msedge|brave)\.exe$/i.test(at.app)) return 'unsure'; await this.act({ do: 'window', what: 'close', windowId: String(at.hwnd) }, 'desktop', who); return 'closed';
    }
    const before = this.offered; this.offered = undefined;
    if (!at.shown && !(before && before.hwnd === at.hwnd && before.id === mine.id && Date.now() < before.until)) { // not what the owner had before their eyes: then it must be the only one
      const n = await this.x.gate.execute({ tool: 'screen', args: { step: { do: 'tab', name: o.name }, lane: 'desktop' }, risk: 1, kind: 'local', reversible: true, preview: `Look for other ${o.name} tabs` }, { runId: run.id, origin: run.origin, labels: run.labels, signal, agentId: run.agentId }, async () => {
        let n = 1 + at.others; for (const t of at.tabs.filter((t) => t.id !== mine.id && o.titled(t.name)).slice(0, 6)) { await this.clear(signal); const url = await d.showTab(t.id, o.fits, signal, 1500); if (url && o.fits(url)) n++; } if (at.tabs.some((t) => t.id !== mine.id && o.titled(t.name))) await d.showTab(mine.id, o.fits, signal); return n; });
      if (n > 1) { this.offered = { hwnd: at.hwnd, id: mine.id, until: Date.now() + 2 * 60_000 }; return n; }
    }
    if (at.tabs.length === 1) { await this.act({ do: 'keys', chord: 'ctrl+t' }, 'desktop', who); for (const end = Date.now() + 2500; (await d.strip(signal).catch(() => at)).tabs.length < 2; await sleep(40, signal)) if (Date.now() > end) return 'unsure'; const url = await d.showTab(mine.id, o.fits, signal); if (!url || !o.fits(url)) return 'unsure'; }
    return this.x.gate.execute({ tool: 'screen', args: { step: { do: 'close tab', name: o.name }, lane: 'desktop' }, risk: 1, kind: 'local', reversible: true, preview: `Close the ${o.name} tab` }, { runId: run.id, origin: run.origin, labels: run.labels, signal, agentId: run.agentId }, async () => {
      await this.clear(signal); const s: Step = { do: 'keys', chord: 'ctrl+w' }, f = await d.fact(s, signal), now = await d.strip(signal); // the ticket is for this window with this title; the address is read after it
      if (now.hwnd !== at.hwnd || now.tabs.length < 2 || !now.tabs.some((t) => t.on && t.id === mine.id) || !now.url || !o.fits(now.url) || f.ticket.windowId !== String(at.hwnd)) return 'unsure'; await d.emit(s, f, { approved: false, signal });
      for (const end = Date.now() + 2000; Date.now() < end; await sleep(40, signal)) { const t = await d.strip(signal).catch(() => undefined); if (t && !t.tabs.some((x) => x.id === mine.id)) return 'closed'; } return 'open';
    });
  }

  /** Closes the tab in front when it is the browser's own empty page, and only when it still is at the last moment. Never the last tab of a window. */
  async closeEmpty(who: Who): Promise<'closed' | 'open' | 'last' | 'other'> {
    if (who.by !== 'owner') throw new Refused('block', 'Only you can ask me to close a tab.'); const { run, signal } = who, d = this.desktop;
    return this.x.gate.execute({ tool: 'screen', args: { step: { do: 'close tab', name: 'empty' }, lane: 'desktop' }, risk: 1, kind: 'local', reversible: true, preview: 'Close the empty tab' }, { runId: run.id, origin: run.origin, labels: run.labels, signal, agentId: run.agentId }, async () => {
      await this.clear(signal); const s: Step = { do: 'keys', chord: 'ctrl+w' }, f = await d.fact(s, signal), now = await d.strip(signal), on = now.tabs.find((t) => t.on);
      if (!now.empty || !on || !BROWSERS.test(now.app) || f.ticket.windowId !== String(now.hwnd)) return 'other'; if (now.tabs.length < 2) return 'last'; await d.emit(s, f, { approved: false, signal });
      for (const end = Date.now() + 2000; Date.now() < end; await sleep(40, signal)) { const t = await d.strip(signal).catch(() => undefined); if (t && !t.tabs.some((x) => x.id === on.id)) return 'closed'; } return 'open';
    });
  }

  /** Private windows Jarvis opened itself or saw in front. */ private masked = new Set<number>();
  /** Is the browser window in front a private one? What the owner opens from there stays there: a page must never land in the ordinary window, with its history and its accounts, unasked. */
  async hidden(signal: AbortSignal): Promise<boolean> { const w = await this.desktop.windows(), f = w.windows.find((x) => x.hwnd === w.front); for (const h of this.masked) if (!w.windows.some((x) => x.hwnd === h)) this.masked.delete(h); /* Windows gives a number out again */ if (!f || !BROWSERS.test(f.app)) return false; if (this.masked.has(f.hwnd)) return true; const s = (await this.glance(signal, 700)) ?? (await this.glance(signal, 1500)) /* not read is not "ordinary": once more, with patience */; if (s?.hwnd !== f.hwnd || !s.hidden) return false; this.masked.add(f.hwnd); return true; }
  /** Known to be a private window: Jarvis opened it, or saw it in front. */
  veiled(hwnd: number): boolean { return this.masked.has(hwnd); }
  /** A new private window of the browser: the one in front, or the one used last. False: no browser is open. */
  async mask(who: Who): Promise<boolean> {
    const { signal } = who, d = this.desktop, w = await d.windows(), b = w.windows.find((x) => x.hwnd === w.front && BROWSERS.test(x.app)) ?? w.windows.find((x) => BROWSERS.test(x.app) && !x.admin && !isOwnPage(x)); if (!b) return false;
    if (b.hwnd !== w.front) { await this.quiet(signal); await this.clear(signal); await d.raise(b.hwnd, signal); } const had = new Set(w.windows.map((x) => x.hwnd));
    await this.act({ do: 'keys', chord: /^(firefox|librewolf|waterfox|floorp|zen|palemoon)/i.test(b.app) ? 'ctrl+shift+p' : 'ctrl+shift+n' }, 'desktop', who);
    for (const end = Date.now() + 6000; ; await sleep(40, signal)) {
      const n = await d.windows(), f = n.windows.find((x) => x.hwnd === n.front); if (f && !had.has(f.hwnd) && f.app === b.app) { const s = await this.glance(signal, 700); if (s?.hwnd === f.hwnd && (s.empty || s.hidden)) { this.masked.add(f.hwnd); return true; } }
      if (Date.now() > end) throw new Refused('now', 'The private window did not open. Your school or company may have switched it off.');
    }
  }

  /** The press nobody could see the result of, and where the screen stood then: not again before something has changed. */ private unsure = new WeakMap<RunHandle, { what: string; mark: { front: number; gen?: number } }>();
  /** The sites a run has searched already. */ private searched = new WeakMap<RunHandle, Set<string>>();
  private offered?: Tab & { until: number };
  /** Does something in one tab and then gives the owner back the tab and window they were in. */
  async inTab<T>(tab: Tab, who: Who, fn: () => Promise<T>): Promise<T> {
    const { run, signal } = who, d = this.desktop, go = <R>(preview: string, f: () => Promise<R>) => this.x.gate.execute({ tool: 'screen', args: { step: { do: 'tab' }, lane: 'desktop' }, risk: 1, kind: 'local', reversible: true, preview }, { runId: run.id, origin: run.origin, labels: run.labels, signal, agentId: run.agentId }, f);
    const was = await go('Go back to the tab I worked in', async () => { await this.quiet(signal); await this.clear(signal); const w = await d.strip(signal).catch(() => undefined); await d.bring({ title: /./, tab }, signal); return w; }), on = was?.tabs.find((t) => t.on);
    try { return await fn(); } finally { if (was && (was.hwnd !== tab.hwnd || (on && on.id !== tab.id))) await go('Go back to your tab', async () => { await this.clear(signal); await d.raise(was.hwnd, signal); if (on && was.hwnd === tab.hwnd) await d.showTab(on.id, () => true, signal, 300); }).catch(() => {}); }
  }
  /** What was found in Blender's window before: places of buttons, looked at again before each use. */ private bench: Memory = new Map();
  /** The owner's clipboard, for Blender's console. */ clip: Clip = { read: async () => { const c = await laptop().readClipboard(); return c.kind === 'text' ? c.text ?? '' : c.kind === 'empty' ? '' : undefined; }, write: (t) => laptop().writeClipboard(t) };
  /** Where the owner keeps documents, for a scene that is saved. */ documents = async (): Promise<string | undefined> => (await laptop().folders()).documents;
  /** One order in Blender, from the owner's own sentence. One step for the gate, and every key of it is watched over in server/blender/seat.ts. */
  async blend(o: Order, who: Who): Promise<string> {
    if (await this.clear(who.signal) === 'owner') throw new Moved(); if (this.opening) await this.arrived(who.signal, this.openWaitMs); this.cover = undefined; const t0 = performance.now(); let ok = false;
    try { const say = await drive(o, who, { desktop: this.desktop, hands: this.hands, gate: this.x.gate, policy: { ownerText: who.ownerText, by: who.by, ownPort: this.x.config.port }, clear: (s) => this.clear(s), quiet: (s) => this.quiet(s), identify: (f) => this.identify(f), ttlMs: this.askMs, memory: this.bench, documents: () => this.documents(), clip: this.clip, note: (run, text, ms, good) => { this.x.bus.emit({ type: 'screen.action', runId: run.id, text, ms: Math.round(ms), ok: good }); } }); ok = true; return say; }
    finally { this.time('blender', who.by, performance.now() - t0, ok); }
  }
  /** Waits until what was just opened is really in front. False: it did not come. */
  private async arrived(signal: AbortSignal, ms: number, /** only something new counts, not what was in front before */ sure = false): Promise<boolean> {
    const t0 = Date.now(), o = this.opening, name = o?.what.toLowerCase() ?? ''; let peek = 0, showed = 0;
    /** A file is open when its name stands in the title: a program that starts shows a picture or "Opening - Excel" first. Some never say the name; for those a window that stays for a while has to do. */
    const paper = /([^\\/]+?)(?:\.[^.\\/]{1,5})?$/.exec(o?.file ?? '')?.[1]?.toLowerCase() ?? '', titled = (x: Win): boolean => !paper || x.title.toLowerCase().includes(paper), stands = (x: Win): boolean => titled(x) || Date.now() - (showed ||= Date.now()) > 2500;
    /** Notepad or WordPad was asked for, and this window is another program: what follows would be typed into whatever it shows. Their program names are known, so here only the real one counts. */
    const other = (x: Win): boolean => !!o?.talk && PADS.test(o.what) && !PADS.test(x.app);
    for (const end = t0 + ms; o && this.opening === o; await sleep(25, signal)) {
      const w = await this.desktop.windows(), f = w.windows.find((x) => x.hwnd === w.front && x.title && !(o.web && isOwnPage(x))); // our own page changes its title when it asks something
      // For an address, a window that was not there before counts whatever its program is called: a browser we do not know, or something that asks the owner first.
      if (f && !other(f) && (o.web ? (BROWSERS.test(f.app) ? f.hwnd !== o.hwnd || f.title !== o.title : !o.had.has(f.hwnd)) : (f.hwnd !== o.hwnd || (o.path && f.title !== o.title)) && stands(f))) { this.opening = undefined; this.came = Date.now(); this.fetch(o.talk, f); return true; }
      // A browser whose program name is not in our list took the address in a window it had already: its own address field with that site in it says so.
      if (o.web && f && !BROWSERS.test(f.app) && (f.hwnd !== o.hwnd || f.title !== o.title) && Date.now() > peek && !offLimits({ ...f, program: f as Program })) { peek = Date.now() + 150; const s = await this.glance(signal); if (s?.hwnd === f.hwnd && s.bar && sameSite(s.url, o.url)) { this.opening = undefined; this.came = Date.now(); return true; } }
      const fits = (x: Win): boolean => !!x.title && !x.admin && !isOwnPage(x) && x.hwnd !== w.front && !offLimits({ ...x, program: x as Program }), called = (x: Win): boolean => (o.web ? BROWSERS.test(x.app) : o.settings ? SETTINGS.test(x.app) : !o.path && (x.title.toLowerCase().endsWith(name) || x.app.toLowerCase() === name + '.exe'));
      // Windows sometimes keeps the old window in front and opens the new one behind it. Then we fetch it. A window that is still starting may not listen the first time.
      if (o.tries < 5 && Date.now() > o.next) {
        const fresh = w.windows.filter((x) => fits(x) && !o.had.has(x.hwnd)), back = fresh.find(called) ?? (fresh.length === 1 ? fresh[0] : undefined) ?? (o.web || o.path || Date.now() - t0 < 2000 ? undefined : w.windows.find((x) => fits(x) && called(x))); if (back) { o.tries++; o.next = Date.now() + 1000; await this.desktop.raise(back.hwnd, signal).catch((e: unknown) => { if (!(e instanceof Replan)) throw e; }); continue; } }
      // A browser that runs already takes the address as a new tab, and Windows does not always let its window come forward: on the laptop it stayed behind (26 Dec 2026). Then we fetch the window that got the tab.
      // A title that changed since says which one, and that at once. Without one, the browser windows are gone through once, the one used last first. Only the real address proves it; a title never does.
      if (o.web && o.tries < 5) {
        const old = w.windows.filter((x) => fits(x) && called(x) && o.had.has(x.hwnd)), told = old.filter((x) => x.title !== o.had.get(x.hwnd)).slice(0, 1); let sweep = !told.length && old.length > 0 && !o.swept && Date.now() > o.next && !(f && BROWSERS.test(f.app)) && !w.windows.some((x) => fits(x) && !o.had.has(x.hwnd));
        if (sweep && f && !offLimits({ ...f, program: f as Program })) { const s = await this.glance(signal); if (s?.hwnd === f.hwnd && s.bar) { o.swept = true; sweep = false; } } // the window in front is a browser itself, under a name we do not know: nothing is fetched from behind it
        const list = sweep ? old.slice(0, 3) : told;
        if (list.length) {
          o.tries++; if (sweep) o.swept = true;
          for (const b of list) { const ok = await this.shown(b, o.url, signal); if (ok) { this.opening = undefined; this.came = Date.now(); return true; } if (ok === undefined) { this.kept = true; this.opening = undefined; return false; } }
          if (list.length > 1) await this.desktop.raise(list[0]!.hwnd, signal).catch((e: unknown) => { if (!(e instanceof Replan)) throw e; }); // none of them shows it: they stand as they stood
          const now = await this.desktop.windows(); for (const x of now.windows) if (list.some((b) => b.hwnd === x.hwnd)) o.had.set(x.hwnd, x.title); o.hwnd = now.front; o.title = o.had.get(now.front) ?? o.title; continue; // from here on only a change counts
        }
      }
      // It was in front already (the same program, or a page with the same title), so nothing changes.
      if (f && !other(f) && !sure && Date.now() - t0 > (o.web ? 3000 : 700) && (o.web ? BROWSERS.test(f.app) : paper ? titled(f) : !o.path && ((o.settings && SETTINGS.test(f.app)) || f.title.toLowerCase().endsWith(name) || f.app.toLowerCase() === name + '.exe'))) { this.opening = undefined; this.came = Date.now(); this.fetch(o.talk, f); return true; }
      if (Date.now() > end) { this.opening = undefined; if (o.web && Date.now() - o.at < this.openWaitMs) this.late = o; return false; }
    }
    return true;
  }
  /** Brings a browser window that was open before to the front and waits a moment for its address. True: it shows the site that was asked for. False: it shows something else. undefined: Windows kept another window in front. */
  private async shown(b: Win, url: string | undefined, signal: AbortSignal): Promise<boolean | undefined> {
    for (let n = 0; ; n++) try { await this.desktop.raise(b.hwnd, signal); break; } catch (e) { if (!(e instanceof Replan)) throw e; if ((e as { code?: string }).code !== 'not_activated') return false; if (n) return undefined; await sleep(300, signal); }
    for (const end = Date.now() + 1200; ; await sleep(30, signal)) { const s = await this.glance(signal, Math.max(1, end - Date.now())); if (s && s.hwnd !== b.hwnd) return false; if (s?.url && sameSite(s.url, url)) return true; if (Date.now() > end) return false; }
  }
  /** The tabs and the address of the window in front, when they can be read within a moment. A window that cannot be read holds a plain read up for seconds. */
  private async glance(signal: AbortSignal, ms = 300): Promise<Strip | undefined> { const limit = AbortSignal.any([signal, AbortSignal.timeout(ms)]); return this.desktop.strip(limit).catch((e: unknown) => { if (e instanceof Replan || (limit.aborted && !signal.aborted)) return undefined; throw e; }); }

  /** Waits for a program, file or folder that was just started, so nobody is told "done" before its window is there. Pages are not waited for. What did not come, or undefined. */
  /** The same program once more within seconds: true when nothing has to be started. Its new window comes to the front, or it is waited for as before. One that came and was closed again is started again. Who wants a window of its own says so with `since`. */
  private async again(name: string, who: Who): Promise<boolean> {
    const k = norm(name), o = this.started.get(k); if (!o || Date.now() - o.at > AGAIN || o.at < (who.since ?? 0)) { this.started.delete(k); return false; }
    const { appNames, windowNames } = await import('../fastlane/grammar.ts'), names = new Set(appNames(name).map(norm)), l = (await this.desktop.windows()).windows.filter((x) => !o.had.has(x.hwnd) && !isOwnPage(x)), it = l.find((x) => windowNames(x.app, x.title).some((n) => names.has(norm(n))));
    if (it) { const s: Step = { do: 'focus', windowId: String(it.hwnd) }; await this.desktop.emit(s, await this.desktop.fact(s, who.signal), { approved: false, signal: who.signal }); this.opening = this.late = undefined; this.came = Date.now(); this.fetch(talk(who.run), it); return true; }
    if (this.came >= o.at /* it can come within the same millisecond */) { this.started.delete(k); return false; } this.opening = { ...o, tries: 0, next: Date.now() + 900 }; return true;
  }
  async landed(signal: AbortSignal): Promise<string | undefined> { const o = this.opening; return o && !o.web && !(await this.arrived(signal, this.openWaitMs)) ? o.what : undefined; }
  /** Right after a window came up, its text field may still be on its way. Waits for the cursor, and puts it into the only big text field when the program did not. */
  private async cursor(who: Who): Promise<void> {
    if (Date.now() - this.came > 6000) return; const t0 = Date.now(); let tried = false;
    for (;; await sleep(25, who.signal)) {
      const c = (await this.desktop.cursor(who.signal))?.control; if (c && (c.secret || /^(edit|document|combo|spinner)\b/.test(c.role))) return; // one question instead of the whole window: a program that has just started is slow to tell everything
      if (Date.now() - t0 < 200) continue; const l = await this.desktop.look({ signal: who.signal }).catch((e: unknown) => { if (e instanceof Replan) return undefined; throw e; }), at = l?.controls.find((c) => c.focused); if (at && (at.secret || /^(edit|document|combo|spinner)\b/.test(at.role))) return; if (Date.now() - t0 > 4000) return;
      const big = l?.controls.filter((c) => /^document\b/.test(c.role)) ?? []; if (!tried && Date.now() - t0 > 700 && big.length === 1) { tried = true; await this.act({ do: 'press', at: { ref: big[0]!.ref } }, 'desktop', who); }
    }
  }
  /** Keys and loose text, tried again when the field with the cursor was only just drawn: File Explorer builds the field for a name twice. A step refused for that reason did nothing, and every try is judged anew. */
  async steady(s: Step, lane: Lane, who: Who): Promise<Found> { for (let n = 0; ; n++) try { return await this.act(s, lane, who); } catch (e) { if (!(e instanceof Replan) || n > 5 || !/^The target changed/.test(e.message) || !(s.do === 'keys' || (s.do === 'type' && !s.into))) throw e; await sleep(120, who.signal); } }
  /** Puts text into a named field. A window for saving believes only real keys: text that is simply set there can be overlooked. */
  async write(s: Extract<Step, { do: 'type' }>, title: string, lane: Lane, who: Who): Promise<void> {
    const c = lane === 'desktop' && s.into && 'ref' in s.into && s.replace !== false && /^save as$/i.test(title) ? s.into : undefined; if (!c) { await this.steady(s, lane, who); return; }
    // The click only has to put the cursor there. In a window that was just opened it often is there already; then nothing changes, and that is fine as long as it really is.
    // So it is asked first: a click that changes nothing is waited for half a second.
    const there = async (): Promise<boolean> => (await this.desktop.cursor(who.signal))?.control?.ref === c.ref || (await this.desktop.look({ picturesOk: false, signal: who.signal })).controls.some((x) => x.ref === c.ref && x.focused);
    if (!(await there())) await this.act({ do: 'press', at: c }, lane, who).catch(async (e: unknown) => { if ((e as { code?: string }).code !== 'unchanged' || !(await there())) throw e; });
    await this.act({ do: 'keys', chord: 'ctrl+a' }, lane, who); const { into: _, ...typed } = s; await this.act(typed, lane, who);
  }
  /** Typing and keys right after a program opened. The owner's last key press (Enter in the command bar) can arrive a moment later and count as "you have control". Nothing was typed then, so it is tried again, but only while the same window is still in front. */
  async calm<T>(s: Step, lane: Lane, f: () => Promise<T>): Promise<T> {
    const front = async (): Promise<number | undefined> => (lane === 'desktop' && ['press', 'type', 'keys'].includes(s.do) ? (await this.desktop.windows()).front : undefined), was = await front();
    for (let n = 0; ; n++) try { return await f(); } catch (e) { if (!(e instanceof Moved) || n > 3 || was === undefined || (await front()) !== was) throw e; }
  }
  /** The control with this name or AutomationId, waited for while the window is still being drawn. Never a guess between two. */
  async byName(lane: Lane, at: { name?: string; automationId?: string; role?: string }, type: boolean, signal: AbortSignal, ms = 4000): Promise<{ ref: string; title: string }> {
    const asked = at.automationId ?? at.name ?? '';
    for (const end = Date.now() + ms; ; await sleep(60, signal)) {
      const l = await this.look(lane, { signal }), { hit, many } = findPlace(l, at, { type }); if (hit) return { ref: hit.ref, title: l.title };
      if (many) throw new Replan(`More than one "${asked}" is here${many.length > 1 ? `: ${many.slice(0, 4).join(', ')}` : ''}. Use its ref.`); if (Date.now() > end) throw new Replan(`I cannot find "${asked}" on the screen.`);
    }
  }
  async look(lane: Lane, o: { picture?: boolean; /** words only: a page that is still loading looks empty, and a picture of that costs time for nothing */ bare?: boolean; /** every cell on show in Excel */ cells?: boolean; signal: AbortSignal; run?: RunHandle }): Promise<Look> {
    const blocked = lane === 'desktop' && (await this.desktop.windows()).windows.some((w) => !w.min && offLimits({ ...w, program: w as Program }));
    if (o.picture && blocked) throw new Refused('block', 'A password, security or terminal window is open, so I take no picture of the screen.');
    if (lane === 'desktop' && this.opening) await this.arrived(o.signal, Math.min(2500, this.openWaitMs)); // still not there: then the look shows what is
    else if (lane === 'desktop' && this.late) { const late = this.late; this.late = undefined; if (Date.now() - late.at < this.openWaitMs) { this.opening = late; await this.arrived(o.signal, 0); } }
    if (blocked) { const w = await this.desktop.windows(), f = w.windows.find((x) => x.hwnd === w.front); if (f && offLimits({ ...f, program: f as Program })) throw new Refused('block', `${f.app} is off limits.`); } // said before its controls are read: nothing of it is needed, and reading can take seconds
    const l = await this.driver(lane).look({ ...o, picturesOk: !blocked && !o.bare }); if (lane === 'desktop' && offLimits(l)) throw new Refused('block', `${l.app} is off limits.`); this.labels(o.run, l); if (o.run) this.stale.delete(o.run);
    if (l.jpeg) this.x.ws.broadcastBinary(3, l.epoch, Buffer.from(l.jpeg.data, 'base64'));
    return l;
  }
  /** The text of a field. The control list shortens a long one, and then it is read whole from the window. undefined: it cannot be read. `deep`: also ask the window when the list shows no text at all, as with Word. */
  async whole(c: Control, lane: Lane, signal: AbortSignal, deep = false): Promise<string | undefined> {
    if (c.secret) return undefined; const v = c.value; if (v === undefined ? !deep : !/…$/.test(v)) return v; const cut = norm((v ?? '').replace(/…$/, ''));
    const f = await this.driver(lane).fact({ do: 'type', into: { ref: c.ref }, text: '' }, signal, true).catch((e: unknown) => { if (e instanceof Replan) return undefined; throw e; });
    return fields(f?.content).find(([n, x]) => (n === norm(c.name) || n === 'field') && norm(x).startsWith(cut) && !/…$/.test(x) && x !== '(cannot read)')?.[1];
  }
  /** Whatever is on screen is private, and it is outside text. */
  labels(run: RunHandle | undefined, l: Pick<Look, 'url'>): void { run?.mark({ private: true, untrusted: true, sites: [host(l.url) || 'laptop'] }); }

  /** What a step would touch. In Word and Excel the text that stands there now must be known, not guessed: Word's list of controls shows none, and Excel's formula bar follows a jump a moment later. */
  /** A window with higher rights refuses every step before anything else is known of it. Task Manager is one on the owner's account, and it is also off limits: then a step says what a look says. */
  private async limits(lane: Lane, e: unknown): Promise<never> { if (lane === 'desktop' && e instanceof Refused && /^That window runs as administrator/.test(e.message)) { const w = await this.desktop.windows(), f = w.windows.find((x) => x.hwnd === w.front); if (f && offLimits({ ...f, program: f as Program })) throw new Refused('block', `${f.app} is off limits.`); } throw e; }
  private async known(s: Step, lane: Lane, signal: AbortSignal, fresh = false): Promise<Found> {
    const d = this.driver(lane), f = await d.fact(s, signal, fresh).catch((e: unknown) => this.limits(lane, e)); if ((s.do !== 'type' && !(s.do === 'keys' && /^(backspace|delete)$/.test(chord(s.chord)))) || !office(f) || !f.editable || f.secret || goes(f) || (f.value ?? '').trim()) return f;
    const read = (x: Found): Found => { const l = fields(x.content).filter(([n]) => n === norm(f.name) || n === 'field'), t = l.find(([, v]) => v.trim())?.[1]; return !l.length || t === '(cannot read)' ? { ...x, unread: true } : t ? { ...x, value: t, deep: true } : x; };
    if (f.role === 'document') { if (/^winword(\.exe)?$/i.test(f.app ?? '') && (await this.desktop.empty(f.id))) return f; /* a new letter */ if (fresh) return read(f); const own = await this.desktop.words(f.id); if (own !== undefined) return own.trim() ? { ...f, value: own, deep: true } : f; /* the letter itself told it: nobody has to go through the whole window */ const all = read(await d.fact(s, signal, true)), now = await d.fact(s, signal); /* last, so the ticket is the newest */ return (now.value ?? '').trim() ? now : { ...now, ...(all.unread ? { unread: true } : {}), ...(all.deep ? { value: all.value, deep: true } : {}) }; }
    const wait = this.acted + LATE - Date.now(); if (wait <= 0) return f; await sleep(wait, signal); return d.fact(s, signal, fresh);
  }
  /* ---------- whose document ---------- */
  private fetch(by: string | undefined, w: { hwnd: number | string; app: string }): void { if (!by || !PADS.test(w.app)) return; for (const [k, v] of this.fetched) if (Date.now() > v.until) this.fetched.delete(k); this.fetched.set(String(w.hwnd), { talk: by, until: Date.now() + this.paperMs }); if (this.wanted?.talk === by && !this.wanted.had.has(Number(w.hwnd))) this.wanted = undefined; /* the editor that was asked for is here: a window of it that comes later (its window for saving) is not it */ }
  private whose(p: Policy, now: Policy['paper']): void { if (now) p.paper = now; else delete p.paper; }
  /** Jarvis's own (the same conversation, the same window, and every letter as Jarvis left it), empty, or the owner's. What cannot be read is the owner's. */
  private own(d: { hwnd: string; title: string; ref?: string; text?: string }, run: RunHandle): { whose: 'mine' | 'empty' | 'other'; fresh: boolean } {
    const p = this.paper, t = d.text, empty = t !== undefined && bare(t), title = calmTitle(d.title);
    // The same words in the same window are not enough: another tab can hold them, and an empty file of the owner is as empty as the new tab. It must be the same text field, or carry the same title; while nothing is written, the title.
    const mine = !!p && t !== undefined && p.talk === talk(run) && p.hwnd === d.hwnd && Date.now() < p.until && even(t) === p.text && (p.title === title || (!bare(p.text) && !!d.ref && p.ref === d.ref));
    if (mine) { p.title = title; if (d.ref) p.ref = d.ref; } // saved under a name, or its tab is in front again: still the same document
    return { whose: mine ? 'mine' : empty ? 'empty' : 'other', fresh: empty && NEW.test(title) };
  }
  /** The document of the editor in front, for a step that types, sends keys, presses or drags there. Read anew with every fact. undefined: no editor, or no document in this window (a window for saving), or nobody can tell which. */
  private async sheet(s: Step, f: Found, run: RunHandle, signal: AbortSignal): Promise<Policy['paper']> {
    if (f.lane !== 'desktop' || !['type', 'keys', 'press', 'drag'].includes(s.do) || !PADS.test(f.app)) return undefined;
    const d = await this.desktop.sheet(signal); if (d.hwnd !== f.ticket.windowId) return undefined; if (s.do !== 'press' && f.role === 'document' && `d${f.id}` !== d.ref) return { whose: 'other', here: true }; /* a second document in the window, or nobody can tell which is in front: not Jarvis's own */ if (!d.ref) return undefined;
    const o = this.own(d, run); if (o.whose === 'mine' && !bare(this.paper!.text)) this.fetched.delete(d.hwnd); /* what came to the front is what Jarvis wrote */ return { ...o, here: s.do !== 'press' && `d${f.id}` === d.ref, ...(d.tabs.length && /^notepad/i.test(d.app) ? { tabs: true } : {}) };
  }
  /** This step would write the first letters into an editor that Jarvis fetched, and what is in front there is neither Jarvis's own nor new and empty. Text for another field of that window (the search box) owes nothing. */
  private owes(s: Step, f: Found, run: RunHandle, p: Policy['paper']): boolean {
    const id = f.ticket.windowId, want = this.wanted; if (f.lane === 'desktop' && id && want && want.talk === talk(run) && Date.now() < want.until && !want.had.has(Number(id))) this.fetch(want.talk, { hwnd: id, app: f.app }); // the editor that was asked for came late: nobody was waiting for it any more
    const g = f.lane === 'desktop' ? this.fetched.get(f.ticket.windowId ?? '') : undefined; if (!g || g.talk !== talk(run) || Date.now() > g.until || !(s.do === 'type' || (s.do === 'keys' && chord(s.chord) === 'ctrl+v'))) return false;
    return !p || (p.here && p.whose !== 'mine' && !p.fresh);
  }
  /**
   * Makes sure that the editor in front shows a document that is Jarvis's own, or new and empty: by the title of the window and by its text, read now. The Notepad of Windows 11 comes back with the tabs of last time, so there a new tab is opened.
   * Gives the field to write in. Not sure: nothing is typed, and one sentence says why. Other programs: nothing to do.
   */
  async blank(who: Who): Promise<string | undefined> {
    const { signal, run } = who, what = await this.landed(signal); if (what) throw new Refused('now', `I typed nothing: ${what} did not come to the front.`);
    let d = await this.desktop.sheet(signal); if (!PADS.test(d.app)) return undefined; const hwnd = d.hwnd, is = (): { whose: string; fresh: boolean } | undefined => (d.ref && d.hwnd === hwnd ? this.own(d, run) : undefined);
    const wait = async (ms: number, ok: () => boolean): Promise<void> => { for (const end = Date.now() + ms; !ok() && Date.now() < end; ) { await sleep(60, signal); d = await this.desktop.sheet(signal); } };
    await wait(4000, () => !!d.ref || d.hwnd !== hwnd); // a window can be there before its text field
    if (!is()?.fresh && d.ref && d.hwnd === hwnd && /^notepad/i.test(d.app)) { // only there is Ctrl+T a new tab; the old Notepad does nothing with it, and WordPad would change the paragraph
      // Not sure on any Windows 11: Ctrl+T. Sure there: Ctrl+N, "New tab" in the File menu. But in a Notepad without tabs Ctrl+N throws the open document away or asks to save. So it is pressed only where the window shows tabs of its own, and only when Ctrl+T brought none: a tab that was not there before, whatever it is called.
      const had = new Set(d.tabs), came = (): boolean => !!is()?.fresh || (d.hwnd === hwnd && d.on !== undefined && !had.has(d.on));
      for (const chord of had.size ? ['ctrl+t', 'ctrl+n'] : ['ctrl+t']) {
        const s: Step = { do: 'keys', chord }; await this.calm(s, 'desktop', () => this.act(s, 'desktop', who)); // the owner's last key press (Enter in the command bar) can arrive just now: nothing was pressed then
        await wait(had.size && chord === 'ctrl+t' ? 1200 : 3000, came); if (came()) { await wait(1500, () => !!is()?.fresh); break; } // the tab is there: its title and its empty text field can come a moment later
      }
    }
    const o = is(); if (!o || !(o.fresh || o.whose === 'mine')) throw new Refused('now', NO_PAPER(d.app, o?.whose === 'empty')); /* its own text, where no new tab can be made: it goes on there */ this.adopt(d, run); return d.ref;
  }
  /** From now on this text is Jarvis's own. An editor it fetched owes a new document until Jarvis has really written there: until then a tab of last time can still come to the front. */
  private adopt(d: { hwnd: string; title: string; ref?: string; text?: string }, run: RunHandle): void { if (d.text === undefined) return; this.paper = { talk: talk(run), hwnd: d.hwnd, text: even(d.text), until: Date.now() + this.paperMs, title: calmTitle(d.title), ...(d.ref ? { ref: d.ref } : {}) }; if (!bare(d.text)) this.fetched.delete(d.hwnd); }
  /** After Jarvis's own step in a document that was its own, or empty: what stands there now is what Jarvis wrote. Read back, never assumed: it must be the old text with exactly this step in it. Anything else, and the document is not Jarvis's own any more. */
  private async keep(s: Step, f: Found, was: Policy['paper'], run: RunHandle, signal: AbortSignal): Promise<void> {
    if (!was?.here || was.whose === 'other') return; const p = was.whose === 'mine' && this.paper?.hwnd === f.ticket.windowId ? this.paper : undefined, old = p?.text ?? '', put = s.do === 'type' ? even(s.text) : undefined, k = s.do === 'keys' ? chord(s.chord) : ''; if (p) p.until = Date.now() + this.paperMs;
    if (put === undefined && !EDITS.test(k)) return; const cut = (t: string): string => t.replace(/\n+$/, ''), whole = s.do === 'type' && !!s.into && s.replace !== false;
    for (let n = 0, last: string | undefined; n < (put === undefined ? 6 : 10); n++, await sleep(60, signal)) {
      const d = await this.desktop.sheet(signal); if (d.ref !== `d${f.id}` || d.text === undefined || d.hwnd !== f.ticket.windowId) return; /* another tab came to the front meanwhile: what it shows was not written by this step */ const t = even(d.text);
      // a key: wait until the text has changed and stands still. Undo may only take away: what it brings back can be older than Jarvis's work here
      const ok = put !== undefined ? (whole || !p ? cut(t) === cut(put) : wrote(old, t, put)) : t !== old && t === last && edited(old, t) && !(/^ctrl\+[zy]$/.test(k) && t.length > old.length);
      if (ok) { if (p || !bare(t)) this.adopt(d, run); return; } last = t;
    }
  }
  /** A mark stays until a step of ours writes into that field or sets the cursor there anew. A copy, a save, a scroll, a button, another field or work in another window leaves the text marked. */
  private did(s: Step, f: Found): void {
    this.acted = Date.now(); const w = f.ticket.windowId, k = s.do === 'keys' ? chord(s.chord) : undefined; if (!w) return;
    if (k !== undefined ? MARKS.test(k) : (s.do === 'drag' || (s.do === 'press' && s.count === 2)) && f.editable) this.marked.add(`${w} ${f.editable ? f.id : ''}`); // a key pressed outside a text field can still mark the text of that window: then all of it counts
    else if (k !== undefined ? UNMARKS.test(k) : s.do === 'type' || (s.do === 'press' && s.button !== 'right')) { this.marked.delete(`${w} ${f.id}`); if (f.editable) this.marked.delete(`${w} `); }
  }
  private sel(f: Found): boolean { const w = f.ticket.windowId; return !!w && (this.marked.has(`${w} ${f.id}`) || this.marked.has(`${w} `)); }
  /** The owner's setting for fewer questions: then an own order may use a key where it would otherwise press a button to be spared a question. */
  get few(): boolean { return this.x.settings.get().asks.few; }
  /** One step, start to finish. Every caller (grammar, plan, macro, model tool) comes through here. */
  async act(s: Step, lane: Lane, who: Who): Promise<Found> {
    const t0 = performance.now(), d = this.driver(lane), signal = who.signal, run = who.run; s = structuredClone(s);
    // A recipe address made from the owner's words alone needs no second look. Once the run has seen anything private or from outside, the gate judges every address the owner did not dictate.
    if (s.do === 'open' && s.built && who.by !== 'owner' && (run.labels.untrusted || run.labels.private)) delete s.built;
    if (await this.clear(signal) === 'owner') { this.cover = undefined; if (['press', 'type', 'keys', 'drag'].includes(s.do)) throw new Moved(); } // the others do not depend on what was seen before
    if (this.stale.has(run)) { if (['press', 'type', 'keys', 'drag'].includes(s.do)) throw new Replan('Other work used the screen in between, so I look again first.'); this.stale.delete(run); }
    if (lane === 'desktop' && ['press', 'type', 'keys', 'scroll', 'window', 'drag'].includes(s.do)) { const what = this.opening?.what; if (!(await this.arrived(signal, this.openWaitMs))) throw new Replan(`${what} did not come to the front.`); if (((s.do === 'type' && !s.into) || (s.do === 'keys' && chord(s.chord) === 'ctrl+v')) && !who.easel?.blind /* nobody can tell there where it is */) await this.cursor(who); }
    const policy: Policy = { ownerText: who.ownerText, by: who.by, ownPort: this.x.config.port, ownLeft: who.ownerText.length * 2 - (this.typed.get(run) ?? 0), naming: this.naming === run, ...(who.easel ? { easel: who.easel } : {}), ...(who.picked ? { picked: true } : {}) };
    const fact = async (fresh = false): Promise<Found> => { const f = await this.identify(await this.known(s, lane, signal, fresh)); policy.marked = this.sel(f); policy.veiled = who.by === 'owner' && this.masked.has(Number(f.ticket.windowId)); this.whose(policy, await this.sheet(s, f, run, signal)); if (s.do === 'press' && s.is && (f.name !== s.is.name || (s.is.href !== undefined && f.href !== s.is.href))) throw new Replan('The page put something else in this place.'); return f; };
    let f = await fact().catch((e: unknown) => { this.cover = undefined; throw e; });
    // An editor Jarvis fetched still shows what was there before. Its first letter goes into a document that is Jarvis's own or new and empty, or nowhere. Asked again with the newest fact, at the last moment.
    if (this.owes(s, f, run, policy.paper)) { const ref = await this.blank(who).catch((e: unknown) => { this.cover = undefined; throw e; }); this.came = Date.now(); if (s.do === 'type' && s.into) { if (ref) s.into = { ref }; } else await this.cursor(who); f = await fact(); if (this.owes(s, f, run, policy.paper)) throw new Refused('now', NO_PAPER(f.app)); }
    let covered = this.covers(run, s, f); const build = (f: Found, again = false): GateAction => this.judge(s, f, policy, run, covered, again);
    let ok = false, asked = false, handed = false, kind = ''; const asks = (a: GateAction): boolean => this.x.gate.decide(a, run.labels, undefined, run.origin).do === 'ask';
    try {
      if (s.do === 'press' && this.unsure.get(run)?.what === pressed(f)) { const u = this.unsure.get(run)!; if (lane !== 'desktop' || (await this.desktop.changed(u.mark)) !== true) throw new Refused('now', `I pressed "${one(f.name, 60)}" already and nothing has changed since, so I do not press it again.`); this.unsure.delete(run); }
      let a = build(f); asked = asks(a);
      if (asked && !covered && who.ahead && (await this.askTogether(s, f, lane, who, policy))) { f = await fact(true); covered = this.covers(run, s, f); a = build(f); asked = asks(a); }
      if (asked) { f = await fact(true); a = build(f); this.publish(); }
      if (lane === 'desktop' && f.ticket.box && ['press', 'type', 'keys', 'drag'].includes(s.do)) this.x.bus.emit({ type: 'screen.target', rect: f.ticket.box as [number, number, number, number], what: describe(s, f) });
      kind = a.kind; await this.x.gate.execute(a, { runId: run.id, origin: run.origin, labels: run.labels, signal, agentId: run.agentId }, async () => {
        if (signal.aborted) throw new Stopped(); if (this.x.gate.pending > 0) throw new Replan('Another question is open.');
        if (lane === 'desktop' && s.do === 'open' && /^https?:/i.test(s.url) && ((await this.hidden(signal)) || s.veiled)) { // inside the private window: this tab, or a new one there. Never the ordinary window
          const veil = await this.hidden(signal); let done = veil && !!(s.here && s.built) && (await this.desktop.over(s.url, signal)); if (!done && veil) { await this.desktop.tabs(signal); done = await this.desktop.over(s.url, signal, true); }
          if (!done) throw new Refused('now', 'I could not open that page in the private window, and I did not open it in your ordinary one.'); this.opening = this.late = undefined; this.came = Date.now(); this.kept = false; handed = true; return;
        }
        if (lane === 'desktop' && s.do === 'open' && s.here && s.built) { const did = this.searched.get(run) ?? new Set<string>(), h = host(s.url), again = did.has(h); if (new URL(s.url).search) this.searched.set(run, did.add(h)); // two searches in one sentence: both results stay
          if (await this.desktop.over(s.url, signal, again)) { this.opening = this.late = undefined; this.came = Date.now(); this.kept = false; handed = true; return; } }
        if (lane === 'desktop' && s.do === 'app' && (await this.again(s.name, who))) { handed = true; return; }
        if (lane === 'desktop' && (s.do === 'open' || s.do === 'app' || s.do === 'path')) { const w = await this.desktop.windows(), was = this.opening, now = w.windows.find((x) => x.hwnd === w.front); if (was?.talk && now && !was.had.has(now.hwnd)) this.fetch(was.talk, now); /* the program started just before this one has come meanwhile */ this.opening = { ...(s.do === 'path' && !/[\\/]$|^shell:/.test(s.path) ? { file: s.path } : {}), what: s.do === 'app' ? s.name : s.do === 'path' ? (/[\\/]$|^shell:/.test(s.path) ? 'The folder' : 'The file') : 'The page', web: s.do === 'open' && /^https?:/i.test(s.url), settings: s.do === 'open' && /^ms-settings:/i.test(s.url), path: s.do === 'path', hwnd: w.front, title: w.windows.find((x) => x.hwnd === w.front)?.title ?? '', had: new Map(w.windows.map((x) => [x.hwnd, x.title])), tries: 0, next: Date.now() + 900, at: Date.now(), ...(s.do === 'open' ? { url: s.url } : {}), ...(s.do === 'app' ? { talk: talk(run) } : {}) }; this.late = undefined; this.kept = false; if (s.do === 'app' && (PADS.test(s.name) || /notepad|wordpad/i.test(`${f.program?.path ?? ''} ${f.program?.pkg ?? ''}`))) this.wanted = { talk: talk(run), had: this.wanted?.talk === talk(run) && Date.now() < this.wanted.until ? this.wanted.had : new Set(w.windows.map((x) => x.hwnd)), until: Date.now() + this.paperMs }; } else if (s.do === 'focus') { this.opening = this.late = undefined; this.came = Date.now(); this.fetch(talk(run), { hwnd: f.ticket.windowId ?? '', app: f.app }); }
        const fresh = s.do === 'app' && lane === 'desktop' ? this.opening : undefined; await d.emit(s, f, { approved: asked, signal, handed: () => { handed = true; if (fresh) this.started.set(norm((s as { name: string }).name), fresh); } }); if (fresh) this.started.set(norm((s as { name: string }).name), fresh);
      }, { title: describe(s, f), ttlMs: this.askMs, ...(asked ? { recheck: async () => { await this.back(lane, f, signal); f = await fact(true).catch(async (e: unknown) => { if (!(e instanceof Replan) || !who.again || s.do !== 'press') throw e; s.at = { ref: await who.again() }; return fact(true); }); return build(f, true); } } : {}) });
      if (s.do === 'type' && who.by !== 'owner') this.typed.set(run, (this.typed.get(run) ?? 0) + s.text.length); ok = true; if (lane === 'desktop') { this.did(s, f); await this.keep(s, f, policy.paper, run, signal).catch(() => {}); } this.naming = lane !== 'desktop' ? this.naming : s.do === 'keys' && !f.editable && inFolder(f) && /^(ctrl\+shift\+n|f2)$/.test(chord(s.chord)) ? run : s.do === 'type' && !s.into && this.naming === run && fileName(s.text) ? run : undefined; return f;
    } catch (e) { if (signal.aborted && !(e instanceof Stopped)) throw new Stopped(signal.reason instanceof Error ? signal.reason.message : 'Stopped.');
      if (asked && handed && (s.do === 'press' || s.do === 'keys') && maybeDone(e)) { const plain = s.do === 'press' && kind === 'unclear' && (e as { code?: string }).code === 'unchanged'; if (plain) this.unsure.set(run, { what: pressed(f), mark: lane === 'desktop' ? await this.desktop.mark().catch(() => ({ front: 0 })) : { front: 0 } }); throw new Pressed(s.do === 'keys' ? s.chord : `"${one(f.name, 60)}"`, plain ? 'it worked' : 'it went'); } throw e; } // one yes is one press: nobody plans or tries it again
    finally { if (!ok) this.cover = undefined; if (!ok && ['open', 'app', 'path'].includes(s.do)) this.opening = undefined; const ms = performance.now() - t0; this.x.bus.emit({ type: 'screen.action', runId: run.id, text: describe(s, f), ms: Math.round(ms), ok }); this.time(`${lane}.${s.do}`, asked ? 'asked' : who.by, ms, ok); }
  }
  /** Steps that need no new question, sent as one helper call with a look at the end. Stops at the first pause, approval or changed target. A half-done step is never retried. */
  async together(steps: Step[], who: Who, /** our painter: everything as it should be? Throws before anything is done. */ sure?: (f: Found[]) => void): Promise<{ n: number; err?: Error }> {
    const lane: Lane = 'desktop', d = this.desktop, signal = who.signal, run = who.run, ready: { s: Step; f: Found; a: GateAction; p: Policy['paper'] }[] = [];
    const policy: Policy = { ownerText: who.ownerText, by: who.by, ownPort: this.x.config.port, ownLeft: who.ownerText.length * 2 - (this.typed.get(run) ?? 0), naming: this.naming === run, ...(who.easel ? { easel: who.easel } : {}), ...(who.picked ? { picked: true } : {}) };
    if (await this.clear(signal) === 'owner') { this.cover = undefined; throw new Moved(); }
    if (this.stale.has(run)) throw new Replan('Other work used the screen in between, so I look again first.');
    const spots = !!who.easel && steps.length > 1 && steps.every((s) => (s.do === 'press' && 'x' in s.at) || (s.do === 'drag' && 'x' in s.from && 'x' in s.to)), known = spots && (await this.arrived(signal, this.openWaitMs)) ? await d.facts(steps, signal).catch((e: unknown) => this.limits(lane, e)) : undefined;
    for (const [i, raw] of steps.entries()) {
      // A chain of our own counts only in Word, where it stays in the one letter: in Excel a key brings another cell, and what stands there has to be read first. Each ticket names the field, so the helper stops when the cursor is somewhere else.
      // Words come only after a key of ours that set the cursor, with no marking key since: what the owner had marked is let go by then, and nothing marked is ever replaced.
      const keyed = ready.flatMap((x) => (x.s.do === 'keys' ? [chord(x.s.chord)] : [])), chained = !!who.chain && ready.every((x) => WORD.test(x.f.app)) && !keyed.some((k) => MARKS.test(k)) && (raw.do === 'keys' || (raw.do === 'type' && !raw.into && keyed.some((k) => SETS.test(k))));
      if (raw.do === 'type' && !chained && ready.some((x) => office(x.f))) break; // a step before it can bring another cell or sheet, so what stands there is read after that step
      if (!['press', 'type', 'keys', 'scroll', ...(who.easel ? ['drag'] : [])].includes(raw.do) || (ready.length && loose(raw) && !chained)) break; // where the cursor is after the steps before it, nobody knows yet
      const s = structuredClone(raw);
      try {
        if (!known && ['press', 'type', 'keys', 'scroll', 'drag'].includes(s.do)) { const what = this.opening?.what; if (!(await this.arrived(signal, this.openWaitMs))) throw new Replan(`${what} did not come to the front.`); }
        if ((s.do === 'type' && !s.into) || (s.do === 'keys' && chord(s.chord) === 'ctrl+v')) await this.cursor(who); // before the field is judged, never after
        if (known && !known[i]) break; const f = await this.identify(known?.[i] ?? (await this.known(s, lane, signal))); if (chained && ready.length && !WORD.test(f.app)) break; policy.marked = this.sel(f); this.whose(policy, await this.sheet(s, f, run, signal)); if (this.owes(s, f, run, policy.paper) || (ready.length && policy.paper?.here)) break; /* act() gets the new document first; and a step before it can bring another tab, so whose document it is, is read after that step */ if (s.do === 'press' && s.is && (f.name !== s.is.name || (s.is.href !== undefined && f.href !== s.is.href))) throw new Replan('The page put something else in this place.');
        if (f.mustAsk) break; const a = this.judge(s, f, policy, run); if (this.x.gate.decide(a, run.labels, undefined, run.origin).do !== 'run') break;
        ready.push({ s, f, a, p: policy.paper }); if (s.do === 'type' && who.by !== 'owner') policy.ownLeft! -= s.text.length;
      } catch (e) { if (e instanceof Moved || e instanceof OwnerMoved || e instanceof Stopped || e instanceof Refused) throw e; if (!ready.length) throw e; break; }
    }
    if (ready.length < 2) return { n: 0 }; sure?.(ready.map((x) => x.f));
    const t0 = performance.now(); let n = 0, ok = false, sent = false, bad: Error | undefined;
    /** Each step is allowed and logged by itself, all around the one call to the helper, so the log says "done" only of steps the helper did. */
    const from = async (i: number): Promise<void> => {
      const x = ready[i]; if (!x) { sent = true; try { await d.emitMany(ready.map((y) => ({ s: y.s, f: y.f })), signal, !!who.easel || !!who.chain); n = ready.length; } catch (e) { bad = e instanceof Error ? e : new Error(String(e)); n = Number((e as { done?: number }).done ?? 0); } return; }
      if (x.f.ticket.box && ['press', 'type', 'keys'].includes(x.s.do)) this.x.bus.emit({ type: 'screen.target', rect: x.f.ticket.box as [number, number, number, number], what: describe(x.s, x.f) });
      await this.x.gate.execute(x.a, { runId: run.id, origin: run.origin, labels: run.labels, signal, agentId: run.agentId }, async () => {
        if (signal.aborted) throw new Stopped(); if (this.x.gate.pending > 0) throw new Replan('Another question is open.');
        try { await from(i + 1); } catch (e) { if (!sent) throw e; } if (bad && i >= n) throw i === n ? bad : new Replan('Not done: a step before it did not work.');
      });
    };
    try {
      try { await from(0); } catch (e) { if (!sent) throw e; }
      for (const x of ready.slice(0, n)) if (x.s.do === 'type' && who.by !== 'owner') this.typed.set(run, (this.typed.get(run) ?? 0) + x.s.text.length);
      for (const x of ready.slice(0, n)) this.did(x.s, x.f); if (n > 0) await this.keep(ready[0]!.s, ready[0]!.f, ready[0]!.p, run, signal).catch(() => {}); if (bad) throw bad; ok = true; return { n };
    } catch (e) {
      this.cover = undefined;
      if (signal.aborted && !(e instanceof Stopped)) throw new Stopped(signal.reason instanceof Error ? signal.reason.message : 'Stopped.');
      return { n, err: e instanceof Error ? e : new Error(String(e)) };
    } finally { const ms = performance.now() - t0; for (const [i, x] of ready.entries()) { const good = ok || i < n; this.x.bus.emit({ type: 'screen.action', runId: run.id, text: describe(x.s, x.f), ms: Math.round(ms / ready.length), ok: good }); this.time(`desktop.${x.s.do}`, who.by, ms / ready.length, good); } }
  }
  /** After an answer: wait until the owner's hands rest, then bring back the window the question was about. */
  private async back(lane: Lane, f: Found, signal: AbortSignal): Promise<void> { await this.quiet(signal); if (lane === 'desktop' && f.ticket.windowId) await this.desktop.bring({ windowId: f.ticket.windowId, title: new RegExp('^' + pageTitle(f.title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')) }, signal); }
  /** Which program it really is. Unknown stays unknown, and then nothing there counts as harmless. */
  private async identify(f: Found): Promise<Found> {
    if (f.lane !== 'desktop' || f.program || !f.ticket.windowId) return f;
    const w = (await this.desktop.windows()).windows.find((x) => String(x.hwnd) === f.ticket.windowId) as Program | undefined; return w?.pkg || w?.path ? { ...f, program: { ...(w.path ? { path: w.path } : {}), ...(w.pkg ? { pkg: w.pkg } : {}) } } : f;
  }

  /* ---------- one question for several steps ---------- */
  /** Is this the next step the owner said yes to? Uses that step up. Anything different ends the whole yes. */
  private covers(run: RunHandle, s: Step, f: Found): boolean {
    const c = this.cover; if (!c) return false; const n = c.list[c.i];
    const typed = (line: string) => c.typed.some((t) => { const [one = '', ...rest] = lines(t.text), at = `  ${t.name || 'field'}: `; return (line.startsWith(at) && (t.whole ? line === at + one : line.endsWith(one))) || rest.includes(line.replace(/^ {4}/, '')); });
    const ticked = (line: string) => c.list.slice(0, c.i).some((x) => x.s.do === 'press' && line === `  ${x.f.name}: ticked`); // what our own step just ticked
    const title = calmTitle(f.title) === c.title || c.typed.some((t) => { const x = (lines(t.text)[0] ?? '').trim().slice(0, 20); return x.length > 3 && f.title.includes(x); }); // editors show the first words in the title
    if (c.run !== run || !n || Date.now() > c.until || deed(n.s) !== deed(s) || spot(n.f) !== spot(f) || !title || !lines(f.content).every((l) => c.seen.has(l) || typed(l) || ticked(l))) { this.cover = undefined; return false; }
    if (s.do === 'type') c.typed.push({ name: f.name, text: s.text, whole: !!s.into && s.replace !== false }); if (++c.i >= c.list.length) this.cover = undefined; return true;
  }
  /** Looks which of the coming steps are already clear: same window, control on screen, nothing that sends, pays, deletes, runs or changes the computer. Asks once for all of them. */
  private async askTogether(s: Step, f0: Found, lane: Lane, who: Who, p: Policy): Promise<boolean> {
    const { run, signal } = who, d = this.driver(lane), first = this.view(s, f0, p, run); if (f0.mustAsk) return false; if (first.level === 'ask' ? !first.group : first.level !== 'go' || s.do !== 'type') return false;
    const next = await who.ahead!(); if (!next.length) return false; signal.throwIfAborted();
    const l = await d.look({ signal }); this.labels(run, l); const list = [{ s, f: f0 }]; let asks = 1, last = 1, focus: Found | 'unknown' = f0.editable ? f0 : 'unknown';
    for (const raw of next.slice(0, 40)) {
      if (!['press', 'type', 'keys', 'scroll'].includes(raw.do)) break; const at = raw.do === 'press' ? raw.at : raw.do === 'type' ? raw.into : undefined; let t = raw, f: Found;
      if (raw.do === 'type' && office(f0)) break; // see together()
      if (at && ('name' in at || 'automationId' in at)) { const c = findPlace(l, at, { type: raw.do === 'type' }).hit; if (!c) break; t = raw.do === 'press' ? { ...raw, at: { ref: c.ref } } : { ...(raw as Extract<Step, { do: 'type' }>), into: { ref: c.ref } }; }
      if (!at && (t.do === 'type' || t.do === 'keys')) { if (focus === 'unknown') break; f = focus; } else try { f = await this.identify(await d.fact(t, signal)); } catch (e) { if (e instanceof Replan) break; throw e; }
      if (f.disabled || f.mustAsk || f.ticket.windowId !== f0.ticket.windowId || f.url !== f0.url || f.app !== f0.app) break;
      const v = this.view(t, f, p, run); if (v.level !== 'go' && !(v.level === 'ask' && v.group)) break; const say = this.x.gate.decide(gateAction(t, f, { level: 'go' }, p), run.labels, undefined, run.origin).do; if (say === 'refuse' || (say === 'ask' && t.do !== 'type')) break; // the question shows the text and where it goes, so it can cover typing
      list.push({ s: t, f }); if (say === 'ask' || (v.level === 'ask' && !(v.trust && this.trusted(f)))) { asks++; last = list.length; }
      if (t.do === 'press' || (t.do === 'type' && at)) focus = f.editable ? f : 'unknown'; else if (t.do === 'keys' && /tab|esc|ctrl/.test(t.chord.toLowerCase())) focus = 'unknown';
    }
    if (asks < 2) return false; list.length = last; // what comes after the last unclear step needs no question
    for (const x of list) { const v = this.view(x.s, x.f, p, run); if (v.level === 'ask' && v.trust) this.remember(x.f); }
    const quick = lines(f0.content); list[0]!.f = await this.identify(await d.fact(s, signal, true)); // the full reading of the form: what the question shows and what is compared after it
    const name = calmTitle(f0.title) || f0.app, make = (): GateAction => {
      const g = gateAction(s, list[0]!.f, { level: 'go' }, p), why = [...new Set(list.filter((x) => this.view(x.s, x.f, p, run).level === 'ask').map((x) => `"${norm(x.f.name)}"`))];
      return { ...g, args: { plan: list.map((x) => ({ step: x.s, on: x.f.name })), lane, app: f0.app }, kind: 'unclear', risk: 2, reversible: false, flow: undefined, target: undefined, steps: list.map((x) => ({ text: describe(x.s, x.f), ...(x.s.do === 'type' ? { detail: block(x.s.text) } : {}) })), binding: JSON.stringify([list.map((x) => [deed(x.s), spot(x.f)]), calmTitle(list[0]!.f.title), list[0]!.f.content ?? '']),
        preview: [`In: ${[f0.url ?? one(f0.title), one(f0.app)].filter(Boolean).join(' · ')}`, ...list.map((x, i) => `${i + 1}. ${describe(x.s, x.f)}${x.s.do === 'type' ? `: ${block(x.s.text)}` : ''}`), why.length > 0 && `Why I ask: I do not know what ${why.length === 1 ? 'this button does' : 'these buttons do'}: ${why.join(', ')}`, list[0]!.f.content && !theirs(p) && `Filled in now:\n${list[0]!.f.content}`, 'Your yes covers exactly these steps, in this order, in this window. Anything different asks again.'].filter(Boolean).join('\n') };
    };
    this.publish(); await this.x.gate.execute(make(), { runId: run.id, origin: run.origin, labels: run.labels, signal, agentId: run.agentId }, () => {
      this.cover = { run, list, i: 0, until: Date.now() + this.askMs, seen: new Set([...quick, ...lines(list[0]!.f.content)]), title: calmTitle(list[0]!.f.title), typed: [] };
    }, { title: list.length < 7 && list.every((x) => /^(Tick|Untick|Choose) /.test(describe(x.s, x.f))) ? `${ticks(list.map((x) => describe(x.s, x.f)))}?` : `Do these ${list.length} steps in ${name.slice(0, 80)}?`, ttlMs: this.askMs, recheck: async () => { await this.back(lane, f0, signal); for (const x of list) { if (!('at' in x.s || ('into' in x.s && x.s.into)) && x !== list[0]) continue; x.f = await this.identify(await d.fact(x.s, signal, x === list[0])); } return make(); } });
    return true;
  }
  /** The review, and the owner's own choice on top (setting `asks.few`, the rule is `freely` in review.ts). What the helper itself holds back is never let through here. */
  private view(s: Step, f: Found, p: Policy, run: RunHandle): Verdict {
    const v = review(s, f, p); return !f.mustAsk && this.x.settings.get().asks.few && (run.origin === 'owner' || run.origin === 'voice') && freely(v, s, f, p) ? { level: 'go' } : v;
  }
  private judge(s: Step, f: Found, p: Policy, run: RunHandle, covered = false, again = false): GateAction {
    if (f.disabled) throw new Replan(`"${f.name}" is switched off right now.`);
    let v = this.view(s, f, p, run);
    // A new address made by the model, with room in it to carry something out. Plain site addresses, addresses the owner gave and links already seen do not ask. "unclear" and not "external": it can never be allowed for 30 days.
    if (v.level === 'go' && s.do === 'open' && !s.built && p.by !== 'owner' && /^https?:/i.test(s.url)) { const u = new URL(s.url); if ((u.search || u.hash.length > 1 || u.pathname.length > 60) && !run.labels.urls.includes(normalUrl(s.url)!)) v = { level: 'ask', kind: 'unclear', why: 'nobody gave me this exact address, and it carries extra text' }; }
    if (v.level === 'block' || v.level === 'handoff') { this.x.audit.add(run.agentId ?? run.origin, 'refused', { why: v.why, step: describe(s, f) }, { runId: run.id, tool: 'screen' }); throw new Refused(v.level, v.why); }
    if (f.mustAsk && (v.level === 'go' || covered || (v.level === 'ask' && v.kind === 'unclear'))) { v = { level: 'ask', kind: /pay/.test(f.mustAsk) ? 'buy' : /delete/.test(f.mustAsk) ? 'delete' : /password/.test(f.mustAsk) ? 'secret' : 'unclear', why: `it ${f.mustAsk}` }; covered = false; } // the helper has the last word
    let always: string | undefined;
    if (v.level === 'ask' && v.trust && !f.mustAsk && s.do === 'press' && s.count !== 2 && s.button !== 'right') { if (again) always = this.key(f); /* the owner may have chosen "always" together with this yes */ else if (this.trusted(f)) v = { level: 'go' }; else if (!covered) always = this.remember(f); }
    if (v.level === 'ask' && v.group && covered) v = { level: 'go' };
    const g = gateAction(s, f, v, p); if (covered && s.do === 'type') delete g.flow; /* the owner saw this text and this place */ return always ? { ...g, args: { ...(g.args as object), always: { key: always, label: `Always allow "${norm(f.name)}" in ${host(f.url) || f.app}` } } } : g;
  }
  /**
   * For the final button of a prepared message: asks once with the exact content, then checks the screen shows exactly that and presses.
   * Anything more on the form than the owner said yes to (another recipient, a file, other text) is shown in a second question.
   */
  async finish(o: { title: string; preview: string; want: string[]; buttons: string[]; args: unknown; /** Title of the page or tab */ page: RegExp; /** Host the page must be on. */ site?: string; /** Fields that always hold something here, such as the date of an event. */ normal?: RegExp; /** The page holds only this message, so an address or file anywhere on it belongs to it. */ whole?: boolean; /** the tab it stands in, when it was not just opened */ tab?: Tab; /** A reason to wait: this is not (or no longer) exactly what the owner sees in the question. Asked again right before pressing. */ check?(l: Look): string | undefined; /** The box for this message is seen, and it is empty: it went. Asked when the press gave no clear answer. */ sent?(l: Look): boolean; /** A reason to give up at once, such as a page that wants a sign-in. */ stop?(l: Look): string | undefined; /** Can this button be the one? By its place on the page. */ only?(c: Control, l: Look): boolean }, lane: Lane, who: Who): Promise<void> {
    const d = this.driver(lane), { run, signal } = who, t0 = performance.now(); let ok = false; const flat = (s: string) => norm(s).toLowerCase().replace(/[^\p{L}\p{N}@.+]+/gu, ' ');
    const ctx = { runId: run.id, origin: run.origin, labels: run.labels, signal, agentId: run.agentId }, preview = o.site ? `${o.preview}\nOn: ${o.site}` : o.preview;
    // Which page is the one just opened is settled while it opens. Later an older one could look the same: same site, same words in the box, another person.
    const landed: Promise<{ tab?: Tab } | Error> = lane === 'desktop' && this.opening ? this.arrived(signal, this.openWaitMs, true).then(async (ok) => (ok ? { tab: await this.desktop.tab(signal) } : new Refused('now', 'The page did not come to the front. I did not send it.'))).catch((e: unknown) => e as Error) : Promise.resolve({ tab: o.tab });
    try {
      await this.x.gate.execute({ tool: 'screen_send', args: o.args, risk: 2, kind: 'send', reversible: false, preview }, ctx, async () => {
        const place = await landed; if (place instanceof Error) throw place;
        let end = Date.now() + this.pageWaitMs, why = 'The page did not load in time.', before: string | undefined, agreed = '';
        for (;;) {
          await this.clear(signal);
          try {
            if (lane === 'desktop') await this.desktop.bring({ title: o.page, tab: place.tab }, signal); const l = await d.look({ signal }); this.labels(run, l); if (o.site && host(l.url) !== o.site) throw new Replan(`This page is not ${o.site}.`); const halt = o.stop?.(l); if (halt) throw new Refused('now', halt); const not = o.check?.(l); if (not) throw new Replan(not); const seen = flat(l.controls.map((c) => `${c.name} ${c.value ?? ''}`).join(' ') + ' ' + (l.text ?? ''));
            const hits = l.controls.filter((c) => /button/.test(c.role) && o.buttons.some((b) => norm(c.name).toLowerCase() === b.toLowerCase() || norm(c.name).toLowerCase().startsWith(b.toLowerCase() + ' (')) && (!o.only || o.only(c, l))), s: Step | undefined = hits.length === 1 ? { do: 'press', at: { ref: hits[0]!.ref } } : undefined, lacks = (t: string) => o.want.find((w) => !t.includes(flat(w).trim()));
            let missing = lacks(seen); const whole = s && missing ? await d.fact(s, signal, true) : undefined; if (whole) missing = lacks(`${seen} ${flat(whole.content ?? '')}`); // the list shortens long texts, the filled-in fields are whole
            if (s && !missing) {
              const f = whole ?? (await d.fact(s, signal, true)); const v = review(s, f, { ownerText: who.ownerText, by: who.by, ownPort: this.x.config.port }); if (v.level === 'block' || v.level === 'handoff') throw new Refused(v.level, v.why); if (norm(f.name) !== norm(hits[0]!.name)) throw new Replan('The button changed.');
              const more = extras(l, f, o), sum = more.map((x) => `${x.label}: ${x.value}`).join('\n'); if (!more.length || sum === agreed) { if (o.check) { const again = await d.look({ signal }), bad = (o.site && host(again.url) !== o.site) || o.check(again); if (bad) throw new Replan(bad === true ? `This page is not ${o.site}.` : bad); } let handed = false; try { await d.emit(s, f, { approved: true, signal, handed: () => { handed = true; } }); } catch (e) { if (!handed || e instanceof Moved) throw e; /* Moved: the helper itself says that nothing was touched */ await this.went(o, l, lane, signal, norm(f.name), e); } ok = true; return; }
              if (sum === before) { // seen twice, so it is not just the page being built
                await this.x.gate.execute({ tool: 'screen_send', args: { ...(o.args as object), more }, risk: 2, kind: 'send', reversible: false, preview: `${preview}\n\nThis is also filled in. You have not said yes to it:\n${sum}`, changes: more.map((x) => ({ label: x.label, before: '', after: x.value })) }, ctx, () => {}, { title: 'There is more in it than I showed you. Send it with this?', ttlMs: this.askMs });
                agreed = sum; await this.quiet(signal); end = Date.now() + this.pageWaitMs;
              }
              before = sum; why = 'What is filled in keeps changing.';
            } else why = hits.length > 1 ? 'I see more than one Send button.' : hits.length ? `I could not see "${missing!.slice(0, 60)}" on the page.` : 'I could not find the Send button.';
          } catch (e) { if (!(e instanceof Replan || e instanceof OwnerMoved)) throw e; why = e.message; }
          if (Date.now() > end) throw new Refused('now', `${why} I did not send it. It is open for you to check.`); await sleep(120, signal);
        }
      }, { title: o.title });
    } finally { const ms = performance.now() - t0; this.x.bus.emit({ type: 'screen.action', runId: run.id, text: o.title, ms: Math.round(ms), ok }); this.time('finish', 'asked', ms, ok); }
  }
  /** The press left our hands, but no clear answer came back. It is never pressed again: only the box can tell. Empty means it went. */
  private async went(o: { want: string[]; sent?(l: Look): boolean }, was: Look, lane: Lane, signal: AbortSignal, name: string, e: unknown): Promise<void> {
    const no = new Pressed(name, 'it went'), stopped = (x: unknown): boolean => signal.aborted || x instanceof Stopped; if (stopped(e)) throw new Stopped(`Stopped. ${no.message}`);
    const boxes = (l: Look): Control[] => l.controls.filter((c) => /^(edit|textbox|textarea|document)\b/.test(c.role) && !c.secret), want = o.want.map(norm).filter(Boolean), empty = (c: Control): boolean => { const v = norm(c.value ?? ''); return !v || v === norm(c.name) || /^(type a message|write a message|message)$/i.test(v); };
    const held = boxes(was).filter((c) => { const v = norm(c.value ?? '').replace(/…$/, ''); return !!v && want.some((w) => w === v || (v.length > 180 && w.startsWith(v))); });
    const sent = o.sent ?? ((l: Look): boolean => held.length > 0 && l.app === was.app && l.url === was.url && calmTitle(l.title) === calmTitle(was.title) && held.every((h) => { const n = boxes(l).filter((c) => c.name === h.name); return n.length === 1 && empty(n[0]!); }));
    try { for (const end = Date.now() + Math.min(this.pageWaitMs, 4000); ; await sleep(120, signal)) { await this.clear(signal); const l = await this.driver(lane).look({ signal }).catch((x: unknown) => { if (x instanceof Replan) return undefined; throw x; }); if (l && sent(l)) return; if (Date.now() > end) break; } }
    catch (x) { if (stopped(x)) throw new Stopped(`Stopped. ${no.message}`); }
    throw no;
  }

  /* ---------- controls the owner chose to trust ---------- */
  private key(f: Found): string { return JSON.stringify([f.lane, f.app.toLowerCase(), programId(f.program), host(f.url), f.role, norm(f.name)]); }
  private trusted(f: Found): boolean { return this.x.db.prepare('update trusted_controls set last_used=? where key=?').run(Date.now(), this.key(f)).changes === 1; }
  private remember(f: Found): string { const key = this.key(f); this.asked.delete(key); this.asked.set(key, `"${f.name}" in ${host(f.url) || f.app}`); if (this.asked.size > 50) this.asked.delete(this.asked.keys().next().value!); return key; }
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
