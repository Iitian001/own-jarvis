import fs from 'node:fs';
import path from 'node:path';
import { canRunCode, type Places } from './places.ts';
import { SKIP, TYPES } from './find.ts';

export type TidyMove = { from: string; to: string; group: string };
export type TidyPlan = { folder: string; moves: TidyMove[]; left: string[]; made: string[] };

const GROUPS: [string, RegExp][] = [['Documents', TYPES.document!], ['Pictures', TYPES.picture!], ['Videos', TYPES.video!], ['Music', TYPES.music!], ['Spreadsheets', TYPES.spreadsheet!], ['Presentations', TYPES.presentation!], ['Archives', TYPES.archive!]];
const groupOf = (name: string): string | undefined => GROUPS.find(([, re]) => re.test(name))?.[0];

/** Files sitting in Downloads, grouped by type. Folders, programs and unknown kinds stay where they are. Nothing is deleted. */
export function planTidy(places: Places): TidyPlan {
  const folder = places.allow('Downloads');
  if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) throw new Error('There is no Downloads folder I may use.');
  const moves: TidyMove[] = [], left: string[] = [], made: string[] = [];
  for (const e of fs.readdirSync(folder, { withFileTypes: true })) {
    if (e.isSymbolicLink() || places.hidden(e.name) || SKIP.has(e.name.toLowerCase()) || e.name.startsWith('.')) continue;
    const from = path.join(folder, e.name);
    if (e.isDirectory()) { left.push(e.name); continue; }
    if (!e.isFile() || canRunCode(from)) { left.push(e.name); continue; }
    const group = groupOf(e.name); if (!group) { left.push(e.name); continue; }
    const destDir = path.join(folder, group), to = path.join(destDir, e.name);
    if (fs.existsSync(to)) { left.push(e.name); continue; }
    if (!fs.existsSync(destDir)) made.push(destDir);
    moves.push({ from, to, group });
    if (moves.length >= 200) break;
  }
  return { folder, moves, left, made: [...new Set(made)] };
}

export function tidyPreview(plan: TidyPlan): string {
  if (!plan.moves.length) return `Nothing to tidy in ${plan.folder}. Folders, programs and unknown files stay where they are. Nothing is deleted.`;
  return `Tidy ${plan.folder} by moving ${plan.moves.length} ${plan.moves.length === 1 ? 'file' : 'files'} into type folders. Nothing is deleted.\n\n${plan.moves.map((m) => `${m.from}\n→ ${m.to}`).join('\n\n')}${plan.left.length ? `\n\nLeft in place: ${plan.left.slice(0, 20).join(', ')}${plan.left.length > 20 ? '…' : ''}` : ''}`;
}

export async function runTidy(plan: TidyPlan): Promise<{ moves: TidyMove[]; made: string[] }> {
  const done: TidyMove[] = [];
  for (const dir of plan.made) await fs.promises.mkdir(dir, { recursive: true });
  for (const m of plan.moves) {
    if (!fs.existsSync(m.from) || fs.existsSync(m.to)) continue;
    await fs.promises.mkdir(path.dirname(m.to), { recursive: true });
    await fs.promises.rename(m.from, m.to); done.push(m);
  }
  return { moves: done, made: plan.made };
}

export async function undoTidy(data: { moves: TidyMove[]; made: string[] }): Promise<void> {
  for (const m of [...data.moves].reverse()) {
    if (fs.existsSync(m.from)) throw new Error(`Something is already at ${m.from}, so I left the tidy as it is.`);
    if (!fs.existsSync(m.to)) continue;
    await fs.promises.rename(m.to, m.from);
  }
  for (const dir of data.made) { try { if (fs.existsSync(dir) && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir); } catch { /* keep a folder that is no longer empty */ } }
}
