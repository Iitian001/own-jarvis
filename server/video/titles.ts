/** Titles and the row of steps as pictures with a clear ground. The browser sets the type, so every script the computer has a font for works, and no letter ever reaches a filter of ffmpeg. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Layer } from './chain.ts';
import type { Studio } from './draw.ts';
import { BadPlan, type Plan, type TitlePlan } from './plan.ts';
import { above, framesOf, header, phone, type Above, type Frame, type Part, type Rect } from './timeline.ts';

type Run = { t: string; a: boolean };
/** "Build a *rocket*" as pieces with and without the accent. A single star stays a star. */
export const runs = (s: string): Run[][] => s.split('\n').map((l) => { const out: Run[] = []; let at = 0; for (const m of l.matchAll(/\*([^*\s](?:[^*]*[^*\s])?)\*/g)) { if (m.index > at) out.push({ t: l.slice(at, m.index), a: false }); out.push({ t: m[1]!, a: true }); at = m.index + m[0].length; } if (at < l.length) out.push({ t: l.slice(at), a: false }); return out; });
type Room = Rect & { hold: 'top' | 'middle' | 'bottom' };
/** Where words may stand. In an upright video never where the apps lay their buttons; with a window above the picture, not over it. */
export function room(place: TitlePlan['place'], f: Frame, win: Rect | undefined, o: Above): Room {
  const tall = f.h > f.w * 1.2, side = Math.round(f.w * (tall ? 0.065 : 0.07)), y = (a: number, b: number, hold: Room['hold']): Room => ({ x: side, y: Math.round(f.h * a), w: f.w - side * 2, h: Math.round(f.h * (b - a)), hold }), h = header(f, o), low = phone(f) ? 0.776 : 0.965, row = o.steps && !win ? 0.062 : 0;
  if (place === 'foot') return win ? y(h.note - 0.013, h.note + 0.013, 'middle') : y(low - 0.035, low, 'bottom'); if (place === 'middle') return y(0.27, 0.72, 'middle'); if (place === 'top') return win ? y(h.from, h.to, 'middle') : y(phone(f) ? 0.12 : 0.06, 0.36, 'top'); return y(phone(f) ? 0.46 : 0.56, low - 0.05 - row, 'bottom');
}
/** The middle of the row of steps. */
const stepsAt = (f: Frame, o: Above, win?: Rect): number => f.h * (win ? header(f, o).row : phone(f) ? 0.7 : 0.885);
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
  // One window anywhere: then the words keep their places through the whole video, also over a clip that fills it.
  const window = parts.find((x) => x.fit === 'window')?.box;
  const shoot = async (r: Rect, air: number): Promise<Omit<Layer, 'start' | 'end' | 'appear'>> => { const x = Math.max(0, Math.floor((r.x - air) / 2) * 2), y = Math.max(0, Math.floor((r.y - air) / 2) * 2), w = Math.min(f.w - x, Math.ceil((r.x + r.w + air - x) / 2) * 2), h = Math.min(f.h - y, Math.ceil((r.y + r.h + air - y) / 2) * 2), b = Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png', clip: { x, y, width: w, height: h, scale: 1 } })).data, 'base64'), png = path.join(dir, `${createHash('sha256').update(b).digest('hex').slice(0, 24)}.png`); await fs.promises.writeFile(png, b); return { png, x, y, w, h }; };
  try {
    if (p.steps) { for (const [i, s] of p.steps.entries()) { const start = starts[s.clip - 1]!, end = i + 1 < p.steps.length ? starts[p.steps[i + 1]!.clip - 1]! : total, r = await page.evaluate<Rect>(call('chips', { w: f.w, y: stepsAt(f, above(p), window), u, names: p.steps.map((x) => x.name), on: i, accent: p.accent })); if (end > start) out.push({ ...(await shoot(r, 2)), start, end, appear: 'none' }); } }
    for (const [i, t] of p.titles.entries()) {
      const a = t.clips ? starts[t.clips[0] - 1]! : framesOf(t.at ?? 0, f.fps), b = t.clips ? starts[t.clips[1]]! : t.for !== undefined ? a + framesOf(t.for, f.fps) : t.at === undefined ? total : Math.min(total, a + framesOf(3, f.fps)); if (a >= total) throw new BadPlan(`Title ${i + 1} begins at ${t.at} s, but the video is only ${((total * f.fps.d) / f.fps.n).toFixed(1)} s long.`);
      const start = a, end = Math.min(total, b), win = windowIn(start, end), foot = t.place === 'foot', r = room(t.place, f, window, above(p)), clean = !!win && (t.place === 'top' || foot);
      const m = await page.evaluate<Rect & { fits: boolean; size: number }>(call('set', { ...r, u, lines: runs(t.text), second: t.second ? runs(t.second) : null, size: (foot ? 32 : SIZE[t.size]) * u, colour: foot && t.colour === '#ffffff' ? '#c9ced8' : t.colour, second_colour: t.second && /\*/.test(t.text + t.second) ? t.colour : p.accent, accent: p.accent, back: t.back === 'box', clean }));
      if (!m.fits || m.size < 17 * u) throw new BadPlan(`Title ${i + 1} is too long for its place. Use fewer words.`); if (m.size < (foot ? 20 : 30) * u) notes.push(`Title ${i + 1} had to become very small to fit; fewer words are better.`); out.push({ ...(await shoot(m, 34 * u)), start, end, appear: t.appear });
    }
    return { layers: out, notes };
  } finally { await context.close().catch(() => {}); }
}
