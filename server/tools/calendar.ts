import { randomUUID } from 'node:crypto';
import * as z from 'zod';
import { defineTool } from '../../shared/index.ts';
import { kv } from '../core/db.ts';
import { HttpError } from '../core/http.ts';
import type { ModuleContext } from '../core/module.ts';
import type { CalEvent, Heavy } from './heavy.ts';
import { zone } from './info.ts';
import { checkUrl, pageText, safeGet } from './net.ts';

type Cal = { id: string; name: string; host: string };
export type Event = CalEvent & { calendar: string };

/** Calendars by their private ICS link (Google, Outlook, iCloud). Reading only. The link is a secret, so it is stored like a key. */
export class Calendars {
  private ctx: ModuleContext; private heavy: Heavy; private kept = new Map<string, { at: number; text: string }>();
  constructor(ctx: ModuleContext, heavy: Heavy) { this.ctx = ctx; this.heavy = heavy; for (const c of this.list()) { const s = ctx.secrets.get(`calendar:${c.id}`); if (s?.startsWith('http')) this.keep(c.id, new URL(s)); } }
  /** Saved with its parts, because the log hides every saved part: also when the link shows up as webcal://, without its start, or decoded. */
  private keep(id: string, u: URL): void { this.ctx.secrets.set(`calendar:${id}`, JSON.stringify({ url: u.href, rest: u.host + u.pathname + u.search, ...Object.fromEntries([...u.pathname.split('/'), ...u.searchParams.values()].filter((x) => x.length >= 20 && /\d/.test(x)).map((x, i) => [`key${i}`, x])) }), u.origin); }
  private link(id: string): string | undefined { const s = this.ctx.secrets.get(`calendar:${id}`); return s && (JSON.parse(s) as { url: string }).url; }
  list(): Cal[] { return JSON.parse(kv.get(this.ctx.db, 'tools.calendars') ?? '[]') as Cal[]; }
  private save(l: Cal[]): void { kv.set(this.ctx.db, 'tools.calendars', JSON.stringify(l)); this.state(); }
  state(bad?: string): void { const n = this.list().length; this.ctx.health.set({ part: 'calendar', label: 'Calendar', status: !n ? 'needs-setup' : bad ? 'broken' : 'ok', detail: bad ?? (n ? `${n} connected. Jarvis reads them; new events go through your own calendar program.` : 'No calendar connected.'), ...(n && !bad ? {} : { fix: 'In Google Calendar: Settings, your calendar, "Secret address in iCal format". Add that link in Settings.' }) }); }
  private async load(c: Cal, signal: AbortSignal, old?: (at: number) => void): Promise<string> {
    const k = this.kept.get(c.id); if (k && Date.now() - k.at < 600_000) return k.text;
    const url = this.link(c.id); if (!url) throw new Error('its link is missing');
    try { const p = await safeGet(url, { signal, secure: true, max: 20_000_000, headers: { accept: 'text/calendar, */*' } }), text = pageText(p); if (p.status !== 200 || !text.includes('BEGIN:VCALENDAR')) throw new Error(p.status === 200 ? 'the link does not give a calendar' : `the server answered ${p.status}`); this.kept.set(c.id, { at: Date.now(), text }); return text; }
    catch (e) { if (k) { old?.(k.at); return k.text; } throw e; }
  }
  async add(name: string, link: string, signal: AbortSignal): Promise<Cal> {
    const u = checkUrl(link.trim().replace(/^webcals?:/i, 'https:')); if (u.protocol !== 'https:') throw new Error('The calendar link must start with https.'); const c = { id: randomUUID().slice(0, 8), name, host: u.hostname };
    this.keep(c.id, u); try { await this.load(c, signal); } catch (e) { this.ctx.secrets.delete(`calendar:${c.id}`); throw e; } this.save([...this.list(), c]); return c;
  }
  remove(id: string): boolean { const l = this.list(), left = l.filter((c) => c.id !== id); if (left.length === l.length) return false; this.ctx.secrets.delete(`calendar:${id}`); this.kept.delete(id); this.save(left); return true; }
  async events(from: number, to: number, signal: AbortSignal): Promise<{ events: Event[]; problems: string[] }> {
    const problems: string[] = [], tz = zone(this.ctx);
    const all = await Promise.all(this.list().map(async (c) => { try { return (await this.heavy.run('ics', { text: await this.load(c, signal, (at) => problems.push(`${c.name} does not answer now. This is my copy from ${hhmm(at, tz)}`)), from, to, tz }, signal, 20_000)).map((e) => ({ ...e, calendar: c.name })); } catch (e) { problems.push(`${c.name}: ${this.ctx.secrets.redact(e instanceof Error ? e.message : String(e))}`); return []; } }));
    if (!signal.aborted) this.state(problems[0]); return { events: all.flat().sort((a, b) => a.start - b.start), problems };
  }
}
/** Start of a day in the owner's time zone, n days from now. */
export function dayStart(tz: string, n = 0, now = Date.now()): number {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(now).map((x) => [x.type, x.value])), g = Date.UTC(+p.year!, +p.month! - 1, +p.day! + n);
  const off = (ms: number) => Date.parse(new Date(ms).toLocaleString('en-US', { timeZone: tz }) + ' UTC') - ms; return g - off(g - off(g));
}
export const hhmm = (ms: number, tz: string): string => new Date(ms).toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit' });
export const when = (e: Pick<CalEvent, 'start' | 'end' | 'allDay'>, tz: string, withDay = true): string => `${withDay ? new Date(e.start).toLocaleDateString('en-GB', { timeZone: tz, weekday: 'short', day: 'numeric', month: 'short' }) + ' ' : ''}${e.allDay ? 'all day' : `${hhmm(e.start, tz)}-${hhmm(e.end, tz)}`}`;

export function calendarTools(ctx: ModuleContext, cals: Calendars): void {
  ctx.tools.register(defineTool({
    name: 'calendar_events', title: 'Look at the calendar', core: true, parallel: true, risk: 0, kind: 'read', reversible: true, flow: { readsPrivate: true, returnsUntrusted: true },
    description: 'The owner\'s calendar events. from_day 0 is today, 1 is tomorrow. To add one, use create_event.', available: () => (cals.list().length ? true : 'no calendar is connected yet'),
    input: z.object({ from_day: z.number().int().min(-365).max(365).default(0), days: z.number().int().min(1).max(120).default(1), containing: z.string().max(100).optional() }), preview: (a) => `Look at your calendar, ${a.days} ${a.days === 1 ? 'day' : 'days'} from day ${a.from_day}`,
    run: async (a, c) => { const tz = zone(ctx), q = a.containing?.toLowerCase(), r = await cals.events(dayStart(tz, a.from_day), dayStart(tz, a.from_day + a.days), c.signal), l = r.events.filter((e) => !q || `${e.title} ${e.where} ${e.notes}`.toLowerCase().includes(q)); if (r.problems.length && !l.length) throw new Error(`I could not read the calendar. ${r.problems.join('; ')}`); return `${l.length ? l.map((e) => `${when(e, tz)} ${e.title}${e.where ? ` @ ${e.where}` : ''}${a.containing && e.notes ? `\n  ${e.notes.slice(0, 300)}` : ''}`).join('\n') : 'No events.'}\n(times in ${tz})${r.problems.length ? `\nPlease note: ${r.problems.join('; ')}` : ''}`; },
  }));
  ctx.http.route('GET /api/calendars', {}, () => cals.list());
  ctx.http.route('POST /api/calendars', { body: z.object({ name: z.string().min(1).max(60), url: z.string().min(8).max(2000) }) }, async (r) => { try { const c = await cals.add(r.body.name, r.body.url, r.signal); await ctx.tools.recheck(); return c; } catch (e) { throw new HttpError(400, `That calendar did not work: ${ctx.secrets.redact(e instanceof Error ? e.message : String(e))}`); } });
  ctx.http.route('DELETE /api/calendars/:id', {}, async (r) => { const ok = cals.remove(r.params.id!); await ctx.tools.recheck(); return { ok }; });
}
