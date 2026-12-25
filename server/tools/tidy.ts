/** Tidying Downloads: the one implementation behind the Files page, tidy_downloads and "sort my downloads". Loose files go into folders by kind. Folders and programs stay. Nothing is deleted or written over, and Undo puts every file back. */
import fs from 'node:fs';
import path from 'node:path';
import type { Places } from './places.ts';
import { SKIP } from './find.ts';

const GROUPS: [string, RegExp][] = [
  ['Documents', /\.(pdf|docx?|odt|rtf|txt|md|epub|pages)$/i], ['Spreadsheets', /\.(xlsx?|ods|csv|tsv)$/i], ['Presentations', /\.(pptx?|odp|key)$/i], ['Pictures', /\.(jpe?g|png|gif|webp|bmp|heic|tiff?|svg|avif|psd)$/i],
  ['Videos', /\.(mp4|mkv|mov|avi|webm|wmv|m4v)$/i], ['Music', /\.(mp3|wav|flac|m4a|ogg|aac|wma|opus)$/i], ['Archives', /\.(zip|7z|rar|tar|gz|tgz|bz2|xz|iso)$/i],
];
/** Programs, installers, scripts, shortcuts and documents with macros: they may belong to what lies beside them, so they stay where they are. */
const PROGRAM = /\.(exe|msi|msp|mst|msix(bundle)?|appx(bundle)?|appinstaller|apk|dmg|pkg|deb|rpm|appimage|jar|com|scr|pif|cpl|dll|sys|ocx|drv|bat|cmd|ps[12]|psm1|psd1|vbs?|vbe|jse?|mjs|cjs|wsf?|wsh|hta|sh|bash|py[wc]?|rb|pl|php|lnk|url|reg|inf|gadget|application|appref-ms|msc|xll|do[ct]m|xl[st]m|xlsb|xlam|p[po][ts]m|ppam|ppsm|crx|xpi|run|bin)$/i;
/** Files a browser is still writing, and files that belong to Windows. */
export const UNFINISHED = /\.(crdownload|part|partial|tmp|temp|download|opdownload|!ut)$|^~\$|^(desktop\.ini|thumbs\.db)$/i;
/** From and to are names inside the folder. */
export type Move = { from: string; to: string; kind: string };
export type Undo = { root: string; moves: [string, string][]; made: string[] };
export type TidyPlan = { folder: string; moves: Move[]; left: string[] };
export const kindOf = (n: string): string | undefined => (PROGRAM.test(n) ? undefined : GROUPS.find(([, r]) => r.test(n))?.[0] ?? 'Other');
/** A real folder, not a link to somewhere else: a link would carry the files out of the folder Jarvis may use. */
const realDir = (p: string): boolean => { const s = fs.lstatSync(p, { throwIfNoEntry: false }); return !!s && !s.isSymbolicLink() && s.isDirectory(); };

/** `now`: files changed in the last five seconds may still be being written, and wait. Without it they do not. */
export function plan(dir: string, hidden: (name: string) => boolean, now = Date.now()): Move[] {
  const all = fs.readdirSync(dir, { withFileTypes: true }), names = new Set(all.map((e) => e.name.toLowerCase())), out: Move[] = [], taken = new Set<string>(), busy = new Set([...names].filter((n) => UNFINISHED.test(n)).map((n) => n.replace(/\.[^.]+$/, '')));
  for (const e of all) {
    if (!e.isFile() || e.name.startsWith('.') || UNFINISHED.test(e.name) || hidden(e.name) || busy.has(e.name.toLowerCase())) continue; let s: fs.Stats; try { s = fs.statSync(path.join(dir, e.name)); } catch { continue; } if (now - s.mtimeMs < 5000 && s.mtimeMs <= now) continue; // perhaps still being written
    const kind = kindOf(e.name); if (!kind || all.some((x) => x.name.toLowerCase() === kind.toLowerCase() && !realDir(path.join(dir, x.name)))) continue; // a file or a link has the name of the folder
    const { name, ext } = path.parse(e.name); let to = path.join(kind, e.name); for (let n = 2; taken.has(to.toLowerCase()) || fs.existsSync(path.join(dir, to)); n++) to = path.join(kind, `${name} (${n})${ext}`);
    taken.add(to.toLowerCase()); out.push({ from: e.name, to, kind }); if (out.length >= 3000) break;
  }
  return out.sort((a, b) => a.to.localeCompare(b.to));
}
/** Every file to its old place, and the folders away that were made for it. One that cannot go back does not hold up the others, and a second try goes on with what is left. Gives the ones that could not go back. */
export function back(u: Undo): string[] {
  const bad: string[] = [];
  for (const [from, to] of [...u.moves].reverse()) { const a = path.join(u.root, to), b = path.join(u.root, from); try { if (!fs.existsSync(a)) { if (fs.existsSync(b)) continue; throw new Error('gone'); } if (fs.existsSync(b)) throw new Error('taken'); if (!realDir(path.dirname(a))) throw new Error('link'); fs.renameSync(a, b); } catch { bad.push(from); } }
  for (const k of u.made) { try { fs.rmdirSync(path.join(u.root, k)); } catch { /* something else is in it now */ } } return bad;
}
/** Moves what it can. A file that does not go stays and is counted, so what was moved always has its Undo. */
export async function moveAll(root: string, list: Move[], signal: AbortSignal): Promise<{ undo: Undo; left: number }> {
  const moves: [string, string][] = [], made: string[] = []; let left = 0;
  for (const m of list) {
    if (signal.aborted) { const bad = back({ root, moves, made }); throw new Error(bad.length ? `Stopped. These files are in their new folders: ${bad.slice(0, 10).join(', ')}.` : 'Stopped. Every file is back in its place.'); } // half sorted and without Undo is worse than not sorted
    const to = path.join(root, m.to), folder = path.dirname(to);
    try { if (!fs.lstatSync(folder, { throwIfNoEntry: false })) { await fs.promises.mkdir(folder); made.push(m.kind); } if (!realDir(folder) || fs.existsSync(to)) throw new Error('taken'); await fs.promises.rename(path.join(root, m.from), to); moves.push([m.from, m.to]); } catch { left++; } // open in another program, gone meanwhile, or the folder is no folder
  }
  for (const k of made) { try { fs.rmdirSync(path.join(root, k)); } catch { /* it holds files */ } }
  return { undo: { root, moves, made: made.filter((k) => fs.existsSync(path.join(root, k))) }, left };
}
export async function undoTidy(u: Undo): Promise<void> {
  const bad = back(u); if (bad.length) throw new Error(`${count(u.moves.length - bad.length)} went back. These did not, because they were moved, or something else has their old name: ${bad.slice(0, 10).join(', ')}${bad.length > 10 ? ' and more' : ''}.`);
}
export const count = (n: number): string => `${n} ${n === 1 ? 'file' : 'files'}`;
export const groups = (l: Move[]): [string, Move[]][] => [...new Set(l.map((m) => m.kind))].map((k) => [k, l.filter((m) => m.kind === k)]);
export const told = (list: Move[], u: Undo, left: number): string => `${groups(list.filter((m) => u.moves.some(([f]) => f === m.from))).map(([k, l]) => `${l.length} in ${k}`).join(', ')}.${left ? ` ${count(left)} stayed, because another program uses ${left === 1 ? 'it' : 'them'}, or ${left === 1 ? 'its' : 'their'} folder could not be used.` : ''}`;

/** What the Files page shows and tidy_downloads does, up to 200 files at a time. */
export function planTidy(places: Places): TidyPlan {
  const folder = places.allow('Downloads');
  if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) throw new Error('There is no Downloads folder I may use.');
  const moves = plan(folder, (n) => places.hidden(n), Infinity).slice(0, 200), go = new Set(moves.map((m) => m.from));
  return { folder, moves, left: fs.readdirSync(folder).filter((n) => !go.has(n) && !n.startsWith('.') && !places.hidden(n) && !SKIP.has(n.toLowerCase())) };
}
export function tidyPreview(p: TidyPlan): string {
  if (!p.moves.length) return `Nothing to tidy in ${p.folder}. Folders and programs stay where they are. Nothing is deleted.`;
  return `Tidy ${p.folder} by moving ${count(p.moves.length)} into type folders. Nothing is deleted.\n\n${p.moves.map((m) => `${path.join(p.folder, m.from)}\n→ ${path.join(p.folder, m.to)}`).join('\n\n')}${p.left.length ? `\n\nLeft in place: ${p.left.slice(0, 20).join(', ')}${p.left.length > 20 ? '…' : ''}` : ''}`;
}
