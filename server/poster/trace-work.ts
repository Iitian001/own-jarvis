/** Reads the shapes and colours of a camera picture beside the server, in a thread of its own: it takes one to three seconds, and nobody's voice or click may wait for that. */
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { EDGE, type Size } from './paint.ts';
import { readPng, type Pixels } from './picture.ts';
import type { P, Shape } from './scene.ts';
import { render, resized, touches, type Touch } from './touch.ts';
import { boxIn, sheetFor, snap, straighten, trace, type Corners } from './trace.ts';

export type Detail = 'quick' | 'good' | 'finest';
export type Job = { png: Uint8Array; /** percent of the picture: top left x, y, top right, bottom right, bottom left */ corners: number[]; /** x, y, width, height in percent */ care: number[][]; detail: Detail; /** all strokes together, when the owner named a number */ strokes?: number; /** a person or the room, not something flat on a wall */ room?: boolean };
type Care = [number, number, number, number][];
/** What a painting shall look like, on a sheet of its size: kept so that it can be compared and touched up again. */ export type Source = { like: Pixels; care: Care };
export type Read = { shapes: Shape[]; size: Size; source?: Source };
type More = { touch: Touch };
const MOST = { quick: 60, good: 140, finest: 200 }, COLOURS = { quick: 12, good: 16, finest: 16 }, /** small strokes afterwards; none = no limit, until one more would no longer be seen */ TOUCH = { good: 160, finest: undefined };
export function readShapes(j: Job): Read {
  const p = readPng(Buffer.from(j.png)), pc = (x: number, y: number): P => [(x / 100) * (p.w - 1), (y / 100) * (p.h - 1)], given = Array.from({ length: 4 }, (_, i) => pc(j.corners[i * 2]!, j.corners[i * 2 + 1]!)) as Corners, c = j.room ? given : snap(p, given), cut = straighten(p, c, 640), size = sheetFor(cut);
  const care = j.care.map(([x, y, w, h]) => boxIn(c, [pc(x!, y!), pc(x! + w!, y!), pc(x! + w!, y! + h!), pc(x!, y! + h!)])); const W = size.w - EDGE, H = size.h, t = trace(cut, { W, H, most: MOST[j.detail], colours: COLOURS[j.detail], care, room: j.room }); if (t.paper || !t.shapes.length) return { shapes: t.shapes, size };
  const [x, y, w, h] = t.at, small = resized(cut, w, h), like: Pixels = { w: W, h: H, data: new Uint8Array(W * H * 3).fill(255) }; for (let v = 0; v < h; v++) if (y + v >= 0 && y + v < H) like.data.set(small.data.subarray(v * w * 3, (v * w + Math.min(w, W - x)) * 3), ((y + v) * W + x) * 3);
  const on = care.map(([a, b, c1, d]): Care[number] => [(x + a * w) / W, (y + b * h) / H, (x + c1 * w) / W, (y + d * h) / H]); return { shapes: t.shapes, size, source: { like, care: on } };
}
/** Several painters touch a painting up: one for the whole of it, then one for each important place (a face, hands), all at the same time and each with colours of its own. There is only one mouse, so one hand paints what they thought out. */
export async function crew(o: { like: Pixels; now: Pixels; have: string[]; care: Care; /** all strokes together */ most?: number; /** the whole picture too, not only the places */ whole: boolean }, signal: AbortSignal): Promise<Shape[]> {
  const { like, care } = o, share = (part: number): { most?: number } => (o.most ? { most: Math.max(20, Math.round(o.most * part)) } : {}), ask = (t: Touch): Promise<Shape[]> => beside<Shape[]>({ touch: t }, signal, 240_000);
  const all = o.whole || !care.length ? await ask({ like, now: o.now, have: o.have, care, colours: 24, ...share(care.length ? .4 : 1) }) : []; if (!care.length) return all; const now = render(all, o.now.w, o.now.h, 1, o.now), have = [...new Set([...o.have, ...all.map((s) => s.c)])];
  const done = [...all, ...(await Promise.all(care.map((area) => ask({ like, now, have, area, colours: 22, ...share((o.whole ? .6 : 1) / care.length) })))).flat()], left = (o.most ?? 0) - done.length;
  // The owner named a large number and the small places are full: the rest goes where the whole picture still differs, with a few more colours.
  return o.whole && left > 100 ? [...done, ...(await ask({ like, now: render(done, now.w, now.h, 1, o.now), have: [...new Set([...have, ...done.map((s) => s.c)])], care, colours: 24, most: left }))] : done;
}
export async function readBeside(j: Job, signal: AbortSignal): Promise<Read> {
  const r = await beside<Read>(j, signal, 60_000); if (!r.source || (j.detail === 'quick' && !j.strokes)) return r; const most = j.strokes ? Math.max(20, j.strokes - r.shapes.length) : j.detail === 'good' ? TOUCH.good : undefined;
  return { ...r, shapes: [...r.shapes, ...(await crew({ ...r.source, now: render(r.shapes, r.source.like.w, r.source.like.h), have: [...new Set(r.shapes.map((s) => s.c))], whole: true, ...(most ? { most } : {}) }, signal))] };
}
function beside<T>(j: Job | More, signal: AbortSignal, ms: number): Promise<T> {
  return new Promise((ok, no) => {
    if (signal.aborted) return no(new Error('Stopped.')); const w = new Worker(new URL(import.meta.url), { workerData: { trace: j }, execArgv: ['--import', 'tsx'], resourceLimits: { maxOldGenerationSizeMb: 768 } }); let over = false;
    const end = (f: () => void): void => { if (over) return; over = true; clearTimeout(t); signal.removeEventListener('abort', stop); void w.terminate(); f(); }, stop = (): void => { end(() => { no(new Error('Stopped.')); }); }, t = setTimeout(() => { end(() => { no(new Error('Reading the picture took too long.')); }); }, ms); signal.addEventListener('abort', stop, { once: true });
    w.on('message', (m: { ok?: T; no?: string }) => { end(() => { if (m.ok) ok(m.ok); else no(new Error(m.no)); }); }); w.on('error', (e) => { end(() => { no(e); }); }); w.on('exit', () => { end(() => { no(new Error('Reading the picture was stopped.')); }); });
  });
}
const mine = (workerData as { trace?: Job | More } | null)?.trace; if (!isMainThread && mine) { try { parentPort!.postMessage({ ok: 'touch' in mine ? touches(mine.touch) : readShapes(mine) }); } catch (e) { parentPort!.postMessage({ no: (e as Error).message }); } }
