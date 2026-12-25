/** One still from the camera. The camera is off until a click, and off again before this returns. No live picture is shown. */
import { inApp } from './app.ts';

const MAX_SIDE = 1568;

export function cameraError(e: unknown): Error {
  const n = (e as { name?: string })?.name;
  if (n === 'AbortError') return new Error('The photo was stopped. The camera is off.');
  if (n === 'NotAllowedError') return new Error(inApp ? 'Windows blocked the camera. Open Windows Settings, Privacy, Camera, and allow desktop apps. Then try again.' : 'The browser blocked the camera. Click the icon left of the address, allow the camera, then try again.');
  if (n === 'NotFoundError' || n === 'OverconstrainedError') return new Error('No camera was found on this computer.');
  if (n === 'NotReadableError') return new Error('Another program is using the camera. Close it and try again.');
  return e instanceof Error ? e : new Error(String(e));
}

function stop(stream: MediaStream | null, video: HTMLVideoElement | null): void {
  stream?.getTracks().forEach((t) => t.stop());
  if (video) { video.pause(); video.srcObject = null; video.remove(); }
}

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((ok, no) => {
    if (signal?.aborted) return no(new DOMException('The photo was stopped.', 'AbortError'));
    const t = setTimeout(ok, ms), abort = () => { clearTimeout(t); no(new DOMException('The photo was stopped.', 'AbortError')); };
    signal?.addEventListener('abort', abort, { once: true });
  });
}

async function frame(video: HTMLVideoElement, signal?: AbortSignal): Promise<void> {
  if (!(video.videoWidth && video.readyState >= 2)) {
    await new Promise<void>((ok, no) => {
      const t = setTimeout(() => no(new Error('The camera did not give a picture in time.')), 8000);
      const done = () => { clearTimeout(t); video.removeEventListener('loadeddata', done); signal?.removeEventListener('abort', abort); ok(); };
      const abort = () => { clearTimeout(t); video.removeEventListener('loadeddata', done); no(new DOMException('The photo was stopped.', 'AbortError')); };
      if (signal?.aborted) return abort();
      video.addEventListener('loadeddata', done); signal?.addEventListener('abort', abort, { once: true });
    });
  }
  const withFrame = video as HTMLVideoElement & { requestVideoFrameCallback?: (cb: () => void) => number };
  if (withFrame.requestVideoFrameCallback) await new Promise<void>((ok, no) => {
    const abort = () => no(new DOMException('The photo was stopped.', 'AbortError'));
    if (signal?.aborted) return abort();
    signal?.addEventListener('abort', abort, { once: true });
    withFrame.requestVideoFrameCallback!(() => { signal?.removeEventListener('abort', abort); ok(); });
  });
  else await wait(80, signal);
}

async function open(signal?: AbortSignal): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('This window cannot use a camera.');
  const once = (video: boolean | MediaTrackConstraints) => navigator.mediaDevices.getUserMedia({ audio: false, video });
  try { return await once({ facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 720 } }); }
  catch (e) {
    if (signal?.aborted) throw e;
    if ((e as DOMException).name === 'OverconstrainedError') return once(true);
    throw e;
  }
}

/** Grabs one JPEG and turns the camera off. Hidden page, abort, or any error also turns it off. */
export async function takeStill(signal?: AbortSignal): Promise<Blob> {
  let stream: MediaStream | null = null, video: HTMLVideoElement | null = null;
  const ctl = new AbortController(), halt = () => { stop(stream, video); if (!ctl.signal.aborted) ctl.abort(); };
  const hide = () => { if (document.hidden) halt(); };
  const abort = () => halt();
  document.addEventListener('visibilitychange', hide); signal?.addEventListener('abort', abort);
  try {
    if (signal?.aborted || document.hidden) throw new DOMException('The photo was stopped.', 'AbortError');
    stream = await open(ctl.signal);
    if (ctl.signal.aborted || document.hidden) throw new DOMException('The photo was stopped.', 'AbortError');
    video = document.createElement('video'); video.muted = true; video.playsInline = true; video.setAttribute('playsinline', ''); video.setAttribute('aria-hidden', 'true');
    video.dataset.still = '1'; video.style.cssText = 'position:fixed;width:1px;height:1px;opacity:0;pointer-events:none;left:0;top:0';
    document.body.append(video); video.srcObject = stream; await video.play(); await frame(video, ctl.signal);
    if (ctl.signal.aborted || document.hidden) throw new DOMException('The photo was stopped.', 'AbortError');
    const w = video.videoWidth, h = video.videoHeight; if (!w || !h) throw new Error('The camera gave no picture.');
    const k = Math.min(1, MAX_SIDE / Math.max(w, h)), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    const g = c.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(video, 0, 0, c.width, c.height);
    const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => b ? ok(b) : no(new Error('The photo could not be saved.')), 'image/jpeg', .86));
    return blob;
  } catch (e) { throw cameraError(e); }
  finally { document.removeEventListener('visibilitychange', hide); signal?.removeEventListener('abort', abort); stop(stream, video); }
}
