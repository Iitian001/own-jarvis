/**
 * The sides of a split screen: starts a task on each, remembers which window stands where, and goes on with one of them.
 * A side is a window, by its number. Where it stands is measured now, each time; what was remembered counts only while the window has not moved since.
 * Loading, videos and reading go on at the same time. Mouse and keyboard are one lane, so all pages are started first and finished in the order in which they are there.
 */
import type { ScreenControl } from '../screen/control.ts';
import { isOwnPage, type Win } from '../screen/desktop.ts';
import { norm, offLimits, VIDEO } from '../screen/review.ts';
import { BROWSERS, OwnerMoved, Refused, Replan, sleep, Stopped, type Program, type Step, type Who } from '../screen/types.ts';
import { GateRefused } from '../core/gate.ts';
import type { Ctx } from './grammar.ts';
import { hostOf } from './names.ts';
import { loaded, NO_PAGE, stood } from './pages.ts';
import type { Job } from './plan.ts';
import { resolve } from './page-spots.ts';
import { onSite, searchUrl, siteById, SITES, titled } from './sites.ts';
import { OTHER, placeName, split, task, type Place, type Task } from './split.ts';
import { asSaid, command } from './text.ts';
import { page, Unsure } from './web.ts';

/** What the lane lends for one sentence. `quiet`: a video that plays already on another side is not paused for this one. */
export type Deps = { control: ScreenControl; who: Who; context: Ctx; job(quiet: boolean): Job; /** an address that was heard and not typed is said back first */ heard(host: string): Promise<void> };
export type Done = { ok: boolean; say?: string; /** the words hold something a page said */ saw?: boolean; why?: 'unclear'; /** the side is in front now, and this is what is left to do there */ go?: { words: string; web: boolean } };
type Mark = { place: Place; rect: number[]; /** Jarvis opened this window for a side */ ours: boolean; full?: boolean };
type Around = { front: number; windows: Win[]; screens: number[][] };
type Item = { place: Place; words: string; task?: Task; hwnd?: number; /** its title before the page was asked for, and the address */ title?: string; was?: string; line?: string; ok?: boolean; /** it goes on in the window that is there, private or not */ stay?: boolean };

/** The browser's name in the Start menu. Starting it once more is a new window, in every one of them. */
const STARTS: [RegExp, RegExp][] = [[/^chrome/i, /^google chrome$/i], [/^chromium/i, /^chromium/i], [/^msedge/i, /^microsoft edge$/i], [/^firefox/i, /^(mozilla )?firefox$/i], [/^brave/i, /^brave( browser)?$/i], [/^opera/i, /^opera( gx)?( browser)?$/i], [/^vivaldi/i, /^vivaldi$/i]];
const SHELL = /^(progman|workerw|shell_traywnd|shell_secondarytraywnd)$/i, same = (a: number[], b: number[]): boolean => a.length > 3 && b.length > 3 && [0, 1, 2, 3].every((i) => Math.abs(a[i]! - b[i]!) <= 12);
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1), SEEK = /^(?:search|look|find)(?: for| up)? (.+)$/, SEEK_HI = /^(.+?) (?:search karo|search kar do|dhundo|dhoondo|khojo)$/;
/** Which half or quarter of its screen a window fills. Windows adds invisible borders and keeps its taskbar free, so a little less or more is the same. */
export function sideOf(r: number[], screens: number[][]): Place | undefined {
  const cx = r[0]! + r[2]! / 2, cy = r[1]! + r[3]! / 2, s = screens.find((m) => cx >= m[0]! && cx < m[0]! + m[2]! && cy >= m[1]! && cy < m[1]! + m[3]!); if (!s || r.length < 4) return undefined;
  const near = (a: number, b: number, size: number, tol: number): boolean => Math.abs(a - b) <= size * tol + 16, wide = near(r[2]!, s[2]!, s[2]!, 0.03), half = near(r[2]!, s[2]! / 2, s[2]!, 0.03), high = r[3]! >= s[3]! * 0.82, low = near(r[3]!, s[3]! / 2, s[3]!, 0.07), l = near(r[0]!, s[0]!, s[2]!, 0.02), t = near(r[1]!, s[1]!, s[3]!, 0.02), rt = near(r[0]! + r[2]!, s[0]! + s[2]!, s[2]!, 0.02);
  if (half && high) return l ? 'left' : rt ? 'right' : undefined; if (!low) return undefined; if (wide) return t ? 'top' : 'bottom'; return half && (l || rt) ? (`${t ? 'top' : 'bottom'}${l ? 'left' : 'right'}` as Place) : undefined;
}

export class Sides {
  private was = new Map<number, Mark>();
  /** Everything on the screen now, front first, without Jarvis's own page and the desktop itself. */
  private async around(c: ScreenControl): Promise<Around> {
    const w = await c.desktop.windows(), m = await c.hands.ask('monitors').catch(() => undefined), desk = w.windows.find((x) => /^progman$/i.test(x.class))?.rect, all = ((m?.monitors ?? []) as { rect?: number[] }[]).map((x) => x.rect ?? []).filter((r) => r.length > 3), ids = new Set(w.windows.map((x) => x.hwnd));
    for (const h of this.was.keys()) if (!ids.has(h)) this.was.delete(h); return { front: w.front, windows: w.windows.filter((x) => !isOwnPage(x) && !SHELL.test(x.class)), screens: all.length ? all : desk ? [desk] : [] };
  }
  private at(x: Win, a: Around): Place | undefined { const m = this.was.get(x.hwnd); return m && same(m.rect, x.rect) ? m.place : sideOf(x.rect, a.screens); }
  /** The window that stands on this side now, the one in front of the others there. A text: which of two is not clear. */
  private find(p: Place, a: Around): Win | string | undefined {
    const l = a.windows.filter((x) => !x.min), at = (q: Place): Win | undefined => l.find((x) => this.at(x, a) === q), hit = at(p); if (hit) return hit;
    if (/^(top|bottom)(left|right)$/.test(p)) return undefined; const two = (p === 'left' || p === 'right' ? [`top${p}`, `bottom${p}`] : [`${p}left`, `${p}right`]) as Place[], both = two.filter((q) => at(q)); return both.length === 2 ? `Which one: ${both.map(placeName).join(' or ')}?` : both[0] && at(both[0]);
  }

  /** Is this sentence about the sides? Then the work for it, to be done while the lane holds the screen. undefined: it belongs to somebody else. */
  async prepare(raw: string, x: Ctx, c: ScreenControl): Promise<((d: Deps) => Promise<Done>) | undefined> {
    const s = split(raw, x); if (!s) return undefined;
    if (s.do === 'start') {
      const some = s.parts.some((p) => { const t = task(p.words, x); return !!t && t.kind !== 'this'; }); if (!some && !s.sure) return undefined;
      return (d) => this.go(d, s.parts.map((p) => ({ ...p, ...of(task(p.words, x, !/^(?:open )?(?:my|mera|meri|mere)\b/i.test(p.words))) })), s.veil);
    }
    const a = await this.around(c), live = [...this.was.keys()].length > 0;
    if (s.do === 'on') {
      const t = task(s.words, x), hit = this.find(s.place, a), at = (d: Deps): Promise<Done> => this.on(d, s.place, s.words, t, s.veil); if (!s.sure && !t && (!live || !hit)) return undefined; return at;
    }
    if (s.do === 'add') {
      const t = task(s.words, x); if (!t || (!s.place && !live)) return undefined;
      return async (d) => { const free = s.place ?? this.free(await this.around(c)); if (!free) return { ok: false, say: 'All four corners are taken. Close one first, for example: close the top left one.' }; await this.room(d, free); return this.go(d, [{ place: free, words: s.words, task: t }], s.veil); };
    }
    if (s.do === 'swap' || s.do === 'back') { if (!live && (s.do === 'back' || !this.shown(a).length)) return undefined; return (d) => (s.do === 'swap' ? this.swap(d) : this.back(d)); }
    return async (d) => { const w = this.find(s.place, await this.around(c)); if (!w || typeof w === 'string') return this.none(s.place, w); return s.do === 'close' ? this.shut(d, s.place, w) : this.size(d, s.do, s.place, w); };
  }
  private none(p: Place, which?: string): Done { return { ok: false, why: 'unclear', say: which ?? `I see no window on the ${placeName(p)}${/^(left|right|top|bottom)$/.test(p) ? ' half' : ''} of the screen.` }; }
  /** The windows on the sides, one for each place. */
  private shown(a: Around): { win: Win; place: Place }[] { const out: { win: Win; place: Place }[] = []; for (const win of a.windows) { const p = win.min ? undefined : this.at(win, a); if (p && !out.some((o) => o.place === p) && (this.was.has(win.hwnd) || !this.was.size)) out.push({ win, place: p }); } return out; }
  private free(a: Around): Place | undefined {
    const on = new Set(this.shown(a).map((o) => o.place)), half = (h: 'left' | 'right'): Place | undefined => (on.has(h) ? undefined : on.has(`top${h}`) ? (on.has(`bottom${h}`) ? undefined : `bottom${h}`) : on.has(`bottom${h}`) ? `top${h}` : h);
    return half('right') ?? half('left') ?? (on.has('right') ? 'bottomright' : on.has('left') ? 'bottomleft' : undefined);
  }
  /** A quarter next to a half that is taken: that window goes to the other quarter, so both are to be seen. Only a window that got its side from the owner's own words. */
  private async room(d: Deps, p: Place): Promise<void> { const m = /^(top|bottom)(left|right)$/.exec(p); if (!m) return; const a = await this.around(d.control), w = a.windows.find((x) => !x.min && this.was.has(x.hwnd) && this.at(x, a) === m[2]); if (w) await this.put(d, w.hwnd, `${m[1] === 'top' ? 'bottom' : 'top'}${m[2]!}` as Place); }

  /* ---------- one window ---------- */
  private step(d: Deps, s: Step): Promise<unknown> { return d.control.act(s, 'desktop', d.who); }
  /** Windows keeps another window in front now and then: asked once more. */
  private async raise(d: Deps, h: number): Promise<void> { if ((await d.control.desktop.windows()).front === h) return; for (let n = 0; ; n++) try { await this.step(d, { do: 'focus', windowId: String(h) }); return; } catch (e) { if (!(e instanceof Replan) || n) throw e; await sleep(300, d.who.signal); } }
  /** Puts a window on its side, sees where it went, and remembers that. All sides are on one screen: that of the first window. */
  private async put(d: Deps, h: number, p: Place, o: { ours?: boolean; home?: number[] } = {}): Promise<void> {
    const { signal } = d.who, rect = async (): Promise<number[]> => (await d.control.desktop.windows()).windows.find((x) => x.hwnd === h)?.rect ?? [], now = async (): Promise<number[]> => { let r = await rect(); for (const end = Date.now() + 700; Date.now() < end; ) { await sleep(60, signal); const n = await rect(); if (same(n, r) && sideOf(n, a.screens) !== undefined) return n; r = n; } return r; };
    const a = await this.around(d.control), is = a.windows.find((x) => x.hwnd === h), m0 = this.was.get(h); if (is && !is.min && sideOf(is.rect, a.screens) === p && (!o.home || inside(is.rect, o.home))) { this.was.set(h, { place: p, rect: is.rect, ours: o.ours ?? m0?.ours ?? false }); return; } // it stands there already
    await this.step(d, { do: 'window', what: p, windowId: String(h) }); let r = await now(); const on = (m: number[] | undefined): boolean => !m || inside(r, m);
    if (a.screens.length === 2 && r.length > 3 && !on(o.home)) { await this.step(d, { do: 'window', what: 'next', windowId: String(h) }); await this.step(d, { do: 'window', what: p, windowId: String(h) }); r = await now(); }
    this.was.set(h, { place: p, rect: r, ours: o.ours ?? this.was.get(h)?.ours ?? false });
  }
  /** A browser window of its own for a side: that browser started once more. undefined: no browser is open yet, and the address itself starts the owner's own one. */
  private async fresh(d: Deps): Promise<Win | undefined> {
    const { signal } = d.who, c = d.control, w = await c.desktop.windows(), b = w.windows.filter((x) => BROWSERS.test(x.app)), exe = (b.find((x) => !isOwnPage(x)) ?? b[0])?.app; if (!exe) return undefined; const name = STARTS.find(([r]) => r.test(exe))?.[1], app = name && (await c.desktop.apps()).find((x) => name.test(x.name))?.name; if (!app) throw new Refused('now', 'I do not know how to open a second window of your browser.');
    const had = new Set(w.windows.map((x) => x.hwnd)); await c.act({ do: 'app', name: app }, 'desktop', { ...d.who, since: Date.now() }); // a second window, also when the first is only seconds old
    for (const end = Date.now() + c.openWaitMs; ; await sleep(50, signal)) { const n = (await c.desktop.windows()).windows.find((x) => !had.has(x.hwnd) && BROWSERS.test(x.app) && x.title); if (n) { await this.raise(d, n.hwnd); return n; } if (Date.now() > end) throw new Refused('now', 'Your browser did not open a second window.'); }
  }

  /** The same from a private window: a private one. Never an ordinary one instead. */
  private async veiled(d: Deps, from: number | undefined): Promise<Win> {
    const c = d.control, now = async (): Promise<Win | undefined> => { const w = await c.desktop.windows(); return w.windows.find((x) => x.hwnd === w.front && c.veiled(x.hwnd)); };
    try { if (from !== undefined && !(await now())) await this.raise(d, from); await d.job(false).act({ do: 'mask' }, 'owner'); } catch (e) { if (!(e instanceof Refused || e instanceof Replan) || e instanceof Stopped || e instanceof OwnerMoved) throw e; throw new Refused('now', `${e.message} So I opened nothing, and nothing went to your ordinary window.`); }
    const w = await now(); if (!w) throw new Refused('now', 'The private window did not stay in front, so I opened nothing.'); return w;
  }

  /** Something was put on one half while a window filled the whole screen: that window takes the other half, or the owner would see no split at all. Of several it is the one in front, which the owner is looking at. The ones behind stay, also when the one in front may not be moved. */
  private async aside(d: Deps, a0: Around, i: Item, n: number, home: number[] | undefined): Promise<string | undefined> {
    const fills = (x: Win): boolean => { const cx = x.rect[0]! + x.rect[2]! / 2, m = a0.screens.find((q) => cx >= q[0]! && cx < q[0]! + q[2]!); return !x.min && !!m && (!home || m === home || same(m, home)) && x.rect[2]! >= m[2]! * 0.96 && x.rect[3]! >= m[3]! * 0.88; };
    if (n !== 1 || i.hwnd === undefined || i.ok === false) return undefined; const w = a0.windows.find(fills); if (!w || w.hwnd === i.hwnd || w.admin || offLimits({ ...w, program: w as Program })) return undefined;
    const p: Place = /left/.test(i.place) ? 'right' : /right/.test(i.place) ? 'left' : i.place === 'top' ? 'bottom' : 'top'; try { await this.put(d, w.hwnd, p, home ? { home } : {}); } catch (e) { if (!(e instanceof Refused || e instanceof Replan) || e instanceof Stopped || e instanceof OwnerMoved) throw e; return undefined; } return `The window that filled the screen is on the ${placeName(p)} now.`;
  }

  /* ---------- several tasks, each on its side ---------- */
  private async go(d: Deps, items: Item[], asked = false): Promise<Done> {
    const { signal } = d.who, c = d.control, a0 = await this.around(c), taken = new Set<number>(); let home: number[] | undefined, saw = false, playing = false;
    // From a private window, or "in incognito": every new page of this sentence opens in a private window, and no ordinary one is used or looked into.
    const web = items.some((i) => i.task?.kind === 'web' && !i.stay); if (web) await c.clear(signal); const from = web && (await c.hidden(signal)) ? (await c.desktop.windows()).front : undefined, veil = asked || from !== undefined;
    // One side that does not work never stops another. A stop, a no, and the owner's own hands end everything.
    const part = async (i: Item, f: () => Promise<void>): Promise<void> => { signal.throwIfAborted(); try { await f(); } catch (e) { signal.throwIfAborted(); if (e instanceof Stopped || e instanceof OwnerMoved || e instanceof GateRefused || !(e instanceof Unsure || e instanceof Refused || e instanceof Replan)) throw e; i.ok = false; i.line = e.message; saw ||= d.who.run.labels.untrusted; } };
    const place = async (i: Item, ours: boolean): Promise<void> => { taken.add(i.hwnd!); await this.put(d, i.hwnd!, i.place, { ...(ours || this.was.get(i.hwnd!)?.ours ? { ours: true } : {}), ...(home ? { home } : {}) }); if (!home) { const r = this.was.get(i.hwnd!)!.rect, a = await this.around(c); home = a.screens.find((m) => r[0]! + r[2]! / 2 >= m[0]! && r[0]! + r[2]! / 2 < m[0]! + m[2]!); } };
    const start = async (i: Item, more: boolean): Promise<void> => {
      const t = i.task; if (!t) throw new Unsure(`I do not know what to do for "${i.words.slice(0, 80)}".`); if (t.kind === 'which') throw new Unsure(`Which one do you mean: ${t.choices.join(', ')}?`);
      if (t.kind === 'this') { const w = a0.windows.find((x) => x.hwnd === a0.front) ?? a0.windows.find((x) => !x.min); if (!w || w.admin) throw new Refused('now', 'I see no window in front that I could put there.'); i.hwnd = w.hwnd; return place(i, false); }
      if (t.kind === 'app') {
        const open = t.start.do === 'front' ? a0.windows.find((x) => x.app === (t.start as { app: string }).app && !x.admin && !taken.has(x.hwnd)) : t.start.do === 'focus' ? a0.windows.find((x) => String(x.hwnd) === (t.start as { windowId: string }).windowId && !taken.has(x.hwnd)) : undefined;
        if (open) { i.hwnd = open.hwnd; await this.raise(d, open.hwnd); return place(i, false); }
        const name = t.start.do === 'front' ? d.context.apps.find((n) => n.toLowerCase() === t.name.toLowerCase()) ?? t.start.name : undefined, had = new Set((await c.desktop.windows()).windows.map((x) => x.hwnd)); await d.job(false).act(name ? { do: 'app', name } : t.start, 'owner');
        const what = await c.landed(signal), w = await this.around(c), n = w.windows.find((x) => !had.has(x.hwnd) && !x.min) ?? w.windows.find((x) => x.hwnd === w.front && !taken.has(x.hwnd)); if (what || !n) throw new Refused('now', `${t.name} did not come to the front. It may still be starting.`);
        i.hwnd = n.hwnd; return place(i, !had.has(n.hwnd));
      }
      for (const q of t.queue ?? []) if (q.kind === 'inspect') await d.heard(q.host);
      // A page. The window: the one of this side if Jarvis opened it, one of the owner's that shows the service they named, or a new one.
      const a = await this.around(c), mine = this.find(i.place, a), secret = veil && !i.stay, may = (x: Win): boolean => !secret || c.veiled(x.hwnd); let h = typeof mine === 'object' && !taken.has(mine.hwnd) && BROWSERS.test(mine.app) && may(mine) && this.was.get(mine.hwnd)?.ours ? mine.hwnd : undefined, url = t.url;
      if (h === undefined && t.named && t.site) for (const x of a.windows.filter((x) => BROWSERS.test(x.app) && !x.admin && !x.min && !taken.has(x.hwnd) && may(x) && titled(t.site!, x.title)).slice(0, 2)) { await this.raise(d, x.hwnd); const s = await c.desktop.strip(signal).catch(() => undefined); if (s?.hwnd === x.hwnd && onSite(t.site, s.url)) { h = x.hwnd; if (!t.q && !t.queue) url = ''; break; } }
      const ours = h === undefined || !!this.was.get(h)?.ours, made = h === undefined ? await (secret ? this.veiled(d, from) : this.fresh(d)) : undefined, first = h === undefined && !made; h ??= made?.hwnd;
      if (first) { const had = new Set((await c.desktop.windows()).windows.map((x) => x.hwnd)); await this.step(d, { do: 'open', url, built: true }); for (const end = Date.now() + c.openWaitMs; h === undefined; await sleep(50, signal)) { h = (await c.desktop.windows()).windows.find((x) => !had.has(x.hwnd) && BROWSERS.test(x.app) && x.title)?.hwnd; if (h === undefined && Date.now() > end) throw new Refused('now', 'No browser window came.'); } }
      i.hwnd = h!; await this.raise(d, h!); await place(i, ours); if (first) { i.was = 'about:blank'; i.title = ''; } if (first || !url) return; // it is on its way, or it is there already
      if (made) { i.was = 'about:blank'; i.title = made.title; } else if (i.title === undefined) { const s = await c.desktop.strip(signal).catch((e: unknown) => { if (e instanceof Replan) return undefined; throw e; }); i.was = s?.url ?? 'about:blank'; i.title = s?.title ?? ''; } // a new window shows nothing yet, so nothing is read in it
      const near = i.was === 'about:blank' || ((x, y) => x === y || x.endsWith('.' + y) || y.endsWith('.' + x))(hostOf(i.was!), hostOf(url)); await this.step(d, { do: 'open', url, built: true, ...(near ? { here: true } : {}), ...(secret ? { veiled: true } : {}) }); // another site gets a tab of its own, and nobody has to read this page once more to know it
      // A page that is not opened in this tab comes as a new one, in the browser window used last. Until it is there no other window may come forward, or it would land on the wrong side.
      for (const end = Date.now() + 1500; more && c.coming && Date.now() < end; await sleep(40, signal)) { const n = (await c.desktop.windows()).windows.find((x) => x.hwnd === h); if (!n || n.title !== i.title) break; }
    };
    const finish = async (i: Item): Promise<void> => {
      const t = i.task as Exclude<Task, { kind: 'which' }>; await this.raise(d, i.hwnd!); const job = d.job(playing);
      if (t.kind === 'web') {
        const play = t.then.some((x) => x.do === 'play' || x.do === 'playHere'); if (t.queue) { for (const q of t.queue) i.line = await job.webTask(q, true); saw = true; i.ok = true; return; }
        if (!play) i.line = t.q ? `Opened ${t.name}.` : `${cap(t.name)} is open.`;
        if (!play && !(await stood(c, t.url, i.hwnd!, i.was, signal))) { const note = await loaded(c, t.url, signal, 'desktop', i.was ?? 'about:blank'); if (note) throw new Unsure(note); for (const end = Date.now() + 1500; t.q && Date.now() < end && NO_PAGE.test((await c.desktop.windows()).windows.find((x) => x.hwnd === i.hwnd)?.title ?? ''); ) await sleep(60, signal); /* a page without a name is still on its way to another one */ if (WALL.test((await c.desktop.strip(signal).catch(() => undefined))?.url ?? '')) throw new Unsure('Google wants to know first whether you are a person. Please answer that yourself.'); }
        for (const x of t.then) { await job.act(x, 'owner'); if (job.saidBack) i.line = [x.do === 'play' ? undefined : i.line, job.saidBack].filter(Boolean).join(' '); } if (play) { playing = true; saw = true; }
      } else { if (t.kind === 'app') { for (const x of t.then) await job.act(x, 'owner'); await job.confirm(); } i.line = job.saidBack ?? `${cap(t.name)} is open.`; if (t.kind === 'this') i.line = 'This window is here now.'; else if (t.then.some((x) => x.do === 'type')) i.line = `Wrote it in ${t.name}.`; }
      i.ok = true;
    };
    const rank = (i: Item): number => (i.task?.kind === 'this' ? 0 : i.task?.kind === 'web' ? 1 : 2); // pages first: they load while programs start
    const order = [...items].sort((a, b) => rank(a) - rank(b)), last = order.at(-1); for (const i of order) await part(i, () => start(i, i !== last));
    const aside = await this.aside(d, a0, items[0]!, items.length, home);
    for (let left = items.filter((i) => i.ok === undefined), since = Date.now(), moved = 0; left.length; ) { // whatever is there first is finished first
      /** The last page may have the same name as the one before it: then its new address counts, once it has stood for a moment. */
      const named = async (l: Item[], f: number): Promise<boolean> => { const [i] = l; if (l.length !== 1 || !i?.title || i.hwnd !== f) return false; const u = (await c.desktop.strip(signal).catch(() => undefined))?.url; if (!u || u === i.was) return false; moved ||= Date.now(); return Date.now() - moved > 400; };
      const { windows: w, front } = await c.desktop.windows(), there = (i: Item): boolean => i.task!.kind !== 'web' || i.title === undefined || ((n) => !!n && n !== i.title && !NO_PAGE.test(n))(w.find((x) => x.hwnd === i.hwnd)?.title), next = left.find((i) => i.hwnd === front && there(i)) ?? left.find(there) /* the one in front first: nothing has to be changed for it */ ?? (Date.now() - since > (left.length === 1 ? 1500 : 2500) || (await named(left, front)) ? left[0] : undefined);
      if (!next) { await sleep(80, signal); await c.clear(signal); continue; } await part(next, () => finish(next)); left = left.filter((i) => i !== next); since = Date.now();
    }
    // Where they really stand now, never where they were sent.
    const a = await this.around(c); for (const i of items) { const w = i.hwnd !== undefined ? a.windows.find((x) => x.hwnd === i.hwnd) : undefined; if (w && i.ok && a.screens.length && !stands(w.rect, i.place, a.screens)) { i.ok = false; i.line = `${i.line} But its window did not go to the ${placeName(i.place)}.`; } const m = w && this.was.get(w.hwnd); if (m && w) m.rect = w.rect; }
    return { ok: items.every((i) => i.ok), say: items.length === 1 ? [cap(items[0]!.line ?? ''), aside].filter(Boolean).join(' ') : items.map((i) => `${cap(placeName(i.place))}: ${i.line ?? ''}`).join('\n'), saw: saw || d.who.run.labels.untrusted };
  }

  /* ---------- going on with one side ---------- */
  private async on(d: Deps, p: Place, words: string, t: Task | undefined, veil = false): Promise<Done> {
    const c = d.control, { signal } = d.who, w = this.find(p, await this.around(c)); if (typeof w === 'string') return this.none(p, w); const k = command(words);
    if (!w) { if (!t) return this.none(p); await this.room(d, p); return this.go(d, [{ place: p, words, task: t }], veil); }
    const web = BROWSERS.test(w.app), seek = web ? (SEEK.exec(k) ?? SEEK_HI.exec(k))?.[1] : undefined;
    if (seek && !veil && !(t?.kind === 'web' && t.named)) { // "search for ..." on a side means the service that is there now, by its real address
      await this.raise(d, w.hwnd); const now = await c.desktop.strip(signal).catch(() => undefined), url = now?.url, s = SITES.find((x) => x.search && onSite(x, url)), q = asSaid(words, seek);
      if (s) { this.claim(w, p); const { ours } = this.was.get(w.hwnd)!; this.was.get(w.hwnd)!.ours = true; try { return await this.go(d, [{ place: p, words, stay: true, task: { kind: 'web', name: `"${q}" on ${s.name}`, url: searchUrl(s, q)!, site: s, named: true, q, then: [] }, ...(now ? { title: now.title, was: url ?? 'about:blank' } : {}) }]); } finally { const m = this.was.get(w.hwnd); if (m) m.ours = ours; } }
    }
    // Another site: its own search field, when it shows one. Without one the words are looked up on the web, as ever.
    if (seek && !veil && !(t?.kind === 'web' && t.named)) { const l = await c.look('desktop', { signal, bare: true }).catch(() => undefined); if (l?.url && /^https:/.test(l.url) && !onSite(siteById('google')!, l.url) && [resolve(l, { name: 'search', kind: 'field' }, 'fill'), resolve(l, { name: 'search' }, 'click')].some((f) => !('none' in f))) { this.claim(w, p); return { ok: true, go: { words: `search for ${asSaid(words, seek)} on this site`, web: false } }; } }
    if (t && t.kind !== 'this') { await this.room(d, p); return this.go(d, [{ place: p, words, task: t }], veil); }
    this.claim(w, p); await this.raise(d, w.hwnd); const stop = /^(?:pause|stop|roko|ruko|rok do|pause karo|pause kar do|paused)(?: (?:it|the video|the music|video))?$/.test(k), run = /^(?:play|resume|continue|unpause|play karo|chalao|chala do)(?: (?:it|the video|the music|video))?$/.test(k);
    if (web && (stop || run)) { const say = await this.video(d, stop); if (say) return { ok: true, say }; }
    // In an editor "write" and "type" are the same; "write a letter" stays work for the model.
    return { ok: true, go: { words: /^(notepad|wordpad|winword)(\.exe)?$/i.test(w.app) ? words.replace(/^write,? +(?!(?:a|an|the|my|some|something|me|down|about|in|to|for|code|how)\b)(?!.*\babout\b)/i, 'type ') : words, web } };
  }
  /** From now on this window is remembered at this side: the owner speaks of it there. */
  private claim(w: Win, p: Place): void { const m = this.was.get(w.hwnd); if (!m || !same(m.rect, w.rect)) this.was.set(w.hwnd, { place: p, rect: w.rect, ours: !!m?.ours }); }
  /** Pause and play for the video of this side, by the player's own button. The media keys of Windows go to whichever video played last, and that can be the one on the other side. undefined: no YouTube video here. */
  private async video(d: Deps, stop: boolean): Promise<string | undefined> {
    const c = d.control, { signal } = d.who, look = () => c.look('desktop', { signal, bare: true }), find = (l: Awaited<ReturnType<typeof look>>, what: RegExp) => page(l).all.find((x) => /^button\b/.test(x.role) && what.test(norm(x.name))), PAUSE = /^pause(?: \(k\)| keyboard shortcut k)?$/i, PLAY = /^play(?: \(k\)| keyboard shortcut k)?$/i;
    let l = await look(); if (!VIDEO.test(l.url ?? '')) return undefined; const from = stop ? PAUSE : PLAY, to = stop ? PLAY : PAUSE, b = find(l, from); if (!b) return find(l, to) ? (stop ? 'The video is paused already.' : 'The video is playing already.') : undefined;
    for (let n = 0; ; n++) try { await this.step(d, { do: 'press', at: { ref: b.ref }, is: { name: b.name } }); break; } catch (e) { if ((e as { code?: string }).code === 'unchanged') break; if (!(e instanceof Replan) || n > 3) throw e; await sleep(120, signal); }
    for (const end = Date.now() + 3000; ; await sleep(100, signal)) { l = await look(); if (find(l, to)) return stop ? 'Paused the video.' : 'The video goes on.'; if (Date.now() > end) throw new Refused('now', `I pressed ${stop ? 'Pause' : 'Play'}, but I cannot see that the video ${stop ? 'stopped' : 'plays'}.`); }
  }

  /* ---------- the sides themselves ---------- */
  private async swap(d: Deps): Promise<Done> {
    const l = this.shown(await this.around(d.control)); if (!l.length) return { ok: false, why: 'unclear', say: 'I see no windows side by side.' }; for (const o of l) await this.put(d, o.win.hwnd, OTHER[o.place]); return { ok: true, say: l.length === 1 ? `Moved it to the ${placeName(OTHER[l[0]!.place])}.` : 'Swapped the sides.' };
  }
  private async back(d: Deps): Promise<Done> { const a = await this.around(d.control), l = [...this.was].filter(([h]) => a.windows.some((x) => x.hwnd === h)); for (const [h, m] of l) { if (a.windows.find((x) => x.hwnd === h)?.min) await this.raise(d, h); await this.put(d, h, m.place); } const n = (await this.around(d.control)).windows, over = (x: number[], y: number[]): boolean => Math.min(x[0]! + x[2]!, y[0]! + y[2]!) - Math.max(x[0]!, y[0]!) > 24 && Math.min(x[1]! + x[3]!, y[1]! + y[3]!) - Math.max(x[1]!, y[1]!) > 24;
    for (const [h] of l) { const at = n.findIndex((x) => x.hwnd === h); if (at >= 0 && (n[at]!.min || n.slice(0, at).some((x) => !x.min && !l.some(([k]) => k === x.hwnd) && over(x.rect, n[at]!.rect)))) await this.raise(d, h); } // only what something else covers
    return { ok: l.length > 0, say: l.length > 2 ? 'All sides are back.' : l.length > 1 ? 'Both sides are back.' : 'It is back on its side.' }; }
  private async shut(d: Deps, p: Place, w: Win): Promise<Done> {
    if (BROWSERS.test(w.app) && !this.was.get(w.hwnd)?.ours) { await this.raise(d, w.hwnd); const n = (await d.control.desktop.strip(d.who.signal).catch(() => undefined))?.tabs.length ?? 0; if (n > 1) return { ok: false, say: `The browser window on the ${placeName(p)} is one of yours and has ${n} tabs, so I left it open. Close it yourself, or tell me which page to close.` }; }
    await this.raise(d, w.hwnd); // in front, so its question about unsaved work can be seen
    await d.job(false).act({ do: 'window', what: 'close', windowId: String(w.hwnd) }, 'owner'); this.was.delete(w.hwnd); return { ok: true, say: `Closed the ${placeName(p)} one.` };
  }
  /** The helper knows quarters, halves and the whole screen. What that means is said. */
  private async size(d: Deps, how: 'big' | 'full' | 'small', p: Place, w: Win): Promise<Done> {
    this.claim(w, p); const a = await this.around(d.control), m = this.was.get(w.hwnd)!, now = m.place, q = /^(top|bottom)(left|right)$/.exec(now), side = q?.[2] as 'left' | 'right' | undefined; await this.raise(d, w.hwnd);
    if (how === 'small') { if (m.full) { await this.put(d, w.hwnd, now); return { ok: true, say: `It is back on the ${placeName(now)}.` }; } if (q || (now !== 'left' && now !== 'right')) return { ok: false, say: 'A quarter of the screen is the smallest I can make it.' }; await this.put(d, w.hwnd, `top${now}` as Place); return { ok: true, say: `The ${now} one is a quarter of the screen now.` }; }
    if (how === 'big' && q && side && !this.shown(a).some((o) => o.place === OTHERS_IN_COLUMN[now as keyof typeof OTHERS_IN_COLUMN])) { await this.put(d, w.hwnd, side); return { ok: true, say: `It has the whole ${side} half now.` }; }
    await this.step(d, { do: 'window', what: 'max', windowId: String(w.hwnd) }); m.full = true; const was = String(w.rect); for (let n = 0, last = ''; n < 12; n++) { const r = (await d.control.desktop.windows()).windows.find((x) => x.hwnd === w.hwnd)?.rect; if (r) m.rect = r; if (!r || (String(r) !== was && String(r) === last)) break; last = String(r); await sleep(20, d.who.signal); } // until it has its new size and stands still
    return { ok: true, say: `${how === 'big' ? 'The next size after a half is the whole screen, so' : 'The'} ${how === 'big' ? 'the ' : ''}${placeName(p)} one has the whole screen now. Say "show both again" to see both.` };
  }
}
/** Google asks for a captcha. Jarvis never answers one. */
const WALL = /^https:\/\/www\.google\.[a-z.]+\/sorry\//;
const inside = (r: number[], m: number[]): boolean => { const x = r[0]! + r[2]! / 2, y = r[1]! + r[3]! / 2; return x >= m[0]! && x < m[0]! + m[2]! && y >= m[1]! && y < m[1]! + m[3]!; };
const OTHERS_IN_COLUMN = { topleft: 'bottomleft', bottomleft: 'topleft', topright: 'bottomright', bottomright: 'topright' } as const;
const of = (t: Task | undefined): { task?: Task } => (t ? { task: t } : {});
/** Good enough to call it that side: some programs cannot be as small as a quarter, so only the middle and the edge are looked at. */
export function stands(r: number[], p: Place, screens: number[][]): boolean {
  if (sideOf(r, screens) === p) return true; const s = screens.find((m) => r[0]! + r[2]! / 2 >= m[0]! && r[0]! + r[2]! / 2 < m[0]! + m[2]!); if (!s) return false; const x = (r[0]! + r[2]! / 2 - s[0]!) / s[2]!, y = (r[1]! + r[3]! / 2 - s[1]!) / s[3]!;
  return (!/left/.test(p) || x < 0.45) && (!/right/.test(p) || x > 0.55) && (!/top/.test(p) || y < 0.48) && (!/bottom/.test(p) || y > 0.48);
}
