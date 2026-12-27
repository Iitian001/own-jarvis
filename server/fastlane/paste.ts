import { Unsure } from './web.ts';
import type { Bench } from './works.ts';

/** One paste of a picture, a table or cells: it goes onto the clipboard, Ctrl+V, `seen` looks for it on the screen, and only then what the owner had copied before is put back, also when the paste went wrong. */
export async function pasted<T>(b: Bench, what: { picture: string } | { rows: string[][]; /** of the first row */ colour?: string } | { cells: string[][] }, no: string, seen: () => Promise<T>): Promise<T> {
  const r = await b.tool('copy_to_paste', what); try { if (!r.ok) throw new Unsure(no); await b.step({ do: 'keys', chord: 'ctrl+v' }); return await seen(); } finally { await b.tool('clipboard_back', {}).catch(() => {}); }
}
