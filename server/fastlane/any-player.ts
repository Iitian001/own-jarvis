/**
 * The player of a video on any site but YouTube, by the names of its own buttons. A letter means something else on every site, so no key is
 * pressed here, only a button that says what it does, and Esc, which only ever leaves full screen. A player is there when the page shows
 * play or pause and, close to it, sound or full screen. Two players with their own bars: it does not say which one is meant.
 */
import type { Control, Look } from '../../shared/index.ts';
import { playerName, type PlayerWord } from '../screen/review.ts';
import { page } from './web.ts';

export type Bar = Partial<Record<PlayerWord, Control>>;
const box = (c: Control): [number, number, number, number] => c.box ?? [0, 0, 0, 0];
/** Same bar: side by side, or the big button in the middle of the picture above it. */
const close = (a: Control, b: Control): boolean => { const [ax, ay, aw, ah] = box(a), [bx, by, bw, bh] = box(b); return Math.abs(ay + ah / 2 - by - bh / 2) < 40 && Math.abs(ax + aw / 2 - bx - bw / 2) < 2600; };
export function bars(l: Look): Bar[] {
  const b = page(l).all.flatMap((c) => { const w = /^button\b/.test(c.role) ? playerName(c.name) : undefined; return w && c.box ? [{ w, c }] : []; }), out: Bar[] = [];
  for (const k of b.filter((x) => x.w === 'full' || x.w === 'window' || x.w === 'mute' || x.w === 'unmute')) {
    if (out.some((o) => Object.values(o).some((c) => c.ref === k.c.ref))) continue; const near = b.filter((x) => close(x.c, k.c)); if (!near.some((x) => x.w === 'play' || x.w === 'pause')) continue;
    out.push(Object.fromEntries(near.map((x) => [x.w, x.c])) as Bar);
  }
  return out;
}
/** The one player of this page; none or several give nothing. */
export const barOf = (l: Look): Bar | undefined => { const b = bars(l); return b.length === 1 ? b[0] : undefined; };
