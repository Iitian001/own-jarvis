/** Pretend web versions for tests: a browser with tabs, and pages with the accessibility layout of WhatsApp Web, Telegram Web and YouTube's results. Nothing here goes to the internet. */
import type { Ctl, FakeDesk, FakeWin } from './fake-desk.ts';

type Box = [number, number, number, number];
/** The browser's page area: x, y, width, height. */
export const PAGE: Box = [0, 90, 1200, 720];
export type Draw = (put: (key: string, role: string, name: string, box: Box, more?: Partial<Ctl>) => Ctl) => void;
export type FakeTab = { name: string; url: string; /** the address is not told, as in a sleeping tab */ mute?: boolean; draw: Draw; kept: Map<string, Ctl> };
/** A browser window. Its controls are drawn anew each time they are read, but a control keeps its number for as long as it is the same one. */
export class FakeBrowser {
  tabs: FakeTab[] = []; on = 0; readonly w: FakeWin; private d: FakeDesk; private top = new Map<string, Ctl>(); /** what an address shows */ sites: (url: string) => { name: string; draw?: Draw } = (url) => ({ name: new URL(url).hostname }); opened: string[] = []; /** this browser hides its tabs */ hidden = false; /** ms it needs before a new tab is there */ slow = 0; /** the address field shows no "https://" and no "www.", as Chrome, Brave and Firefox show an address */ short = false; /** a web app in a window of its own: no tabs and no address field */ bare = false; /** the address of this browser's own new tab */ blank = 'about:newtab';
  /** what stands in the address field while it is being used, without and with the end the browser adds */ private field?: { typed: string; shows: string }; /** an address this browser knows and likes to complete */ completes = ''; /** Enter in the address field does nothing */ deaf = false; /** a private window: Chrome says so only on a button beside the address field */ masked = false;
  constructor(d: FakeDesk, app = 'chrome.exe', private suffix = ' - Google Chrome') {
    this.d = d; const self = this; this.w = d.win(app, '', [], { page: PAGE });
    Object.defineProperties(this.w, { title: { get: () => (self.tab?.name ?? 'New Tab') + self.suffix, set() {} }, url: { get: () => (self.tab?.mute ? undefined : self.tab?.url) }, ctl: { get: () => self.draw() } });
    d.web ??= { open: (u) => { self.opened.push(u); const go = (): void => { if (!d.shy) d.wins = [self.w, ...d.wins.filter((x) => x !== self.w)]; self.add(u); }; if (self.slow) setTimeout(go, self.slow); else go(); }, key: (k) => { const b = all.get(d)!.find((x) => x.w === d.front); if (!b) return false; if (k === 'ctrl+t') { b.add(b.blank, 'New Tab'); return true; } if (k === 'ctrl+w') { b.shut(b.on); return true; } if (k === 'ctrl+shift+n') { const veil = new FakeBrowser(d, b.w.app, b.suffix); veil.sites = b.sites; veil.add(veil.blank, 'New Incognito tab', (put) => { put('t', 'text', 'You’ve gone Incognito', [300, 100, 300, 40]); }); veil.masked = true; d.wins = [veil.w, ...d.wins.filter((x) => x !== veil.w)]; return true; } return b.typing(k); } };
    all.set(d, [...(all.get(d) ?? []), this]);
  }
  /** Keys in the address field: Ctrl+L marks it, Delete takes away the marked end, Enter goes there in this tab, Esc gives the old address back. */
  private typing(k: string): boolean {
    const a = this.w.ctl.find((c) => c.name === 'Address and search bar'), t = this.tab; if (!a || !t) return false; if (k === 'ctrl+l') { this.w.focus = a.id; this.field = { typed: '', shows: a.value ?? '' }; this.d.gen++; return true; }
    if (!this.field || this.w.focus !== a.id) return false; if (k === 'delete') this.field.shows = this.field.typed; else if (k === 'esc') { delete this.field; this.w.focus = undefined; } else if (k === 'enter') { if (this.deaf) return true; const u = this.field.shows; delete this.field; this.w.focus = undefined; const s = this.sites(u); Object.assign(t, { url: u, name: s.name, draw: s.draw ?? (() => {}), kept: new Map() }); } else return false; this.d.gen++; return true;
  }
  get tab(): FakeTab | undefined { return this.tabs[this.on]; }
  add(url: string, name?: string, draw?: Draw, show = true): FakeTab { const s = /^https:/.test(url) && url !== this.blank ? this.sites(url) : { name: 'New Tab' }, t: FakeTab = { name: name ?? s.name, url, draw: draw ?? (s as { draw?: Draw }).draw ?? (() => {}), kept: new Map() }; this.tabs.push(t); if (show) this.on = this.tabs.length - 1; return t; }
  shut(i: number): void { this.tabs.splice(i, 1); this.on = Math.max(0, Math.min(this.on, this.tabs.length - 1)); if (!this.tabs.length) { this.d.effects.push('window closed'); this.d.wins = this.d.wins.filter((x) => x !== this.w); } }
  private kept(m: Map<string, Ctl>, seen: string[], key: string, role: string, name: string, box: Box, more: Partial<Ctl>): Ctl { let c = m.get(key); if (!c) { c = { ...this.d.btn(name, undefined, role, role === 'edit' ? 64 : 16), on: undefined }; m.set(key, c); } const { value, ...rest } = more; Object.assign(c, { name, box, ...rest }); if (value !== undefined && role !== 'edit') c.value = value; seen.push(key); return c; }
  private draw(): Ctl[] {
    const out: Ctl[] = [], t = this.tab, seen: string[] = []; if (!this.hidden && !this.bare) this.tabs.forEach((x, i) => { const c = this.kept(this.top, seen, `tab${this.tabs.indexOf(x)}:${idOf(x)}`, 'tab', x.name, [10 + i * 130, 5, 125, 35], { state: i === this.on ? 'selected' : '' }); c.on = () => { this.on = this.tabs.indexOf(x); }; out.push(c); });
    const a = this.kept(this.top, seen, 'address', 'edit', 'Address and search bar', [100, 48, 700, 32], {}); a.onSet = () => { const v = a.value ?? ''; this.field = { typed: v, shows: this.completes.startsWith(v) ? this.completes : v }; return this.field.shows === v ? undefined : 'value_differs'; }; a.value = this.field ? this.field.shows : this.short ? (t?.url ?? '').replace(/^https:\/\/(www\.)?/, '') : t?.url ?? ''; if (!this.bare) out.push(a); for (const k of [...this.top.keys()]) if (!seen.includes(k)) this.top.delete(k);
    if (this.masked) out.push(this.kept(this.top, seen, 'mask', 'button', 'Incognito', [820, 48, 90, 32], {}));
    if (t) { const got: string[] = []; t.draw((key, role, name, box, more = {}) => { const c = this.kept(t.kept, got, key, role, name, [box[0] + PAGE[0], box[1] + PAGE[1], box[2], box[3]], more); out.push(c); return c; }); for (const k of [...t.kept.keys()]) if (!got.includes(k) && t.kept.get(k)!.role !== 'edit') t.kept.delete(k); } return out;
  }
}
const all = new WeakMap<FakeDesk, FakeBrowser[]>(), ids = new WeakMap<FakeTab, number>(); let n = 0; const idOf = (t: FakeTab): number => { if (!ids.has(t)) ids.set(t, ++n); return ids.get(t)!; };

export type Person = { name: string; last?: string; time?: string; id?: string; group?: boolean };
/** One account of a chat service. `sent` is the truth about what left. */
export class FakeChats {
  signedOut = false; elsewhere = false; open?: Person; sent: { to: string; text: string }[] = []; search = ''; draft: Record<string, string> = {}; /** found only inside messages */ inMessages: Person[] = []; /** strangers from the public search */ strangers: Person[] = []; /** runs when a chat opens */ onOpen?: () => void; /** which chat really opens */ wrong?: Person;
  constructor(readonly people: Person[]) {}
  private hits(): Person[] { const q = this.search.toLowerCase(); return this.people.filter((p) => p.name.toLowerCase().includes(q)); }
  private go(p: Person): void { this.open = this.wrong ?? p; this.onOpen?.(); }
  whatsapp = (): Draw => (put) => {
    if (this.signedOut) { put('h', 'text', 'Scan to log in', [300, 60, 200, 30]); put('qr', 'image', 'Scan this QR code to link a device', [700, 60, 200, 200]); put('stay', 'checkbox', 'Stay logged in on this browser', [300, 300, 200, 20]); put('ph', 'edit', 'Phone number', [300, 400, 200, 30]); put('p', 'button', 'Log in with phone number', [300, 500, 200, 30]); put('g', 'button', 'Get started', [300, 550, 100, 30]); return; }
    if (this.elsewhere) { put('t', 'text', 'WhatsApp is open in another window. Click “Use here” to use WhatsApp in this window.', [300, 200, 500, 60]); put('c', 'button', 'Close', [500, 300, 80, 30]); put('u', 'button', 'Use here', [600, 300, 80, 30], { on: () => { this.elsewhere = false; } }); return; }
    ['All', 'Unread', 'Favourites'].forEach((x, i) => put('f' + i, 'tab', x, [80 + i * 80, 118, 70, 28], { state: i ? '' : 'selected' }));
    put('search', 'edit', this.search ? '' : 'Search or start a new chat', [80, 70, 300, 40], { onSet: () => { this.search = s.value ?? ''; } }); const s = put('search', 'edit', this.search ? '' : 'Search or start a new chat', [80, 70, 300, 40]); s.value = this.search; let y = 150;
    const row = (k: string, p: Person): void => { const name = `${p.name} ${p.time ?? '10:30 am'}`, long = `${name} ${p.last ?? 'ok'} 2 unread messages`, on = () => this.go(p); put(k, 'row', long, [60, y, 380, 72], { on }); put(k + 'c', 'row', long, [60, y, 380, 72], { on }); put(k + 'n', 'row', name, [130, y + 8, 300, 24], { on }); put(k + 't', 'text', p.name, [130, y + 10, 180, 20]); put(k + 'l', 'text', p.last ?? 'ok', [130, y + 40, 240, 20]); y += 72; };
    const head = (x: string): void => { put('H' + x, 'row', x, [60, y, 380, 30]); y += 30; };
    if (this.search) head('Chats'); this.hits().forEach((p, i) => row(`r${this.people.indexOf(p)}_${i}`, p)); if (this.search && this.inMessages.length) { head('Messages'); this.inMessages.forEach((p, i) => row('m' + i, p)); }
    const p = this.open; if (!p) return; put('head', 'button', `${p.name} click here for ${p.group ? 'group' : 'contact'} info`, [460, 0, 600, 60]); put('headt', 'text', p.name, [520, 10, 200, 22]); put('msg', 'row', `${p.last ?? 'ok'} 10:30 am`, [460, 300, 700, 40]);
    this.box(put, p, `Type a message to ${p.group ? 'group ' : ''}${p.name}`, 'Send', 'Voice message');
  };
  telegram = (tab: () => FakeTab | undefined): Draw => (put) => {
    if (this.signedOut) { put('h', 'text', 'Log in to Telegram by QR Code', [400, 300, 400, 30]); put('p', 'button', 'Log in by phone number', [400, 500, 200, 30]); return; }
    const s = put('search', 'edit', 'Search', [70, 10, 300, 40], { onSet: () => { this.search = s.value ?? ''; } }); let y = 70; const base = 'https://web.telegram.org/a/';
    const row = (k: string, p: Person, extra = ''): void => { put(k, 'link', `${p.name[0]}${p.name}${extra}${p.time ?? '10:30'}${p.last ?? 'ok'}2`, [5, y, 400, 72], { value: `${base}#${p.id}`, on: () => { this.go(p); const t = tab(); if (t) t.url = `${base}#${(this.wrong ?? p).id}`; } }); put(k + 'a', 'text', p.name[0]!, [20, y + 20, 30, 30]); put(k + 't', 'text', p.name, [80, y + 10, 180, 20]); if (extra) put(k + 'u', 'text', extra, [80, y + 40, 150, 20]); put(k + 'w', 'text', p.time ?? '10:30', [350, y + 10, 40, 20]); put(k + 'l', 'text', p.last ?? 'ok', [80, y + 44, 240, 20]); y += 72; };
    this.hits().forEach((p) => row('r' + p.id, p)); if (this.search && this.strangers.length) { put('G', 'text', 'Global search', [20, y, 200, 24]); y += 30; this.strangers.forEach((p) => row('g' + p.id, p, '@' + p.name.toLowerCase().replace(/\W/g, '') + '_x')); }
    const p = this.open; if (!p) return; put('headt', 'text', p.name, [500, 8, 200, 22]); put('heads', 'text', p.group ? '14 members' : 'last seen recently', [500, 30, 200, 16]); put('more', 'button', 'More actions', [1100, 8, 40, 40]); put('msg', 'text', p.last ?? 'ok', [480, 300, 400, 30]); this.box(put, p, 'Message', 'Send Message (Enter)', 'Record voice message');
  };
  private box(put: Parameters<Draw>[0], p: Person, label: string, send: string, empty: string): void {
    const k = 'box' + p.name, b = put(k, 'edit', label, [560, 660, 500, 44], { onSet: () => { this.draft[p.name] = b.value ?? ''; } }); b.value = this.draft[p.name] ?? ''; if (b.value) put('send', 'button', send, [1100, 660, 44, 44], { on: () => { if (this.open !== p) return; this.sent.push({ to: p.name, text: this.draft[p.name]! }); delete this.draft[p.name]; } }); else put('mic', 'button', empty, [1100, 660, 44, 44], { on: (d) => { d.effects.push('voice recording'); } });
  }
}

export type Clip = { title: string; id: string; /** an advertisement: with its own link, or one that looks like a video */ ad?: 'away' | 'video'; list?: boolean };
/** YouTube's results. A pressed video opens in the same tab and is noted in `d.log`. */
export const youtube = (d: FakeDesk, clips: Clip[], tab: () => FakeTab | undefined, first = 60): Draw => (put) => {
  put('search', 'edit', 'Search', [300, 8, 400, 36]); if (!/\/results/.test(tab()?.url ?? '')) { put('pause', 'button', 'Pause (k)', [20, 600, 40, 40]); return; } let y = first;
  for (const c of clips) { const url = c.ad === 'away' ? `https://www.googleadservices.com/pagead/aclk?x=${c.id}` : `https://www.youtube.com/watch?v=${c.id}${c.list ? '&list=RD' + c.id : '&pp=ygUE'}`, on = (): void => { d.log.push('watch ' + c.id); if (c.ad) d.effects.push('advertisement'); const t = tab()!; t.url = url; t.name = `${c.title} - YouTube`; }; put(c.id + 'p', 'link', '4:28', [220, y, 400, 220], { value: url, on }); put(c.id, 'link', c.title, [640, y + 6, 500, 28], { value: url, on }); if (c.ad) put(c.id + 'a', 'text', 'Sponsored', [640, y + 70, 80, 18]); put(c.id + 'c', 'link', 'Some Channel', [640, y + 90, 120, 18], { value: 'https://www.youtube.com/@some' }); y += 236; }
};
