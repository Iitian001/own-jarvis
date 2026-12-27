/**
 * The browser's own search on a page, for the stand-in helper. DevTools does not know it: what stands in it is what was typed, and it is counted on the page itself.
 * It lies over the top right corner of the page, as Chrome draws it, so a place alone never tells it from the page.
 */
import type { Ctl } from './chrome.ts';

export type Finding = { tab: string; text: string; at: number; all: number; on: boolean };
/** Counts what is written on the page, in its frames too, big and small letters alike. */
export const COUNT = (text: string): string => `(()=>{const q=${JSON.stringify(text.toLowerCase())};if(!q)return 0;const n=d=>{let c=0;try{c=(d.body?.innerText??'').toLowerCase().split(q).length-1;for(const f of d.querySelectorAll('iframe'))if(f.contentDocument)c+=n(f.contentDocument)}catch{}return c};return n(document)})()`;
export function findBar(f: Finding, page: readonly number[], no: (key: string) => number): Ctl[] {
  const x = page[0]! + page[2]! - 400, y = page[1]! + 2, base = { state: '', aid: '', off: false, enabled: true, focus: false, password: false, readonly: false, hasValue: false, press: true, expand: false, toggle: false, select: false, native: false, value: '', full: '' };
  const b = (name: string, at: number, keys: string): Ctl => ({ ...base, id: no(`find/${name}`), role: 'button', name, box: [x + at, y + 10, 28, 28], ui: { keys } });
  return [{ ...base, id: no('find/text'), role: 'edit', name: 'Find', value: f.text.slice(0, 200), full: f.text, hasValue: true, press: false, focus: f.on, box: [x + 12, y + 10, 200, 28], ui: { keys: 'ctrl+f' } }, ...(f.text ? [{ ...base, press: false, id: no('find/count'), role: 'text', name: f.all ? `${f.at}/${f.all}` : '0/0', box: [x + 220, y + 14, 44, 20] as Ctl['box'] }] : []), b('Previous', 272, 'shift+f3'), b('Next', 304, 'f3'), b('Close', 340, 'esc')];
}
