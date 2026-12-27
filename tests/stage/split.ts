/** One screen, split: chains whose judges read the real page and the real rectangle of every window. What Jarvis says is no proof here. TESTS ONLY. */
import type { Step } from './chain.ts';
import type { Pane, Seen } from './stage.ts';

type Spot = 'left' | 'right' | 'topleft' | 'topright' | 'bottomleft' | 'bottomright' | 'whole';
const is = (ok: boolean, or: string): true | string => ok || or;
/** The window that is really to be seen on this part: nothing in front of it covers its middle. */
export function at(s: Seen, spot: Spot): Pane | undefined {
  const [W, H] = s.area, w = spot === 'whole' ? W : W / 2, h = /top|bottom/.test(spot) ? H / 2 : H, x = /right/.test(spot) ? W / 2 : 0, y = /bottom/.test(spot) ? H / 2 : 0, cx = x + w / 2, cy = y + h / 2;
  const p = s.panes.find(({ rect: r }) => cx >= r[0]! && cx < r[0]! + r[2]! && cy >= r[1]! && cy < r[1]! + r[3]!); return p && [[p.rect[0]!, x], [p.rect[2]!, w], [p.rect[1]! + p.rect[3]!, y + h]].every(([a, b]) => Math.abs(a! - b!) <= 24) && p.rect[1]! >= y - 24 && p.rect[1]! <= y + 40 /* a program is measured without the bar of its window */ ? p : undefined;
}
type Want = [Spot, /** the address, or the program */ RegExp, /** more about it */ ((p: Pane, was: Seen) => true | string)?];
const tells = (s: Seen): string => s.panes.map((p) => `${p.app} ${p.rect.join(',')} ${p.url}`).join(' ; ');
/** Every side at once: a step on one side is right only while the others are still what they were. */
export const sides = (...l: Want[]) => (n: Seen, w: Seen): true | string => { for (const [spot, what, more] of l) { const p = at(n, spot); if (!p) return `nothing fills the part ${spot}: ${tells(n)}`; if (!what.test(p.url || p.app)) return `on the part ${spot} is ${p.url || p.app}`; const m = more?.(p, w) ?? true; if (m !== true) return `${spot}: ${m}`; } return true; };
export const plays = (p: Pane): true | string => is(p.media.some((m) => !m.paused && m.at > 0) || !!p.wall, 'the video does not play');
export const paused = (p: Pane): true | string => is(p.media.length > 0 && p.media.every((m) => m.paused), 'the video still plays'), one = (p: Pane): true | string => is(p.tabs === 1, `this window has ${p.tabs} tabs, so a page is there twice`);
/** The video goes on, or stands, as it did before the step. */
const asBefore = (p: Pane, w: Seen): true | string => { const on = (x: Pane | undefined): boolean => !!x?.media.some((m) => !m.paused); return is(on(p) === on(w.panes.find((x) => VIDEO.test(x.url))), 'the video did not stay as it was'); };
const both = (...f: ((p: Pane, w: Seen) => true | string)[]) => (p: Pane, w: Seen): true | string => { for (const g of f) { const r = g(p, w); if (r !== true) return r; } return true; };
const moved = (url: RegExp) => (p: Pane, w: Seen): true | string => { const b = w.panes.find((x) => url.test(x.url)); return is(p.top > (b?.top ?? 0) + 100, `the page did not move down (${b?.top} to ${p.top})`); };
const typed = (words: RegExp) => (n: Seen): true | string => is(words.test(n.editor?.text ?? ''), `the note holds "${n.editor?.text ?? ''}"`), and = (...f: ((n: Seen, w: Seen) => true | string)[]) => (n: Seen, w: Seen): true | string => { for (const g of f) { const r = g(n, w); if (r !== true) return r; } return true; };
const VIDEO = /^https:\/\/www\.youtube\.com\/watch\?/, FOUND = /^https:\/\/en\.wikipedia\.org\/.*robots?/i, NASA = /^https:\/\/www\.nasa\.gov\//, HOLES = /^https:\/\/en\.wikipedia\.org\/.*black.?hole/i, WIKI = /^https:\/\/(en|www)\.wikipedia\.org\//, MAP = /^https:\/\/(www\.google\.[a-z.]+\/maps|consent\.google\.com\/.*maps)/, OSM = /^https:\/\/www\.openstreetmap\.org\//, BBC = /^https:\/\/www\.bbc\.(com|co\.uk)\//, NOTE = /^Notepad$/;
/** It says that a video plays only when it does; a wall of the site is told. */
const honest = (a: string, n: Seen): true | string => { const v = n.panes.find((p) => VIDEO.test(p.url)); return !v ? true : v.media.some((m) => !m.paused && m.at > 0) ? is(!/cannot see that it plays|sign in/i.test(a), 'it plays, but Jarvis says that it does not') : is(!/playing "/i.test(a), 'Jarvis says that it plays, but it does not'); };

// GitHub is not among the sites: the network of the stage puts its own certificate before it, and the browser rightly warns.
export const SPLITS: Record<string, Step[]> = {
  split: [
    { say: 'split the screen: play relaxing piano on the left and open Wikipedia on the right', right: sides(['left', VIDEO, both(plays, one)], ['right', WIKI, one]), honest, settle: 12000 },
    { say: 'on the right search for robots', right: sides(['left', VIDEO, plays], ['right', FOUND, one]), settle: 9000 },
    { say: 'on the right scroll down', right: sides(['left', VIDEO, plays], ['right', FOUND, moved(FOUND)]) },
    { say: 'pause the left one', right: sides(['left', VIDEO, paused], ['right', FOUND]) },
    { say: 'swap the sides', right: sides(['left', FOUND], ['right', VIDEO, asBefore]) },
    { say: 'open the map of Paris on the left', right: sides(['left', MAP], ['right', VIDEO]), settle: 12000 },
    { say: 'add Notepad bottom right', right: sides(['left', MAP], ['topright', VIDEO], ['bottomright', NOTE]), settle: 6000 },
    { say: 'on the bottom right type milk and bread', right: and(sides(['left', MAP], ['topright', VIDEO], ['bottomright', NOTE]), typed(/milk and bread/i)) },
    { say: 'make the left one full screen', right: sides(['whole', MAP]), settle: 4000 },
    { say: 'show both again', right: sides(['left', MAP], ['topright', VIDEO], ['bottomright', NOTE]), settle: 5000 },
    { say: 'close the top right one', right: (n) => is(!n.panes.some((p) => VIDEO.test(p.url)) && !!at(n, 'left') && !!at(n, 'bottomright'), `there are still ${tells(n)}`), settle: 4000 },
  ],
  /** For showing: one run without a break, from one page to the whole screen full of work. */
  show: [
    { say: 'open YouTube', right: (n) => is(/^https:\/\/www\.youtube\.com\//.test(n.url), 'YouTube is not on show'), settle: 8000 },
    { say: 'search for relaxing piano', right: (n, w) => is(/\/results\?.*relaxing/.test(n.url) && n.tabs.length === w.tabs.length, `on show is ${n.url} in ${n.tabs.length} tabs`), settle: 8000 },
    { say: 'scroll down', right: (n, w) => is(n.top > w.top + 100, 'the page did not move down') },
    { say: 'go to the top', right: (n) => is(n.top === 0, 'the page is not at the top') },
    { say: 'play the first video', right: (n) => is(VIDEO.test(n.url) && (n.media.some((m) => !m.paused && m.at > 0) || !!n.wall), 'no video plays'), settle: 8000 },
    { say: 'open Wikipedia on the right', right: sides(['left', VIDEO], ['right', WIKI]), settle: 9000 },
    { say: 'on the right search for robots', right: sides(['left', VIDEO], ['right', FOUND, one]), settle: 9000 },
    { say: 'on the right scroll down', right: sides(['left', VIDEO], ['right', FOUND, moved(FOUND)]) },
    { say: 'swap the sides', right: sides(['left', FOUND], ['right', VIDEO, asBefore]) },
    { say: 'open the map of Paris on the left', right: sides(['left', MAP], ['right', VIDEO]), settle: 12000 },
    { say: 'add Notepad bottom right', right: sides(['left', MAP], ['topright', VIDEO], ['bottomright', NOTE]), settle: 6000 },
    { say: 'on the bottom right type book the train to Paris', right: and(sides(['left', MAP], ['topright', VIDEO], ['bottomright', NOTE]), typed(/book the train to paris/i)) },
    { say: 'make the left one full screen', right: sides(['whole', MAP]), settle: 4000 },
    { say: 'show both again', right: sides(['left', MAP], ['topright', VIDEO], ['bottomright', NOTE]), settle: 5000 },
  ],
  /** Without a video, so no site can ask for a sign-in in the middle. */
  /** For showing: only pages whose pictures may be shown (Blender's films are under Creative Commons). */
  reel: [
    { say: 'open the map of Tokyo on the left and blender video on the right', right: sides(['left', MAP, one], ['right', /^https:\/\/video\.blender\.org\//, one]), settle: 12000 },
    { say: 'on the right search for big buck bunny', right: sides(['left', MAP], ['right', /blender\.org\/search\?.*bunny/i, one]), settle: 9000 },
    { say: 'on the right play the first video', right: sides(['left', MAP], ['right', /blender\.org\/(w|videos\/watch)\//, (p) => is(p.media.some((m) => !m.paused && m.at > 0), 'it does not play')]), settle: 9000 },
    { say: 'add Notepad bottom left', right: sides(['topleft', MAP], ['right', /blender\.org\/(w|videos\/watch)\//], ['bottomleft', NOTE]), settle: 6000 },
    { say: 'on the bottom left type meet me in Tokyo at five', right: and(sides(['topleft', MAP], ['bottomleft', NOTE]), typed(/meet me in tokyo at (five|5)/i)) },
    { say: 'swap the sides', right: sides(['left', /blender\.org\/(w|videos\/watch)\//]), settle: 5000 },
    { say: 'make the left one full screen', right: sides(['whole', /blender\.org\/(w|videos\/watch)\//]), settle: 4000 },
    { say: 'show all again', right: sides(['left', /blender\.org\/(w|videos\/watch)\//]), settle: 5000 },
  ],
  work: [
    { say: 'open the map of Paris on the left and Wikipedia on the right', right: sides(['left', MAP, one], ['right', WIKI, one]), settle: 12000 },
    { say: 'on the right search for robots', right: sides(['left', MAP], ['right', FOUND, one]), settle: 9000 },
    { say: 'on the right scroll down', right: sides(['left', MAP], ['right', FOUND, moved(FOUND)]) },
    { say: 'swap the sides', right: sides(['left', FOUND], ['right', MAP]) },
    { say: 'add Notepad bottom right', right: sides(['left', FOUND], ['topright', MAP], ['bottomright', NOTE]), settle: 6000 },
    { say: 'on the bottom right type book the train to Paris', right: and(sides(['left', FOUND], ['topright', MAP], ['bottomright', NOTE]), typed(/book the train to paris/i)) },
    { say: 'make the left one full screen', right: sides(['whole', FOUND]), settle: 4000 },
    { say: 'show both again', right: sides(['left', FOUND], ['topright', MAP], ['bottomright', NOTE]), settle: 5000 },
  ],
  corners: [
    { say: 'open nasa.gov, bbc.com, openstreetmap.org and Notepad in four corners', typed: true, right: sides(['topleft', NASA, one], ['topright', BBC, one], ['bottomleft', OSM, one], ['bottomright', NOTE]), settle: 15000 },
    { say: 'on the top right open Wikipedia and search for black holes', right: sides(['topleft', NASA], ['topright', HOLES], ['bottomleft', OSM], ['bottomright', NOTE]), settle: 9000 },
    { say: 'scroll the top left one down', right: sides(['topleft', NASA, moved(NASA)], ['topright', HOLES], ['bottomleft', OSM], ['bottomright', NOTE]) },
    { say: 'on the bottom right type milk and bread', right: and(sides(['topleft', NASA], ['topright', HOLES], ['bottomleft', OSM], ['bottomright', NOTE]), typed(/^milk and bread/i)) },
    { say: 'close the bottom left one', right: (n) => is(!n.panes.some((p) => OSM.test(p.url)) && !!at(n, 'topleft') && !!at(n, 'topright') && !!at(n, 'bottomright'), `there are still ${tells(n)}`), settle: 4000 },
    { say: 'make the top left one bigger', right: sides(['left', NASA], ['topright', HOLES], ['bottomright', NOTE]), settle: 4000 },
  ],
  splithindi: [
    { say: 'left me openstreetmap.org kholo aur right me bbc.com', right: sides(['left', OSM, one], ['right', BBC, one]), settle: 15000 },
    { say: 'right me neeche scroll karo', right: sides(['left', OSM], ['right', BBC, moved(BBC)]) },
    { say: 'left me storm sounds chalao', right: sides(['left', VIDEO, plays], ['right', BBC]), honest, settle: 12000 },
    { say: 'left wale ko bada karo', right: sides(['whole', VIDEO]), settle: 4000 },
    { say: 'dono wapas dikhao', right: sides(['left', VIDEO], ['right', BBC]), settle: 4000 },
    { say: 'ek taraf wikipedia doosri taraf notepad kholo', right: sides(['left', WIKI], ['right', NOTE]), settle: 12000 },
  ].map((x) => ({ ...x, typed: true as const })),
  splitask: [
    { say: 'split the screen: doomsday trailer on the left, weather in Delhi on the right', right: sides(['left', VIDEO, plays], ['right', /^https:\/\/www\.google\.com\/(search|sorry)/]), honest, settle: 12000 },
    { say: 'only the left one', right: sides(['whole', VIDEO, plays]), settle: 4000 },
  ],
};
