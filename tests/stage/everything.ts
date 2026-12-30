/**
 * The whole computer in one go: the wallpaper, the sound, a film, Excel, PowerPoint, Paint, a folder, and a scene built in Blender, one spoken order after the other.
 *   npx tsx tests/stage/chain.ts everything --programs --clean --silent --models=… --out=…
 * Every step has its own judge, the same ones the single chains use. The film is Creative Commons (video.blender.org), the wallpapers are free pictures with their makers in Sources.txt.
 */
import fs from 'node:fs';
import path from 'node:path';
import { APPS, SETUP } from './apps.ts';
import { BLEND } from './blender-chain.ts';
import type { Step } from './chain.ts';
import { sides } from './split.ts';
import type { Seen, Stage } from './stage.ts';
import type { Task } from './tasks.ts';

type More = { root: string; desk: string[]; makers: string; /** all windows are out of the way */ bare: boolean; blend?: unknown }; const more = (n: Seen): More => n.more as More, is = (ok: boolean, or: string): true | string => ok || or;
const film = (n: Seen): boolean => /^https:\/\/video\.blender\.org\/(?:w|videos\/watch)\//.test(n.url), runs = (n: Seen): boolean => n.media.some((m) => !m.paused && m.at > 0);
/** The window system gives the picture behind everything a new number whenever it is changed. */
const wall = (say: string): Step => ({ say, settle: 25_000, right: (n, w) => is(!!more(n).root && more(n).root !== more(w).root, 'the wallpaper is the same as before') });
const read = (f: string): string => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const setup = (s: Stage): void => {
  SETUP.deck!(s.home); fs.mkdirSync(path.join(s.home, 'Desktop'), { recursive: true });
  // Who made the pictures of the wallpaper: needed wherever the film is shown.
  s.extra = async (): Promise<More> => ({ root: (/0x[0-9a-f]+/.exec(await s.screen.tool('xprop', ['-root', '_XROOTPMAP_ID'])) ?? [''])[0], desk: fs.readdirSync(path.join(s.home, 'Desktop')), bare: / = 1/.test(await s.screen.tool('xprop', ['-root', '_NET_SHOWING_DESKTOP'])), makers: read(path.join(s.home, 'Pictures/Jarvis/Sources.txt')), blend: s.scene() });
};
const B = APPS.budget!;
const steps: Step[] = [
  wall('change my wallpaper to a mountain lake'), { say: 'set the volume to 40', right: (n) => is(Math.round(n.volume) === 40, `the volume is ${n.volume}`) },
  { say: 'open blender video and play the first video', settle: 15_000, right: (n) => is(film(n) && runs(n), `on show is ${n.url}`) }, { say: 'make it full screen', settle: 4000, right: (n) => is(n.full, 'the video does not fill the screen') }, { say: 'exit full screen', settle: 4000, right: (n) => is(!n.full, 'the video still fills the screen') }, { say: 'pause the video', right: (n) => is(film(n) && !runs(n), 'it still plays') },
  { say: 'make a folder called Launch on the desktop', right: (n) => is(more(n).desk.some((d) => /^launch$/i.test(d)), `on the desktop: ${more(n).desk.join(', ')}`) },
  ...B.slice(0, -3), { ...B.at(-1)!, say: 'make the header blue, make a chart and save it as budget', settle: 12_000 }, ...APPS.deck!,
  { say: 'put Excel and PowerPoint side by side', settle: 4000, right: sides(['left', /^Excel$/], ['right', /^PowerPoint$/]) },
  { ...APPS.picture![2]!, say: 'open Paint, draw a house and colour it red', settle: 12_000 }, ...BLEND.blenderscene!.steps,
  { say: 'show the desktop', settle: 4000, right: (n) => is(more(n).bare, 'windows still cover it') }, wall('change my wallpaper to the milky way'), wall('change my wallpaper back'),
];
export const ALL: Record<string, Task> = { everything: { what: 'The whole computer by voice, in one go. Films of Blender Studio: CC BY', setup, steps } };
