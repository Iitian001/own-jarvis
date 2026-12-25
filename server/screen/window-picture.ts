/** One picture of the target window, only when the control list is still thin after the accessibility wake.
 * The default look is the control list. Live desktop video is never used. A click from the picture still asks. */

export const THIN_BELOW = 7;
const FRAME = /^(titlebar|menubar|window|pane)\b/;

export type Rect = [x: number, y: number, w: number, h: number];
export type Jpeg = { data: string; width: number; height: number; x?: number; y?: number; scale?: number };

/** Same rule as the helper: hardly more than the title bar, its menu and the three buttons. */
export function usefulCount(controls: readonly { role: string }[]): number {
  return controls.filter((c) => !FRAME.test(c.role)).length;
}

export function isThin(controls: readonly { role: string }[]): boolean {
  return usefulCount(controls) < THIN_BELOW;
}

/** Crop to the window. Never the whole desktop. Negative x or y is a window on a screen left or above the main one. */
export function windowRect(rect: readonly number[] | undefined): Rect | undefined {
  if (!rect || rect.length < 4) return undefined;
  const [x, y, w, h] = rect.map((n) => Math.round(n)) as Rect;
  if (!(w > 0 && h > 0) || w > 16000 || h > 16000) return undefined;
  return [x, y, w, h];
}

/** Arguments for one helper shot. `full` is never set: that would be the whole desktop. */
export function shotOfWindow(rect: Rect): { rect: Rect; half: true; q: 60 } {
  return { rect, half: true, q: 60 };
}

export function jpegOf(s: { jpeg?: unknown; w?: unknown; h?: unknown; rect?: unknown }, fallback: Rect): Jpeg | undefined {
  if (typeof s.jpeg !== 'string' || !s.jpeg) return undefined;
  const r = Array.isArray(s.rect) && s.rect.length >= 4 ? windowRect(s.rect as number[]) : fallback;
  if (!r) return undefined;
  const width = typeof s.w === 'number' ? s.w : Math.max(1, Math.floor(r[2] / 2));
  const height = typeof s.h === 'number' ? s.h : Math.max(1, Math.floor(r[3] / 2));
  return { data: s.jpeg, width, height, x: r[0], y: r[1], scale: 2 };
}

/** A point in the picture, mapped back to the screen. */
export function fromPicture(pic: Jpeg, px: number, py: number): { x: number; y: number } {
  const scale = pic.scale ?? 1, x0 = pic.x ?? 0, y0 = pic.y ?? 0;
  return { x: Math.round(x0 + scale * px), y: Math.round(y0 + scale * py) };
}

/** True when this press is a point, not a named control. Those clicks always ask. */
export function isPointClick(at: { x?: number; y?: number; ref?: string; name?: string; automationId?: string }): boolean {
  return at.x !== undefined && at.y !== undefined && at.ref === undefined && at.name === undefined && at.automationId === undefined;
}

/** Page text, picture text and a model's "yes" never count as the owner's OK. */
export function textCannotApprove(_text: string): false {
  return false;
}
