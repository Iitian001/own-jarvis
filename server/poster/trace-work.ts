/** Reads the shapes and colours of a camera picture beside the server, in a thread of its own: it takes one to three seconds, and nobody's voice or click may wait for that. */
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { EDGE, type Size } from './paint.ts';
import { readPng } from './picture.ts';
import type { P, Shape } from './scene.ts';
import { boxIn, sheetFor, snap, straighten, trace, type Corners } from './trace.ts';

export type Detail = 'quick' | 'good' | 'finest';
export type Job = { png: Uint8Array; /** percent of the picture: top left x, y, top right, bottom right, bottom left */ corners: number[]; /** x, y, width, height in percent */ care: number[][]; detail: Detail; /** a person or the room, not something flat on a wall */ room?: boolean };
export type Read = { shapes: Shape[]; size: Size };
const MOST = { quick: 60, good: 160, finest: 320 }, COLOURS = { quick: 12, good: 20, finest: 30 };
export function readShapes(j: Job): Read {
  const p = readPng(Buffer.from(j.png)), pc = (x: number, y: number): P => [(x / 100) * (p.w - 1), (y / 100) * (p.h - 1)], given = Array.from({ length: 4 }, (_, i) => pc(j.corners[i * 2]!, j.corners[i * 2 + 1]!)) as Corners, c = j.room ? given : snap(p, given), cut = straighten(p, c, 640), size = sheetFor(cut);
  const care = j.care.map(([x, y, w, h]) => boxIn(c, [pc(x!, y!), pc(x! + w!, y!), pc(x! + w!, y! + h!), pc(x!, y! + h!)])); return { shapes: trace(cut, { W: size.w - EDGE, H: size.h, most: MOST[j.detail], colours: COLOURS[j.detail], care, room: j.room }).shapes, size };
}
export function readBeside(j: Job, signal: AbortSignal, ms = 40_000): Promise<Read> {
  return new Promise((ok, no) => {
    if (signal.aborted) return no(new Error('Stopped.')); const w = new Worker(new URL(import.meta.url), { workerData: { trace: j }, execArgv: ['--import', 'tsx'], resourceLimits: { maxOldGenerationSizeMb: 768 } }); let over = false;
    const end = (f: () => void): void => { if (over) return; over = true; clearTimeout(t); signal.removeEventListener('abort', stop); void w.terminate(); f(); }, stop = (): void => { end(() => { no(new Error('Stopped.')); }); }, t = setTimeout(() => { end(() => { no(new Error('Reading the picture took too long.')); }); }, ms); signal.addEventListener('abort', stop, { once: true });
    w.on('message', (m: { ok?: Read; no?: string }) => { end(() => { if (m.ok) ok(m.ok); else no(new Error(m.no)); }); }); w.on('error', (e) => { end(() => { no(e); }); }); w.on('exit', () => { end(() => { no(new Error('Reading the picture was stopped.')); }); });
  });
}
const mine = (workerData as { trace?: Job } | null)?.trace; if (!isMainThread && mine) { try { parentPort!.postMessage({ ok: readShapes(mine) }); } catch (e) { parentPort!.postMessage({ no: (e as Error).message }); } }
