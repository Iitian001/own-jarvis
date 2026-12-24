import * as chrono from 'chrono-node';
import { Cron } from 'croner';
import type { JobWhen } from '../../shared/index.ts';

const DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
/** The moment a wall clock shows this time in a zone. */
export function wall(y: number, mo: number, d: number, h: number, mi: number, tz: string, s = 0): number {
  const g = Date.UTC(y, mo - 1, d, h, mi, s), off = (ms: number) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(ms).map((x) => [x.type, Number(x.value)])); return Date.UTC(p.year!, p.month! - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000; };
  const ms = g - off(g); return g - off(ms);
}
const dateOf = (ms: number, tz: string): string => new Date(ms).toLocaleDateString('en-CA', { timeZone: tz }), dayNo = (d: string): number => Date.parse(d + 'T00:00:00Z') / 864e5, week = (n: number): number => Math.floor((n + 3) / 7);
export const nextOf = (w: JobWhen, after: number, from = after): number | null => {
  if (w.type === 'once') return w.at > after ? w.at : null;
  if (w.type === 'cron') {
    const c = new Cron(w.cron, { timezone: w.tz, paused: true }), days = w.days ?? 1, start = w.from ? dayNo(w.from) : 0; let d = c.nextRun(new Date(Math.max(after, w.from ? (start - 1) * 864e5 : 0))); if (days === 1 && !w.from) return d?.getTime() ?? null;
    const weekly = days % 7 === 0 && w.cron.split(' ')[4] !== '*';
    for (let i = 0; d && i < 1000; i++) {
      const n = dayNo(dateOf(d.getTime(), w.tz)); if (n >= start && (weekly ? (week(n) - week(start)) % (days / 7) === 0 : (n - start) % days === 0)) return d.getTime();
      const jump = weekly || n < start ? 0 : (start + Math.ceil((n - start) / days) * days - 1) * 864e5; d = c.nextRun(new Date(Math.max(d.getTime(), jump)));
    } return null;
  }
  const step = w.minutes * 60_000; return from + Math.max(1, Math.ceil((after - from + 1) / step)) * step;
};
const HOUR: Record<string, [number, number]> = { morning: [8, 0], noon: [12, 0], midday: [12, 0], afternoon: [15, 0], evening: [19, 0], night: [21, 0], midnight: [0, 0] };
/** "5", "5pm", "17:30", "in the morning". Without am or pm, 1 to 6 means the afternoon. */
function clock(s: string): [number, number] | null {
  const m = /\b(?:at |by |@ ?)?(\d{1,2})(?:[:.](\d\d))?\s*(a\.?m\.?|p\.?m\.?|o'?clock|h\b)?(?!\s*(?:st|nd|rd|th|minutes?|mins?|hours?|days?|weeks?|months?|\/|-\d|\d))/i.exec(s);
  if (m && (m[2] || m[3] || /\b(at|by|@)\s*\d/i.test(m[0]) || /^\s*\d{1,2}\s*$/.test(s))) { let h = Number(m[1]); const mi = Number(m[2] ?? 0), ap = m[3]?.toLowerCase().replace(/\W/g, ''); if (h > 24 || mi > 59) return null; if (ap === 'pm' && h < 12) h += 12; else if (ap === 'am' && h === 12) h = 0; else if ((!ap || ap === 'oclock') && h >= 1 && h <= 6 && !m[1]!.startsWith('0') && !/morning/i.test(s)) h += 12; else if (!ap && h < 12 && h > 6 && /\b(evening|night|tonight)\b/i.test(s)) h += 12; return [h % 24, mi]; }
  const w = /\b(morning|noon|midday|afternoon|evening|night|midnight)\b/i.exec(s)?.[1]; return w ? HOUR[w.toLowerCase()]! : null;
}
/** "every other day", "every 3rd week", "every second Friday": how many, and of what. */
const SKIP = /\b(?:every|each) (?:(other|second|third|fourth)|(\d+)(?:st|nd|rd|th)?) (days?|weeks?|months?|years?|weekdays?|weekends?|mornings?|evenings?|nights?|afternoons?|(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?)(?:day)?s?)\b/;
/** chrono reads the words against the owner's wall clock, written as if it were UTC. */
function wallNow(tz: string, now: number): Date { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(now).map((x) => [x.type, Number(x.value)])); return new Date(Date.UTC(p.year!, p.month! - 1, p.day, p.hour, p.minute)); }
const DAY = '(?:sun|mon|tues?|wed(?:nes)?|thu(?:rs)?|fri|sat(?:ur)?)(?:day)?', SPAN = new RegExp(`\\b(?:from )?(${DAY})s? ?(?:to|until|till|through|-|\u2013) ?(${DAY})s?\\b`);
const BEGIN = new RegExp(`,? \\b(?:(?:starting|beginning)(?: on| from)?|from(?= (?:today|tomorrow|next|${DAY}|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|\\d{1,2}(?:st|nd|rd|th)? [a-z]{3}|\\d{4}-))) (.+)$`);
export type Parsed = { ok: true; when: JobWhen; nextAt: number } | { ok: false; why: string };
/** Plain words to a time. The answer is always said back to the owner in full. */
export function parseWhen(text: string, tz: string, now = Date.now()): Parsed {
  const s = text.trim().toLowerCase().replace(/\s+/g, ' ').replace(/^(please )?(remind me )?/, ''), no = (why: string): Parsed => ({ ok: false, why }); if (!s) return no('Tell me when.');
  const done = (when: JobWhen): Parsed => { const n = nextOf(when, now); return n === null ? no('That time has already passed.') : { ok: true, when, nextAt: n }; }, simple = (c: string) => done({ type: 'cron', cron: c, tz });
  const rel = /^(?:in )?(?:(\d+(?:\.\d+)?|an?|half an?) ?(h|hrs?|hours?|m|mins?|minutes?|s|secs?|seconds?))(?: (?:and )?(\d+|a half) ?(h|hours?|m|mins?|minutes?|s|secs?|seconds?)?)?(?: from now)?$/.exec(s);
  if (rel) { const unit = (u: string) => (u.startsWith('h') ? 3600e3 : u.startsWith('m') ? 60e3 : 1000), n = (x: string) => (/^half/.test(x) ? 0.5 : /^an?$/.test(x) ? 1 : Number(x)); const u1 = unit(rel[2]!); const ms = n(rel[1]!) * u1 + (rel[3] ? (rel[3] === 'a half' ? 0.5 * u1 : Number(rel[3]) * (rel[4] ? unit(rel[4]) : u1 / 60)) : 0); return done({ type: 'once', at: Math.round(now + ms) }); }
  if (/^\d{4}-\d\d-\d\dt\d\d:\d\d/.test(s)) { const iso = s.toUpperCase(), z = /(Z|[+-]\d\d:?\d\d)$/.test(iso), m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)(?::(\d\d))?/.exec(iso)!; const at = z ? Date.parse(iso) : wall(+m[1]!, +m[2]!, +m[3]!, +m[4]!, +m[5]!, tz, +(m[6] ?? 0)); return Number.isFinite(at) ? done({ type: 'once', at }) : no('I do not understand that time.'); }

  if (/\b(every|each|daily|hourly|weekly|monthly|yearly|annually|weekdays|weekends)\b/.test(s)) {
    const all = s.replace(SPAN, (_x, a: string, b: string) => { const i = DAYS.findIndex((d) => d.startsWith(a.slice(0, 3))), j = DAYS.findIndex((d) => d.startsWith(b.slice(0, 3))); return i === 1 && j === 5 ? 'weekdays' : Array.from({ length: ((j - i + 7) % 7) + 1 }, (_y, k) => DAYS[(i + k) % 7]).join(' '); }); return repeat(all);
  }
  /** "starting friday" says when it begins, not which day it is on. */
  function repeat(all: string): Parsed {
    const begin = BEGIN.exec(all), s = begin ? all.slice(0, begin.index) : all, skip = /\bdays? of (the|each|every) month\b/.test(s) ? null : SKIP.exec(s), times = skip ? ({ other: 2, second: 2, third: 3, fourth: 4 } as Record<string, number>)[skip[1]!] ?? Number(skip[2]) : 1, unit = skip?.[3] ?? '';
    let first = ''; if (begin) { const today = wallNow(tz, now), hit = chrono.parse(begin[1]!, { instant: today, timezone: 0 }, { forwardDate: true })[0]; if (!hit) return no('I do not understand when it should start.'); first = hit.start.date().toISOString().slice(0, 10); if (first < dateOf(now, tz)) return no('That start has already passed.'); }
    const by = times < 2 ? 1 : times * (/^week(s|$)/.test(unit) || DAYS.some((d) => unit.startsWith(d.slice(0, 3))) ? 7 : 1);
    if (times > 1 && /^(month|year|weekday|weekend)/.test(unit)) return no(`I can skip days and weeks, not ${unit.replace(/s?$/, 's')}. Try "every 2 weeks on Saturday at 9".`); if (skip && (times < 1 || by > 366)) return no('I can skip at most one year.');
    if (times > 1 && /\bof (the|each|every) month\b/.test(s)) return no('I can do "every month on the 1st" or "every 2 weeks on Friday", but not a weekday counted inside the month.');
    // A star with a step of 1 is every month too. A page that does not know "days" then shows the line itself, not "every day".
    const cron = (c: string): Parsed => { if (by === 1 && !first) return simple(c); const [mi2, h2, dom2, mon2, dow2] = c.split(' '), at = nextOf({ type: 'cron', cron: c, tz, days: 1, ...(first ? { from: first } : {}) }, now); if (at === null) return no('I do not understand that time.'); return done({ type: 'cron', cron: `${mi2} ${h2} ${dom2} ${by > 1 && mon2 === '*' ? '*/1' : mon2} ${dow2}`, tz, ...(by > 1 ? { days: by } : {}), from: dateOf(at, tz) }); };
    const n = /\b(?:every|each) (?:(\d+|other|half) )?(minutes?|mins?|hours?|days?|weeks?)\b/.exec(s); const [h, mi] = clock(skip ? s.replace(skip[0], '') : s) ?? (begin && clock(begin[1]!)) ?? (skip && HOUR[unit.replace(/s$/, '')]) ?? [9, 0];
    if (n && /^(min|hour)/.test(n[2]!) && !/ at /.test(s)) { const k = n[1] === 'half' ? 0.5 : n[1] === 'other' ? 2 : Number(n[1] ?? 1), minutes = k * (n[2]!.startsWith('hour') ? 60 : 1); return begin ? no('Hours and minutes are counted from now. Leave out the start.') : minutes >= 1 ? done({ type: 'every', minutes }) : no('That is too often.'); }
    if (/\bhourly\b/.test(s)) return done({ type: 'every', minutes: 60 });
    const list = DAYS.map((d, i) => ({ i, on: new RegExp(`\\b(${d}s?|${d.slice(0, 3)}|${d.slice(0, 4)})\\b`).test(s) })).filter((x) => x.on).map((x) => x.i);
    if (times > 1 && /^(day|week)/.test(unit) && !list.length) return cron(`${mi} ${h} * * *`); if (times > 1 && HOUR[unit.replace(/s$/, '')]) return cron(`${mi} ${h} * * *`);
    if (/\bweekdays?\b|\bworking days?\b/.test(s)) return cron(`${mi} ${h} * * 1-5`); if (/\bweekends?\b/.test(s)) return cron(`${mi} ${h} * * 0,6`); if (list.length) return cron(`${mi} ${h} * * ${list.join(',')}`);
    const dom = /\b(\d{1,2})(?:st|nd|rd|th)\b/.exec(s)?.[1];
    if (/\b(year|yearly|annually)\b/.test(s)) { const p = chrono.parse(s, new Date(now), { forwardDate: true })[0]?.start; return p?.isCertain('month') && p.isCertain('day') ? cron(`${mi} ${h} ${p.get('day')} ${p.get('month')} *`) : no('Tell me the date, for example: every year on 5 May.'); }
    if (/\bmonth(ly)?\b/.test(s)) { if (/\blast day\b/.test(s)) return cron(`${mi} ${h} L * *`); const d = Number(dom ?? 1); return d >= 1 && d <= 31 ? cron(`${mi} ${h} ${d} * *`) : no('That day does not exist.'); }
    if (/\bweek(ly)?\b/.test(s)) return cron(`${mi} ${h} * * 1`); if (/\b(day|daily|morning|evening|night|afternoon|noon|midnight)\b/.test(s)) return cron(`${mi} ${h} * * *`);
    return no('I do not understand how often. Try "every weekday at 8:30".');
  }
  const ref = wallNow(tz, now), p = { year: ref.getUTCFullYear(), month: ref.getUTCMonth() + 1, day: ref.getUTCDate(), hour: ref.getUTCHours(), minute: ref.getUTCMinutes() }, hit = chrono.parse(s, { instant: ref, timezone: 0 }, { forwardDate: true })[0]; if (!hit) { const c = clock(s); if (!c) return no('I do not understand that time. Try "tomorrow at 9" or "in 20 minutes".'); const t = wall(p.year!, p.month!, p.day!, c[0], c[1], tz); return done({ type: 'once', at: t > now ? t : wall(p.year!, p.month!, p.day! + 1, c[0], c[1], tz) }); }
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
  const [mi, h, dom, month, dow] = w.cron.split(' ') as [string, string, string, string, string], mon = month === '*/1' ? '*' : month, begins = w.from && Date.parse(w.from) > now ? `, from ${new Date(w.from + 'T12:00:00Z').toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long' })}` : '', at = /^\d+$/.test(h) && /^\d+$/.test(mi) ? ` at ${h.padStart(2, '0')}:${mi.padStart(2, '0')}` : '';
  if (!at) return `on the schedule "${w.cron}"`; if (w.days || begins) { const { days: k = 1, from: _f, ...rest } = w, name = (x: number) => DAYS[x]!.replace(/^./, (c) => c.toUpperCase()); if (k % 7 === 0) return `every ${k === 7 ? 'week' : `${k / 7} weeks`} on ${/^[0-6](,[0-6])*$/.test(dow) ? dow.split(',').map((x) => name(+x)).join(' and ') : name(new Date(w.from + 'T12:00:00Z').getUTCDay())}${at}${begins}`; return `${k > 1 ? `every ${k} days${at}` : sayWhen({ ...rest, cron: `${mi} ${h} ${dom} ${mon} ${dow}` }, tz, now)}${begins}`; } if (dow === '1-5') return `every weekday${at}`; if (dow === '0,6') return `every weekend day${at}`; if (/^[0-6](,[0-6])*$/.test(dow)) return `every ${dow.split(',').map((x) => DAYS[+x]!.replace(/^./, (c) => c.toUpperCase())).join(' and ')}${at}`;
  if (dom !== '*' && mon !== '*') return `every year on ${dom} ${new Date(Date.UTC(2000, +mon - 1, 1)).toLocaleString('en-GB', { month: 'long', timeZone: 'UTC' })}${at}`; if (dom === 'L') return `on the last day of every month${at}`; if (dom !== '*') return `every month on day ${dom}${at}${+dom > 28 ? ' (months without that day are skipped)' : ''}`; return `every day${at}`;
};
