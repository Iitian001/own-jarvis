import fs from 'node:fs';
import nodeOs from 'node:os';
import * as z from 'zod';
import { defineTool } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import { review, said } from '../screen/review.ts';
import { nothing } from '../screen/types.ts';
import { checkUrl } from './net.ts';
import { laptop, type AppEntry } from './os/os.ts';
import { safeToOpen, type Places } from './places.ts';

const plain = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** People say "word" for "Microsoft Word". Never guesses between two equally good names. */
export function pickApp(name: string, apps: AppEntry[]): { app?: AppEntry; close: string[] } {
  const q = plain({ calculator: 'calculator', calc: 'calculator', files: 'file explorer', explorer: 'file explorer', browser: 'edge', 'vs code': 'visual studio code', vscode: 'visual studio code', cmd: 'command prompt', store: 'microsoft store', 'ms paint': 'paint', charmap: 'character map', 'word pad': 'wordpad', stickies: 'sticky notes', 'one note': 'onenote', 'windows media player': 'media player' }[plain(name)] ?? name), w = q.split(' ');
  const s = apps.map((a) => { const n = plain(a.name), bad = /\b(uninstall|readme|help|website|release notes|documentation)\b/.test(n) && !/\b(uninstall|help|website)\b/.test(q) ? 60 : 0; const v = n === q ? 100 : n.replace(/^(microsoft|google|adobe|mozilla) /, '') === q ? 95 : n.startsWith(q + ' ') ? 80 : (` ${n} `).includes(` ${q} `) ? 70 : w.every((x) => n.split(' ').some((y) => y.startsWith(x))) ? 55 : q.length > 3 && n.replace(/ /g, '').includes(q.replace(/ /g, '')) ? 50 : 0; return { a, v: v - bad - n.length / 100 }; }).filter((x) => x.v > 40).sort((x, y) => y.v - x.v);
  return { app: s[0]?.a, close: [...new Set(s.slice(0, 5).map((x) => x.a.name))] };
}
/** May this app open without a question? The same rule as for screen control: well-known ones and the ones the owner named. Uninstallers, command programs and scripts ask. Judged by the app that was really found, not by the name that was asked for. */
export function appAsks(app: AppEntry, asked: string, words: string): { kind: 'shell' | 'unclear'; why: string } | undefined {
  if (/\.(bat|cmd|ps1|psm1|vbs|vbe|jse?|wsf|wsh|hta|reg|msi|msc|scr|com|py)$/i.test(app.id)) return { kind: 'shell', why: 'is a small program that runs at once' };
  if (/\b(un)?inst(all\w*)?\b|\b(setup|repair|restore|recovery|reset|remov\w+|clean(er|up| up)|erase\w*|wipe\w*|updater?|activat\w+)\b/i.test(app.name.replace(/[._-]/g, ' '))) return { kind: 'unclear', why: 'may change or remove programs on this computer' };
  const v = review({ do: 'app', name: app.name }, { ...nothing('desktop'), name: app.name }, { ownerText: words, by: 'model', ownPort: 0 }); if (v.level === 'go') return undefined;
  if (v.level === 'ask' && v.kind === 'shell') return { kind: 'shell', why: 'can run commands or change this computer' };
  return said(words, asked) && ` ${plain(app.name)} `.includes(` ${plain(asked)} `) ? undefined : { kind: 'unclear', why: 'is not an app you named' };
}
const PAGES = { home: '', display: 'display', night_light: 'nightlight', sound: 'sound', notifications: 'notifications', focus: 'quiethours', power: 'powersleep', battery: 'batterysaver', storage: 'storagesense', bluetooth: 'bluetooth', printers: 'printers', mouse: 'mousetouchpad', touchpad: 'devices-touchpad', keyboard: 'keyboard', wifi: 'network-wifi', network: 'network-status', vpn: 'network-vpn', hotspot: 'network-mobilehotspot', airplane_mode: 'network-airplanemode', background: 'personalization-background', colors: 'colors', lock_screen: 'lockscreen', taskbar: 'taskbar', apps: 'appsfeatures', default_apps: 'defaultapps', startup_apps: 'startupapps', date_time: 'dateandtime', language: 'regionlanguage', microphone_privacy: 'privacy-microphone', camera_privacy: 'privacy-webcam', updates: 'windowsupdate', about: 'about' } as const;
const gb = (n: number) => `${(n / 1073741824).toFixed(1)} GB`;

export async function systemStatus(signal?: AbortSignal): Promise<Record<string, unknown>> {
  const si = await import('systeminformation'); const slow = <T>(p: Promise<T>): Promise<T | undefined> => Promise.race([p.catch(() => undefined), new Promise<undefined>((r) => { const t = setTimeout(() => r(undefined), 9000); t.unref(); signal?.addEventListener('abort', () => r(undefined), { once: true }); })]);
  const [load, mem, disks, bat, proc, up] = await Promise.all([slow(si.currentLoad()), slow(si.mem()), slow(si.fsSize()), slow(laptop().battery()), slow(si.processes()), slow(si.networkStats())]);
  const progs = proc && Object.values(proc.list.reduce<Record<string, { name: string; cpu: number; mem: number }>>((m, p) => { const e = (m[p.name] ??= { name: p.name, cpu: 0, mem: 0 }); e.cpu += p.cpu; e.mem += p.memRss * 1024; return m; }, {})).filter((p) => !/idle/i.test(p.name));
  return {
    ...(load ? { cpu: `${Math.round(load.currentLoad)}% of ${nodeOs.cpus().length} cores` } : {}), ...(mem ? { memory: `${gb(mem.total - mem.available)} of ${gb(mem.total)} used (${Math.round((1 - mem.available / mem.total) * 100)}%)` } : {}),
    ...(disks?.length ? { disks: disks.filter((d) => d.size > 1e9).slice(0, 8).map((d) => `${d.mount}: ${gb(d.available)} free of ${gb(d.size)}`) } : {}),
    battery: bat ? (bat.has ? `${bat.percent}%, ${bat.plugged ? 'plugged in' : `on battery${bat.secondsLeft && bat.secondsLeft > 0 ? `, about ${Math.round(bat.secondsLeft / 360) / 10} hours left` : ''}`}` : 'none') : undefined,
    ...(up?.[0] && up[0].rx_sec !== null && up[0].tx_sec !== null ? { network: `${(up[0].rx_sec / 125000).toFixed(1)} Mbit/s down, ${(up[0].tx_sec / 125000).toFixed(1)} up` } : {}), on_for: `${Math.floor(nodeOs.uptime() / 3600)} h ${Math.floor((nodeOs.uptime() % 3600) / 60)} min`,
    ...(progs ? { busiest: progs.toSorted((a, b) => b.cpu - a.cpu || b.mem - a.mem).slice(0, 6).map((p) => `${p.name}: ${p.cpu.toFixed(0)}% CPU, ${Math.round(p.mem / 1048576)} MB`), most_memory: progs.toSorted((a, b) => b.mem - a.mem).slice(0, 5).map((p) => `${p.name}: ${gb(p.mem)}`) } : {}),
  };
}

export function laptopTools(ctx: ModuleContext, places: Places): void {
  const T = ctx.tools, L = laptop, win = process.platform === 'win32';
  /** The screen part brings its own faster volume and media tools when its helper works. Then these step back, so the model sees one of each. */
  const unless = (twin: string, what: 'volume' | 'media') => () => (ctx.tools.usable(twin) === true ? `the "${twin}" tool does this` : L().can(what));
  T.register(defineTool({
    name: 'system_status', title: 'Check the laptop', core: true, parallel: true, risk: 0, kind: 'read', reversible: true, description: 'Live state of this laptop: processor, memory, disks, battery, network, busiest programs.', input: z.object({}), preview: () => 'Check processor, memory, disks and battery', run: (_a, c) => systemStatus(c.signal),
  }));
  T.register(defineTool({
    name: 'set_volume', title: 'Volume', core: true, risk: 1, kind: 'local', reversible: true, available: unless('volume', 'volume'), description: 'Set the sound volume (0 to 100), change it by some steps, or mute. With no arguments it only tells the volume.',
    input: z.object({ level: z.number().int().min(0).max(100).optional(), change: z.number().int().min(-100).max(100).optional(), mute: z.boolean().optional() }), preview: (a) => (a.mute !== undefined ? (a.mute ? 'Mute the sound' : 'Turn the sound on') : a.level !== undefined ? `Set the volume to ${a.level}` : a.change ? `Volume ${a.change > 0 ? '+' : ''}${a.change}` : 'Check the volume'),
    run: async (a, c) => { const r = await L().volume(a); if (a.level !== undefined || a.change || a.mute !== undefined) c.undoable({ level: r.before.level, mute: r.before.muted }); return r.muted ? `Muted (volume ${r.level}).` : `Volume ${r.level}.`; }, undo: async (d) => { await L().volume(d as { level: number; mute: boolean }); },
  }));
  T.register(defineTool({
    name: 'media_control', title: 'Music and video', core: true, risk: 1, kind: 'local', reversible: true, available: unless('media', 'media'), description: 'Control what is playing now, in any app: play, pause, next, previous, stop.', input: z.object({ do: z.enum(['toggle', 'play', 'pause', 'next', 'previous', 'stop']) }), preview: (a) => ({ toggle: 'Play or pause', play: 'Play', pause: 'Pause', next: 'Next track', previous: 'Previous track', stop: 'Stop playing' })[a.do],
    run: async (a) => { await L().media(a.do); return 'Done.'; },
  }));
  T.register(defineTool({
    name: 'now_playing', title: 'What is playing', parallel: true, risk: 0, kind: 'read', reversible: true, flow: { returnsUntrusted: true }, available: () => L().can('media'), description: 'Title and artist of what is playing now.', input: z.object({}), preview: () => 'See what is playing',
    run: async () => { const p = await L().playing(); return p.title ? `${p.playing ? 'Playing' : 'Paused'}: ${p.title}${p.artist ? ` by ${p.artist}` : ''}${p.album ? ` (${p.album})` : ''}` : 'Nothing is playing.'; },
  }));
  T.register(defineTool({
    name: 'read_clipboard', title: 'Read the clipboard', risk: 0, kind: 'read', reversible: true, flow: { readsPrivate: true, returnsUntrusted: true }, available: () => L().can('clipboard'), description: 'Read what the owner copied.', input: z.object({}), preview: () => 'Read what you copied',
    run: async () => { const r = await L().readClipboard(); return r.kind === 'text' ? (r.text ?? '') : r.kind === 'files' ? `Copied files:\n${(r.files ?? []).join('\n')}` : r.kind === 'picture' ? 'There is a picture on the clipboard, not text.' : 'The clipboard is empty.'; },
  }));
  T.register(defineTool({
    name: 'write_clipboard', title: 'Copy to the clipboard', risk: 1, kind: 'local', reversible: true, flow: { persists: true }, available: () => L().can('clipboard'), description: 'Put text on the clipboard so the owner can paste it.', input: z.object({ text: z.string().min(1).max(500_000) }), preview: (a) => `Copy this text:\n\n${a.text}`,
    run: async (a) => { await L().writeClipboard(a.text); return 'Copied.'; },
  }));
  T.register(defineTool({
    name: 'notify', title: win ? 'Windows notification' : 'Notification', risk: 1, kind: 'local', reversible: true, available: () => L().can('notify'), description: 'Show a notification on the laptop now. For a later time use remind.', input: z.object({ title: z.string().min(1).max(100), text: z.string().max(400).default('') }), preview: (a) => `${a.title}\n${a.text}`, run: async (a) => { await L().notify(a.title, a.text); return 'Shown.'; },
  }));
  const opened = new Map<string, number>(); // one order opens a program once: a slow start is no reason for a second one
  T.register(defineTool({
    name: 'open_app', title: 'Open an app', core: true, risk: 1, kind: 'local', reversible: true, timeoutMs: 30_000, available: () => L().can('apps'), description: 'Open an installed app by its name.', input: z.object({ name: z.string().min(1).max(100) }), preview: (a) => `Open ${a.name}`,
    run: async (a, c) => {
      const { app, close } = pickApp(a.name, await L().apps()), run = ctx.runs.get(c.runId); if (!app) throw new Error(`I could not find an app called "${a.name}".`);
      const key = `${c.runId} ${app.id}`, last = opened.get(key); if (last && Date.now() - last < 20_000) return `${app.name} was opened a moment ago and may still be starting. I did not open it a second time.`; for (const [x, at] of opened) if (Date.now() - at > 20_000) opened.delete(x);
      const words = [run?.ownerText ?? '', ...(run?.conversationId ? ctx.db.prepare("select text from messages where conversation_id=? and origin='owner' order by ts desc limit 3").pluck().all(run.conversationId) as string[] : [])].join('\n'), q = appAsks(app, a.name, words);
      if (q && run) await ctx.gate.execute({ tool: 'open_app', args: { app: app.name, id: app.id }, risk: 3, kind: q.kind, reversible: false, preview: `Open ${app.name}\nIt ${q.why}.` }, { runId: run.id, origin: run.origin, labels: run.labels, signal: c.signal, agentId: run.agentId }, () => L().openApp(app), { title: 'Open this program?' }); else await L().openApp(app); opened.set(key, Date.now()); return `Opened ${app.name}.${close.length > 1 ? ` Similar: ${close.filter((x) => x !== app.name).join(', ')}.` : ''}`; },
  }));
  T.register(defineTool({
    name: 'list_apps', title: 'Look at the installed apps', parallel: true, risk: 0, kind: 'read', reversible: true, timeoutMs: 30_000, available: () => L().can('apps'), description: 'Names of installed apps, all or those matching some words.', input: z.object({ containing: z.string().max(60).optional() }), preview: () => 'Look at the installed apps', run: async (a) => (await L().apps()).map((x) => x.name).filter((n) => !a.containing || plain(n).includes(plain(a.containing))).slice(0, 200).join('\n') || 'None found.',
  }));
  T.register(defineTool({
    name: 'open_url', title: 'Open a website', core: true, risk: 1, kind: 'local', reversible: true, flow: { egress: true }, target: (a) => ({ url: a.url }), available: () => L().can('open'), description: 'Open a web address in the owner\'s browser.', input: z.object({ url: z.string().max(4000) }), preview: (a) => `Open ${a.url}`,
    run: async (a) => { let u: URL; try { u = new URL(a.url); } catch { throw new Error('That is not a valid address.'); } if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error('Only web addresses can be opened.'); checkUrl(u); await L().open(u.href); return `Opened ${u.hostname}.`; },
  }));
  T.register(defineTool({
    name: 'open_file', title: 'Open a file or folder', risk: (a) => (openSafe(a.path) || a.show ? 1 : 3), kind: (a) => (openSafe(a.path) || a.show ? 'local' : 'unclear'), reversible: true, available: () => L().can('open'), description: 'Open a file or folder in its normal app. With show set to true it only shows the file in its folder.', input: z.object({ path: z.string().min(1).max(1000), show: z.boolean().default(false) }), bind: (a) => places.allow(a.path), preview: (a) => `${a.show ? 'Show' : 'Open'} ${places.allow(a.path)}`,
    run: async (a) => { const f = places.allow(a.path); if (!fs.existsSync(f)) throw new Error(`There is nothing at "${f}".`); if (a.show && !fs.statSync(f).isDirectory()) await L().show(f); else await L().open(f); return `Opened ${f}`; },
  }));
  function openSafe(p: string): boolean { try { const f = places.allow(p); return safeToOpen(f) || (fs.existsSync(f) && fs.statSync(f).isDirectory()); } catch { return false; } }
  T.register(defineTool({
    name: 'laptop_settings', title: 'Open a settings page', risk: 1, kind: 'local', reversible: true, available: () => (win ? true : 'only on Windows'), description: 'Open a page of Windows Settings.', input: z.object({ page: z.enum(Object.keys(PAGES) as [keyof typeof PAGES]) }), preview: (a) => `Open Settings: ${a.page.replace(/_/g, ' ')}`, run: async (a) => { await L().open(`ms-settings:${PAGES[a.page]}`); return `Opened the ${a.page.replace(/_/g, ' ')} settings.`; },
  }));
  T.register(defineTool({
    name: 'set_brightness', title: 'Screen brightness', risk: 1, kind: 'local', reversible: true, available: () => L().can('brightness'), description: 'Set the brightness of the laptop screen, 0 to 100. With no level it only tells it.', input: z.object({ level: z.number().int().min(0).max(100).optional() }), preview: (a) => (a.level === undefined ? 'Check the brightness' : `Set the brightness to ${a.level}`),
    run: async (a, c) => { const r = await L().brightness(a.level === undefined ? undefined : Math.max(5, a.level)); if (a.level !== undefined) c.undoable({ level: r.before }); return `Brightness ${r.level}.`; }, undo: async (d) => { await L().brightness((d as { level: number }).level); },
  }));
  T.register(defineTool({
    name: 'close_app', title: 'Close this app?', risk: 2, kind: 'local', reversible: false, available: () => L().can('windows'), description: 'Ask an open app to close, like clicking its X. The app may ask to save. Never forces it.', input: z.object({ name: z.string().min(1).max(100) }), preview: (a) => `Close ${a.name}. Unsaved work in it may be lost.`,
    run: async (a) => { const q = plain(a.name), l = (await L().windows()).filter((w) => plain(w.name) === q || plain(w.title).includes(q)); if (!l.length) throw new Error(`"${a.name}" is not open.`); if (new Set(l.map((w) => w.name)).size > 1) throw new Error(`More than one app fits: ${l.map((w) => w.title).join('; ')}. Say which one.`); const r = await Promise.all(l.map((w) => L().closeWindow(w))); return r.every(Boolean) ? `Closed ${l[0]!.title}.` : 'I asked it to close. It is still open, maybe it wants to save something.'; },
  }));
  T.register(defineTool({
    name: 'lock_laptop', title: 'Lock the laptop', risk: 1, kind: 'local', reversible: true, available: () => L().can('lock'), description: 'Lock the screen now.', input: z.object({}), preview: () => 'Lock the screen', run: async () => { await L().lock(); return 'Locked.'; },
  }));
  T.register(defineTool({
    name: 'power', title: 'Turn off or restart?', risk: (a) => (a.do === 'cancel' ? 1 : a.do === 'sleep' ? 2 : 3), kind: 'local', reversible: (a) => a.do !== 'sign_out', available: () => L().can('power'), description: 'Sleep, restart, shut down or sign out. Restart and shutdown wait 30 seconds and "cancel" stops them.', input: z.object({ do: z.enum(['sleep', 'restart', 'shutdown', 'sign_out', 'cancel']) }), preview: (a) => ({ sleep: 'Put the laptop to sleep', restart: 'Restart the laptop in 30 seconds. Unsaved work may be lost.', shutdown: 'Turn off the laptop in 30 seconds. Unsaved work may be lost.', sign_out: 'Sign out of Windows now. Unsaved work will be lost.', cancel: 'Cancel the restart or shutdown' })[a.do],
    run: async (a, c) => { await L().power(a.do); if (a.do === 'restart' || a.do === 'shutdown') c.undoable({}); return a.do === 'cancel' ? 'Cancelled.' : 'Done.'; }, undo: async () => { await L().power('cancel'); },
  }));
}
