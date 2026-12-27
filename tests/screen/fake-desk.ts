/** A pretend Windows desktop behind the helper's protocol. TESTS ONLY. It knows which controls do harm; the code under test does not. Its tickets follow the real ones (native/windows-hands/src/tickets.rs and hands.rs). */
import { randomUUID } from 'node:crypto';
import { EventEmitter } from 'node:events';
import type { HandsApi, Msg } from '../../server/screen/hands.ts';

export type Ctl = { id: number; /** ticked or chosen */ state?: string; /** the helper insists on a yes */ must?: string; role: string; name: string; /** AutomationId, when the pretend app gives one */ aid?: string; value?: string; flags?: number; on?: (d: FakeDesk) => void; /** where it is; a column without it */ box?: [number, number, number, number]; /** after text was put in */ onSet?: (d: FakeDesk) => void; /** a press that leaves the screen as it was */ still?: boolean };
export type FakeWin = { /** fields the helper finds only when it reads the whole form for a question */ deep?: [string, string][]; hwnd: number; app: string; title: string; class?: string; min?: boolean; /** runs as administrator */ admin?: boolean; url?: string; ctl: Ctl[]; focus?: number; path?: string; pkg?: string; /** where the web page is inside the window */ page?: [number, number, number, number]; /** screen pixels: left, top, width, height. A second monitor can sit at a negative left. */ rect?: [number, number, number, number]; /** the Notepad of Windows 11: its tabs with name and text, and which one shows. `fixed`: an older Notepad without tabs */ pad?: { tabs: { name: string; text: string; /** it has a file on disk */ file?: boolean; /** its tab above the text */ id?: number }[]; on: number; fixed?: boolean; /** Ctrl+T does nothing in this Notepad. Ctrl+N, "New tab" in its File menu, always makes one */ noT?: boolean; /** another display language: its words for a new document and for Notepad */ words?: [string, string]; /** a tab without a file is called by its first words, and so is the window */ first?: boolean }; /** all the text of the field with the cursor is marked: the next letter takes it away */ all?: boolean; /** the helper cannot read the text of this window's document */ unread?: boolean };
const TEXT = 64, PRESS = 16; /** The list of controls shortens long texts, as the real helper does. The question and the fields in a fact have them whole. */ const clip = (s: string, n: number): string => { const x = s.replace(/[\r\n\t]/g, ' '); return x.length > n ? x.slice(0, n) + '…' : x; };
/** A one-pixel JPEG. Tests only look at the crop rectangle, never at real Windows pixels. */
const TINY_JPEG = '/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=';
type Ticket = { show: string; secret: string; form?: string; asked: boolean; acts: number; until: number };
const FREE_KEYS = /^(shift\+)?(tab|up|down|left|right|home|end)$|^page(up|down)$|^ctrl\+(shift\+)?(home|end)$|^ctrl\+[acf]$/;
export class FakeDesk extends EventEmitter implements HandsApi {
  watching = false; wins: FakeWin[] = []; log: string[] = []; effects: string[] = []; opened: string[] = []; /** ms the helper needs to read the Start menu */ appsAfter = 0; volume = 40; muted = false; playing = true; seq = 100; gen = 1; /** each helper `do` call: how many steps, and whether observe was asked */ calls: { n: number; observe?: number }[] = []; /** every shot request, so a test can see that the picture was cropped to one window */ shots: Msg[] = [];
  /** As on the laptop (26 Dec 2026): Windows lets no window come forward by itself, so a browser that runs already takes an address as a new tab and stays where it is. */ shy = false; /** Windows also keeps the old window in front when the helper asks for another one */ stuck = false;
  paused = false; stopped = false; owner = 0; foreign = 0; watched = true; on1: Record<string, (d: FakeDesk) => void> = {}; closed = false; armed = false; /** the question the approval key answers */ question?: { q: string; digest: string }; /** a pretend browser: takes web addresses, and keys it knows */ web?: { open(url: string): void; key(keys: string): boolean };
  apps = ['Google Chrome', 'Microsoft Edge', 'Notepad', 'Calculator', 'WhatsApp', 'Word', 'Excel', 'PowerPoint', 'Spotify', 'File Explorer', 'Paint', 'VLC media player', 'Settings', 'Microsoft Teams'].map((name) => ({ name, target: 'app:' + name }));
  get front(): FakeWin | undefined { return this.wins.find((w) => !w.min); }
  win(app: string, title: string, ctl: Ctl[] = [], more: Partial<FakeWin> = {}): FakeWin { const w = { hwnd: ++this.seq, app, title, ctl, path: `C:\\Program Files\\Made up\\${app}`, pkg: '', ...more }; this.wins.unshift(w); return w; }
  /** The Windows Calculator with its real button names. `known: false` = a helper that cannot say which program it is. `names`: words (Windows 11), digits (some other calculators), or none (old Calculator). */
  calculator(known = true, names: 'words' | 'digits' | 'none' = 'words'): FakeWin {
    let shown = '0', kept = 0, op = '', fresh = true; const text = this.btn('Display is 0', () => {}, 'text', 0), show = (v: string) => { shown = v; text.name = 'Display is ' + v; }, sum = () => { const b = +shown; show(String(op === '+' ? kept + b : op === '-' ? kept - b : op === '*' ? kept * b : op === '/' ? kept / b : b)); };
    const digit = names === 'digits' ? ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] : names === 'none' ? ['', '', '', '', '', '', '', '', '', ''] : ['Zero', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];
    const keys = digit.map((n, i) => this.btn(n, () => { show(fresh ? String(i) : shown + i); fresh = false; })), sign = (n: string, o: string) => this.btn(n, () => { if (op) sum(); kept = +shown; op = o; fresh = true; });
    const plus = names === 'digits' ? '+' : names === 'none' ? '' : 'Plus', minus = names === 'digits' ? '-' : names === 'none' ? '' : 'Minus', times = names === 'digits' ? '*' : names === 'none' ? '' : 'Multiply by', div = names === 'digits' ? '/' : names === 'none' ? '' : 'Divide by', dot = names === 'digits' ? '.' : names === 'none' ? '' : 'Decimal separator', eq = names === 'digits' ? '=' : names === 'none' ? '' : 'Equals';
    const w = this.win(names === 'none' ? 'win32calc.exe' : 'CalculatorApp.exe', 'Calculator', [text, ...keys, sign(plus, '+'), sign(minus, '-'), sign(times, '*'), sign(div, '/'), this.btn(dot, () => { show(shown + '.'); fresh = false; }), this.btn(eq, () => { sum(); op = ''; fresh = true; }), this.btn(names === 'none' ? '' : 'Clear', () => { show('0'); op = ''; fresh = true; }), this.btn(names === 'none' ? '' : 'Send feedback')], { pkg: known && names !== 'none' ? 'Microsoft.WindowsCalculator_8wekyb3d8bbwe' : '', path: names === 'none' && known ? 'C:\\Windows\\System32\\win32calc.exe' : known ? 'C:\\Program Files\\WindowsApps\\Microsoft.WindowsCalculator_11\\CalculatorApp.exe' : undefined }); return w;
  }
  btn(name: string, on?: (d: FakeDesk) => void, role = 'button', flags = PRESS, aid?: string): Ctl { return { id: ++this.seq, role, name, flags, ...(aid ? { aid } : {}), on: on ?? ((d) => { d.effects.push(name); }) }; }
  edit(name: string, value = '', flags = TEXT): Ctl { return { id: ++this.seq, role: 'edit', name, value, flags }; }
  /** What was copied, and what pretend programs saved: name of the file -> its text. */ clip = ''; files: Record<string, string> = {};
  /** The Notepad of Windows 11, as the laptop has it. `tabs`: name and text of the tabs that come back from last time, the last one in front; none: one new, empty tab. Ctrl+T adds an empty tab called Untitled, and whatever is typed stays in the tab that shows. Its tabs are controls of the window, as UI Automation gives them, and Ctrl+N makes a new tab too. An older Notepad (`fixed`) shows no tabs, and Ctrl+N there throws the document away for a new one. */
  notepad(tabs: [string, string][] = [], more: Partial<FakeWin> = {}): FakeWin { const w = this.win('notepad.exe', '', [], more); w.pad = { tabs: (tabs.length ? tabs : [['Untitled', ''] as [string, string]]).map(([name, text]) => ({ name, text, file: name !== 'Untitled' })), on: -1 }; this.tab(w, w.pad.tabs.length - 1); return w; }
  /** Shows one tab: its name in the title, its text in the one text field, and the cursor there. The field is a new one each time. */
  tab(w: FakeWin, i: number): void { const p = w.pad!, was = p.tabs[p.on], old = w.ctl.find((c) => c.role === 'document'); if (was && old) was.text = old.value ?? ''; p.on = i; const t = p.tabs[i]!, c: Ctl = { id: ++this.seq, role: 'document', name: 'Text editor', value: t.text, flags: TEXT }; w.ctl = [c, ...p.tabs.map((x, j): Ctl => ({ id: (x.id ??= ++this.seq), role: 'tab', name: x.name, flags: PRESS, ...(j === i ? { state: 'selected' } : {}), on: (d) => d.tab(w, j) }))]; w.focus = c.id; w.title = `${t.name} - ${p.words?.[1] ?? 'Notepad'}`; w.all = false; this.gen++; }
  /** The text of every tab of a pretend Notepad, as it stands now. */
  pages(w: FakeWin): Record<string, string> { const p = w.pad!, now = w.ctl.find((c) => c.role === 'document'); return Object.fromEntries(p.tabs.map((t, i) => [t.name, i === p.on ? now?.value ?? '' : t.text])); }
  private padKey(w: FakeWin, k: string): void {
    const p = w.pad!, doc = w.ctl.find((c) => c.role === 'document'), t = p.tabs[p.on]!; if (!doc) return;
    if (k === 'ctrl+t' || k === 'ctrl+n') { if (!p.fixed && (k === 'ctrl+n' || !p.noT)) { p.tabs.push({ name: p.words?.[0] ?? 'Untitled', text: '' }); this.tab(w, p.tabs.length - 1); } else if (k === 'ctrl+n') { this.effects.push(`lost ${t.name}`); doc.value = ''; t.name = 'Untitled'; t.file = false; this.tab(w, p.on); } }
    else if (k === 'ctrl+tab') this.tab(w, (p.on + 1) % p.tabs.length); else if (k === 'ctrl+a') w.all = true; else if (k === 'ctrl+c') { if (w.all) this.clip = doc.value ?? ''; }
    else if (k === 'ctrl+v') { doc.value = (w.all ? '' : doc.value ?? '') + this.clip; w.all = false; } else if (/^(ctrl\+x|delete|backspace)$/.test(k)) { if (w.all) { if (k === 'ctrl+x') this.clip = doc.value ?? ''; doc.value = ''; w.all = false; } }
    else if (k === 'ctrl+s' && t.file) { this.files[t.name] = doc.value ?? ''; this.effects.push(`saved ${t.name}`); }
    else if (k === 'ctrl+s' || k === 'ctrl+shift+s') { const name = this.edit('File name:'), box = this.win('notepad.exe', 'Save As', [name, this.btn('Save', (d) => { const n = (name.value ?? '').split('\\').pop()!; d.files[name.value ?? ''] = doc.value ?? ''; t.name = n; t.file = true; d.wins = d.wins.filter((x) => x !== box); w.title = `${n} - Notepad`; d.effects.push(`saved ${n}`); })], { class: '#32770' }); box.focus = name.id; }
  }
  /** A tab without a file takes the first words of its text as its name. */
  private first(w: FakeWin): void { const p = w.pad!, t = p.tabs[p.on]!, doc = w.ctl.find((c) => c.role === 'document'), tab = w.ctl.find((c) => c.id === t.id); if (t.file || !doc) return; t.name = (doc.value ?? '').trim().split(/[\r\n]/)[0]!.slice(0, 30).trim() || (p.words?.[0] ?? 'Untitled'); w.title = `${t.name} - ${p.words?.[1] ?? 'Notepad'}`; if (tab) tab.name = t.name; }
  async ensure(): Promise<void> { if (!this.watching) { this.watching = true; this.emit('watching', {}); } }
  /** How often steady() was asked, and how long it tries. */ steadied = 0; /** lock screen, or a permission window of Windows */ locked = false; patience = 300;
  async steady(signal: AbortSignal): Promise<void> { this.steadied++; for (let n = 0; n * 10 < this.patience; n++) { signal.throwIfAborted(); if (!this.watching && this.watched) await this.ensure(); if (this.watched) return; await new Promise((r) => setTimeout(r, 10)); } throw new Error('I cannot watch for your mouse and keyboard, so I do not touch anything. The watcher ended: a test did that.'); }
  /** The owner touches the mouse. */
  touch(): void { this.owner++; this.paused = true; this.emit('paused', { why: 'owner' }); }
  escEsc(): void { this.stopped = true; this.emit('stopped', { why: 'esc esc' }); }
  close(): void { this.closed = true; this.watching = false; }

  private find(s: Msg): Ctl | Msg {
    const w = this.front; if (!w) return { err: 'no_window' }; if (s.id !== undefined) return w.ctl.find((c) => c.id === s.id) ?? { err: 'gone' };
    if (s.aid !== undefined) { const m = w.ctl.filter((c) => c.aid === s.aid); return m.length === 1 ? m[0]! : { err: m.length ? 'ambiguous' : 'not_found' }; }
    if (s.name !== undefined) { const m = w.ctl.filter((c) => c.name === s.name); return m.length === 1 ? m[0]! : { err: m.length ? 'ambiguous' : 'not_found' }; }
    if (s.x !== undefined) { const i = Math.floor((s.y - 100) / 40); return w.ctl[i] ?? { err: 'not_found' }; } return { err: 'not_found' };
  }
  private target(s: Msg): Ctl | Msg | undefined { return s.do === 'key' || s.do === 'type' ? this.front?.ctl.find((c) => c.id === this.front!.focus) : s.do === 'win' ? undefined : this.find(s); }
  private item(c: Ctl): unknown[] { const w = this.front!, i = w.ctl.indexOf(c); return [c.id, c.role, clip(c.name, 160), c.flags && c.flags & 4 ? '' : clip(c.value ?? '', 200), c.state ?? '', (c.flags ?? 0) | (w.focus === c.id ? 1 : 0), ...(c.box ?? [100, 100 + i * 40, 80, 30]), c.aid ?? '']; }
  private tickets = new Map<string, Ticket>(); private acts = 0; private batch = Number.MAX_SAFE_INTEGER;
  /** The helper's own list of words that always need a yes, as `grave` in tickets.rs. */
  private must(s: Msg, c?: Ctl): string | undefined {
    if (!c || c.must || !['press', 'click', 'key'].includes(s.do) || ['edit', 'combo', 'document', 'spinner'].includes(c.role)) return c?.must; const page = this.front?.url ?? '', v = c.value ?? '';
    if (s.do !== 'key' && ((c.role === 'row' && page.startsWith('https://web.whatsapp.com/')) || (c.role === 'link' && ((page.startsWith('https://web.telegram.org/') && /^https:\/\/web\.telegram\.org\/[ak]\/#[\w@-]{1,159}$/.test(v)) || (page.startsWith('https://www.youtube.com/') && /^https:\/\/www\.youtube\.com\/watch\?v=[\w&=%.-]{1,159}$/.test(v)))))) return undefined; // only_shows
    const w = c.name.toLowerCase().split(/[^\p{L}\p{N}]+/u);
    return w.some((x) => /^(pay|buy|purchase|donate)$/.test(x)) ? 'pays for something' : w.some((x) => /^(delete|erase|uninstall)$/.test(x)) ? 'deletes something' : undefined;
  }
  private name(s: Msg): string { return s.do === 'set' ? 'set' : s.do === 'press' || s.do === 'click' ? 'press' : s.do; }
  private free(s: Msg, c?: Ctl): boolean { const web = !!this.front?.url; if (s.do === 'win') return s.what !== 'close'; if (s.do === 'key') return FREE_KEYS.test(s.keys); if (!c || web || (c.flags ?? 0) & 4) return false; return s.do === 'set' || s.do === 'type' ? !!((c.flags ?? 0) & TEXT) && !/[\r\n]/.test(s.text) : c.role === 'tab' || (s.do === 'click' && !!((c.flags ?? 0) & TEXT)); }
  /** What a ticket is for. Text to type is compared, but never told. */
  private show(s: Msg, c?: Ctl): string { if (s.do === 'open') return JSON.stringify(['open', s.target]); const w = s.hwnd ? this.wins.find((x) => x.hwnd === s.hwnd) : this.front; return JSON.stringify([this.name(s), c?.name ?? '', c?.role ?? '', c?.id, w?.app, w?.path ?? '', w?.pkg ?? '', w?.title.replace(/^[* ]+/, ''), w?.hwnd, s.keys ?? '', s.do === 'click' ? `${s.button} ${s.count}` : '']); }
  /** Everything filled in or ticked on the window, also what only a full reading finds. */
  private form(): string { const w = this.front; return JSON.stringify([w?.url, w?.ctl.filter((x) => (x.flags ?? 0) & TEXT || (x.state && x.role !== 'tab')).map((x) => [x.name, x.value ?? '', x.state ?? '']), w?.deep]); }
  private pass(s: Msg, c: Ctl | undefined, must: string | undefined, asked: boolean): Msg { if (must && !asked) return { free: false, mustAsk: must }; const id = randomUUID(); this.tickets.set(id, { show: this.show(s, c), secret: s.text ?? '', ...(asked && s.do !== 'open' && s.do !== 'win' ? { form: this.form() } : {}), asked, acts: this.acts, until: Date.now() + (asked ? 120_000 : 5000) }); return { free: false, ticket: id, asked, ...(must ? { mustAsk: must } : {}) }; }
  private redeem(s: Msg, c: Ctl | undefined, must?: string): string | undefined {
    if (!s.ticket) return 'needs_approval'; const t = this.tickets.get(s.ticket); if (!t) return 'ticket_unknown_or_spent'; this.tickets.delete(s.ticket); if (Date.now() > t.until) return 'ticket_expired';
    if (t.show !== this.show(s, c) || t.secret !== (s.text ?? '')) return 'changed'; if (!t.asked) return must ? 'must_ask' : t.acts !== this.acts && t.acts !== this.batch ? 'ticket_expired' : undefined; return t.form !== undefined && t.form !== this.form() ? 'form_changed' : undefined;
  }
  /** Plain pages open without a ticket; a program, or an address with room to carry something, needs one unless the server vouches for it. */
  private opens(s: Msg): boolean { return /^ms-settings:/.test(s.target) || s.from === 'recipe' || s.from === 'owner' || (/^https:\/\/[^?#]*$/.test(s.target) && new URL(s.target).pathname.length <= 60); }
  async ask(op: string, m: Msg = {}): Promise<Msg> {
    await new Promise((r) => setImmediate(r)); const w = this.front;
    switch (op) {
      case 'status': return { paused: this.paused, stopped: this.stopped, watched: this.watched, desktop_ok: !this.locked, owner: this.owner, foreign: this.foreign };
      case 'resume': this.paused = false; return {}; case 'pause': this.paused = true; return {}; case 'stop': this.stopped = true; return {}; case 'task': if (m.on) { this.tickets.clear(); this.stopped = false; this.paused = false; } return {};
      case 'arm': this.armed = m.on === true && !!m.q && !!m.digest; this.question = this.armed ? { q: m.q, digest: m.digest } : undefined; return { ok: true, armed: this.armed };
      case 'windows': return { front: w?.hwnd ?? 0, windows: this.wins.map((x) => ({ hwnd: x.hwnd, title: x.title, app: x.app, class: x.class ?? '', pid: 1, min: !!x.min, ...(x.path ? { path: x.path } : {}), ...(x.pkg ? { pkg: x.pkg } : {}), admin: !!x.admin, rect: x.rect ?? [0, 0, 800, 600] })) };
      case 'shot': { this.shots.push(m); if (m.full) return { err: 'full_desktop' }; const r = Array.isArray(m.rect) ? m.rect as number[] : undefined; if (!r || r.length < 4) return {}; const half = m.half === true; return { jpeg: TINY_JPEG, w: half ? Math.max(1, Math.floor(r[2]! / 2)) : r[2], h: half ? Math.max(1, Math.floor(r[3]! / 2)) : r[3], rect: r, mode: 'fake' }; }
      case 'apps': if (this.appsAfter) await new Promise((r) => setTimeout(r, this.appsAfter)); return { apps: this.apps }; case 'list': return w ? { gen: this.gen, hwnd: w.hwnd, app: w.app, title: w.title, items: [...(w.url ? [[1, 'document', w.title, w.url, '', 32, ...(w.page ?? [0, 0, 800, 600])]] : []), ...w.ctl.filter((c) => c.role !== 'tab' || !w.pad?.fixed).map((c) => this.item(c))].slice(0, m.max ?? 400) } : { err: 'no_window', items: [], gen: this.gen };
      case 'fact': { const c = this.target(m.step); if (c && 'err' in c) return c; if (!w) return { err: 'no_window' }; return { app: w.app, title: w.title, class: w.class ?? '', hwnd: w.hwnd, item: c ? this.item(c as Ctl) : null, doc: w.url ? [w.title, w.url] : null, fields: [...w.ctl.filter((x) => (x.flags ?? 0) & TEXT).map((x) => [x.name, x.value ?? '']), ...w.ctl.filter((x) => x.state && x.role !== 'tab').map((x) => [x.name, x.state]), ...(m.fresh ? w.deep ?? [] : [])], ...(this.free(m.step, c as Ctl) ? { free: true } : this.pass(m.step, c as Ctl, this.must(m.step, c as Ctl | undefined), !!m.fresh)) }; }
      case 'text': { const c = w?.ctl.find((x) => x.id === m.id); return !c || w!.unread ? { err: 'not_found' } : { text: (c.flags ?? 0) & 4 ? '(hidden)' : c.value ?? '' }; }
      case 'ticket': return this.opens(m.step) ? { free: true } : this.pass(m.step, undefined, undefined, !!m.asked);
      case 'volume': if (m.set !== undefined) this.volume = m.set; if (m.by) this.volume += m.by; if (m.mute !== undefined) this.muted = m.mute; return { level: this.volume, mute: this.muted };
      case 'media': this.log.push('media ' + m.cmd); if (m.cmd === 'pause') this.playing = false; if (m.cmd === 'play') this.playing = true; return { playing: this.playing, title: 'Song', artist: 'Someone' };
      default: return {};
    }
  }
  async do(steps: Msg[], m: Msg = {}): Promise<Msg> {
    this.calls.push({ n: steps.length, ...(m.observe !== undefined ? { observe: m.observe as number } : {}) }); this.batch = this.acts; let done = 0;
    const fail = (err: Msg, at: number): Msg => ({ ok: false, done, fail: { ...err, at }, ...(m.observe !== undefined ? { see: { gen: this.gen, lines: this.front?.ctl.map((c) => c.name) ?? [], gone: [] } } : {}) });
    for (const [at, s] of steps.entries()) {
      await new Promise((r) => setImmediate(r)); if (this.stopped) return fail({ err: 'stopped' }, at); if (this.paused) return fail({ err: 'paused' }, at); if (!this.watched) return fail({ err: 'no_watcher', clean: done === at }, at);
      const before = this.gen;
      if (s.do === 'open') { if (!this.opens(s)) { const bad = this.redeem(s, undefined); if (bad) return fail({ err: bad }, at); } this.acts++; this.gen++; this.opened.push(s.target); this.log.push('open ' + s.target); if (this.web && /^https/.test(s.target)) this.web.open(s.target); else if (this.on1[s.target]) this.on1[s.target]!(this); else if (s.target.startsWith('app:')) { const n = s.target.slice(4), exe = { 'Google Chrome': 'chrome.exe', 'Microsoft Edge': 'msedge.exe', Word: 'winword.exe' }[n as string] ?? n.toLowerCase().replaceAll(' ', '') + '.exe'; this.win(exe, n === 'Notepad' ? 'Untitled - Notepad' : n); /* a Notepad that was just started shows a new document, and says so in its title */ } else if (/^https/.test(s.target)) { const k = Object.keys(this.on1).find((k) => s.target.includes(k)); if (k) this.on1[k]!(this); else this.win('chrome.exe', 'Page - Google Chrome', [], { url: s.target }); } done++; continue; }
      if (s.do === 'front') { const w = this.wins.find((x) => x.hwnd === s.hwnd); if (!w) return fail({ err: 'no_window' }, at); if (this.stuck) return fail({ err: 'not_activated' }, at); w.min = false; this.wins = [w, ...this.wins.filter((x) => x !== w)]; this.gen++; this.log.push('front ' + w.app); done++; continue; }
      const w = this.front; if (!w && s.do !== 'win') return fail({ err: 'no_window' }, at);
      const c = s.do === 'wheel' || s.do === 'win' ? undefined : this.target(s); if (c && 'err' in c) return fail(c, at); if (s.do !== 'wheel' && !this.free(s, c as Ctl)) { const bad = this.redeem(s, c as Ctl, this.must(s, c as Ctl | undefined)); if (bad) return fail({ err: bad }, at); } this.acts++;
      if (s.do === 'wheel') { this.log.push('wheel'); this.gen++; done++; continue; }
      if (s.do === 'win') { this.log.push('win ' + s.what); const x = s.hwnd ? this.wins.find((y) => y.hwnd === s.hwnd) : w; if (s.what === 'close') this.wins = this.wins.filter((y) => y !== x); if (s.what === 'min' && x) x.min = true; this.gen++; done++; continue; }
      const k = c as Ctl | undefined;
      if (s.do === 'set') { w!.focus = k!.id; k!.value = s.add ? (k!.value ?? '') + s.text : s.text; this.log.push(`set ${k!.name}`); k!.onSet?.(this); this.gen++; }
      else if (s.do === 'type') { if (!k) return fail({ err: 'focus_failed' }, at); k.value = (w!.all ? '' : k.value ?? '') + s.text; w!.all = false; this.log.push(`type ${k.name}`); this.gen++; }
      else if (s.do === 'key') { this.log.push('key ' + s.keys); if (this.web?.key(s.keys)) { done++; continue; } if (w!.pad) this.padKey(w!, s.keys); if (/enter/.test(s.keys)) this.effects.push('enter'); this.gen++; }
      else { this.log.push('press ' + k!.name); if ((k!.flags ?? 0) & TEXT) w!.focus = k!.id; else k!.on?.(this); if (!k!.still) this.gen++; if (this.gen === before) return fail({ err: 'unchanged' }, at); }
      if (w!.pad?.first) this.first(w!); done++;
    }
    this.batch = Number.MAX_SAFE_INTEGER; return { ok: true, done, ...(m.observe !== undefined ? { see: { gen: this.gen, lines: this.front?.ctl.map((c) => `${c.role} ${c.name} ${c.value ?? ''}`) ?? [], gone: [] } } : {}) };
  }
}
