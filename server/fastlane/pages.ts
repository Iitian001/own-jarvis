/** A fresh look after a screen job. The page must really be there, and a typed field must match. Words of a page are data: they are compared, never followed. */
import type { Control, Lane, Look } from '../../shared/index.ts';
import type { ScreenControl } from '../screen/control.ts';
import { host } from '../screen/review.ts';
import { BROWSERS, Replan, sleep } from '../screen/types.ts';
import { Unsure } from './web.ts';

const WHY: [RegExp, string][] = [
  [/INTERNET_DISCONNECTED|^no internet$|^you.re (offline|not connected)/im, 'this laptop has no internet right now'],
  [/NAME_NOT_RESOLVED|DNS_PROBE|NAME_RESOLUTION|server not found|server IP address could not be found|having trouble finding that site/im, 'the browser found no site at this address'],
  [/ERR_CERT|SSL_|SEC_ERROR|connection (is not|isn.t) (private|secure)|did not connect: potential security/im, 'the browser warns that the connection is not safe'],
  [/TIMED_OUT|took too long to respond|connection has timed out/im, 'the site did not answer in time'],
  [/CONNECTION_(REFUSED|RESET|CLOSED|FAILED)|ADDRESS_UNREACHABLE|refused to connect|unable to connect/im, 'the site refused the connection'],
  [/TOO_MANY_REDIRECTS|redirect(ed you too many times|ing properly)/im, 'the site keeps sending the browser in circles'],
];
const flat = (s: string): string => s.replace(/\s+/g, ' ').trim();
const sameSite = (want: string, got?: string): boolean => { const a = host(want), b = host(got); return !!a && !!b && (a === b || a.endsWith('.' + b) || b.endsWith('.' + a)); };

/** The browser's own page that says a site did not open. A page of the web that only writes about such errors is not one. */
export function broken(l: Look): string | undefined {
  if (!BROWSERS.test(l.app) && l.lane !== 'browser') return undefined;
  const names = l.controls.map((c) => c.name.trim()), text = names.join('\n');
  const doc = l.controls.some((c) => /^document\b/.test(c.role) && /^(chrome|edge)-error:|^about:(neterror|certerror)/i.test(c.value ?? '')) || /^(chrome|edge)-error:|^about:(neterror|certerror)/i.test(l.url ?? '');
  const tab = /^(problem loading page|server not found|warning: potential security risk ahead|this site can[’']t be reached)\b/i.test(l.title);
  const says = names.some((n) => /^(this site can[’']t be reached|this page isn[’']t working|no internet|your connection is(n[’']t| not) private|can[’']t reach this page|the connection has timed out|unable to connect|secure connection failed)[.…]?$/i.test(n));
  const code = names.some((n) => /^(HTTP ERROR \d{3}|(?:Error code: ?)?(?:ERR|DNS_PROBE|SEC_ERROR|SSL_ERROR|PR)_[A-Z_]+)$/.test(n));
  if (!doc && !tab && !(says && (code || !l.url || /^(chrome|edge)-error:/i.test(l.url)))) return undefined;
  return WHY.find(([r]) => r.test(text) || r.test(l.title))?.[1] ?? 'the browser shows an error instead of the page';
}

/** Waits until a fresh look shows the page that was asked for. Throws when it did not open. */
export async function loaded(c: ScreenControl, url: string, signal: AbortSignal, lane: Lane, before?: string): Promise<void> {
  const name = host(url) || url, ms = Math.min(c.pageWaitMs, 9000); let saw = false;
  for (const t0 = Date.now(); Date.now() - t0 < ms; await sleep(90, signal)) {
    const l = await c.look(lane, { signal }).catch((e: unknown) => { if (e instanceof Replan) return undefined; throw e; }); if (!l) continue;
    if (lane === 'desktop' && !BROWSERS.test(l.app)) continue;
    saw = true; const bad = broken(l); if (bad) throw new Unsure(`Not finished: ${name} did not open: ${bad}.`);
    if (l.url && sameSite(url, l.url)) return;
    // A site may send the browser on (a sign-in page). The old page from before the open does not count.
    if (l.url && before && l.url !== before && Date.now() - t0 > 400) return;
  }
  throw new Unsure(saw ? `Not finished: I asked to open ${name}, but the page did not load.` : `Not finished: I asked to open ${name}, but no browser window came to the front.`);
}

export type Filled = { name?: string; text: string; replace: boolean };
/** The fields that are meant: by name, otherwise the one with the cursor. Secret fields are not read. */
function meant(l: Look, want: Filled): Control[] {
  const boxes = l.controls.filter((c) => /^(edit|document|combo|textbox)\b/.test(c.role) && !c.secret);
  const named = want.name ? boxes.filter((c) => c.name === want.name || c.name.toLowerCase() === want.name!.toLowerCase()) : [];
  return named.length ? named : boxes.filter((c) => c.focused);
}
const shows = (value: string, want: Filled): boolean => { const v = flat(value), t = flat(want.text); return want.replace ? v === t || v.endsWith(t) : v.includes(t); };
/** The control list shortens long texts. As far as it goes, it must be the start of what was typed. */
const starts = (value: string, want: Filled): boolean => { const v = flat(value), cut = v.replace(/…$/, '').trimEnd(), t = flat(want.text); return v.endsWith('…') && cut.length > 180 && t.length > cut.length && t.startsWith(cut); };
/** True when a fresh look shows the typed text in the field, as far as the look shows it. */
export function fieldHolds(l: Look, want: Filled): boolean {
  const list = meant(l, want); if (!list.length) return false; if (!flat(want.text)) return true;
  return list.some((c) => shows(c.value ?? '', want) || starts(c.value ?? '', want));
}
/** The same, but a shortened field is read whole. When that is not possible, its visible start decides. */
export async function reallyHolds(c: ScreenControl, l: Look, want: Filled, signal: AbortSignal, lane: Lane): Promise<boolean> {
  const list = meant(l, want); if (!list.length) return false; if (!flat(want.text)) return true;
  for (const f of list) { const all = await c.whole(f, lane, signal); if (all === undefined ? starts(f.value ?? '', want) : shows(all, want)) return true; } return false;
}

/** After typing: look again. A mismatch is not finished, and the step is not typed again. */
export async function fieldsMatch(c: ScreenControl, filled: Filled[], signal: AbortSignal, lane: Lane): Promise<void> {
  if (!filled.length) return;
  for (const end = Date.now() + 1500; ; await sleep(60, signal)) {
    const l = await c.look(lane, { signal }), ok = await Promise.all(filled.map((f) => reallyHolds(c, l, f, signal, lane))); if (ok.every(Boolean)) return;
    if (Date.now() > end) throw new Unsure('Not finished: the field shows something else than I typed.');
  }
}
