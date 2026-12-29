/** Hand signs: from the live camera to the server, which decides what a sign may do (server/camera/hands.ts). */
import type { Made, Pose } from '../../../shared/index.ts';
import { bytes, link } from './link.ts';

export type Seen = { hand: [number, number][] | null; pose: Pose; /** how long one picture takes, and how many were read: for tests */ ms?: number; n?: number };
type Note = { ready: true } | { made: Made } | Seen | { error: string };
type Frames = { readable: ReadableStream<VideoFrame> };
let worker: Worker | null = null, track: MediaStreamTrack | null = null; const eyes = new Set<(s: Seen) => void>();
/** For the drawing over the live picture. */
export const onHand = (f: (s: Seen) => void): (() => void) => { eyes.add(f); return () => { eyes.delete(f); }; };
export function handsOff(): void { worker?.postMessage({ stop: true }); worker?.terminate(); worker = null; track?.stop(); track = null; for (const f of eyes) f({ hand: null, pose: 'none' }); }
export async function handsOn(stream: MediaStream, broken: (why: string) => void): Promise<void> {
  if (worker) return; const P = (window as unknown as { MediaStreamTrackProcessor?: new (o: { track: MediaStreamTrack; maxBufferSize?: number }) => Frames }).MediaStreamTrackProcessor; if (!P) throw new Error('This browser cannot read hand signs. Use the Jarvis window, Chrome or Edge.');
  const w = (worker = new Worker(new URL('./hands.worker.ts', import.meta.url), { type: 'module' })), mine = (): boolean => worker === w;
  try {
    const model = await (await bytes('GET', '/api/camera/hands')).arrayBuffer(); if (!mine()) throw new Error('The camera was turned off again.');
    track = stream.getVideoTracks()[0]!.clone(); const { readable } = new P({ track, maxBufferSize: 1 });
    await new Promise<void>((ok, no) => {
      const t = setTimeout(() => no(new Error('Reading hands did not start in time.')), 40_000);
      w.onmessage = (e: MessageEvent<Note>) => { const m = e.data; if ('ready' in m) { clearTimeout(t); ok(); } else if ('error' in m) { clearTimeout(t); no(new Error(m.error)); if (mine()) broken(`Hand signs stopped: ${m.error}`); } else if ('made' in m) link.send({ type: 'camera.made', sign: m.made.sign, ...(m.made.dy ? { dy: Math.max(-600, Math.min(600, m.made.dy)) } : {}) }); else for (const f of eyes) f(m); };
      w.onerror = (e) => { clearTimeout(t); no(new Error(e.message || 'Reading hands could not be started.')); }; w.postMessage({ model, frames: readable }, [model, readable as unknown as Transferable]);
    });
  } catch (e) { if (mine()) handsOff(); throw e; }
}
