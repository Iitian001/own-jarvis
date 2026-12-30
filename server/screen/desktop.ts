/** Desktop lane: other programs on the owner's screen, through the native helper. */
import type { Control, Look } from '../../shared/index.ts';
import type { HandsApi, Msg } from './hands.ts';
import { block, BROWSERS, chord, one, OWN_APP, OWN_TITLE } from './review.ts';
import { Moved, nothing, OwnerMoved, Refused, Replan, sleep, Stopped, type At, type Driver, type Found, type Step } from './types.ts';
import { isThin, jpegOf, shotOfWindow, windowRect } from './window-picture.ts';

type Item = [id: number, role: string, name: string, value: string, state: string, flags: number, x: number, y: number, w: number, h: number, aid?: string];
const F = { focus: 1, disabled: 2, password: 4, opens: 8, press: 16, readonly: 32, text: 64 };
/** How long the owner's hands must rest before a step they interrupted is tried again. */
const REST = 1200, LOST = 'I lost sight of your mouse and keyboard for a moment, so I look again first.', HALF = 'I lost sight of your mouse and keyboard in the middle of a step, so I stopped there.';
/** More than any browser window shows at once: the tabs must not be cut off by a long page. */
const MANY = 3000;
const EDITORS = /^(notepad|wordpad|winword|onenote|testapp)\.exe$/i;
/** What the old Notepad and WordPad call their text field. */
const SHEET = /^(text editor|rich text window)$/i;
/** Plain words for the helper's short codes. Codes that mean "look again" become Replan. */
export function trouble(m: Msg): Error { return Object.assign(explain(m), { code: String(m.err ?? 'failed') }); }
/** After these answers a press may have happened all the same. */
export const maybeDone = (e: unknown): boolean => ['unchanged', 'timeout', 'helper_gone', 'hook_lost', 'failed'].includes((e as { code?: string }).code ?? '');
/** The helper's line for a control, without what stands in it: that text is the owner's, and this sentence goes into answers, the journal and the log.
 *  Its name stays, in the quotes the helper puts around it. A name can be text too (a notice that slid in, a message in a list) with quotes of its own: those become plain marks, so nothing of it stands outside the quotes, where the journal would take it for Jarvis's own words. */
const bare = (l: unknown): string => { const s = String(l ?? '').split(' ="')[0]!, a = s.indexOf('"'), b = s.lastIndexOf('"'); return b > a ? s.slice(0, a + 1) + s.slice(a + 1, b).replace(/["“”]/g, "'") + s.slice(b) : s; };
function explain(m: Msg): Error {
  const code = String(m.err ?? 'failed');
  if (code === 'paused' || code === 'owner_busy') return new OwnerMoved(); if (code === 'hook_lost') return new OwnerMoved(HALF); if (code === 'stopped') return new Stopped('You pressed Esc twice, so I stopped.'); if (code === 'old_task') return new Stopped('That task is over. Ask again to start a new one.');
  const fixed: Record<string, string> = { no_watcher: 'I cannot watch for your mouse and keyboard, so I do not touch anything.', locked_or_admin_prompt: 'The screen is locked, or Windows is asking for permission.', admin_window: 'That window runs as administrator, so Windows does not let me use it.', helper_gone: 'The screen helper stopped. I am starting it again.', input_blocked: 'Windows refused the mouse or keyboard input.' };
  const never: Record<string, string> = { other_computer: 'That is on another computer. I open only files on this one.', bad_target: 'I can open only web pages, Windows settings, programs in the Start menu and files on this computer.', off_limits: 'Password, security and command windows are off limits.' };
  if (never[code]) return new Refused('block', never[code]); if (code === 'must_ask') return new Refused('now', `This ${m.why ?? 'needs your yes'}, so I do it only after you say yes.`);
  if (fixed[code]) return new Refused('now', fixed[code]);
  if (code === 'value_differs') return new Refused('now', 'Not finished: the field shows something else than I typed.'); // half typed: never type it again
  const soft: Record<string, string> = { not_found: 'I cannot find that on the screen.', gone: 'That is no longer on the screen.', ambiguous: `Two things match: ${bare(m.line)}`, covered: `Something covers it: ${bare(m.found)}`, disabled: 'That is switched off right now.', changed: 'The target changed.', unchanged: 'The screen did not change.', needs_approval: 'The target changed.', form_changed: 'What is filled in changed after you said yes.', form_unreadable_and_something_was_done_since: 'I cannot read every field there, and something was done since you said yes.', ticket_unknown_or_spent: 'That yes was used already.', ticket_expired: 'That took too long, so the permission ran out.', not_in_start_menu: 'That program is not in the Start menu.', window_changed: 'Another window came to the front while I was typing.', focus_failed: 'The field did not take the cursor.', timeout: 'It took too long.', not_activated: 'Windows kept another window in front.', one_screen: 'There is only one screen.', no_window: 'That window is gone.' };
  return new Replan(soft[code] ?? `It did not work (${code}${m.msg ? ': ' + m.msg : ''}).`);
}

export type Win = { hwnd: number; title: string; app: string; class: string; pid: number; min: boolean; admin: boolean; rect: number[] };
export const isOwnPage = (w: { title: string; app: string; class?: string }): boolean => OWN_APP.test(w.app) || /^(JarvisGlass|JarvisTop|JarvisApp|JarvisOverlay)$/i.test(w.class ?? '') || (BROWSERS.test(w.app) && OWN_TITLE.test(w.title));
/** One tab of one browser window. The number stays the same for as long as the tab lives. */
export type Tab = { hwnd: number; id: number };
/** The browser window in front: its own tabs, and the address of the page it shows. */
export type Strip = { hwnd: number; app: string; title: string; tabs: { id: number; name: string; on: boolean }[]; url?: string; /** the browser's own start page is on show */ empty?: true; /** the window has an address field of its own that shows the site of its page: it is a browser, whatever its program is called */ bar?: boolean; /** a private window: Incognito, InPrivate, Private Browsing */ hidden?: true };
/** Edge and Firefox say it in the title of the window, Chrome only on a button beside the address field. */
const HIDDEN = /\bInPrivate\b|\(Incognito\)|^New Incognito tab\b|Private Browsing\)?$/, MASK = /^(incognito|inprivate)\b/i;
const control = ([id, role, name, value, state, f, x, y, w, h, aid]: Item): Control => ({ ref: `d${id}`, role: state ? `${role} ${state}` : role, name: one(name), ...(aid ? { automationId: one(aid, 160), aid: one(aid, 160) } : {}), ...(value && value !== name ? { value } : {}), ...(f & F.password ? { secret: true, value: undefined } : {}), ...(f & F.focus ? { focused: true } : {}), box: [x, y, w, h] });
const area = (i: Item): number => i[8] * i[9];
/** The page itself. Frames inside it are documents too, but never larger. */
const pageOf = (items: Item[]): Item | undefined => items.filter((i) => i[1] === 'document').sort((a, b) => area(b) - area(a))[0];
/** The address of the page in front. Two pages at the same place: the browser also reports one that is not in front, as it can do while a tab is shared or controlled. Then nobody knows which one is meant, so there is no address. */
const addressOf = (items: Item[]): string | undefined => {
  const p = pageOf(items); if (!p || !/^https?:/.test(p[3]) || EMPTY.test(p[3])) return undefined; const mid = (a: Item, b: Item): boolean => { const x = a[6] + a[8] / 2, y = a[7] + a[9] / 2; return x > b[6] && x < b[6] + b[8] && y > b[7] && y < b[7] + b[9]; }, within = (a: Item, b: Item): boolean => a[6] >= b[6] - 2 && a[7] >= b[7] - 2 && a[6] + a[8] <= b[6] + b[8] + 2 && a[7] + a[9] <= b[7] + b[9] + 2;
  return items.some((o) => o !== p && o[1] === 'document' && /^https?:/.test(o[3]) && !within(o, p) && (mid(o, p) || mid(p, o))) ? undefined : p[3];
};
/** A new tab with nothing in it. Only the browser itself can have such an address. about:blank is not one of them: a page can open that and write into it.
 * Which form UI Automation reports is not proven on Windows, so each of them counts: Chrome's page calls itself new-tab-page (with another search engine than Google new-tab-page-third-party) and is newtab from outside, as in Brave and Edge;
 * Edge's page itself comes from ntp.msn.com/edge/ntp; Firefox has about:newtab, about:home in a new window and about:privatebrowsing in a private one. */
const EMPTY = /^((chrome|edge|brave|about):(\/\/)?(newtab|new-tab-page(-third-party)?)\/?|about:(home|privatebrowsing)|https:\/\/ntp\.msn\.com\/edge\/ntp([?#]\S*)?)$/;
/** What only a browser has: an address field of its own, outside the page, with the site of the page in it. A program that merely shows a web page has none, and a page can only draw inside itself. */
const siteIn = (v: string): string => v.trim().replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/^www\./i, '').split(/[/?#\s]/)[0]!.toLowerCase();
const hasBar = (items: Item[]): boolean => { const p = pageOf(items), h = p && /^https?:/.test(p[3]) ? siteIn(p[3]) : ''; return !!p && !!h && items.some((i) => { if (i[1] !== 'edit' || siteIn(i[3]) !== h) return false; const x = i[6] + i[8] / 2, y = i[7] + i[9] / 2; return x < p[6] || x > p[6] + p[8] || y < p[7] || y > p[7] + p[9]; }); };
/** The browser's own tabs. A page can call anything a tab, but it can only draw inside itself. */
const ownTabs = (items: Item[]): Item[] => { const p = pageOf(items); return items.filter((i) => { if (i[1] !== 'tab') return false; const x = i[6] + i[8] / 2, y = i[7] + i[9] / 2; return !p || x < p[6] || x > p[6] + p[8] || y < p[7] || y > p[7] + p[9]; }); };
const holds = (p: Item, i: Item): boolean => { const x = i[6] + i[8] / 2, y = i[7] + i[9] / 2; return x >= p[6] && x <= p[6] + p[8] && y >= p[7] && y <= p[7] + p[9]; };
const bareUrl = (v: string): string => v.trim().replace(/^https:\/\/(www\.)?/i, '').replace(/\/$/, '');
/** The same site for going on in its tab. Google keeps many services on one address: there the first part of the path has to be the same as well. */
const sameTab = (a: string, b: string): boolean => { try { const x = new URL(a), y = new URL(b), h = (u: URL): string => u.host.toLowerCase().replace(/^www\./, ''); return x.protocol === y.protocol && h(x) === h(y) && (!/(^|\.)google\.[a-z.]+$/.test(h(x)) || x.pathname === '/' || x.pathname.split('/')[1] === y.pathname.split('/')[1]); } catch { return false; } };
/** Something stands in a field of the page that is not a search and not part of its address: a comment, a mail, a form. */
const written = (items: Item[], p: Item, url: string): boolean => { let u = url; try { u = decodeURIComponent(url.replace(/\+/g, ' ')); } catch { /* as it is */ } u = u.toLowerCase(); return items.some((i) => /^(edit|document)$/.test(i[1]) && i !== p && !(i[5] & F.readonly) && holds(p, i) && !/^https?:/.test(i[3]) && !!i[3].trim() && !/\bsearch\b/i.test(i[2]) && !u.includes(i[3].trim().toLowerCase())); };
export type AppEntry = { name: string; target: string };

export class Desktop implements Driver {
  readonly lane = 'desktop' as const; /** Our painter switched the eyes off for a moment: then no list is waited for. */ resting = false; private h: HandsApi; private epoch = 0; private index: { at: number; apps: AppEntry[] } = { at: 0, apps: [] };
  /** Which task a piece of work belongs to. Bound when it first touches the screen and never changed: finished or replaced work keeps its old number, and the helper refuses that. */
  private owner = new WeakMap<AbortSignal, number>();
  constructor(h: HandsApi) { this.h = h; }
  private bind(signal: AbortSignal): number | undefined { signal.throwIfAborted(); if (this.h.task === undefined) return; if (!this.owner.has(signal)) this.owner.set(signal, this.h.task); return this.owner.get(signal); }
  /** The only way from here to the mouse and keyboard. When the owner's hands got in between before anything was touched, it waits until they rest. The ticket still has to fit then. */
  private async run(steps: Msg[], signal: AbortSignal, more: Msg = {}, handed?: () => void): Promise<Msg> {
    for (let n = 0; ; n++) {
      const task = this.bind(signal); handed?.(); const r = await this.h.do(steps, { ...(task === undefined ? {} : { task }), ...more }); if (r.ok) return r;
      const ran = Number(r.done ?? r.fail?.at ?? 0), stop = (e: Error): never => { (e as Error & { done: number }).done = ran; throw e; };
      // Loose text that is already partly there. Whoever tries again would write it twice, so nobody does.
      const failed = steps[Number(r.fail?.at ?? 0)] ?? steps[0]!, loose = failed.do === 'type' || (failed.do === 'set' && failed.add === true), half = r.err === 'timeout' ? (steps.some((s) => s.do === 'type' || (s.do === 'set' && s.add === true)) ? r : undefined) : !loose ? undefined : r.fail && (r.fail.err === 'value_differs' || r.fail.typed > 0) && ['value_differs', 'window_changed', 'focus_failed'].includes(r.fail.err) ? r.fail as Msg : undefined;
      if (half && r.err === 'timeout') await this.h.ask('pause'); // it may still be typing
      if (half) stop(Object.assign(new Refused('now', `${trouble(half).message} I stopped there and do not type it again by myself. Please look at the field.`), { code: String(half.err ?? 'failed') }));
      // Only emptying a field: doing it again can neither double nor lose a word. In a real Edge a page that puts its hint back reads as "something else", and the message to a second person ended there.
      if (steps.length === 1 && failed.do === 'set' && failed.add !== true && failed.text === '' && r.fail?.err === 'value_differs') stop(new Replan('The field is not empty yet.'));
      // A later step of a batch already ran: never send the list again.
      if (ran > 0) stop(trouble(r.fail ?? r));
      // Nobody was watching the owner's hands for a moment. "blind": the helper holds still only because the watcher was lost.
      const first = steps[0]!, bare = steps.every((s) => !s.ticket) && ['press', 'click', 'set', 'type', 'key'].includes(first.do), lost = r.err === 'paused' && !!this.h.blind;
      if (n < 3 && (lost || r.err === 'no_watcher' || r.fail?.err === 'no_watcher')) {
        await this.h.steady(signal).catch((e: Error) => { signal.throwIfAborted(); throw new Refused('now', e.message); }); const clean = !r.fail || (r.fail.clean && !r.fail.at);
        if (!clean) throw new OwnerMoved(HALF); if (bare || (r.fail && first.ticket)) throw new Moved(LOST); if (!this.h.blind) continue; // a used ticket is gone
      } else {
        if (r.err !== 'paused' || r.why === 'asked' || n === 3) stop(trouble(r.fail ?? r)); if (bare) throw new Moved(); // no ticket that checks the place again
      }
      for (let seen = -1, still = Date.now(); Date.now() - still < REST; await sleep(60, signal)) { const t = await this.h.ask('status'); if (t.stopped) throw trouble({ err: 'stopped' }); if ((t.asked && !this.h.blind) || t.err) throw new OwnerMoved(); if (t.owner + t.foreign !== seen) { seen = t.owner + t.foreign; still = Date.now(); } }
      await this.h.ask('resume');
    }
  }
  /** Adds what the helper wants to see: its ticket, or nothing when it needs none. */
  private with(step: Msg, t: Found['ticket']): Msg { return t.pass ? { ...step, ticket: t.pass } : step; }

  async windows(): Promise<{ front: number; windows: Win[] }> { const r = await this.h.ask('windows'); if (r.err) throw trouble(r); return r as { front: number; windows: Win[] }; }
  /** Programs in the Start menu. Read once by the helper, kept here for matching names without waiting. */
  async apps(fresh = false): Promise<AppEntry[]> {
    if (fresh || !this.index.apps.length || Date.now() - this.index.at > 10 * 60_000) { const r = await this.h.ask('apps', { q: '', refresh: fresh || this.index.at > 0 }); if (r.apps?.length) this.index = { at: Date.now(), apps: (r.apps as AppEntry[]).filter((a) => !/uninstall|deinstall|\bremove\b/i.test(a.name)) }; }
    return this.index.apps;
  }
  get knownApps(): AppEntry[] { return this.index.apps; }

  /** Our own page asked the question or took the typed command, so it is in front. Work belongs to the window behind it. */
  async aside(signal: AbortSignal): Promise<void> {
    const w = await this.windows(), f = w.windows.find((x) => x.hwnd === w.front); if (!f || !isOwnPage(f)) return;
    const next = w.windows.find((x) => !x.min && !isOwnPage(x) && !/^(progman|workerw|shell_traywnd)$/i.test(x.class)); if (!next) throw new Replan('Only my own page is open.');
    await this.run([{ do: 'front', hwnd: next.hwnd }], signal);
  }
  /** After the owner answered in our page: go back to the window, and the browser tab, the question was about. Only switches windows and tabs. */
  async bring(o: { windowId?: string; title: RegExp; /** the tab that was opened */ tab?: Tab }, signal: AbortSignal): Promise<void> {
    const shows = async (h: number) => { for (let n = 0; n < 60; n++) { const t = await this.windows(); if (o.title.test(t.windows.find((x) => x.hwnd === h)?.title ?? '')) return true; await sleep(25, signal); } return false; };
    if (o.tab) { // this one and no other: an older tab can have the same name and the same words in it
      const { hwnd, id } = o.tab; if ((await this.windows()).front !== hwnd) await this.run([{ do: 'front', hwnd }], signal);
      const all = (await this.items(signal, MANY)).items, tabs = all.filter((i) => i[1] === 'tab' && (i[0] === id || ownTabs(all).includes(i))), like = tabs.filter((i) => o.title.test(i[2])), t = tabs.find((i) => i[0] === id) ?? (like.length === 1 ? like[0]! : undefined);
      if (!t) throw new Replan(like.length ? 'More than one tab looks like the page I opened.' : 'The page I opened is gone.'); if (!/selected|chosen/.test(t[4])) await this.tap(t[0], signal); if (!(await shows(hwnd))) throw new Replan('The page I opened shows something else now.'); return;
    }
    const w = await this.windows(), hit = w.windows.find((x) => !isOwnPage(x) && o.title.test(x.title) && (!o.windowId || String(x.hwnd) === o.windowId)) ?? w.windows.find((x) => String(x.hwnd) === o.windowId);
    const go = async (h: number) => { if (h !== (await this.windows()).front) await this.run([{ do: 'front', hwnd: h }], signal); };
    if (hit && o.title.test(hit.title)) return go(hit.hwnd);
    for (const b of w.windows.filter((x) => BROWSERS.test(x.app) && (!o.windowId || String(x.hwnd) === o.windowId))) { // same browser window, other tab
      await go(b.hwnd); const tab = (await this.items(signal)).items.find((i) => i[1] === 'tab' && o.title.test(i[2])); if (!tab) continue;
      await this.tap(tab[0], signal); if (await shows(b.hwnd)) return;
    }
    if (hit) return go(hit.hwnd); throw new Replan('The window I asked about is gone.');
  }

  private async tap(id: number, signal: AbortSignal): Promise<void> { const step = { do: 'press', id }, k = await this.h.ask('fact', { step }); if (k.err) throw trouble(k); await this.run([this.with(step, { pass: k.ticket })], signal); }
  /** The browser tab that is open in the front window, if it shows its tabs. */
  async tab(signal: AbortSignal): Promise<Tab | undefined> { const r = await this.strip(signal), t = r.tabs.find((i) => i.on); return t && { hwnd: r.hwnd, id: t.id }; }
  async strip(signal: AbortSignal): Promise<Strip> {
    const r = await this.items(signal, MANY), url = addressOf(r.items);
    return { hwnd: r.hwnd as number, app: r.app as string, title: r.title as string, tabs: ownTabs(r.items).map((i) => ({ id: i[0], name: i[2], on: /selected|chosen/.test(i[4]) })), ...(url ? { url } : EMPTY.test(pageOf(r.items)?.[3] ?? '') ? { empty: true as const } : {}), ...(url && hasBar(r.items) ? { bar: true } : {}), ...(HIDDEN.test(r.title as string) || r.items.some((i) => i[1] === 'button' && MASK.test(i[2]) && !holds(pageOf(r.items) ?? i, i)) ? { hidden: true as const } : {}) };
  }
  /** One step of the browser's own, outside what the owner is asked about: only `over` and showTab use it. */
  private async own(step: Msg, signal: AbortSignal): Promise<void> { const k = await this.h.ask('fact', { step }); if (k.err) throw trouble(k); if (k.mustAsk) throw new Replan('That needs a question.'); await this.run([this.with(step, { pass: k.ticket })], signal); }
  /**
   * Goes to an address in the tab in front instead of opening one more. Only when that tab shows the same site (by its real address) or is empty, and nothing the owner wrote on it would be lost.
   * What stands in the address field is read before Enter: a browser likes to add the end of an address it knows. False: not done, and nothing was opened.
   */
  async over(url: string, signal: AbortSignal, /** only into an empty tab: what this one shows is still wanted */ empty = false): Promise<boolean> {
    const w = await this.windows(), f = w.windows.find((x) => x.hwnd === w.front); if (!f || f.admin || !BROWSERS.test(f.app)) return false;
    const brief = AbortSignal.any([signal, AbortSignal.timeout(700)]), both = await (async () => ({ at: await this.strip(brief), now: await this.items(brief, MANY) }))().catch((e: unknown) => { if (e instanceof Replan || (brief.aborted && !signal.aborted)) return undefined; throw e; }); if (!both) return false; // a window that cannot be read right now holds nobody up: then a new tab
    const { at, now } = both, page = pageOf(now.items); if (now.hwnd !== at.hwnd || !page || !BROWSERS.test(at.app) || !at.tabs.some((t) => t.on) || !(at.empty || (!empty && at.url && at.bar && sameTab(at.url, url) && !written(now.items, page, at.url)))) return false;
    const bar = async (): Promise<Item | undefined> => { const r = await this.items(signal, MANY), p = pageOf(r.items); if (r.hwnd !== at.hwnd || !p) return undefined; const l = r.items.filter((i) => i[1] === 'edit' && i[5] & F.focus && !holds(p, i)); return l.length === 1 ? l[0] : undefined; }, soon = async (ok: () => Promise<boolean>, ms: number): Promise<boolean> => { for (const end = Date.now() + ms; ; await sleep(30, signal)) { if (await ok()) return true; if (Date.now() > end) return false; } };
    let mine = false;
    try {
      let b: Item | undefined; mine = true; await this.own({ do: 'key', keys: 'ctrl+l' }, signal); if (!(await soon(async () => !!(b = await bar()), 600))) return false;
      await this.own({ do: 'set', id: b![0], text: url }, signal).catch((e: unknown) => { if (e instanceof Moved || !(e instanceof Replan || (e instanceof Refused && e.level === 'now'))) throw e; }); // "reads as something else": the end the browser added. All of it is read again below, before Enter
      const reads = async (): Promise<boolean> => { const i = await bar(); if (!i) return false; const t = await this.h.ask('text', { of: i[0] }); return bareUrl(String(t.text ?? '')) === bareUrl(url); };
      await this.own({ do: 'key', keys: 'delete' }, signal); if (!(await soon(reads, 500))) return false; // takes away only what is marked, which is that end
      await this.own({ do: 'key', keys: 'enter' }, signal); mine = !(await soon(async () => !(await bar()) || (await this.strip(signal)).url !== at.url, 1500)); return !mine;
    } catch (e) { if (e instanceof Replan || (e instanceof Refused && e.level === 'now' && !signal.aborted)) return false; throw e; }
    finally { if (mine && !signal.aborted) try { if (await bar()) for (let n = 0; n < 2; n++) await this.own({ do: 'key', keys: 'esc' }, signal); } catch (e) { if (!(e instanceof Replan)) throw e; } } // the address field as it was
  }
  /** One more tab in the browser window in front, when it is not on an empty one already. */
  async tabs(signal: AbortSignal): Promise<void> { const a = await this.strip(signal); if (a.empty) return; await this.own({ do: 'key', keys: 'ctrl+t' }, signal); for (const end = Date.now() + 2500; Date.now() < end; await sleep(40, signal)) { const s = await this.strip(signal).catch(() => undefined); if (s && s.hwnd === a.hwnd && s.empty) return; } }
  async raise(hwnd: number, signal: AbortSignal): Promise<void> { if ((await this.windows()).front !== hwnd) await this.run([{ do: 'front', hwnd }], signal); }
  /** Goes to a tab and waits until its page tells its address. While the page changes, the old address can still be there, so one that does not fit has to stay for a moment before it counts. */
  async showTab(id: number, fits: (url: string) => boolean, signal: AbortSignal, ms = 3000): Promise<string | undefined> {
    await this.tap(id, signal); let last: string | undefined, since = Date.now();
    for (const end = Date.now() + ms; Date.now() < end; await sleep(30, signal)) {
      const s = await this.strip(signal).catch((e: unknown) => { if (e instanceof Replan) return undefined; throw e; }); const t = s?.tabs.find((x) => x.id === id); if (!s || !t?.on) { since = Date.now(); continue; }
      if (s.url && fits(s.url)) return s.url; if (s.url !== last) { last = s.url; since = Date.now(); } if (last && Date.now() - since > 700) break;
    }
    return last;
  }

  /** The newest control list of the front window. Normally already in memory; waits only while it is being read. */
  private async items(signal: AbortSignal, max = 400): Promise<Msg & { items: Item[] }> {
    let r = await this.h.ask('list', { items: true, max }); const end = Date.now() + 4000;
    for (let front: number | undefined; ; ) {
      if (r.err === 'helper_gone' || r.err === 'timeout') throw trouble(r);
      front ??= (await this.windows()).front; if (r.hwnd === front && !r.stale) break;
      if (Date.now() > end) { if (r.hwnd === front && r.items.length) break; throw new Replan(r.err ? `I cannot read this window: ${r.err}` : 'I cannot read this window yet.'); }
      await sleep(12, signal); r = await this.h.ask('list', { items: true, max }); front = undefined;
    }
    return r as Msg & { items: Item[] };
  }
  /** The one large text field of the window in front, as an editor has it, and all that stands in it. No `ref`: no such field here (a window for saving), or nobody can tell which of several. No `text`: it cannot be read, and then nobody may call it empty. `tabs`: the tabs this window shows (the Notepad of Windows 11 has them, an older Notepad has none), `on`: the one that is chosen. */
  async sheet(signal: AbortSignal): Promise<{ hwnd: string; app: string; title: string; tabs: number[]; on?: number; ref?: string; text?: string }> {
    await this.aside(signal); const r = await this.items(signal), pad = /^(notepad|wordpad)(\.exe)?$/i.test(String(r.app)) /* there a text that begins with an address is still a text, not a web page */, all = r.items.filter((i) => !(i[5] & (F.password | F.readonly)) && (i[1] === 'document' ? pad || !/^https?:/.test(i[3]) : i[1] === 'edit' && SHEET.test(i[2]))), on = all.filter((i) => i[5] & F.focus);
    const tabs = r.items.filter((i) => i[1] === 'tab'), now = tabs.find((i) => /selected/.test(i[4])), base = { hwnd: String(r.hwnd), app: r.app as string, title: one(r.title as string), tabs: tabs.map((i) => i[0]), ...(now ? { on: now[0] } : {}) }, i = all.length === 1 ? all[0] : on.length === 1 ? on[0] : undefined; if (!i) return base;
    const t = await this.h.ask('text', { of: i[0], max: 200_000 }); return { ...base, ref: `d${i[0]}`, ...(typeof t.text === 'string' ? { text: t.text || i[3] } : {}) }; // an older helper said "" also when it could not read: then the list of controls may still know. Now it says "unreadable", and nothing is called empty
  }
  /** The one control that has the cursor, and its window: a single question to the program, where a look reads everything in it. The question is what a harmless key would hit, so it needs no ticket and touches nothing. undefined: it cannot be told now. */
  async cursor(signal: AbortSignal): Promise<{ hwnd: string; app: string; title: string; control?: Control } | undefined> {
    signal.throwIfAborted(); const r = await this.h.ask('fact', { step: { do: 'key', keys: 'home' } }); if (r.err === 'helper_gone' || r.err === 'timeout') throw trouble(r); if (r.err || r.off_limits || isOwnPage({ title: String(r.title), app: String(r.app), class: r.class as string })) return undefined;
    return { hwnd: String(r.hwnd), app: r.app as string, title: one(r.title as string), ...(r.item ? { control: control(r.item as Item) } : {}) };
  }
  /** All the words in one field, asked of that field alone. undefined: it cannot be read. The helper says "" for that and for an empty field too; an empty letter in Word is not "", it holds one line end. */
  async words(ref: string): Promise<string | undefined> { const t = await this.h.ask('text', { of: Number(ref.replace(/^d/, '')), max: 200_000 }); return typeof t.text === 'string' && t.text !== '' && t.text !== '(hidden)' ? t.text : undefined; }
  /** Is this text empty for certain? The helper must have measured it: a text that merely came back as "" may be one that could not be read, and is never called empty. */
  async empty(ref: string): Promise<boolean> { const t = await this.h.ask('text', { of: Number(ref.replace(/^d/, '')), max: 200_000 }); return t.text === '' && t.empty === true; }
  /** Where the screen stands now, to see later whether anything happened. */
  async mark(): Promise<{ front: number; gen?: number }> { const [w, l] = await Promise.all([this.windows(), this.h.ask('list', { items: true, max: 0 })]); return { front: w.front, gen: l.gen as number | undefined }; }
  /** Has another window come to the front, or has anything in this one changed since then? undefined: cannot be told. */
  async changed(m: { front: number; gen?: number }): Promise<boolean | undefined> { if ((await this.windows()).front !== m.front) return true; if (m.gen === undefined) return undefined; const l = await this.h.ask('list', { since: m.gen, max: 1 }); return !!l.lines?.length || !!l.gone?.length || l.stale === true; }
  async look(o: { picture?: boolean; picturesOk?: boolean; /** every cell of a sheet, for code that reads a table; a model gets the short list */ cells?: boolean; signal: AbortSignal }): Promise<Look> {
    await this.aside(o.signal); let r = await this.items(o.signal); if (o.cells && /^excel(\.exe)?$/i.test(String(r.app)) && r.items.length >= 400) r = await this.items(o.signal, MANY); /* a big Excel window shows some 600 cells: cut off, the end of a table is not seen */ const all = await this.windows();
    const controls: Control[] = r.items.map(control);
    const page = pageOf(r.items)?.[3] ?? '', url = /^https?:/.test(page) && !EMPTY.test(page) ? page : undefined; // Edge's own new tab comes from a web address
    const look: Look = { epoch: ++this.epoch, at: Date.now(), lane: 'desktop', app: r.app as string, title: one(r.title as string), ...(url ? { url } : {}), windowId: String(r.hwnd), controls,
      windows: all.windows.filter((w) => w.hwnd !== r.hwnd && !isOwnPage(w) && w.class !== 'Progman').slice(0, 15).map((w) => ({ id: String(w.hwnd), title: one(w.title, 80), app: w.app, min: w.min })) };
    if (all.windows.find((w) => w.hwnd === r.hwnd)?.admin) look.high = true; // as far as known Windows gives an ordinary program nothing of what is inside it either: then the picture below is all there is
    // The helper already woke Chrome, Edge and Electron before this list. A picture is only the fallback when that list is still thin.
    // Never the whole desktop, and never live video. A rich list stays text.
    if (isThin(controls) && o.picturesOk !== false) {
      const rect = windowRect(all.windows.find((w) => w.hwnd === r.hwnd)?.rect);
      if (rect) { const s = await this.h.ask('shot', shotOfWindow(rect)), jpeg = jpegOf(s, rect); if (jpeg) look.jpeg = jpeg; }
    }
    return look;
  }
  private at(a: At): Msg { return 'ref' in a ? { id: Number(a.ref.replace(/^d/, '')) } : 'automationId' in a ? { aid: a.automationId, ...(a.role ? { role: a.role } : {}) } : 'name' in a ? { name: a.name, ...(a.role ? { role: a.role } : {}) } : { x: Math.round(a.x), y: Math.round(a.y) }; }
  private step(s: Step): Msg {
    switch (s.do) {
      case 'press': { const t = this.at(s.at); return 'x' in s.at || s.button === 'right' || s.count === 2 ? { do: 'click', ...t, button: s.button ?? 'left', count: s.count ?? 1 } : { do: 'press', ...t }; }
      case 'type': return s.into ? { do: 'set', ...this.at(s.into), text: s.text, ...(s.replace === false ? { add: true } : {}) } : { do: 'type', text: s.text };
      case 'keys': return { do: 'key', keys: chord(s.chord) };
      case 'drag': { const p = (a: At): number[] => { if (!('x' in a)) throw new Replan('I need the exact place for that.'); return [Math.round(a.x), Math.round(a.y)]; }; return { do: 'drag', from: p(s.from), to: p(s.to), ms: s.ms ?? 250 }; }
      case 'window': return { do: 'win', what: s.what, ...(s.windowId ? { hwnd: Number(s.windowId) } : {}) };
      default: return { do: s.do };
    }
  }
  async fact(s: Step, signal: AbortSignal, fresh = false): Promise<Found> {
    this.bind(signal);
    /** Opening something: the helper checks the target and gives a ticket when it wants one. */
    const opens = async (target: string, base: Found, from?: string): Promise<Found> => { const step = { do: 'open', target, ...(from ? { from } : {}) }, k = await this.h.ask('ticket', { step, asked: fresh }); if (k.err) throw trouble(k); return { ...base, opaque: false, id: target, ...(k.mustAsk ? { mustAsk: k.mustAsk as string } : {}), ticket: { step, target, ...(k.ticket ? { pass: k.ticket as string, asked: k.asked as boolean } : {}) } }; };
    if (s.do === 'open') return opens(s.url, nothing('desktop'), s.built ? 'recipe' : undefined);
    if (s.do === 'path') return opens(s.path, nothing('desktop'));
    if (s.do === 'app') {
      const list = await this.apps(), hit = list.find((a) => a.name.toLowerCase() === s.name.toLowerCase()) ?? list.find((a) => a.target === s.name);
      if (!hit) throw new Replan(`There is no program called "${s.name}" in the Start menu.`); return opens(hit.target, { ...nothing('desktop', hit.name), name: hit.name });
    }
    if (s.do !== 'focus' && !(s.do === 'window' && (s.windowId || s.what === 'desktop'))) await this.aside(signal);
    if (s.do === 'focus' || s.do === 'scroll') { const w = await this.windows(), x = w.windows.find((x) => String(x.hwnd) === (s.do === 'focus' ? s.windowId : String(w.front))); if (!x && s.do === 'focus') throw new Replan('That window is gone.'); return { ...nothing('desktop', x?.app, x?.title), opaque: false, id: String(x?.hwnd ?? 0), ticket: { windowId: String(x?.hwnd ?? 0) } }; }
    let spot: Step = s; if (s.do === 'drag') { const at = async (a: At): Promise<At> => { if (!('ref' in a)) return a; const i = (await this.items(signal, MANY)).items.find((i) => `d${i[0]}` === a.ref); if (!i) throw new Replan('That is no longer on the screen.'); return { x: i[6] + i[8] / 2, y: i[7] + i[9] / 2 }; }; spot = { ...s, from: await at(s.from), to: await at(s.to) }; }
    const step = this.step(spot); if (!this.resting && (s.do === 'type' || (s.do === 'press' && 'ref' in s.at))) await this.items(signal, 1); // the list must belong to the window in front; a place on the screen needs no list, the helper asks Windows what lies there
    const r = await this.h.ask('fact', { step, ...(fresh ? { fresh } : {}) }); if (r.err) throw trouble(r); const f = this.read(s, step, r);
    if (s.do === 'press' && f.class === '#32770' && /^(save as|open)$/i.test(f.title)) { const v = (await this.items(signal, MANY)).items.filter((i) => i[1] === 'edit' && /^file name:?$/i.test(i[2])); if (v.length === 1) f.saveAs = v[0]![3]; } return f;
  }
  /** Our painter's steps, all looked up in one question: places on its sheet and in its own window, nothing with letters. Undefined: this helper cannot do that, or a window for files is open. */
  async facts(list: Step[], signal: AbortSignal): Promise<Found[] | undefined> {
    this.bind(signal); await this.aside(signal); const steps = list.map((s) => this.step(s)), r = await this.h.ask('facts', { steps }); if (!Array.isArray(r.facts) || r.facts.length !== list.length) return undefined;
    const out: Found[] = []; for (const [i, k] of (r.facts as Msg[]).entries()) { if (k.err) { if (!i) throw trouble(k); break; } const f = this.read(list[i]!, steps[i]!, k); if (f.class === '#32770') return undefined; out.push(f); } return out;
  }
  private read(s: Step, step: Msg, r: Msg): Found {
    const app = r.app as string, title = one(r.title as string), i = r.item as Item | null, doc = r.doc as [string, string] | null, web = BROWSERS.test(app) || /^https?:\/\/(127\.|localhost|\[::1\])/i.test(doc?.[1] ?? ''); // our own page counts as a page in whatever shows it
    const content = (r.fields as [string, string][]).filter(([, v]) => v !== doc?.[1]).map(([n, v]) => `  ${one(n) || 'field'}: ${block(v)}`).join('\n');
    const base: Found = { ...nothing('desktop', app, title), ...(web && doc && /^https?:/.test(doc[1]) ? { url: doc[1] } : {}), ...(content ? { content } : {}), ...(r.path || r.pkg ? { program: { path: r.path as string, pkg: r.pkg as string } } : {}), ...(r.mustAsk ? { mustAsk: r.mustAsk as string } : {}), ...(r.blind ? { blind: true } : {}), ...(r.class ? { class: r.class as string } : {}), ...(r.same ? { within: true } : {}),
      ticket: { step, ...(r.ticket ? { pass: r.ticket as string, asked: r.asked as boolean } : {}), windowId: String(r.hwnd) } };
    if (s.do === 'window') return { ...base, opaque: false, id: String(r.hwnd) }; if (!i) return base;
    const [id, role, raw, value, state, f, x, y, w, h, aid] = i, name = one(raw), pw = !!(f & F.password);
    const editable = !pw && !(f & F.readonly) && (/^(edit|combo|spinner)$/.test(role) || (role === 'document' && (!!(f & F.text) || EDITORS.test(app)) && !/^https?:/.test(value)));
    return { ...base, role: role === 'edit' ? 'textbox' : role, name, labels: [name].filter(Boolean), editable, secret: pw || (editable && /\b(cvv|cvc|security code|card.?number|otp|one.time (code|password)|pin)\b/i.test(name)), multiline: editable && EDITORS.test(app), disabled: !!(f & F.disabled),
      ...(pw ? {} : { value }), ...(aid ? { automationId: one(aid, 160) } : {}), ...(/^(checkbox|radio)$/.test(role) ? { ticked: /\b(on|selected|ticked)\b/.test(state) } : {}),
      ...(/\b(on|selected|checked)\b/.test(state) ? { on: true } : /\boff\b/.test(state) ? { on: false } : {}),
      ...(role === 'link' && /^https?:/.test(value) ? { href: value } : {}), expands: !!(f & F.opens) && !(f & F.press), search: editable && /^(search|find)\b|\bsearch( box)?$|^(enter|type)( your| a)? search (text|terms?|words?|query)$/i.test(name.trim()),
      opaque: !editable && !pw && /^(pane|window|custom|other|group|image|document|titlebar)$/.test(role) && !(f & F.press), id: String(id), ticket: { ...base.ticket, box: [x, y, w, h] } };
  }
  async emit(s: Step, f: Found, o: { approved: boolean; signal: AbortSignal; handed?: () => void }): Promise<void> {
    if (o.approved && f.ticket.pass && !f.ticket.asked) { // the yes came another way: take a ticket that covers the whole form, for the same thing only
      const n = await this.fact(s, o.signal, true); if (n.id !== f.id || n.name !== f.name || n.role !== f.role || n.title !== f.title || n.app !== f.app) throw new Replan('The target changed.'); f = n;
    }
    if (f.mustAsk && !o.approved) throw trouble({ err: 'must_ask', why: f.mustAsk });
    const t = f.ticket; let steps: Msg[];
    if (s.do === 'open' || s.do === 'app' || s.do === 'path') steps = [this.with(t.step!, t)];
    else if (s.do === 'focus') steps = [{ do: 'front', hwnd: Number(t.windowId) }];
    else if (s.do === 'scroll') { const w = (await this.windows()).windows.find((x) => String(x.hwnd) === t.windowId), r = w?.rect; steps = [{ do: 'wheel', dy: -Math.round(s.dy / 100) * 120 || (s.dy > 0 ? -120 : 120), ...(r ? { x: Math.round(r[0]! + r[2]! / 2), y: Math.round(r[1]! + r[3]! / 2) } : {}) }]; }
    else steps = [this.with(t.step!, t)];
    if (t.box) void this.h.ask('box', { rect: t.box });
    const stop = () => { void this.h.ask('pause'); }; o.signal.addEventListener('abort', stop, { once: true });
    try { await this.run(steps, o.signal, {}, o.handed); } finally { o.signal.removeEventListener('abort', stop); if (t.box) setTimeout(() => void this.h.ask('box'), 500).unref(); }
  }
  /** Keys and clicks for Blender (server/blender/seat.ts), which looks at its own pictures after them: in one call, without the look at the controls that Blender does not have. */
  async quick(list: { s: Step; f: Found }[], signal: AbortSignal): Promise<void> {
    for (const { f } of list) if (f.mustAsk) throw trouble({ err: 'must_ask', why: f.mustAsk }); const stop = () => { void this.h.ask('pause'); }; signal.addEventListener('abort', stop, { once: true });
    try { await this.run(list.map(({ f }) => this.with(f.ticket.step!, f.ticket)), signal); } finally { signal.removeEventListener('abort', stop); }
  }
  /** Only moves the pointer. */ async point(x: number, y: number, signal: AbortSignal): Promise<void> { await this.run([{ do: 'move', x: Math.round(x), y: Math.round(y) }], signal); }
  /** Several steps that need no new question, in one helper call, then a look. Stops at the first failure. Never retries a step that already ran. */
  /** `blind`: nobody wants to know what changed, so the helper does not wait for that either. */
  /** Milliseconds Paint gets to take a click inside a form. In the real Paint 6, 3 and 0 lost no corner in 24 forms each, once one form in 24 came out wrong with 6; the look at the saved picture finds that (laptop, 30 Dec 2026). */ static rest = 6;
  async emitMany(list: { s: Step; f: Found }[], signal: AbortSignal, blind = false): Promise<Msg> {
    const steps: Msg[] = [];
    for (const { s, f } of list) {
      if (f.mustAsk) throw trouble({ err: 'must_ask', why: f.mustAsk });
      const t = f.ticket;
      if (s.do === 'scroll') { const w = (await this.windows()).windows.find((x) => String(x.hwnd) === t.windowId), r = w?.rect; steps.push({ do: 'wheel', dy: -Math.round(s.dy / 100) * 120 || (s.dy > 0 ? -120 : 120), ...(r ? { x: Math.round(r[0]! + r[2]! / 2), y: Math.round(r[1]! + r[3]! / 2) } : {}) }); }
      else steps.push({ ...this.with(t.step!, t), ...(blind && (s.do === 'press' || s.do === 'drag') ? { calm: true, rest: Desktop.rest } : {}) });
      if (t.box && !(blind && steps.length > 1)) void this.h.ask('box', { rect: t.box });
    }
    const gen = blind ? 0 : (await this.mark()).gen ?? 0, stop = () => { void this.h.ask('pause'); }; signal.addEventListener('abort', stop, { once: true });
    try { return await this.run(steps, signal, blind ? {} : { observe: gen, settle: 120 }); }
    finally { signal.removeEventListener('abort', stop); setTimeout(() => void this.h.ask('box'), 500).unref(); }
  }
}
