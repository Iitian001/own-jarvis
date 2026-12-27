/** Chooses files that fit and brings several at the same time. A file that does not arrive is replaced by the next one in line. */
import type { LookupFunction } from 'node:net';
import path from 'node:path';
import { fileName, mb, save, type Saved } from './save.ts';
import { fits, look, nasaFiles, SCENES, terms, type Item, type Kind } from './sources.ts';
import { DOOM, type Want } from './words.ts';

const BUSY = 'The free library with these files is busy and gives me nothing more for now. Try again in ten minutes, or ask for something that NASA has too, for example a hurricane or a solar storm.';
export type Got = Saved & { item: Item };
export type Job = { signal: AbortSignal; dir(kind: Kind): string; /** pages of files the owner has already */ had: Set<string>; report(s: string): void; saved(g: Got): void; note?(name: string, why: string): void; lookup?: LookupFunction; /** tests only */ look?: typeof look; seed?: number };
type Line = { of: object; name: string; items: Item[]; more: string[]; must?: RegExp; /** files from here that did not arrive */ bad: number };

const rest = (ms: number, signal: AbortSignal): Promise<void> => new Promise((r) => { const t = setTimeout(r, ms); signal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); });
/** Sites that asked us to come back later: "picture host" -> until when. They are left alone until then, and the next source is taken. */
const busyUntil = new Map<string, number>(), key = (kind: Kind, u: string): string => `${kind} ${new URL(u).hostname}`;
export const calm = (): void => busyUntil.clear(); // tests only
/** "Night sky near Winslow 1", "... 2": one of a series is enough while there are others. */
const series = (t: string): string => `~${t.toLowerCase().replace(/[^\p{L}]/gu, '').slice(0, 24)}`;
/** The searches for one kind: the owner's words, or one scene after the other for a mood. */
const plan = (w: Want, kind: Kind, seed: number): { name: string; q: string[]; must?: RegExp }[] => {
  const k = kind === 'video' ? 'videos' : 'pictures', must = kind === 'video'; if (DOOM.test(w.about)) { const all = SCENES.filter((s) => s[k].length).map((s) => ({ name: `Doomsday - ${s.name}`, q: s[k], ...(must ? { must: s.must } : {}) })), at = seed % all.length; return [...all.slice(at), ...all.slice(0, at)]; }
  const known = SCENES.find((s) => s[k].length && s.said.test(w.about.toLowerCase().replace(/^(?:a|an|the) /, ''))); return [...(known ? [{ name: w.about, q: known[k], ...(must ? { must: known.must } : {}) }] : []), { name: w.about, q: [w.about] }];
};
export async function get(w: Want, j: Job): Promise<{ got: Got[]; why: string[] }> {
  const got: Got[] = [], why: string[] = [], taken = new Set<string>(), sizes = new Map<number, [number, number]>(), mood = DOOM.test(w.about), all = w.pictures + w.videos, seed = j.seed ?? (j.had.size ? Math.floor(Math.random() * 1000) : 0), luck = (): number => (j.seed === undefined ? Math.random() * 0.6 : 0), search: typeof look = async (q, k, o) => (await (j.look ?? look)(q, k, { ...o, without: w.without })).filter((x) => !w.without?.includes(x.from as never) && !(w.without?.length && /\bnasa\b|wikimedia/i.test(x.from))); let failed: unknown, last = 0, resting = false;
  const tell = (now = false): void => { if (!now && Date.now() - last < 400) return; last = Date.now(); const s = [...sizes.values()], n = s.reduce((a, x) => a + x[0], 0); j.report(`${got.length} of ${all} saved${n ? `, ${mb(n)} so far` : ''}`); };
  j.report('Looking for good ones');
  const one = async (kind: Kind, want: number): Promise<void> => {
    if (!want) return; const scenes = plan(w, kind, seed), lines: Line[] = [];
    const fill = async (l: Line): Promise<void> => { while (!l.items.length && l.more.length) { const q = l.more.shift()!, words = q.startsWith('Category:') ? [] : terms(q.replace(/^\w+:/, '')); try { const found = (await search(q, kind, { signal: j.signal, note: j.note })).map((it) => ({ it, s: fits(it, words, w.about, { shape: w.shape, mood, must: l.must }) + luck() })).filter((x) => x.s >= 1).sort((a, b) => b.s - a.s).map((x) => x.it); l.items.push(...found.filter((x) => !j.had.has(x.page)), /* had it already: only when there is nothing else */ ...found.filter((x) => j.had.has(x.page))); } catch (e) { if (j.signal.aborted) throw new Error('Stopped.', { cause: e }); failed = e; j.note?.(q, e instanceof Error ? e.message : String(e)); } } };
    const next = async (slot: number): Promise<{ it: Item; line: Line } | undefined> => { for (let k = 0; k < scenes.length; k++) { const s = scenes[((mood ? slot : 0) /* a mood takes turns; one thing: the drawer looked at by hand first */ + k) % scenes.length]!; let l = lines.find((x) => x.of === s); if (!l) { l = { of: s, name: s.name, items: [], more: [...s.q], must: s.must, bad: 0 }; lines.push(l); } const line = l; busy.set(line, (busy.get(line) ?? Promise.resolve()).then(() => fill(line))); await busy.get(line); for (let it = line.items.shift(); it; it = line.items.shift()) { const like = series(it.title); if (it.urls.length && it.urls.every((u) => (busyUntil.get(key(kind, u)) ?? 0) > Date.now())) { resting = true; continue; } if (taken.has(it.page) || (taken.has(like) && line.items.length > 3)) continue; taken.add(it.page).add(like); return { it, line }; } } return undefined; };
    const busy = new Map<Line, Promise<void>>();
    let slot = 0, bad = 0, no429 = 0; const work = async (): Promise<void> => {
      while (slot < want) { const mine = slot++; for (;;) {
        const x = await next(mine); if (!x || bad > want * 2 + 10) return; const id = Math.random();
        try { const urls = x.it.urls.length ? x.it.urls : await nasaFiles(x.it, j); let s: Saved | undefined, no: unknown = new Error('There is no file.'); const list = urls.slice(0, 3); let again = no429 === 0; for (let i = 0; i < list.length; i++) { const u = list[i]!; try { s = await save(u, { kind, name: fileName(x.line.name), dir: j.dir, signal: j.signal, lookup: j.lookup, headers: { 'user-agent': 'JarvisPersonal/0.1 (personal assistant, one user)' }, tick: (n, of) => { sizes.set(id, [n, of ?? 0]); tell(); } }); break; } catch (e) { if (j.signal.aborted) throw e; sizes.delete(id); no = e; if (/busy/.test(String(e))) { if (again) { again = false; i--; await rest(2500, j.signal); } else if (i === list.length - 1 && ++no429 >= 2) busyUntil.set(key(kind, u), Date.now() + 600_000); } } } if (!s) throw no; const g = { ...s, item: x.it }; got.push(g); j.saved(g); tell(true); break; }
        catch (e) { if (j.signal.aborted) throw new Error('Stopped.', { cause: e }); bad++; const m = e instanceof Error ? e.message : String(e); why.push(m); j.note?.(x.it.from, `${m} ${x.it.page}`); if (!/too large/.test(m) && ++x.line.bad >= 2) x.line.items.length = 0; /* the next drawer or source may do better */ }
      } }
    };
    await Promise.all(Array.from({ length: Math.min(kind === 'video' ? 1 : 3, want) }, work));
  };
  await Promise.all([one('picture', w.pictures), one('video', w.videos)]); if (!got.length && failed) throw failed; if (!got.length && (resting || why.length)) throw new Error(resting || /busy/.test(why[0]!) ? BUSY : why[0]); if (resting && got.length < all) why.push(BUSY); return { got, why };
}
/** What stands in Sources.txt for one file. */
export const credit = (g: Pick<Got, 'path' | 'url'> & { item?: Item }): string => [path.basename(g.path), ...(g.item ? [`  Title: ${g.item.title}`, `  By: ${g.item.author}`, `  Licence: ${g.item.licence}${g.item.licenceUrl ? ` (${g.item.licenceUrl})` : ''}`, `  From: ${g.item.from}, ${g.item.page}`] : ['  Title and author: not known', '  Licence: not known. It is for your own use until you have asked the owner of the site.', `  From: ${g.url}`]), `  Downloaded: ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`, '', ''].join('\r\n');
