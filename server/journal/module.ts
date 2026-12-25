/** The journal: everything the owner asks, how it went, why not, and how long it took. It stays on this laptop. Self-improvement and the report read it. */
import path from 'node:path';
import * as z from 'zod';
import { JOURNAL_FILTERS, type JournalRow } from '../../shared/index.ts';
import { ROOT, VERSION } from '../core/config.ts';
import { kv } from '../core/db.ts';
import { HttpError } from '../core/http.ts';
import { defineModule } from '../core/module.ts';
import { command } from '../fastlane/text.ts';
import { Book, DAY, dayOf } from './book.ts';
import { Collector } from './collect.ts';
import { dropReport, dropSince, makeReport, reports } from './report.ts';
import { versionOf } from './version.ts';

const SHOW = /^(?:(?:show|open|bring up|see)(?: me)? (?:the |my |your )?(?:journal|jarvis journal)|(?:the |my )?journal (?:dikhao|dikha do|kholo|khol do|dekhna hai|open karo)|(?:mera |apna )?journal)$/;
const DAYS: Record<string, [number, number, string]> = { today: [0, 0, 'today'], yesterday: [1, 1, 'yesterday'], 'this week': [6, 0, 'in the last 7 days'], lately: [6, 0, 'in the last 7 days'], recently: [6, 0, 'in the last 7 days'], aaj: [0, 0, 'today'], kal: [1, 1, 'yesterday'], 'is hafte': [6, 0, 'in the last 7 days'] };
const WRONG = /^(?:(?:what|which things?) (?:went|has gone|have gone|did go) wrong(?: with you)?|what did(?: not|nt) work|what failed|what did you (?:get wrong|not understand|fail at)|(?:show|tell)(?: me)? what (?:went wrong|did(?: not|nt) work|failed))(?: (today|yesterday|this week|lately|recently))?$|^(aaj|kal|is hafte) kya (?:kya )?(?:galat|kharab|gadbad)(?: (?:hua|ho gaya|hui|huwa|gaya|tha))*$|^kya (?:kya )?(?:galat|gadbad) (?:hua|hui|huwa)(?: (aaj|kal))?$/;
/** Whole sentences only. */
export function journalWish(text: string): { do: 'show' } | { do: 'wrong'; from: number; to: number; when: string } | undefined {
  const t = command(text).replace(/['’]/g, ''); if (SHOW.test(t)) return { do: 'show' }; const m = WRONG.exec(t); if (!m) return undefined; const [from, to, when] = DAYS[m[1] ?? m[2] ?? m[3] ?? 'today']!; return { do: 'wrong', from, to, when };
}
const WAS: Partial<Record<JournalRow['result'], string>> = { failed: 'did not work', unclear: 'I did not understand it', refused: 'my rules do not allow it' };
export function wentWrong(rows: JournalRow[], when: string, all: number): string {
  if (!all) return `Nothing is in the journal ${when === 'today' ? 'for today' : when} yet.`; if (!rows.length) return `Nothing went wrong ${when}. You asked ${all} ${all === 1 ? 'thing' : 'things'}.`;
  const by = new Map<string, { r: JournalRow; n: number }>(); for (const r of rows) { const k = r.text.toLowerCase(), x = by.get(k); if (x) x.n++; else by.set(k, { r, n: 1 }); }
  const top = [...by.values()].sort((a, b) => b.n - a.n).slice(0, 3).map(({ r, n }) => `"${r.text.slice(0, 80)}"${n > 1 ? `, ${n} times` : ''}: ${r.reason.split(/(?<=[.!?])\s/)[0]?.replace(/[.\s]+$/, '') || (r.again === 'corrected' ? 'you corrected me' : r.again ? 'you had to say it again' : WAS[r.result] ?? 'it did not work')}.`);
  return `${rows.length} of ${all} went wrong ${when}. ${top.join(' ')}${by.size > 3 ? ` And ${by.size - 3} more.` : ''} The Journal page shows all of it.`;
}

const parts = new WeakMap<object, { c: Collector; book: Book; version: string }>();
/** For tests: what waits is written now. */
export const flushJournal = (db: object): void => parts.get(db)?.c.flush();
export default defineModule({
  id: 'journal',
  register(ctx) {
    const home = path.resolve(process.env.JARVIS_HOME ?? ROOT), version = versionOf(VERSION, home), book = new Book(ctx.db), changed = (): void => ctx.bus.emit({ type: 'journal.changed' }); let since = 0;
    const c = new Collector(ctx, book, version, (n) => { changed(); if ((since += n) >= 500) { since = 0; book.tidy(); } }); parts.set(ctx.db, { c, book, version }); c.listen(); ctx.onStop(() => c.flush());
    const remove = (o: Parameters<Book['remove']>[0]): { deleted: number; reports: number } => { c.flush(); const r = book.remove(o), all = 'all' in o; if (!r.deleted && !all) return { deleted: 0, reports: 0 }; const gone = dropSince(ctx.config.dataDir, all ? 0 : r.from); ctx.bus.emit({ type: 'journal.changed', deleted: all ? 'all' : r.keys }); return { deleted: r.deleted, reports: gone }; };
    ctx.services.provide('journal', {
      spoken: (s) => c.spoken(s),
      forget: (chat) => { remove({ chat }); },
      heard(text) {
        const w = journalWish(text); if (!w) return undefined; c.flush(); ctx.bus.emit({ type: 'ui', do: 'open-view', value: 'journal' }); if (w.do === 'show') return { ok: true, say: 'Here is the journal.' }; if (!c.on && !book.size()) return { ok: true, say: 'The journal is off, so I do not know. You can turn it on at the bottom of the Journal page.' };
        const from = dayOf(Date.now() - w.from * DAY), to = dayOf(Date.now() - w.to * DAY), inside = (r: JournalRow): boolean => r.day >= from && r.day <= to, start = Date.now() - (w.from + 1) * DAY; return { ok: true, say: wentWrong(book.list({ only: 'failed', since: start, limit: 1000 }).filter(inside), w.when, book.asked(from, to)) };
      },
    });
    ctx.http.route('GET /api/journal', { query: z.object({ q: z.string().max(200).optional(), only: z.enum(JOURNAL_FILTERS).optional(), before: z.coerce.number().int().optional(), last: z.string().max(100).optional(), limit: z.coerce.number().int().min(1).max(1000).optional() }) }, (r) => { c.flush(); return book.list(r.query); });
    ctx.http.route('GET /api/journal/numbers', {}, () => { c.flush(); return book.numbers(c.on); });
    ctx.http.route('POST /api/journal/delete', { body: z.union([z.strictObject({ id: z.string().min(1).max(100) }), z.strictObject({ day: z.string().regex(/^\d{4}-\d\d-\d\d$/) }), z.strictObject({ all: z.literal(true) })]) }, (r) => remove(r.body));
    ctx.http.route('POST /api/journal/report', { body: z.object({ plain: z.boolean().optional() }) }, (r) => { c.flush(); return makeReport({ db: ctx.db, dataDir: ctx.config.dataDir, logsDir: ctx.config.logsDir, root: ROOT, version, health: ctx.health.list(), plain: !!r.body.plain }); });
    ctx.http.route('GET /api/journal/reports', {}, () => reports(ctx.config.dataDir));
    ctx.http.route('DELETE /api/journal/reports/:name', {}, (r) => { if (!dropReport(ctx.config.dataDir, r.params.name!)) throw new HttpError(404, 'That report is gone.'); return { ok: true }; });
  },
  start(ctx) {
    const { c, book } = parts.get(ctx.db)!; const n = c.crashed(); if (n) ctx.bus.emit({ type: 'journal.changed' }); book.tidy();
    const every = setInterval(() => { try { book.tidy(); } catch (e) { ctx.log.warn('tidy', e); } }, 6 * 3_600_000).unref(); ctx.onStop(() => clearInterval(every));
    // "npm run report" also works while Jarvis cannot start: it then tells how the parts were the last time.
    let t: NodeJS.Timeout | undefined; const keep = (): void => { t = undefined; try { kv.set(ctx.db, 'journal.health', JSON.stringify({ at: Date.now(), list: ctx.health.list() })); } catch { /* closing */ } };
    ctx.onStop(ctx.bus.on('health', () => { t ??= setTimeout(keep, 3000).unref(); })); ctx.onStop(() => { if (t) { clearTimeout(t); keep(); } }); keep();
  },
});
