import { Unsure } from './web.ts';
import type { Bench } from './works.ts';

/** One paste of a picture, a table or cells: it goes onto the clipboard, Ctrl+V, `seen` looks for it on the screen, and only then what the owner had copied before is put back, also when the paste went wrong. */
export async function pasted<T>(b: Bench, what: { /** words in the name of a picture, or empty for the newest one */ find: string } | { rows: string[][]; /** of the first row */ colour?: string } | { cells: string[][] }, no: string, seen: () => Promise<T>): Promise<T> {
  const r = await b.tool('copy_to_paste', what); try { if (!r.ok) throw new Unsure(/I find (?:no|\d+) pictures? [^\n"]{0,80}?\.(?: Say the whole name of one\.)?/.exec(r.text)?.[0] ?? no); await b.step({ do: 'keys', chord: 'ctrl+v' }); return await seen(); } finally { await b.tool('clipboard_back', {}).catch(() => {}); }
}
