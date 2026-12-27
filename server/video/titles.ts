/** Titles and the row of steps as pictures with a clear ground. The browser sets the type, so every script the computer has a font for works, and no letter ever reaches a filter of ffmpeg. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Layer } from './chain.ts';
import type { Studio } from './draw.ts';
import { BadPlan, type Plan, type TitlePlan } from './plan.ts';
import { framesOf, type Frame, type Part, type Rect } from './timeline.ts';

type Run = { t: string; a: boolean };
/** "Build a *rocket*" as pieces with and without the accent. A single star stays a star. */
export const runs = (s: string): Run[][] => s.split('\n').map((l) => { const out: Run[] = []; let at = 0; for (const m of l.matchAll(/\*([^*\s](?:[^*]*[^*\s])?)\*/g)) { if (m.index > at) out.push({ t: l.slice(at, m.index), a: false }); out.push({ t: m[1]!, a: true }); at = m.index + m[0].length; } if (at < l.length) out.push({ t: l.slice(at), a: false }); return out; });
type Room = Rect & { hold: 'top' | 'middle' | 'bottom' };
/** Where words may stand. Upright, the apps lay their own buttons over the upper and the lower edge and the right side; with a window the words go beside the picture, not over it. */
export function room(place: TitlePlan['place'], f: Frame, win: Rect | undefined, steps: boolean): Room {
  const tall = f.h > f.w * 1.2, side = Math.round(f.w * (tall ? 0.065 : 0.07)), w = f.w - side * 2, y = (a: number, b: number, hold: Room['hold']): Room => ({ x: side, y: Math.round(a), w, h: Math.round(b - a), hold }), gap = f.h * 0.014, end = win ? win.y + win.h : 0;
  const row = stepsAt(f, win); if (place === 'foot') return win ? y(row + f.h * (steps ? 0.032 : -0.02), row + f.h * (steps ? 0.08 : 0.03), 'top') : y(f.h * (tall ? 0.815 : 0.93), f.h * (tall ? 0.85 : 0.975), 'middle');
  if (place === 'middle') return win ? y(win.y + win.h * 0.2, win.y + win.h * 0.8, 'middle') : y(f.h * 0.25, f.h * 0.75, 'middle');
  if (place === 'top') return win ? y(f.h * (tall ? 0.095 : 0.02), win.y - gap, 'middle') : y(f.h * (tall ? 0.13 : 0.06), f.h * (tall ? 0.36 : 0.34), 'top');
  if (win && !steps) return y(end + gap, f.h * 0.9, 'top'); if (win) return y(end - win.h * 0.3, end - gap, 'bottom'); return y(f.h * (tall ? 0.5 : 0.58), f.h * (steps ? (tall ? 0.74 : 0.84) : tall ? 0.76 : 0.92), 'bottom');
}
/** The middle of the row of steps. */
const stepsAt = (f: Frame, win?: Rect): number => (win ? Math.min(f.h * 0.93, win.y + win.h + f.h * 0.036) : f.h * (f.h > f.w * 1.2 ? 0.785 : 0.9));
const SIZE = { huge: 132, big: 104, medium: 74, small: 42 } as const;

/** Runs in the page. Text goes in as text, never as HTML. Letters get smaller until everything has room, and lines are broken evenly. */
const SETTER = `window.set = (o) => {
  document.body.textContent = ''; const box = document.createElement('div'); box.style.cssText = 'position:absolute;display:flex;flex-direction:column;align-items:center;text-align:center;left:' + o.x + 'px;width:' + o.w + 'px;top:' + o.y + 'px;height:' + o.h + 'px;justify-content:' + ({ top: 'flex-start', middle: 'center', bottom: 'flex-end' })[o.hold];
  const plate = document.createElement('div'); plate.style.cssText = 'max-width:100%;' + (o.back ? 'background:rgba(8,10,14,.78);border-radius:' + o.u * 26 + 'px;padding:' + o.u * 20 + 'px ' + o.u * 36 + 'px;' : ''); box.append(plate); document.body.append(box); const all = [];
  const put = (lines, size, weight, colour, over) => { for (const l of lines) { const d = document.createElement('div'); d.style.cssText = 'text-wrap:balance;overflow-wrap:anywhere;line-height:1.14;letter-spacing:-.012em;font-weight:' + weight + ';color:' + colour + ';' + (o.back || o.clean ? '' : 'text-shadow:0 .03em .06em rgba(0,0,0,.55),0 .05em .4em rgba(0,0,0,.6);') + (over ? 'margin-top:.16em;' : ''); for (const r of l.length ? l : [{ t: '\\u00a0' }]) { const s = document.createElement('span'); s.textContent = r.t; if (r.a) s.style.color = o.accent; d.append(s); } plate.append(d); all.push([d, size]); over = false; } };
  put(o.lines, o.size, 750, o.colour, false); if (o.second) put(o.second, Math.max(o.size * .76, 26 * o.u), 600, o.second_colour, true);
  let k = 1; for (; k > .2; k *= .95) { for (const [d, s] of all) d.style.fontSize = s * k + 'px'; if (plate.offsetHeight <= o.h && plate.scrollWidth <= o.w + 1) break; }
  const r = plate.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height, size: o.size * k, fits: plate.offsetHeight <= o.h + 1 };
};
window.chips = (o) => {
  document.body.textContent = ''; const row = document.createElement('div'); row.style.cssText = 'position:absolute;left:0;width:' + o.w + 'px;top:' + o.y + 'px;display:flex;justify-content:center;gap:' + 14 * o.u + 'px;transform:translateY(-50%)'; document.body.append(row); const l = o.names.map((n, i) => { const c = document.createElement('div'); c.textContent = n; c.style.cssText = 'white-space:nowrap;font-weight:700;border-radius:99px;background:' + (i === o.on ? o.accent : i < o.on ? 'rgba(255,255,255,.17)' : 'rgba(255,255,255,.07)') + ';color:rgba(255,255,255,' + (i <= o.on ? 1 : .38) + ')'; row.append(c); return c; });
  for (let k = 1; k > .3; k *= .95) { for (const c of l) { c.style.fontSize = 38 * o.u * k + 'px'; c.style.padding = 12 * o.u * k + 'px ' + 22 * o.u * k + 'px'; } if (l.at(-1).getBoundingClientRect().right - l[0].getBoundingClientRect().left <= o.w * .93) break; }
  const a = l[0].getBoundingClientRect(), b = l.at(-1).getBoundingClientRect(); return { x: a.left, y: a.top, w: b.right - a.left, h: a.height, fits: true };
};`;
const call = (what: 'set' | 'chips', o: object): string => `window.${what}(${JSON.stringify(o)})`;
/** All layers of a plan, each as a file in `dir` that has its own content as its name. `starts`: the first frame of each clip, and the end. */
export async function layers(studio: Studio, p: Plan, parts: Part[], starts: number[], f: Frame, dir: string): Promise<{ layers: Layer[]; notes: string[] }> {
  const u = Math.min(f.w, f.h) / 1080, out: Layer[] = [], notes: string[] = [], total = starts.at(-1)!; if (!p.titles.length && !p.steps) return { layers: out, notes };
  const { page, cdp, context } = await studio.page({ w: f.w, h: f.h, html: '', js: SETTER }); await cdp.send('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 0 } }); await fs.promises.mkdir(dir, { recursive: true });
  const windowIn = (a: number, b: number): Rect | undefined => parts.find((x) => x.fit === 'window' && x.start < b && x.start + x.frames > a)?.box;
  const shoot = async (r: Rect, air: number): Promise<Omit<Layer, 'start' | 'end' | 'appear'>> => { const x = Math.max(0, Math.floor((r.x - air) / 2) * 2), y = Math.max(0, Math.floor((r.y - air) / 2) * 2), w = Math.min(f.w - x, Math.ceil((r.x + r.w + air - x) / 2) * 2), h = Math.min(f.h - y, Math.ceil((r.y + r.h + air - y) / 2) * 2), b = Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png', clip: { x, y, width: w, height: h, scale: 1 } })).data, 'base64'), png = path.join(dir, `${createHash('sha256').update(b).digest('hex').slice(0, 24)}.png`); await fs.promises.writeFile(png, b); return { png, x, y, w, h }; };
  try {
    if (p.steps) { const first = starts[p.steps[0]!.clip - 1]!; for (const [i, s] of p.steps.entries()) { const start = starts[s.clip - 1]!, end = i + 1 < p.steps.length ? starts[p.steps[i + 1]!.clip - 1]! : total, r = await page.evaluate<Rect>(call('chips', { w: f.w, y: stepsAt(f, windowIn(first, total)), u, names: p.steps.map((x) => x.name), on: i, accent: p.accent })); if (end > start) out.push({ ...(await shoot(r, 2)), start, end, appear: 'none' }); } }
    for (const [i, t] of p.titles.entries()) {
      const a = t.clips ? starts[t.clips[0] - 1]! : framesOf(t.at ?? 0, f.fps), b = t.clips ? starts[t.clips[1]]! : t.for !== undefined ? a + framesOf(t.for, f.fps) : t.at === undefined ? total : Math.min(total, a + framesOf(3, f.fps)); if (a >= total) throw new BadPlan(`Title ${i + 1} begins at ${t.at} s, but the video is only ${((total * f.fps.d) / f.fps.n).toFixed(1)} s long.`);
      const start = a, end = Math.min(total, b), win = windowIn(start, end), foot = t.place === 'foot', r = room(t.place, f, win, !!p.steps), clean = !!win && t.place !== 'middle' && !(t.place === 'bottom' && p.steps);
      const m = await page.evaluate<Rect & { fits: boolean; size: number }>(call('set', { ...r, u, lines: runs(t.text), second: t.second ? runs(t.second) : null, size: (foot ? 32 : SIZE[t.size]) * u, colour: foot && t.colour === '#ffffff' ? '#c9ced8' : t.colour, second_colour: t.second && /\*/.test(t.text + t.second) ? t.colour : p.accent, accent: p.accent, back: t.back === 'box', clean }));
      if (!m.fits) throw new BadPlan(`Title ${i + 1} is too long for its place. Use fewer words.`); if (m.size < 24 * u) notes.push(`Title ${i + 1} had to become very small to fit; fewer words are better.`); out.push({ ...(await shoot(m, 34 * u)), start, end, appear: t.appear });
    }
    return { layers: out, notes };
  } finally { await context.close().catch(() => {}); }
}
