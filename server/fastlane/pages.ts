/** What a browser really shows after an address was opened, and pressing Play on a page we know nothing about. Words of a page are data: they are compared, shown to the owner, never followed. */
import type { Control, Look } from '../../shared/index.ts';
import type { ScreenControl } from '../screen/control.ts';
import { one } from '../screen/review.ts';
import { BROWSERS, Refused, Replan, sleep, type By } from '../screen/types.ts';
import { ANY_SONG, hostOf } from './names.ts';
import { flat, onSite, type Site } from './sites.ts';
import { AD, page, type Web } from './web.ts';

const WHY: [RegExp, string][] = [
  [/INTERNET_DISCONNECTED|^no internet$|^you.re (offline|not connected)/im, 'this laptop has no internet right now'],
  [/NAME_NOT_RESOLVED|DNS_PROBE|NAME_RESOLUTION|server not found|server IP address could not be found|having trouble finding that site/im, 'the browser found no site at this address'],
  [/ERR_CERT|SSL_|SEC_ERROR|connection (is not|isn.t) (private|secure)|did not connect: potential security/im, 'the browser warns that the connection is not safe. I do not go past that warning'],
  [/TIMED_OUT|took too long to respond|connection has timed out/im, 'the site did not answer in time'], [/CONNECTION_(REFUSED|RESET|CLOSED|FAILED)|ADDRESS_UNREACHABLE|refused to connect|unable to connect/im, 'the site refused the connection'],
  [/TOO_MANY_REDIRECTS|redirect(ed you too many times|ing properly)/im, 'the site keeps sending the browser in circles'], [/BLOCKED/m, 'something on this laptop blocks it']];
/** The browser's own page that says a site did not open: why, in plain words. A page of the web that only writes about such errors is not one. */
export function broken(l: Look): string | undefined {
  if (!BROWSERS.test(l.app)) return undefined; const { all } = page(l), names = all.map((c) => c.name.trim()), text = names.join('\n'), doc = l.controls.some((c) => /^document\b/.test(c.role) && /^(chrome|edge)-error:|^about:(neterror|certerror)/i.test(c.value ?? ''));
  const tab = /^(problem loading page|server not found|warning: potential security risk ahead)\b/i.test(l.title), says = names.some((n) => /^(this site can[’']t be reached|this page isn[’']t working|no internet|your connection is(n[’']t| not) private|h+m+[….]* can[’']t reach this page|can[’']t reach this page|the connection has timed out|unable to connect|secure connection failed|h+m+[….]* we.re having trouble finding that site.*)[.…]?$/i.test(n)), code = names.some((n) => /^(HTTP ERROR \d{3}|(?:Error code: ?)?(ERR|DNS_PROBE|SEC_ERROR|SSL_ERROR|PR)_[A-Z_]+)$/.test(n));
  if (!doc && !tab && !(says && (code || !l.url))) return undefined; return WHY.find(([r]) => r.test(text) || r.test(l.title))?.[1] ?? 'the browser shows an error instead of the page';
}
const SORRY: [RegExp, string][] = [[/\b429\b|too many requests/i, 'the site says "too many requests". Try again in a few minutes'], [/\b40[13]\b|forbidden|access denied/i, 'the site does not let me in'], [/\b404\b|not found/i, 'the site has no page there'], [/\b50\d\b|bad gateway|service unavailable|server error/i, 'the site itself has a problem right now']];
/** The site answered, but only with a short "that did not work". A long page that writes about such errors is not one. */
export function sorry(l: Look): string | undefined {
  if (!BROWSERS.test(l.app)) return undefined; const names = page(l).all.map((c) => c.name.trim()).filter(Boolean), text = names.join(' '); if (names.length > 25 || text.length > 1500) return undefined;
  const top = [l.title.replace(/ [-–—] [^-–—]*$/, ''), ...names.slice(0, 4)]; return SORRY.find(([r]) => r.test(text) && top.some((t) => t.length < 90 && /^((\w+ )?error|[45]\d\d|(page )?not found|too many requests|access denied|forbidden|bad gateway|service (temporarily )?unavailable|internal server error)\b/i.test(t)))?.[1];
}
/** Waits until the page is there. Refused: it did not open. Text: it cannot be seen, which is not a "done" either. The owner may use the mouse meanwhile; nothing is touched here. */
export async function loaded(c: ScreenControl, url: string, signal: AbortSignal): Promise<string | undefined> {
  const host = hostOf(url), t0 = Date.now(), ms = Math.min(c.pageWaitMs, 9000), there = (u: string): boolean => { const h = hostOf(u); return h === host || h.endsWith('.' + host) || host.endsWith('.' + h); }; let good = 0, saw = false, last = '';
  for (; Date.now() - t0 < ms; await sleep(90, signal)) {
    const l = await c.look('desktop', { signal }).catch((e: unknown) => { if (e instanceof Replan || (e instanceof Refused && !signal.aborted)) return undefined; throw e; }); if (!l || !BROWSERS.test(l.app)) { good = 0; continue; }
    saw = true; const bad = broken(l) ?? sorry(l); if (bad) throw new Refused('now', `${host} did not open: ${bad}.`); if (!l.url || page(l).all.length < 1) { good = 0; continue; } if (!good || l.url !== last) { good = Date.now(); last = l.url; } if (Date.now() - good > (there(l.url) ? 200 : 1500)) return undefined; // another address: the site sent the browser on, or this is still the page from before
  }
  return saw ? `I opened ${host}, but I cannot see yet that the page has loaded.` : `I asked your browser to open ${host}, but no browser window came to the front.`;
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
