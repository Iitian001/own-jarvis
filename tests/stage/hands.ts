/**
 * Stand-in for jarvis-hands.exe on the stage: same questions, same answers, same limits and tickets (native/windows-hands/src: hands.rs, tickets.rs, routes.rs, eyes.rs),
 * but behind it are a real browser and a small editor on a virtual Linux screen. TESTS ONLY: Jarvis itself never loads this file, and on Windows the real helper does this work.
 * What it cannot be: there is no watcher for the owner's mouse, because nobody sits at this screen; only a test can say that his hand is on it (owner()). Real Windows has to prove that part, and all speeds.
 */
import { COUNT, findBar, type Finding } from './find-bar.ts';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { HandsApi, Msg } from '../../server/screen/hands.ts';
import type { Box, Chrome, Ctl, Page, Tab } from './chrome.ts';
import { menuCtls, SAVER, saverCtls } from './native.ts';
import type { Desk } from './atspi.ts';
import { nap, type Screen, type XWin } from './screen.ts';

export type Program = { /** as the Start menu calls it; without it, it cannot be started from there */ start?: string; app: string; path: string; pkg?: string; class?: string; chrome?: Chrome; kind: 'browser' | 'editor' | 'jarvis' | 'desk' | /** draws its window itself: Windows sees nothing in it (Blender) */ 'canvas'; /** a real program of this machine, read over its accessibility bus: which one it is, and its windows */ desk?: Desk; real?: string; owns?(w: XWin): boolean; /** keys that are others there */ keys?: Record<string, string>; /** the title as Windows would show it */ title?(t: string): string; launch?(url?: string): Promise<void> };
/** The volume of the laptop, and what is playing in the browser. */
export type Speaker = { level(set?: { set?: number; by?: number; mute?: boolean }): Promise<{ level: number; mute: boolean }> };
type Model = { gen: number; sum: string; win: XWin; hwnd: number; app: string; title: string; class: string; path: string; pkg: string; ctls: Ctl[]; page?: Page; tabs: Tab[]; on?: Tab; prog?: Program; at: number };
type Ticket = { show: string; secret: string; form?: string; asked: boolean; acts: number; task: number; until: number };
const DESKTOP = 1, now = (): number => performance.now(), norm = (s: string): string => s.replace(/\s+/g, ' ').trim().toLowerCase(), mid = (c: Ctl): [number, number] => [Math.round(c.box[0] + c.box[2] / 2), Math.round(c.box[1] + c.box[3] / 2)], holds = (b: Box, [x, y]: readonly [number, number]): boolean => x >= b[0] && x < b[0] + b[2] && y >= b[1] && y < b[1] + b[3];
class No extends Error { m: Msg; constructor(err: string, more: Msg = {}) { super(err); this.m = { err, ...more }; } }

const FREE = /^(shift\+)?(tab|up|down|left|right|home|end)$|^page(up|down)$|^ctrl\+(shift\+)?(home|end)$|^ctrl\+[acf]$/, freeKey = (k: string): boolean => FREE.test(k.toLowerCase().replaceAll(' ', ''));
/** May this be opened? As `judge` in routes.rs, for what exists here. undefined: yes. An object: with a ticket. */
export function judge(t: string, from: string | undefined, apps: string[]): { must?: string } | undefined {
  const l = t.toLowerCase(); if (!t || t.trim() !== t || /\p{Cc}/u.test(t)) throw new No('bad_target'); if (l.replaceAll('/', '\\').startsWith('\\\\') || l.startsWith('file:')) throw new No('other_computer');
  if (t.startsWith('app:')) { if (!apps.includes(t.slice(4))) throw new No('not_in_start_menu'); return {}; }
  const m = /^https?:\/\/(.*)$/.exec(l); if (!m) throw new No('not_on_stage', { msg: 'the stage has only a browser and an editor' }); const r = m[1]!, i = r.indexOf('/'), host = i < 0 ? r : r.slice(0, i), rest = i < 0 ? '' : r.slice(i + 1); if (!host || r.includes('\\') || host.includes('@')) throw new No('bad_target');
  return (l.startsWith('https://') && !/[?#]/.test(r) && rest.length < 60 && host.length <= 80) || from === 'owner' || from === 'recipe' ? undefined : {};
}
/** Labels that always need a yes, as `grave` in tickets.rs. */
export function grave(c: Pick<Ctl, 'role' | 'name' | 'full' | 'value' | 'password'>, page: string): string | undefined {
  if (c.password || /^(edit|combo|document|spinner)$/.test(c.role)) return undefined; const v = c.full || c.value;
  if ((c.role === 'row' && page.startsWith('https://web.whatsapp.com/')) || (c.role === 'link' && ((page.startsWith('https://web.telegram.org/') && /^https:\/\/web\.telegram\.org\/[ak]\/#[\w@-]{1,159}$/.test(v)) || (page.startsWith('https://www.youtube.com/') && /^https:\/\/www\.youtube\.com\/watch\?v=[\w&=%.-]{1,159}$/.test(v))))) return undefined;
  const n = c.name.toLowerCase(), w = n.split(/[^\p{L}\p{N}]+/u), has = (l: string): boolean => l.split(' ').some((x) => w.includes(x)); if (has('pay buy purchase donate bezahlen kaufen pagar comprar payer acheter') || /भुगतान|खरीद|支付|购买/.test(n)) return 'pays for something'; if (has('delete erase uninstall löschen eliminar borrar supprimer') || /हटा|删除/.test(n)) return 'deletes something'; return undefined;
}

const FLOWS = /^(enter|space|backspace|delete|(ctrl\+|shift\+|ctrl\+shift\+)?(left|right|up|down|home|end)|ctrl\+[abiucvxyz])$/;
export class StageHands extends EventEmitter implements HandsApi {
  private x: Screen; private progs: Program[]; private speaker: Speaker; watching = false; readonly blind = false; task = 0; private live = false; private working = false; private paused = false; private asked = false; private halted = false; private tickets = new Map<string, Ticket>(); private acts = 0; private batch = Number.MAX_SAFE_INTEGER; private last?: Model; private busy?: Promise<Model>; private seen = 0; private beat?: NodeJS.Timeout; private queue: Promise<unknown> = Promise.resolve();
  /** What was really done, for the log of a recording. */ readonly log: { at: number; what: string; ms: number; ok: boolean }[] = [];
  private home: { real: string; win: string } | undefined; private input = 0;
  /** The owner's hand on the mouse for so long: the pointer really moves, and this stand-in tells it as the watcher of the real helper does: his input is counted, and work holds still until it is told to go on. */
  async owner(ms: number): Promise<void> { for (const end = Date.now() + ms; Date.now() < end; await nap(40)) { this.input++; if (this.working && !this.paused) { this.paused = true; this.asked = false; } await this.x.tool('xdotool', ['mousemove_relative', '--', String(6 * (this.input % 2 ? 1 : -1)), '3']); } }
  /** `home`: the folder that stands in for C:\Users\Sam. A place in it is typed and read as Windows would write it, so the rules of Jarvis see a Windows path. */
  constructor(x: Screen, progs: Program[], speaker: Speaker, home?: { real: string; win: string }) { super(); this.x = x; this.progs = progs; this.speaker = speaker; this.home = home; }
  private get desk(): Desk | undefined { return this.progs.find((p) => p.desk)?.desk; }
  private asWindows(text: string): string { const h = this.home; return h && !this.desk && text.startsWith(h.real + '/') ? h.win + text.slice(h.real.length).replaceAll('/', '\\') : text; }
  async ensure(): Promise<void> { if (this.watching) return; this.watching = true; this.emit('watching', {}); let was = 0; const look = async (): Promise<void> => { const f = (await this.x.active()) || DESKTOP; if (f !== was) { was = f; this.emit('front', { hwnd: f }); } if (this.watching) { this.beat = setTimeout(() => void look(), 200); this.beat.unref(); } }; void look(); }
  async steady(signal: AbortSignal): Promise<void> { signal.throwIfAborted(); await this.ensure(); }
  close(): void { this.watching = false; clearTimeout(this.beat); }

  /* ---------- what is there ---------- */
  private prog(w: XWin): Program | undefined { return this.progs.find((p) => (p.owns ? p.owns(w) : p.chrome!.pid === w.pid)); }
  private named(w: XWin): { app: string; title: string; class: string; path: string; pkg: string } {
    const p = this.prog(w); if (!p) return { app: 'unknown.exe', title: w.title, class: w.class, path: '', pkg: '' };
    return { app: p.app, title: p.title?.(w.title) ?? w.title, class: p.app === 'powerpnt.exe' && /^Presenting: /.test(w.title) ? 'screenClass' : p.class ?? '', path: p.path, pkg: p.pkg ?? '' };
  }
  /** The empty desktop is a window too, as on Windows: it is in front when nothing else is. */
  private get empty(): XWin { return { id: DESKTOP, pid: 0, title: 'Program Manager', class: 'Progman', min: false, full: false, rect: [0, 0, this.x.size[0] - this.x.side, this.x.size[1] - this.x.low] }; } // what is left of Jarvis's column is the screen that windows are put on
  private async all(): Promise<{ front: XWin; list: XWin[] }> { const [list, f] = await Promise.all([this.x.windows(), this.x.active()]); return { front: list.find((w) => w.id === f && !w.min) ?? this.empty, list }; }
  /** The window in front with everything in it. Never older than the last step of our own. */
  private async model(fresh = false): Promise<Model> { if (!fresh && this.last && now() - this.last.at < 60) return this.last; const o = this.old; if (!fresh && !this.busy && o?.prog?.desk && this.oldActs === this.acts && now() - o.at < 1500) { const { front: w } = await this.all(); if (w.id === o.hwnd && w.title === o.win.title && String(w.rect) === String(o.win.rect) && (await o.prog.desk.still(w)) && this.old === o && this.oldActs === this.acts) return (this.last = o); } /* nothing was done and the program told of no change: the real helper has its list ready then */ return (this.busy ??= this.build().finally(() => { this.busy = undefined; })); }
  /** For a step at a place on the screen the real helper asks Windows for the one thing under the pointer and reads no window. Here the last reading of a real program stands in for that, while its window is in front and it is not old. */
  private async around(): Promise<Model> { const m = this.old; if (!m?.prog?.desk || now() - m.at > 4000) return this.model(true); const { front: w } = await this.all(); return w.id === m.hwnd && w.title === m.win.title && String(w.rect) === String(m.win.rect) ? m : this.model(true); }
  /** For one step in a real program: the last reading, with the control it is about asked for again, as the real helper does it (it never lists a whole window for one element). The whole window is read when that control is gone or another one now, when another window is in front, when the cursor may have moved since, and always for a question to the owner. */
  private async near(s: Msg, act: string): Promise<Model> {
    if (this.old?.prog?.kind === 'canvas') { const o = this.old, { front: w } = await this.all(); if (w.id === o.hwnd && w.title === o.win.title && String(w.rect) === String(o.win.rect)) return o; }
    if (act === 'drag' || s.x !== undefined) return this.around();
    const m = this.old, d = m?.prog?.desk, writes = act === 'key' || act === 'type', id = !m || !d ? undefined : writes ? (m.ctls.some((c) => c.id === d.writing) ? d.writing : this.oldActs === this.acts || (this.flows && this.focused(m)?.role === 'document') ? this.focused(m)?.id : undefined) : /^(press|set|click)$/.test(act) && typeof s.id === 'number' ? s.id : /^(press|set|click)$/.test(act) && s.aid ? ((l) => (l.length === 1 ? l[0]!.id : undefined))(m.ctls.filter((c) => c.aid === s.aid && c.enabled && !c.off)) : undefined, was = m?.ctls.find((c) => c.id === id);
    if (writes && d && m && !id && !(s.ticket && this.tickets.get(s.ticket as string)?.asked) && now() - m.at < 4000) { const { front: w } = await this.all(), same = w.id === m.hwnd && w.title === m.win.title && String(w.rect) === String(m.win.rect), c = same && m.app === 'excel.exe' ? await d.cell(w) : undefined; if (c) return { ...m, ctls: [...m.ctls.filter((x) => x.id !== c.id).map((x) => (x.focus ? { ...x, focus: false } : x)), c] }; } // the cursor went on in the sheet
    if (!m || !d || !was || (s.ticket && this.tickets.get(s.ticket as string)?.asked) || now() - m.at > 4000) return this.model(true); const { front: w } = await this.all(); if (w.id !== m.hwnd || w.title !== m.win.title || String(w.rect) !== String(m.win.rect)) return this.model(true);
    const c = await d.again(w, was); return !c || (writes && !c.focus) ? this.model(true) : { ...m, ctls: m.ctls.map((x) => (x === was ? c : x)) };
  }
  private oldActs = -1; /** the last step wrote on in a letter: the cursor can only be where it was, and that is asked of that letter alone */ private flows = false;
  private stale(): void { this.last = undefined; this.busy = undefined; }
  private async build(): Promise<Model> {
    const { front: w } = await this.all(), p = this.prog(w), n = w.id === DESKTOP ? { app: 'explorer.exe', title: 'Program Manager', class: 'Progman', path: 'C:\\Windows\\explorer.exe', pkg: '' } : this.named(w), c = p?.chrome; let ctls: Ctl[] = [], page: Page | undefined, tabs: Tab[] = [], on: Tab | undefined, title = n.title, cls = n.class;
    if (this.saver && this.saver.id !== w.id) this.saver = undefined;
    if (c && p?.kind === 'browser' && SAVER.test(w.title)) { this.saver ??= { id: w.id }; title = 'Save As'; cls = '#32770'; ctls = saverCtls(w, this.saver.typed); }
    else if (p?.desk) { const r = await p.desk.read(w); ({ ctls } = r); title = r.title ?? title; cls = r.class ?? cls; }
    else if (c && p && p.kind !== 'jarvis') {
      const s = await c.strip(w); ({ tabs } = s); on = s.on; page = on && (await c.read(on, w)); const focus = !!page && (await c.tools!.value<boolean>(page.tab.session, 'document.hasFocus()', 800)) !== false;
      if (p.kind === 'browser') {
        const ui = c.frame(w, s, page); if (page) { if (!focus) for (const x of page.ctls) x.focus = false; const doc: Ctl = { id: page.tab.no + 500_000_000, role: 'document', name: page.title, value: page.url, full: page.url, state: '', aid: '', box: page.at, off: false, enabled: true, focus: focus && !page.ctls.some((x) => x.focus), password: false, readonly: true, hasValue: true, press: false, expand: false, toggle: false, select: false, native: false }; const bar = ui.find((x) => x.role === 'edit'); if (bar && !focus) { bar.focus = true; if (this.bar !== undefined) { bar.full = this.bar; bar.value = this.bar.slice(0, 200); } } ctls = [doc, ...page.ctls, ...ui]; if (this.finding && this.finding.tab !== page.tab.id) this.finding = undefined; if (this.finding) { this.finding.on = !focus && this.bar === undefined; if (bar && this.finding.on) bar.focus = false; ctls.push(...findBar(this.finding, page.at, (k) => c.no(`${w.id}/${k}`))); } } else ctls = ui; if (this.menu) { const at = (await this.x.menus()).at(-1); if (at) ctls = [...ctls, ...menuCtls(at)]; else if (now() > this.menu) this.menu = 0; }
      } else if (page) { // the editor: its text is a document of Windows itself, and its window for saving is a window for saving
        const save = page.ctls.some((x) => /^file name:$/i.test(x.name)); if (save) { title = page.ctls.some((x) => /already exists/i.test(x.name)) ? 'Confirm Save As' : 'Save as'; cls = '#32770'; } ctls = page.ctls.map((x) => ({ ...x, native: true, ...(x.aid === 'text' ? { role: 'document' } : {}) }));
      }
    }
    const sum = JSON.stringify([w.id, title, page?.url, ctls.map((x) => [x.id, x.name, x.value, x.state, x.enabled, x.focus, x.box])]), was = this.last ?? this.old, gen = was && was.sum === sum ? was.gen : ++this.seen;
    this.oldActs = this.acts; return (this.last = this.old = { gen, sum, win: w, hwnd: w.id, ...n, title, class: cls, ctls, ...(page ? { page } : {}), tabs, ...(on ? { on } : {}), ...(p ? { prog: p } : {}), at: now() });
  }
  /** a right click on a picture was just made: until when its menu may still be coming */ private menu = 0; /** the window "Save as" of the browser */ private saver?: { id: number; typed?: string; all?: boolean };
  /** The name in "Save as". The browser marks its own name up to the ending, so new words keep the ending, as on Windows. */
  private async saveName(text: string): Promise<void> { const v = this.saver!; if (v.typed !== undefined || /\.\w{2,5}$/.test(text)) await this.x.chord('ctrl+a'); await this.letters(text, v.id); v.typed = text; }
  /** the browser's search on the page */ private finding?: Finding;
  private finds(m: Model, k: string): void { const f = this.finding; if (k === 'ctrl+f' && m.page) this.finding = f ?? { tab: m.page.tab.id, text: '', at: 0, all: 0, on: true }; else if (f?.on && /^(esc|escape)$/.test(k)) this.finding = undefined; else if (f?.all && (/^(shift\+)?f3$/.test(k) || (f.on && /^(shift\+)?(enter|return)$/.test(k)))) f.at = ((f.at - 1 + (k.startsWith('shift') ? -1 : 1) + f.all) % f.all) + 1; }
  private old?: Model; /** What was typed into the address field and not sent yet. DevTools does not tell what stands there, so this is what was typed; an end the browser adds by itself is not seen here. Which page comes is read from the browser. */ private bar?: string;
  private item(c: Ctl): unknown[] { return [c.id, c.role, c.name, c.role === 'document' && c.native && !c.hasValue ? '' /* as Word: its text is only told when it is asked for */ : c.value, c.state, +c.focus | (+!c.enabled << 1) | (+c.password << 2) | (+c.expand << 3) | (+(c.press || c.toggle || c.select) << 4) | (+(c.hasValue && c.readonly) << 5) | (+c.hasValue << 6), ...c.box, c.aid]; }
  private find(m: Model, s: Msg): Ctl {
    const on = m.ctls.filter((c) => !c.off); if (s.id !== undefined) { const c = on.find((c) => c.id === s.id); if (!c) throw new No('gone'); return c; }
    const role = (c: Ctl): boolean => !s.role || c.role === s.role, one = (l: Ctl[]): Ctl => { if (l.length > 1 && s.nth === undefined) throw new No('ambiguous', { line: l[0]!.name }); const c = l[Number(s.nth ?? 0)]; if (!c) throw new No('not_found'); return c; };
    if (s.aid) { const l = on.filter((c) => c.enabled && c.aid === s.aid && role(c)); if (!l.length) throw new No('gone'); return one(l); }
    const n = norm(String(s.name ?? '')); let l = on.filter((c) => c.enabled && role(c) && norm(c.name) === n); if (!l.length && n.length > 2) l = on.filter((c) => c.enabled && role(c) && norm(c.name).startsWith(n)); return one(l);
  }
  private under(m: Model, x: number, y: number): Ctl | undefined { const l = m.ctls.filter((c) => !c.off && holds(c.box, [x, y])).sort((a, b) => a.box[2] * a.box[3] - b.box[2] * b.box[3]); return l.find((c) => c.press || /^(edit|combo)$/.test(c.role)) ?? l[0]; }
  private focused(m: Model): Ctl | undefined { return m.ctls.findLast((c) => c.focus); }

  /* ---------- approvals, as in the helper ---------- */
  private free(act: string, c: Ctl | undefined, text: string): boolean {
    if (act === 'key' && freeKey(text)) return true; if (!c?.native) return false; const types = !c.password && !(c.hasValue && c.readonly) && /^(edit|combo|document|spinner)$/.test(c.role);
    return act === 'click' ? text.startsWith('left') && ((/^(edit|tab|combo)$/.test(c.role) && !c.password) || (c.role === 'menuitem' && c.expand)) : act === 'press' ? c.role === 'tab' || (c.expand && !c.press && !c.toggle && /^(combo|treeitem|menuitem)$/.test(c.role)) : act === 'type' || act === 'set' ? types && !/[\r\n]/.test(text) : false;
  }
  private must(m: Model, act: string, c: Ctl | undefined, text: string): string | undefined {
    if (c?.password && /^(type|set|key)$/.test(act)) return 'types into a password field'; const k = text.toLowerCase().replaceAll(' ', '').split('+'), has = (x: string): boolean => k.includes(x);
    if (act === 'key') return has('win') || has('meta') || (has('alt') && (has('f4') || has('ctrl'))) || (has('shift') && (has('delete') || has('del'))) ? 'is a shortcut for Windows itself' : k.length === 1 && /^(enter|return|space)$/.test(k[0]!) && c ? grave(c, '') : undefined;
    return (act === 'press' || (act === 'click' && text.startsWith('left'))) && c ? grave(c, m.page && holds(m.page.at, mid(c)) ? m.page.url : '') : undefined;
  }
  private print(act: string, c: Ctl | undefined, m: { app: string; path: string; pkg: string; title: string; hwnd: number }, what: string): string { return JSON.stringify([act, c?.name ?? '', c?.role ?? '', c?.id, m.app, m.path, m.pkg, m.title.replace(/^[* ]+/, ''), m.hwnd, what]); }
  private rows(m: Model): [string, string][] { return m.ctls.flatMap((c): [string, string][] => { if (c.password || c.ui || c.role === 'document' && !c.native) return []; if (/^(edit|combo|spinner|document)$/.test(c.role)) return c.full ? [[c.name, c.full]] : []; if (c.state === 'on') return [[c.name, 'ticked']]; if (c.state === 'mixed' && c.role === 'checkbox') return [[c.name, 'partly ticked']]; return c.state === 'selected' && c.role !== 'tab' ? [[c.name, c.role === 'radio' ? 'ticked' : 'chosen']] : []; }); }
  private form(m: Model): string { return JSON.stringify([this.rows(m), m.page && [m.page.title, m.page.url]]); }
  private pass(show: string, secret: string, must: string | undefined, asked: boolean, form?: string): Msg { const v: Msg = { free: false, ...(must ? { mustAsk: must } : {}) }; if (must && !asked) return v; const id = randomUUID(); this.tickets.set(id, { show, secret, ...(form !== undefined && asked ? { form } : {}), asked, acts: this.acts, task: this.task, until: Date.now() + (asked ? 120_000 : 5000) }); return { ...v, ticket: id, asked }; }
  private redeem(s: Msg, show: string, secret: string, must: string | undefined, form?: () => string): void {
    if (!s.ticket) throw new No('needs_approval'); const t = this.tickets.get(s.ticket as string); if (!t) throw new No('ticket_unknown_or_spent'); this.tickets.delete(s.ticket as string); if (t.until <= Date.now()) throw new No('ticket_expired'); if (t.task !== this.task) throw new No('old_task'); if (t.show !== show || t.secret !== secret) throw new No('changed');
    if (!t.asked) { if (must) throw new No('must_ask', { why: must }); if (t.acts !== this.acts && t.acts !== this.batch) throw new No('ticket_expired'); return; } if (t.form !== undefined && form && form() !== t.form) throw new No('form_changed');
  }
  private gate(m: Model, s: Msg, act: string, c: Ctl | undefined, text: string, what: string): void { if (!this.free(act, c, act === 'click' ? what : text)) this.redeem(s, this.print(act, act === 'key' && freeKey(text) ? undefined : c, m, what), act === 'click' ? '' : text, this.must(m, act, c, act === 'click' ? what : text), () => this.form(m)); }
  private clicked(s: Msg, x: number, y: number): string { const b = s.button === 'right' || s.button === 'middle' ? s.button : 'left', n = Math.min(3, Math.max(1, Number(s.count ?? 1))); return s.x !== undefined ? `${b} ${n} at ${x},${y}` : `${b} ${n}`; }

  private async fact(q: Msg): Promise<Msg> {
    const s = q.step as Msg, act = String(s.do), m = q.fresh ? await this.model(true) : this.last && now() - this.last.at < 60 ? await this.model() : await this.near(s, act); let c: Ctl | undefined, text = String(s.text ?? s.keys ?? ''), what = act === 'key' ? text.toLowerCase().replaceAll(' ', '') : ''; let w: { app: string; title: string; class: string; path: string; pkg: string; hwnd: number } = m;
    if (act === 'win') { const x = s.hwnd ? (await this.x.windows()).find((y) => y.id === s.hwnd) : m.win; if (!x) return { err: 'no_window' }; w = { ...(x.id === DESKTOP ? m : this.named(x)), hwnd: x.id }; }
    else if (act === 'click') { if (s.x !== undefined) { c = this.under(m, s.x as number, s.y as number); if (c && c.role !== 'pane' && m.prog?.desk) c = (await m.prog.desk.again(m.win, c).catch(() => undefined)) ?? c; /* the real helper asks Windows what lies there now */ } else c = this.find(m, s); const [x, y] = s.x !== undefined ? [s.x as number, s.y as number] : mid(c!); what = this.clicked(s, x, y); text = ''; }
    else if (act === 'press' || act === 'set') c = this.find(m, s); else if (act === 'type' || act === 'key') c = this.focused(m); else if (act === 'drag') { c = this.under(m, s.from[0] as number, s.from[1] as number); what = `${s.from} to ${s.to}`; } else return { err: `unknown_step ${act}` };
    const own = act === 'key' && freeKey(text) ? undefined : c, page = m.page && m.prog?.kind === 'browser' && (!c || holds(m.page.at, mid(c)) || c.role === 'document') ? [m.page.title, m.page.url] : null, free = act === 'win' ? s.what !== 'close' : this.free(act, own, act === 'click' ? what : text);
    const v: Msg = { app: w.app, path: w.path, pkg: w.pkg, title: w.title, class: w.class, hwnd: w.hwnd, item: c ? this.item(c) : null, doc: page, fields: act === 'win' ? [] : this.rows(m), blind: false, free, same: act === 'drag' }; if (free) return v;
    return { ...v, ...(act === 'win' ? this.pass(this.print('close', undefined, w, ''), '', undefined, !!q.fresh) : this.pass(this.print(act, own, w, what), text, this.must(m, act, own, act === 'click' ? what : text), !!q.fresh, this.form(m))) };
  }

  /* ---------- doing ---------- */
  private stopped(): string | undefined { return this.halted ? 'stopped' : this.paused ? 'paused' : undefined; }
  private check(): void { const h = this.stopped(); if (h) throw new No(h); }
  private async aim(m: Model, c: Ctl): Promise<[number, number] | undefined> { if (m.prog?.desk) { const p = mid(c), top = (await this.x.windows()).find((w) => !w.min && holds(w.rect, p)); return !top || top.id === m.hwnd || c.role === 'menuitem' ? p : undefined; } return m.prog?.chrome!.spot(c, m.page?.at ?? m.win.rect); }
  /** The control as it is now: found again, waited for while the page is still being drawn. */
  private async target(s: Msg): Promise<{ m: Model; c: Ctl }> { for (const end = Date.now() + Number(s.ms ?? 3000); ; await nap(40)) { this.check(); const m = s.do === 'set' ? await this.near(s, 'set') : await this.model(true) /* a press is judged by what it changed, so the whole window is read just before it */; try { const c = this.find(m, s); if (!c.enabled) throw new No('disabled', { line: c.name }); return { m, c }; } catch (e) { if (!(e instanceof No) || e.m.err !== 'not_found' || Date.now() > end) throw e; } } }
  private async letters(text: string, front: number): Promise<void> { let typed = 0; if (this.desk) text = this.desk.linux(text); for (const part of text.match(/[^]{1,8}/gu) ?? []) { const h = this.stopped(); if (h) throw new No(h, { typed }); if ((await this.x.active()) !== front) throw new No('window_changed', { typed }); await this.x.type(part); typed += part.length; } }
  private async step(s: Msg): Promise<void> {
    const act = String(s.do), text = String(s.text ?? '');
    switch (act) {
      case 'open': { const t = String(s.target ?? ''), apps = this.progs.flatMap((p) => p.start ?? []), file = this.desk?.place(t), j = file ?? judge(t, s.from as string | undefined, apps); if (j) this.redeem(s, JSON.stringify(['open', t]), '', j.must); this.check(); if (file) { this.desk!.opens(t); return; } const p = t.startsWith('app:') ? this.progs.find((p) => p.start === t.slice(4))! : this.progs.find((p) => p.kind === 'browser')!; await (p.launch?.(t.startsWith('app:') ? undefined : t) ?? p.chrome!.open(t)); return; }
      case 'front': { this.check(); const w = (await this.x.windows()).find((x) => x.id === s.hwnd); if (!w && s.hwnd !== DESKTOP) throw new No('no_window'); if (w && !(await this.x.raise(w.id))) throw new No('not_activated'); return; }
      case 'win': { const { front, list } = await this.all(), w = s.hwnd ? list.find((x) => x.id === s.hwnd) : front; if (!w || (w.id === DESKTOP && s.what !== 'desktop')) throw new No('no_window'); if (s.what === 'close') this.redeem(s, this.print('close', undefined, { ...this.named(w), hwnd: w.id }, ''), '', undefined); if (s.what === 'next') throw new No('one_screen'); this.check(); if (!(await this.x.arrange(w, String(s.what)))) throw new No('unknown_step win'); return; }
      case 'move': this.check(); await this.x.point(Number(s.x), Number(s.y)); return;
      case 'wheel': { this.check(); const w = (await this.all()).front.rect; await this.x.wheel(Number(s.x ?? w[0] + w[2] / 2), Number(s.y ?? w[1] + w[3] / 2), Number(s.dy ?? 0)); return; }
      case 'key': { const m = await this.near(s, act), k = String(s.keys ?? ''); this.gate(m, s, 'key', this.focused(m), k, k.toLowerCase().replaceAll(' ', '')); this.check(); if (this.saver && /^ctrl\+a$/i.test(k)) return; if (m.prog?.desk) await this.x.holdsKeys(m.hwnd); m.prog?.desk?.key(k); const as = m.prog?.keys?.[k.toLowerCase().replaceAll(' ', '')] ?? k; if (!(await (as.includes('~') ? m.prog!.desk!.chords(as) : m.prog?.kind === 'canvas' ? this.x.quick(as) : this.x.chord(as)))) throw new No('failed', { msg: `unknown_key ${k}` }); if (/^(enter|return|esc|escape)$/i.test(k)) this.bar = undefined; if (m.prog?.kind === 'browser') this.finds(m, k.toLowerCase().replaceAll(' ', '')); return; }
      case 'type': { const m = await this.near(s, act); this.gate(m, s, 'type', this.focused(m), text, ''); this.check(); if (this.saver) return this.saveName(text); if (m.prog?.desk) await this.x.holdsKeys(m.hwnd); await this.letters(this.asWindows(text), m.hwnd); return; }
      case 'set': {
        const { m, c } = await this.target(s); this.gate(m, s, 'set', c, text, ''); this.check(); if (this.saver) return this.saveName(text); if (c.ui && 'keys' in c.ui) await this.x.chord(c.ui.keys); else { const p = await this.aim(m, c); if (!p) throw new No('covered'); await this.x.click(...p); } if (s.add) await this.x.chord('ctrl+end'); else if (c.role === 'spinner' && /^(day|month|year)\b/i.test(c.name)) { /* a part of a date takes the new figure by itself; Ctrl+A there marks the whole page */ } else await this.x.chord('ctrl+a'); const put = this.asWindows(text); if (put) await this.letters(put, m.hwnd); else await this.x.chord('delete'); if (c.ui && c.name === 'Find' && this.finding) { const all = (await m.prog!.chrome!.tools!.value<number>(m.page!.tab.session, COUNT(put), 1500)) ?? 0; Object.assign(this.finding, { text: put, all, at: all ? 1 : 0 }); } else if (c.ui) this.bar = put; m.prog?.desk?.typed(c, put);
        const even = (v: string): string => (this.desk ? this.desk.linux(v) : v).replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ').replace(/\n+$/, ''); for (const end = Date.now() + 900; ; await nap(30)) { const n = (m.prog?.desk && (await m.prog.desk.again(m.win, c))) || (await this.model(true)).ctls.find((x) => x.id === c.id); if (!n || c.password) return; if (s.add ? even(n.full).endsWith(even(put)) : even(n.full) === even(put)) return; if (Date.now() > end) throw new No('value_differs'); }
      }
      case 'press': case 'click': {
        const at = s.x !== undefined ? { m: await this.around(), c: undefined } : await this.target(s), { m } = at, c = at.c ?? this.under(m, s.x as number, s.y as number), [x, y] = s.x !== undefined ? [Number(s.x), Number(s.y)] : mid(c!); this.gate(m, s, act, c, act === 'press' ? '' : '', act === 'click' ? this.clicked(s, x, y) : ''); this.check(); if (this.saver && c?.role === 'edit') throw new No('unchanged'); if (s.button === 'right' && m.prog?.kind === 'browser' && m.ctls.some((p) => p.role === 'image' && holds(p.box, [x, y]))) this.menu = now() + 1500;
        if (act === 'press' && c?.role === 'button' && c.name === 'Save' && m.app === 'notepad.exe' && m.prog?.desk && m.ctls.some((f) => f.name === 'File name:' && f.focus && f.full && !/\.[^.\\/]{1,5}$/.test(f.full))) await this.letters('.txt', m.hwnd); // Windows adds the ending of a text file by itself, and the editor here does not
        if (c?.ui) { if ('tab' in c.ui) await m.prog!.chrome!.show(c.ui.tab); else await this.x.chord(c.ui.keys); } // the browser's own tabs and buttons: DevTools does not tell their exact place
        else if (s.x !== undefined) await this.x.click(x, y, s.button as 'left', Number(s.count ?? 1)); else { const p = await this.aim(m, c!); if (p) await this.x.click(...p, s.button as 'left', Number(s.count ?? 1)); else if (act === 'click' || !(await m.prog!.chrome?.invoke(c!))) throw new No('covered', { found: '' }); }
        // The real helper learns of a change from Windows itself. Reading the whole window to find out takes longer here than the step, so first only what was pressed is asked again, and on bare ground only the window and its menus.
        if (m.prog?.desk && c) { const bare = c.role === 'pane', end = now() + 80, w0 = m.win; do { if (bare) { const { front: w } = await this.all(); if (w.id !== m.hwnd || w.title !== w0.title || (await this.x.menus()).length) { this.stale(); return; } } else { const n = await m.prog.desk.again(m.win, c).catch(() => undefined); if (!n) break; if (n.state !== c.state || n.value !== c.value) { this.stale(); return; } } await nap(12); } while (now() < end); if (bare) { this.stale(); throw new No('unchanged'); } }
        this.stale(); for (const end = now() + (m.prog?.desk || /^blender/i.test(m.app) ? 80 /* as the real helper: hands.rs, landed */ : 900); ; await nap(m.prog?.desk ? 15 : 50)) { const n = await this.model(true); if (n.sum !== m.sum) return; if (now() > end) throw new No('unchanged'); }
      }
      case 'drag': { const m = await this.around(), c = this.under(m, s.from[0] as number, s.from[1] as number); this.gate(m, s, 'drag', c, '', `${s.from} to ${s.to}`); this.check(); await this.x.drag(s.from as [number, number], s.to as [number, number], Number(s.ms ?? 120)); return; }
      case 'nap': await nap(Math.min(5000, Number(s.ms ?? 0))); return;
      default: throw new No(`unknown_step ${act}`);
    }
  }
  do(steps: Msg[], m: Msg = {}): Promise<Msg> { const r = this.queue.then(() => this.run(steps, { task: this.task, ...m })); this.queue = r.catch(() => {}); return r; }
  private async run(steps: Msg[], m: Msg): Promise<Msg> {
    if (!this.working || m.task !== this.task) return { ok: false, done: 0, err: 'old_task' }; const h = this.stopped(); if (h) return { ok: false, done: 0, err: h, why: this.asked ? 'asked' : 'owner' }; this.batch = this.acts; let done = 0, fail: Msg | undefined;
    for (const [at, s] of steps.entries()) {
      const h = this.stopped(); if (h) { fail = { err: h, at }; break; } const t = now(), what = `${s.do} ${String(s.target ?? s.keys ?? s.what ?? (s.dy === undefined ? s.name ?? s.id ?? '' : Number(s.dy) > 0 ? 'up' : 'down'))}`.trim();
      try { await this.step(s); done++; } catch (e) { fail = { ...(e instanceof No ? e.m : { err: 'failed', msg: String((e as Error).message) }), at }; } this.log.push({ at: Date.now(), what, ms: Math.round(now() - t), ok: !fail }); this.stale(); if (s.do !== 'front' && s.do !== 'nap') this.acts++; this.flows = s.do === 'type' || (s.do === 'key' && FLOWS.test(String(s.keys ?? '').toLowerCase().replaceAll(' ', ''))); if (fail) break;
    }
    this.batch = Number.MAX_SAFE_INTEGER; return { ok: !fail, done, ...(fail ? { fail } : {}), ...(m.observe !== undefined ? { see: await this.list({ since: m.observe }) } : {}) };
  }
  private async list(m: Msg): Promise<Msg> {
    const x = await this.model(); if (m.items) { const on = x.ctls.filter((c) => !c.off); return { gen: x.gen, hwnd: x.hwnd, title: x.title, app: x.app, age: Math.round(now() - x.at), stale: false, total: on.length, items: on.slice(0, Math.min(3000, Number(m.max ?? 400))).map((c) => this.item(c)) }; }
    return { gen: x.gen, hwnd: x.hwnd, title: x.title, app: x.app, lines: Number(m.since ?? 0) === x.gen ? [] : x.ctls.filter((c) => !c.off).slice(0, Number(m.max ?? 400)).map((c) => `[${c.id}] ${c.role} "${c.name}"`), gone: [] };
  }
  /** What really plays: the first video or song with sound in any tab of the browser. */
  private async media(cmd: string): Promise<Msg> {
    const c = this.progs.find((p) => p.kind === 'browser')?.chrome, code = `(()=>{const l=[...document.querySelectorAll('video,audio')].filter(v=>v.readyState>1&&!v.muted&&(!v.paused||v.currentTime>0));const v=l.find(v=>!v.paused)??l[0];if(!v)return null;${cmd === 'pause' ? 'v.pause();' : cmd === 'play' ? 'v.play();' : cmd === 'toggle' ? 'v.paused?v.play():v.pause();' : ''}return{playing:!v.paused,title:navigator.mediaSession?.metadata?.title??document.title,artist:navigator.mediaSession?.metadata?.artist??''}})()`;
    if (c?.alive) for (const t of c.tabs) { const r = await c.tools!.value<Msg | null>(t.session, code, 1500); if (!r) continue; if (cmd === 'next' || cmd === 'prev') await this.x.tool('xdotool', ['key', cmd === 'next' ? 'XF86AudioNext' : 'XF86AudioPrev']); return { ok: true, ...r }; } return { err: 'nothing_playing' };
  }
  /** The folder that stands for the owner's documents. */ get documents(): string | undefined { return this.home && path.join(this.home.real, 'Documents'); }
  /** The clipboard of the pretend screen. */ get clip(): { read(): Promise<string>; write(t: string): Promise<void> } { return this.x.clip; }
  private shot(r: number[], half = false, q = 70): Promise<Msg> { const f = this.x.frame; if (f) { const [x, y, w, h] = r.map((n) => Math.max(0, Math.round(n))) as Box, cx = Math.min(w, this.x.size[0] - x), cy = Math.min(h, this.x.size[1] - y); return Promise.resolve({ jpeg: f.jpeg(x, y, cx, cy, q, half).toString('base64'), w: half ? cx >> 1 : cx, h: half ? cy >> 1 : cy, rect: [x, y, cx, cy], mode: 'screen' }); } return this.grab(r); }
  private grab(r: number[]): Promise<Msg> { const [x, y, w, h] = r.map((n) => Math.max(0, Math.round(n))) as Box, cx = Math.min(w, this.x.size[0] - x) & ~1, cy = Math.min(h, this.x.size[1] - y) & ~1; return new Promise((ok) => { execFile('ffmpeg', ['-loglevel', 'error', '-f', 'x11grab', '-video_size', `${cx}x${cy}`, '-i', `${this.x.name}+${x},${y}`, '-frames:v', '1', '-q:v', '5', '-f', 'mjpeg', '-'], { env: this.x.env, encoding: 'buffer', maxBuffer: 1 << 24, timeout: 5000 }, (e, out) => { ok(e || !out.length ? { err: 'no_picture' } : { jpeg: out.toString('base64'), w: cx, h: cy, rect: r, mode: 'screen' }); }); }); }

  /** Every question Jarvis asked, with how long the answer took: shows where the time of a sentence goes. */ readonly asks: { at: number; op: string; ms: number }[] = [];
  async ask(op: string, m: Msg = {}): Promise<Msg> { const at = Date.now(); try { return await this.answer(op, m); } finally { if (op !== 'status') this.asks.push({ at, op, ms: Date.now() - at }); } }
  private async answer(op: string, m: Msg): Promise<Msg> {
    if (!this.watching) return { err: 'helper_gone' };
    try {
      switch (op) {
        case 'status': return { paused: this.paused, stopped: this.halted, asked: this.asked, task: this.task, watched: true, desktop_ok: true, owner: this.input, foreign: 0 };
        case 'pause': this.paused = this.asked = true; return { ok: true }; case 'resume': if (!this.halted) this.paused = this.asked = false; return { ok: !this.halted }; case 'stop': this.halted = true; this.live = false; return { ok: true };
        case 'task': this.tickets.clear(); this.paused = this.asked = false; this.working = this.live = m.on === true; if (this.working) { this.task++; this.halted = false; } return { ok: true };
        case 'arm': return { ok: true, armed: false }; // no real keyboard here: a yes is a click on Jarvis's page, or a word where that is allowed
        case 'windows': { const { front, list } = await this.all(); return { front: front.id, windows: [...list, this.empty].map((w) => ({ hwnd: w.id, ...(w.id === DESKTOP ? { app: 'explorer.exe', title: w.title, class: w.class, path: 'C:\\Windows\\explorer.exe' } : this.named(w)), pid: w.pid, min: w.min, admin: false, rect: w.rect })).filter((w) => w.title) }; }
        case 'apps': return { apps: this.progs.flatMap((p) => (p.start ? [{ name: p.start, target: `app:${p.start}` }] : [])) }; case 'list': return await this.list(m); case 'fact': return await this.fact(m);
        case 'text': { const o = this.old, was = o?.prog?.desk && now() - o.at < 4000 ? o.ctls.find((x) => x.id === m.id && x.role === 'document') : undefined, c = (was && (await o!.prog!.desk!.again(o!.win, was).catch(() => undefined))) || (await this.model()).ctls.find((x) => x.id === m.id && !x.off); return c ? { text: c.password ? '(hidden)' : (c.full || c.value).slice(0, Number(m.max ?? 20000)) } : { err: 'not_found' }; } // the whole text of one field, as `text` in eyes.rs: without it an empty new document cannot be told from one that could not be read
        case 'ticket': { const s = m.step as Msg, t = String(s.target ?? ''); if (s.do !== 'open') return { err: 'unknown_step' }; const j = this.desk?.place(t) ?? judge(t, s.from as string | undefined, this.progs.flatMap((p) => p.start ?? [])); return j ? this.pass(JSON.stringify(['open', t]), '', j.must, m.asked === true) : { free: true }; }
        case 'shot': return Array.isArray(m.rect) ? await this.shot(m.rect as number[], m.half === true, Number(m.q ?? 70)) : { err: 'full_desktop' }; case 'volume': return await this.speaker.level(m); case 'media': return await this.media(String(m.cmd ?? 'info')); case 'watch': case 'config': case 'box': return { ok: true }; default: return { err: 'unknown_op' };
      }
    } catch (e) { return e instanceof No ? e.m : { err: 'failed', msg: String((e as Error).message) }; }
  }
}
