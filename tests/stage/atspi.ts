/**
 * Real desktop programs on the stage, read over the accessibility bus of Linux (AT-SPI) and worked with real clicks and keys. TESTS ONLY.
 * A program stands in for one the owner has on Windows: Jarvis is told the Windows name, so that its rules for that kind of program apply; the log and the film say which program it really is.
 *
 * What differs from UI Automation, the way of Windows:
 * - A press is a real click with the mouse here. The helper on Windows presses through UI Automation first, without moving the pointer. A value is typed here, never set.
 * - There is no word like AutomationId that Office gives its controls. Where Jarvis goes by those (NameBox, FormulaBar, FontSize, Bold), the name the control really has is translated in AIDS below.
 * - LibreOffice does not tell what stands in the boxes of its tool bar (font, size, name of the cell). The size is asked of the letters at the cursor and the cell of the sheet; while something is typed there, it is what was typed.
 * - KolourPaint gives its colours no names, Windows Paint does: a colour is named after the pixel in the middle of its field.
 * - The window for saving is the one of Linux. Its words are given as Windows writes them: "Name:" is "File name:", Replace and Cancel in the question about a file that exists are Yes and No.
 * - A program tells of a change by itself on Windows; here the window is read again. Speeds of reading and pressing are therefore those of Linux.
 */
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';
import { closeOfficeLink, HostLink, setOfficeLink } from '../../server/office/link.ts';
import { WindowsHost } from '../../server/tools/os/os.ts';
import type { Ctl } from './chrome.ts';
import type { Program } from './hands.ts';
import { nap, type Screen, type XWin } from './screen.ts';

export const PYTHON = '/usr/bin/python3.12'; // the one the reading library of Ubuntu 24.04 belongs to
/** The program that really runs, and what it stands for. */
type Kind = { /** as the Start menu of Windows calls it */ start: string; real: string; app: string; path: string; class: string; pkg?: string; /** its windows, by the class X11 has */ x: RegExp; cmd: string[]; /** the ends of its titles, as Windows would have them */ title: [RegExp, string][]; /** kinds of files it opens */ files?: RegExp; /** keys that are others in the real program */ keys?: Record<string, string> };
const OFFICE = ['--norestore', '--nologo'], ROOT = 'C:\\Program Files\\Microsoft Office\\root\\Office16\\';
export const KINDS: Kind[] = [
  { start: 'Notepad', real: 'Mousepad', app: 'notepad.exe', path: 'C:\\Program Files\\WindowsApps\\Notepad\\Notepad.exe', class: 'Notepad', x: /^mousepad$/i, cmd: ['mousepad'], title: [[/^(\*?)Untitled \d+ - Mousepad$/, '$1Untitled - Notepad'], [/ - Mousepad$/, ' - Notepad']], files: /\.(txt|md|csv)$/i },
  { start: 'File Explorer', real: 'Thunar', app: 'explorer.exe', path: 'C:\\Windows\\explorer.exe', class: 'CabinetWClass', x: /^thunar$/i, cmd: ['thunar'], title: [[/ - Thunar$/, ' - File Explorer']], keys: { 'ctrl+shift+n': 'ctrl+shift+n' } },
  { start: 'Word', real: 'LibreOffice Writer', app: 'winword.exe', path: ROOT + 'WINWORD.EXE', class: 'OpusApp', x: /^libreoffice-writer$/i, cmd: ['soffice', ...OFFICE, '--writer'], title: [[/^Untitled (\d+) — LibreOffice Writer$/, 'Document$1 - Word'], [/ — LibreOffice Writer$/, ' - Word']], files: /\.(docx?|odt|rtf)$/i, keys: { f12: 'ctrl+shift+s' } },
  { start: 'Excel', real: 'LibreOffice Calc', app: 'excel.exe', path: ROOT + 'EXCEL.EXE', class: 'XLMAIN', x: /^libreoffice-calc$/i, cmd: ['soffice', ...OFFICE, '--calc'], title: [[/^Untitled (\d+) — LibreOffice Calc$/, 'Book$1 - Excel'], [/ — LibreOffice Calc$/, ' - Excel']], files: /\.(xlsx?|ods)$/i, keys: { f12: 'ctrl+shift+s', 'alt+f1': 'alt+i c ~Chart_Type alt+f !Chart_Type esc esc' /* Excel draws a chart at once; here a window asks for its kind first and gets "Finish" */ } },
  { start: 'PowerPoint', real: 'LibreOffice Impress', app: 'powerpnt.exe', path: ROOT + 'POWERPNT.EXE', class: 'PPTFrameClass', x: /^libreoffice-impress$/i, cmd: ['soffice', ...OFFICE, '--impress'], title: [[/^Presenting: Untitled (\d+).*$/, 'PowerPoint Slide Show - Presentation$1'], [/^Presenting: (.*)$/, 'PowerPoint Slide Show - $1'], [/^Untitled (\d+) — LibreOffice Impress$/, 'Presentation$1 - PowerPoint'], [/ — LibreOffice Impress$/, ' - PowerPoint']], files: /\.(pptx?|odp)$/i, keys: { f12: 'ctrl+shift+s' } },
  { start: 'Paint', real: 'KolourPaint', app: 'mspaint.exe', path: 'C:\\Program Files\\WindowsApps\\Paint\\mspaint.exe', pkg: 'Microsoft.Paint_8wekyb3d8bbwe', class: 'MSPaintApp', x: /^kolourpaint$/i, cmd: ['kolourpaint'], title: [[/^Untitled *(?:\[modified\]|\*)? *— KolourPaint$/, 'Untitled - Paint'], [/^(.*?)(?: \[modified\]| \*)? *— KolourPaint$/, '$1 - Paint']], files: /\.(png|jpe?g|gif|webp|bmp)$/i, keys: { f12: 'ctrl+shift+s' } },
  { start: 'Calculator', real: 'galculator', app: 'CalculatorApp.exe', path: 'C:\\Program Files\\WindowsApps\\Microsoft.WindowsCalculator_11\\CalculatorApp.exe', pkg: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe', class: 'ApplicationFrameWindow', x: /^galculator$/i, cmd: ['galculator'], title: [[/^galculator$/, 'Calculator']] },
];
/** The names Office has for its controls beside the shown ones. */
const AIDS: Record<string, Record<string, string>> = { 'winword.exe': { 'Font Size': 'FontSize', Bold: 'Bold', Italic: 'Italic', Underline: 'Underline' }, 'excel.exe': { 'Font Size': 'FontSize', Bold: 'Bold', Italic: 'Italic', Underline: 'Underline', 'Name Box': 'NameBox', 'Formula Bar': 'FormulaBar' }, 'powerpnt.exe': { 'Font Size': 'FontSize', Bold: 'Bold', Italic: 'Italic', Underline: 'Underline', 'New Slide': 'SlideNewGallery', 'Duplicate Slide': 'DuplicateSelectedSlides' } };
/** Tools that Paint calls by another name. */
const CALLED: Record<string, Record<string, string>> = { 'mspaint.exe': { 'Flood Fill': 'Fill', Ellipse: 'Oval' } };
/** The colours of Paint by their names there. */
const COLOURS: [string, number, number, number][] = [['Black', 0, 0, 0], ['Gray', 128, 128, 128], ['Light gray', 192, 192, 192], ['White', 255, 255, 255], ['Red', 255, 0, 0], ['Dark red', 128, 0, 0], ['Orange', 255, 128, 0], ['Brown', 128, 64, 0], ['Yellow', 255, 255, 0], ['Olive', 128, 128, 0], ['Light yellow', 255, 255, 128], ['Green', 0, 255, 0], ['Dark green', 0, 128, 0], ['Light green', 128, 255, 128], ['Turquoise', 0, 255, 255], ['Teal', 0, 128, 128], ['Blue', 0, 0, 255], ['Dark blue', 0, 0, 128], ['Light blue', 128, 128, 255], ['Purple', 255, 0, 255], ['Dark purple', 128, 0, 128], ['Pink', 255, 128, 128]];
type Raw = { looks?: [number, boolean][]; ctls: Ctl[]; found: boolean; pops?: number; letters?: Record<string, string>; cell?: { name: string; formula: string } };

/** A presentation as the judge sees it: the slide in front (or on the show), and the ground of every slide. */
export type Deck = { at: number; of: number; show: boolean; ground: string; items: { name: string; text: string }[]; grounds: string[] };
export class Desk {
  readonly programs: Program[]; private x: Screen; private env: NodeJS.ProcessEnv; private reader?: ChildProcess; private eyes?: ChildProcess; private seeing: Promise<Deck | undefined> = Promise.resolve(undefined); private pipe = `jarvis-stage-${process.pid}`; private waits = new Map<number, (r: Raw | undefined) => void>(); private n = 0; private home: { real: string; win: string }; private of = new Map<number, Kind>(); private paints = new Map<string, string>(); /** what was typed into a box that does not tell its words, until Enter */ private wrote?: { id: number; text: string };
  /** ms each reading took, for the log */ readonly took: number[] = [];
  private constructor(x: Screen, env: NodeJS.ProcessEnv, home: { real: string; win: string }) { this.x = x; this.env = env; this.home = home; this.programs = KINDS.map((k) => ({ start: k.start, real: k.real, app: k.app, path: k.path, class: k.class, ...(k.pkg ? { pkg: k.pkg } : {}), kind: 'desk' as const, desk: this, owns: (w: XWin) => this.kind(w) === k, title: (t: string) => k.title.reduce((s, [a, b]) => (a.test(s) ? s.replace(a, b) : s), t), launch: async () => { this.start(k); }, ...(k.keys ? { keys: k.keys } : {}) })); }
  /** Which real program stands for which one of Windows, for the log. */
  static readonly stands: Record<string, string> = Object.fromEntries(KINDS.map((k) => [k.start, `${k.real} on Linux`]));
  /** What this machine lacks for it. */
  static missing(): string[] { const has = (f: string): boolean => (process.env.PATH ?? '').split(':').some((d) => fs.existsSync(path.join(d, f))); return [...['mousepad', 'thunar', 'soffice', 'kolourpaint', 'galculator', 'dbus-daemon', 'unshare', 'xclip'].filter((f) => !has(f)), ...(fs.existsSync(PYTHON) ? [] : ['python3.12']), ...(fs.existsSync('/usr/libexec/at-spi-bus-launcher') ? [] : ['at-spi2-core']), ...(fs.existsSync('/usr/lib/x86_64-linux-gnu/girepository-1.0/Atspi-2.0.typelib') ? [] : ['gir1.2-atspi-2.0'])]; }

  /** A session of its own for the programs: message bus, accessibility bus, home folder. Nothing of this machine's own settings is read or changed. */
  static async open(x: Screen, dir: string, home: { real: string; win: string }): Promise<Desk> {
    const run = path.join(dir, 'session'), bus = `unix:path=${path.join(run, 'bus')}`; fs.mkdirSync(run, { recursive: true, mode: 0o700 }); settings(home.real);
    const env: NodeJS.ProcessEnv = { HOME: home.real, XDG_RUNTIME_DIR: run, XDG_CONFIG_HOME: path.join(home.real, '.config'), XDG_CACHE_HOME: path.join(run, 'cache'), XDG_DATA_HOME: path.join(run, 'data'), DBUS_SESSION_BUS_ADDRESS: bus, LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8', GTK_MODULES: 'gail:atk-bridge', NO_AT_BRIDGE: '0', QT_ACCESSIBILITY: '1', QT_LINUX_ACCESSIBILITY_ALWAYS_ON: '1', SAL_USE_VCLPLUGIN: 'gtk3', GDK_BACKEND: 'x11' };
    const d = new Desk(x, env, home); d.run('dbus-daemon', ['--session', '--nofork', `--address=${bus}`]); for (let i = 0; !fs.existsSync(path.join(run, 'bus')); i++) { if (i > 100) throw new Error('The message bus of the desktop programs did not start.'); await nap(50); }
    d.run('/usr/libexec/at-spi-bus-launcher', ['--launch-immediately', '--a11y=1']); await nap(400); const pipe = d.pipe; d.run('soffice', [...OFFICE, '--nodefault', '--quickstart', `--accept=pipe,name=${pipe};urp;`]); // Office is slow to start for the first time: it waits without a window, as Windows keeps it ready
    // The direct way into Office (server/office): a stand-in that speaks the words of host.ps1 to LibreOffice. OFFICE_KEYS=1 leaves it out, to compare with the keys.
    if (!process.env.OFFICE_KEYS) setOfficeLink(new HostLink(new WindowsHost(['unshare', [...AS, PYTHON, path.join(import.meta.dirname, 'office-uno.py'), pipe, home.real, home.win]])));
    const p = d.reader = spawn('unshare', [...AS, PYTHON, path.join(import.meta.dirname, 'atspi.py')], { env: { ...x.env, ...env }, stdio: ['pipe', 'pipe', 'ignore'] }); p.on('error', () => {}); p.stdin!.on('error', () => {}); readline.createInterface({ input: p.stdout! }).on('line', (l) => { const r = JSON.parse(l) as { n: number; ok?: Raw; ms: number }; d.took.push(r.ms); d.waits.get(r.n)?.(r.ok); d.waits.delete(r.n); }); p.on('exit', () => { for (const f of d.waits.values()) f(undefined); d.waits.clear(); });
    if (!(await d.ask({ pid: 0, title: '', rect: [0, 0, 0, 0] }, 15_000))) throw new Error('The reader of the desktop programs did not start.'); return d;
  }
  /** The programs do not run as root in their own eyes: they warn about that in a red bar no owner has. */
  private run(cmd: string, args: string[]): void { this.x.run('unshare', [...AS, cmd, ...args], this.env); }
  private start(k: Kind, file?: string): void { this.run(k.cmd[0]!, [...k.cmd.slice(1), ...(file ? [file] : k.cmd[0] === 'thunar' ? [this.home.real] : [])]); }
  /** A place as Windows writes it, as the one it really is; undefined: not in the owner's home. */
  real(p: string): string | undefined { const h = this.home; if (p === h.win || /^[\\/]/.test(p.slice(h.win.length)) && p.toLowerCase().startsWith(h.win.toLowerCase())) p = h.real + p.slice(h.win.length).replaceAll('\\', '/'); const r = path.resolve(p); return r === h.real || r.startsWith(h.real + path.sep) ? r : undefined; }
  windows(s: string): string { return s.replaceAll(this.home.real, this.home.win).replace(/^C:\\Users\\Sam\/.*$/, (p) => p.replaceAll('/', '\\').replace(/\\$/, '')); }
  /** What is typed: a place is written as this machine knows it. */
  linux(s: string): string { return s.startsWith(this.home.win) ? this.home.real + s.slice(this.home.win.length).replaceAll('\\', '/') : s; }
  /** May this file or folder be opened? As `judge` in routes.rs: a paper or a folder with a ticket, anything else always with a yes. */
  place(t: string): { must?: string } | undefined { if (!/^[a-z]:[\\/][^:*?"<>|]+$/i.test(t)) return undefined; const f = this.real(t), dir = !!f && /[\\/]$/.test(t) && fs.existsSync(f) && fs.statSync(f).isDirectory(); return PAPERS.test(t) || dir ? {} : { must: 'may start a program' }; }
  /** Shows a file or folder in the program for it. false: there is none. */
  shows(f: string): boolean { const dir = fs.existsSync(f) && fs.statSync(f).isDirectory(), k = dir ? KINDS.find((k) => k.start === 'File Explorer')! : KINDS.find((k) => k.files?.test(f)); if (k) this.start(k, f); return !!k; }
  /** Opens a file or folder of the owner in the program for it. */
  opens(p: string): void { if (!this.shows(this.real(p)!)) throw new Error('no program for it'); }

  private kind(w: XWin): Kind | undefined { const k = KINDS.find((k) => k.x.test(w.class)) ?? (w.of ? this.of.get(w.of) : undefined) ?? [...this.of].find(([id]) => id === w.id)?.[1]; if (k) this.of.set(w.id, k); return k ?? (/^soffice$|^libreoffice/i.test(w.class) ? this.last : undefined); }
  private last?: Kind; private titles = new Map<number, string>(); private lists = new Map<number, Ctl[]>();
  private ask(m: object, ms = 6000): Promise<Raw | undefined> { return new Promise((ok) => { const n = ++this.n, t = setTimeout(() => { this.waits.delete(n); ok(undefined); }, ms); this.waits.set(n, (r) => { clearTimeout(t); ok(r); }); this.reader!.stdin!.write(JSON.stringify({ ...m, n }) + '\n'); }); }
  /** Everything in one window, in the words of Windows. */
  async read(w: XWin, deep = false): Promise<{ ctls: Ctl[]; title?: string; class?: string; /** size and boldness of the first lines of a letter, for the judge */ looks?: [number, boolean][] }> {
    // GTK looks at a name for a moment before Save can be pressed; on Windows it always can. So the window is read again until it can.
    for (const end = Date.now() + 600; ; await new Promise((ok) => setTimeout(ok, 25))) { const r = await this.once(w, deep); if (r.title !== 'Save as' || Date.now() > end || !r.ctls.some((c) => c.name === 'File name:' && c.full) || !r.ctls.some((c) => c.role === 'button' && c.name === 'Save' && !c.enabled)) return r; }
  }
  /** One control of the last reading as it is now. undefined: it is gone or another one now, so the whole window has to be read. */
  async again(w: XWin, c: Ctl): Promise<Ctl | undefined> {
    const n = (await this.ask({ pid: w.pid, one: c.id }, 1500)) as unknown as (Ctl & { cell?: boolean }) | undefined; if (!n || n.id !== c.id || n.off) return undefined; const own = n.aid === 'letters', full = own ? (this.wrote?.id === c.id ? this.wrote.text : c.full) : n.full.includes(this.home.real) ? this.windows(n.full) : n.full;
    return { ...c, full, value: own || full !== n.full || n.cell ? full.replace(/\s+/g, ' ').slice(0, 200) : n.value, ...(own ? {} : { state: n.state }), focus: this.wrote ? this.wrote.id === c.id : n.focus, ...(n.cell ? {} : { enabled: n.enabled, box: n.box }) };
  }
  /** Has nothing changed since the last reading, as far as the program itself tells? The real helper keeps its list in the same way until Windows tells it of a change. */
  async still(w: XWin): Promise<boolean> { return this.wroteThen === this.wrote && (await this.ask({ pid: w.pid, still: true }, 500) as unknown) === true; }
  private wroteThen?: object;
  /** The cell of the sheet that has the cursor now. undefined: none, or something else is written in. */
  async cell(w: XWin): Promise<Ctl | undefined> { return this.wrote || w.of ? undefined : ((await this.ask({ pid: w.pid, cursor: true }, 1500)) as unknown as Ctl | undefined); }
  /** The box that is being written in, when LibreOffice does not tell it. */
  get writing(): number | undefined { return this.wrote?.id; }
  private async once(w: XWin, deep: boolean): Promise<{ ctls: Ctl[]; title?: string; class?: string; looks?: [number, boolean][] }> {
    const k = this.kind(w); if (!k) return { ctls: [] }; this.last = k; this.wroteThen = this.wrote; if (!w.of) this.titles.set(w.id, w.title); const office = k.cmd[0] === 'soffice', r = await this.ask({ pid: w.pid, title: w.title, rect: w.rect, deep }), l = r?.ctls ?? []; let title: string | undefined, cls: string | undefined; if (!r) return { ctls: [] };
    const aids = AIDS[k.app] ?? {}, called = CALLED[k.app] ?? {}, size = Number(/[\d.]+/.exec(r.letters?.size ?? '')?.[0] ?? NaN);
    const fields = l.filter((c) => c.aid === 'paint'); if (fields.length) await this.palette(fields);
    for (const c of l) {
      if (c.aid === 'letters') { const v = this.wrote?.id === c.id ? this.wrote.text : c.name === 'Font Size' && size ? String(size) : c.name === 'Font Name' ? r.letters?.['family-name'] ?? '' : c.name === 'Name Box' ? r.cell?.name ?? '' : c.name === 'Formula Bar' ? r.cell?.formula ?? '' : ''; c.full = c.value = v; c.aid = ''; if (c.name === 'Formula Bar') { c.role = 'edit'; c.expand = false; c.state = ''; } }
      if (called[c.name]) c.name = called[c.name]!; if (aids[c.name]) c.aid = aids[c.name]!; if (c.aid === 'paint') { c.name = this.paints.get(spot(c)) ?? ''; c.aid = ''; c.role = 'item'; } if (c.full.includes(this.home.real)) { c.full = this.windows(c.full); c.value = c.full.slice(0, 200); } if (c.name.includes(this.home.real)) c.name = this.windows(c.name);
    }
    if (k.app === 'explorer.exe' && /^(Create New Folder|Rename "|New Folder)/.test(w.title)) { // Explorer lets the name be written in the list itself; Thunar opens a small window for it
      const m = [...this.titles].findLast(([id]) => id === w.of)?.[1].replace(/ - Thunar$/, ' - File Explorer'), e = l.find((c) => c.role === 'edit'); if (e) { e.name = 'Name'; return { ctls: [...(this.lists.get(w.of!) ?? []).map((c) => ({ ...c, focus: false })), e], title: m ?? 'File Explorer', class: k.class }; }
    }
    if (this.wrote && l.some((c) => c.id === this.wrote!.id)) for (const c of l) c.focus = c.id === this.wrote.id; // the boxes of LibreOffice's tool bars do not tell that the cursor is in them
    // Here a letter and a button can both say that they have the cursor. Windows has always exactly one: the one that takes the keys, and that is the button.
    const on = l.filter((c) => c.focus); if (on.length > 1) { const keep = on.findLast((c) => c.role !== 'document') ?? on.at(-1)!; for (const c of on) c.focus = c === keep; }
    // A list or number box without a name is called after the words above or before it, as Windows does with old windows.
    for (const c of l) if ((c.role === 'combo' && c.name === c.full || (c.role === 'spinner' || c.role === 'slider') && !c.name) && c.full) { const [x, y] = c.box, near = l.filter((t) => t.role === 'text' && t.name && (Math.abs(t.box[0] - x) < 40 && y - t.box[1] > 0 && y - t.box[1] < 45 || Math.abs(t.box[1] - y) < 14 && x > t.box[0] && x - t.box[0] - t.box[2] < 60)).sort((a, z) => Math.hypot(a.box[0] - x, a.box[1] - y) - Math.hypot(z.box[0] - x, z.box[1] - y))[0]; if (near) c.name = near.name; }
    if (k.app === 'explorer.exe' && !w.of) for (const c of l) if (c.role === 'edit' && !c.name) c.name = 'Address Bar';
    if (w.of || /dialog/i.test(w.type ?? '')) { // a window that belongs to another one: a dialog
      cls = '#32770'; const field = l.find((c) => /^(edit|combo)$/.test(c.role) && /^(name|file name):?$/i.test(c.name)), over = l.some((c) => c.role === 'text' && /already exists/i.test(c.name)) && l.find((c) => c.role === 'button' && /^_?(replace|overwrite|yes)!?$/i.test(c.name));
      if (over) { title = 'Confirm Save As'; over.name = 'Yes'; for (const c of l) if (c.role === 'button' && /^(cancel|no)$/i.test(c.name)) c.name = 'No'; } else if (field) { field.name = 'File name:'; field.role = 'edit'; field.expand = false; field.state = ''; if (/save/i.test(w.title)) title = 'Save as'; else if (/open/i.test(w.title)) title = 'Open'; }
    }
    if (k.app === 'explorer.exe' && !w.of) this.lists.set(w.id, l.filter((c) => c.name));
    return { ...(r.looks ? { looks: r.looks } : {}), ctls: l.filter((c) => c.name || c.press || c.hasValue || c.role === 'pane' /* the grey around the sheet of Paint */), ...(title ? { title } : {}), ...(cls ? { class: cls } : {}) };
  }
  /** One key of Windows that is several here; ~Name waits until that window is there. */
  async chords(s: string): Promise<boolean> {
    for (const k of s.split(' ')) { if (k[0] === '~') { const t = k.slice(1).replaceAll('_', ' '); for (const end = Date.now() + 4000; !(await this.x.windows()).some((w) => w.title === t); await nap(40)) if (Date.now() > end) return false; await nap(250); } else if (k[0] === '!') { const t = k.slice(1).replaceAll('_', ' '); for (const end = Date.now() + 4000; (await this.x.windows()).some((w) => w.title === t); await nap(40)) if (Date.now() > end) return false; await nap(150); } else { if (!(await this.x.chord(k))) return false; await nap(120); } }
    return true;
  }
  /** What was put into a box that keeps its words to itself. */
  typed(c: Ctl, text: string): void { if (c.role === 'combo' || c.name === 'Formula Bar') this.wrote = { id: c.id, text }; }
  /** Keys that end the writing in such a box. */
  key(k: string): void { if (/^(enter|return|esc|escape|tab)$/i.test(k)) delete this.wrote; }
  /** The names of the colour fields, by what their middle really shows: one picture of the whole palette. */
  private async palette(l: Ctl[]): Promise<void> {
    const no = l.filter((c) => !this.paints.has(spot(c))); if (!no.length) return; const x = Math.min(...l.map((c) => c.box[0])), y = Math.min(...l.map((c) => c.box[1])), w = Math.max(...l.map((c) => c.box[0] + c.box[2])) - x, h = Math.max(...l.map((c) => c.box[1] + c.box[3])) - y;
    const px = await new Promise<Buffer>((ok) => { execFile('ffmpeg', ['-loglevel', 'error', '-f', 'x11grab', '-draw_mouse', '0', '-video_size', `${w}x${h}`, '-i', `${this.x.name}+${x},${y}`, '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-'], { env: this.x.env, encoding: 'buffer', timeout: 4000, maxBuffer: 1 << 24 }, (_, out) => { ok(out); }); }); if (px.length < w * h * 3) return;
    for (const c of no) { const [a, b] = spot(c).split(',').map(Number) as [number, number], i = ((b - y) * w + a - x) * 3, name = COLOURS.map(([n, ...p]) => [n, Math.hypot(p[0] - px[i]!, p[1] - px[i + 1]!, p[2] - px[i + 2]!)] as const).sort((a, z) => a[1] - z[1])[0]!; if (name[1] <= 40) this.paints.set(spot(c), name[0]); }
  }
  /** What stands in the presentation in front, from the deck itself (deck-look.py). Undefined: none, or it did not answer. */
  slides(w: XWin): Promise<Deck | undefined> {
    const p = this.eyes ??= ((): ChildProcess => { const q = spawn('unshare', [...AS, PYTHON, path.join(import.meta.dirname, 'deck-look.py'), this.pipe], { env: { ...this.x.env, ...this.env }, stdio: ['pipe', 'pipe', 'ignore'] }); q.on('error', () => {}); q.stdin!.on('error', () => {}); q.on('exit', () => { this.eyes = undefined; }); return q; })();
    return this.seeing = this.seeing.then(() => new Promise((done) => { let all = ''; const end = (r?: Deck): void => { clearTimeout(t); p.stdout!.off('data', on); done(r); }, on = (b: Buffer): void => { all += b.toString(); if (!all.endsWith('\n')) return; const r = JSON.parse(all) as Deck | { error: string } | null; end(r && 'items' in r ? r : undefined); }, t = setTimeout(() => { p.kill(); end(); }, 3000); p.stdout!.on('data', on); p.stdin!.write(`${w.id}\n`); }));
  }
  close(): void { this.reader?.kill(); this.eyes?.kill(); closeOfficeLink(); }
}
const spot = (c: Ctl): string => `${c.box[0] + (c.box[2] >> 1)},${c.box[1] + (c.box[3] >> 1)}`;
/** As PAPERS in routes.rs. */
const PAPERS = /\.(pdf|docx?|xlsx?|pptx?|txt|md|csv|jpe?g|png|gif|webp|mp4|mp3|wav|mkv|odt|ods|odp|epub|ics)$/i;
const AS = ['--user', '--map-user=1000', '--map-group=1000'];

/** Settings an owner has after the first day: no tips, no first questions, Word's own kind of file, lists with columns. */
function settings(home: string): void {
  const put = (f: string, t: string): void => { const p = path.join(home, '.config', f); fs.mkdirSync(path.dirname(p), { recursive: true }); if (!fs.existsSync(p)) fs.writeFileSync(p, t); };
  put('user-dirs.dirs', ['Desktop', 'Documents', 'Downloads', 'Pictures'].map((d) => `XDG_${d === 'Downloads' ? 'DOWNLOAD' : d.toUpperCase()}_DIR="$HOME/${d}"\n`).join('')); put('gtk-3.0/bookmarks', ['Documents', 'Downloads', 'Pictures'].map((d) => `file://${home}/${d}\n`).join('')); put('gtk-3.0/settings.ini', '[Settings]\ngtk-enable-animations=0\ngtk-recent-files-enabled=0\n');
  put('xfce4/xfconf/xfce-perchannel-xml/thunar.xml', `<?xml version="1.0" encoding="UTF-8"?>\n<channel name="thunar" version="1.0"><property name="last-view" type="string" value="ThunarDetailsView"/><property name="default-view" type="string" value="ThunarDetailsView"/><property name="last-window-width" type="int" value="780"/><property name="last-window-height" type="int" value="520"/><property name="last-details-view-column-widths" type="string" value="50,50,117,50,50,72,95,260,50,50,95,50,151"/></channel>\n`);
  put('kolourpaintrc', '[General Settings]\nFirst Time=false\nLast Document Size=1380,560\n\n[MainWindow][Toolbar Tool Box]\nToolButtonStyle=IconOnly\n');
  const o = (p: string, n: string, v: string): string => `<item oor:path="/org.openoffice.${p}"><prop oor:name="${n}" oor:op="fuse"><value>${v}</value></prop></item>`;
  put('libreoffice/4/user/registrymodifications.xcu', `<?xml version="1.0" encoding="UTF-8"?>\n<oor:items xmlns:oor="http://openoffice.org/2001/registry" xmlns:xs="http://www.w3.org/2001/XMLSchema" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">${o('Office.Common/Misc', 'FirstRun', 'false')}${o('Office.Common/Misc', 'ShowTipOfTheDay', 'false')}${o('Setup/Product', 'ooSetupLastVersion', '24.2')}${o('Setup/Product', 'LastTimeDonateShown', '4000000000')}${o('Setup/Product', 'LastTimeGetInvolvedShown', '4000000000')}${o('Setup/Office', 'ooSetupInstCompleted', 'true')}${o('Setup/Office', 'LastCompatibilityCheckID', 'stage')}${o('Office.Common/Save/Document', 'WarnAlienFormat', 'false')}${o("Setup/Office/Factories/org.openoffice.Setup:Factory['com.sun.star.text.TextDocument']", 'ooSetupFactoryDefaultFilter', 'MS Word 2007 XML')}${o("Setup/Office/Factories/org.openoffice.Setup:Factory['com.sun.star.sheet.SpreadsheetDocument']", 'ooSetupFactoryDefaultFilter', 'Calc MS Excel 2007 XML')}${o("Setup/Office/Factories/org.openoffice.Setup:Factory['com.sun.star.presentation.PresentationDocument']", 'ooSetupFactoryDefaultFilter', 'Impress MS PowerPoint 2007 XML')}${o('Office.Impress/Misc/NewDoc', 'AutoPilot', 'false')}${['text.TextDocument', 'sheet.SpreadsheetDocument', 'presentation.PresentationDocument'].map((d) => o(`Setup/Office/Factories/org.openoffice.Setup:Factory['com.sun.star.${d}']`, 'ooSetupFactoryWindowAttributes', '0,32,1600,814;1;0,32,1600,814;')).join('')}${o('Setup/L10N', 'ooSetupSystemLocale', 'en-GB')}</oor:items>\n`);
}
