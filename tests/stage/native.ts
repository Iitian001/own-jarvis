/**
 * Two things of the browser that DevTools does not tell: the menu of a right click on a picture, and the window "Save as".
 * They are really on the screen and are used with the real mouse and keys; only their words and places are written down here, as this browser draws them. TESTS ONLY.
 */
import type { Box, Ctl } from './chrome.ts';
import type { XWin } from './screen.ts';

const base = { state: '', aid: '', off: false, enabled: true, focus: false, password: false, readonly: false, hasValue: false, press: true, expand: false, toggle: false, select: false, native: false, value: '', full: '' }, NO = 900_000_000;
/** The last entries of that menu, with their distance from its lower edge: the ones before them depend on the picture being a link too. */
const ENTRY: [string, number][] = [['Open image in new tab', 209], ['Save image as...', 179], ['Copy image', 149], ['Copy image address', 119]];
export const menuCtls = ([x, y, w, h]: Box): Ctl[] => (h < 220 ? [] : ENTRY.map(([name, up], i) => ({ ...base, id: NO + i, role: 'menuitem', name, box: [x + 8, y + h - up - 14, w - 16, 28] as Box })));
export const SAVER = /^(?:Save File|Save As|Save)$/;
/** `typed`: what was written there; before that it shows the name the browser thought of, which nobody can read from outside. */
export const saverCtls = (w: XWin, typed?: string): Ctl[] => { const [x, y, cx, cy] = w.rect; return [{ ...base, id: NO + 10, role: 'edit', name: 'File name:', value: typed ?? '', full: typed ?? '', hasValue: true, press: false, focus: true, box: [x + 66, y + 14, cx - 80, 28] }, { ...base, id: NO + 11, role: 'button', name: 'Save', box: [x + cx - 92, y + cy - 40, 84, 32] }, { ...base, id: NO + 12, role: 'button', name: 'Cancel', box: [x + cx - 182, y + cy - 40, 84, 32] }]; };
