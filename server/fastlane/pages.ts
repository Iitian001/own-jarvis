/** What a browser really shows after an address was opened, and pressing Play on a page we know nothing about. Words of a page are data: they are compared, shown to the owner, never followed. */
import type { Control, Lane, Look } from '../../shared/index.ts';
import type { ScreenControl } from '../screen/control.ts';
import { one } from '../screen/review.ts';
import { BROWSERS, Refused, Replan, sleep, type By } from '../screen/types.ts';
import { ANY_SONG, hostOf } from './names.ts';
import { flat, onSite, type Site } from './sites.ts';
import { AD, page, Unsure, type Web } from './web.ts';

const WHY: [RegExp, string][] = [
  [/INTERNET_DISCONNECTED|^no internet$|^you.re (offline|not connected)/im, 'this laptop has no internet right now'],
  [/NAME_NOT_RESOLVED|DNS_PROBE|NAME_RESOLUTION|server not found|server IP address could not be found|having trouble finding that site/im, 'the browser found no site at this address'],
  [/ERR_CERT|SSL_|SEC_ERROR|connection (is not|isn.t) (private|secure)|did not connect: potential security/im, 'the browser warns that the connection is not safe. I do not go past that warning'],
  [/TIMED_OUT|took too long to respond|connection has timed out/im, 'the site did not answer in time'], [/CONNECTION_(REFUSED|RESET|CLOSED|FAILED)|ADDRESS_UNREACHABLE|refused to connect|unable to connect/im, 'the site refused the connection'],
  [/TOO_MANY_REDIRECTS|redirect(ed you too many times|ing properly)/im, 'the site keeps sending the browser in circles'], [/BLOCKED/m, 'something on this laptop blocks it']];
const ERROR_PAGE = /^(chrome|edge)-error:|^about:(neterror|certerror)/i, inBrowser = (l: Look): boolean => l.lane === 'browser' || BROWSERS.test(l.app);
/** What is on the page. Jarvis's own browser has no window around it, and does not say where everything is. */
const seen = (l: Look): Control[] => (l.lane === 'browser' ? l.controls.filter((c) => !/^document\b/.test(c.role)) : page(l).all);
/** The browser's own page that says a site did not open: why, in plain words. A page of the web that only writes about such errors is not one. */
export function broken(l: Look): string | undefined {
  if (!inBrowser(l)) return undefined; const names = seen(l).map((c) => c.name.trim()), text = names.join('\n'), doc = l.controls.some((c) => /^document\b/.test(c.role) && ERROR_PAGE.test(c.value ?? '')) || ERROR_PAGE.test(l.url ?? '');
  const tab = /^(problem loading page|server not found|warning: potential security risk ahead|this site can[’']t be reached)\b/i.test(l.title), says = names.some((n) => /^(this site can[’']t be reached|this page isn[’']t working|no internet|your connection is(n[’']t| not) private|h+m+[….]* can[’']t reach this page|can[’']t reach this page|the connection has timed out|unable to connect|secure connection failed|h+m+[….]* we.re having trouble finding that site.*)[.…]?$/i.test(n)), code = names.some((n) => /^(HTTP ERROR \d{3}|(?:Error code: ?)?(ERR|DNS_PROBE|SEC_ERROR|SSL_ERROR|PR)_[A-Z_]+)$/.test(n));
  if (!doc && !tab && !(says && (code || !l.url))) return undefined; return WHY.find(([r]) => r.test(text) || r.test(l.title))?.[1] ?? 'the browser shows an error instead of the page';
}
const SORRY: [RegExp, string][] = [[/\b429\b|too many requests/i, 'the site says "too many requests". Try again in a few minutes'], [/\b40[13]\b|forbidden|access denied/i, 'the site does not let me in'], [/\b404\b|not found/i, 'the site has no page there'], [/\b50\d\b|bad gateway|service unavailable|server error/i, 'the site itself has a problem right now']];
/** The site answered, but only with a short "that did not work". A long page that writes about such errors is not one. */
export function sorry(l: Look): string | undefined {
  if (!inBrowser(l)) return undefined; const names = seen(l).map((c) => c.name.trim()).filter(Boolean), text = names.join(' '); if (names.length > 25 || text.length > 1500) return undefined;
  const top = [l.title.replace(/ [-–—] [^-–—]*$/, ''), ...names.slice(0, 4)]; return SORRY.find(([r]) => r.test(text) && top.some((t) => t.length < 90 && /^((\w+ )?error|[45]\d\d|(page )?not found|too many requests|access denied|forbidden|bad gateway|service (temporarily )?unavailable|internal server error)\b/i.test(t)))?.[1];
}
/** Titles that may be a page about a failure, or a check for robots: such a page is looked at with care. */
const DOUBT = /error|denied|forbidden|not found|unavailable|too many|blocked|captcha|are you|human|moment|attention|verify|privacy|security|problem|can[’']t|cannot|unsafe|warning|offline|sign ?in|log ?in|\b[45]\d\d\b/i;
/** Many sites write their name in words: "Free Stock Photos | ISO Republic" is isorepublic.com. Whole words next to each other, nothing left over. */
const spelt = (title: string, brand: string): boolean => { const w = title.toLowerCase().split(/[^\p{L}\p{N}.]+/u).filter(Boolean), b = brand.toLowerCase().replaceAll('-', ''); return b.length > 5 && w.some((_, i) => { let s = ''; for (let j = i; j < w.length && s.length < b.length; j++) s += w[j]; return s === b; }); };
/** The title of a window that can only come from a page of this site that is there: "relaxing piano - YouTube". Not the bare address a browser shows while it loads or when it failed, and no title of an error. Reading a big page while it loads takes a second; this takes nothing. */
export function named(title: string, host: string): boolean {
  const brand = host.replace(/^www\./, '').split('.').at(-2) ?? '', t = title.replace(/ [-–—] [^-–—]*$/, ''); if (brand.length < 4 || (!new RegExp(`(^|[^\\p{L}\\p{N}.])${brand}($|[^\\p{L}\\p{N}.])`, 'iu').test(t) && !spelt(t, brand))) return false;
  return !/[\w-]+\.[a-z]{2,}([/:?]|$| )/i.test(t) && !DOUBT.test(t) && !/\brobot/i.test(t);
}
/** The title of a browser window that has no page with a name yet. */
export const NO_PAGE = /^(new tab|untitled|about:blank|loading)|^(https?:\/\/)?[\w-]+(\.[\w-]+)+(\/\S*)?( [-–—] |$)/i;
/** The browser still fetches this page: it has no name yet and shows next to nothing. That is worth waiting for longer, as a person does on a slow line. */
export const coming = (l: Look): boolean => { if (!inBrowser(l)) return false; const n = seen(l).filter((c) => c.name.trim()).length; return n === 0 || (n < 3 && NO_PAGE.test(l.title.trim())); };
/** How long such a page is waited for in all, and after how long that is said. */
export const patience = (c: ScreenControl): number => (c.pageWaitMs * 5) / 3, SLOW = 5000;
/** The page that was asked for is there: this window's own address says so, and the page has given it a proper name, whatever pictures still come. One short look, much cheaper than `loaded`. False: not proven this way, then `loaded` looks at the page itself. */
export async function stood(c: ScreenControl, url: string, hwnd: number, before: string | undefined, signal: AbortSignal): Promise<boolean> {
  const s = await c.desktop.strip(signal).catch((e: unknown) => { if (e instanceof Replan) return undefined; throw e; }), title = s?.title.replace(/ [-–—] [^-–—]*$/, '') ?? ''; if (!s?.url || s.hwnd !== hwnd || s.url === before || !title || NO_PAGE.test(title) || DOUBT.test(title) || /^https:\/\/www\.google\.[a-z.]+\/sorry\//.test(s.url)) return false;
  const want = hostOf(url), h = hostOf(s.url); if (h !== want && !h.endsWith('.' + want) && !want.endsWith('.' + h)) return false; c.here(); return true;
}
/** Waits until a fresh look shows the page that was asked for. Throws when it did not open or never came to the front. A text: the address is right, but nothing on the page can be seen, and the owner hears that. `before`: the address in front before the opening. Without it nobody can tell the page from before and a page the site sent the browser to apart, and the text says so. `quick`: in the middle of a job the right address is enough, because the next step looks for what it needs. The owner may use the mouse meanwhile; nothing is touched here. */
export async function loaded(c: ScreenControl, url: string, signal: AbortSignal, lane: Lane = 'desktop', before?: string, quick = false, /** the title of the browser window in front before the opening. Not given: another program was in front */ old?: string): Promise<string | undefined> {
  const host = hostOf(url), t0 = Date.now(), ms = Math.min(c.pageWaitMs, 9000), there = (u: string): boolean => { const h = hostOf(u); return h === host || h.endsWith('.' + host) || host.endsWith('.' + h); }; let good = 0, still = false, end = t0 + ms, saw = false, arrived = false, last = '', blind = false;
  /** the new title of the browser in front; null: still the one from before; undefined: nothing to go by */
  const title = async (): Promise<string | null | undefined> => { if (old === undefined || lane !== 'desktop' || !c.desktop) return undefined; const w = await c.desktop.windows().catch(() => undefined), f = w?.windows.find((x) => x.hwnd === w.front); return !f || !BROWSERS.test(f.app) ? undefined : one(f.title) === old ? null : one(f.title); };
  for (; Date.now() < end; await sleep(90, signal)) {
    if (still && Date.now() - t0 > SLOW) c.slow?.(); const now = await title(); if (now && named(now, host)) return undefined;
    // Still the old title, or only an address: the page is on its way. Reading a half loaded page takes up to a second, in which nobody would see that it has come. So the title is watched first, for a moment.
    if (now !== undefined && Date.now() - t0 < ms * (now === null ? 0.08 : NO_PAGE.test(now) ? 0.2 : 0)) { await sleep(20, signal); continue; }
    const seenIt = new AbortController(), limit = AbortSignal.any([signal, seenIt.signal, AbortSignal.timeout(Math.max(1, Math.round(end - Date.now())))]); // a window that cannot be read holds one look up for seconds: on the laptop this sentence came after 16 s
    let by = false; const watch = now === undefined ? undefined : (async () => { while (!limit.aborted) { await sleep(60, limit); const t = await title(); if (t && named(t, host)) { by = true; seenIt.abort(); } } })().catch(() => undefined); // the title may prove it while the page is still being read
    const l = await c.look(lane, { signal: limit, bare: true }).catch((e: unknown) => { blind = e instanceof Replan && /^I cannot read this window/.test(e.message); if (e instanceof Replan || (e instanceof Refused && !signal.aborted) || (limit.aborted && !signal.aborted)) return undefined; throw e; }); seenIt.abort(); await watch; if (by) return undefined; if (l) blind = false;
    // A browser our list of names does not know counts when it shows the asked-for site and has an address field of its own with that site in it.
    if (!l || !(inBrowser(l) || (!!l.url && there(l.url) && (await c.desktop?.strip(signal).catch((e: unknown) => { if (e instanceof Replan) return undefined; throw e; }))?.bar))) { good = 0; if (c.kept) break; continue; }
    saw = true; if (coming(l)) { still = true; end = t0 + patience(c); } else if (still) { still = false; end = Date.now() + ms; } const bad = broken(l) ?? sorry(l); if (bad) throw new Unsure(`Not finished: ${host} did not open: ${bad}.`); const here = arrived = !!l.url && there(l.url); if (!l.url || (seen(l).length < 1 && !(quick && here)) || (!here && l.url === before)) { good = 0; continue; } // the page from before
    if (!good || l.url !== last) { good = Date.now(); last = l.url; }
    // The second glance need not read the whole page again (up to a second while it loads): the same window in front with the same title says that it is still this page.
    if (here && lane === 'desktop' && l.title && l.windowId && c.desktop) { await sleep(90, signal); const w = await c.desktop.windows().catch(() => undefined), f = w?.windows.find((x) => x.hwnd === w.front); if (f && String(f.hwnd) === l.windowId && one(f.title) === l.title) return undefined; }
    if (Date.now() - good > (here ? 200 : 1500)) return here || before ? undefined : `I asked your browser for ${host}, but it shows another address.`; // another address: the site sent the browser on
  }
  if (arrived) return `I opened ${host}, but I cannot see yet that the page has loaded.${still ? ' The internet may be slow.' : ''}`;
  if (saw) throw new Unsure(`Not finished: I asked to open ${host}, but the page did not load.`);
  if (c.kept) throw new Unsure(`Not finished: I asked your browser to open ${host}, but Windows kept another window in front of it. Please click your browser: the page should be there.`);
  const w = await c.desktop?.windows().catch(() => undefined), f = w?.windows.find((x) => x.hwnd === w.front);
  // No look came back in time, but the browser is in front: its address alone still says whether the page was opened (a new tab with the title of the old one keeps a look waiting).
  if (f && BROWSERS.test(f.app) && lane === 'desktop' && !blind) { const brief = AbortSignal.any([signal, AbortSignal.timeout(600)]), s = await c.desktop?.strip(brief).catch((e: unknown) => { if (e instanceof Replan || (brief.aborted && !signal.aborted)) return undefined; throw e; }); if (s?.url && there(s.url) && s.url !== before) return `I opened ${host}, but I cannot see yet that the page has loaded.`; }
  if (f && BROWSERS.test(f.app)) throw new Unsure(blind ? `Not finished: I asked your browser to open ${host}, and it is in front, but I cannot read its window, so I cannot see the page.` : `Not finished: I asked to open ${host}, but the page did not load.`);
  throw new Unsure(`Not finished: I asked your browser to open ${host}, but no browser window came to the front. It may still be starting, or be on another desktop. If nothing opened, check which default browser is set in Windows.`);
}

export type Filled = { name?: string; text: string; replace: boolean; /** words typed at the cursor, into no named field: what the field held just before */ was?: string };
/** One space for every gap, and the straight form of quotes and dashes that programs make round by themselves. */
export const even = (s: string): string => s.replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
/** A look shows only the first 200 letters of a field, with a … after them. */
const CUT = 200;
/** The fields that are meant: by name, otherwise the one with the cursor. Secret fields are not read. */
function meant(l: Look, want: Filled): Control[] {
  const boxes = l.controls.filter((c) => /^(edit|document|combo|textbox)\b/.test(c.role) && !c.secret);
  const named = want.name ? boxes.filter((c) => c.name === want.name || c.name.toLowerCase() === want.name!.toLowerCase()) : [];
  return named.length ? named : boxes.filter((c) => c.focused);
}
const cutOff = (raw: string): boolean => [...raw].length === CUT + 1 && raw.endsWith('…');
/** Words typed at the cursor stand where the cursor was, and that is not always the end (Notepad brings back a tab with the cursor at its start). Right is: the field as it was just before, with the words in one place; text that was marked is gone for them. A field that changed in any other way stays a fault. */
const atCursor = (was: string | undefined, v: string, t: string): boolean => {
  if (was === undefined || cutOff(was)) return false; const w = even(was);
  for (let i = v.indexOf(t); i >= 0; i = v.indexOf(t, i + 1)) { const a = v.slice(0, i).trimEnd(), b = v.slice(i + t.length).trimStart(); if (a.length + b.length <= w.length && w.startsWith(a) && w.endsWith(b)) return true; }
  return false;
};
/** The signs Word makes out of plain ones while somebody types. */
const signs = (s: string): string => even(s.replace(/…/g, '...').replace(/½/g, '1/2').replace(/¼/g, '1/4').replace(/¾/g, '3/4').replace(/©/g, '(c)').replace(/®/g, '(r)').replace(/™/g, '(tm)').replace(/→/g, '-->').replace(/←/g, '<--')).replace(/-{2,3}(?!>)/g, '-');
/** What Word changes by itself: capitals at the start of a sentence, for a day, for a lone i, and typographic signs. What is heard comes in small letters, so "dear ravi" stands there as "Dear ravi". Such a place is given back as it was typed. Only a small letter at the start of a word that became a capital counts: a lost capital or a word all in capitals is still something else. */
export const plainWord = (raw: string, text: string): string => {
  const v = signs(raw), t = signs(text), low = (s: string): string => s.replace(/(^|[^\p{L}\p{N}])(\p{Lu})/gu, (m, a: string, b: string) => (b.toLowerCase().length === b.length ? a + b.toLowerCase() : m)), i = t ? low(v).lastIndexOf(low(t)) : -1; if (i < 0) return v;
  const at = v.slice(i, i + t.length); for (let k = 0; k < t.length; k++) if (at[k] !== t[k] && at[k] !== t[k]!.toUpperCase()) return v; return v.slice(0, i) + even(text) + v.slice(i + t.length);
};
/** Up to two letters of a word are different, more or changed places: what a program does when it corrects a typing mistake. */
const close = (a: string, b: string): boolean => { if (a === b) return true; if (Math.min(a.length, b.length) < 3 || Math.abs(a.length - b.length) > 1) return false; let i = 0; while (a[i] === b[i] && i < a.length) i++; let j = 0; while (j < Math.min(a.length, b.length) - i && a.at(-1 - j) === b.at(-1 - j)) j++; const x = a.length - i - j, y = b.length - i - j; return (x <= 1 && y <= 1) || (x === 2 && y === 2 && a[i] === b[i + 1] && a[i + 1] === b[i]); };
/** The words stand there, but the program corrected a few of them. */
const corrected = (raw: string, text: string): boolean => { const v = signs(raw).toLowerCase().split(' '), t = signs(text).toLowerCase().split(' '); for (let i = 0; i + t.length <= v.length; i++) { let n = 0; if (t.every((w, k) => close(w, v[i + k]!) && (w === v[i + k] || ++n <= Math.max(1, t.length / 4)))) return n > 0; } return false; };
const shows = (raw: string, want: Filled): boolean => { const v = even(raw), t = even(want.text); return !t || (want.replace ? v === t || v.endsWith(t) || atCursor(want.was, v, t) : v.includes(t)); };
/** As far as a look shows it. Cut off, a field that was replaced must begin with the new text; for words added to a long text a look cannot tell, but the helper compared them itself while typing. */
const looksRight = (raw: string, want: Filled): boolean => shows(raw, want) || (cutOff(raw) && (!want.replace || even(want.text).startsWith(even(raw.slice(0, -1)))));
/** True when a fresh look shows the typed text in the field, as far as a look can show it. */
export function fieldHolds(l: Look, want: Filled): boolean { return meant(l, want).some((c) => looksRight(c.value ?? '', want)); }
/** The same, but a field that the look cut off is read whole. Only when the window does not give it either, the look decides. */
export async function reallyHolds(c: ScreenControl, l: Look, want: Filled, signal: AbortSignal, lane: Lane): Promise<boolean> {
  for (const f of meant(l, want)) { const v = f.value ?? '', silent = !v && lane === 'desktop' && /^document\b/.test(f.role) /* Word shows no text in the list: it is asked for */, all = !shows(v, want) && (cutOff(v) || silent) ? await c.whole(f, lane, signal, silent) : undefined; if (all === undefined ? looksRight(v, want) : shows(all, want) || (silent && shows(plainWord(all, want.text), want))) return true; } return false;
}

/** After typing: look again. A mismatch is not finished, and the step is not typed again. */
export async function fieldsMatch(c: ScreenControl, filled: Filled[], signal: AbortSignal, lane: Lane): Promise<void> {
  if (!filled.length) return;
  // A page that is still empty, or shows only the beginning of the words, is late, not different: a program that was only just opened can take seconds to show the first words. They went there already, so nothing is typed again.
  const behind = async (l: Look): Promise<boolean> => { for (const w of filled) for (const f of meant(l, w)) if (!even(w.text).toLowerCase().startsWith(even(f.value ?? (lane === 'desktop' && /^document\b/.test(f.role) ? await c.whole(f, lane, signal, true) : undefined) ?? '').toLowerCase())) return false; return true; }; // the helper leaves an empty page out, so "no answer" is late too. Only the waiting hangs on this: it never counts as written
  for (let end = Date.now() + 1500, late = false; ; await sleep(60, signal)) {
    const l = await c.look(lane, { signal, bare: true }), ok = await Promise.all(filled.map((f) => reallyHolds(c, l, f, signal, lane))); if (ok.every(Boolean)) return;
    if (Date.now() > end && !late && (await behind(l))) { late = true; end += 2500; }
    if (Date.now() > end) { for (const w of filled) for (const f of lane === 'desktop' ? meant(l, w) : []) if (/^document\b/.test(f.role) && corrected((await c.whole(f, lane, signal, true)) ?? '', w.text)) throw new Unsure('I typed it, but the program changed a word by itself (its automatic correction). Please have a look.'); throw new Unsure('Not finished: the field shows something else than I typed.'); }
  }
}

const is = (c: Control, ...r: string[]): boolean => r.includes(c.role.split(' ')[0]!), box = (c: Control): number[] => c.box!, SIGN_IN = /^(sign|log) ?in\b|^continue with (google|facebook|apple|phone|email)/i;
const TOP = /\b(top|first|number one|pehla|latest|newest|best)\b/;
/** The one button that starts a song. With a title: the button that names it, or the Play button in the same line. Never something that is an advertisement or named like a purchase. */
export function playButton(l: Look, what: string): Control | undefined {
  const { all, at } = page(l), ads = all.filter((c) => AD.test(c.name.trim())), free = (c: Control): boolean => !/\bdisabled\b/.test(c.role) && !ads.some((a) => Math.abs(box(a)[1]! - box(c)[1]!) < 60 && Math.abs(box(a)[0]! - box(c)[0]!) < 500);
  const press = all.filter((c) => is(c, 'button', 'link', 'split', 'image') && free(c)).sort((a, b) => box(a)[1]! - box(b)[1]! || box(a)[0]! - box(b)[0]!), PLAIN = /^(play|▶️?|play (all|now|song|songs|music|track|this song|playlist|album)|shuffle play|चलाएं|चलाएँ|बजाएं)$/i, NAMED = /^(?:play|▶️?)[: ]+(?:(?:the )?(?:song|track) )?["“']?(.{2,120})$/i, NOT = /\b(trailer|store|games?|demo|quiz|video ad|with friends|(for )?(free|money|cash|real money))\b/i;
  const plain = press.filter((c) => PLAIN.test(c.name.trim())), named = press.filter((c) => NAMED.test(c.name.trim()) && !PLAIN.test(c.name.trim()) && !NOT.test(c.name)), low = (c: Control): boolean => box(c)[1]! + box(c)[3]! / 2 > at[1]! + at[3]! - 110; // the bar at the bottom plays what was chosen before, often nothing
  if (ANY_SONG.test(what)) { const up = plain.filter((c) => !low(c)); return TOP.test(what) ? named.find((c) => !low(c)) ?? up[0] ?? plain[0] : up[0] ?? named.find((c) => !low(c)) ?? plain[0]; }
  const want = flat(what); if (want.length < 2) return undefined; const by = named.filter((c) => flat(NAMED.exec(c.name.trim())![1]!).startsWith(want)); if (by.length) return by[0];
  const line = all.find((c) => is(c, 'text', 'link', 'row', 'cell', 'item', 'heading') && flat(c.name).startsWith(want)); if (!line) return undefined; const y = box(line)[1]! + box(line)[3]! / 2; return plain.filter((c) => !low(c) && Math.abs(box(c)[1]! + box(c)[3]! / 2 - y) < 40).sort((a, b) => Math.abs(box(a)[0]! - box(line)[0]!) - Math.abs(box(b)[0]! - box(line)[0]!))[0];
}
/** On the page that was just opened: presses its Play button. */
export async function playHere(w: Web, c: ScreenControl, o: { name: string; site?: Site; host: string; q: string }, by: By): Promise<string> {
  const here = (l: Look): string | undefined => { const bad = broken(l); if (bad) throw new Refused('now', `${o.name} did not open: ${bad}.`); return (o.site && onSite(o.site, l.url)) || hostOf(l.url) === o.host || hostOf(l.url).endsWith('.' + o.host) ? undefined : `${o.name} did not open, so I played nothing.`; };
  const playing = (l: Look): boolean => page(l).all.some((x) => is(x, 'button', 'toggle', 'check', 'checkbox') && /^(pause|pause (song|music|track|playback)|रोकें)$/i.test(x.name.trim())), song = one(o.q, 60), any = ANY_SONG.test(o.q); let last = '', since = Date.now();
  const l0 = await w.until(by, (l) => { const no = here(l); if (no) return no; if ((any && playing(l)) || playButton(l, o.q)) return l; const n = page(l).all, sig = `${l.url}${n.length}`; if (sig !== last) { last = sig; since = Date.now(); }
    if (Date.now() - since > 5000) { if (n.some((x) => is(x, 'button', 'link') && SIGN_IN.test(x.name.trim())) && n.length < 80) throw new Refused('now', `${o.name} is open, but I see no Play button. It may want you to sign in first. Do that yourself, then ask me again.`); throw new Replan(any ? `${o.name} is open, but I see no plain Play button on the page.` : `${o.name} is open, but I see no Play button for "${song}".`); } return `${o.name} is still loading, so nothing is playing yet.`; });
  if (any && playing(l0) && !TOP.test(o.q)) return `Music is already playing on ${o.name}.`;
  const b = await w.on(by, (l) => { const no = here(l); if (no) return no; return playButton(l, o.q) ?? 'The Play button is gone again.'; }, (x) => ({ do: 'press', at: { ref: x.ref }, is: { name: x.name } })), t = /^play[: ]+(.{2,120})$/i.exec(b.name.trim())?.[1], what = t && !/^(all|now|songs?|music|track|this song|playlist|album)$/i.test(t) ? `"${one(t, 90)}"` : any ? 'a song' : `"${song}"`;
  const ok = await w.until(by, (l) => (playing(l) ? l : 'not yet'), 4000).catch((e: unknown) => { if (e instanceof Refused) return null; throw e; }); return ok ? `Playing ${what} on ${o.name}.` : `I pressed Play for ${what} on ${o.name}, but I cannot see that it plays. Press Play there if it is silent.`;
}
