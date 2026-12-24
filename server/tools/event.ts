import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as z from 'zod';
import { defineTool } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import { parseWhen, wall } from '../schedule/when.ts';
import { dayStart, hhmm } from './calendar.ts';
import { zone } from './info.ts';
import { laptop } from './os/os.ts';
import type { Places } from './places.ts';

export type NewEvent = { title: string; start: number; end: number; allDay: boolean; where?: string; notes?: string; remind: number | null; tz: string };
const utc = (ms: number) => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');
const day = (ms: number, tz: string) => new Date(ms).toLocaleDateString('en-CA', { timeZone: tz }), long = (ms: number, tz: string) => new Date(ms).toLocaleDateString('en-GB', { timeZone: tz, weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
/** Text in a calendar file: a line break or a comma in it must never become a new field. */
const esc = (s: string) => s.replace(/[\\;,]/g, '\\$&').replace(/\r\n?|\n/g, '\\n').replace(/[\0-\x1f\x7f\u2028\u2029]/g, ' ');
/** Lines may hold 75 bytes; the rest goes on, with a space first. Letters are never cut in half. */
const fold = (l: string) => { let out = '', n = 0; for (const c of l) { const b = Buffer.byteLength(c); if (n + b > 74) { out += '\r\n '; n = 1; } out += c; n += b; } return out; };
/** One event, no guests, so opening it can invite nobody. */
export function icsOf(e: NewEvent, id: string = randomUUID(), now = Date.now()): string {
  const d = (ms: number) => day(ms, e.tz).replaceAll('-', '');
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Jarvis//Personal assistant//EN', 'BEGIN:VEVENT', `UID:${id}@jarvis.local`, `DTSTAMP:${utc(now)}`,
    ...(e.allDay ? [`DTSTART;VALUE=DATE:${d(e.start)}`, `DTEND;VALUE=DATE:${d(e.end)}`] : [`DTSTART:${utc(e.start)}`, `DTEND:${utc(e.end)}`]),
    `SUMMARY:${esc(e.title)}`, ...(e.where ? [`LOCATION:${esc(e.where)}`] : []), ...(e.notes ? [`DESCRIPTION:${esc(e.notes)}`] : []),
    ...(e.remind !== null ? ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(e.title)}`, `TRIGGER:-PT${e.remind}M`, 'END:VALARM'] : []), 'END:VEVENT', 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}
const ahead = (m: number) => (m === 0 ? 'when it starts' : m % 1440 === 0 ? `${m / 1440} ${m === 1440 ? 'day' : 'days'} before` : m % 60 === 0 ? `${m / 60} ${m === 60 ? 'hour' : 'hours'} before` : `${m} minutes before`);
export function sayEvent(e: NewEvent): string {
  const last = e.allDay ? e.end - 1 : e.end, one = day(e.start, e.tz) === day(last, e.tz);
  const time = e.allDay ? `${long(e.start, e.tz)}${one ? '' : ` to ${long(last, e.tz)}`}, all day` : `${long(e.start, e.tz)}, ${hhmm(e.start, e.tz)} to ${one ? '' : `${long(e.end, e.tz)}, `}${hhmm(e.end, e.tz)} (${e.tz} time)`;
  return `Title: ${e.title}\nWhen: ${time}\nPlace: ${e.where || 'none'}\nReminder: ${e.remind === null ? 'none' : ahead(e.remind)}${e.notes ? `\nNotes: ${e.notes}` : ''}`;
}

export function eventTool(ctx: ModuleContext, places: Places): void {
  type In = { title: string; when: string; minutes: number; all_day: boolean; days: number; where?: string; notes?: string; reminder_minutes: number };
  // Worked out once for each request: "in 20 minutes" must not move while the owner reads the question.
  const seen = new WeakMap<object, NewEvent>();
  const read = (a: In): NewEvent => {
    const old = seen.get(a); if (old) return old; const tz = zone(ctx), plain = /^(\d{4})-(\d\d)-(\d\d)$/.exec(a.when.trim()); let start: number;
    if (plain) start = wall(+plain[1]!, +plain[2]!, +plain[3]!, a.all_day ? 0 : 9, 0, tz);
    else { const p = parseWhen(a.when, tz); if (!p.ok) { if (!a.all_day || !/^today$/i.test(a.when.trim())) throw new Error(p.why); start = dayStart(tz); } else { if (p.when.type !== 'once') throw new Error('I can add one date, not a repeating one. Set the repeat in your calendar program.'); start = p.nextAt; } }
    if (plain && day(start, tz) !== a.when.trim()) throw new Error('That date does not exist.');
    let end = start + a.minutes * 60_000;
    if (a.all_day) { const [y, m, d] = day(start, tz).split('-').map(Number) as [number, number, number]; start = wall(y, m, d, 0, 0, tz); const last = new Date(Date.UTC(y, m - 1, d + a.days)); end = wall(last.getUTCFullYear(), last.getUTCMonth() + 1, last.getUTCDate(), 0, 0, tz); }
    if (end <= Date.now()) throw new Error('That time has already passed.');
    const e: NewEvent = { title: a.title.replace(/\s+/g, ' ').trim(), start, end, allDay: a.all_day, where: a.where?.replace(/\s+/g, ' ').trim(), notes: a.notes?.trim(), remind: a.reminder_minutes < 0 ? null : a.reminder_minutes, tz }; seen.set(a, e); return e;
  };
  ctx.tools.register(defineTool({
    name: 'create_event', title: 'Add this to your calendar?', core: true, risk: 2, kind: 'external', reversible: false, flow: { persists: true },
    description: 'Add one event to the owner\'s calendar: makes a calendar file and opens it in their calendar program, where they press Save. Invites nobody. For a plain "remind me" use remind.',
    input: z.object({ title: z.string().trim().min(1).max(200), when: z.string().min(1).max(200).describe('start, such as "monday 3pm", "5 january at 17:30", 2027-01-05T09:00, or 2027-01-05 for a whole day'), minutes: z.number().int().min(1).max(20_160).default(60).describe('how long'), all_day: z.boolean().default(false), days: z.number().int().min(1).max(366).default(1).describe('for a whole-day event: how many days'), where: z.string().max(300).optional(), notes: z.string().max(4000).optional(), reminder_minutes: z.number().int().min(-1).max(40_320).default(15).describe('before the start; -1 for none') }),
    bind: (a) => JSON.stringify(read(a)), preview: (a) => `${sayEvent(read(a))}\n\nYour calendar program opens with this event. Press Save there to keep it.`,
    run: async (a) => {
      const e = read(a), dir = places.allow(path.join(places.own, 'Events')), name = e.title.replace(/[^\p{L}\p{N} _-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim() || 'Event'; await fs.promises.mkdir(dir, { recursive: true });
      let f = ''; for (let i = 1; ; i++) { f = places.allow(path.join(dir, `${day(e.start, e.tz)} ${e.allDay ? '' : `${hhmm(e.start, e.tz).replace(':', '')} `}${name}${i > 1 ? ` (${i})` : ''}.ics`)); try { await fs.promises.writeFile(f, icsOf(e), { flag: 'wx' }); break; } catch (x) { if ((x as NodeJS.ErrnoException).code !== 'EEXIST' || i > 50) throw x; } }
      const can = laptop().can('open'); let why = can === true ? '' : can; if (!why) try { await laptop().open(f); } catch (x) { why = x instanceof Error ? x.message : String(x); }
      return why ? `Not in the calendar yet. The event file is ready, but no calendar program opened (${why}). The owner can open it: ${f}` : `The calendar program was asked to open "${e.title}". It is not saved until the owner presses Save there. If nothing opened, the file is ${f}`;
    },
  }));
}
