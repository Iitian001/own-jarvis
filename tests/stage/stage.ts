/**
 * The whole stage: a virtual screen with a real Chromium on real websites, a small editor, and the real Jarvis (server, page, voice, rules, gate) that is spoken to.
 * Only the Windows helper is replaced (hands.ts). `Truth` looks at the page with its own eyes, so nothing Jarvis says about itself counts as proof. TESTS ONLY.
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { JarvisModule } from '../../server/core/module.ts';
import { screenModule } from '../../server/screen/module.ts';
import { pairedPage, tempDir, testApp } from '../helpers.ts';
import { Desk } from './atspi.ts';
import { away, Chrome, DevTools } from './chrome.ts';
import { StageHands, type Program } from './hands.ts';
import { nap, Screen, type XWin } from './screen.ts';
import { Owner, Sound } from './sound.ts';

/** One window on the screen, with the page it really shows. */
export type Pane = { app: string; rect: number[]; url: string; title: string; top: number; media: { paused: boolean; at: number; muted?: boolean }[]; wall: string; tabs: number };
export type Seen = { /** the tab on show */ url: string; title: string; top: number; /** how far it can go */ end: number; tabs: { url: string; title: string }[]; /** real sound or film in the tab on show */ media: { paused: boolean; at: number; muted?: boolean }[]; /** the page on show fills the screen by its own doing: a video in full screen */ full: boolean; /** the zoom of the page on show, in percent */ zoom: number; /** the front window fills the screen without its frame (F11) */ wholeScreen: boolean; /** when the page on show was loaded: later after a refresh */ born: number; /** the words in the search field of the page on show (YouTube keeps them there) */ query: string; /** what the site itself says instead of playing */ wall: string; /** on a results page of YouTube: the videos a person counts from the top of what is visible, without advertisements */ videos: string[]; /** program names, the front one first; without the minimised ones */ windows: string[]; /** the same windows one by one, the front one first */ panes: Pane[]; /** the part of the screen that windows are put on */ area: [number, number]; /** width of the front one */ wide: number; editor?: { title: string; text: string }; files: Record<string, string>; /** the owner's home folder on disk, for a judge of real programs */ home: string; /** name of the screen, for a judge that looks at its pixels */ screen: string; /** what the front program itself tells of its window: only in a deep look, which costs the program time */ desk?: { /** size and boldness of the first lines of a letter */ looks?: [number, boolean][]; app: string; title: string; text: string; items: { role: string; name: string; value: string; state: string }[] }; volume: number; mute: boolean; /** what the task of this chain looks at besides: a table of Jarvis, a folder, the practice mail box (tasks.ts) */ more?: unknown };
export type PageEvent = { at: number; type: string } & Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const LOOK = `JSON.stringify({v:document.visibilityState,u:location.href,t:document.title,y:Math.round(scrollY),e:Math.max(0,Math.round((document.scrollingElement??document.body).scrollHeight-innerHeight)),m:[...document.querySelectorAll('video,audio')].filter(m=>m.currentSrc&&m.getClientRects().length).map(m=>({paused:m.paused,at:m.currentTime,muted:m.muted})),f:!!document.fullscreenElement,z:Math.round(devicePixelRatio*100),o:Math.round(performance.timeOrigin),q:(document.querySelector('input[name=search_query]')?.value??'').slice(0,80),w:((document.querySelector('yt-player-error-message-renderer,.ytp-error-content-wrap')?.innerText??'').trim()||(location.pathname==='/watch'&&![...document.querySelectorAll('video')].some(m=>!m.paused)&&/^Sign in to confirm .*$/m.exec(document.body.innerText)?.[0])||'').slice(0,160),l:location.pathname==='/results'?[...document.querySelectorAll('ytd-video-renderer')].filter(v=>!v.closest('ytd-ad-slot-renderer,ytd-in-feed-ad-layout-renderer')).map(v=>({a:v.querySelector('a#video-title'),r:v.getBoundingClientRect()})).filter(x=>x.a&&x.a.getBoundingClientRect().top>56&&x.r.top<innerHeight-40).map(x=>new URL(x.a.href).searchParams.get('v')):[]})`;
/** The page as it is, asked over a line of its own. */
class Truth {
  private line?: DevTools; private at?: string; private on = new Map<string, string>(); private c: Chrome; constructor(c: Chrome) { this.c = c; }
  private async tools(): Promise<DevTools | undefined> { if (!this.c.alive) return undefined; if (this.line && !this.line.gone && this.at === String(this.c.pid)) return this.line; this.on.clear(); this.at = String(this.c.pid); return (this.line = await DevTools.to(this.c.profile, 1500).catch(() => undefined)); }
  async pages(): Promise<{ v: string; u: string; t: string; y: number; e: number; m: { paused: boolean; at: number; muted?: boolean }[]; f?: boolean; z?: number; o?: number; q?: string; w: string; l: string[]; win?: number; bounds?: Record<string, number> }[]> {
    const d = await this.tools(), l = ((await d?.ask('Target.getTargets'))?.targetInfos ?? []) as { type: string; targetId: string; url: string }[]; if (!d) return [];
    return (await Promise.all(l.filter((t) => t.type === 'page' && !t.url.startsWith('devtools:')).map(async (t) => { let s = this.on.get(t.targetId); if (!s) { s = (await d.ask('Target.attachToTarget', { targetId: t.targetId, flatten: true }))?.sessionId as string | undefined; if (!s) return []; this.on.set(t.targetId, s); } const [r, b] = await Promise.all([d.value<string>(s, LOOK, 2000), d.ask('Browser.getWindowForTarget', { targetId: t.targetId }, undefined, 1500)]); if (!r) this.on.delete(t.targetId); /* a page that moved to another process answers only to a new line */ return r ? [{ ...JSON.parse(r), win: b?.windowId, bounds: b?.bounds } as never] : []; }))).flat();
  }
  async text(): Promise<{ title: string; text: string } | undefined> { const d = await this.tools(); await this.pages(); const s = [...this.on.values()].at(-1); if (!d || !s) return undefined; const r = await d.value<string>(s, `JSON.stringify({title:document.title,text:document.querySelector('textarea')?.value??''})`, 1500); return r ? (JSON.parse(r) as { title: string; text: string }) : undefined; }
  async ask<T>(js: string): Promise<T | undefined> { const d = await this.tools(), l = await this.pages(), i = l.findIndex((x) => x.v === 'visible'), s = i < 0 ? undefined : [...this.on.values()]; if (!d || !s) return undefined; for (const x of s) if ((await d.value<string>(x, 'document.visibilityState', 1000)) === 'visible') return d.value<T>(x, js, 2000); return undefined; }
  /** The same question to every page of it. */
  async all(js: string): Promise<string[]> { const d = await this.tools(); if (!d) return []; await this.pages(); return (await Promise.all([...this.on.values()].map((x) => d.value<string>(x, js, 1500)))).filter((x): x is string => !!x); }
  close(): void { this.line?.close(); }
}

const dots = (work: string): string => { const d = path.join(work, 'dots'); fs.mkdirSync(d); return d; };
/** Every real part of the server, with the stand-in for the Windows helper put into the screen part. */
async function parts(hands: StageHands): Promise<JarvisModule[]> { const root = path.resolve(import.meta.dirname, '../../server'), out: JarvisModule[] = []; for (const d of fs.readdirSync(root).sort()) { const f = path.join(root, d, 'module.ts'); if (d === 'core' || !fs.existsSync(f)) continue; out.push(d === 'screen' ? screenModule({ hands: () => hands, clip: hands.clip }) : ((await import(pathToFileURL(f).href)) as { default: JarvisModule }).default); } return out; }
/** The home folder of the pretend owner, as Windows would call it. */
const HOME = 'C:\\Users\\Sam';
/** The programs fill the desktop, as on a laptop; the rest of the screen belongs to Jarvis's window. Their small windows keep their own size. */
const full = (h: number, w = 1600): string => ['libreoffice*', 'soffice', 'kolourpaint', 'thunar', 'mousepad'].map((c) => `<application name="${c}" type="normal"><position force="yes"><x>0</x><y>0</y></position><size><width>${w}</width><height>${h - 40}</height></size></application><application name="${c}" type="dialog"><position force="yes"><x>240</x><y>110</y></position></application>`).join('');
/** Jarvis asks this machine for the home folder and its paths, and its rules want them as Windows writes them. So the home has the name C:\\Users\\Sam here: a link of that name where the server runs, and the two functions of `path` that know what a full path is. */
function asWindows(work: string, home: string): () => void {
  const cwd = process.cwd(), { resolve, isAbsolute } = path, own = (p: string[]): string => { const at = p.findLastIndex((x) => x.startsWith(HOME) || isAbsolute(x)), x = p[at]; return at >= 0 && x!.startsWith(HOME) ? HOME + resolve('/', x!.slice(HOME.length).replaceAll('\\', '/').replace(/^\/*/, ''), ...p.slice(at + 1)).replace(/^\/$/, '') : resolve(...p); }; fs.symlinkSync(home, path.join(work, HOME)); process.chdir(work); process.env.HOME = HOME;
  path.resolve = (...p: string[]) => own(p); path.isAbsolute = (p: string) => p.startsWith(HOME) || isAbsolute(p); return () => { path.resolve = resolve; path.isAbsolute = isAbsolute; process.chdir(cwd); };
}
/** The program where the small editor saves: real folders, thrown away with the stage. A name without a place goes to Documents. */
async function desk(home: string, files: string): Promise<{ url: string; close(): void }> {
  const s = http.createServer((q, r) => {
    if (q.url === '/blank') { r.writeHead(200, { 'content-type': 'text/html' }).end('<title>Jarvis</title><body style="background:#0b1214">'); return; } if (q.method === 'GET') { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(fs.readFileSync(path.join(import.meta.dirname, 'editor.html'))); return; } let b = ''; q.on('data', (d) => (b += String(d)));
    q.on('end', () => { try { const m = JSON.parse(b) as { name: string; text: string; over?: boolean }, parts = m.name.startsWith(HOME + '\\') ? m.name.slice(HOME.length + 1).split('\\') : [path.basename(files), m.name], name = parts.pop()!, dir = path.join(home, ...parts), f = path.join(dir, /\.\w+$/.test(name) ? name : `${name}.txt`); if (!/^[\p{L}\p{N} _-][\p{L}\p{N} ._-]*$/u.test(name) || parts.length !== 1 || !fs.existsSync(dir) || path.dirname(dir) !== home) throw new Error('no such place'); if (fs.existsSync(f) && !m.over) { r.writeHead(409).end(); return; } fs.writeFileSync(f, m.text); r.writeHead(200).end(); } catch { r.writeHead(400).end(); } });
  }); await new Promise<void>((ok) => { s.listen(0, '127.0.0.1', ok); }); const a = s.address() as { port: number }; return { url: `http://127.0.0.1:${a.port}/`, close: () => { s.closeAllConnections(); s.close(); } };
}

export type StageOptions = { /** folder with the voice files */ models: string; /** the built page */ page: string; /** where lines of the owner are kept */ voices: string; hearing?: string; /** the made voice of the owner */ voice?: string; /** the whole screen; Jarvis's window takes the last 440 of its width */ size?: readonly [number, number]; /** a wallpaper and a taskbar */ desk?: boolean; /** Jarvis answers only in writing */ silent?: boolean; /** real desktop programs (atspi.ts) in place of the small editor */ programs?: boolean; /** a real Blender, by the name of its program, with a home folder of its own */ blender?: string; /** who picks when no rule knows a sentence (server/pick): off, words, jev or local, and the port of a model that runs already */ pick?: { way: string; buttons?: boolean; jevPort?: number; localPort?: number; limitMs?: number } };
export class Stage {
  readonly work: string; readonly screen: Screen; readonly sound: Sound; readonly owner: Owner; readonly hands: StageHands; readonly browser: Chrome; readonly events: PageEvent[] = []; private truth: Truth; private note: Truth; private files: string; private ends: (() => unknown)[] = []; private progs: Program[]; private jarvis: Chrome; private real?: Desk;
  api!: Awaited<ReturnType<typeof pairedPage>>['api']; app!: Awaited<ReturnType<typeof testApp>>; /** fills `more` at each look */ extra?: () => unknown; /** stands for the programs Windows opens a file with */ readonly viewer: Chrome; /** the true scene in Blender, told by Blender itself. For the judge only: Jarvis never gets it */ scene: () => unknown = () => undefined;
  private constructor(work: string, screen: Screen, sound: Sound, o: StageOptions, desk: { url: string }, files: string, real?: Desk) {
    this.real = real; this.work = work; this.screen = screen; this.sound = sound; this.files = files; this.owner = new Owner(o.voices, o.models, o.voice); const place = [`--window-position=0,0`, `--window-size=${screen.size[0] - screen.side},${screen.size[1] - screen.low}`];
    this.browser = new Chrome(screen, path.join(work, 'browser'), [...place, '--autoplay-policy=no-user-gesture-required']); const editor = new Chrome(screen, path.join(work, 'editor'), ['--window-position=120,90', '--window-size=820,600', `--app=${desk.url}`]); this.jarvis = new Chrome(screen, path.join(work, 'jarvis'), ['--class=JarvisPage', `--app=${desk.url}blank`, '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--window-position=${screen.size[0] - screen.side},0`, `--window-size=${screen.side},${screen.size[1]}`]);
    this.viewer = new Chrome(screen, path.join(work, 'viewer'), ['--window-position=60,40', '--window-size=1000,760', '--allow-file-access-from-files']);
    // The browser says "Google Chrome for Testing" in its title; the owner's says "Google Chrome". Jarvis is told the second one, because that is the browser it stands for.
    this.progs = [{ start: 'Google Chrome', app: 'chrome.exe', path: 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', class: 'Chrome_WidgetWin_1', chrome: this.browser, kind: 'browser', title: (t) => t.replace(/ [-–—] (Google Chrome for Testing|Chromium)$/, ' - Google Chrome') }, ...(real?.programs ?? [{ start: 'Notepad', app: 'notepad.exe', path: 'C:\\Program Files\\WindowsApps\\Notepad\\Notepad.exe', class: 'Notepad', chrome: editor, kind: 'editor' as const }]), { app: 'jarvis.exe', path: 'C:\\Jarvis\\jarvis.exe', class: 'JarvisApp', chrome: this.jarvis, kind: 'jarvis' }, { start: 'Photos', app: 'photos.exe', path: 'C:\\Program Files\\WindowsApps\\Photos\\Photos.exe', class: 'PhotosApp', chrome: this.viewer, kind: 'editor' }];
    if (o.blender) { const [bin, , v = '4.0'] = [o.blender, 0, /\d+\.\d+/.exec(String(spawnSync(o.blender, ['--version'], { env: { ...process.env, HOME: work } }).stdout))?.[0]], out = path.join(work, 'blender.json'), home = path.dirname(files);
      this.progs.push({ start: `Blender ${v}`, app: 'blender.exe', path: `C:\\Program Files\\Blender Foundation\\Blender ${v}\\blender.exe`, class: 'GHOST_WindowClass', kind: 'canvas', owns: (w) => w.class === 'Blender', launch: async () => { screen.run('nice', ['-n', '0', bin, '--window-geometry', '0', '0', String(screen.size[0] - screen.side), String(screen.size[1] - screen.low), '--python', path.join(import.meta.dirname, 'blender-judge.py')], { HOME: home, LIBGL_ALWAYS_SOFTWARE: '1', /* as on a laptop that has run Blender before: what the drawing part compiled is kept */ MESA_SHADER_CACHE_DIR: path.join(os.tmpdir(), 'jarvis-stage-shaders'), JUDGE_OUT: out }); } }); this.scene = () => { try { return JSON.parse(fs.readFileSync(out, 'utf8')) as unknown; } catch { return undefined; } }; }
    this.hands = new StageHands(screen, this.progs, sound, { real: path.dirname(files), win: HOME }); this.truth = new Truth(this.browser); this.note = new Truth(editor);
  }
  static async open(o: StageOptions): Promise<Stage> {
    const work = tempDir(), screen = await Screen.open(work, o.size, 440, o.programs ? full((o.size?.[1] ?? 900) - (o.desk ? 46 : 0), (o.size?.[0] ?? 2040) - 440) : undefined, o.desk, o.blender ? dots(work) : undefined); let s: Stage | undefined;
    try {
      const sound = await Sound.open(screen, path.join(work, 'sound')), home = path.join(work, 'home'), files = path.join(home, 'Documents'); for (const f of ['Desktop', 'Documents', 'Downloads', 'Pictures']) fs.mkdirSync(path.join(home, f), { recursive: true }); const d = await desk(home, files), like = path.join(work, 'browser', 'Default'); fs.mkdirSync(like, { recursive: true }); fs.writeFileSync(path.join(like, 'Preferences'), JSON.stringify({ download: { default_directory: path.join(home, 'Downloads'), prompt_for_download: false }, savefile: { default_directory: path.join(home, 'Downloads') } })); const real = o.programs ? await Desk.open(screen, work, { real: home, win: HOME }) : undefined; s = new Stage(work, screen, sound, o, d, files, real); s.ends.push(() => { d.close(); real?.close(); });
      const was = process.env.HOME; process.env.HOME = home; if (o.programs) s.ends.push(asWindows(work, home)); s.ends.push(() => { if (was === undefined) delete process.env.HOME; else process.env.HOME = was; }); // Jarvis finds the owner's folders there, and never those of this machine
      s.opens(); const models = path.join(work, 'models'); fs.mkdirSync(models); for (const m of fs.readdirSync(o.models)) if (fs.statSync(path.join(o.models, m)).isDirectory()) fs.symlinkSync(path.join(o.models, m), path.join(models, m)); // the files stay as they are
      const app = await testApp(await parts(s.hands), path.join(work, 'data'), { webDist: o.page, modelsDir: models }); s.ends.push(() => app.close()); const owner = await pairedPage(app); s.api = owner.api; s.app = app;
      await s.api('PATCH', '/api/settings', { owner: { name: 'Sam', place: '', language: 'en' }, look: { quality: 'still' }, voice: { sttModel: o.hearing ?? 'moonshine-base', voiceId: 'jarvis', ...(o.silent ? { speakReplies: false } : {}) }, ...(o.pick ? { pick: o.pick } : {}) });
      await s.jarvis.open(undefined, {}); await s.window(app.link()); await s.listen(); return s;
    } catch (e) { if (s) await s.close(); else await screen.close(); throw e; }
  }
  onClose(f: () => unknown): void { this.ends.push(f); }
  /** Files Jarvis opens: the laptop would start its own program, here the viewer shows them. Jarvis calls the same command as on any Linux computer. */
  readonly opened: string[] = [];
  private opens(): void {
    const bin = path.join(this.work, 'bin'), list = path.join(this.work, 'opened'); fs.mkdirSync(bin); fs.writeFileSync(list, ''); fs.writeFileSync(path.join(bin, 'xdg-open'), `#!/bin/sh\nprintf '%s\\n' "$1" >> '${list}'\n`, { mode: 0o755 }); const was = [process.env.PATH, process.env.DISPLAY]; process.env.PATH = `${bin}:${was[0]}`; process.env.DISPLAY = this.screen.name;
    const t = setInterval(() => { for (const f of fs.readFileSync(list, 'utf8').split('\n').filter(Boolean).slice(this.opened.length)) { this.opened.push(f); if (!this.real?.shows(f)) void this.viewer.open(`--app=${this.framed(f)}`); } }, 60); this.ends.push(() => { clearInterval(t); process.env.PATH = was[0]; if (was[1] === undefined) delete process.env.DISPLAY; else process.env.DISPLAY = was[1]; });
  }
  /** Something of the page on show in the browser, read past Jarvis. */
  async page<T>(js: string): Promise<T | undefined> { return this.truth.ask<T>(js); }
  /** The words of Jarvis's own window, as the owner sees them. */
  /** One file as Photos or a player shows it: its name as the title and nothing of the stage's own folders. The title gets its "ready" mark only when the picture, the clip or the paper is really there, and `viewed` tells that. */
  private framed(f: string): string {
    const name = path.basename(f), u = pathToFileURL(f).href, t = JSON.stringify(name), page = path.join(this.work, `view-${++this.views}.html`), css = 'position:fixed;inset:0;width:100%;height:100%;border:0;object-fit:contain';
    const inner = /\.(jpe?g|png|webp|gif)$/i.test(f) ? `<img src="${u}" style="${css}" onload="ok()">` : /\.(mp4|webm|mov|mkv)$/i.test(f) ? `<video src="${u}" style="${css}" autoplay muted loop onplaying="ok()"></video>` : `<iframe src="${u}" style="${css};background:#fff" onload="ok()"></iframe>`;
    fs.writeFileSync(page, `<!doctype html><meta charset="utf-8"><title></title><body style="background:#111"><script>document.title=${t.replace(/</g, '\\u003c')};function ok(){document.body.dataset.ready=document.title}</script>${inner}`); return pathToFileURL(page).href;
  }
  private views = 0; private glass?: Truth;
  /** Names of the files that stand in the viewer and are really shown there. */
  async viewed(): Promise<string[]> { if (!this.opened.length) return []; this.glass ??= new Truth(this.viewer); return this.glass.all(`document.body?.dataset.ready??''`); }
  async shown(): Promise<string> { return (await this.jarvis.tools!.value<string>(this.jarvis.tabs[0]!.session, `document.body.innerText`)) ?? ''; }
  /** A real click on a button of Jarvis's window, as soon as it can be pressed. */
  async press(name: string): Promise<boolean> {
    const d = this.jarvis.tools!, t = this.jarvis.tabs[0]!.session, find = `[...document.querySelectorAll('button')].find(b=>b.innerText.trim()===${JSON.stringify(name)}&&!b.disabled)`; for (let i = 0; !(await d.value<boolean>(t, `!!${find}`)); i++) { if (i > 60) return false; await nap(50); }
    await d.value(t, `(()=>{${find}.scrollIntoView({block:'center'});return 1})()`); const own = (await this.screen.windows()).find((x) => x.pid === this.jarvis.pid); if (own) await this.screen.raise(own.id);
    // The card may still slide into its place. A person presses where the button is then, and once more when nothing came of it.
    for (let n = 0, was = ''; n < 3; n++) {
      let b: [number, number] | undefined; for (let i = 0; i < 20; i++) { const now = (await d.value<string>(t, `(()=>{const b=${find}?.getBoundingClientRect();return b?JSON.stringify([screenX+(outerWidth-innerWidth)/2+b.x+b.width/2,screenY+outerHeight-innerHeight+b.y+b.height/2]):''})()`)) ?? ''; if (now && now === was) { b = JSON.parse(now) as [number, number]; break; } was = now; await nap(90); } if (!b) return n > 0;
      await this.screen.click(Math.round(b[0]), Math.round(b[1])); for (let i = 0; i < 12; i++) { await nap(80); if (!(await d.value<boolean>(t, `!!${find}`))) return true; }
    } return false; // something lies over it
  }
  /** Jarvis's own page, narrow, at the right. What it gets from the server is written down as it arrives. */
  private async window(link: string): Promise<void> {
    const d = this.jarvis.tools!; for (let i = 0; !this.jarvis.tabs.length; i++) { if (i > 100) throw new Error('The window of Jarvis did not open.'); await nap(50); } const s = this.jarvis.tabs[0]!.session, was = d.on;
    d.on = (m, p, x) => { was(m, p, x); if (m !== 'Network.webSocketFrameReceived' || p.response?.opcode !== 1) return; try { const e = JSON.parse(p.response.payloadData as string) as PageEvent; e.at = Date.now(); this.events.push(e); } catch { /* not ours */ } }; await d.ask('Network.enable', {}, s); await d.ask('Page.navigate', { url: link }, s);
    for (let i = 0; !(await d.value<boolean>(s, `!!document.querySelector('.composer .mic')`)); i++) { if (i > 200) throw new Error('The page of Jarvis did not open.'); await nap(100); }
  }
  /** A real click on the microphone button, then until Jarvis waits for its name. */
  private async listen(): Promise<void> {
    await this.api('POST', '/api/voice/download', {}); await nap(500); const d = this.jarvis.tools!, s = this.jarvis.tabs[0]!.session, press = async (): Promise<void> => { const b = JSON.parse((await d.value<string>(s, `(()=>{const b=document.querySelector('.composer .mic').getBoundingClientRect();return JSON.stringify([screenX+(outerWidth-innerWidth)/2+b.x+b.width/2,screenY+outerHeight-innerHeight+b.y+b.height/2])})()`)) ?? '[0,0]') as [number, number]; await this.screen.click(Math.round(b[0]), Math.round(b[1])); }; await press();
    let state = ''; for (let i = 0; i < 700; i++) { state = await this.state(); if (/^(waiting|listening)$/.test(state)) { await this.screen.tool('xdotool', ['mousemove', '580', '520']); return; } if (state === 'off' && i && i % 100 === 0) await press(); /* the page was not ready for the first click */ await nap(100); } throw new Error(`Jarvis does not listen (${state}): ${JSON.stringify((await this.api('GET', '/api/voice')).body).slice(0, 500)}`);
  }
  /** The owner writes to Jarvis instead of speaking: a real click into its box, real keys, Enter. For words the speech engine cannot hear. Gives the moments of the click and of the Enter. */
  async write(text: string): Promise<{ start: number; end: number }> {
    const start = Date.now(), d = this.jarvis.tools!, t = this.jarvis.tabs[0]!.session, b = JSON.parse((await d.value<string>(t, `(()=>{const b=document.querySelector('.composer textarea').getBoundingClientRect();return JSON.stringify([screenX+(outerWidth-innerWidth)/2+b.x+b.width/2,screenY+outerHeight-innerHeight+b.y+b.height/2])})()`)) ?? '[0,0]') as [number, number];
    const own = (await this.screen.windows()).find((x) => x.pid === this.jarvis.pid); if (own) await this.screen.raise(own.id); // as a person does who writes: Jarvis first, also when a video covers the whole screen. A click through that video would write into the site.
    await this.screen.click(Math.round(b[0]), Math.round(b[1])); await nap(150); await this.screen.type(text); await nap(250); const end = Date.now(); await this.screen.chord('enter'); return { start, end };
  }
  /** What the stand-in shows Jarvis of the front window now: to see why a step went wrong. */
  async view(): Promise<unknown> { return this.hands.ask('list', { items: true, max: 3000 }); }
  async state(): Promise<string> { return ((await this.api<{ status?: { state?: string } }>('GET', '/api/voice')).body.status?.state ?? ''); }
  /** How long Jarvis still listens without its name, in milliseconds. */
  left(): number { const e = this.events.findLast((e) => e.type === 'voice.turn' && e.do === 'listen'); return e ? e.at + Number(e.ms ?? 0) - Date.now() : 0; }
  /** Waits until Jarvis is silent and has nothing more to say. */
  async quiet(ms = 30_000): Promise<void> { let calm = 0; for (const end = Date.now() + ms; Date.now() < end && calm < 3; await nap(80)) calm = /^(waiting|listening)$/.test(await this.state()) ? calm + 1 : 0; }
  /** The owner's home folder on disk, thrown away with the stage. */
  get home(): string { return path.dirname(this.files); }
  /** The real state of the screen, never what Jarvis or its stand-in for the hands believes. */
  async look(deep = false): Promise<Seen> {
    const [p, w, e, v, more] = await Promise.all([this.truth.pages(), this.screen.windows(), this.note.text().catch(() => undefined), this.sound.level(), this.extra?.()]), shown = p.filter((x) => x.v === 'visible'), of = (y: (typeof w)[number]): (typeof p)[number] | undefined => { const n = shown.map((x) => away(x.bounds, y, x.t)); return shown[n.indexOf(Math.min(...n))]; }, web = w.find((x) => !x.min && x.pid === this.browser.pid), on = (web && of(web)) ?? shown[0], name = (x: XWin): string => this.progs.find((p) => (p.owns ? p.owns(x) : p.chrome!.pid === x.pid))?.start ?? 'Jarvis';
    return { url: on?.u ?? '', title: on?.t ?? '', top: on?.y ?? 0, end: on?.e ?? 0, media: on?.m ?? [], full: on?.f ?? false, zoom: on?.z ?? 100, born: on?.o ?? 0, query: on?.q ?? '', wholeScreen: !!w.find((x) => !x.min && name(x) !== 'Jarvis')?.full, wall: on?.w ?? '', videos: on?.l ?? [], tabs: p.map((x) => ({ url: x.u, title: x.t })), windows: w.filter((x) => !x.min).map((x) => name(x)).filter((x) => x !== 'Jarvis'), area: [this.screen.size[0] - this.screen.side, this.screen.size[1] - this.screen.low], panes: w.filter((x) => !x.min && name(x) !== 'Jarvis').map((x) => { const g = x.pid === this.browser.pid ? of(x) : undefined; return { app: name(x), rect: x.rect, url: g?.u ?? '', title: g?.t ?? x.title, top: g?.y ?? 0, media: g?.m ?? [], wall: g?.w ?? '', tabs: g ? p.filter((z) => z.win === g.win).length : 0 }; }), wide: w.find((x) => !x.min && name(x) !== 'Jarvis')?.rect[2] ?? 0, ...(e ? { editor: e } : {}), files: Object.fromEntries(fs.readdirSync(this.files, { withFileTypes: true }).filter((d) => d.isFile() && (!this.real || /\.txt$/i.test(d.name))).map(({ name: f }) => [f, fs.readFileSync(path.join(this.files, f), 'utf8')])), home: this.home, screen: this.screen.name, ...(deep && this.real ? await this.told(w.find((x) => !x.min && name(x) !== 'Jarvis'), name) : {}), volume: v.level, mute: v.mute, ...(more === undefined ? {} : { more }) };
  }
  private async told(w: XWin | undefined, name: (w: XWin) => string): Promise<Partial<Seen>> {
    if (!w || !this.progs.some((p) => p.desk && p.owns?.(w))) return {}; const r = await this.real!.read(w, true).catch(() => undefined); return r ? { desk: { ...(r.looks ? { looks: r.looks } : {}), app: name(w), title: r.title ?? w.title, text: r.ctls.filter((c) => c.role === 'document' || (c.role === 'edit' && /^text editor$/i.test(c.name))).map((c) => c.full).join('\n'), items: r.ctls.map((c) => ({ role: c.role, name: c.name, value: c.full, state: c.state })) } } : {};
  }
  async close(): Promise<void> { this.truth.close(); this.glass?.close(); this.note.close(); this.hands.close(); for (const f of this.ends.reverse()) await Promise.resolve(f()).catch(() => {}); this.browser.close(); for (const p of this.progs) p.chrome?.close(); await nap(400); await this.screen.close(); await fs.promises.rm(this.work, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }).catch(() => {}); }
}
