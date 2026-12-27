/**
 * The virtual screen of the stage: Xvfb, the window manager openbox, and the ordinary X11 tools for windows, mouse and keys.
 * Every click and key goes through X11 like one of a person; nothing is put into a page by script. Linux only, TESTS ONLY.
 */
import { X11 } from './x11.ts';
import { execFile, spawn, spawnSync, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { bar, BAR, frames } from './look.ts';
import { Frame } from './picture.ts';

export const nap = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms); });
export type XWin = { id: number; pid: number; title: string; class: string; min: boolean; full: boolean; rect: [number, number, number, number]; /** the window it belongs to, for a dialog */ of?: number; /** what X11 calls its kind */ type?: string };
/** What the stage starts must be there. Said in one sentence, before anything runs. */
export function missing(): string[] { return ['Xvfb', 'openbox', 'xdotool', 'wmctrl', 'xprop', 'xsetroot', 'ffmpeg'].filter((t) => spawnSync('which', [t]).status !== 0); }

/** X11's names for the keys the helper takes by a short name. */
const KEY: Record<string, string> = { enter: 'Return', return: 'Return', esc: 'Escape', escape: 'Escape', tab: 'Tab', space: 'space', backspace: 'BackSpace', delete: 'Delete', del: 'Delete', insert: 'Insert', home: 'Home', end: 'End', pageup: 'Prior', pagedown: 'Next', left: 'Left', right: 'Right', up: 'Up', down: 'Down', plus: 'plus', minus: 'minus', comma: 'comma', period: 'period', ctrl: 'ctrl', control: 'ctrl', shift: 'shift', alt: 'alt', numpoint: 'KP_Delete', win: 'super', meta: 'super' };
export const xkey = (k: string): string | undefined => { const n = k.trim().toLowerCase(); return KEY[n] ?? (/^f([1-9]|1\d|2[0-4])$/.test(n) ? n.toUpperCase() : /^[a-z0-9]$/.test(n) ? n : { '+': 'plus', '-': 'minus', '=': 'equal', ',': 'comma', '.': 'period', '/': 'slash', '(': 'parenleft', ')': 'parenright', '&': 'ampersand', _: 'underscore', '*': 'asterisk' }[n]); };

const SYM: Record<string, number> = { enter: 0xff0d, return: 0xff0d, esc: 0xff1b, tab: 0xff09, backspace: 0xff08, delete: 0xffff, home: 0xff50, left: 0xff51, up: 0xff52, right: 0xff53, down: 0xff54, end: 0xff57, shift: 0xffe1, ctrl: 0xffe3, alt: 0xffe9, numpoint: 0xff9f };
/** X11's numbers for the keys of a chord. 0: there is no such key. */
export const syms = (keys: string): number[] => keys.split('+').map((k) => { const n = k.trim().toLowerCase(), f = /^f(\d+)$/.exec(n), c = { space: ' ', period: '.', minus: '-', comma: ',' }[n] ?? n; return SYM[n] ?? (f ? 0xffbd + +f[1]! : c.length === 1 ? c.codePointAt(0)! : 0); });
export class Screen {
  readonly name: string; readonly env: NodeJS.ProcessEnv; readonly size: readonly [number, number]; /** kept free at the right for Jarvis's own window; a maximised window stops there */ readonly side: number;
  /** the height of the taskbar, 0 without one */ low = 0;
  /** quick pictures of the screen */ frame?: Frame; private kids: ChildProcess[] = []; private busy?: Promise<XWin[]>; private front = 0;
  private constructor(name: string, size: readonly [number, number], side: number, env: NodeJS.ProcessEnv) { this.name = name; this.size = size; this.side = side; this.env = env; }

  static async open(dir: string, size: readonly [number, number] = [1600, 900], side = 440, /** rules of the window manager for real programs */ rules?: string, /** with a wallpaper and a taskbar, as for a film */ desk = false, /** a folder where the dots of the screen are kept, for quick pictures (picture.ts) */ dots?: string): Promise<Screen> {
    let n = 90; while (fs.existsSync(`/tmp/.X${n}-lock`) || fs.existsSync(`/tmp/.X11-unix/X${n}`)) n++; /* the socket stays a moment longer than the lock when a stage before it ends */ const name = `:${n}`, env: NodeJS.ProcessEnv = { ...process.env, DISPLAY: name, LC_ALL: 'C.UTF-8', LANG: 'en_GB.UTF-8' }, s = new Screen(name, size, side, env);
    s.run('Xvfb', [name, '-screen', '0', `${size[0]}x${size[1]}x24`, '-nolisten', 'tcp', '-dpi', '96', ...(dots ? ['-fbdir', dots] : [])]); for (let i = 0; !fs.existsSync(`/tmp/.X11-unix/X${n}`); i++) { if (i > 100) throw new Error('The virtual screen did not start.'); await nap(50); }
    // Jarvis's window keeps its place at the right and never takes the keyboard by itself; everything else lives to the left of it.
    const rc = path.join(dir, 'openbox.xml'); fs.writeFileSync(rc, `<?xml version="1.0" encoding="UTF-8"?><openbox_config xmlns="http://openbox.org/3.4/rc"><focus><focusNew>yes</focusNew><followMouse>no</followMouse></focus><placement><policy>Smart</policy></placement><theme><name>${desk ? 'Stage' : 'Clearlooks'}</name>${desk ? '<titleLayout>LIMC</titleLayout><font place="ActiveWindow"><name>Inter</name><size>10</size></font><font place="InactiveWindow"><name>Inter</name><size>10</size></font>' : ''}</theme><desktops><number>1</number></desktops><keyboard/><mouse><context name="Client"><mousebind button="Left" action="Press"><action name="Focus"/><action name="Raise"/></mousebind></context></mouse><applications><application class="JarvisPage"><decor>no</decor><focus>no</focus><position force="yes"><x>${size[0] - side}</x><y>0</y></position><size><width>${side}</width><height>${size[1]}</height></size><skip_taskbar>yes</skip_taskbar><layer>above</layer></application>${rules ?? ''}</applications></openbox_config>`);
    const fail = async (what: string): Promise<never> => { await s.close(); throw new Error(what); }; // nothing of a stage that did not open stays behind
    // The socket is there before the screen answers, and a window manager that comes too early ends at once without a word.
    for (let i = 0; !/dimensions/.test(await s.tool('xdpyinfo', [])) && !/_NET|WM|:/.test(await s.tool('xprop', ['-root', '_NET_SUPPORTING_WM_CHECK'])); i++) { if (i > 200) await fail('The virtual screen does not answer.'); await nap(50); }
    const share = desk ? { XDG_DATA_HOME: frames(dir) } : {}; let wm = s.run('openbox', ['--config-file', rc], share); for (let i = 0; !/window id/.test(await s.tool('xprop', ['-root', '_NET_SUPPORTING_WM_CHECK'])); i++) { if (i > 300) await fail('The window manager did not start.'); if (wm.exitCode !== null) wm = s.run('openbox', ['--config-file', rc], share); await nap(50); }
    await s.tool('xsetroot', ['-solid', '#0d2126', '-cursor_name', 'left_ptr']); if (desk) { s.low = BAR; await s.tool('hsetroot', ['-fill', path.join(import.meta.dirname, 'wallpaper.jpg')]); s.run('tint2', ['-c', bar(dir, size[0] - side)]); await nap(400); } s.line = await X11.open(name); if (dots) s.frame = new Frame(dots); return s;
  }
  /** Starts a program on this screen. It is ended with the stage. */
  run(cmd: string, args: string[], more: NodeJS.ProcessEnv = {}): ChildProcess { const p = spawn(cmd, args, { env: { ...this.env, ...more }, stdio: 'ignore', detached: false }); p.on('error', () => {}); this.kids.push(p); return p; }
  tool(cmd: string, args: string[], ms = 5000): Promise<string> { return new Promise((ok) => { execFile(cmd, args, { env: this.env, timeout: ms }, (_, out) => { ok(out ?? ''); }); }); }
  async close(): Promise<void> { this.line?.close(); this.frame?.close(); for (const p of this.kids.reverse()) if (p.exitCode === null && !p.signalCode) p.kill(); await nap(300); for (const p of this.kids) if (p.exitCode === null && !p.signalCode) p.kill('SIGKILL'); }

  /** All windows, the front one first. Asked of X11 every time; calls at the same moment share one answer. */
  windows(): Promise<XWin[]> { return (this.busy ??= this.read().finally(() => { this.busy = undefined; })); }
  /** the open line; without it every question starts a program */ private line?: X11;
  private async read(): Promise<XWin[]> {
    if (this.line && !this.line.gone) { const r = await this.line.windows(); this.front = r.front; return r.list.filter((w) => !/^DOCK$/i.test(w.type ?? '') && w.class !== 'Tint2'); }
    const [root, list] = await Promise.all([this.tool('xprop', ['-root', '-notype', '_NET_ACTIVE_WINDOW', '_NET_CLIENT_LIST_STACKING']), this.tool('wmctrl', ['-lGpx'])]);
    const ids = (line: string): number[] => [...(new RegExp(`^${line}.*$`, 'm').exec(root)?.[0] ?? '').matchAll(/0x[0-9a-f]+/g)].map((m) => Number(m[0])); this.front = ids('_NET_ACTIVE_WINDOW')[0] ?? 0; const order = ids('_NET_CLIENT_LIST_STACKING').reverse();
    const all = await Promise.all(list.split('\n').flatMap((l) => { const m = /^(0x[0-9a-f]+)\s+\S+\s+(\d+)\s+(-?\d+)\s+(-?\d+)\s+(\d+)\s+(\d+)\s+(.*)$/.exec(l); return m ? [m] : []; }).map(async (m): Promise<XWin> => {
      const [prop, geo] = await Promise.all([this.tool('xprop', ['-id', m[1]!, '-notype', '_NET_WM_STATE', 'WM_CLASS', '_NET_WM_NAME', 'WM_TRANSIENT_FOR', '_NET_WM_WINDOW_TYPE']), this.tool('xwininfo', ['-id', m[1]!])]), g = (k: string, or: string): number => Number(new RegExp(`${k}:\\s+(-?\\d+)`).exec(geo)?.[1] ?? or);
      const title = /^_NET_WM_NAME = "(.*)"$/m.exec(prop)?.[1]?.replace(/\\(["\\])/g, '$1') ?? '', cls = [...(/^WM_CLASS = (.*)$/m.exec(prop)?.[1] ?? '').matchAll(/"([^"]*)"/g)].at(-1)?.[1] ?? '', of = Number(/^WM_TRANSIENT_FOR.*?(0x[0-9a-f]+)/m.exec(prop)?.[1] ?? 0), type = /^_NET_WM_WINDOW_TYPE.*?_TYPE_(\w+)/m.exec(prop)?.[1] ?? '';
      return { id: Number(m[1]), pid: Number(m[2]), title, class: cls, min: /_NET_WM_STATE_HIDDEN/.test(prop), full: /_NET_WM_STATE_FULLSCREEN/.test(prop), rect: [g('Absolute upper-left X', m[3]!), g('Absolute upper-left Y', m[4]!), g('Width', m[5]!), g('Height', m[6]!)], ...(of ? { of } : {}), type };
    })); const at = (w: XWin): number => (w.id === this.front ? -1 : order.indexOf(w.id) < 0 ? 999 : order.indexOf(w.id));
    return all.filter((w) => w.class !== 'Tint2').sort((a, b) => at(a) - at(b));
  }
  menus(): Promise<XWin['rect'][]> { return this.line?.menus() ?? Promise.resolve([]); }
  /** The window with the keyboard, as X11 says now. 0: none. */
  async active(): Promise<number> { if (this.line && !this.line.gone) return this.line.active(); return Number(/0x[0-9a-f]+/.exec(await this.tool('xprop', ['-root', '-notype', '_NET_ACTIVE_WINDOW']))?.[0] ?? 0); }
  /** Waits until this window has the keyboard, as it has on Windows as soon as it is in front. */
  async holdsKeys(id: number): Promise<void> { for (let i = 0; i < 80 && this.line && !this.line.gone && !(await this.line.typesInto(id)); i++) await nap(10); }
  async raise(id: number): Promise<boolean> { await this.tool('xdotool', ['windowactivate', String(id)]); for (let i = 0; i < 40; i++) { if ((await this.active()) === id) return true; await nap(15); } return false; }

  async click(x: number, y: number, button: 'left' | 'middle' | 'right' = 'left', count = 1): Promise<void> { if (this.line && !this.line.gone) return this.line.click(x, y, { left: 1, middle: 2, right: 3 }[button], count); await this.tool('xdotool', ['mousemove', String(x), String(y), 'click', '--repeat', String(count), '--delay', '60', { left: '1', middle: '2', right: '3' }[button]]); }
  /** `dy` as Windows counts it: 120 for one notch, which moves a page by 100 pixels; positive is up. One notch here moves it by 120 (measured), so the page gets as many as it takes for about the same way. */
  async wheel(x: number, y: number, dy: number): Promise<void> { const n = Math.max(1, Math.round((Math.abs(dy) / 120) * (100 / 120))); await this.tool('xdotool', ['mousemove', String(x), String(y), 'click', '--repeat', String(n), '--delay', '16', dy > 0 ? '4' : '5']); }
  /** `ms`: how long the way may take, as the real helper does it. */ async drag(a: [number, number], b: [number, number], ms = 260): Promise<void> { if (this.line && !this.line.gone) return this.line.drag(a, b, ms); const mid = [Math.round((a[0] + b[0]) / 2), Math.round((a[1] + b[1]) / 2)]; await this.tool('xdotool', ['mousemove', String(a[0]), String(a[1]), 'mousedown', '1', 'sleep', '0.05', 'mousemove', String(mid[0]), String(mid[1]), 'sleep', '0.05', 'mousemove', String(b[0]), String(b[1]), 'sleep', '0.05', 'mouseup', '1']); }
  /** False: there is no such key. */
  async chord(keys: string): Promise<boolean> { const k = keys.split('+').map(xkey); if (k.some((x) => !x)) return false; await this.tool('xdotool', ['key', '--clearmodifiers', k.join('+')]); return true; }
  /** The same without starting a program for it: hundreds of keys in a row, as the real helper sends them. */
  async quick(keys: string): Promise<boolean> { const l = syms(keys); return (l.every(Boolean) && !!this.line && !this.line.gone && (await this.line.chord(l))) || this.chord(keys); }
  /** What was copied on this screen. */
  readonly clip = { read: (): Promise<string> => this.tool('xclip', ['-selection', 'clipboard', '-o']), write: (t: string): Promise<void> => new Promise((ok) => { const p = spawn('xclip', ['-selection', 'clipboard', '-i'], { env: this.env, stdio: ['pipe', 'ignore', 'ignore'] }); p.on('error', () => ok()); p.on('exit', () => ok()); p.stdin.on('error', () => {}); p.stdin.end(t); }) };
  async point(x: number, y: number): Promise<void> { if (this.line && !this.line.gone) await this.line.move(x, y); else await this.tool('xdotool', ['mousemove', String(x), String(y)]); }
  async type(text: string): Promise<void> { for (const [i, l] of text.split('\n').entries()) { if (i) await this.tool('xdotool', ['key', 'Return']); if (l && !(this.line && !this.line.gone && (await this.line.type(l)))) await this.tool('xdotool', ['type', '--clearmodifiers', '--delay', '14', '--', l], 5000 + l.length * 60); } }

  private before = new Map<number, XWin['rect']>();
  /** Puts a window somewhere, on the part of the screen that is not Jarvis's. */
  async arrange(w: XWin, what: string): Promise<boolean> {
    const id = String(w.id), hex = `0x${w.id.toString(16)}`, W = this.size[0] - this.side, H = this.size[1] - this.low, state = (s: string) => this.tool('wmctrl', ['-i', '-r', hex, '-b', s]);
    if (what === 'min') await this.tool('xdotool', ['windowminimize', id]); else if (what === 'restore') { await this.raise(w.id); const b = this.before.get(w.id); this.before.delete(w.id); if (b) await this.tool('wmctrl', ['-i', '-r', hex, '-e', `0,${b.join(',')}`]); }
    else if (what === 'close') await this.tool('wmctrl', ['-i', '-c', hex]); else if (what === 'desktop') await this.tool('wmctrl', ['-k', 'on']);
    else if (/^(max|left|right|top|bottom|topleft|topright|bottomleft|bottomright|center)$/.test(what)) {
      if (what === 'max') { await this.raise(w.id); if (!this.before.has(w.id)) this.before.set(w.id, w.rect); } // as large as it may be: up to Jarvis's window
      await state('remove,maximized_vert,maximized_horz'); const half = /left|right/.test(what) ? Math.round(W / 2) : W, high = /top|bottom/.test(what) ? Math.round(H / 2) : H;
      const [x, y, cx, cy] = what === 'center' ? [Math.round((W - Math.min(w.rect[2], W)) / 2), Math.round((H - Math.min(w.rect[3], H)) / 2), Math.min(w.rect[2], W), Math.min(w.rect[3], H)] : [/right/.test(what) ? W - half : 0, /bottom/.test(what) ? H - high : 0, half, high];
      const [l = 0, r = 0, t = 0, b = 0] = (/= (.*)$/.exec((await this.tool('xprop', ['-id', id, '-notype', '_NET_FRAME_EXTENTS'])).trim())?.[1] ?? '').split(', ').map((n) => Number(n) || 0); // the frame counts too
      await this.tool('wmctrl', ['-i', '-r', hex, '-e', `1,${x},${y},${cx! - l - r},${cy! - t - b}`]);
    } else return false; return true;
  }
}
