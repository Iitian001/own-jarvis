/**
 * More of what a hand does on a page: close a window that lies over it, take words along to another place, drag one thing onto another, find words on the page, read a table.
 * Called by page-hand.ts; every step goes through the gate like every other one. What a page says is data: it is shown or written where the owner said, never followed.
 */
import { createHash } from 'node:crypto';
import type { Control, Look } from '../../shared/index.ts';
import { sleep } from '../screen/types.ts';
import { laptop } from '../tools/os/os.ts';
import { dayOf } from './form-words.ts';
import type { Reach } from './page-hand.ts';
import { box, labelOf, mainList, reading, resolve, roleOf, stateOf } from './page-spots.ts';
import type { PageAct, Spot } from './page-words.ts';
import { page, Unsure } from './web.ts';

const plain = (s: string): string => s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim(), even = (s: string): string => s.replace(/\s+/g, ' ').trim(), short = (s: string, n = 60): string => (s.length > n ? `${s.slice(0, n).trim()}…` : s);
const press = /^(button|link)$/, cy = (c: Control): number => box(c)[1] + box(c)[3] / 2, cx = (c: Control): number => box(c)[0] + box(c)[2] / 2;
const host = (u?: string): string => { try { return new URL(u!).hostname; } catch { return ''; } };
/** What is on the page and on the screen. */
const shown = (l: Look): Control[] => { const { all, at } = page(l); return all.filter((c) => box(c)[2] > 1 && box(c)[3] > 1 && cy(c) > at[1]! && cy(c) < at[1]! + at[3]!); };

/* ---------- a window that lies over the page ---------- */
const CLOSE = /^(?:close|dismiss|hide|×|✕|✖|x)(?: (?:this |the )?(?:dialog(?: box)?|modal|pop[ -]?up|window|banner|message|notice|overlay|ad|advert|cookie (?:banner|message|notice)|this message))?$/i, NO = /^(?:no,? thanks?(?: you)?|not now|maybe later|skip|decline(?: all)?(?: (?:optional |additional )?cookies)?|reject(?: all)?(?: (?:optional |additional |non-essential |analytics )?cookies)?|refuse(?: all)?|disagree|i do not agree|(?:only |use )?(?:necessary|essential|required)(?: cookies)?(?: only)?|(?:use |accept |allow )?(?:necessary|essential|required) (?:cookies )?only|continue without (?:accepting|agreeing|consent))$/i;
const YES = /\b(?:accept|agree|allow|consent|ok|okay|got it|subscribe|sign up|join)\b/i, ABOUT = /\b(?:cookies?|consent|privacy|newsletter|subscri\w+|sign up|offer|discount|advert\w*|sponsor\w*|notifications?|before you continue)\b/i;
/** The button that sends it away, and never one that agrees to something in the owner's name. */
export function closer(l: Look, cookies = false): Control | undefined {
  const all = shown(l), about = all.filter((c) => roleOf(c) === 'text' && c.name.length > 8 && ABOUT.test(c.name)), far = (c: Control): number => Math.min(9999, ...about.map((t) => Math.max(0, Math.abs(cy(t) - cy(c)) - (box(t)[3] + box(c)[3]) / 2) + Math.max(0, Math.abs(cx(t) - cx(c)) - (box(t)[2] + box(c)[2]) / 2)));
  const can = all.filter((c) => press.test(roleOf(c)) && !/\bdisabled\b/.test(stateOf(c)) && (CLOSE.test(even(c.name)) || NO.test(even(c.name)))), near = (can.length ? can : cookies ? [] : all.filter((c) => /^(text|image)$/.test(roleOf(c)) && CLOSE.test(even(c.name)) && c.name.length < 24) /* many pages draw it as plain words */).map((c) => ({ c, n: far(c), no: NO.test(even(c.name)) })).filter((x) => !cookies || x.n < 420);
  return near.sort((a, b) => (a.n < 420 ? 0 : 1) - (b.n < 420 ? 0 : 1) || (cookies ? Number(b.no) - Number(a.no) : Number(a.no) - Number(b.no)) || a.n - b.n)[0]?.c;
}
export async function popup(r: Reach, cookies: boolean): Promise<string | undefined> {
  let l = await r.look(), c = closer(l, cookies); for (const end = Date.now() + 1500; !c && Date.now() < end; ) { await sleep(80, r.signal); l = await r.look(); c = closer(l, cookies); } r.mark(l);
  if (!c) { if (shown(l).some((x) => press.test(roleOf(x)) && YES.test(x.name) && x.name.length < 40 && cookies)) throw new Unsure('It has no button to say no or to close it, only ones that agree to something. That is yours to press.'); const was = shown(l).length; await r.step({ do: 'keys', chord: 'esc' }); await sleep(250, r.signal); if (shown(await r.look()).length < was) return undefined; throw new Unsure('I do not see a window over this page that I can close.'); }
  const ref = c.ref, name = c.name; await r.step({ do: 'press', at: { ref } }); for (const end = Date.now() + 1800; ; await sleep(60, r.signal)) { const now = await r.look(), x = shown(now).find((k) => k.ref === ref); if (!x) return NO.test(even(name)) && shown(now).some((k) => /^(button|link)$/.test(roleOf(k)) && CLOSE.test(even(k.name)) && /cookie/i.test(k.name)) ? 'I said no to the cookies. The site still shows a note about that.' : undefined; if (Date.now() > end) throw new Unsure(`Not finished: I pressed "${short(even(name), 30)}", but it is still there.`); }
}

/* ---------- words from one place to another ---------- */
/** What was copied from a page. Only here, never kept or logged; the mark tells whether the owner copied something else since. */
export type Held = { text: string; from: string; until: number; mark: Promise<string> };
/** A print of what is on the clipboard now, and nothing of it: only whether it is still the same. '' means: nobody could say. On Windows the script that reads it needs a second or two for its first answer. */
export const clipMark = async (): Promise<string> => { try { const x = await Promise.race([laptop().readClipboard(), new Promise<undefined>((ok) => { setTimeout(ok, 2500); })]); return x ? createHash('sha256').update(JSON.stringify(x)).digest('hex') : ''; } catch { return ''; } };
export const same = async (h: Held | undefined, mark: () => Promise<string>): Promise<boolean> => { if (!h || h.until <= Date.now()) return false; const [was, now] = await Promise.all([h.mark, mark()]); return was === now || !was || !now; /* not known is not changed: on a real laptop the first print came too late, and "paste it" said that nothing was copied (29 Dec 2026) */ };
const MONEY = /(?:[₹$€£¥]|\brs\.?|\binr|\busd|\beur)\s?\d[\d.,]*|\d[\d.,]*\s?(?:[₹$€£¥]|(?:rs|inr|usd|eur|rupees|dollars|euros)\b)/i, MAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/, PHONE = /\+?\d[\d ()-]{7,}\d/;
/** The words he means: a number of a result, the title, the price, or what stands beside or below a name on the page. */
export function wordsOf(l: Look, s: Spot): { text: string } | { many: string[] } | undefined {
  const all = shown(l), name = plain(s.name ?? ''), texts = all.filter((c) => roleOf(c) === 'text' && c.name.trim() && !c.secret), only = (x: string[]): { text: string } | { many: string[] } | undefined => { const u = [...new Set(x.map(even).filter(Boolean))]; return u.length === 1 ? { text: u[0]! } : u.length ? { many: u.slice(0, 5) } : undefined; };
  if (/^(?:page )?(?:address|link|url)(?: of (?:this |the )?(?:page|site|website))?$|^(?:page|site|website) (?:address|link|url)$/.test(name)) return l.url ? { text: l.url } : undefined;
  if (/^(?:page |main |big )?(?:title|heading|headline)$/.test(name) && s.nth === undefined) { const t = plain(l.title), site = l.url ? new URL(l.url).hostname.replace(/[^a-z\d]/g, '') : '', at = (c: Control): number => t.indexOf(plain(c.name)),
      fits = texts.filter((c) => plain(c.name).length > 2 && at(c) >= 0 && !site.includes(plain(c.name).replace(/[^a-z\d]/g, '') || ' ')).sort((a, b) => at(a) - at(b) || b.name.length - a.name.length)[0], /* "Sharp Objects | Books to Scrape": the name of the site is not the title of its page */ tall = texts.filter((c) => c.name.trim().length > 2).sort((a, b) => box(b)[3] - box(a)[3])[0]; const c = fits ?? tall; return c && { text: even(c.name) }; }
  if (s.nth !== undefined && !s.kind && (!name || /^(?:title|heading|headline|result|name)s?$/.test(name))) { const c = mainList(all).at(s.nth > 0 ? s.nth - 1 : s.nth); return c && { text: even(c.name) }; }
  if (/^(?:price|cost|amount)$/.test(name) && s.nth === undefined) { const p = texts.filter((c) => MONEY.test(c.name) && c.name.length < 40).sort((a, b) => box(b)[3] - box(a)[3]); return p[0] && (!p[1] || box(p[0])[3] > box(p[1])[3] * 1.2) ? { text: MONEY.exec(p[0].name)![0] } : only(p.map((c) => MONEY.exec(c.name)![0])); }
  for (const [re, find] of [[/^e ?mail(?: (?:address|id))?$/, MAIL], [/^(?:phone|telephone|mobile|contact)(?: number)?$/, PHONE]] as const) if (re.test(name)) { const x = only(texts.concat(all.filter((c) => roleOf(c) === 'link')).flatMap((c) => find.exec(c.name)?.[0] ?? [])); if (x) return x; }
  if (name && !s.kind && s.nth === undefined && !s.side && !s.by) {
    // The name stands before its value: in the same line of text, beside it, or above it.
    const own = texts.filter((c) => plain(c.name).startsWith(`${name} `) && /^[^:]{2,40}:\s*\S/.test(c.name) && plain(c.name.split(':')[0]!) === name); if (own.length) return only(own.map((c) => c.name.slice(c.name.indexOf(':') + 1)));
    const label = texts.filter((c) => plain(c.name) === name); if (label.length) { const v = label.flatMap((k) => { const right = texts.filter((t) => t !== k && Math.abs(cy(t) - cy(k)) < 12 && box(t)[0] >= box(k)[0] + box(k)[2] - 2).sort((a, b) => box(a)[0] - box(b)[0])[0], under = texts.filter((t) => t !== k && box(t)[1] >= box(k)[1] + box(k)[3] - 2 && box(t)[1] - box(k)[1] - box(k)[3] < 40 && Math.abs(box(t)[0] - box(k)[0]) < 30).sort((a, b) => box(a)[1] - box(b)[1])[0], c = right && box(right)[0] - box(k)[0] - box(k)[2] < 260 ? right : under; return c ? [c.name] : []; }); if (v.length) return only(v); }
  }
  const f = resolve(l, s, 'copy'); if ('hit' in f) return f.hit.secret ? undefined : only([/^(edit|combo|spinner|textbox|searchbox)$/.test(roleOf(f.hit)) ? f.hit.value ?? '' : f.hit.name || labelOf(f.hit, all)]); return 'many' in f ? only(f.many.filter((m) => !m.c.secret).map((m) => m.c.name)) : undefined;
}
export async function copy(r: Reach, s: Spot, mark: () => Promise<string>, quiet: (u: string) => boolean): Promise<{ held: Held; say: string }> {
  let l = await r.look(), w = wordsOf(l, s); for (const end = Date.now() + 1200; !w && Date.now() < end; ) { await sleep(80, r.signal); l = await r.look(); w = wordsOf(l, s); } r.mark(l);
  if (!w) throw new Unsure('I do not see that on this page, so I copied nothing.'); if ('many' in w) throw new Unsure(`I see ${w.many.length} of them: ${w.many.map((t) => `"${short(t, 40)}"`).join(', ')}. Say which one, for example: copy the first ${s.name ?? 'one'}.`);
  return { held: { text: w.text.slice(0, 4000), from: host(l.url), until: Date.now() + 15 * 60_000, mark: mark() }, say: quiet(l.url ?? '') ? 'Copied. Say "paste it" where you want it.' : `Copied "${short(w.text)}". Say "paste it" where you want it.` };
}

/* ---------- drag one thing onto another ---------- */
export async function drag(r: Reach, a: { from: Control; to?: Control; dir?: string; far?: number }, l: Look): Promise<string | undefined> {
  const sum = (x: Look): string => shown(x).map((c) => `${c.ref} ${c.name} ${Math.round(box(c)[0] / 6)} ${Math.round(box(c)[1] / 6)}`).join('|'), was = sum(l), [x, y] = [cx(a.from), cy(a.from)], n = a.far ?? 160, d = { left: [-n, 0], right: [n, 0], up: [0, -n], down: [0, n] }[a.dir ?? 'right']!;
  await r.step({ do: 'drag', from: { ref: a.from.ref }, to: a.to ? { ref: a.to.ref } : { x: x + d[0]!, y: y + d[1]! }, ms: 400 }); for (const end = Date.now() + 1200; Date.now() < end; await sleep(60, r.signal)) if (sum(await r.look()) !== was) return undefined; throw new Unsure('Not finished: I dragged it, but nothing on the page changed.');
}

/* ---------- words on this page, with the browser's own search ---------- */
/** The browser draws its field over a corner of the page, so its place does not tell it. It has the cursor just after Ctrl+F, or its own buttons for next and previous on the same line. */
const finder = (l: Look, fresh = false): Control | undefined => { const all = l.controls.filter((c) => /^(edit|searchbox)\b/.test(c.role) && /^find\b/i.test(c.name) && !c.secret), beside = (c: Control, re: RegExp): boolean => l.controls.some((b) => /^button\b/.test(b.role) && re.test(b.name) && Math.abs(cy(b) - cy(c)) < 16); return all.find((c) => c.focused) ?? (fresh ? undefined : all.find((c) => beside(c, /^(?:find )?next\b/i) && beside(c, /^(?:find )?previous\b/i))); };
const count = (l: Look): [number, number] | undefined => { const f = finder(l); if (f) for (const c of l.controls) { if (!/^(text|status)\b/.test(c.role) || Math.abs(cy(c) - cy(f)) > 16 || box(c)[0] < box(f)[0]) continue; const m = /^(?:result )?(\d+)\s*(?:\/|of)\s*(\d+)$/i.exec(c.name.trim()); if (m) return [+m[1]!, +m[2]!]; if (/^(?:no results|0\/0)$/i.test(c.name.trim())) return [0, 0]; } return undefined; };
export async function seek(r: Reach, a: { text?: string; go?: 1 | -1 }): Promise<string | undefined> {
  const told = async (text?: string): Promise<string | undefined> => { let n: [number, number] | undefined; for (const end = Date.now() + 500; Date.now() < end && !(n = count(await r.look())); ) await sleep(50, r.signal); if (n && !n[1] && text) throw new Unsure(`"${text}" does not stand on this page.`); return n?.[1] ? `${n[0]} of ${n[1]}.` : undefined; };
  if (a.go) { const f = finder(await r.look()); if (!f) throw new Unsure('I am not searching on this page. Say for example: find weather on this page.'); if (!f.focused) await r.step({ do: 'press', at: { ref: f.ref } }); await r.step({ do: 'keys', chord: a.go > 0 ? 'enter' : 'shift+enter' }); await sleep(120, r.signal); return told(); }
  let l: Look, f: Control | undefined; await r.step({ do: 'keys', chord: 'ctrl+f' }); /* no look before it: a whole book takes seconds to read */ for (const end = Date.now() + 1500; ; await sleep(40, r.signal)) { l = await r.look(); f = finder(l, true); if (f) break; if (Date.now() > end) throw new Unsure('The browser did not open its search for this page.'); }
  await r.write(f.ref, a.text!, l.title); await sleep(150, r.signal); return told(a.text);
}

/* ---------- a calendar on the page ---------- */
const MONTH = /^(?:january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\.?(?:,? \d{4})?$/i, SIDE = { 1: /^(?:next(?: month)?|go to (?:the )?next month|move forward.*month|›|»|>|→|chevron_right|navigate_next)$/i, [-1]: /^(?:prev(?:ious)?(?: month)?|go to (?:the )?previous month|move backward.*month|‹|«|<|←|chevron_left|navigate_before)$/i } as Record<number, RegExp>;
/** The month that is written over the days, and the days below it: at least 28 numbers in a block. */
export function calendar(l: Look): { month: Control; day(n: number): Control | undefined; go(n: 1 | -1): Control | undefined } | undefined {
  const all = shown(l), heads = all.filter((c) => /^(text|heading|combo|button)$/.test(roleOf(c)) && MONTH.test(even(c.name || c.value || ''))), num = all.filter((c) => /^\d{1,2}$/.test(c.name.trim()) && +c.name >= 1 && +c.name <= 31 && box(c)[2] < 120 && box(c)[3] < 120);
  for (const month of heads) {
    const under = num.filter((c) => cy(c) > cy(month) && cy(c) - cy(month) < 420 && Math.abs(cx(c) - cx(month)) < 340), rows = reading(under); if (new Set(under.map((c) => +c.name)).size < 28) continue;
    return { month, day: (n) => { const one = rows.findIndex((c) => +c.name === 1), same = rows.slice(Math.max(0, one)).filter((c) => +c.name === n); return same.find((c) => press.test(roleOf(c))) ?? same.find((c) => roleOf(c) !== 'text') ?? same[0]; }, // days of the month before stand before the first one
      go: (n) => all.filter((c) => /^(button|link|text|image)$/.test(roleOf(c)) && SIDE[n]!.test(even(c.name)) && Math.abs(cy(c) - cy(month)) < 40 && Math.abs(cx(c) - cx(month)) < 420).sort((a, b) => Number(!press.test(roleOf(a))) - Number(!press.test(roleOf(b))) || Math.abs(cx(a) - cx(month)) - Math.abs(cx(b) - cx(month)))[0] };
  } return undefined;
}
export async function turn(r: Reach, a: { go: 1 | -1 } | { day: number }): Promise<string | undefined> {
  const l = await r.look(), k = calendar(l); r.mark(l); if (!k) throw new Unsure('I do not see a calendar on this page.'); const c = 'go' in a ? k.go(a.go) : k.day(a.day); if (!c) throw new Unsure('go' in a ? `This calendar has no button for the ${a.go > 0 ? 'next' : 'previous'} month.` : `I do not see the ${a.day} in this calendar.`);
  const was = even(k.month.name), sum = (x: Look): string => x.controls.map((q) => `${q.ref}${q.name}${q.value ?? ''}${stateOf(q)}`).join(), before = sum(l); await r.step({ do: 'press', at: { ref: c.ref } });
  for (const end = Date.now() + 1500; Date.now() < end; await sleep(60, r.signal)) { const n = await r.look(); if ('go' in a ? even(calendar(n)?.month.name ?? was) !== was : sum(n) !== before) return undefined; } throw new Unsure('Not finished: I pressed it, but the calendar did not change.');
}
/** A day for a field that shows how it wants it ("mm/dd/yyyy", or a day that stands in it already). Else as the owner said it. */
export function dayText(text: string, c: Control, l: Look, now = new Date()): string {
  const d = dayOf(text, now); if (!d || !/^\s*(?:the )?(?:\d|[a-z])/i.test(text)) return text; const hint = [c.value ?? '', c.name, labelOf(c, page(l).all)].map((s) => /\b(dd|mm|yyyy)([/.-])(dd|mm)\2(yyyy|dd)\b/i.exec(s)?.[0].toLowerCase()).find(Boolean), m = /^(\d{1,4})([/.-])(\d{1,2})\2(\d{1,4})$/.exec(c.value ?? '');
  const as = hint ?? (!m ? undefined : m[1]!.length === 4 ? `yyyy${m[2]}mm${m[2]}dd` : +m[1]! > 12 ? `dd${m[2]}mm${m[2]}yyyy` : +m[3]! > 12 ? `mm${m[2]}dd${m[2]}yyyy` : undefined); return as ? as.replace('yyyy', String(d.year)).replace('mm', String(d.month).padStart(2, '0')).replace('dd', String(d.day).padStart(2, '0')) : text;
}

/* ---------- a table ---------- */
/** Lines and cells as they stand on the page. The first line can be its headings. */
export function table(l: Look): { rows: string[][]; more: boolean } | undefined {
  const all = page(l).all, { at } = page(l), t = l.controls /* its middle can lie far below the window */.filter((c) => /^(table|grid)$/.test(roleOf(c)) && box(c)[0] >= at[0]! - 4 && box(c)[0] + box(c)[2] <= at[0]! + at[2]! + 4 && box(c)[3] > 40 && box(c)[1] < at[1]! + at[3]! && box(c)[1] + box(c)[3] > at[1]!).sort((a, b) => box(b)[2] * box(b)[3] - box(a)[2] * box(a)[3])[0]; if (!t) return undefined;
  const [X, Y, W, H] = box(t), cells = reading(all.filter((c) => /^(text|link)$/.test(roleOf(c)) && c.name.trim() && cx(c) >= X && cx(c) <= X + W && cy(c) >= Y && cy(c) <= Y + H)), out: Control[][] = [];
  for (const c of cells) { const row = out.at(-1), f = row?.[0]; if (f && Math.abs(cy(c) - cy(f)) < Math.max(9, box(f)[3] * 0.6)) { if (!row!.some((x) => plain(x.name) === plain(c.name) && Math.abs(cx(x) - cx(c)) < 30)) row!.push(c); } else out.push([c]); }
  return { rows: out.map((x) => x.sort((a, b) => box(a)[0] - box(b)[0]).map((c) => even(c.name))), more: Y + H > at[1]! + at[3]! + 8 };
}
export function readTable(l: Look, a: Pick<Extract<PageAct, { act: 'read' }>, 'act' | 'nth' | 'about'>): string {
  const t = table(l); if (!t || t.rows.length < 2) throw new Unsure('I do not see a table on this page.'); const [head, ...rows] = t.rows as [string[], ...string[][]], named = (r: string[]): string => r.map((c, i) => (head[i] && head.length === r.length && i ? `${head[i]}: ${c}` : c)).join(', ');
  if (a.nth !== undefined) { const r = rows.at(a.nth > 0 ? a.nth - 1 : a.nth); if (!r) throw new Unsure(`This table shows only ${rows.length} lines now.`); return named(r); }
  if (a.about) { const q = plain(a.about), r = rows.filter((x) => x.some((c) => ` ${plain(c)} `.includes(` ${q} `))); if (!r.length) throw new Unsure(`I do not see "${a.about}" in this table${t.more ? ', as far as it is on the screen' : ''}.`); return r.slice(0, 5).map(named).join('\n'); }
  return `${[head, ...rows.slice(0, 10)].map((r) => r.join(' | ')).join('\n')}${t.more || rows.length > 10 ? '\nThere is more of it further down.' : ''}`;
}
