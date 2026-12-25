/** Clean desk: the files that lie loose in Downloads go into folders by kind. One question with the whole list, never over another file, and Undo puts every file back. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as z from 'zod';
import { defineTool } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import { shareTools } from '../tools/shared.ts';

const KINDS: [string, RegExp][] = [
  ['Documents', /\.(pdf|docx?|odt|rtf|txt|md|epub|pages)$/i], ['Tables', /\.(xlsx?|xlsm|ods|csv|tsv)$/i], ['Presentations', /\.(pptx?|odp|key)$/i], ['Pictures', /\.(jpe?g|png|gif|webp|bmp|heic|tiff?|svg|avif|psd)$/i],
  ['Videos', /\.(mp4|mkv|mov|avi|webm|wmv|m4v)$/i], ['Music', /\.(mp3|wav|flac|m4a|ogg|aac|wma|opus)$/i], ['Packed files', /\.(zip|7z|rar|tar|gz|tgz|bz2|xz|iso)$/i], ['Programs', /\.(exe|msi|msix|appx|apk|dmg|deb|rpm|jar)$/i],
];
/** Files a browser is still writing, and files that belong to Windows. */
export const UNFINISHED = /\.(crdownload|part|partial|tmp|temp|download|opdownload|!ut)$|^~\$|^(desktop\.ini|thumbs\.db)$/i;
type Move = { from: string; to: string; kind: string };
type Undo = { root: string; moves: [string, string][]; made: string[] };
const kindOf = (n: string): string => KINDS.find(([, r]) => r.test(n))?.[0] ?? 'Other';

export function plan(dir: string, hidden: (name: string) => boolean, now = Date.now()): Move[] {
  const all = fs.readdirSync(dir, { withFileTypes: true }), names = new Set(all.map((e) => e.name.toLowerCase())), out: Move[] = [], taken = new Set<string>(), busy = new Set([...names].filter((n) => UNFINISHED.test(n)).map((n) => n.replace(/\.[^.]+$/, '')));
  for (const e of all) {
    if (!e.isFile() || e.name.startsWith('.') || UNFINISHED.test(e.name) || hidden(e.name) || busy.has(e.name.toLowerCase())) continue; let s: fs.Stats; try { s = fs.statSync(path.join(dir, e.name)); } catch { continue; } if (now - s.mtimeMs < 5000 && s.mtimeMs <= now) continue; // perhaps still being written
    const kind = kindOf(e.name), { name, ext } = path.parse(e.name); if (all.some((x) => x.name.toLowerCase() === kind.toLowerCase() && !x.isDirectory())) continue; let to = path.join(kind, e.name); for (let n = 2; taken.has(to.toLowerCase()) || fs.existsSync(path.join(dir, to)); n++) to = path.join(kind, `${name} (${n})${ext}`);
    taken.add(to.toLowerCase()); out.push({ from: e.name, to, kind }); if (out.length >= 3000) break;
  }
  return out.sort((a, b) => a.to.localeCompare(b.to));
}
const count = (n: number): string => `${n} ${n === 1 ? 'file' : 'files'}`, groups = (l: Move[]): [string, Move[]][] => [...new Set(l.map((m) => m.kind))].map((k) => [k, l.filter((m) => m.kind === k)]);

/** Every file to its old place, and the folders away that were made for it. Gives the ones that could not go back. */
function back(u: Undo): string[] {
  const bad: string[] = []; for (const [from, to] of [...u.moves].reverse()) { const a = path.join(u.root, to), b = path.join(u.root, from); try { if (!fs.existsSync(a)) { if (fs.existsSync(b)) continue; throw new Error('gone'); } if (fs.existsSync(b)) throw new Error('taken'); fs.renameSync(a, b); } catch { bad.push(from); } }
  for (const k of u.made) { try { fs.rmdirSync(path.join(u.root, k)); } catch { /* something else is in it now */ } } return bad;
}
export function sortTool(ctx: ModuleContext): void {
  const dir = (): string => { const p = shareTools.get(ctx).places; return p.allow('Downloads'); }, now = (): Move[] => { const p = shareTools.get(ctx).places; return plan(dir(), (n) => p.hidden(n)); };
  /** The list the question shows is the list that is moved: a file that is finished meanwhile must not make the yes worthless. */ let shown: Move[] | undefined; const listed = (): Move[] => (shown ??= now());
  const mine = new Set<string>(); ctx.onStop(ctx.bus.on('tool.start', (e) => { if (e.name === 'sort_downloads') mine.add(e.callId); })); ctx.onStop(ctx.bus.on('tool.end', (e) => { if (mine.delete(e.callId)) shown = undefined; })); // the next time it looks anew, also after a no
  const print = (l: Move[]): string => createHash('sha256').update(JSON.stringify(l.map((m) => { const s = fs.statSync(path.join(dir(), m.from), { throwIfNoEntry: false }); return [m.from, m.to, s?.size, s?.mtimeMs]; }))).digest('hex');
  ctx.tools.register(defineTool({
    name: 'sort_downloads', title: 'Sort the Downloads folder?', risk: 2, kind: 'write', reversible: true, timeoutMs: 120_000, description: 'Put the loose files in the Downloads folder into folders by kind (Documents, Pictures, Programs and so on). Shows the list and asks once. Never overwrites or deletes. Undo puts everything back.',
    input: z.object({}), available: () => { try { return fs.existsSync(dir()) ? true : 'There is no Downloads folder.'; } catch (e) { return e instanceof Error ? e.message : String(e); } }, bind: () => print(listed()),
    preview: () => { const l = listed(); return l.length ? [`Move ${count(l.length)} in ${dir()} into folders. Nothing is deleted, and Undo puts every file back.`, ...groups(l).map(([k, m]) => `${k} (${m.length}): ${m.slice(0, 40).map((x) => x.from).join(', ')}${m.length > 40 ? ` and ${m.length - 40} more` : ''}`)].join('\n') : `Nothing lies loose in ${dir()}.`; },
    run: async (_a, c) => {
      const root = dir(), list = listed().slice(), moves: [string, string][] = [], made: string[] = []; let left = 0; if (!list.length) return 'The Downloads folder is tidy already.';
      for (const m of list) {
        if (c.signal.aborted) { back({ root, moves, made }); throw new Error('Stopped. Every file is back in its place.'); } // half sorted and without Undo is worse than not sorted
        const to = path.join(root, m.to), folder = path.dirname(to); if (!fs.existsSync(folder)) { await fs.promises.mkdir(folder); made.push(m.kind); }
        try { if (fs.existsSync(to)) throw new Error('taken'); await fs.promises.rename(path.join(root, m.from), to); moves.push([m.from, m.to]); } catch { left++; } // open in another program, or gone meanwhile
      }
      for (const k of made) if (!fs.readdirSync(path.join(root, k)).length) fs.rmdirSync(path.join(root, k));
      c.undoable({ root, moves, made: made.filter((k) => fs.existsSync(path.join(root, k))) } satisfies Undo); if (!moves.length) throw new Error('I could not move any file. They may be open in another program.');
      return `Sorted ${count(moves.length)}: ${groups(list.filter((m) => moves.some(([f]) => f === m.from))).map(([k, l]) => `${l.length} in ${k}`).join(', ')}.${left ? ` ${count(left)} stayed, because another program uses ${left === 1 ? 'it' : 'them'}.` : ''}`;
    },
    undo: async (d) => {
      const u = d as unknown as Undo, bad = back({ ...u, root: shareTools.get(ctx).places.allow(u.root) });
      if (bad.length) throw new Error(`${count(u.moves.length - bad.length)} went back. These did not, because they were moved, or something else has their old name: ${bad.slice(0, 10).join(', ')}${bad.length > 10 ? ' and more' : ''}.`);
    },
  }));
}
