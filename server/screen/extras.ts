/** What stands on a form beside the things the owner said yes to: another recipient, a file, more text. In doubt it is reported, and the owner is asked again. */
import type { Look } from '../../shared/index.ts';
import { norm } from './review.ts';
import type { Found } from './types.ts';

const MAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, FILE = /[^\s\\/:*?"<>|]+\.(?:pdf|docx?|xlsx?|pptx?|zip|rar|7z|jpe?g|png|gif|heic|webp|mp4|mov|mp3|wav|txt|csv|apk|exe|msi)\b/gi;
const flat = (s: string): string => norm(s).toLowerCase().replace(/[^\p{L}\p{N}@.+]+/gu, ' ').trim();
/** The browser's own address and search boxes are not part of the form. */
const AROUND = /^(address( and search)? bar|search\b.*|.*\bsearch( box| bar)?)$/i;
/** Fields as [name, value], from the text the owner would see. A line that merely looks like a field counts as one, which at worst asks once more. */
export const fields = (content = ''): [string, string][] => content.split(/\n(?= {2}\S[^\n]*?: )/).filter((x) => !/^ {2}to \S+$/.test(x)).map((x) => { const i = x.indexOf(': '); return [x.slice(0, i < 0 ? 0 : i).trim(), x.slice(i < 0 ? 0 : i + 2)]; });

export type Extra = { label: string; value: string };
export function extras(l: Look, f: Found, o: { want: string[]; normal?: RegExp; whole?: boolean }): Extra[] {
  const want = o.want.map(flat), all = want.join(' \n '), out: Extra[] = [], add = (label: string, value: string): void => { if (!out.some((x) => x.label === label && x.value === value)) out.push({ label, value }); }, has = (v: string): boolean => out.some((x) => `${x.label} ${x.value}`.toLowerCase().includes(v.toLowerCase()));
  const expected = (name: string, value: string): boolean => { const v = flat(value); return !v || v === 'false' || v === 'off' || want.includes(v) || v === flat(name) || (v === 'chosen' && !o.whole) /* the line that is open in a list */ || AROUND.test(name) || !!o.normal?.test(name); };
  const whole = fields(f.content), shown = (v: string): boolean => /…$/.test(v) && v.length > 180 && whole.some(([, x]) => flat(x).startsWith(flat(v.slice(0, -1)))); // the control list shortens long texts; the whole one is judged as a field
  for (const [name, value] of whole) if (!expected(name, value)) add(name || 'Field', value);
  for (const c of l.controls) if (/^(edit|textbox|combo|textarea)/.test(c.role) && !c.secret && c.value && !expected(c.name, c.value) && !shown(c.value) && !has(`${c.name || 'field'} ${c.value.slice(0, 80)}`)) add(c.name || 'Field', c.value);
  for (const c of l.controls) if (/^(remove|delete) (attachment|file|photo|image)\b|^attachment\b.*\S/i.test(c.name)) add('Attached', c.name);
  if (o.whole) {
    const own = new Set(`${l.title} ${l.controls.filter((c) => /^google account:/i.test(c.name)).map((c) => c.name).join(' ')}`.toLowerCase().match(MAIL) ?? []), text = [...l.controls.map((c) => `${c.name} ${c.value ?? ''}`), l.text ?? ''].join('\n');
    for (const m of new Set(text.toLowerCase().match(MAIL) ?? [])) if (!own.has(m) && !all.includes(flat(m)) && !has(m)) add('Address on the page', m);
    for (const m of new Set(text.match(FILE) ?? [])) if (!all.includes(flat(m)) && !has(m)) add('Attached', m);
  }
  return out;
}
