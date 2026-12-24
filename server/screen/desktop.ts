/** Desktop lane: other programs on the owner's screen, through the native helper. */
import type { Control, Look } from '../../shared/index.ts';
import type { HandsApi, Msg } from './hands.ts';
import { block, BROWSERS, chord, one, OWN_TITLE } from './review.ts';
import { Moved, nothing, OwnerMoved, Refused, Replan, sleep, Stopped, type At, type Driver, type Found, type Step } from './types.ts';

type Item = [id: number, role: string, name: string, value: string, state: string, flags: number, x: number, y: number, w: number, h: number];
const F = { focus: 1, disabled: 2, password: 4, opens: 8, press: 16, readonly: 32, text: 64 };
/** How long the owner's hands must rest before a step they interrupted is tried again. */
const REST = 1200;
const EDITORS = /^(notepad|wordpad|winword|onenote|testapp)\.exe$/i;
/** Plain words for the helper's short codes. Codes that mean "look again" become Replan. */
export function trouble(m: Msg): Error {
  const code = String(m.err ?? 'failed');
  if (code === 'paused' || code === 'owner_busy') return new OwnerMoved(); if (code === 'stopped') return new Stopped('You pressed Esc twice, so I stopped.'); if (code === 'old_task') return new Stopped('That task is over. Ask again to start a new one.');
  const fixed: Record<string, string> = { no_watcher: 'I cannot watch for your mouse and keyboard, so I do not touch anything.', locked_or_admin_prompt: 'The screen is locked, or Windows is asking for permission.', admin_window: 'That window runs as administrator, so Windows does not let me use it.', helper_gone: 'The screen helper stopped. I am starting it again.', input_blocked: 'Windows refused the mouse or keyboard input.', hook_lost: 'I lost sight of your mouse and keyboard for a moment, so I stopped.' };
  const never: Record<string, string> = { other_computer: 'That is on another computer. I open only files on this one.', bad_target: 'I can open only web pages, Windows settings, programs in the Start menu and files on this computer.', off_limits: 'Password, security and command windows are off limits.' };
  if (never[code]) return new Refused('block', never[code]); if (code === 'must_ask') return new Refused('now', `This ${m.why ?? 'needs your yes'}, so I do it only after you say yes.`);
  if (fixed[code]) return new Refused('now', fixed[code]);
  const soft: Record<string, string> = { not_found: 'I cannot find that on the screen.', gone: 'That is no longer on the screen.', ambiguous: `Two things match: ${m.line ?? ''}`, covered: `Something covers it: ${m.found ?? ''}`, disabled: 'That is switched off right now.', changed: 'The target changed.', needs_approval: 'The target changed.', form_changed: 'What is filled in changed after you said yes.', form_unreadable_and_something_was_done_since: 'I cannot read every field there, and something was done since you said yes.', ticket_unknown_or_spent: 'That yes was used already.', ticket_expired: 'That took too long, so the permission ran out.', not_in_start_menu: 'That program is not in the Start menu.', window_changed: 'Another window came to the front while I was typing.', focus_failed: 'The field did not take the cursor.', value_differs: 'The field shows something else than I typed.', timeout: 'It took too long.', not_activated: 'Windows kept another window in front.', no_window: 'That window is gone.' };
  return new Replan(soft[code] ?? `It did not work (${code}${m.msg ? ': ' + m.msg : ''}).`);
}

export type Win = { hwnd: number; title: string; app: string; class: string; pid: number; min: boolean; admin: boolean; rect: number[] };
export const isOwnPage = (w: { title: string; app: string }): boolean => BROWSERS.test(w.app) && OWN_TITLE.test(w.title);
/** One tab of one browser window. The number stays the same for as long as the tab lives. */
export type Tab = { hwnd: number; id: number };
export type AppEntry = { name: string; target: string };

export class Desktop implements Driver {
  readonly lane = 'desktop' as const; private h: HandsApi; private epoch = 0; private index: { at: number; apps: AppEntry[] } = { at: 0, apps: [] };
  /** Which task a piece of work belongs to. Bound when it first touches the screen and never changed: finished or replaced work keeps its old number, and the helper refuses that. */
  private owner = new WeakMap<AbortSignal, number>();
  constructor(h: HandsApi) { this.h = h; }
  private bind(signal: AbortSignal): number | undefined { signal.throwIfAborted(); if (this.h.task === undefined) return; if (!this.owner.has(signal)) this.owner.set(signal, this.h.task); return this.owner.get(signal); }
  /** The only way from here to the mouse and keyboard. When the owner's hands got in between before anything was touched, it waits until they rest. The ticket still has to fit then. */
  private async run(steps: Msg[], signal: AbortSignal): Promise<Msg> {
    for (let n = 0; ; n++) {
      const task = this.bind(signal), r = await this.h.do(steps, task === undefined ? {} : { task }); if (r.ok) return r;
      if (r.err !== 'paused' || r.why === 'asked' || n === 3) throw trouble(r.fail ?? r);
      const s = steps[0]!; if (!s.ticket && ['press', 'click', 'set', 'type', 'key'].includes(s.do)) throw new Moved(); // no ticket that checks the place again
      for (let seen = -1, still = Date.now(); Date.now() - still < REST; await sleep(60, signal)) { const t = await this.h.ask('status'); if (t.stopped) throw trouble({ err: 'stopped' }); if (t.asked || t.err) throw new OwnerMoved(); if (t.owner + t.foreign !== seen) { seen = t.owner + t.foreign; still = Date.now(); } }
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
  private async aside(signal: AbortSignal): Promise<void> {
    const w = await this.windows(), f = w.windows.find((x) => x.hwnd === w.front); if (!f || !isOwnPage(f)) return;
    const next = w.windows.find((x) => !x.min && !isOwnPage(x) && !/^(progman|workerw|shell_traywnd)$/i.test(x.class)); if (!next) throw new Replan('Only my own page is open.');
    await this.run([{ do: 'front', hwnd: next.hwnd }], signal);
  }
  /** After the owner answered in our page: go back to the window, and the browser tab, the question was about. Only switches windows and tabs. */
  async bring(o: { windowId?: string; title: RegExp; /** the tab that was opened */ tab?: Tab }, signal: AbortSignal): Promise<void> {
    const shows = async (h: number) => { for (let n = 0; n < 60; n++) { const t = await this.windows(); if (o.title.test(t.windows.find((x) => x.hwnd === h)?.title ?? '')) return true; await sleep(25, signal); } return false; };
    if (o.tab) { // this one and no other: an older tab can have the same name and the same words in it
      const { hwnd, id } = o.tab; if ((await this.windows()).front !== hwnd) await this.run([{ do: 'front', hwnd }], signal);
      const tabs = (await this.items(signal)).items.filter((i) => i[1] === 'tab'), like = tabs.filter((i) => o.title.test(i[2])), t = tabs.find((i) => i[0] === id) ?? (like.length === 1 ? like[0]! : undefined);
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
  async tab(signal: AbortSignal): Promise<Tab | undefined> { const r = await this.items(signal), t = r.items.find((i) => i[1] === 'tab' && /selected|chosen/.test(i[4])); return t && { hwnd: r.hwnd as number, id: t[0] }; }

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
  async look(o: { picture?: boolean; signal: AbortSignal }): Promise<Look> {
    await this.aside(o.signal); const r = await this.items(o.signal);
    const controls: Control[] = r.items.map(([id, role, name, value, state, f, x, y, w, h]) => ({ ref: `d${id}`, role: state ? `${role} ${state}` : role, name: one(name), ...(value && value !== name ? { value } : {}), ...(f & F.password ? { secret: true, value: undefined } : {}), ...(f & F.focus ? { focused: true } : {}), box: [x, y, w, h] }));
    const url = r.items.find((i) => i[1] === 'document' && /^https?:/.test(i[3]))?.[3];
    const look: Look = { epoch: ++this.epoch, at: Date.now(), lane: 'desktop', app: r.app as string, title: one(r.title as string), ...(url ? { url } : {}), windowId: String(r.hwnd), controls };
    if (o.picture) { const s = await this.h.ask('shot', { full: true, half: true, q: 60 }); if (s.jpeg) look.jpeg = { data: s.jpeg as string, width: s.w as number, height: s.h as number }; }
    return look;
  }
  private at(a: At): Msg { return 'ref' in a ? { id: Number(a.ref.replace(/^d/, '')) } : 'name' in a ? { name: a.name, ...(a.role ? { role: a.role } : {}) } : { x: Math.round(a.x), y: Math.round(a.y) }; }
  private step(s: Step): Msg {
    switch (s.do) {
      case 'press': { const t = this.at(s.at); return 'x' in s.at || s.button === 'right' || s.count === 2 ? { do: 'click', ...t, button: s.button ?? 'left', count: s.count ?? 1 } : { do: 'press', ...t }; }
      case 'type': return s.into ? { do: 'set', ...this.at(s.into), text: s.text, ...(s.replace === false ? { add: true } : {}) } : { do: 'type', text: s.text };
      case 'keys': return { do: 'key', keys: chord(s.chord) };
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
    const step = this.step(s); if (s.do === 'press' || s.do === 'type') await this.items(signal, 1); // the list must belong to the window in front
    const r = await this.h.ask('fact', { step, ...(fresh ? { fresh } : {}) }); if (r.err) throw trouble(r); return this.read(s, step, r);
  }
  private read(s: Step, step: Msg, r: Msg): Found {
    const app = r.app as string, title = one(r.title as string), i = r.item as Item | null, doc = r.doc as [string, string] | null, web = BROWSERS.test(app) || /^https?:\/\/(127\.|localhost|\[::1\])/i.test(doc?.[1] ?? ''); // our own page counts as a page in whatever shows it
    const content = (r.fields as [string, string][]).filter(([, v]) => v !== doc?.[1]).map(([n, v]) => `  ${one(n) || 'field'}: ${block(v)}`).join('\n');
    const base: Found = { ...nothing('desktop', app, title), ...(web && doc && /^https?:/.test(doc[1]) ? { url: doc[1] } : {}), ...(content ? { content } : {}), ...(r.path || r.pkg ? { program: { path: r.path as string, pkg: r.pkg as string } } : {}), ...(r.mustAsk ? { mustAsk: r.mustAsk as string } : {}), ...(r.blind ? { blind: true } : {}),
      ticket: { step, ...(r.ticket ? { pass: r.ticket as string, asked: r.asked as boolean } : {}), windowId: String(r.hwnd) } };
    if (s.do === 'window') return { ...base, opaque: false, id: String(r.hwnd) }; if (!i) return base;
    const [id, role, raw, value, , f, x, y, w, h] = i, name = one(raw), pw = !!(f & F.password);
    const editable = !pw && !(f & F.readonly) && (/^(edit|combo|spinner)$/.test(role) || (role === 'document' && (!!(f & F.text) || EDITORS.test(app)) && !/^https?:/.test(value)));
    return { ...base, role: role === 'edit' ? 'textbox' : role, name, labels: [name].filter(Boolean), editable, secret: pw || (editable && /\b(cvv|cvc|security code|card.?number|otp|one.time (code|password)|pin)\b/i.test(name)), multiline: editable && EDITORS.test(app), disabled: !!(f & F.disabled),
      ...(role === 'link' && /^https?:/.test(value) ? { href: value } : {}), expands: !!(f & F.opens) && !(f & F.press), search: editable && /^(search|find)\b|\bsearch( box)?$/i.test(name.trim()),
      opaque: !editable && !pw && /^(pane|window|custom|other|group|image|document|titlebar)$/.test(role) && !(f & F.press), id: String(id), ticket: { ...base.ticket, box: [x, y, w, h] } };
  }
  async emit(s: Step, f: Found, o: { approved: boolean; signal: AbortSignal }): Promise<void> {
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
    try { await this.run(steps, o.signal); } finally { o.signal.removeEventListener('abort', stop); if (t.box) setTimeout(() => void this.h.ask('box'), 500).unref(); }
  }
}
