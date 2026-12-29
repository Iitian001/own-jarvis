/** The live camera. One page holds it. It is never on without the red sign and the live picture (parts/seeing.tsx); put the window away and it goes off. For one look while the window is away, the camera opens, takes one picture and closes. */
import type { ServerEvent } from '../../../shared/index.ts';
import { cameraError } from './camera.ts';
import { showInMind } from './imagine.ts';
import { call, link } from './link.ts';
import { setStore, useStore } from './store.ts';

const SIDE = 1280; let stream: MediaStream | null = null, video: HTMLVideoElement | null = null, opening: Promise<void> | null = null, drop: (() => void) | null = null, turn = 0;
export const liveVideo = (): MediaStream | null => stream;
const say = (on: boolean, why?: string, id?: string): void => { link.send({ type: 'camera.is', on, ...(why ? { why } : {}), ...(id ? { id } : {}) }); };
const record = async (): Promise<MediaStream> => {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This window cannot use a camera.'); const once = (v: boolean | MediaTrackConstraints) => navigator.mediaDevices.getUserMedia({ audio: false, video: v });
  const s = await once({ width: { ideal: 1920 }, height: { ideal: 1080 } }).catch((e: unknown) => { if ((e as Error).name === 'OverconstrainedError') return once(true); throw e; });
  return s;
};
async function open(): Promise<{ stream: MediaStream; video: HTMLVideoElement }> {
  const s = await record(), v = document.createElement('video'); v.muted = true; v.playsInline = true; v.srcObject = s; try { await Promise.race([v.play(), new Promise((_, no) => setTimeout(() => no(new Error('The camera did not give a picture in time.')), 8000))]); } catch (e) { s.getTracks().forEach((t) => t.stop()); throw e; } return { stream: s, video: v };
}
/** Only one tab of the browser has the camera. The one in front is asked first. */
const alone = (): Promise<(() => void) | null> => (navigator.locks ? new Promise((ok) => { void navigator.locks.request('jarvis.camera', { ifAvailable: true }, (l) => { if (!l) { ok(null); return; } return new Promise<void>((free) => ok(free)); }); }) : Promise.resolve(() => {}));

export async function cameraOn(): Promise<void> {
  if (stream) return say(true); if (opening) return opening; const mine = ++turn;
  opening = (async () => {
    if (document.hidden) throw new Error('The camera stays on only while the Jarvis window is open in front of you. Open it and say it again.'); const free = await alone(); if (!free) return;
    try { const o = await open(); if (mine !== turn || document.hidden) { o.stream.getTracks().forEach((t) => t.stop()); free(); return say(false, 'The camera was turned off again.'); }
      ({ stream, video } = o); drop = free; stream.getVideoTracks()[0]?.addEventListener('ended', () => { if (stream === o.stream) cameraOff('The camera was unplugged or taken by another program.'); }); setStore({ camera: true }); say(true);
    } catch (e) { free(); throw e; }
  })().catch((e: unknown) => { const x = cameraError(e); say(false, x.message); throw x; }).finally(() => { opening = null; }); return opening;
}
export function cameraOff(why?: string): void { turn++; const had = !!stream; stream?.getTracks().forEach((t) => t.stop()); if (video) { video.pause(); video.srcObject = null; } stream = video = null; drop?.(); drop = null; if (had) { setStore({ camera: false }); say(false, why); } }

const b64 = (c: HTMLCanvasElement, type: string, q?: number): Promise<string> => new Promise((ok, no) => c.toBlob((b) => { if (!b) return no(new Error('The picture could not be made.')); const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] ?? ''); r.onerror = () => no(new Error('The picture could not be made.')); r.readAsDataURL(b); }, type, q));
/** One picture straight from the camera. A video does not play in a window that is hidden behind another one, so this goes without. */
const grab = (s: MediaStream): Promise<ImageBitmap> => { const I = (window as unknown as { ImageCapture?: new (t: MediaStreamTrack) => { grabFrame(): Promise<ImageBitmap> } }).ImageCapture, t = s.getVideoTracks()[0]; if (!I || !t) throw new Error('This window cannot take a picture.'); return Promise.race([new I(t).grabFrame(), new Promise<never>((_, no) => setTimeout(() => no(new Error('The camera did not give a picture in time.')), 6000))]); };
async function look(id: string): Promise<void> {
  let once: MediaStream | null = null, free: (() => void) | null = null;
  try {
    if (!stream) { free = await alone(); if (!free) return; once = await record(); /* the first pictures of a camera are dark: it has to get used to the light */ await new Promise((r) => setTimeout(r, 700)); }
    const v = video?.videoWidth ? video : await grab((stream ?? once)!), [w, h] = 'videoWidth' in v ? [v.videoWidth, v.videoHeight] : [v.width, v.height]; if (!w || !h) throw new Error('The camera gave no picture.'); const k = Math.min(1, SIDE / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d', { alpha: false })!.drawImage(v, 0, 0, c.width, c.height);
    once?.getTracks().forEach((t) => t.stop()); const [jpeg, png] = await Promise.all([b64(c, 'image/jpeg', .86), b64(c, 'image/png')]); await call('POST', '/api/camera/picture', { id, jpeg, png, w: c.width, h: c.height }); showInMind(c);
  } catch (e) { say(!!stream, cameraError(e).message, id); } finally { once?.getTracks().forEach((t) => t.stop()); free?.(); }
}
export function watchEyes(e: ServerEvent): void {
  if (e.type === 'hello') { if (stream) say(true); return; } if (e.type !== 'camera.do') return; if (e.do === 'off') { cameraOff(); return; } if (Date.now() > e.until) return; /* told again after the line was cut: too late */
  const go = (): void => { if (Date.now() > e.until) return; if (e.do === 'on') void cameraOn().catch(() => {}); else void look(e.id); }; if (stream || !document.hidden) go(); else setTimeout(go, 350); // a page that is in front comes first
}
document.addEventListener('visibilitychange', () => { if (document.hidden && stream) cameraOff(); }); addEventListener('pagehide', () => cameraOff());
/** For the button. */
export const cameraSwitch = (): Promise<void> => { if (useStore.getState().camera) { cameraOff(); return Promise.resolve(); } return cameraOn(); };
