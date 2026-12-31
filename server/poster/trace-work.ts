/** Reads the shapes and colours of a camera picture beside the server, in a thread of its own: it takes one to three seconds, and nobody's voice or click may wait for that. */
import { byColour } from './order.ts';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { EDGE, type Size } from './paint.ts';
import { readPng, type Pixels } from './picture.ts';
import { drawnPart, onSheet, outlines, svg } from './outline.ts';
import type { P, Shape } from './scene.ts';
import { render, resized, touches, type Touch } from './touch.ts';
import { boxIn, sheetFor, snap, straighten, trace, type Corners } from './trace.ts';

export type Detail = 'quick' | 'good' | 'finest';
export type Job = { png: Uint8Array; /** percent of the picture: top left x, y, top right, bottom right, bottom left */ corners: number[]; /** x, y, width, height in percent */ care: number[][]; detail: Detail; /** all strokes together, when the owner named a number */ strokes?: number; /** a person or the room, not something flat on a wall */ room?: boolean; /** a picture file of the owner with this title: a flat one (a logo) is copied by its outlines */ file?: string };
type Care = [number, number, number, number][];
/** What a painting shall look like, on a sheet of its size: kept so that it can be compared and touched up again. */ export type Source = { like: Pixels; care: Care };
export type Read = { shapes: Shape[]; size: Size; source?: Source; /** the outlines as a vector file */ svg?: string };
type More = { touch: Touch };
const MOST = { quick: 60, good: 140, finest: 200 }, COLOURS = { quick: 12, good: 16, finest: 16 }, /** small strokes afterwards; none = no limit, until one more would no longer be seen */ TOUCH = { good: 160, finest: undefined };
/** A logo, a sign, a drawing on the computer: few flat colours. Its outlines are copied exactly; small strokes would tear every letter. Undefined: it is a photo or a painting. */
function logo(p: Pixels, title: string): Read | undefined {
  const o = outlines(p); if (o.flat < .6 || o.pure < .7 || o.colours.length < 2 || o.patches.length < 2 || o.patches.length > 1500) return undefined;
  const part = drawnPart(o), k = part[2] / part[3], size: Size = k > .9 && k < 1.15 ? { w: 1200, h: 1140 } : sheetFor({ w: part[2], h: part[3] }); return { shapes: onSheet(o, size.w - EDGE, size.h, .12, part), size, svg: svg(o, title, part) };
}
export function readShapes(j: Job): Read {
  const p = readPng(Buffer.from(j.png)); if (j.file) { const r = logo(p, j.file); if (r) return r; } const pc = (x: number, y: number): P => [(x / 100) * (p.w - 1), (y / 100) * (p.h - 1)], given = Array.from({ length: 4 }, (_, i) => pc(j.corners[i * 2]!, j.corners[i * 2 + 1]!)) as Corners, c = j.room ? given : snap(p, given), cut = straighten(p, c, 640), size = sheetFor(cut);
  const care = j.care.map(([x, y, w, h]) => boxIn(c, [pc(x!, y!), pc(x! + w!, y!), pc(x! + w!, y! + h!), pc(x!, y! + h!)])); const W = size.w - EDGE, H = size.h, t = trace(cut, { W, H, most: MOST[j.detail], colours: COLOURS[j.detail], care, room: j.room }); if (t.paper || !t.shapes.length) return { shapes: t.shapes, size };
  const [x, y, w, h] = t.at, sharp = j.detail === 'finest' ? straighten(p, c, 1600) : cut, small = resized(sharp, w, h), like: Pixels = { w: W, h: H, data: new Uint8Array(W * H * 3).fill(255) }; for (let v = 0; v < h; v++) if (y + v >= 0 && y + v < H) like.data.set(small.data.subarray(v * w * 3, (v * w + Math.min(w, W - x)) * 3), ((y + v) * W + x) * 3);
  const on = care.map(([a, b, c1, d]): Care[number] => [(x + a * w) / W, (y + b * h) / H, (x + c1 * w) / W, (y + d * h) / H]); return { shapes: t.shapes, size, source: { like, care: on } };
}
/** Several painters touch a painting up: one for the whole of it, then one for each important place (a face, hands), all at the same time and each with colours of its own. There is only one mouse, so one hand paints what they thought out. */
export async function crew(o: { like: Pixels; now: Pixels; have: string[]; care: Care; /** all strokes together */ most?: number; /** the whole picture too, not only the places */ whole: boolean; /** how many share the picture among them when it gets many strokes */ painters?: number; /** the most strokes for each face, when it is painted from near afterwards anyway */ faces?: number }, signal: AbortSignal): Promise<Shape[]> {
  const { like, care, now } = o, W = now.w, H = now.h, all: Shape[] = [], ask = (t: Omit<Touch, 'like' | 'now' | 'have'>, on: Pixels, have: string[]): Promise<Shape[]> => beside<Shape[]>({ touch: { like, now: on, have, ...t } }, signal, 240_000), so = (): Pixels => render(all, W, H, 1, now), mixed = (): string[] => [...new Set([...o.have, ...all.map((s) => s.c)])];
  const many = o.whole && (o.most ?? 0) >= 6000, face = o.most ? Math.max(20, Math.round((o.most * (many ? .25 : o.whole ? .6 : 1)) / Math.max(1, care.length))) : undefined, rest = (o.most ?? 0) - (face ?? 0) * care.length;
  if (o.whole || !care.length) all.push(...(await ask({ care, colours: 24, ...(o.most ? { most: many ? Math.round(rest * .2) : Math.max(20, rest) } : {}) }, so(), o.have)));
  if (many) {
    // As many pieces as painters, in rows. A piece that is far from the photo gets more of the strokes.
    const N = o.painters ?? 20, rows = Math.max(1, Math.round(Math.sqrt((N * H) / W))), on = so(), have = mixed(), pieces: Care = Array.from({ length: rows }, (_, i) => { const n = Math.floor(((i + 1) * N) / rows) - Math.floor((i * N) / rows); return Array.from({ length: n }, (_, k): Care[number] => [k / n, i / rows, (k + 1) / n, (i + 1) / rows]); }).flat();
    const off = pieces.map(([a, b, c, d]) => { let s = 0; for (let y = Math.floor(b * H); y < d * H; y += 3) for (let x = Math.floor(a * W); x < c * W; x += 3) for (let k = 0, i = (y * W + x) * 3; k < 3; k++, i++) s += (like.data[i]! - on.data[i]!) ** 2; return s; }), sum = off.reduce((a, b) => a + b, 1), left = rest - all.length, done: Shape[][] = []; let next = 0;
    await Promise.all(Array.from({ length: Math.max(2, Math.min(12, availableParallelism())) }, async () => { while (next < N) { const i = next++; done[i] = await ask({ care, area: pieces[i]!, piece: true, colours: 0, most: Math.max(20, Math.round((left * off[i]!) / sum)) }, on, have); } })); all.push(...done.flat());
  }
  // Faces and hands last, on top of everything, each by one who has skin colours.
  if (care.length) { const on = so(), have = mixed(); all.push(...(await Promise.all(care.map((area) => ask({ area, colours: 22, ...(face ?? o.faces ? { most: Math.min(face ?? Infinity, o.faces ?? Infinity) } : {}) }, on, have)))).flat()); }
  // Many painters use the same colours: painted in another order, what lies on top stays on top and the colour is changed less often.
  const less = byColour(all), changes = (l: Shape[]): number => l.filter((s, i) => s.c !== l[i - 1]?.c).length; return changes(less) < changes(all) ? less : all;
}
/** A piece of the sheet seen from near, with Paint zoomed in: places in points of the sheet. */
export async function closeup(o: { like: Pixels; now: Pixels; have: string[]; box: [number, number, number, number]; apart: number }, signal: AbortSignal): Promise<Shape[]> {
  const M = 12, { like, now } = o, [x0, y0] = [Math.max(0, Math.round(o.box[0]) - M), Math.max(0, Math.round(o.box[1]) - M)], w = Math.min(like.w, Math.round(o.box[2]) + M) - x0, h = Math.min(like.h, Math.round(o.box[3]) + M) - y0; if (w < 40 || h < 40) return [];
  const cut = (p: Pixels): Pixels => { const data = new Uint8Array(w * h * 3); for (let y = 0; y < h; y++) data.set(p.data.subarray(((y0 + y) * p.w + x0) * 3, ((y0 + y) * p.w + x0 + w) * 3), y * w * 3); return { w, h, data }; };
  const l = await beside<Shape[]>({ touch: { like: cut(like), now: cut(now), have: o.have, colours: 26, area: [M / w, M / h, 1 - M / w, 1 - M / h], near: { grid: 1, apart: o.apart } } }, signal, 240_000);
  return l.map((s): Shape => (s.k === 'poly' ? { ...s, p: s.p.map(([x, y]): P => [x + x0, y + y0]) } : { ...s, at: [s.at[0] + x0, s.at[1] + y0, s.at[2], s.at[3]] }));
}
export async function readBeside(j: Job, signal: AbortSignal): Promise<Read> {
  const r = await beside<Read>(j, signal, 60_000); if (r.svg || !r.source || (j.detail === 'quick' && !j.strokes)) return r; const most = j.strokes ? Math.max(20, j.strokes - r.shapes.length) : j.detail === 'good' ? TOUCH.good : undefined;
  return { ...r, shapes: [...r.shapes, ...(await crew({ ...r.source, now: render(r.shapes, r.source.like.w, r.source.like.h), have: [...new Set(r.shapes.map((s) => s.c))], whole: true, ...(most ? { most } : {}), ...(j.detail === 'finest' ? { faces: 500 } : {}) }, signal))] };
}
function beside<T>(j: Job | More, signal: AbortSignal, ms: number): Promise<T> {
  return new Promise((ok, no) => {
    if (signal.aborted) return no(new Error('Stopped.')); const w = new Worker(new URL(import.meta.url), { workerData: { trace: j }, execArgv: ['--import', 'tsx'], resourceLimits: { maxOldGenerationSizeMb: 768 } }); let over = false;
    const end = (f: () => void): void => { if (over) return; over = true; clearTimeout(t); signal.removeEventListener('abort', stop); void w.terminate(); f(); }, stop = (): void => { end(() => { no(new Error('Stopped.')); }); }, t = setTimeout(() => { end(() => { no(new Error('Reading the picture took too long.')); }); }, ms); signal.addEventListener('abort', stop, { once: true });
    w.on('message', (m: { ok?: T; no?: string }) => { end(() => { if (m.ok) ok(m.ok); else no(new Error(m.no)); }); }); w.on('error', (e) => { end(() => { no(e); }); }); w.on('exit', () => { end(() => { no(new Error('Reading the picture was stopped.')); }); });
  });
}
const mine = (workerData as { trace?: Job | More } | null)?.trace; if (!isMainThread && mine) { try { parentPort!.postMessage({ ok: 'touch' in mine ? touches(mine.touch) : readShapes(mine) }); } catch (e) { parentPort!.postMessage({ no: (e as Error).message }); } }
