/** Which thing on the page the owner means, on one look at it. Pure: a look and a wish in, one control, a choice to ask about, or nothing out. Never a guess between two that a person would not tell apart either. */
import type { Control, Look } from '../../shared/index.ts';
import { findControl } from '../screen/find.ts';
import type { Kind, PageAct, Side, Spot } from './page-words.ts';
import { pick } from './text.ts';
import { page } from './web.ts';

export type Want = PageAct['act'];
export type Found = { hit: Control } | { many: { c: Control; /** where it stands, in words: "next to Smith" */ near: string }[] } | { none: true };
type Box = [number, number, number, number];
export const roleOf = (c: Control): string => c.role.split(' ')[0]!, stateOf = (c: Control): string => c.role.split(' ').slice(1).join(' '), box = (c: Control): Box => (c.box as Box | undefined) ?? [0, 0, 0, 0];
const plain = (s: string): string => s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim(), cx = (c: Control): number => box(c)[0] + box(c)[2] / 2, cy = (c: Control): number => box(c)[1] + box(c)[3] / 2;
const FIELD = /^(edit|combo|spinner|textbox|searchbox|document)$/, TICK = /^(checkbox|radio)$/;
const KIND: Record<Kind, RegExp> = { field: FIELD, button: /^(button|link|menuitem|tab)$/, link: /^link$/, tick: TICK, combo: /^(combo|list)$/, slider: /^(slider|spinner)$/, tab: /^tab$/, option: /^(item|menuitem|radio|row|treeitem|option)$/, picture: /^(image|link|button)$/ };
/** What a wish can be about at all. */
const FOR: Record<Want, RegExp> = { click: /^(link|button|checkbox|radio|tab|menuitem|item|combo|edit|treeitem|row|headeritem|slider|image|spinner)$/, play: /^(link|button|checkbox|radio|tab|menuitem|item|combo|edit|treeitem|row|headeritem|slider|image|spinner)$/, fill: FIELD, form: FIELD, fix: FIELD, choose: /^(item|menuitem|radio|row|treeitem|option|button|link|tab|checkbox)$/, tick: /^(checkbox|radio|menuitem|button|item)$/, slide: KIND.slider, drag: /./, scroll: /./, save: /^image$/, find: FIELD, copy: /./, paste: FIELD, popup: /^(button|link)$/, seek: FIELD, read: /./, month: /./, day: /./ };
const seen = (c: Control, at: Box): boolean => { const b = box(c); return b[2] > 1 && b[3] > 1 && b[0] + b[2] > at[0] && b[1] + b[3] > at[1] && b[0] < at[0] + at[2] && b[1] < at[1] + at[3]; };
/** As a person reads: line by line, and in a line from the left. */
export const reading = (l: Control[]): Control[] => { const s = [...l].sort((a, b) => cy(a) - cy(b)), out: Control[][] = []; for (const c of s) { const line = out.at(-1), f = line?.[0]; if (f && Math.abs(cy(c) - cy(f)) < Math.max(8, Math.min(box(c)[3], box(f)[3]) / 2)) line!.push(c); else out.push([c]); } return out.flatMap((r) => r.sort((a, b) => box(a)[0] - box(b)[0])); };
const within = (a: Control, b: Control): boolean => { const [x, y, w, h] = box(a), [X, Y, W, H] = box(b); return x >= X - 2 && y >= Y - 2 && x + w <= X + W + 2 && y + h <= Y + H + 2; };
/** Two entries that are one thing to a person: a picture and a title that lead to the same place, or a line and the words in it. */
const once = (l: Control[]): Control[] => l.filter((c, i) => !l.slice(0, i).some((o) => (roleOf(o) === 'link' && roleOf(c) === 'link' && !!c.value && c.value === o.value && !/#$/.test(c.value)) || (plain(o.name) === plain(c.name) && within(c, o))));
/** The words that stand at a control that has none of its own: at the left on the same line, above it, or for a tick at its right. */
export function labelOf(c: Control, all: Control[]): string {
  const [x, y, w, h] = box(c), tick = TICK.test(roleOf(c)); let best = '', far = 1e9;
  for (const t of all) { if (roleOf(t) !== 'text' || !t.name.trim() || t.name.length > 80) continue; const [X, Y, W, H] = box(t), line = Y < y + h && Y + H > y, left = line && X + W <= x + 4 ? x - X - W : 1e9, right = line && X >= x + w - 4 ? X - x - w : 1e9, above = Y + H <= y + 4 && X < x + w && X + W > x ? y - Y - H + 6 : 1e9, d = tick ? Math.min(right, left + 40) : Math.min(left, above, right + 120); if (d < far && d < 160) { far = d; best = t.name.trim(); } }
  return best;
}
/** What stands beside it on the same line, to tell two of the same name apart in a question. */
export function nearBy(c: Control, all: Control[], alike: Control[]): string {
  const same = new Set(alike.map((x) => plain(x.name))), fits = (t: Control): boolean => t !== c && plain(t.name).length > 1 && t.name.length < 60 && !same.has(plain(t.name)), others = alike.filter((x) => x !== c);
  const apart = (t: Control): boolean => !others.some((o) => all.some((x) => plain(x.name) === plain(t.name) && Math.abs(cy(x) - cy(o)) < 10));
  const line = all.filter((t) => fits(t) && /^(text|row|link|item|headeritem)$/.test(roleOf(t)) && Math.abs(cy(t) - cy(c)) < Math.max(10, box(c)[3] / 2)).sort((a, b) => box(a)[0] - box(b)[0]).find(apart); if (line) return `next to ${line.name.trim()}`;
  const above = all.filter((t) => fits(t) && roleOf(t) === 'text' && t.name.trim().length > 2 && cy(t) < cy(c) && box(t)[0] < box(c)[0] + box(c)[2] && box(t)[0] + box(t)[2] > box(c)[0]).sort((a, b) => cy(b) - cy(a))[0]; return above ? `under ${above.name.trim()}` : '';
}
const extreme = (l: Control[], side: Side, at: Box): Control | undefined => { const v = (c: Control): number => (side === 'left' ? cx(c) : side === 'right' ? -cx(c) : side === 'top' ? cy(c) : side === 'bottom' ? -cy(c) : Math.hypot(cx(c) - at[0] - at[2] / 2, cy(c) - at[1] - at[3] / 2)); return [...l].sort((a, b) => v(a) - v(b))[0]; };
/** The list a page is about: its titles, not its menu. Links with several words, each place once. */
export function mainList(all: Control[]): Control[] { const l = once(reading(all.filter((c) => roleOf(c) === 'link' && plain(c.name).length > 2))), long = l.filter((c) => plain(c.name).split(' ').length > 2 || c.name.length > 14); return long.length > 1 ? long : l; }
/** The pictures of the page in reading order: no icons, no logo. */
export function pictures(all: Control[]): Control[] { const big = (c: Control): boolean => box(c)[2] >= 90 && box(c)[3] >= 70, img = all.filter((c) => roleOf(c) === 'image' && big(c)); return reading((img.length ? img : all.filter((c) => /^(link|button)$/.test(roleOf(c)) && box(c)[2] >= 120 && box(c)[3] >= 90)).filter((c, i, l) => !l.some((o, j) => o !== c && within(c, o) && (j < i || !within(o, c))))); }
/** Pressing a picture means the link it stands in. */
const linkOf = (c: Control, all: Control[]): Control => all.filter((o) => /^(link|button)$/.test(roleOf(o)) && (within(c, o) || (within(o, c) && box(o)[2] * box(o)[3] > (box(c)[2] * box(c)[3]) / 2))).sort((a, b) => box(a)[2] * box(a)[3] - box(b)[2] * box(b)[3])[0] ?? c;

/** "The third picture": a row of pictures that lead to another site is an advertisement on most pages, and does not count when the page has enough of its own. */
const homely = (p: Control[], all: Control[], url: string | undefined, enough: number): Control[] => {
  const host = (u: string | undefined): string | undefined => { try { return new URL(u!).hostname.replace(/^www\./, ''); } catch { return undefined; } }, here = host(url); if (!here) return p;
  const own = p.filter((c) => { const k = linkOf(c, all), to = roleOf(k) === 'link' ? host(k.value) : undefined; return !to || to === here || to.endsWith(`.${here}`) || here.endsWith(`.${to}`); }); return own.length >= Math.max(2, enough) ? own : p;
};

export function resolve(l: Look, s: Spot, want: Want, last?: { ref: string; name: string }): Found {
  const { all: here, at } = page(l), all = here.filter((c) => seen(c, at as Box)), none: Found = { none: true }, one = (c?: Control): Found => (c ? { hit: c } : none);
  if (s.it) return one(all.find((c) => c.ref === last?.ref) ?? (last?.name ? all.find((c) => c.name === last.name) : undefined));
  if (s.kind === 'picture') { const p = s.nth === undefined ? pictures(all) : homely(pictures(all), all, l.url, Math.abs(s.nth)), area = (c?: Control): number => (c ? box(c)[2] * box(c)[3] : 0), [a, b] = [...p].sort((x, y) => area(y) - area(x));
    if (s.nth === undefined && !s.side && !s.name && p.length > 1 && area(a) < 2 * area(b)) return { many: p.map((c) => ({ c, near: nearBy(c, all, p) })) }; // "this picture" is the large one, if there is one
    const c = s.nth !== undefined ? p.at(s.nth > 0 ? s.nth - 1 : s.nth) : s.side ? extreme(p, s.side, at as Box) : s.name ? p.find((x) => plain(x.name).includes(plain(s.name!))) : a; return one(c && want === 'click' ? linkOf(c, all) : c); }
  const kind = want === 'tick' && (s.kind === 'field' || !s.kind) ? TICK : s.kind ? KIND[s.kind] : FOR[want]; // "the first box" to tick is a tick box
  // A field of a form can be scrolled away and is still meant when it is named. Numbers and sides count only what the owner sees.
  const field = want === 'fill' || want === 'form' || want === 'paste', away = field && s.name ? l.controls.filter((c) => FIELD.test(roleOf(c)) && roleOf(c) !== 'document' && !all.includes(c) && !/^address and search bar$/i.test(c.name) && box(c)[1] >= at[1]!) : [];
  const ask = (x: Control[]): Found => (x.length === 1 ? one(x[0]) : x.length ? { many: reading(x).map((c) => ({ c, near: nearBy(c, all, x) })) } : none);
  const called = (name: string, from: Control[]): Control[] => {
    const q = plain(name), direct = from.filter((c) => plain(c.name) === q); if (direct.length) return once(direct);
    const near = findControl({ ...l, controls: from }, name, { type: field }); if (near.hit) return [near.hit]; if (near.many) return once(from.filter((c) => near.many!.includes(c.name)));
    const lab = from.filter((c) => !c.name.trim() || FIELD.test(roleOf(c)) || TICK.test(roleOf(c)) || roleOf(c) === 'slider').map((c) => ({ names: [labelOf(c, all).replace(/[:*]+\s*$/, '')], c })).filter((x) => x.names[0]), hit = pick(name, lab); if (hit.kind === 'one') return [hit.item.c]; if (hit.kind === 'many') return hit.items.map((i) => i.c);
    const words = q.split(' '), has = (t: string): boolean => { const w = plain(t).split(' '); return words.every((x) => w.includes(x)); }, part = from.filter((c) => has(c.name) && c.name.length < 160); if (part.length) return once(part); return lab.filter((x) => has(x.names[0]!)).map((x) => x.c);
  };
  let can = all.filter((c) => kind.test(roleOf(c)) && FOR[want].test(roleOf(c)) || (want === 'tick' && /\b(on|off|mixed)\b/.test(stateOf(c)) && !s.kind));
  if (field) can = can.filter((c) => roleOf(c) !== 'document' || /editable|text/.test(c.role)); if (s.kind === 'button' && !s.name && can.some((c) => roleOf(c) === 'button')) can = can.filter((c) => roleOf(c) === 'button'); if (want === 'choose' && s.kind === 'option' && !s.name) can = can.filter((c) => c.name.trim());
  if (s.name) { const c = called(s.name, can); can = c.length || !away.length ? c : called(s.name, away); }
  // Only its edge shows at the end of the window: a person sees it and scrolls a little. The hand does that before it presses.
  if (want === 'click' && s.name && !can.length) can = called(s.name, l.controls.filter((c) => c.box && !here.includes(c) && seen(c, at as Box) && roleOf(c) !== 'document' && cx(c) >= at[0]! && cx(c) <= at[0]! + at[2]! && kind.test(roleOf(c)) && FOR.click.test(roleOf(c))));
  if (want === 'click' && can.some((c) => roleOf(c) === 'image')) can = [...new Set(can.map((c) => (roleOf(c) === 'image' ? linkOf(c, l.controls) : c)))]; // the link over a picture says where it goes; the bare picture has to be asked about
  if (s.by) {
    const q = plain(s.by), anchors = here.filter((c) => c.name.trim() && c.name.length < 200 && !(s.name && can.includes(c))), exact = anchors.filter((c) => plain(c.name) === q), a = exact.length ? exact : anchors.filter((c) => ` ${plain(c.name)} `.includes(` ${q} `)); if (!a.length) return none;
    const far = (c: Control): number => Math.min(...a.filter((x) => x !== c).map((x) => { const line = Math.abs(cy(x) - cy(c)) < Math.max(12, (box(c)[3] + box(x)[3]) / 4); return (line ? 0 : 300) + Math.abs(cy(x) - cy(c)) + Math.abs(cx(x) - cx(c)) / 4; })); return one([...can].filter((c) => Number.isFinite(far(c))).sort((x, y) => far(x) - far(y))[0]);
  }
  if (s.side) return one(extreme(can, s.side, at as Box));
  if (s.nth !== undefined) { const list = s.name || s.kind || !['click', 'copy', 'drag'].includes(want) ? reading(once(reading(can))) : mainList(all); return one(list.at(s.nth > 0 ? s.nth - 1 : s.nth)); }
  if (!s.name && s.kind === 'combo' && can.some((c) => roleOf(c) === 'combo')) can = can.filter((c) => roleOf(c) === 'combo'); return ask(can);
}
/** How far the page has to go so that the middle of this stands well on it: 0 when it does already. Without the page under its middle nobody can tell on which page it is, and a plain link would have to ask. */
export function rollTo(c: Control, l: Look): number { const { at } = page(l), top = at[1]!, end = top + at[3]!, y = cy(c); return y >= top && y <= end ? 0 : Math.round((y - top - at[3]! / 2) / 100) * 100 || (y > end ? 100 : -100); }
