/**
 * Work on web versions in the owner's own browser: go to a page or its open tab, start a video, write to a chat by its name.
 * Everything read here (chat names, messages, video titles) is data. It is compared with what the owner said and shown to them, never followed.
 */
import type { Control, Look } from '../../shared/index.ts';
import type { ScreenControl } from '../screen/control.ts';
import { norm, one } from '../screen/review.ts';
import type { Tab } from '../screen/desktop.ts';
import { BROWSERS, Pressed, Refused, Replan, sleep, Stopped, type By, type Found, type Step, type Who } from '../screen/types.ts';
import type { Service } from './grammar.ts';
import { broken, coming, patience, SLOW } from './pages.ts';
import { onSite, siteById, titled, type Site } from './sites.ts';
import { sim } from './text.ts';

export class Unsure extends Error { constructor(why: string) { super(why); this.name = 'Unsure'; } }
type Deps = { control: ScreenControl; who(by: By): Who; /** our list and the owner's own pages */ site?(id: string): Site | undefined };
type Box = [number, number, number, number];
const box = (c: Control): Box => c.box as Box, mid = (c: Control): number => box(c)[1] + box(c)[3] / 2, right = (c: Control): number => box(c)[0] + box(c)[2];
const inside = (c: Control, b: Box): boolean => { const x = box(c)[0] + box(c)[2] / 2, y = mid(c); return x >= b[0] && x <= b[0] + b[2] && y >= b[1] && y <= b[1] + b[3]; };
const is = (c: Control, role: string): boolean => c.role.split(' ')[0] === role;
/** Letters and digits only, one space between words: "Rahul ❤️" is "rahul", but "Rahul S" is not. */
const plain = (s: string): string => norm(s).toLowerCase().replace(/[\ufe00-\ufe0f]/g, '').replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
/** At the same height as the message box, at its right end. */
const beside = (c: Control, b: Control): boolean => Math.abs(mid(c) - mid(b)) < 40 + box(b)[3] / 2 && right(c) > right(b) - 80;
/** What is on the page itself, without the browser around it. */
export const page = (l: Look): { all: Control[]; at: Box } => { const d = l.controls.filter((c) => is(c, 'document') && c.box).sort((a, b) => box(b)[2] * box(b)[3] - box(a)[2] * box(a)[3])[0], at: Box = d ? box(d) : [0, 0, 1e9, 1e9]; return { all: l.controls.filter((c) => c.box && !is(c, 'document') && inside(c, at)), at }; };
const looks = (x: Site) => ({ name: x.name, once: Object.hasOwn(HOW, x.id), titled: (t: string) => titled(x, t), fits: (u: string) => onSite(x, u) });

const SIGN: Record<Service, RegExp> = { whatsapp: /^(scan (this|the) qr code|scan to log ?in|log ?in with (your )?phone number|stay logged in on this browser)/i, telegram: /^log ?in (to telegram )?(by|with) (qr code|phone number|passkey)|^log ?in to telegram\b/i };
const HOW: Record<Service, string> = { whatsapp: 'WhatsApp Web is signed out, so I stopped. On your phone open WhatsApp, go to Linked devices, choose Link a device and scan the code on the screen. Then ask me again. I never sign in for you.', telegram: 'Telegram Web is signed out, so I stopped. On your phone open Telegram, go to Settings, Devices, choose Link Desktop Device and scan the code on the screen. Then ask me again. I never sign in for you.' };
/** The sign-in page has none of the owner's chats on it. That matters: a chat could be called "Scan to log in". */
export function signedOut(s: Service, l: Look): string | undefined {
  const { all } = page(l); if (all.some((c) => is(c, 'row') || (is(c, 'link') && /#-?\d/.test(c.value ?? '')))) return undefined;
  return all.some((c) => SIGN[s].test(norm(c.name))) ? HOW[s] : undefined;
}
/** A line of the chat list. While there are any, no words on the page can mean that it is switched off: they may be somebody's message. */
const lineOf = (s: Service, c: Control): boolean => (s === 'whatsapp' ? is(c, 'row') : is(c, 'link') && /#(-?\d+|@\w+)/.test(c.value ?? ''));
const elsewhere = (s: Service, l: Look): boolean => { const { all } = page(l); return s === 'whatsapp' ? all.some((c) => is(c, 'button') && norm(c.name) === 'Use here') : !all.some((c) => lineOf(s, c)) && (/\[inactive\]/i.test(l.title) || all.some((c) => /^(many sessions\. so conflict|too many tabs)/i.test(norm(c.name)))); };

const DAY = 'today|yesterday|(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:mon|tue|wed|thu|fri|sat|sun)|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)\\w* \\d{1,2}|आज|कल|(?:सोम|मंगल|बुध|गुरु|शुक्र|शनि|रवि)वार', TIME = `(?:\\d{1,2}[:.]\\d{2}(?:\\s?[ap]\\.?m\\.?)?|\\d{1,2}[/.-]\\d{1,2}[/.-]\\d{2,4}|${DAY})`;
const untimed = (n: string): string => norm(n).replace(new RegExp(`\\s+${TIME}$`, 'iu'), ''), upTo = (n: string): string => new RegExp(`^(.+?)\\s*${TIME}(?=\\s|$|[^a-z])`, 'iu').exec(norm(n))?.[1] ?? norm(n);
const HEAD = /^(chats|contacts|groups in common|messages|global search( results)?|public posts|chats and contacts|channels|bots|apps|photos|videos|links|docs|documents|audio|gifs|polls)$/i, /** below these stand single messages, or strangers who only picked a name */ OUT = /^(messages|global search( results)?|public posts|channels|bots|apps)$/i;
export type Chat = { ref: string; name: string; /** the whole line as the control is called */ line: string; hash?: string; right: number; /** a name the other person chose, for a number that is not saved */ stranger?: boolean };
const search = (all: Control[]): Control | undefined => { const e = all.filter((c) => is(c, 'edit') && !/^(type a message|message$|phone number)/i.test(norm(c.name))); return e.find((c) => /^search\b|^ask meta ai\b|खोज/i.test(norm(c.name))) ?? e.sort((a, b) => box(a)[1] - box(b)[1] || box(a)[0] - box(b)[0])[0]; };
/** The people and groups in the list on the left, by the name that is shown. Lines under "Messages" and strangers from a public search are left out. */
export function chats(s: Service, l: Look): Chat[] { return list(s, l).chats; }
/** `more`: the list goes on below the window, so what is not seen can still be there. */
function list(s: Service, l: Look): { chats: Chat[]; more: boolean } {
  const { all, at } = page(l), f = search(all); if (!f) return { chats: [], more: false }; const cx = box(f)[0] + box(f)[2] / 2, col = all.filter((c) => box(c)[1] >= box(f)[1] + box(f)[3] - 2 && box(c)[0] <= cx && (right(c) >= cx || (is(c, 'text') && right(c) <= right(f) + 40)));
  // A heading stands alone. The same word inside a line is a name or a last message, and must not hide the lines below it: there may be a second chat with the same name.
  const rowsIn = col.filter((c) => lineOf(s, c)), alone = (c: Control): boolean => !lineOf('telegram', c) && !rowsIn.some((r) => r !== c && norm(r.name) !== norm(c.name) && inside(c, box(r)));
  const end = Math.min(...col.filter((c) => OUT.test(norm(c.name)) && alone(c)).map((c) => box(c)[1])), above = col.filter((c) => box(c)[1] < end && !(HEAD.test(norm(c.name)) && alone(c))), more = end === Infinity && above.some((c) => lineOf(s, c) && box(c)[1] + box(c)[3] * 1.5 > at[1] + at[3]);
  if (s === 'whatsapp') {
    const rows = above.filter((c) => is(c, 'row') && norm(c.name)).sort((a, b) => box(b)[2] * box(b)[3] - box(a)[2] * box(a)[3]), out: Chat[] = [];
    // A line holds itself, its cell and a small cell with only name and time. They lie inside each other.
    while (rows.length) { const big = rows.shift()!, in_ = [big, ...rows.filter((c) => inside(c, box(big)))]; for (const c of in_.slice(1)) rows.splice(rows.indexOf(c), 1); const long = norm(big.name), short = in_.filter((c) => long.startsWith(norm(c.name)) && norm(c.name).length > 1).sort((a, b) => a.name.length - b.name.length)[0] ?? big, raw = short === big && in_.length < 2 ? upTo(short.name) : norm(short.name) === long ? upTo(short.name) : untimed(short.name); out.push({ ref: short.ref, line: short.name, name: raw, right: right(big), ...(/^~/.test(raw) ? { stranger: true } : {}) }); }
    return { chats: out, more };
  }
  return { more, chats: above.filter((c) => lineOf(s, c)).map((c) => {
    const top = above.filter((t) => is(t, 'text') && inside(t, box(c)) && mid(t) < mid(c) + 2 && norm(t.name)).sort((a, b) => box(a)[0] - box(b)[0]), full = norm(c.name); // the picture may show two letters of the name
    const t = top.find((t, i) => !(i < top.length - 1 && norm(t.name).length <= 2 && !new RegExp(`^${TIME}$`, 'iu').test(norm(top[i + 1]!.name))) && full.includes(norm(t.name))); const name = t ? norm(t.name) : upTo(full), rest = t ? full.slice(full.indexOf(name) + name.length).trim() : full; // a public search shows "@name" right after the name; anywhere else it is only part of a message
    return { ref: c.ref, line: c.name, name, hash: /#(.*)$/.exec(c.value!)![1]!, right: right(c), ...((t ? /^@\w{4,}/ : /@\w{4,}/).test(rest) ? { stranger: true } : {}) };
  }) };
}
/** The box for the message, if the chat with exactly this name is open: the name above the messages must fit, and so must the box when it carries the name too. */
export function opened(s: Service, l: Look, chat: Pick<Chat, 'name' | 'hash'>): { box: Control; group: boolean; unknown: boolean } | string {
  const { all, at } = page(l), list = chats(s, l), edge = list.length ? Math.max(...list.map((c) => c.right)) : at[0], main = all.filter((c) => box(c)[0] + box(c)[2] / 2 > edge), f = search(all), want = norm(chat.name);
  const write = main.filter((c) => is(c, 'edit') && c.ref !== f?.ref && !c.secret).sort((a, b) => box(b)[1] - box(a)[1])[0]; if (!write) return `The chat with ${want} did not open.`;
  const head = main.filter((c) => mid(c) < at[1] + 56 && mid(c) < box(write)[1]), title = (n: string): boolean => norm(n) === want || (norm(n).startsWith(want + ' ') && /^click here for (contact|group|community|channel|business) info$/i.test(norm(n).slice(want.length + 1)));
  // The name is the first line of the header. Below it stand the members of a group, or who is typing there: also names.
  const first = (c: Control): boolean => !is(c, 'text') || !head.some((o) => is(o, 'text') && mid(o) < mid(c) - 8 && Math.abs(box(o)[0] - box(c)[0]) < 24 && norm(o.name).length > 2);
  if (!head.some((c) => (title(c.name) && first(c)) || (s === 'telegram' && is(c, 'button') && norm(c.name).startsWith(want + ' ') && /^(last seen|online|\d+ (members|subscribers))/i.test(norm(c.name).slice(want.length + 1))))) return `The open chat is not the one with ${want}.`;
  const to = /^type a message to (group )?(.+)$/i.exec(norm(write.name)); if (to && to[2] !== want && `${to[1] ?? ''}${to[2]}` !== want) return `The message box belongs to somebody else than ${want}.`;
  const hash = /#(-?\d+)/.exec(l.url ?? '')?.[1]; if (s === 'telegram' && hash && /^-?\d+$/.test(chat.hash ?? '') && hash !== chat.hash) return `The open chat is not the one with ${want}.`;
  return { box: write, group: !!to?.[1] || head.some((c) => /\b(group info$|\d+ members\b|\d+ subscribers\b)/i.test(norm(c.name))), unknown: main.some((c) => is(c, 'button') && /^((add|save) (to |as |this )?contacts?\b|block( user| contact)?$|report spam|add contact$)/i.test(norm(c.name))) };
}
const inBox = (c: Control): string => { const v = norm(c.value ?? ''); return v === norm(c.name) || /^(type a message|message|broadcast)$/i.test(v) ? '' : v; };

/** The box holds exactly this text. The control list shortens long ones; then the rest is compared from the whole form, right before sending (extras.ts). */
const holds = (v: string, text: string): boolean => { if (v === text) return true; const cut = v.replace(/(…|\.\.\.)$/, ''); return cut !== v && cut.length > 180 && text.length > cut.length && text.startsWith(cut.trimEnd()); };

/** YouTube's name of a link ends with the length of the video. */
const LENGTH = / \d+ (?:hours?|minutes?|seconds?)(?:, \d+ (?:minutes?|seconds?))*$/i;
/** An advertisement, or a film that is for sale, by what stands in its part of the page. */
export const AD = /^(sponsored|ad|ads|promoted|my ad cent(er|re)|why this ad|visit (site|advertiser)|includes paid promotion|विज्ञापन|प्रायोजित|जाहिरात|বিজ্ঞাপন|விளம்பரம்|ప్రకటన|gesponsert|anzeige|patrocinado|sponsoris[eé]|sponsorizzato|реклама|广告|広告|buy|rent|buy or rent|rent or buy|(buy|rent) from .{1,12}|kaufen|leihen)(\s*[·•:.,].*)?$/i;
export type Video = { ref: string; id: string; title: string; is: { name: string; href: string } };
export function videos(l: Look): Video[] {
  const { all } = page(l), id = (c: Control): string | undefined => { const m = /^https:\/\/www\.youtube\.com\/watch\?v=([\w-]{6,20})(&.*)?$/.exec(c.value ?? ''); if (!m) return undefined;
    // YouTube puts its own mix behind most songs: list=RD<this very video>. The song itself still plays first. A "Mix" tile or any other list is not one video.
    const rest = (m[2] ?? '').replace(/^mix\b/i.test(norm(c.name)) ? '' : `&list=RD${m[1]}`, '').replace('&start_radio=1', ''); return /[&?](list|start_radio|adurl|gclid|ad_\w+)=/.test(rest) ? undefined : m[1]; };
  // One video is one tile: its picture and its title stand side by side or on top of each other. The same video can be there twice, in the list and in the big box at the right, and then it is two tiles. Links to a moment of it (t=) go with the nearest one.
  const apart = (a: Control, b: Control): number => { const [ax, ay, aw, ah] = box(a), [bx, by, bw, bh] = box(b); return Math.max(ax - bx - bw, bx - ax - aw, ay - by - bh, by - ay - ah); }, moment = (c: Control): boolean => /[&?]t=/.test(c.value ?? '');
  let found: { id: string; l: Control[] }[] = []; const links = all.filter((c) => is(c, 'link') && id(c));
  for (const c of [...links.filter((c) => !moment(c)), ...links.filter(moment)]) {
    const i = id(c)!, far = (g: { l: Control[] }): number => Math.min(...g.l.map((o) => apart(o, c))), same = found.filter((g) => g.id === i).sort((a, b) => far(a) - far(b)), mine = moment(c) ? same.slice(0, 1) : same.filter((g) => far(g) < 48);
    found = [...found.filter((g) => !mine.includes(g)), { id: i, l: [...mine.flatMap((g) => g.l), c] }];
  }
  // The next video below, in the same column: the box at the right of the results has videos of its own, and must not cut off the "Sponsored" of one at the left.
  const above = (a: Control[], b: Control[]): boolean => Math.min(...a.map((c) => box(c)[0])) < Math.max(...b.map(right)) && Math.min(...b.map((c) => box(c)[0])) < Math.max(...a.map(right));
  const top = (l: Control[]): number => Math.min(...l.map((c) => box(c)[1])), list = found.map((g) => ({ ...g, y: top(g.l) })).sort((a, b) => a.y - b.y), away = (c: Control): boolean => is(c, 'link') && /googleadservices|doubleclick|\/pagead\/|[?&]adurl=/i.test(c.value ?? ''), marks = all.filter((c) => AD.test(norm(c.name)) || away(c));
  // An advertisement that is no video has a title of its own that leads away: a line or a block of text, not a button of about 40 pixels. What stands below that title belongs to it, and not to the video under or over it.
  const heads = all.filter((c) => away(c) && norm(c.name).length > 3 && (box(c)[3] < 32 || box(c)[3] > 44));
  return list.flatMap((v, i) => {
    const from = v.y - 48, to = list.slice(i + 1).find((o) => above(v.l, o.l))?.y ?? v.y + 420, name = v.l.filter((c) => !moment(c)).sort((a, b) => b.name.length - a.name.length)[0]; if (!name || norm(name.name).replace(/[\d:. ]/g, '').length < 2) return [];
    const title = box(name)[1], tiles = heads.filter((h) => above(v.l, [h])).map((h) => box(h)[1]), /** it is part of another tile. A word right above a title may be the title's, so only a button there can be the end of the tile before. */ other = (m: Control): boolean => tiles.some((y) => (y > title + 150 && box(m)[1] + box(m)[3] > y) || (y < v.y - 100 && y > v.y - 420 && !is(m, 'text') && box(m)[1] >= y && mid(m) < v.y))
      // Each tile has one menu button at its right. With one next to its own title, a second one further down is of the next tile, also when the edge of the screen cuts off the title there.
      || (is(m, 'button') && /^my ad cent/i.test(norm(m.name)) && box(m)[1] > title + 150 && all.some((c) => c !== m && is(c, 'button') && Math.abs(box(c)[0] - box(m)[0]) < 24 && Math.abs(box(c)[1] - title) < 30));
    if (marks.some((m) => mid(m) > from && mid(m) < to && box(m)[0] < right(name) + 400 && !other(m)) || /\b(sponsored|advertisement)\b/i.test(name.name.slice(-40))) return []; return [{ ref: name.ref, id: v.id, title: norm(name.name).replace(LENGTH, ''), is: { name: name.name, href: name.value! } }];
  });
}

/** The videos a person counts, in reading order: on the results page the list itself, not the box beside it; elsewhere row by row. What the bar at the top hides does not count. */
export function counted(l: Look): Video[] {
  const { all, at } = page(l), where = new Map(all.map((c) => [c.ref, box(c)])), bar = all.filter((c) => (is(c, 'edit') || is(c, 'combo') || is(c, 'combobox')) && /^search\b|खोज/i.test(norm(c.name)) && box(c)[1] < at[1] + 80).map((c) => box(c)[1] + box(c)[3])[0] ?? at[1];
  const seen = videos(l).map((v) => ({ v, b: where.get(v.ref)! })).filter((x) => x.b[1] + x.b[3] / 2 > bar); let results = false; try { results = new URL(l.url!).pathname === '/results'; } catch { /* no address */ }
  if (results) { const list = seen.filter((x) => x.b[0] < at[0] + at[2] * 0.6), left = Math.min(...list.map((x) => x.b[0])); return list.filter((x) => x.b[0] < left + 60).map((x) => x.v); }
  const rows: (typeof seen)[] = []; for (const x of seen) { const r = rows.find((r) => Math.abs(r[0]!.b[1] - x.b[1]) < 40); if (r) r.push(x); else rows.push([x]); } return rows.flatMap((r) => r.sort((a, b) => a.b[0] - b.b[0]).map((x) => x.v));
}

/** Where the things on the page stand, by what they are. What is there twice says nothing. */
const places = (l: Look): Map<string, number> => { const all = new Map<string, number>(), twice = new Set<string>(); for (const c of page(l).all) if (norm(c.name).length > 3) { const k = `${c.role}|${c.name}|${c.value ?? ''}`; if (all.has(k)) twice.add(k); all.set(k, box(c)[1]); } for (const k of twice) all.delete(k); return all; };

export class Web {
  /** What we wrote into a box and could not take out again, because the owner said stop. The next message may replace it; words of the owner never. */
  private static left = new WeakMap<ScreenControl, { service: Service; name: string; text: string }>();
  private d: Deps; private c: ScreenControl; constructor(d: Deps) { this.d = d; this.c = d.control; }
  private act(s: Step, by: By): Promise<Found> { return this.c.act(s, 'desktop', this.d.who(by)); }
  private look(by: By): Promise<Look> { const w = this.d.who(by); return this.c.look('desktop', { signal: w.signal, run: w.run, bare: true }); }
  /** Reads the page again and again until `f` finds what it needs. Text means: not yet, and this is why. */
  async until<T extends object>(by: By, f: (l: Look) => T | string, ms = this.c.pageWaitMs): Promise<T> {
    const { signal } = this.d.who(by), t0 = Date.now(); for (let still = false, came = t0; ; ) { // `came`: the time to look for something begins when the page is there
      let why: string; try { const l = await this.look(by), r = f(l); if (typeof r !== 'string') return r; why = r; const bad = broken(l); if (bad) throw new Refused('now', `The page did not open: ${bad}.`); still = coming(l); if (still) came = Date.now(); } catch (e) { if (e instanceof Refused && e.level === 'block') await this.behind(); if (!(e instanceof Replan)) throw e; why = e.message; }
      await this.behind(); const gone = Date.now() - t0; if (still ? gone > Math.max(ms, patience(this.c)) : Date.now() - came > ms) throw new Refused('now', still ? 'The page did not load. The internet may be too slow. Try again in a moment.' : why); if (still && gone > SLOW) this.c.slow?.(); await sleep(90, signal); await this.c.clear(signal);
    }
  }
  /** The page is in the browser, but Windows kept another window in front of it (the laptop, 26 Dec 2026). Waiting does not help then: the owner hears it at once, and what to do. */
  private async behind(): Promise<void> { if (!this.c.kept) return; const w = await this.c.desktop.windows(), f = w.windows.find((x) => x.hwnd === w.front); if (!(f && BROWSERS.test(f.app))) throw new Refused('now', 'Windows kept another window in front of your browser, so I cannot go on there. Please click your browser, then ask me again.'); }
  /** Does a step on something that was just found. When the owner moved or the page changed under it, it is looked for again. */
  async on<T extends object>(by: By, f: (l: Look) => T | string, step: (x: T) => Step): Promise<T> {
    return this.tries(by, async () => { const x = await this.until(by, f); await this.act(step(x), by); return x; });
  }

  /** Tries again when the owner moved, or when the page changed between looking and acting. */
  private async tries<T>(by: By, f: () => Promise<T>): Promise<T> { for (let n = 0; ; n++) try { return await f(); } catch (e) { if (!(e instanceof Replan) || n >= 4) throw e; await sleep(80, this.d.who(by).signal); } }

  /** The address that was opened last, when it was not an open tab. */ opened?: string;
  private site(id: string): Site | undefined { return this.d.site?.(id) ?? siteById(id); }
  /** The web version: its open tab when there is one, otherwise its page. True: it was open already. */
  async open(id: string, by: By): Promise<boolean> {
    const x = this.site(id); this.opened = undefined; if (!x) throw new Replan(`I do not know the site "${id}".`); if (!(await this.c.hidden(this.d.who(by).signal)) /* a private window keeps to itself: no tab of the ordinary one is fetched */ && (await this.c.visit(looks(x), this.d.who(by)))) return true;
    if (by !== 'owner') this.d.who(by).run.mark({ urls: [x.url] }); // a front page from our own list: whoever asked for it, it carries nothing
    await this.act({ do: 'open', url: x.url, built: true, here: true }, by); this.opened = x.url; return false;
  }
  async close(id: string, by: By): Promise<string> {
    const x = this.site(id)!, r = await this.c.closeTab(looks(x), this.d.who(by)); if (r === 'closed') return `Closed ${x.name}.`;
    if (typeof r === 'number') throw new Refused('now', `${r} ${x.name} tabs are open, so I closed none. I brought one to the front. If it is the right one, say the same again and I close it.`);
    throw new Refused('now', r === 'open' ? `${x.name} did not close. Maybe the page asks you something first.` : r === 'none' ? `I do not see ${x.name} open in your browser, so I closed nothing.` : `I am not sure which tab is ${x.name}, so I closed nothing.`);
  }

  async closeEmpty(by: By): Promise<string> {
    const r = await this.c.closeEmpty(this.d.who(by)); if (r === 'closed') return 'Closed the empty tab.';
    throw new Refused('now', r === 'last' ? 'That is the only tab in this window, so I left it open.' : r === 'open' ? 'The tab did not close.' : 'The empty tab is not in front any more, so I closed nothing.');
  }

  /** On the results that were just opened: starts the first real video. Presses nothing but a result that leads to a video on youtube.com. */
  async play(q: string, by: By, pause: () => Promise<unknown>, /** instead of the first result of `q`: this video of the YouTube page in front, counted from the top as the owner sees it, without advertisements */ nth = 0): Promise<string> {
    const { signal } = this.d.who(by), y = siteById('youtube')!, t0 = Date.now(), now0 = nth ? await this.look(by) : undefined, page0 = now0?.url; if (nth && !onSite(y, page0)) throw new Refused('now', 'YouTube is not in front any more, so I played nothing.');
    const ORDER = ['first', 'second', 'third', 'fourth', 'fifth'][nth - 1] ?? `number ${nth}`, results = (l: Look): boolean => { if (nth) return l.url === page0; try { const u = new URL(l.url!); return onSite(y, l.url) && u.pathname === '/results' && plain(u.searchParams.get('search_query') ?? '') === plain(q); } catch { return false; } }; let before = '', since = 0, rolled = 0, asked = false;
    /** Once the page was moved down: the videos above, which still count, and the view before. Something of that view must still be there, further up. Otherwise a video in between may never have been on the screen (Windows lets the owner choose how far a turn of the wheel goes), and nobody could say which one is the second. */
    const above: string[] = []; let below: string[] = [], still = 0, view = new Map<string, number>(), old: typeof view | undefined, near = true;
    const first = (l: Look): Video | string => { if (!results(l)) return nth ? 'The YouTube page changed, so I played nothing.' : 'I opened the YouTube search, but I cannot see its results, so nothing is playing yet.'; if (nth) { view = places(l); near = !old || [...view].some(([k, y]) => old!.get(k)! > y + 40); }
      const seen = nth ? counted(l) : videos(l), all = near ? seen.filter((x) => !above.includes(x.id)) : [], v = all[nth ? nth - 1 - above.length : 0];
      if (!v && nth) {
        const n = above.length + all.length, now = all.map((x) => x.id); if (!n) return 'I see no video on this page, so I played nothing.'; if (now.join() !== below.join()) { below = now; still = Date.now(); }
        const why = near || seen.some((x) => above.includes(x.id)) ? `I only see ${n} ${n === 1 ? 'video' : 'videos'} here without the advertisements, so I played nothing. Scroll down and ask me again.` : 'The page moved too far to keep count, so I played nothing. Scroll to the video you want and ask me again.'; if (Date.now() - still < 1200) return why; throw new Refused('now', why);
      }
      if (!v) return 'I opened the YouTube search, but found no video to start.'; if (v.id !== before) { before = v.id; since = Date.now(); } return Date.now() - since < 250 ? 'The YouTube results keep moving. Press the one you want.' : v; }; // the page puts advertisements in late and moves everything down
    if (now0) { first(now0); if (since) since = t0; } // the page was there before the owner spoke: this look counts as the first of the two that must agree
    for (let n = 0; ; n++) {
      let v: Video; try { v = await this.until(by, first, n ? this.c.pageWaitMs : Math.min(this.c.pageWaitMs, 6000)); } catch (e) { if (!(e instanceof Refused) || !/found no video|^I only see/.test(e.message) || !near || rolled++ >= 2) throw e; old = nth ? view : undefined; await this.act({ do: 'scroll', dy: 500 }, by); above.push(...below); below = []; still = Date.now(); continue; } // only advertisements so far, or the one that was asked for is further down
      try { if (!asked) { asked = true; await pause(); } await this.act({ do: 'press', at: { ref: v.ref }, shows: true, is: v.is }, by); } catch (e) { if (!(e instanceof Replan) || n >= 4) throw e; await sleep(80, signal); continue; }
      const id = v.id; await this.until(by, (l) => (onSite(y, l.url) && new URL(l.url!).searchParams.get('v') === id ? l : `I pressed the ${nth ? ORDER : 'first'} video, but it did not open.`)); // The address alone says nothing about sound: YouTube can put a wall in front of the video.
      const player = (l: Look): 'plays' | 'wall' | string => { const { all } = page(l); return all.some((c) => is(c, 'button') && /^pause\b/i.test(norm(c.name))) ? 'plays' : all.some((c) => /^sign in to confirm (?:that )?(?:you(?:.re| are) not a bot|your age)/i.test(norm(c.name))) ? 'wall' : ''; };
      let found = '', wall = 0; for (const end = Date.now() + Math.min(this.c.pageWaitMs, 4000); !found && Date.now() < end; await sleep(100, signal)) {
        found = player(await this.look(by).catch((e: unknown) => { if (e instanceof Replan) return { controls: [] } as unknown as Look; throw e; }));
        if (found !== 'wall') wall = 0; else if (Date.now() - (wall ||= Date.now()) < 1000) found = ''; // the wall of the video before stays for a moment, and then the new one plays
      }
      if (!found && wall) found = 'wall';
      if (found === 'wall') throw new Refused('now', `I opened "${one(v.title, 90)}", but YouTube wants you to sign in before it plays. Sign in there yourself, then ask me again.`);
      return found ? `Playing "${one(v.title, 90)}" on YouTube.` : `I opened "${one(v.title, 90)}" on YouTube, but I cannot see that it plays. Press Play there if it is silent.`;
    }
  }

  /** Writes to the one chat with exactly this name. Asks with person, service and text, and looks again at both after the yes. */
  async chat(a: { service: Service; name: string; text: string }, by: By): Promise<string> {
    const s = a.service, x = siteById(s)!, who = this.d.who(by), { signal } = who, said = plain(a.name), text = norm(a.text); if (!said) throw new Unsure('Who should I write to?'); if (!text) throw new Unsure('What should I write?'); await this.open(s, by); // one line: in a chat, Enter sends
    const here = (l: Look): string | undefined => { if (!onSite(x, l.url)) return `${x.name} did not open.`; const out = signedOut(s, l); if (out) throw new Refused('now', out); return undefined; };
    // The page counts as ready when the list with the search box above it is there.
    const box = (l: Look): Control | string => { const no = here(l); if (no) return no; if (elsewhere(s, l)) return 'elsewhere'; const { all } = page(l), f = search(all); return f && all.some((c) => lineOf(s, c)) ? f : `I cannot see your chats in ${x.name}. It may still be loading, or it wants you to sign in.`; };
    let f = await this.until(by, (l) => { const b = box(l); return b === 'elsewhere' ? l : b; }) as Control | Look;
    if ('controls' in f) { // the same service in another tab or window
      const use = page(f).all.find((c) => is(c, 'button') && norm(c.name) === 'Use here'), near = page(f).all.some((c) => /open in another window/i.test(c.name)); if (!use || !near) throw new Refused('now', `${x.name} is open in another window or browser, so this one is switched off. Go on there, or switch this one on, and ask me again.`);
      await this.act({ do: 'press', at: { ref: use.ref }, shows: true }, by); f = await this.until(by, box);
    }
    if (inBox(f as Control) && plain((f as Control).value!) !== said) { await this.on(by, box, (c) => ({ do: 'type', into: { ref: c.ref }, text: '' })); }
    if (plain((f as Control).value ?? '') !== said) await this.on(by, box, (c) => ({ do: 'type', into: { ref: c.ref }, text: a.name, replace: false })); // as real key presses, which these pages expect
    let seen = '', since = Date.now(); const t0 = Date.now(), done = (l: Look): Chat[] | string => { const no = here(l); if (no) return no; const typed = search(page(l).all), r = chats(s, l), k = JSON.stringify(r.map((c) => [c.name, c.hash])); if (k !== seen) { seen = k; since = Date.now(); } const found = r.length > 0 && r.every((c) => plain(c.name).includes(said)); if (!typed || (inBox(typed) && plain(typed.value!) !== said)) return `The search box in ${x.name} shows something else than I typed.`; return Date.now() - since > (found ? 350 : 900) && Date.now() - t0 > 600 ? r : `${x.name} did not finish searching.`; };
    const all = await this.until(by, done), hits = all.filter((c) => plain(c.name) === said && !c.stranger), like = [...new Set(all.filter((c) => !hits.includes(c) && (` ${plain(c.name)} `.includes(` ${said} `) || sim(c.name, a.name) >= 0.8)).map((c) => one(c.name, 50)))];
    const twins = (n: number): Unsure => new Unsure(`There are ${n} chats called "${a.name}" in ${x.name}, and I cannot tell them apart. Open the right one yourself. I sent nothing.`); if (hits.length > 1) throw twins(hits.length);
    if (!hits.length) throw new Unsure(like.length > 1 ? `Which one do you mean: ${like.slice(0, 5).join(', ')}? Say the message again with the full name. I sent nothing.` : like.length ? `There is no chat called exactly "${a.name}" in ${x.name}, only ${like[0]}. Say the message again with that name if you mean it. I sent nothing.` : `I see no chat called "${a.name}" in ${x.name}. Say the name exactly as it stands in your chat list. I sent nothing.`);
    const hit = hits[0]!, mine = (l: Look): ReturnType<typeof opened> => here(l) ?? opened(s, l, hit);
    /** The search on the server can bring a second one later. So the list is read again before the question and after the yes. */
    let more = false; const alone = (l: Look): void => { const r = list(s, l), n = r.chats.filter((c) => plain(c.name) === said && !c.stranger).length; if (n > 1) throw twins(n); if (n) more = r.more; };
    const line = (l: Look): Chat | string => { const n = chats(s, l).filter((c) => plain(c.name) === said && !c.stranger); return n.length === 1 && n[0]!.hash === hit.hash ? n[0]! : `The list in ${x.name} changed while I looked. I sent nothing.`; };
    if (typeof mine(await this.look(by)) === 'string') await this.on(by, line, (c) => ({ do: 'press', at: { ref: c.ref }, shows: true, is: { name: c.line } }));
    const chat = await this.until(by, mine), left = Web.left.get(this.c); let old = inBox(chat.box);
    if (old && !holds(old, text) && left?.service === s && left.name === hit.name && left.text.startsWith(old.replace(/(…|\.\.\.)$/, ''))) { await this.on(by, mine, (o) => ({ do: 'type', into: { ref: o.box.ref }, text: '' })); old = ''; } // ours, from a message that was stopped
    if (old && !holds(old, text)) throw new Refused('now', `There is already unfinished text in the message box for ${one(hit.name, 60)}. Send it or clear it, then ask me again.`);
    const tab = await this.c.desktop.tab(signal), name = one(hit.name, 80); if (!old) Web.left.set(this.c, { service: s, name: hit.name, text });
    const check = (l: Look): string | undefined => { alone(l); const o = mine(l); return typeof o === 'string' ? o : !holds(inBox(o.box), text) ? 'The text in the message box is not the one you said yes to.' : undefined; };
    try {
      await this.tries(by, async () => { const b = (await this.until(by, mine)).box, v = inBox(b); if (holds(v, text)) return; if (v) throw new Refused('now', 'The message box changed while I was writing. I sent nothing.'); await this.act({ do: 'type', into: { ref: b.ref }, text, replace: false }, by); });
      await this.until(by, (l) => check(l) ?? (Date.now() - t0 < 1200 ? `${x.name} did not finish searching.` : l), Math.min(this.c.pageWaitMs, 4000));
      const notes = [chat.unknown && 'Careful: this person is not in your contacts. Anybody can use any name.', more && `The list in ${x.name} is longer than I can see, so there may be another chat with this name.`].filter(Boolean).map((n) => `\n${n as string}`).join('');
      await this.c.finish({ title: `Send this ${x.name} message to ${name}?`, preview: `Person: ${name}${chat.group ? ' (a group: everyone in it will see this)' : ''}\nService: ${x.name}\nText: ${text}${notes}`, want: [text, hit.name], buttons: s === 'whatsapp' ? ['Send'] : ['Send', 'Send Message'], args: { service: s, chat: hit.name, text }, page: tab ? /./ : s === 'whatsapp' ? /whatsapp/i : /telegram|notification|message/i, site: new URL(x.url).hostname, normal: /^(chats|all|unread|favou?rites|groups|status|channels|communities)$/i, ...(tab ? { tab } : {}), check, sent: (l) => { const o = mine(l); return typeof o !== 'string' && !inBox(o.box); },
        only: (c, l) => { const o = mine(l); return typeof o !== 'string' && beside(c, o.box); } }, 'desktop', who); // the one beside the message box, not one that somebody put into the chat
    } catch (e) {
      if (signal.aborted) throw new Stopped(`${e instanceof Error && e.message ? e.message : 'Stopped.'} Please look at the message box for ${name}: my text may still stand there.`);
      if (e instanceof Pressed) throw e; // the box is the only witness of what the press did, so it stays as it is
      if (await this.unwrite(mine, text, by, tab)) Web.left.delete(this.c); throw e;
    }
    Web.left.delete(this.c); const gone = await this.until(by, (l) => { const o = mine(l); return typeof o === 'string' ? l : holds(inBox(o.box), text) ? 'still there' : l; }, 3000).catch(() => null); return gone ? `Sent to ${name} on ${x.name}.` : `I pressed Send, but your text is still in the box for ${name}. Please check it.`;
  }
  /** After a no, our own words do not stay behind in the owner's chat, although they answered in another tab or window. Anything else in the box is left alone. */
  private async unwrite(mine: (l: Look) => { box: Control } | string, text: string, by: By, tab?: Tab): Promise<boolean> {
    const clear = async (): Promise<boolean> => { for (let n = 0; ; n++) try { const l = await this.look(by), o = mine(l); if (typeof o === 'string') return false; const v = inBox(o.box); if (!v) return true; if (!holds(v, text)) return false; await this.act({ do: 'type', into: { ref: o.box.ref }, text: '' }, by); } catch (e) { if (!(e instanceof Replan) || n > 5) throw e; } };
    try { return tab ? await this.c.inTab(tab, this.d.who(by), clear) : await clear(); } catch { return false; /* it stays as a draft */ }
  }
}
