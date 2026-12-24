import { createHash, randomUUID } from 'node:crypto';
import * as z from 'zod';
import { defineTool } from '../../shared/index.ts';
import { HttpError } from '../core/http.ts';
import type { ModuleContext } from '../core/module.ts';
import type { Migration } from '../core/schema.ts';

export const notesMigration: Migration = { id: 'tools-notes-1', sql: 'create table notes(id text primary key, title text not null, text text not null, outside int not null default 0, created int not null, updated int not null, deleted int); create index notes_updated on notes(updated);' };
export type Note = { id: string; title: string; text: string; created: number; updated: number };
type Row = Note & { outside: number; deleted: number | null };

export function noteTools(ctx: ModuleContext): void {
  const db = ctx.db, live = 'deleted is null', pub = (r: Row): Note => ({ id: r.id, title: r.title, text: r.text, created: r.created, updated: r.updated });
  // The owner's deleted notes can be brought back for 30 days, then they are really gone.
  db.prepare('delete from notes where deleted<?').run(Date.now() - 30 * 864e5);
  const get = (id: string) => db.prepare(`select * from notes where id=? and ${live}`).get(id) as Row | undefined;
  const named = (t: string) => db.prepare(`select * from notes where title=? collate nocase and ${live} order by updated desc limit 1`).get(t) as Row | undefined;
  const find = (q: string | undefined, max: number): Row[] => { const w = (q?.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []).slice(0, 8); return (db.prepare(`select * from notes where ${live} ${w.map(() => 'and lower(title||\' \'||text) like ?').join(' ')} order by updated desc limit ?`).all(...w.map((x) => `%${x}%`), max) as Row[]); };
  const write = (n: { id?: string; title: string; text: string; outside: boolean }): string => { const now = Date.now(), id = n.id ?? randomUUID().slice(0, 8); db.prepare('insert into notes(id,title,text,outside,created,updated) values(?,?,?,?,?,?) on conflict(id) do update set title=excluded.title, text=excluded.text, outside=max(outside,excluded.outside), updated=excluded.updated').run(id, n.title, n.text, n.outside ? 1 : 0, now, now); return id; };
  const sha = (s: string) => createHash('sha256').update(s).digest('hex');
  /** Undo never throws away what was written after it. */
  const same = (x: { id: string; now?: string }) => { const n = get(x.id); if (x.now && (!n || sha(n.text) !== x.now)) throw new Error('The note changed since then, so I left it alone.'); };
  const drop = (id: string) => db.prepare(`update notes set deleted=? where id=? and ${live}`).run(Date.now(), id).changes === 1;

  ctx.tools.register(defineTool({
    name: 'save_note', title: 'Save a note', core: true, risk: 1, kind: 'local', reversible: true, flow: { persists: true }, description: 'Save a note or a list (shopping, ideas, to-do). With add set to true the text goes to the end of the note with that title. For facts about the owner use remember.',
    input: z.object({ title: z.string().min(1).max(120), text: z.string().min(1).max(50_000), add: z.boolean().default(false).describe('add to the existing note') }), preview: (a) => `${a.add ? 'Add to the note' : 'Save the note'} "${a.title}"\n\n${a.text}`,
    run: async (a, c) => { const old = named(a.title); if (old && !a.add) throw new Error(`There is already a note called "${old.title}". Set add to true, or use another title.`); const text = old ? `${old.text}\n${a.text}` : a.text; if (text.length > 200_000) throw new Error('That note is full. Start a new one with another title.'); const id = write({ id: old?.id, title: old?.title ?? a.title, text, outside: !!ctx.runs.get(c.runId)?.labels.untrusted }); c.undoable({ id, old: old?.text ?? null, now: sha(text) }); return `Saved in the note "${old?.title ?? a.title}".`; },
    undo: async (d) => { const x = d as { id: string; old: string | null; now?: string }; same(x); if (x.old === null) drop(x.id); else db.prepare('update notes set text=?, updated=? where id=?').run(x.old, Date.now(), x.id); },
  }));
  ctx.tools.register(defineTool({
    name: 'change_note', title: 'Change a note', risk: 1, kind: 'local', reversible: true, flow: { persists: true }, description: 'Replace exact text inside a note, for example to remove or tick an item.', input: z.object({ title: z.string().max(120), find: z.string().min(1).max(10_000), put: z.string().max(50_000).default('') }), preview: (a) => `Change the note "${a.title}"\n\nOld:\n${a.find}\n\nNew:\n${a.put || '(nothing)'}`,
    run: async (a, c) => { const n = named(a.title); if (!n) throw new Error(`There is no note called "${a.title}".`); if (!n.text.includes(a.find)) throw new Error('That text is not in the note.'); const text = n.text.replace(a.find, () => a.put).replace(/\n{3,}/g, '\n\n'); write({ id: n.id, title: n.title, text, outside: !!ctx.runs.get(c.runId)?.labels.untrusted }); c.undoable({ id: n.id, old: n.text, now: sha(text) }); return `Changed "${n.title}".`; },
    undo: async (d) => { const x = d as { id: string; old: string; now?: string }; same(x); db.prepare('update notes set text=?, updated=? where id=?').run(x.old, Date.now(), x.id); },
  }));
  ctx.tools.register(defineTool({
    name: 'find_notes', title: 'Look in notes', core: true, parallel: true, risk: 0, kind: 'read', reversible: true, flow: { readsPrivate: true }, description: 'Search the owner\'s notes and lists. Without words it gives the newest ones.', input: z.object({ query: z.string().max(200).optional(), max: z.number().int().min(1).max(20).default(6) }), preview: (a) => (a.query ? `Look for "${a.query}" in your notes` : 'Look at your newest notes'),
    run: async (a, c) => { const l = find(a.query, a.max); if (l.some((n) => n.outside)) c.mark({ untrusted: true }); return l.length ? l.map((n) => `## ${n.title} (${new Date(n.updated).toISOString().slice(0, 10)})\n${n.text.slice(0, 6000)}`).join('\n\n') : 'No notes found.'; },
  }));
  ctx.tools.register(defineTool({
    name: 'delete_note', title: 'Delete this note?', risk: 2, kind: 'delete', reversible: true, description: 'Delete a note. The owner is always asked.', input: z.object({ title: z.string().max(120) }), bind: (a) => named(a.title)?.text ?? '', preview: (a) => { const n = named(a.title); return n ? `${n.title}\n\n${n.text}` : `There is no note called "${a.title}".`; },
    run: async (a, c) => { const n = named(a.title); if (!n) throw new Error(`There is no note called "${a.title}".`); drop(n.id); c.undoable({ id: n.id }); return `Deleted "${n.title}".`; }, undo: async (d) => { db.prepare('update notes set deleted=null where id=?').run((d as { id: string }).id); },
  }));

  const body = z.object({ title: z.string().min(1).max(120), text: z.string().max(200_000) });
  ctx.http.route('GET /api/notes', { query: z.object({ q: z.string().max(200).optional() }) }, (r) => find(r.query.q, 500).map(pub));
  ctx.http.route('POST /api/notes', { body }, (r) => pub(get(write({ ...r.body, outside: false }))!));
  ctx.http.route('PATCH /api/notes/:id', { body: body.partial() }, (r) => { const n = get(r.params.id!); if (!n) throw new HttpError(404, 'That note is gone.'); write({ id: n.id, title: r.body.title ?? n.title, text: r.body.text ?? n.text, outside: false }); return pub(get(n.id)!); });
  ctx.http.route('DELETE /api/notes/:id', {}, (r) => ({ ok: drop(r.params.id!) }));
  ctx.http.route('POST /api/notes/:id/restore', {}, (r) => ({ ok: db.prepare('update notes set deleted=null where id=?').run(r.params.id!).changes === 1 }));
}
