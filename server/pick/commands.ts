/**
 * What a picker may choose for a sentence that the grammar did not understand: real commands of the instant lane, each as the sentence the grammar itself knows for it.
 * So a pick can never be anything new: its sentence goes through instant() like one the owner typed. Not in the list, on purpose: sending, buying, deleting, closing, saving,
 * pasting, reloading (a filled form would be lost), locking, passwords and shell. A command that needs the owner's own words (a search, a message, a name) is not here either.
 */
import { instant, type Act, type Ctx } from '../fastlane/grammar.ts';
import { SITES } from '../fastlane/sites.ts';
import { clean, sim } from '../fastlane/text.ts';

const squash = (s: string): string => clean(s).replace(/[^\p{L}\p{N}]/gu, '');
export type Choice = { id: string; /** what the grammar takes it as */ run: string; /** what the model reads, and what the owner is told */ about: string };
const c = (id: string, run: string, about: string): Choice => ({ id, run, about });
export const FIXED: readonly Choice[] = [
  c('vol.up', 'volume up', 'sound louder'), c('vol.down', 'volume down', 'sound quieter'), c('vol.max', 'full volume', 'sound to the maximum'), c('vol.mute', 'mute', 'sound off, silent'), c('vol.unmute', 'unmute', 'sound on again'),
  c('media.pause', 'pause the music', 'pause the song or video'), c('media.play', 'resume', 'go on playing the paused song or video'), c('media.next', 'next song', 'next song'), c('media.prev', 'previous song', 'previous song'),
  c('player.full', 'full screen', 'video in full screen'), c('player.window', 'exit full screen', 'leave full screen, video small again'), c('player.ahead', 'skip ahead', 'skip forward in the video'), c('player.back', 'skip back', 'skip back in the video'), c('player.start', 'restart the video', 'video again from the beginning'),
  c('scroll.down', 'scroll down', 'scroll the page down'), c('scroll.up', 'scroll up', 'scroll the page up'), c('scroll.top', 'go to the top', 'go to the top of the page'), c('scroll.bottom', 'go to the bottom', 'go to the end of the page'),
  c('page.back', 'go back', 'back to the previous page'), c('zoom.in', 'zoom in', 'bigger letters, zoom in'), c('zoom.out', 'zoom out', 'smaller letters, zoom out'), c('zoom.reset', 'reset the zoom', 'normal page size, zoom 100 percent'),
  c('tab.new', 'new tab', 'open a new empty browser tab'), c('tab.next', 'next tab', 'next browser tab, to the right'), c('tab.prev', 'previous tab', 'previous browser tab, to the left'), c('tab.reopen', 'reopen the closed tab', 'reopen the browser tab that was closed'),
  c('win.min', 'minimize this window', 'minimize this window'), c('win.max', 'maximize this window', 'make this window as big as the screen'), c('win.left', 'put this window on the left', 'window on the left half of the screen'), c('win.right', 'put this window on the right', 'window on the right half of the screen'), c('win.desktop', 'show the desktop', 'show the desktop'), c('win.other', 'previous window', 'back to the window used before'),
  c('bright.up', 'increase brightness', 'screen brighter'), c('bright.down', 'decrease brightness', 'screen darker'),
  c('folder.downloads', 'open downloads', 'open the folder with downloaded files'), c('folder.documents', 'open documents', 'open the folder with documents'),
  c('set.bluetooth', 'open bluetooth settings', 'open the Bluetooth settings'), c('set.wifi', 'open wifi settings', 'open the WiFi settings'), c('set.display', 'open display settings', 'open the display settings'), c('set.sound', 'open sound settings', 'open the sound settings'),
];
/** The programs and services whose name, or nearly their name, is in the sentence: up to four of them. Only names this laptop knows; a word that sounds like none adds nothing. */
export function named(said: string, x: Ctx): Choice[] {
  const w = said.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean), bits: string[] = []; for (let n = 1; n <= 3; n++) for (let i = 0; i + n <= w.length; i++) { const b = w.slice(i, i + n).join(''); if (b.length > 3) bits.push(b); }
  const all = new Map<string, string>(); for (const a of x.apps) all.set(squash(a), a); for (const s of SITES) if (!all.has(squash(s.name))) all.set(squash(s.name), s.name);
  const score = (n: string): number => { const parts = [squash(n), ...n.toLowerCase().split(' ').slice(-1).filter((p) => p.length > 3)]; return Math.max(...parts.flatMap((p) => bits.map((b) => (Math.abs(b.length - p.length) > 3 ? 0 : sim(b, p))))); };
  return [...all.values()].map((n) => ({ n, s: bits.length ? score(n) : 0 })).filter((r) => r.s >= 0.65).sort((a, b) => b.s - a.s).slice(0, 4).map(({ n }) => c(`open:${n}`, `open ${n}`, `open ${n}`));
}
/** What can be chosen now, each with the steps the grammar makes of it. One that does not fit the window in front (a tab in Excel) is not offered. */
export function choices(said: string, x: Ctx): (Choice & { acts: Act[]; say?: string })[] {
  return [...FIXED, ...named(said, x)].flatMap((k) => { const h = instant(k.run, x); return h?.kind === 'do' ? [{ ...k, acts: h.acts, ...(h.say ? { say: h.say } : {}) }] : []; });
}
