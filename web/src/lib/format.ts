import type { JobWhen } from '../../../shared/index.ts';
export const ms = (n: number): string => ((n = Math.max(0, n)) < 1000 ? `${Math.round(n)} ms` : n < 60_000 ? `${(n / 1000).toFixed(1)} s` : `${Math.floor(n / 60_000)}:${String(Math.floor(n / 1000) % 60).padStart(2, '0')}`);
export const gb = (b: number): string => `${(b / 1e9).toFixed(b > 1e11 ? 0 : 1)} GB`;
export const num = (n: number): string => (n < 10_000 ? n.toLocaleString() : n < 1e6 ? `${Math.round(n / 1000)}k` : `${(n / 1e6).toFixed(1)}M`);
export const clock = (t: number): string => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const day = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
export function when(t: number): string {
  const diff = Math.round((day(new Date(t)) - day(new Date())) / 86_400_000), c = clock(t);
  if (diff === 0) return `today at ${c}`; if (diff === 1) return `tomorrow at ${c}`; if (diff === -1) return `yesterday at ${c}`;
  const d = new Date(t); return `${d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' }) })} at ${c}`;
}
export const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
/** Plain words for a schedule. An unusual cron line is shown as it is. */
export function whenWords(w: JobWhen): string {
  if (w.type === 'once') return cap(when(w.at));
  if (w.type === 'every') return w.minutes % 1440 === 0 ? (w.minutes === 1440 ? 'Every day' : `Every ${w.minutes / 1440} days`) : w.minutes % 60 === 0 ? (w.minutes === 60 ? 'Every hour' : `Every ${w.minutes / 60} hours`) : `Every ${w.minutes} minutes`;
  const m = /^(\d{1,2}) (\d{1,2}) (\*|\d{1,2}) \* (\*|\d(?:-\d|(?:,\d)*))$/.exec(w.cron.trim().replace('*/1', '*')); if (!m) return `Schedule ${w.cron}`;
  const at = `at ${m[2]!.padStart(2, '0')}:${m[1]!.padStart(2, '0')}`, d = m[4]!, names = d.split(',').map((x) => (x.includes('-') ? x.split('-').map((y) => DAYS[Number(y) % 7]).join(' to ') : DAYS[Number(x) % 7])).join(', ');
  if (w.days && w.days > 1) return d === '*' ? `Every ${w.days} days ${at}` : `Every ${w.days === 7 ? 'week' : `${w.days / 7} weeks`} on ${names} ${at}`;
  if (m[3] !== '*') return `Day ${m[3]} of every month ${at}`; if (d === '*') return `Every day ${at}`; if (d === '1-5') return `Weekdays ${at}`; if (d === '0,6' || d === '6,0') return `Weekends ${at}`;
  return `${names} ${at}`;
}
/** Where a link really goes, when its words name another place ("www.mybank.com" that leads to evil.example). Undefined: the words are honest, or name no place. */
export function realPlace(words: string, href: string): string | undefined {
  let u: URL; try { u = new URL(href); } catch { return undefined; } const w = words.normalize('NFKC').toLowerCase();
  if (u.protocol === 'mailto:') { let to = u.pathname.toLowerCase(); try { to = decodeURIComponent(to); } catch { /* shown as it is */ } const said = w.match(/[^\s<>()@]+@[^\s<>()]+/g) ?? []; return said.some((x) => !to.split(',').includes(x.replace(/[.,;:]$/, ''))) ? to : undefined; }
  const host = u.hostname.replace(/^www\./, ''), said = w.match(/(?:[\p{L}\p{N}-]+\.)+\p{L}{2,24}(?![\p{L}\p{N}])/gu) ?? [];
  return said.some((x) => { if (/\.(js|ts|tsx|json|html?|css|csv|txt|pdf|docx?|xlsx?|pptx?|png|jpe?g|exe)$/.test(x)) return false; const h = x.replace(/^www\./, ''); return h !== host && !host.endsWith('.' + h); }) ? host : undefined;
}
/** "2026-12-28" in a card as "Mon 28". Other words stay. */
export const dayOf = (s: string): string => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s); return m ? `${DAYS[new Date(Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!)).getUTCDay()]!.slice(0, 3)} ${+m[3]!}` : s; };
/** How old a piece of news is. */
export const since = (s: string, now = Date.now()): string => { const t = /^\d{4}-\d\d-\d\dT/.test(s) ? Date.parse(s) : NaN; if (!Number.isFinite(t)) return s; const m = Math.round((now - t) / 60_000); return m < 1 ? 'now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} day${m < 2160 ? '' : 's'} ago`; };
