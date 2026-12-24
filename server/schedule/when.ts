import * as chrono from 'chrono-node';
import { Cron } from 'croner';
import type { JobWhen } from '../../shared/index.ts';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
/** The moment a wall clock shows this time in a zone. */
export function wall(y: number, mo: number, d: number, h: number, mi: number, tz: string, s = 0): number {
  const g = Date.UTC(y, mo - 1, d, h, mi, s), off = (ms: number) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(ms).map((x) => [x.type, Number(x.value)])); return Date.UTC(p.year!, p.month! - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000; };
  const ms = g - off(g); return g - off(ms);
}
export const nextOf = (w: JobWhen, after: number, from = after): number | null => {
  if (w.type === 'once') return w.at > after ? w.at : null; if (w.type === 'cron') return new Cron(w.cron, { timezone: w.tz, paused: true }).nextRun(new Date(after))?.getTime() ?? null;
  const step = w.minutes * 60_000; return from + Math.max(1, Math.ceil((after - from + 1) / step)) * step;
};
const HOUR: Record<string, [number, number]> = { morning: [8, 0], noon: [12, 0], midday: [12, 0], afternoon: [15, 0], evening: [19, 0], night: [21, 0], midnight: [0, 0] };
/** "5", "5pm", "17:30", "in the morning". Without am or pm, 1 to 6 means the afternoon. */
function clock(s: string): [number, number] | null {
  const m = /\b(?:at |by |@ ?)?(\d{1,2})(?:[:.](\d\d))?\s*(a\.?m\.?|p\.?m\.?|o'?clock|h\b)?(?!\s*(?:st|nd|rd|th|minutes?|mins?|hours?|days?|weeks?|months?|\/|-\d|\d))/i.exec(s);
  if (m && (m[2] || m[3] || /\b(at|by|@)\s*\d/i.test(m[0]) || /^\s*\d{1,2}\s*$/.test(s))) { let h = Number(m[1]); const mi = Number(m[2] ?? 0), ap = m[3]?.toLowerCase().replace(/\W/g, ''); if (h > 24 || mi > 59) return null; if (ap === 'pm' && h < 12) h += 12; else if (ap === 'am' && h === 12) h = 0; else if ((!ap || ap === 'oclock') && h >= 1 && h <= 6 && !m[1]!.startsWith('0') && !/morning/i.test(s)) h += 12; else if (!ap && h < 12 && h > 6 && /\b(evening|night|tonight)\b/i.test(s)) h += 12; return [h % 24, mi]; }
  const w = /\b(morning|noon|midday|afternoon|evening|night|midnight)\b/i.exec(s)?.[1]; return w ? HOUR[w.toLowerCase()]! : null;
}
export type Parsed = { ok: true; when: JobWhen; nextAt: number } | { ok: false; why: string };
/** Plain words to a time. The answer is always said back to the owner in full. */
export function parseWhen(text: string, tz: string, now = Date.now()): Parsed {
  const s = text.trim().toLowerCase().replace(/\s+/g, ' ').replace(/^(please )?(remind me )?/, ''), no = (why: string): Parsed => ({ ok: false, why }); if (!s) return no('Tell me when.');
  const done = (when: JobWhen): Parsed => { const n = nextOf(when, now); return n === null ? no('That time has already passed.') : { ok: true, when, nextAt: n }; }, cron = (c: string) => done({ type: 'cron', cron: c, tz });
  const rel = /^(?:in )?(?:(\d+(?:\.\d+)?|an?|half an?) ?(h|hrs?|hours?|m|mins?|minutes?|s|secs?|seconds?))(?: (?:and )?(\d+|a half) ?(h|hours?|m|mins?|minutes?|s|secs?|seconds?)?)?(?: from now)?$/.exec(s);
  if (rel) { const unit = (u: string) => (u.startsWith('h') ? 3600e3 : u.startsWith('m') ? 60e3 : 1000), n = (x: string) => (/^half/.test(x) ? 0.5 : /^an?$/.test(x) ? 1 : Number(x)); const u1 = unit(rel[2]!); const ms = n(rel[1]!) * u1 + (rel[3] ? (rel[3] === 'a half' ? 0.5 * u1 : Number(rel[3]) * (rel[4] ? unit(rel[4]) : u1 / 60)) : 0); return done({ type: 'once', at: Math.round(now + ms) }); }
  if (/^\d{4}-\d\d-\d\dt\d\d:\d\d/.test(s)) { const iso = s.toUpperCase(), z = /(Z|[+-]\d\d:?\d\d)$/.test(iso), m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?/.exec(iso)!; const at = z ? Date.parse(iso) : wall(+m[1]!, +m[2]!, +m[3]!, +m[4]!, +m[5]!, tz, +(m[6] ?? 0)); return Number.isFinite(at) ? done({ type: 'once', at }) : no('I do not understand that time.'); }

  if (/\b(every|each|daily|hourly|weekly|monthly|yearly|annually|weekdays|weekends)\b/.test(s)) {
    const n = /\b(?:every|each) (?:(\d+|other|half) )?(minutes?|mins?|hours?|days?|weeks?)\b/.exec(s); const [h, mi] = clock(s) ?? [9, 0];
    if (n && /^(min|hour)/.test(n[2]!) && !/ at /.test(s)) { const k = n[1] === 'half' ? 0.5 : n[1] === 'other' ? 2 : Number(n[1] ?? 1), minutes = k * (n[2]!.startsWith('hour') ? 60 : 1); return minutes >= 1 ? done({ type: 'every', minutes }) : no('That is too often.'); }
    if (/\bhourly\b/.test(s)) return done({ type: 'every', minutes: 60 });
    const list = DAYS.map((d, i) => ({ i, on: new RegExp(`\\b(${d}s?|${d.slice(0, 3)}|${d.slice(0, 4)})\\b`).test(s) })).filter((x) => x.on).map((x) => x.i);
    if (n && (n[1] === 'other' || Number(n[1]) > 1) && /^(day|week)/.test(n[2]!)) { const days = (n[1] === 'other' ? 2 : Number(n[1])) * (n[2]!.startsWith('week') ? 7 : 1); return no(`I cannot repeat every ${days} days at a set time yet. Use a day of the week, or every ${days * 24} hours.`); }
    if (/\bweekdays?\b|\bworking days?\b/.test(s)) return cron(`${mi} ${h} * * 1-5`); if (/\bweekends?\b/.test(s)) return cron(`${mi} ${h} * * 0,6`); if (list.length) return cron(`${mi} ${h} * * ${list.join(',')}`);
    const dom = /\b(\d{1,2})(?:st|nd|rd|th)\b/.exec(s)?.[1];
    if (/\b(year|yearly|annually)\b/.test(s)) { const p = chrono.parse(s, new Date(now), { forwardDate: true })[0]?.start; return p?.isCertain('month') && p.isCertain('day') ? cron(`${mi} ${h} ${p.get('day')} ${p.get('month')} *`) : no('Tell me the date, for example: every year on 5 May.'); }
    if (/\bmonth(ly)?\b/.test(s)) { if (/\blast day\b/.test(s)) return cron(`${mi} ${h} L * *`); const d = Number(dom ?? 1); return d >= 1 && d <= 31 ? cron(`${mi} ${h} ${d} * *`) : no('That day does not exist.'); }
    if (/\bweek(ly)?\b/.test(s)) return cron(`${mi} ${h} * * 1`); if (/\b(day|daily|morning|evening|night|afternoon|noon|midnight)\b/.test(s)) return cron(`${mi} ${h} * * *`);
    return no('I do not understand how often. Try "every weekday at 8:30".');
  }
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(now).map((x) => [x.type, Number(x.value)]));
  // chrono reads the words against the owner's wall clock, written as if it were UTC.
  const ref = new Date(Date.UTC(p.year!, p.month! - 1, p.day, p.hour, p.minute)), hit = chrono.parse(s, { instant: ref, timezone: 0 }, { forwardDate: true })[0]; if (!hit) { const c = clock(s); if (!c) return no('I do not understand that time. Try "tomorrow at 9" or "in 20 minutes".'); const t = wall(p.year!, p.month!, p.day!, c[0], c[1], tz); return done({ type: 'once', at: t > now ? t : wall(p.year!, p.month!, p.day! + 1, c[0], c[1], tz) }); }
  const c = hit.start; if (/\b(in|after) \d+ (days?|weeks?|months?)\b/.test(s) && !clock(s)) return done({ type: 'once', at: wall(c.get('year')!, c.get('month')!, c.get('day')!, p.hour!, p.minute!, tz) });
  const own = clock(s), dated = c.isCertain('day') || c.isCertain('weekday') || /\b(today|tomorrow|tonight|yesterday)\b/.test(s), h = own?.[0] ?? (c.isCertain('hour') ? c.get('hour')! : /tonight/.test(s) ? 20 : 9), mi = own?.[1] ?? (c.isCertain('minute') ? c.get('minute')! : 0);
  if (dated) { let at = wall(c.get('year')!, c.get('month')!, c.get('day')!, h, mi, tz); if (at <= now && /\btoday\b/.test(s) && h < 12) at = wall(c.get('year')!, c.get('month')!, c.get('day')!, h + 12, mi, tz); return done({ type: 'once', at }); }
  let at = wall(p.year!, p.month!, p.day!, h, mi, tz);
  // "at 9" said at 10 in the morning means this evening; without a day, the next time that clock face shows it.
  if (at <= now && h < 12 && !/\d\s*a\.?m\b|\bmorning\b/.test(s) && !/\b0\d/.test(s)) at = wall(p.year!, p.month!, p.day!, h + 12, mi, tz); if (at <= now) at = wall(p.year!, p.month!, p.day! + 1, h, mi, tz); return done({ type: 'once', at });
}
export const sayTime = (ms: number, tz: string, now = Date.now()): string => {
  const f = (o: Intl.DateTimeFormatOptions, t = ms) => new Date(t).toLocaleString('en-GB', { timeZone: tz, ...o }), d = { year: 'numeric', month: 'long', day: 'numeric' } as const, left = ms - now; if (left > 0 && left < 3600e3) return `${left < 90_000 ? `${Math.round(left / 1000)} seconds` : `${Math.round(left / 60_000)} minutes`} from now, at ${f({ hour: '2-digit', minute: '2-digit' })}`;
  const day = f(d) === f(d, now) ? 'today' : f(d) === f(d, now + 864e5) ? 'tomorrow' : ''; return `${day ? day + ', ' : ''}${f({ weekday: 'long', day: 'numeric', month: 'long', ...(f({ year: 'numeric' }) !== f({ year: 'numeric' }, now) ? { year: 'numeric' as const } : {}) })}, ${f({ hour: '2-digit', minute: '2-digit' })}`;
};
export const sayWhen = (w: JobWhen, tz: string, now = Date.now()): string => {
  if (w.type === 'once') return sayTime(w.at, tz, now); if (w.type === 'every') return w.minutes % 60 === 0 ? (w.minutes === 60 ? 'every hour' : `every ${w.minutes / 60} hours`) : w.minutes === 1 ? 'every minute' : `every ${w.minutes} minutes`;
  const [mi, h, dom, mon, dow] = w.cron.split(' ') as [string, string, string, string, string], at = /^\d+$/.test(h) && /^\d+$/.test(mi) ? ` at ${h.padStart(2, '0')}:${mi.padStart(2, '0')}` : '';
  if (!at) return `on the schedule "${w.cron}"`; if (dow === '1-5') return `every weekday${at}`; if (dow === '0,6') return `every weekend day${at}`; if (/^[0-6](,[0-6])*$/.test(dow)) return `every ${dow.split(',').map((x) => DAYS[+x]!.replace(/^./, (c) => c.toUpperCase())).join(' and ')}${at}`;
  if (dom !== '*' && mon !== '*') return `every year on ${dom} ${new Date(Date.UTC(2000, +mon - 1, 1)).toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' })}${at}`; if (dom === 'L') return `on the last day of every month${at}`; if (dom !== '*') return `every month on day ${dom}${at}`; return `every day${at}`;
};
