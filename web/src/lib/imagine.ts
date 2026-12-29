/** Pictures the owner shows and pictures Jarvis makes go through his mind: the points of light take their shape and colours for a few seconds. */
import type { JarvisCore } from '../core/core.ts';
import { onBeat } from './store.ts';

let made = 0; let mind: () => JarvisCore | null = () => null;
export function showInMind(img: HTMLImageElement | HTMLCanvasElement): void {
  const c = mind(), w = 'naturalWidth' in img ? img.naturalWidth : img.width, h = 'naturalHeight' in img ? img.naturalHeight : img.height; if (!c || !w || !h || document.hidden) return; const k = Math.min(1, 320 / Math.max(w, h)), cv = Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) }), g = cv.getContext('2d'); if (!g) return;
  try { g.drawImage(img, 0, 0, cv.width, cv.height); c.imagine(g.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height); } catch { /* a picture from elsewhere that may not be read: then he does not show it */ }
}
/** A picture in a card is on the page. Only one that was made just now goes through the mind, not those of old conversations. */
export const pictureIsThere = (img: HTMLImageElement): void => { if (Date.now() - made < 8000) { made = 0; showInMind(img); } };
export function imagining(core: () => JarvisCore | null): () => void {
  mind = core; return onBeat((e) => { if (e.type === 'card' && e.card.kind === 'image') made = Date.now(); else if (e.type === 'chat.message' && e.message.role === 'user') { const p = (e.message as { images?: { mediaType: string; data: string }[] }).images?.[0]; if (p) { const i = new Image(); i.onload = () => showInMind(i); i.src = `data:${p.mediaType};base64,${p.data}`; } } });
}
