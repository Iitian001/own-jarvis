/** A pretend screen with real sizes and as many browser windows as are started, for tests of the split screen. */
import type { FakeWin } from './fake-desk.ts';
import { FakeBrowser, youtube, type Clip } from './practice.ts';
import { rig, type Rig } from './web-rig.ts';

export const SCREEN: [number, number] = [1600, 900];
export type SplitRig = Rig & { /** every browser window, in the order it came */ browsers: FakeBrowser[]; /** which window fills this part of the screen, seen from the front */ at(x: number, y: number): FakeWin | undefined; /** the address shown by that window */ url(x: number, y: number): string | undefined; browser(w: FakeWin | undefined): FakeBrowser };
export const CLIPS: Clip[] = [{ title: 'lofi hip hop radio', id: 'lofiRadio01' }, { title: 'Doomsday Official Trailer', id: 'doomsday001' }];
/** `open`: the browser with one page is there already, as on most laptops. */
export async function splitRig(open = true): Promise<SplitRig> {
  const r = await rig(['pass'], ['Google Chrome', 'Calculator', 'Notepad', 'Settings', 'File Explorer', 'Paint']), { d } = r, browsers = [r.b]; d.screen = SCREEN; d.win('explorer.exe', 'Program Manager', [], { class: 'Progman', rect: [0, 0, ...SCREEN] }); r.b.w.rect = [100, 50, 1100, 760]; d.wins = [r.b.w, ...d.wins.filter((x) => x !== r.b.w)];
  const sites = (b: FakeBrowser) => (url: string) => (/[?&]q=denied\b/.test(url) ? { name: 'Access denied', draw: (put: Parameters<ReturnType<typeof youtube>>[0]) => { put('h', 'text', 'Access denied', [20, 20, 400, 30]); } } : /youtube\.com/.test(url) ? { name: url.includes('search_query') ? 'results - YouTube' : 'YouTube', draw: video(b, youtube(d, CLIPS, () => b.tab)) } : { name: `Welcome to ${new URL(url).hostname}${new URL(url).search ? ', found' : ''}`, draw: (put: Parameters<ReturnType<typeof youtube>>[0]) => { put('h', 'text', 'Welcome to this page', [20, 20, 400, 30]); } });
  r.b.sites = sites(r.b); if (!open) { browsers.length = 0; d.wins = d.wins.filter((x) => x !== r.b.w); }
  const more = (): FakeBrowser => { const b = new FakeBrowser(d); b.sites = sites(b); b.add(b.blank, 'New Tab'); b.w.rect = [60 + browsers.length * 30, 40, 1100, 760]; browsers.push(b); return b; }; d.on1['app:Google Chrome'] = more;
  /* A private window of that browser. An address given to Windows never goes there, as in the real ones: it goes to the ordinary window used last. */
  const veil = (): boolean => { const b = new FakeBrowser(d); b.sites = sites(b); b.add(b.blank, 'New Incognito tab', (put) => { put('t', 'text', 'You’ve gone Incognito', [300, 100, 300, 40]); }); b.masked = true; b.w.rect = [90 + browsers.length * 30, 60, 1100, 760]; browsers.push(b); return true; };
  const key = d.web!.key; d.web = { key: (k) => (k === 'ctrl+shift+n' && browsers.some((x) => x.w === d.front) ? veil() : key(k)), open: (u) => { const open1 = browsers.filter((x) => !x.masked), b = open1.find((x) => x.w === d.wins.find((w) => open1.some((y) => y.w === w))) ?? more(); if (b.tabs.length === 1 && b.tab!.url === b.blank && b.w === d.front && browsers.length === 1 && !open) b.tabs = []; b.opened.push(u); d.wins = [b.w, ...d.wins.filter((x) => x !== b.w)]; b.add(u); } };
  const at = (x: number, y: number): FakeWin | undefined => d.wins.find((w) => { const q = w.rect; return !w.min && !!q && x >= q[0] && x < q[0] + q[2] && y >= q[1] && y < q[1] + q[3]; });
  return { ...r, browsers, at, url: (x, y) => at(x, y)?.url, browser: (w) => browsers.find((b) => b.w === w)! };
}
/** The page of a video has a player that can stop, like the real one. */
const playing = new WeakMap<object, boolean>();
function video(b: FakeBrowser, draw: ReturnType<typeof youtube>): ReturnType<typeof youtube> { return (put) => { const t = b.tab!; if (!/\/watch/.test(t.url)) return draw(put); const on = playing.get(t) ?? true, p = put('pause', 'button', on ? 'Pause (k)' : 'Play (k)', [20, 600, 40, 40]); p.on = () => { playing.set(t, !on); }; }; }
export const plays = (b: FakeBrowser): boolean => /\/watch/.test(b.tab?.url ?? '') && (playing.get(b.tab!) ?? true);
export const run = async (f: (r: SplitRig) => Promise<void>, open = true): Promise<void> => { const r = await splitRig(open); try { await f(r); } finally { await r.app.close(); } };
