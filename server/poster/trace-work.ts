/** Reads the shapes and colours of a camera picture beside the server, in a thread of its own: it takes one to three seconds, and nobody's voice or click may wait for that. */
import { byColour } from './order.ts';
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { EDGE, type Size } from './paint.ts';
import { partsOf, PARTS, type Parts } from './parts.ts';
import { num, readPng, type Pixels } from './picture.ts';
import { drawnPart, onSheet, outlines, svg } from './outline.ts';
import { dice, type P, type Shape } from './scene.ts';
import { render, resized, tones, touches, type Touch } from './touch.ts';
import { boxIn, sheetFor, snap, straighten, trace, type Corners } from './trace.ts';

export type Detail = 'quick' | 'good' | 'finest';
export type Job = { png: Uint8Array; /** percent of the picture: top left x, y, top right, bottom right, bottom left */ corners: number[]; /** x, y, width, height in percent */ care: number[][]; detail: Detail; /** all strokes together, when the owner named a number */ strokes?: number; /** a person or the room, not something flat on a wall */ room?: boolean; /** a picture file of the owner with this title: a flat one (a logo) is copied by its outlines */ file?: string };
type Care = [number, number, number, number][];
/** What a painting shall look like, on a sheet of its size: kept so that it can be compared and touched up again. */ export type Source = { like: Pixels; care: Care; /** where hair, eyes, nose and mouth are, when the small model saw them */ parts?: Parts };
export type Read = { shapes: Shape[]; size: Size; source?: Source; /** the outlines as a vector file */ svg?: string };
type More = { touch: Touch } | { look: { p: Pixels; care: Care; model: string } };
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
export async function closeup(o: { like: Pixels; now: Pixels; have: string[]; box: [number, number, number, number]; apart: number; parts?: Parts }, signal: AbortSignal): Promise<Shape[]> {
  const M = 12, { like, now } = o, [x0, y0] = [Math.max(0, Math.round(o.box[0]) - M), Math.max(0, Math.round(o.box[1]) - M)], w = Math.min(like.w, Math.round(o.box[2]) + M) - x0, h = Math.min(like.h, Math.round(o.box[3]) + M) - y0; if (w < 40 || h < 40) return [];
  const cut = (p: Pixels): Pixels => { const data = new Uint8Array(w * h * 3); for (let y = 0; y < h; y++) data.set(p.data.subarray(((y0 + y) * p.w + x0) * 3, ((y0 + y) * p.w + x0 + w) * 3), y * w * 3); return { w, h, data }; };
  const l = await beside<Shape[]>({ touch: { like: cut(like), now: cut(now), have: [...o.have, ...lips(like, o.parts, 6, [x0, y0, x0 + w, y0 + h])], colours: 26, area: [M / w, M / h, 1 - M / w, 1 - M / h], near: { grid: 1, apart: o.apart } } }, signal, 240_000);
  return l.map((s): Shape => (s.k === 'poly' ? { ...s, p: s.p.map(([x, y]): P => [x + x0, y + y0]) } : { ...s, at: [s.at[0] + x0, s.at[1] + y0, s.at[2], s.at[3]] }));
}
/** Colours for the mouth alone. It is so small that no colour is mixed for it otherwise, and the lips got that of the cheeks (31 Dec 2026). Tried too: a painter for each part (hair, skin, eyes) instead of squares. That was not nearer to the photo and changed the colour twice as often. */
function lips(like: Pixels, parts: Parts | undefined, many: number, [x0, y0, x1, y1]: Care[number] = [0, 0, like.w, like.h]): string[] {
  if (!parts) return []; const k = PARTS.indexOf('mouth'), on = new Float32Array(like.w * like.h); let n = 0; for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (parts.at[y * like.w + x] === k) { on[y * like.w + x] = 1; n++; }
  return n < 60 ? [] : tones(like, on, many, dice(3)).map(code);
}
const code = (c: ArrayLike<number>): string => `#${[0, 1, 2].map((k) => Math.round(c[k]!).toString(16).padStart(2, '0')).join('')}`;
/** Each quarter of the sheet in the colour that most of its edge has, before the forms: they stay clear of the corners, and there the white of a shirt showed (31 Dec 2026). */
export function grounded(shapes: Shape[], w: number, h: number): Shape[] {
  if (!shapes.length) return shapes; const whole = shapes.findIndex((s) => !(s.k === 'rect' && s.at[2] >= w - 1 && s.at[3] >= h - 1)), first = whole < 0 ? shapes.length : whole; // one box in the commonest colour lies under all of it
  const p = render(shapes, w, h, 1), W = Math.round(w / 2), H = Math.round(h / 2), four = [[0, 0], [1, 0], [0, 1], [1, 1]].flatMap(([a, b]): Shape[] => {
    const many = new Map<string, number>(), see = (x: number, y: number): void => { const i = (y * w + x) * 3, c = code(p.data.subarray(i, i + 3)); many.set(c, (many.get(c) ?? 0) + 1); }; for (let x = 24; x < W; x += 4) see(a ? w - 1 - x : x, b ? h - 25 : 24); for (let y = 24; y < H; y += 4) see(a ? w - 25 : 24, b ? h - 1 - y : y);
    const c = [...many].sort((q, r) => r[1] - q[1])[0]![0]; return num(c).every((v) => v > 236) ? [] : [{ k: 'rect', c, at: [a ? W : 0, b ? H : 0, a ? w - W : W, b ? h - H : H] }];
  }); return [...shapes.slice(0, first), ...four, ...shapes.slice(first)];
}
/** The places to go near to: each face with all its hair, as the model sees it. */
function faces({ w, h, at }: Parts, care: Care): Care {
  return (care.length ? care : [[0, 0, 1, 1] as Care[number]]).map(([a, b, c, d]) => { const px = (c - a) * .25, py = (d - b) * .15, box: Care[number] = care.length ? [a, b, c, d] : [1, 1, 0, 0]; for (let y = Math.max(0, Math.floor((b - py) * h)); y < Math.min(h, (d + py) * h); y += 2) for (let x = Math.max(0, Math.floor((a - px) * w)); x < Math.min(w, (c + px) * w); x += 2) if (['hair', 'eyes', 'mouth', 'nose'].includes(PARTS[at[y * w + x]!]!)) { box[0] = Math.min(box[0], x / w); box[1] = Math.min(box[1], y / h); box[2] = Math.max(box[2], x / w); box[3] = Math.max(box[3], y / h); } return box; });
}
/** `model`: gets the file of the small model that finds hair, eyes and mouth; only asked for a photo that is painted finely. Without it the painting is made all the same. */
export async function readBeside(j: Job, signal: AbortSignal, model?: () => Promise<string | undefined>): Promise<Read> {
  const r = await beside<Read>(j, signal, 60_000); if (r.svg || !r.source) return r; const { like } = r.source, shapes = grounded(r.shapes, like.w, like.h); if (j.detail === 'quick' && !j.strokes) return { ...r, shapes };
  const most = j.strokes ? Math.max(20, j.strokes - shapes.length) : j.detail === 'good' ? TOUCH.good : undefined, file = j.room && (most ?? Infinity) >= 1000 ? await model?.() : undefined;
  const parts = file ? await beside<Parts | undefined>({ look: { p: like, care: r.source.care, model: file } }, signal, 60_000).catch((e: unknown) => { if (signal.aborted) throw e; return undefined; }) : undefined, source: Source = parts ? { like, care: faces(parts, r.source.care), parts } : r.source;
  return { ...r, source, shapes: [...shapes, ...(await crew({ like, care: source.care, now: render(shapes, like.w, like.h), have: [...new Set([...shapes.map((s) => s.c), ...lips(like, parts, 4)])], whole: true, ...(most ? { most } : {}), ...(j.detail === 'finest' ? { faces: 500 } : {}) }, signal))] };
}
function beside<T>(j: Job | More, signal: AbortSignal, ms: number): Promise<T> {
  return new Promise((ok, no) => {
    if (signal.aborted) return no(new Error('Stopped.')); const w = new Worker(new URL(import.meta.url), { workerData: { trace: j }, execArgv: ['--import', 'tsx'], resourceLimits: { maxOldGenerationSizeMb: 768 } }); let over = false;
    const end = (f: () => void): void => { if (over) return; over = true; clearTimeout(t); signal.removeEventListener('abort', stop); void w.terminate(); f(); }, stop = (): void => { end(() => { no(new Error('Stopped.')); }); }, t = setTimeout(() => { end(() => { no(new Error('Reading the picture took too long.')); }); }, ms); signal.addEventListener('abort', stop, { once: true });
    w.on('message', (m: { ok?: T; no?: string }) => { end(() => { if (m.no === undefined) ok(m.ok as T); else no(new Error(m.no)); }); }); w.on('error', (e) => { end(() => { no(e); }); }); w.on('exit', () => { end(() => { no(new Error('Reading the picture was stopped.')); }); });
  });
}
const mine = (workerData as { trace?: Job | More } | null)?.trace; if (!isMainThread && mine) { try { parentPort!.postMessage({ ok: 'touch' in mine ? touches(mine.touch) : 'look' in mine ? await partsOf(mine.look.p, mine.look.care, mine.look.model) : readShapes(mine) }); } catch (e) { parentPort!.postMessage({ no: (e as Error).message }); } }
