/** Chooses files that fit and brings several at the same time. A file that does not arrive is replaced by the next one in line. */
import type { LookupFunction } from 'node:net';
import path from 'node:path';
import { fileName, mb, save, type Saved } from './save.ts';
import { fits, look, nasaFiles, SCENES, terms, type Item, type Kind } from './sources.ts';
import { DOOM, type Want } from './words.ts';

export type Got = Saved & { item: Item };
export type Job = { signal: AbortSignal; dir(kind: Kind): string; /** pages of files the owner has already */ had: Set<string>; report(s: string): void; saved(g: Got): void; note?(name: string, why: string): void; lookup?: LookupFunction; /** tests only */ look?: typeof look; seed?: number };
type Line = { name: string; items: Item[]; more: string[] };

/** "Night sky near Winslow 1", "... 2": one of a series is enough while there are others. */
const series = (t: string): string => `~${t.toLowerCase().replace(/[^\p{L}]/gu, '').slice(0, 24)}`;
/** The searches for one kind: the owner's words, or one scene after the other for a mood. */
const plan = (w: Want, kind: Kind, seed: number): { name: string; q: string[] }[] => {
  if (!DOOM.test(w.about)) return [{ name: w.about, q: [w.about] }]; const all = SCENES.map((s) => ({ name: `Doomsday - ${s.name}`, q: s[kind === 'video' ? 'videos' : 'pictures'] })).filter((s) => s.q.length), k = seed % all.length; return [...all.slice(k), ...all.slice(0, k)];
};
export async function get(w: Want, j: Job): Promise<{ got: Got[]; why: string[] }> {
  const got: Got[] = [], why: string[] = [], taken = new Set<string>(), sizes = new Map<number, [number, number]>(), mood = DOOM.test(w.about), all = w.pictures + w.videos, seed = j.seed ?? Math.floor(Math.random() * 1000), search = j.look ?? look; let failed: unknown, last = 0;
  const tell = (now = false): void => { if (!now && Date.now() - last < 400) return; last = Date.now(); const s = [...sizes.values()], n = s.reduce((a, x) => a + x[0], 0); j.report(`${got.length} of ${all} saved${n ? `, ${mb(n)} so far` : ''}`); };
  j.report('Looking for good ones');
  const one = async (kind: Kind, want: number): Promise<void> => {
    if (!want) return; const scenes = plan(w, kind, seed), lines: Line[] = [];
    const fill = async (l: Line): Promise<void> => { while (!l.items.length && l.more.length) { const q = l.more.shift()!, words = terms(q); try { const found = (await search(q, kind, { signal: j.signal, note: j.note })).map((it) => ({ it, s: fits(it, words, w.about, { shape: w.shape, mood }) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s).map((x) => x.it); l.items.push(...found.filter((x) => !j.had.has(x.page)), /* had it already: only when there is nothing else */ ...found.filter((x) => j.had.has(x.page))); } catch (e) { if (j.signal.aborted) throw new Error('Stopped.', { cause: e }); failed = e; } } };
    const next = async (slot: number): Promise<{ it: Item; name: string } | undefined> => { for (let k = 0; k < scenes.length; k++) { const s = scenes[(slot + k) % scenes.length]!; let l = lines.find((x) => x.name === s.name); if (!l) { l = { name: s.name, items: [], more: [...s.q] }; lines.push(l); } const line = l; busy.set(line, (busy.get(line) ?? Promise.resolve()).then(() => fill(line))); await busy.get(line); for (let it = line.items.shift(); it; it = line.items.shift()) { const like = series(it.title); if (taken.has(it.page) || (taken.has(like) && line.items.length > 3)) continue; taken.add(it.page).add(like); return { it, name: line.name }; } } return undefined; };
    const busy = new Map<Line, Promise<void>>();
    let slot = 0, bad = 0; const work = async (): Promise<void> => {
      while (slot < want) { const mine = slot++; for (;;) {
        const x = await next(mine); if (!x || bad > want * 2 + 4) return; const key = Math.random();
        try { const urls = x.it.urls.length ? x.it.urls : await nasaFiles(x.it, j); let s: Saved | undefined, no: unknown = new Error('There is no file.'); for (const u of urls.slice(0, 3)) { try { s = await save(u, { kind, name: fileName(x.name), dir: j.dir, signal: j.signal, lookup: j.lookup, headers: { 'user-agent': 'JarvisPersonal/0.1 (personal assistant, one user)' }, tick: (n, of) => { sizes.set(key, [n, of ?? 0]); tell(); } }); break; } catch (e) { if (j.signal.aborted) throw e; sizes.delete(key); no = e; } } if (!s) throw no; const g = { ...s, item: x.it }; got.push(g); j.saved(g); tell(true); break; }
        catch (e) { if (j.signal.aborted) throw new Error('Stopped.', { cause: e }); bad++; const m = e instanceof Error ? e.message : String(e); why.push(m); }
      } }
    };
    await Promise.all(Array.from({ length: Math.min(kind === 'video' ? 1 : 3, want) }, work));
  };
  await Promise.all([one('picture', w.pictures), one('video', w.videos)]); if (!got.length && failed) throw failed; if (!got.length && why.length) throw new Error(why[0]); return { got, why };
}
/** What stands in Sources.txt for one file. */
export const credit = (g: Pick<Got, 'path' | 'url'> & { item?: Item }): string => [path.basename(g.path), ...(g.item ? [`  Title: ${g.item.title}`, `  By: ${g.item.author}`, `  Licence: ${g.item.licence}${g.item.licenceUrl ? ` (${g.item.licenceUrl})` : ''}`, `  From: ${g.item.from}, ${g.item.page}`] : ['  Title and author: not known', '  Licence: not known. It is for your own use until you have asked the owner of the site.', `  From: ${g.url}`]), `  Downloaded: ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`, '', ''].join('\r\n');
