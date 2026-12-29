/** The live camera. One page holds it. It is never on without a red sign: here with the live picture (parts/seeing.tsx), and on top of Windows when the window is behind another program. Without that display it goes off as soon as the window is put away. For one look while the window is away, the camera opens, takes one picture and closes. */
import type { ServerEvent } from '../../../shared/index.ts';
import { cameraError } from './camera.ts';
import { handsOff, handsOn } from './hands.ts';
import { showInMind } from './imagine.ts';
import { bright, middle, steady } from './light.ts';
import { call, link } from './link.ts';
import { setStore, useStore } from './store.ts';

const SIDE = 1280; let stream: MediaStream | null = null, video: HTMLVideoElement | null = null, opening: Promise<void> | null = null, drop: (() => void) | null = null, turn = 0, began = 0;
export const liveVideo = (): MediaStream | null => stream;
const say = (on: boolean, why?: string, id?: string): void => { link.send({ type: 'camera.is', on, ...(on && useStore.getState().hands === 'on' ? { hands: true } : {}), ...(why ? { why } : {}), ...(id ? { id } : {}) }); };
const record = async (): Promise<MediaStream> => {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This window cannot use a camera.'); const once = (v: boolean | MediaTrackConstraints) => navigator.mediaDevices.getUserMedia({ audio: false, video: v });
  const s = await once({ width: { ideal: 1920 }, height: { ideal: 1080 } }).catch((e: unknown) => { if ((e as Error).name === 'OverconstrainedError') return once(true); throw e; });
  began = Date.now(); return s;
};
async function open(): Promise<{ stream: MediaStream; video: HTMLVideoElement }> {
  const s = await record(), v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = s; try { await Promise.race([v.play(), new Promise((_, no) => setTimeout(() => no(new Error('The camera did not give a picture in time.')), 8000))]); } catch (e) { s.getTracks().forEach((t) => t.stop()); throw e; } return { stream: s, video: v };
}
/** Only one tab of the browser has the camera. The one in front is asked first. */
const alone = (): Promise<(() => void) | null> => (navigator.locks ? new Promise((ok) => { void navigator.locks.request('jarvis.camera', { ifAvailable: true }, (l) => { if (!l) { ok(null); return; } return new Promise<void>((free) => ok(free)); }); }) : Promise.resolve(() => {}));

/** May it be on now? In the window its own sign shows; behind other programs only while the display on top of Windows is there to show one. */
const signed = (): boolean => !document.hidden || (useStore.getState().desk && link.state === 'open');
export async function cameraOn(): Promise<void> {
  if (stream) return say(true); if (opening) return opening; const mine = ++turn;
  opening = (async () => {
    if (!signed()) throw new Error('The camera stays on only while the Jarvis window is open in front of you. Open it and say it again.'); const free = await alone(); if (!free) return;
    try { const o = await open(); if (mine !== turn || !signed()) { o.stream.getTracks().forEach((t) => t.stop()); free(); return say(false, 'The camera was turned off again.'); }
      ({ stream, video } = o); drop = free; stream.getVideoTracks()[0]?.addEventListener('ended', () => { if (stream === o.stream) cameraOff('The camera was unplugged or taken by another program.'); }); setStore({ camera: true }); say(true);
    } catch (e) { free(); throw e; }
  })().catch((e: unknown) => { const x = cameraError(e); say(false, x.message); throw x; }).finally(() => { opening = null; }); return opening;
}
export function cameraOff(why?: string): void { turn++; const had = !!stream; noHands(); stream?.getTracks().forEach((t) => t.stop()); if (video) { video.pause(); video.srcObject = null; } stream = video = null; drop?.(); drop = null; if (had) { setStore({ camera: false }); say(false, why); } }

/** Reads hand signs from now on; turns the camera on for it. */
export async function watchHands(): Promise<void> {
  if (useStore.getState().hands) return say(!!stream); setStore({ hands: 'soon', signed: null });
  try { await cameraOn(); if (!stream) throw new Error('Another window of Jarvis has the camera.'); await handsOn(stream, (why) => { noHands(); say(!!stream, why); }); setStore({ hands: 'on' }); say(true); }
  catch (e) { noHands(); const x = cameraError(e); say(!!stream, x.message); throw x; }
}
function noHands(): void { handsOff(); if (useStore.getState().hands) setStore({ hands: false }); }
export function handsSwitch(): void { if (useStore.getState().hands) { noHands(); say(!!stream); } else void watchHands().catch(() => {}); }

const b64 = (c: HTMLCanvasElement, type: string, q?: number): Promise<string> => new Promise((ok, no) => c.toBlob((b) => { if (!b) return no(new Error('The picture could not be made.')); const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = () => no(new Error('The picture could not be made.')); r.readAsDataURL(b); }, type, q));
/** One picture straight from the camera. A video does not play in a window that is hidden behind another one, so this goes without. */
const grab = (s: MediaStream): Promise<ImageBitmap> => { const I = (window as unknown as { ImageCapture?: new (t: MediaStreamTrack) => { grabFrame(): Promise<ImageBitmap> } }).ImageCapture, t = s.getVideoTracks()[0]; if (!I || !t) throw new Error('This window cannot take a picture.'); return Promise.race([new I(t).grabFrame(), new Promise<never>((_, no) => setTimeout(() => no(new Error('The camera did not give a picture in time.')), 6000))]); };
type Shot = HTMLVideoElement | ImageBitmap;
/** The picture for him, once the light is right. A camera that was just turned on needs one to two seconds until a face is bright enough (the owner's laptop, 29 Dec 2026: after 0.7 s the face was nearly black, and so it was painted). Then the middle of five pictures, point by point: that takes the noise away and leaves no ghost of somebody who moves. */
async function good(shot: () => Promise<Shot>): Promise<HTMLCanvasElement> {
  const nap = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms)), small = document.createElement('canvas'); small.width = 64; small.height = 36; const g = small.getContext('2d', { alpha: false, willReadFrequently: true })!;
  const old = (): number => Date.now() - began, last: number[] = []; while (old() < 4500) { const v = await shot(); g.drawImage(v, 0, 0, 64, 36); if ('close' in v) v.close(); if (steady(last, bright(g.getImageData(0, 0, 64, 36).data), old())) break; await nap(120); }
  const c = document.createElement('canvas'), x = c.getContext('2d', { alpha: false, willReadFrequently: true })!, all: Uint8ClampedArray[] = [];
  for (let n = 0; n < 5; n++) {
    if (n) await nap(45); const v = await shot(), [w, h] = 'videoWidth' in v ? [v.videoWidth, v.videoHeight] : [v.width, v.height]; if (!w || !h) throw new Error('The camera gave no picture.');
    if (!n) { const k = Math.min(1, SIDE / Math.max(w, h)); c.width = Math.round(w * k); c.height = Math.round(h * k); } x.drawImage(v, 0, 0, c.width, c.height); if ('close' in v) v.close(); all.push(x.getImageData(0, 0, c.width, c.height).data);
  }
  x.putImageData(new ImageData(middle(all), c.width, c.height), 0, 0); return c;
}
async function look(id: string): Promise<void> {
  let once: MediaStream | null = null, free: (() => void) | null = null;
  try {
    if (!stream) { free = await alone(); if (!free) return; once = await record(); }
    const c = await good(async () => (video?.videoWidth ? video : grab((stream ?? once)!)));
    once?.getTracks().forEach((t) => t.stop()); const [jpeg, png] = await Promise.all([b64(c, 'image/jpeg', .86), b64(c, 'image/png')]); await call('POST', '/api/camera/picture', { id, jpeg, png, w: c.width, h: c.height }); showInMind(c);
  } catch (e) { say(!!stream, cameraError(e).message, id); } finally { once?.getTracks().forEach((t) => t.stop()); free?.(); }
}
export function watchEyes(e: ServerEvent): void {
  if (e.type === 'hello') { if (stream) say(true); return; } if (e.type === 'camera') { setStore({ desk: !!e.state.desk }); if (stream && !signed()) cameraOff(); return; } if (e.type === 'camera.sign') { setStore({ signed: { text: e.text, ok: e.ok, at: e.at } }); return; } if (e.type !== 'camera.do') return; if (e.do === 'off') { cameraOff(); return; } if (e.do === 'no-hands') { if (stream && useStore.getState().hands) { noHands(); say(true); } return; } if (Date.now() > e.until) return; /* told again after the line was cut: too late */
  const go = (): void => { if (Date.now() > e.until) return; if (e.do === 'on') void cameraOn().catch(() => {}); else if (e.do === 'hands') void watchHands().catch(() => {}); else void look(e.id); }; if (stream || !document.hidden) go(); else setTimeout(go, 350); // a page that is in front comes first
}
document.addEventListener('visibilitychange', () => { if (stream && !signed()) cameraOff(); }); link.onState(() => { if (stream && !signed()) cameraOff(); }); addEventListener('pagehide', () => cameraOff());
/** For the button. */
export const cameraSwitch = (): Promise<void> => { if (useStore.getState().camera) { cameraOff(); return Promise.resolve(); } return cameraOn(); };
