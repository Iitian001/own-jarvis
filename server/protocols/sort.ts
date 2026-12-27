/** Clean desk: the files that lie loose in Downloads go into folders by kind. One question with the whole list, never over another file, and Undo puts every file back. */
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as z from 'zod';
import { defineTool } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import { shareTools } from '../tools/shared.ts';
import { count, groups, moveAll, plan, told, undoTidy, type Move, type Undo } from '../tools/tidy.ts';

export { plan, UNFINISHED } from '../tools/tidy.ts';

export function sortTool(ctx: ModuleContext): void {
  const dir = (): string => { const p = shareTools.get(ctx).places; return p.allow('Downloads'); }, now = (): Move[] => { const p = shareTools.get(ctx).places; return plan(dir(), (n) => p.hidden(n)); };
  /** The list the question shows is the list that is moved: a file that is finished meanwhile must not make the yes worthless. */ let shown: Move[] | undefined; const listed = (): Move[] => (shown ??= now());
  const mine = new Set<string>(); ctx.onStop(ctx.bus.on('tool.start', (e) => { if (e.name === 'sort_downloads') mine.add(e.callId); })); ctx.onStop(ctx.bus.on('tool.end', (e) => { if (mine.delete(e.callId)) shown = undefined; })); // the next time it looks anew, also after a no
  const print = (l: Move[]): string => createHash('sha256').update(JSON.stringify(l.map((m) => { const s = fs.statSync(path.join(dir(), m.from), { throwIfNoEntry: false }); return [m.from, m.to, s?.size, s?.mtimeMs]; }))).digest('hex');
  ctx.tools.register(defineTool({
    name: 'sort_downloads', title: 'Sort the Downloads folder?', risk: 3, kind: 'write', reversible: true, free: true, flow: { persists: true }, timeoutMs: 120_000, description: 'Put the loose files in the Downloads folder into folders by kind (Documents, Pictures, Spreadsheets and so on). Folders and programs stay. Shows the list and always asks first. Outside text cannot start this. Never overwrites or deletes. Undo puts everything back.',
    input: z.object({}), available: () => { try { return fs.existsSync(dir()) ? true : 'There is no Downloads folder.'; } catch (e) { return e instanceof Error ? e.message : String(e); } }, bind: () => print(listed()),
    preview: () => { const l = listed(); return l.length ? [`Move ${count(l.length)} in ${dir()} into folders. Nothing is deleted, and Undo puts every file back.`, ...groups(l).map(([k, m]) => `${k} (${m.length}): ${m.slice(0, 40).map((x) => x.from).join(', ')}${m.length > 40 ? ` and ${m.length - 40} more` : ''}`)].join('\n') : `Nothing lies loose in ${dir()}.`; },
    run: async (_a, c) => {
      const run = ctx.runs.get(c.runId); if (!run || (run.origin !== 'owner' && run.origin !== 'voice')) throw new Error('Only you can sort the Downloads folder.'); if (run.labels.untrusted) throw new Error('Outside text cannot sort the Downloads folder. Ask me yourself, with no page, mail or screen text in this chat.');
      const root = dir(), list = listed().slice(); if (!list.length) return 'The Downloads folder is tidy already.';
      const did = await moveAll(root, list, c.signal); c.undoable(did.undo); if (!did.undo.moves.length) throw new Error('I could not move any file. They may be open in another program.');
      return `Sorted ${count(did.undo.moves.length)}: ${told(list, did.undo, did.left)}`;
    },
    undo: async (d) => { const u = d as unknown as Undo; await undoTidy({ ...u, root: shareTools.get(ctx).places.allow(u.root) }); },
  }));
}
