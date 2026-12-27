/**
 * A whole form in one sentence: "name Sam Example, city Pune, guests 4, country India, double room, tick breakfast and airport pickup, message we arrive late".
 * What a form asks for stands on the page, so the sentence is cut at the names of its fields, on one look at it. The page only says where to cut; every word that is written is the owner's.
 */
import type { Control, Look } from '../../shared/index.ts';
import { box, labelOf, roleOf } from './page-spots.ts';
import { page } from './web.ts';

export type Item = { c: Control; text: string } & ({ how: 'write' | 'choose' | 'slide' } | { how: 'tick'; on: boolean } | { how: 'date'; parts: { day?: Control; month?: Control; year?: Control } });
const plain = (s: string): string => s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim(), few = (s: string): string => s.replace(/(?<=\p{L}{3})s\b/gu, '');
const WRITE = /^(edit|textbox|searchbox|spinner)$/, PIECE = /^(day|month|year)\b/i, LONG = /\b(message|comments?|notes?|feedback|requests?|description|remarks?)\b/;
const MONTHS = 'jan feb mar apr may jun jul aug sep oct nov dec'.split(' ');
/** "14 March", "March 14th, 2027", "2027-03-14". Without a year the next such day is meant. */
export function dayOf(s: string, now = new Date()): { day: number; month: number; year: number } | undefined {
  const t = plain(s).replace(/\b(\d{1,2})(?:st|nd|rd|th)\b/g, '$1').replace(/\b(?:the|of)\b/g, '').replace(/\s+/g, ' ').trim(), iso = /^(\d{4}) (\d{1,2}) (\d{1,2})$/.exec(t), a = /^(\d{1,2}) ([a-z]{3,9})(?: (\d{4}))?$/.exec(t), b = /^([a-z]{3,9}) (\d{1,2})(?: (\d{4}))?$/.exec(t);
  const word = a?.[2] ?? b?.[1], month = iso ? +iso[2]! : word ? MONTHS.indexOf(word.slice(0, 3)) + 1 : 0, day = iso ? +iso[3]! : +(a?.[1] ?? b?.[2] ?? 0); let year = iso ? +iso[1]! : +(a?.[3] ?? b?.[3] ?? 0);
  if (!month || !day || month > 12) return undefined; if (!year) year = now.getFullYear() + (new Date(now.getFullYear(), month - 1, day + 1) < now ? 1 : 0); const d = new Date(year, month - 1, day); return d.getMonth() === month - 1 && d.getDate() === day ? { day, month, year } : undefined;
}

type Slot = { c: Control; name: string; how: Item['how']; parts?: { day?: Control; month?: Control; year?: Control } };
/** Everything on the page that a form asks, with the name a person reads at it. */
function slots(l: Look): Slot[] {
  const { all, at } = page(l), out: Slot[] = [], dates: Slot[] = [], beside = (a: Control, b: Control): boolean => Math.abs(box(a)[1] - box(b)[1]) < 12 && Math.abs(box(a)[0] - box(b)[0]) < 260;
  for (const c of l.controls) {
    const r = roleOf(c); if (c.secret || !c.box || (c.box[1] < at[1]! && box(c)[1] < at[1]!) || !(WRITE.test(r) || /^(combo|slider|checkbox|radio)$/.test(r))) continue; const name = plain(c.name.trim() || labelOf(c, all)); if (!name || box(c)[2] <= 1) continue;
    if (r === 'spinner' && PIECE.test(c.name.trim())) { // the parts stand side by side, in the order of the country; the label belongs to the first of them
      const k = PIECE.exec(c.name.trim())![1]!.toLowerCase() as 'day', of = plain(c.name.trim().replace(PIECE, '')); const own = !/^(?:day|month|year)?$/.test(of); let d = dates.find((x) => !x.parts![k] && (own ? x.name === of : Object.values(x.parts!).some((y) => beside(y, c)))); if (!d) { d = { c, name: (own ? of : plain(labelOf(c, all))) || 'date', how: 'date', parts: {} }; dates.push(d); out.push(d); } d.parts![k] = c; continue; }
    out.push({ c, name, how: r === 'combo' && !/edit/.test(c.role) ? 'choose' : r === 'slider' ? 'slide' : /^(checkbox|radio)$/.test(r) ? 'tick' : 'write' });
  } return out.filter((s) => !(s.how === 'write' && dates.some((d) => d.name === s.name))); // the date itself, around its three parts
}
/** The field these words call, when only one fits. `exact`: the very name, for words with nothing before them that ends the one before. */
function called(words: string, list: Slot[], exact = false): Slot | undefined {
  const q = few(plain(words)); if (!q || q.length < 3) return undefined; const same = list.filter((s) => few(s.name) === q); if (same.length === 1) return same[0]; if (same.length || exact) return undefined;
  const w = q.split(' '), part = list.filter((s) => { const n = few(s.name).split(' '); return n.length < 9 && w.every((x) => n.includes(x)); }); return part.length === 1 ? part[0] : undefined;
}
const VERB = /^(?:(?:the|my|and|aur|set|put|choose|select|pick|write|enter|with|for|its|a|an|in) )+/i, TICK = /^(?:(?:please )?(?:tick|check|add|with|include|also)|no|without|untick|uncheck|do not tick|dont tick|don't tick)\s+/i, OFF = /^(?:no|without|untick|uncheck|do not tick|dont tick|don't tick)\b/i, IS = /^\s*(?:(?:is|are|as|to|at|on|should be|ko|me|mein)\b|[:=])*\s*/i;
/** What is written where. Words that belong to no field stay with the field before them, so nothing the owner said is lost. */
export function cutForm(raw: string, l: Look): { items: Item[]; /** what the page has no place for */ lost: string[] } {
  const list = slots(l), out: { s: Slot; from: number; text: string; on?: boolean }[] = [], lone: { s: Slot; on: boolean }[] = []; const lost: string[] = []; if (!list.length) return { items: [], lost };
  raw = raw.replace(/(?<=^|[\s,;.])(\p{L}+)-(?=\p{L})/gu, (all: string, w: string) => (list.some((s) => few(s.name) === few(plain(w))) ? `${w} ` : all)); // the ear joins "city, Delhi" to "city-Delhi"
  // "Citymumbai": it joins the name of a field to what follows. Only at the start of a part, and only when that name is said nowhere else.
  raw = raw.replace(/(?<=^|[,;.]\s*)(\p{L}{7,})(?=[\s,;.]|$)/gu, (w: string) => { const p = few(plain(w)), s = list.filter((x) => x.name.length > 3 && !x.name.includes(' ') && p.startsWith(x.name) && p.length > x.name.length + 2), one = s.length === 1 ? s[0]! : undefined; return one && !list.some((x) => few(x.name).split(' ').includes(p)) && !new RegExp(`\\b${one.name}\\b`, 'iu').test(raw) ? `${w.slice(0, one.name.length)} ${w.slice(one.name.length).replace(/^\p{L}/u, (x) => x.toUpperCase())}` : w; });
  const words = [...raw.matchAll(/[^\s,;]+/g)].map((m) => ({ at: m.index, end: m.index + m[0].length, w: m[0] })), taken = (s: Slot): boolean => out.some((o) => o.s === s) || lone.some((o) => o.s === s); let ticks: boolean | undefined, after = -1; // after: the first word behind a tick, where something new begins
  for (let i = 0; i < words.length; i++) {
    const before = raw.slice(i ? words[i - 1]!.end : 0, words[i]!.at), and = i > 0 && /^(?:and|aur|then|phir|with)$/i.test(words[i - 1]!.w), strong = !i || (i === after && !/^(?:and|aur|then|phir|with)$/i.test(words[i]!.w)) || /[,;]/.test(before) || and || /[.!?:]$/.test(words[i - 1]!.w), last = out.at(-1), long = !!last && LONG.test(last.s.name);
    if (!strong && !last) continue; const part = raw.slice(words[i]!.at), comma = /[,;]/.test(before) || !i, stop = /[,;]|\.\s| (?:and|aur) /i.exec(part), seg = part.slice(0, stop?.index).trim();
    // "tick breakfast and airport pickup", "no newsletter", "double room"
    // Without the commas of the ear: the word "tick", and the whole name of a choice of several words, begin something new by themselves.
    const exact = (s: string, l1: Slot[]): { s: Slot; end: number } | undefined => { const w = [...s.matchAll(/\S+/g)].slice(0, 5); for (let n = w.length; n > 0; n--) { const end = w[n - 1]!.index + w[n - 1]![0].length, p = few(plain(s.slice(0, end))), x = p ? l1.filter((q) => few(q.name) === p) : []; if (x.length === 1) return { s: x[0]!, end }; } return undefined; };
    const loose = !strong && !long && !!last ? exact(seg, list.filter((s) => s.how === 'tick' && roleOf(s.c) === 'radio' && s.name.includes(' ') && !taken(s))) : undefined, begins = !strong && !long && /^(?:un)?(?:tick|check) /i.test(seg);
    if ((strong && (!long || comma)) || loose || begins) {
      const t = TICK.exec(seg), what = seg.replace(TICK, '').replace(/^(?:the|an?|my) /i, ''), ons = list.filter((s) => s.how === 'tick' && !taken(s)), first = loose ?? (t || ticks !== undefined ? exact(what, ons) : undefined), n = few(plain(what)).split(' ').length, hit = first?.s ?? (n > 5 || (long && !/^(?:please )?(?:un)?(?:tick|check)\b/i.test(seg)) ? undefined : called(what.replace(/ (?:box|tick box|checkbox)$/i, ''), ons) ?? (n < 5 ? ons.find((s) => roleOf(s.c) === 'radio' && ` ${few(plain(seg))} `.includes(` ${few(s.name)} `)) : undefined));
      if (hit && (t || ticks !== undefined || roleOf(hit.c) === 'radio')) { const on = t ? !OFF.test(seg) : ticks ?? true; if (last && !last.text) last.text = tidy(raw.slice(last.from, words[i]!.at)); lone.push({ s: hit, on }); ticks = roleOf(hit.c) === 'radio' ? undefined : on; const to = first ? raw.indexOf(what, words[i]!.at) + first.end : words[i]!.at + (stop?.index ?? part.length); while (i + 1 < words.length && words[i + 1]!.at < to) i++; after = i + 1; continue; }
    }
    // A field by its name, the longest name first. Inside a message only a comma and the very name of another field end it.
    const lead = strong ? VERB.exec(`${raw.slice(words[i]!.at)}`)?.[0].length ?? 0 : 0, j0 = lead ? words.findIndex((w) => w.at >= words[i]!.at + lead) : i; if (j0 < 0) continue; if (long && !comma) continue;
    for (let n = Math.min(4, words.length - j0 - 1); n > 0; n--) {
      const end = words[j0 + n - 1]!.end, name = raw.slice(words[j0]!.at, end).replace(/[:=]+$/, ''); if (/[,;]/.test(name)) continue; const s = called(name, list.filter((x) => (x.how !== 'tick') && !taken(x)), !strong || long); if (!s) continue;
      const from = end + (IS.exec(raw.slice(end))?.[0].length ?? 0); if (last && !last.text) last.text = tidy(raw.slice(last.from, words[i]!.at)); out.push({ s, from, text: '' }); ticks = undefined; i = j0 + n - 1; break;
    }
    // Words that no field takes: after a choice nothing before them is still open, so they are told, not dropped.
    if (strong && (ticks !== undefined || (last ? !!last.text : lone.length > 0)) && out.at(-1) === last && !lone.some((o) => o.s.name === few(plain(seg)))) { lost.push(seg.replace(TICK, '')); const to = words[i]!.at + (stop?.index ?? part.length); while (i + 1 < words.length && words[i + 1]!.end <= to) i++; }
  }
  const z = out.at(-1); if (z && !z.text) z.text = tidy(raw.slice(z.from)); return { lost, items: [...out.filter((o) => o.text).map((o): Item => (o.s.how === 'date' ? { c: o.s.c, text: o.text, how: 'date', parts: o.s.parts! } : { c: o.s.c, text: o.text, how: o.s.how as 'write' })), ...lone.map(({ s, on }): Item => ({ c: s.c, text: s.name, how: 'tick', on }))] };
}
const tidy = (s: string): string => { let t = s.trim(); for (let o = ''; o !== t; ) { o = t; t = t.replace(/[\s,;]+(?:and|aur|then|phir|with|the|my|set|choose|select|put)$/i, '').replace(/[\s,;]+$/, ''); } return t.replace(/^["“'](.+)["”']$/s, '$1').replace(/[.!:]+$/, '').trim(); };
/** One field by its name, for a change: "the guests to 2", "budget ko 80 karo". */
export function slot(name: string, text: string, l: Look): Item | undefined {
  const s = called(name.replace(/^(?:the|my) /i, ''), slots(l)); return !s || !text ? undefined : s.how === 'date' ? { c: s.c, text, how: 'date', parts: s.parts! } : s.how === 'tick' ? undefined : { c: s.c, text, how: s.how as 'write' };
}
