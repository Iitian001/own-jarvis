import { execFile, spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { htmlTable, rtfTable, tabs, type Rows } from './rich.ts';

export type Folders = Partial<Record<'desktop' | 'documents' | 'pictures' | 'music' | 'videos' | 'downloads', string>>;
export type AppEntry = { name: string; id: string };
/** The six usual folders, plainly inside a home. */
export const usualIn = (home: string): Required<Folders> => ({ desktop: path.join(home, 'Desktop'), documents: path.join(home, 'Documents'), pictures: path.join(home, 'Pictures'), music: path.join(home, 'Music'), videos: path.join(home, 'Videos'), downloads: path.join(home, 'Downloads') });
/** Tests only (tests/home.mjs sets JARVIS_PLAIN_FOLDERS): the home is a temporary folder, and Windows is not asked where the owner really keeps Pictures or Documents, so nothing a test makes lands there.
 *  The switch counts only while the home really lies in the temporary folder, as every home of a test does. Left behind in the owner's shell it does nothing: the real Jarvis asks Windows, and OneDrive counts, as always. */
export const plainHome = (): string | undefined => {
  if (!process.env.JARVIS_PLAIN_FOLDERS) return undefined; const h = os.homedir(), real = (p: string): string => { try { return fs.realpathSync.native(p); } catch { return path.resolve(p); } }, rel = path.relative(real(os.tmpdir()), real(h)); // the full names: Windows often writes the temporary folder in its short form
  return rel && !/^\.\.(?:[\\/]|$)/.test(rel) && !path.isAbsolute(rel) ? h : undefined;
};
type Host = {
  ping: [object, { ps: string; apartment: string }]; /** only in the process started with -Office, see server/office */ office: [object, unknown];
  volume: [{ level?: number; change?: number; mute?: boolean }, { level: number; muted: boolean; before: { level: number; muted: boolean } }];
  media: [{ do: string }, { how: 'app' | 'key'; app?: string }];
  playing: [object, { playing: boolean; title?: string; artist?: string; album?: string; app?: string }];
  'clip.get': [object, { kind: 'text' | 'files' | 'picture' | 'empty'; text?: string; files?: string[] }];
  'clip.set': [{ text: string }, object]; 'clip.rich': [{ picture?: string; rtf?: string; html?: string; text?: string }, object]; 'clip.back': [object, { back: boolean }];
  toast: [{ title: string; body: string; stay?: boolean; silent?: boolean }, { setting: string; id: string }];
  apps: [object, { apps: AppEntry[] }]; 'open.app': [{ id: string }, object]; open: [{ what: string }, object]; show: [{ path: string }, object];
  windows: [object, { windows: { pid: number; name: string; title: string }[] }]; close: [{ pid: number; name: string }, { closed: boolean }];
  lock: [object, object]; sleep: [object, object]; brightness: [{ level?: number }, { level: number; before: number }]; wallpaper: [{ path?: string }, { path: string; before: string }];
  battery: [object, { has: boolean; percent?: number; plugged?: boolean; secondsLeft?: number }]; folders: [object, Folders];
  'bin.ok': [{ paths: string[] }, { bad: string[] }]; 'bin.restore': [{ paths: string[] }, { left: string[] }];
  'files.search': [{ words: string[]; folders: string[]; max: number }, { hits: { path: string; size: number; changed: number }[] | { path: string; size: number; changed: number } }];
  'notes.read': [{ max: number; hours: number }, { access: string; notes: { id: string; app: string; title: string; body: string; at: number }[] | { id: string; app: string; title: string; body: string; at: number }; why?: string }];
};
type Wait = { ok(v: unknown): void; no(e: Error): void };
const POWERSHELL = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');

/** How the helper is started. More words behind the file name are its own switches, see the top of host.ps1. */
export const hostCommand = (...more: string[]): [string, string[]] => [POWERSHELL, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Sta', '-ExecutionPolicy', 'Bypass', '-File', path.join(import.meta.dirname, 'host.ps1'), ...more]];
/**
 * One warm Windows PowerShell with a fixed script (host.ps1): volume, clipboard, notifications, app list.
 * Starting PowerShell takes about a second, so it stays open. Values are sent as JSON, never as code.
 */
export class WindowsHost {
  private p?: ChildProcess; private ready?: Promise<void>; private n = 0; private waiting = new Map<number, Wait>(); private closed = false; private command: [string, string[]];
  constructor(command: [string, string[]] = hostCommand()) { this.command = command; }
  private start(): Promise<void> {
    if (this.ready) return this.ready;
    if (this.closed) return Promise.reject(new Error('Jarvis is closing.'));
    const p = spawn(this.command[0], this.command[1], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }); this.p = p; let buf = '', err = '';
    this.ready = new Promise<void>((ok, no) => {
      const t = setTimeout(() => { p.kill(); no(new Error('The Windows helper did not start.')); }, 30_000);
      const gone = (why: string) => { clearTimeout(t); const e = new Error(why); no(e); if (this.p === p) { this.p = undefined; this.ready = undefined; for (const [k, w] of this.waiting) { this.waiting.delete(k); w.no(e); } } };
      p.on('error', (e) => gone(`The Windows helper could not start: ${e.message}`)); p.on('exit', () => gone(`The Windows helper stopped. ${err.slice(-300)}`.trim())); p.stdin.on('error', () => {});
      p.stderr.setEncoding('utf8').on('data', (d: string) => { err = (err + d).slice(-2000); });
      p.stdout.setEncoding('utf8').on('data', (d: string) => {
        buf += d; let i: number; while ((i = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, i).trim(); buf = buf.slice(i + 1); let m: { id: number; ok: boolean; value?: unknown; error?: string }; try { m = JSON.parse(line) as typeof m; } catch { continue; }
          if (m.id === 0) { clearTimeout(t); ok(); continue; }
          const w = this.waiting.get(m.id); this.waiting.delete(m.id); if (m.ok) w?.ok(m.value); else w?.no(new Error(m.error));
        }
      });
    });
    this.ready.catch(() => {}); return this.ready;
  }
  warm(): void { void this.start().catch(() => {}); }
  /** Is it up within this time? It goes on starting either way. */
  async within(ms: number): Promise<boolean> { let t: NodeJS.Timeout | undefined; try { return await Promise.race([this.start().then(() => true, () => false), new Promise<boolean>((ok) => { t = setTimeout(() => ok(false), ms); })]); } finally { clearTimeout(t); } }
  async ask<K extends keyof Host>(what: K, args: Host[K][0] = {}, ms = 12_000): Promise<Host[K][1]> {
    await this.start(); const id = ++this.n, p = this.p!;
    return new Promise((ok, no) => {
      const t = setTimeout(() => { this.waiting.delete(id); no(new Error('Windows did not answer in time.')); p.kill(); }, ms);
      this.waiting.set(id, { ok: (v) => { clearTimeout(t); ok(v as Host[K][1]); }, no: (e) => { clearTimeout(t); no(e); } }); p.stdin!.write(JSON.stringify({ id, do: what, args }) + '\n');
    });
  }
  close(): void { this.closed = true; this.p?.kill(); }
}

/** Runs one program with exact arguments. No shell. */
export const run = (cmd: string, args: string[], o: { input?: string; ms?: number } = {}): Promise<string> => new Promise((ok, no) => {
  const p = execFile(cmd, args, { timeout: o.ms ?? 10_000, windowsHide: true, maxBuffer: 4 << 20 }, (e, out, err) => { if (e) no(new Error((err || e.message).trim().slice(0, 300))); else ok(out); });
  p.stdin?.on('error', () => {}); if (o.input !== undefined) p.stdin?.end(o.input);
});
/** The program that holds the clipboard stays behind, so its output never ends: only its first part, which reads the text, is waited for. */
const hold = (cmd: string, args: string[], input: string | Buffer): Promise<void> => new Promise((ok, no) => { const p = spawn(cmd, args, { stdio: ['pipe', 'ignore', 'ignore'] }); p.once('error', no); p.once('exit', (c) => (c ? no(new Error(`${cmd} ended with ${c}`)) : ok())); p.stdin.on('error', () => {}); p.stdin.end(input); });
const has = (cmd: string): boolean => (process.env.PATH ?? '').split(path.delimiter).some((d) => { try { fs.accessSync(path.join(d, cmd), fs.constants.X_OK); return true; } catch { return false; } });
const need = (...cmds: string[]): true | string => (cmds.some(has) ? true : `needs ${cmds.join(' or ')}`);

/** What the laptop tools need from the system. Windows is complete; Linux covers what common tools give, so tests and developers can use it. */
export interface Laptop {
  /** true, or why this ability is missing here. */
  can(what: 'volume' | 'media' | 'clipboard' | 'notify' | 'apps' | 'open' | 'windows' | 'lock' | 'power' | 'brightness' | 'wallpaper'): true | string;
  volume(a: { level?: number; change?: number; mute?: boolean }): Promise<{ level: number; muted: boolean; before: { level: number; muted: boolean } }>;
  media(what: string): Promise<void>; playing(): Promise<Host['playing'][1]>;
  readClipboard(): Promise<Host['clip.get'][1]>; writeClipboard(text: string): Promise<void>;
  /** A picture file as a picture, rows as a table, or cells as plain text, for one paste into another program. What the owner had copied is kept, and `clipBack` puts it back. */
  writeRich?(a: { picture: string } | { rows: Rows; colour?: string } | { cells: Rows }): Promise<void>; clipBack?(): Promise<void>;
  notify(title: string, body: string, o?: { stay?: boolean; silent?: boolean }): Promise<void>;
  apps(): Promise<AppEntry[]>; openApp(a: AppEntry): Promise<void>; open(what: string): Promise<void>; show(file: string): Promise<void>;
  windows(): Promise<Host['windows'][1]['windows']>; closeWindow(w: { pid: number; name: string }): Promise<boolean>;
  lock(): Promise<void>; power(what: 'sleep' | 'restart' | 'shutdown' | 'sign_out' | 'cancel'): Promise<void>; brightness(level?: number): Promise<{ level: number; before: number }>;
  /** The picture behind the desktop, and the one before (empty: a plain colour, or not known). */ wallpaper(path?: string): Promise<{ path: string; before: string }>;
  battery(): Promise<Host['battery'][1]>; folders(): Promise<Folders>;
  notInBin(paths: string[]): Promise<string[]>; restore(paths: string[]): Promise<string[]>;
  searchFiles?(q: { words: string[]; folders: string[]; max: number }): Promise<{ path: string; size: number; changed: number }[]>;
  /** Windows Action Center only. Never Phone Link or Recall stores. */
  readNotifications(q: { max: number; hours: number }): Promise<{ access: string; notes: { id: string; app: string; title: string; body: string; at: number }[] | { id: string; app: string; title: string; body: string; at: number }; why?: string }>;
  warm(): void; close(): void;
}

function windows(host = new WindowsHost()): Laptop {
  const sys = (f: string) => path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', f); let apps: { at: number; list: AppEntry[] } | undefined;
  return {
    can: () => true,
    volume: (a) => host.ask('volume', a), media: async (d) => { await host.ask('media', { do: d }); }, playing: () => host.ask('playing'),
    readClipboard: () => host.ask('clip.get'), writeClipboard: async (text) => { await host.ask('clip.set', { text }); }, clipBack: async () => { await host.ask('clip.back'); },
    writeRich: async (a) => { await host.ask('clip.rich', 'picture' in a ? { picture: a.picture } : 'cells' in a ? { text: tabs(a.cells) } : { rtf: rtfTable(a.rows, a.colour), html: htmlTable(a.rows, a.colour), text: tabs(a.rows) }); },
    notify: async (title, body, o) => { const r = await host.ask('toast', { title, body, ...o }); if (r.setting !== 'Enabled') throw new Error('Windows notifications are turned off for Jarvis. Turn them on in Settings > System > Notifications.'); },
    apps: async () => { if (!apps || Date.now() - apps.at > 600_000) apps = { at: Date.now(), list: (await host.ask('apps', {}, 25_000)).apps }; return apps.list; },
    openApp: async (a) => { await host.ask('open.app', { id: a.id }); }, open: async (what) => { await host.ask('open', { what }); }, show: async (p) => { await host.ask('show', { path: p }); },
    windows: async () => (await host.ask('windows')).windows, closeWindow: async (w) => (await host.ask('close', { pid: w.pid, name: w.name })).closed,
    lock: async () => { await host.ask('lock'); },
    power: async (w) => { if (w === 'sleep') { void host.ask('sleep').catch(() => {}); return; } await run(sys('shutdown.exe'), w === 'cancel' ? ['/a'] : w === 'sign_out' ? ['/l'] : [w === 'restart' ? '/r' : '/s', '/t', '30', '/c', 'Jarvis: you asked for this. Say "cancel" to stop it.']); },
    brightness: (level) => host.ask('brightness', { level }), wallpaper: (p) => host.ask('wallpaper', { path: p }), battery: () => host.ask('battery'), folders: async () => { const h = plainHome(); return h ? usualIn(h) : host.ask('folders'); },
    notInBin: async (paths) => (await host.ask('bin.ok', { paths })).bad ?? [], restore: async (paths) => (await host.ask('bin.restore', { paths }, 60_000)).left ?? [],
    searchFiles: async (q) => { const r = await host.ask('files.search', q, 8_000), h = r.hits; return !h ? [] : Array.isArray(h) ? h : [h]; },
    readNotifications: (q) => host.ask('notes.read', q, 15_000),
    warm: () => host.warm(), close: () => host.close(),
  };
}

function linux(): Laptop {
  const no = (why: string) => (): never => { throw new Error(why); }; const home = os.homedir();
  const vol = async () => { const o = await run('wpctl', ['get-volume', '@DEFAULT_AUDIO_SINK@']); return { level: Math.round(Number(/[\d.]+/.exec(o)?.[0] ?? 0) * 100), muted: o.includes('MUTED') }; };
  const go = (cmd: string, args: string[]): Promise<void> => new Promise((ok, bad) => { const p = spawn(cmd, args, { detached: true, stdio: 'ignore' }); p.once('error', bad); p.once('spawn', () => { p.unref(); ok(); }); });
  let kept: { type: string; data: Buffer } | undefined; const wl = !!process.env.WAYLAND_DISPLAY, raw = (args: string[]): Promise<Buffer> => new Promise((ok) => { execFile(wl ? 'wl-paste' : 'xclip', args, { timeout: 3000, encoding: 'buffer', maxBuffer: 64 << 20 }, (e, out) => ok(e ? Buffer.alloc(0) : out)); });
  const clipNow = async (): Promise<{ type: string; data: Buffer }> => { const l = (await raw(wl ? ['-l'] : ['-selection', 'clipboard', '-t', 'TARGETS', '-o'])).toString().split('\n'), type = l.includes('image/png') ? 'image/png' : wl ? 'text/plain' : 'UTF8_STRING'; return { type, data: await raw(wl ? ['-n', '-t', type] : ['-selection', 'clipboard', '-t', type, '-o']) }; };
  const clipSet = (type: string, data: string | Buffer): Promise<void> => (wl ? hold('wl-copy', ['-t', type], data) : hold('xclip', ['-selection', 'clipboard', '-t', type, '-i'], data));
  const display = !!(process.env.DISPLAY || process.env.WAYLAND_DISPLAY), gnome = /gnome|unity/i.test(process.env.XDG_CURRENT_DESKTOP ?? ''); let wall = '';
  return {
    can: (w) => ({ volume: need('wpctl'), media: need('playerctl'), clipboard: display ? need('wl-copy', 'xclip') : 'there is no desktop here', notify: display ? need('notify-send') : 'there is no desktop here', apps: display ? need('gtk-launch') : 'there is no desktop here', open: display ? need('xdg-open') : 'there is no desktop here', windows: 'only on Windows', lock: need('loginctl'), power: 'only on Windows', brightness: need('brightnessctl'), wallpaper: !display ? 'there is no desktop here' : gnome ? need('gsettings') : need('hsetroot', 'feh') })[w],
    volume: async (a) => { const before = await vol(), to = a.level ?? (a.change !== undefined ? before.level + a.change : undefined); if (to !== undefined) await run('wpctl', ['set-volume', '@DEFAULT_AUDIO_SINK@', String(Math.max(0, Math.min(100, to)) / 100)]); if (a.mute !== undefined) await run('wpctl', ['set-mute', '@DEFAULT_AUDIO_SINK@', a.mute ? '1' : '0']); return { ...(await vol()), before }; },
    media: async (d) => { await run('playerctl', [d === 'toggle' ? 'play-pause' : d]); },
    playing: async () => { try { const [status, title, artist, album] = (await run('playerctl', ['metadata', '--format', '{{status}}\n{{title}}\n{{artist}}\n{{album}}'])).split('\n'); return { playing: status === 'Playing', title, artist, album }; } catch { return { playing: false }; } },
    readClipboard: async () => { const text = process.env.WAYLAND_DISPLAY ? await run('wl-paste', ['-n']) : await run('xclip', ['-selection', 'clipboard', '-o']); return text ? { kind: 'text', text } : { kind: 'empty' }; },
    writeClipboard: async (t) => { if (process.env.WAYLAND_DISPLAY) await hold('wl-copy', [], t); else await hold('xclip', ['-selection', 'clipboard', '-i'], t); },
    writeRich: async (a) => {
      kept ??= await clipNow(); const type = 'picture' in a ? `image/${/\.jpe?g$/i.test(a.picture) ? 'jpeg' : 'png'}` : 'cells' in a ? 'UTF8_STRING' : 'text/rtf'; await clipSet(type, 'picture' in a ? await fs.promises.readFile(a.picture) : 'cells' in a ? tabs(a.cells) : rtfTable(a.rows, a.colour));
    },
    clipBack: async () => { const k = kept; kept = undefined; if (k) await clipSet(k.type, k.data); },
    notify: async (t, b) => { await run('notify-send', ['-a', 'Jarvis', '--', t, b]); },
    apps: async () => { const out: AppEntry[] = []; for (const d of ['/usr/share/applications', path.join(home, '.local/share/applications')]) for (const f of await fs.promises.readdir(d).catch(() => [])) { if (!f.endsWith('.desktop')) continue; const s = await fs.promises.readFile(path.join(d, f), 'utf8').catch(() => ''); const name = /^Name=(.+)$/m.exec(s)?.[1]; if (name && !/^NoDisplay=true$/m.test(s)) out.push({ name, id: f.slice(0, -8) }); } return out; },
    openApp: (a) => go('gtk-launch', [a.id]), open: (w) => go('xdg-open', [w]), show: (p) => go('xdg-open', [path.dirname(p)]),
    windows: no('This works on Windows only.'), closeWindow: no('This works on Windows only.'), lock: async () => { await run('loginctl', ['lock-session']); }, power: no('This works on Windows only.'),
    brightness: async (level) => { const get = async () => Number((await run('brightnessctl', ['-m'])).split(',')[3]?.replace('%', '')); const before = await get(); if (level !== undefined) await run('brightnessctl', ['set', `${level}%`]); return { level: await get(), before }; },
    wallpaper: async (p) => {
      const key = ['org.gnome.desktop.background', 'picture-uri'], uri = (o: string): string => { try { return fileURLToPath(o.trim().replace(/^'|'$/g, '')); } catch { return ''; } }, now = async (): Promise<string> => (gnome ? uri(await run('gsettings', ['get', ...key])) : wall), before = await now();
      if (p && gnome) for (const k of [key[1]!, 'picture-uri-dark']) await run('gsettings', ['set', key[0]!, k, pathToFileURL(p).href]); else if (p) { await (has('hsetroot') ? run('hsetroot', ['-cover', p]) : run('feh', ['--no-fehbg', '--bg-fill', p])); wall = p; }
      return { path: await now(), before };
    },
    battery: async () => { const d = '/sys/class/power_supply'; for (const n of await fs.promises.readdir(d).catch(() => [])) if (n.startsWith('BAT')) { const r = (f: string) => fs.promises.readFile(path.join(d, n, f), 'utf8'); return { has: true, percent: Number(await r('capacity')), plugged: !(await r('status')).includes('Discharging') }; } return { has: false }; },
    folders: async () => usualIn(plainHome() ?? home),
    readNotifications: async () => { throw new Error('Windows notifications can only be read on Windows.'); },
    notInBin: async () => [],
    restore: async (paths) => {
      const bin = path.join(process.env.XDG_DATA_HOME ?? path.join(home, '.local/share'), 'Trash'), left: string[] = [], seen = await fs.promises.readdir(path.join(bin, 'info')).catch(() => [] as string[]);
      const list = await Promise.all(seen.map(async (f) => { const s = await fs.promises.readFile(path.join(bin, 'info', f), 'utf8').catch(() => ''); return { f: f.replace(/\.trashinfo$/, ''), from: decodeURIComponent(/^Path=(.+)$/m.exec(s)?.[1] ?? ''), at: /^DeletionDate=(.+)$/m.exec(s)?.[1] ?? '' }; }));
      for (const p of paths) { const hit = list.filter((x) => x.from === p).sort((a, b) => (a.at < b.at ? 1 : -1))[0]; try { if (!hit || fs.existsSync(p)) throw new Error('no'); await fs.promises.rename(path.join(bin, 'files', hit.f), p); await fs.promises.rm(path.join(bin, 'info', hit.f + '.trashinfo'), { force: true }); } catch { left.push(p); } }
      return left;
    },
    warm: () => {}, close: () => {},
  };
}
let one: Laptop | undefined;
/** The same helper for every part of this program. */
export const laptop = (): Laptop => (one ??= process.platform === 'win32' ? windows() : linux());
export const closeLaptop = (): void => { one?.close(); one = undefined; };
