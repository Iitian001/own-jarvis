/** A pretend Microsoft Paint, the new one and the older one. TESTS ONLY. Names, places and habits were read from both real ones on GitHub's Windows machines. It really draws, so the saved file can be looked at. */
import fs from 'node:fs';
import type { Msg } from '../../server/screen/hands.ts';
import { block, num, readPng, writePng, type Pixels } from '../../server/poster/picture.ts';
import { FakeDesk } from '../screen/fake-desk.ts';
import { jpeg } from './small-jpeg.ts';

type Item = [number, string, string, string, string, number, number, number, number, number]; type P = [number, number];
const PRESS = 16, TEXT = 64, TOOLS = ['Rectangle', 'Oval', 'Polygon', 'Text', 'Color picker', 'Fill', 'Brush'], SIZES = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72];
export class FakePaint extends FakeDesk {
  old: boolean; pic: Pixels = { w: 1152, h: 648, data: new Uint8Array(1152 * 648 * 3).fill(255) }; zoom = 100; tool = 'Brush'; before = 'Brush'; colors = ['#000000', '#ffffff']; slot = 0; outline = true; solid = false; undo: Pixels[] = [];
  menu = ''; /** how often the window for colours was opened */ mixes = 0; box: '' | 'Open' | 'Save As' | 'props' | 'colour' = ''; code = ''; /** files that were loaded */ loaded: string[] = []; field = ''; focused = ''; size = ''; family = 'Calibri'; pt = 11; sizeText = ''; width = ''; height = ''; file = ''; text?: { x: number; y: number; w: number; h: number; s: string }; poly?: P[]; main = 0; other = 0; spoiled: string[] = []; clicks = 0; asks: string[] = [];
  /** Paint in British English, as on the owner's laptop: "Colour picker", and Open is a button with an arrow */ british = false; /** Test wishes. */ room: [number, number] = [1920, 1032]; scale = 1; /** how much larger the sheet is shown than its number says */ shown = 1; typedSizes = true; lose = 0; moveOwnerAt = 0; private n = 0;
  constructor(old: boolean) { super(); this.old = old; const p = old ? { path: 'C:\\Windows\\System32\\mspaint.exe', pkg: '' } : { path: 'C:\\Program Files\\WindowsApps\\Microsoft.Paint_11\\PaintApp\\mspaint.exe', pkg: 'Microsoft.Paint_8wekyb3d8bbwe' }; this.on1['app:Paint'] = () => { this.main = this.win('mspaint.exe', 'Untitled - Paint', [], { class: 'MSPaintApp', ...p }).hwnd; }; }
  get mine(): boolean { return !!this.main && (this.front?.hwnd === this.main || (!!this.box && this.front?.hwnd === this.other)); }
  private get z(): number { return (this.zoom / 100) * this.shown; }
  /** how far the sheet is scrolled, when more of it is there than can be seen, and how far one notch of the wheel goes */ scrolled = 0; notch = 97; seen = 0; /** the owner turns the wheel when they take the mouse */ jolt = 0;
  private get over(): number { return Math.max(0, this.pic.h * this.z + 60 - (this.room[1] - 211 * this.scale)); }
  private get at(): P { const z = this.z, s = this.scale, [w, h] = this.room; if (!this.old && this.over) return [Math.round((w - this.pic.w * z) / 2), Math.round(173 * s + 30 - Math.max(0, Math.min(this.over, this.scrolled)))]; return this.old ? [5, 144] : [Math.round((w - this.pic.w * z) / 2), Math.max(173 * s + 1, Math.round(173 * s + (h - 211 * s - this.pic.h * z) / 2))]; }
  private pt2(x: number, y: number): P { const [a, b] = this.at, z = this.z; return [(x - a) / z, (y - b) / z]; }
  private inside(x: number, y: number): boolean { const [a, b] = this.pt2(x, y); return a >= 0 && b >= 0 && a < this.pic.w && b < this.pic.h; }
  /** Right at a handle a corner of a form is swallowed (laptop, 29 Dec 2026). */
  private grip(x: number, y: number): boolean { const [a, b] = this.at, w = this.pic.w * this.z, h = this.pic.h * this.z, r = 8 * this.scale; return !this.old && [0, w / 2, w].some((p) => Math.abs(x - a - p) <= r) && [0, h / 2, h].some((p) => Math.abs(y - b - p) <= r); }
  private handle(x: number, y: number): boolean { const [a, b] = this.at, w = this.pic.w * this.z, h = this.pic.h * this.z, m = this.old ? 0 : -3, xs = this.old ? [w / 2, w] : [m, w / 2, w + 3], ys = this.old ? [h / 2, h] : [m, h / 2, h + 3]; const reach = this.old ? 5 : 22 * this.scale; return xs.some((p) => Math.abs(x - a - p) <= reach) && ys.some((p) => Math.abs(y - b - p) <= reach) && !this.inside(x, y); }
  private items(): Item[] {
    const it: Item[] = [], add = (role: string, name: string, b: number[], value = '', state = '', f = PRESS): void => { it.push([Math.abs([...`${role}${name}${this.old ? this.clicks : ''}`].reduce((s, c) => (s * 31 + c.charCodeAt(0)) | 0, 7)) % 1e6, role, name, value, state, f, ...(b as [number, number, number, number])]); }, o = this.old, z = this.z, s = this.scale, [sw, sh] = this.room, [a, b] = this.at;
    if (this.box === 'Open' || this.box === 'Save As') { add('combo', 'File name:', [197, 560, 538, 24], '', 'closed', 72); add('edit', 'File name:', [201, 565, 514, 15], this.field, '', TEXT); add('button', 'Open', [719, 561, 15, 22]); add('button', this.box === 'Open' ? 'Open' : 'Save', [747, 589, 88, 26]); add('button', 'Cancel', [847, 589, 88, 26]); return it; }
    if (!this.old && (this.box === 'props' || this.box === 'colour')) { add('text', `${this.pic.w} × ${this.pic.h}px`, [296, 1006, 92, 16], '', '', 0); return it; } // the new Paint tells nobody what is in these two windows (laptop, 28 Dec 2026)
    if (this.box === 'props') { add('edit', o ? 'Width:' : 'Width: Minimum1 Maximum99999', [713, 704, 170, 32], this.width, '', TEXT); add('edit', o ? 'Height:' : 'Height: Minimum1 Maximum99999', [911, 704, 170, 32], this.height, '', TEXT); add('button', 'OK', [712, 786, 244, 32]); return it; }
    if (this.menu === 'outline') { add('menuitem', 'No outline', [532, 113, 237, 42]); add('menuitem', o ? 'Solid color' : 'Solid outline', [532, 159, 237, 42]); }
    if (this.menu === 'fill') { add('menuitem', 'No fill', [532, 153, 237, 42]); add('menuitem', o ? 'Solid color' : 'Solid fill', [532, 199, 237, 42]); }
    if (this.menu === 'fonts') { const l = ['Calibri', 'Impact', 'Ink Free', 'Segoe UI']; l.forEach((f, i) => add('item', f, [607, 181 + i * 36, 236, 32], '', this.family === f ? 'selected' : '')); }
    if (this.menu === 'sizes') SIZES.forEach((f, i) => add('item', String(f), [797, 181 + i * 32, 76, 31]));
    const mid = this.text && this.tool === 'Text';
    if (mid) { add('combo', 'Font family', o ? [111, 59, 139, 22] : [597, 177, 198, 40], o ? this.family : '', 'closed', o ? 72 : 8); add('combo', 'Font size', o ? [111, 88, 43, 22] : [795, 177, 80, 40], String(this.pt), 'closed', 72); if (o) { add('edit', 'RichEdit Control', [113, 63, 122, 15], this.family, '', TEXT); add('edit', 'RichEdit Control', [113, 92, 26, 15], this.sizeText || String(this.pt), '', TEXT); } if (!o) add('group', 'Text bar', [0, 173 * s, sw, 48 * s], '', '', 0); const t = this.text!; add(o ? 'document' : 'edit', 'Text edit box', [a + t.x * z, b + t.y * z, t.w * z, t.h * z].map(Math.round), o ? t.s + ' ' : '', '', o ? TEXT : 0); }
    if (!(o && mid)) { [['Text', o ? 283 : 342, 72], ['Fill', 302, 72], ['Color picker', o ? 268 : 302, o ? 98 : 112]].forEach(([n, x, y]) => add('button', n === 'Fill' && o ? 'Fill with color' : (n as string), [+x! - 11, +y!, 22, 22])); [['Oval', 497], ['Rectangle', 519], ['Polygon', 563]].forEach(([n, x]) => add('button', n as string, [+x!, 74, 20, 20], '', this.tool === n ? 'on' : 'off')); add(o ? 'splitbutton' : 'button', o ? 'Outline' : 'Shape outline', [623, 72, 54, 32], '', 'closed', 24); add(o ? 'splitbutton' : 'button', o ? 'Fill' : 'Shape fill', [623, 112, 54, 26], '', 'closed', 24); }
    if (!o) add('button', 'Edit colors', [1046, 89, 40, 40]); [0, 1].forEach((i) => add(o ? 'button' : 'radio', o ? `Color ${i + 1}` : `Color ${i + 1}: ${i ? 'White' : 'Black'}`, [738, 71 + i * 38, 36, 36], '', !o && this.slot === i ? 'selected' : ''));
    add('slider', o ? 'Zoom slider' : 'Zoom', [sw - 170 * s, sh - 34 * s, 130 * s, 32 * s], o ? `${this.zoom}%` : `${this.zoom} percent`, '', 64); add('text', `${this.pic.w} × ${this.pic.h}px`, [296, 1006, 92, 16], '', '', 0);
    const name = `Using ${this.tool === 'Color picker' ? 'Pick color' : this.tool} tool on Canvas`; if (!o) add('group', name, [a, b, this.pic.w * z, this.pic.h * z].map(Math.round), '', '', 0); add('pane', o ? name : '', [0, o ? 139 : 173 * s, sw, sh - (o ? 172 : 211 * s)], '', '', 0); return it;
  }
  private told(i: Item): Item { if (!this.british) return i; const o = [...i] as Item; o[2] = i[2].replace(/olor(s?)\b/g, 'olour$1'); if (this.box === 'Open' && i[2] === 'Open' && i[8] > 60) o[1] = 'splitbutton'; return o; }
  private hit(x: number, y: number): Item | undefined { return this.items().find((i) => x >= i[6] && y >= i[7] && x < i[6] + i[8] && y < i[7] + i[9]); }
  override async ask(op: string, m: Msg = {}): Promise<Msg> {
    if (op === 'windows') { const r = await super.ask(op, m); for (const w of r.windows as Msg[]) { w.rect = [0, 0, ...this.room]; w.pid = w.hwnd === this.main || w.hwnd === this.other ? 77 : 1; } return r; }
    if (op === 'shot' && !this.old && this.mine && (m.rect as number[])[2]! > 200) { this.seen++; return this.eye(m.rect as number[], m.half === true); } if (op === 'shot' && !this.old && this.mine && this.over) return this.spot(m.rect as number[]); if (op === 'shot' || !this.mine) return super.ask(op, m); const w = this.front!;
    if (op === 'list') return { hwnd: w.hwnd, app: w.app, title: w.title, items: this.items().map((i) => this.told(i)) };
    if (op === 'facts') return { facts: await Promise.all((m.steps as Msg[]).map((step) => this.ask('fact', { step }))) };
    if (op === 'fact') { const s = m.step as Msg, p = s.do === 'drag' ? s.from : [s.x, s.y], i = s.id !== undefined ? this.items().find((k) => k[0] === s.id) : s.x !== undefined || s.do === 'drag' ? this.hit(p[0], p[1]) : undefined; return s.id !== undefined && !i ? { err: 'gone' } : { app: w.app, title: w.title, class: w.class, hwnd: w.hwnd, path: w.path, pkg: w.pkg, item: ((k) => (k ? this.told(k) : null))(i ?? this.focusItem()), doc: null, fields: [], free: true, ...(s.do === 'drag' ? { same: true } : {}) }; }
    return super.ask(op, m);
  }
  /** What the screen shows of the sheet, and grey around it. */
  private eye([x, y, w, h]: number[], half: boolean): Msg { const k = half ? 2 : 1, W = Math.floor(w! / k), H = Math.floor(h! / k), d = new Uint8Array(W * H * 3).fill(238); for (let v = 0; v < H; v++) for (let u = 0; u < W; u++) { const [a, b] = this.pt2(x! + u * k + k / 2, y! + v * k + k / 2); if (a >= 0 && b >= 0 && a < this.pic.w && b < this.pic.h) { const i = (Math.floor(b) * this.pic.w + Math.floor(a)) * 3; d.set(this.pic.data.subarray(i, i + 3), (v * W + u) * 3); } } return { jpeg: jpeg({ w: W, h: H, data: d }).toString('base64'), w: W, h: H, rect: [x, y, w, h], mode: 'fake' }; }
  /** From near also a small spot can be looked at: the two colours of the toolbar, the sheet, and the window for colours with its bar. */
  private spot(q: number[]): Msg {
    const x = q[0]! + q[2]! / 2, y = q[1]! + q[3]! / 2, s = this.scale, flat = (c: number[]): Msg => { const data = new Uint8Array(q[2]! * q[3]! * 3); for (let i = 0; i < data.length; i++) data[i] = c[i % 3]!; return { jpeg: jpeg({ w: q[2]!, h: q[3]!, data }).toString('base64'), w: q[2]!, h: q[3]!, rect: q, mode: 'fake' }; };
    if (this.box) { const a = (x - this.room[0] / 2) / s, b = (y - this.room[1] / 2) / s - 12; return flat(Math.abs(a + 18) < 12 && Math.abs(b + 129) < 12 ? num(this.focused === 'code' ? `#${this.field.replace(/^#/, '')}` : this.code) : [20, 230, 20]); }
    const i = this.hit(x, y), k = /^Color (\d)/.exec(i?.[2] ?? ''); return k ? flat(num(this.colors[+k[1]! - 1]!)) : this.eye(q, false);
  }
  private focusItem(): Item | undefined { const f = this.focused; return this.items().find((i) => (f === 'file' ? i[1] === 'edit' : f === 'text' ? i[2] === 'Text edit box' : f === 'size' ? (this.old ? i[2] === 'RichEdit Control' && i[9] === 15 && i[8] === 26 : i[2] === 'Font size') : f === 'font' ? i[2] === (this.old ? 'RichEdit Control' : this.menu ? this.family : 'Font family') : false)); }
  override async do(steps: Msg[], m?: Msg): Promise<Msg> {
    void m; for (const s of steps) {
      if (s.do === 'open' || s.do === 'front' || s.do === 'win' || !this.mine) { const r = await super.do([s]); if (r.fail) return r; continue; } await new Promise((r) => setImmediate(r)); if (this.stopped) return { fail: { err: 'stopped' } }; if (this.paused) return { fail: { err: 'paused' } };
      if (++this.n === this.moveOwnerAt) { this.touch(); this.scrolled = Math.max(0, Math.min(this.over, this.scrolled + this.jolt)); setTimeout(() => { this.paused = false; }, 30); return { fail: { err: 'paused', clean: true } }; } this.log.push(`${s.do} ${s.keys ?? s.text ?? (s.from ? `${s.from}>${s.to}` : `${s.x},${s.y}`)}`);
      if (s.do === 'wheel') { this.scrolled = Math.max(0, Math.min(this.over, this.scrolled - (s.dy / 120) * this.notch)); this.gen++; } else if (s.do === 'key') this.key(s.keys); else if (s.do === 'type') this.type(s.text); else if (s.do === 'set') { const i = this.items().find((k) => k[0] === s.id)!; if (/^Width/.test(i[2])) this.width = s.text; else if (/^Height/.test(i[2])) this.height = s.text; } else if (s.do === 'drag') this.drag(s.from, s.to); else if (s.do === 'click') this.click(s.x, s.y, s.count);
    }
    return { ok: true };
  }
  private snap(): void { this.undo.push({ ...this.pic, data: this.pic.data.slice() }); if (this.undo.length > 4) this.undo.shift(); }
  private title(): void { this.wins.find((w) => w.hwnd === this.main)!.title = `${this.file ? this.file.split(/[\\/]/).pop() : 'Untitled'} - Paint`; }
  private dialog(b: 'Open' | 'Save As'): void { this.box = b; this.field = ''; this.focused = 'file'; const w = this.wins.find((x) => x.hwnd === this.main)!; this.other = this.win('mspaint.exe', b, [], { class: '#32770', path: w.path!, pkg: w.pkg! }).hwnd; }
  private shut(): void { this.wins = this.wins.filter((w) => w.hwnd !== this.other); this.box = ''; this.focused = ''; }
  private key(k: string): void {
    if (this.unread(k)) return;
    if (k === 'ctrl+o') return this.dialog('Open'); if (k === 'f12') { this.end(); return this.dialog('Save As'); } if (k === 'ctrl+s') { this.end(); fs.writeFileSync(this.file, writePng(this.pic)); return; } if (k === 'ctrl+e') { this.end(); this.box = 'props'; this.other = 0; this.width = String(this.pic.w); this.height = String(this.pic.h); return; }
    if (/^ctrl\+page/.test(k)) { const l = this.old ? [25, 50, 100, 200] : [25, 30, 40, 50, 60, 70, 80, 90, 100, 200], i = l.indexOf(this.zoom); this.zoom = l[Math.max(0, Math.min(l.length - 1, i + (k.endsWith('up') ? 1 : -1)))]!; this.scrolled = this.over / 2; return; }
    if (k === 'ctrl+z') { const u = this.undo.pop(); if (u) this.pic = u; return; } if (k === 'esc') { this.menu = ''; this.poly = undefined; return; }
    if (k === 'ctrl+a') { if (this.focused === 'file') this.field = ''; if (this.focused === 'size') this.sizeText = ''; if (this.focused === 'font') this.size = ''; return; }
    if (this.menu === 'fonts' && k.length === 1) { const l = ['Calibri', 'Impact', 'Ink Free', 'Segoe UI'].filter((f) => f[0]!.toLowerCase() === k); if (l.length) this.family = l[(l.indexOf(this.family) + 1) % l.length]!; return; }
    if (this.focused === 'size' && /^\d$/.test(k)) { this.sizeText += k; return; }
    if (k === 'enter' || k === 'tab') { if (this.focused === 'size' && this.sizeText && this.typedSizes) this.pt = +this.sizeText; if (this.focused === 'font' && this.old && this.size) this.family = this.size; this.sizeText = this.size = this.menu = ''; }
  }
  /** The windows for size and colour in the new Paint: by place, from the middle of the window. */
  private unread(k: string): boolean { if (this.old || (this.box !== 'props' && this.box !== 'colour')) return false; if (k === 'ctrl+a') this.field = ''; if (k === 'enter') this.tapBlind(...this.okOf()); if (k === 'esc') { this.box = ''; this.focused = ''; } return true; }
  /** Enter is the same as OK in both windows (looked at in the real one, 28 Dec 2026). */
  private okOf(): [number, number] { const s = this.scale, [a, b] = this.box === 'props' ? [-126, 274] : [-157, 284]; return [this.room[0] / 2 + a! * s, this.room[1] / 2 + (b! + 12) * s]; }
  private tapBlind(x: number, y: number): void {
    const s = this.scale, a = (x - this.room[0] / 2) / s, b = (y - this.room[1] / 2) / s - 12, near = (p: number, q: number, w: number): boolean => Math.abs(a - p) < w && Math.abs(b - q) < 15; const keep = (): void => { if (this.focused === 'w') this.width = this.field; if (this.focused === 'h') this.height = this.field; if (this.focused === 'code') this.code = `#${this.field.replace(/^#/, '')}`; }; keep();
    if (this.box === 'props') { if (near(-163, 191, 80)) { this.focused = 'w'; this.field = this.width; } else if (near(35, 191, 80)) { this.focused = 'h'; this.field = this.height; } else if (near(-126, 274, 120)) { this.resize(+this.width, +this.height); this.box = ''; this.focused = ''; } else this.spoiled.push(`pressed beside everything in the size window at ${a},${b}`); return; }
    if (near(118, -241, 58)) { this.focused = 'code'; this.field = this.colors[this.slot]!; } else if (near(-157, 284, 150)) { this.colors[this.slot] = this.code.toLowerCase(); this.box = ''; this.focused = ''; } else this.spoiled.push(`pressed beside everything in the colour window at ${a},${b}`);
  }
  private type(t: string): void { if (['w', 'h', 'code'].includes(this.focused)) this.field += t; else if (this.focused === 'file') this.field += t; else if (this.focused === 'size') this.sizeText += t; else if (this.focused === 'font') this.size += t; else if (this.focused === 'text' && this.text) this.text.s += t; else this.spoiled.push(`typed ${t} into nothing`); }
  private click(x: number, y: number, count = 1): void {
    this.clicks++; if (!this.old && (this.box === 'props' || this.box === 'colour')) return this.tapBlind(x, y); const i = this.hit(x, y), n = i?.[2] ?? ''; if (this.menu) { const was = this.menu; this.menu = ''; if (n === 'No outline') this.outline = false; else if (/^Solid (color|fill)$/.test(n) && was === 'fill') this.solid = true; else if (was === 'sizes' && i?.[1] === 'item') this.pt = +n; else if (was === 'fonts' && i?.[1] === 'item') this.family = n; return; }
    if (this.box) { if (n === 'File name:') this.focused = 'file'; else if (n === 'OK') { this.resize(+this.width, +this.height); this.box = ''; } else if (n === 'Cancel') this.shut(); else if ((n === 'Open' || n === 'Save') && i![8] > 60) { const b = this.box; this.shut(); this.file = this.field; if (b === 'Open') { this.loaded.push(this.field); this.pic = readPng(fs.readFileSync(this.field)); this.undo = []; } else { if (fs.existsSync(this.field)) this.spoiled.push('replaced ' + this.field); fs.writeFileSync(this.field, writePng(this.pic)); } this.title(); } return; }
    if (i && i[1] !== 'group' && i[1] !== 'pane') {
      if (n === 'Edit colors') { this.mixes++; this.end(); this.box = 'colour'; this.focused = ''; this.code = this.colors[this.slot]!; return; } if (n === 'Text edit box') { this.focused = 'text'; return; } if (/^Color ?\d/.test(n)) { this.slot = +n.replace(/^Color ?(\d).*/, '$1') - 1; return; } if (n === 'Font family' || (n === 'RichEdit Control' && i[8] > 60)) { this.focused = 'font'; this.size = ''; if (!this.old) this.menu = 'fonts'; return; } if (n === 'Font size' || n === 'RichEdit Control') { this.focused = 'size'; if (x > i[6] + i[8] - 24 && !this.old) this.menu = 'sizes'; return; }
      this.end(); if (/outline$/i.test(n)) this.menu = 'outline'; else if (n === 'Shape fill' || (n === 'Fill' && this.old)) this.menu = 'fill'; else if (TOOLS.includes(n)) { if (n === 'Color picker') this.before = this.tool; this.tool = n; } return;
    }
    if (this.poly && this.grip(x, y)) return;
    if (this.poly) { if (!this.inside(x, y)) { this.spoiled.push(`a corner beside the sheet at ${x},${y}`); this.end(); return; } const p = this.pt2(x, y), f = this.poly[0]!; if (Math.hypot(p[0] - f[0], p[1] - f[1]) < 6 || count === 2) { if (count === 2) this.poly.push(p); this.fill(this.poly); this.poly = undefined; return; } this.poly.push(p); return; }
    if (this.text) { this.end(); return; } if (this.tool === 'Color picker' && this.inside(x, y)) { const [a, b] = this.pt2(x, y), o = (Math.floor(b) * this.pic.w + Math.floor(a)) * 3; this.colors[this.slot] = '#' + [0, 1, 2].map((k) => this.pic.data[o + k]!.toString(16).padStart(2, '0')).join(''); this.tool = this.before; }
  }
  /** What is still open becomes part of the picture. */
  private end(): void {
    if (this.poly) { this.fill(this.poly); this.poly = undefined; } const t = this.text; if (!t) return; this.text = undefined; this.focused = ''; if (!t.s) return; this.snap(); const em = this.pt / 0.75, cap = em * 0.79, step = cap * 0.62; let x = t.x + 6; for (const c of t.s) { if (c !== ' ') block(this.pic, this.colors[0]!, Math.round(x), Math.round(t.y + em * 0.24 + 3), Math.round(step * 0.86), Math.round(cap)); x += step; if (x > t.x + t.w - step) this.spoiled.push(`"${t.s}" does not fit its box`); }
  }
  private drag(f: P, t: P): void {
    this.end(); const a = this.pt2(...f), b = this.pt2(...t); if (this.handle(...f)) { this.spoiled.push(`pulled a handle of the sheet at ${f}`); this.resize(Math.max(1, Math.round(this.pic.w + (f[0] - t[0]) / this.z)), this.pic.h); return; } if (!this.inside(...f)) return; // the older one never drew from there, the newest does not either
    const x = Math.min(a[0], b[0]), y = Math.min(a[1], b[1]), w = Math.abs(a[0] - b[0]), h = Math.abs(a[1] - b[1]); if (this.tool === 'Text') { this.text = { x, y, w, h, s: '' }; this.focused = 'text'; return; } if (this.tool === 'Polygon') { this.poly = [a, b]; return; }
    if (this.lose && --this.lose === 0) return; if (this.tool === 'Rectangle') this.fill([[x, y], [x + w, y], [x + w, y + h], [x, y + h]]); else if (this.tool === 'Oval') this.fill(Array.from({ length: 90 }, (_, i): P => [x + w / 2 + (Math.cos((i * Math.PI) / 45) * w) / 2, y + h / 2 + (Math.sin((i * Math.PI) / 45) * h) / 2])); else this.spoiled.push(`a stroke with ${this.tool}`);
  }
  private fill(p: P[]): void {
    this.snap(); const c = num(this.solid ? this.colors[1]! : '#ff00ff'); for (let y = 0; y < this.pic.h; y++) { const xs: number[] = []; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [ax, ay] = p[i]!, [bx, by] = p[j]!, m = y + 0.5; if (ay > m !== by > m) xs.push(((bx - ax) * (m - ay)) / (by - ay) + ax); } xs.sort((q, r) => q - r); for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.round(xs[k]!)); x < Math.min(this.pic.w, Math.round(xs[k + 1]!)); x++) this.pic.data.set(c, (y * this.pic.w + x) * 3); }
    if (this.outline) this.spoiled.push('drew a line around a shape');
  }
  private resize(w: number, h: number): void { this.snap(); const n: Pixels = { w, h, data: new Uint8Array(w * h * 3).fill(255) }; for (let y = 0; y < Math.min(h, this.pic.h); y++) n.data.set(this.pic.data.subarray(y * this.pic.w * 3, (y * this.pic.w + Math.min(w, this.pic.w)) * 3), y * w * 3); this.pic = n; }
}
