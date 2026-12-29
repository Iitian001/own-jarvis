/** Finds the hand in the camera's pictures, away from the page, so nothing there stutters. The pictures stay in here: only the 21 points and the signs made from them go out. */
import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';
import { Signs, type Point } from '../../../shared/signs.ts';

declare const __HAND_FILES__: string;
/** Google's package reports to Google how it is used. Nothing that comes from the camera goes anywhere: this worker talks to Jarvis on this computer or to nobody. The page's own rules (content-security-policy) say the same. */
const get = self.fetch.bind(self); self.fetch = (i, o) => (new URL(i instanceof Request ? i.url : i, self.location.href).origin === self.location.origin ? get(i, o) : Promise.reject(new TypeError('not from here')));
type In = { model: ArrayBuffer; frames: ReadableStream<VideoFrame> } | { stop: true };
const EVERY = 48; let on = true, reader: ReadableStreamDefaultReader<VideoFrame> | undefined;
self.onmessage = async (e: MessageEvent<In>) => {
  if ('stop' in e.data) { on = false; void reader?.cancel().catch(() => {}); return; }
  try {
    const eye = await HandLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(__HAND_FILES__, true), { baseOptions: { modelAssetBuffer: new Uint8Array(e.data.model), delegate: 'CPU' }, runningMode: 'VIDEO', numHands: 1, minHandDetectionConfidence: .5, minTrackingConfidence: .45, minHandPresenceConfidence: .5 /* a quick hand is a blurred hand */ });
    const signs = new Signs(); reader = e.data.frames.getReader(); const c = new OffscreenCanvas(16, 16), g = c.getContext('2d', { alpha: false, willReadFrequently: true })!; let last = 0, shown = 0, n = 0, ms = 0; self.postMessage({ ready: true });
    while (on) {
      const { value: f, done } = await reader.read(); if (done || !f) break; const t = performance.now(); if (t - last < EVERY) { f.close(); continue; } last = t; // the newest picture, about twenty a second
      const h = 360, w = Math.round((f.displayWidth / f.displayHeight) * h); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; } g.drawImage(f, 0, 0, w, h); f.close();
      const l = eye.detectForVideo(c, t).landmarks[0], took = performance.now() - t, hand = l?.map((p): Point => ({ x: (1 - p.x) * (w / h), y: p.y })), made = signs.see(t, hand); if (made) self.postMessage({ made }); // turned as in a mirror: the owner's left is left
      n++; if (t - shown > 90 || made) { shown = t; self.postMessage({ hand: l?.map((p) => [p.x, p.y]) ?? null, pose: signs.pose, ms: Math.round((ms = ms * .9 + took * .1)), n }); }
    }
    eye.close();
  } catch (x) { self.postMessage({ error: x instanceof Error ? x.message : String(x) }); }
};
