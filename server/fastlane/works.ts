/**
 * Work inside a program of the desktop, as a person does it with the mouse: a menu inside a menu, a right click, a tick box, a drop-down list, a slider,
 * something dragged onto something else, a shape drawn in Paint, the title of a letter, a sum or a chart in a table.
 * The same two rules as the rest of the lane: every word of the sentence is explained, or it goes on to the model; and every step passes the screen gate, so what is not shown to be safe asks first.
 * Names are the ones on the screen. Nothing is guessed between two, and what a step was for is read back from the window before it counts as done.
 */
import fs from 'node:fs';
import type { Control, Look } from '../../shared/index.ts';
import type { ScreenControl } from '../screen/control.ts';
import { findControl } from '../screen/find.ts';
import type { Win } from '../screen/desktop.ts';
import { cell, cellAddr, fontSize, nameBox, officeApp, ribbon } from '../screen/office.ts';
import { Replan, sleep, type By, type Step, type Who } from '../screen/types.ts';
import { figure, type Act, type Ctx, type Hit } from './grammar.ts';
import { charted, locked, Sheets, sorting, tables, type SheetAct } from './sheets.ts';
import { Slides, slides, type SlideAct } from './slides.ts';
import { asSaid, clean, pick } from './text.ts';
import { Unsure } from './web.ts';
import { officeOrders, type DirectAct } from '../office/orders.ts';

export const SHAPES = ['house', 'line', 'square', 'rectangle', 'circle', 'triangle', 'star', 'sun', 'tree'] as const;
type Shape = (typeof SHAPES)[number]; type Part = 'title' | 'last' | 'all' | 'here';
export type WorkAct = SheetAct | SlideAct | /** only through Office itself, never with keys */ DirectAct
  | { do: 'work'; what: 'menu'; path: string[] } | { do: 'work'; what: 'right'; on: string; pick?: string } | { do: 'work'; what: 'tick'; name: string; on: boolean }
  | { do: 'work'; what: 'choose'; item: string; list: string } | { do: 'work'; what: 'slide'; name: string; to: number } | { do: 'work'; what: 'carry'; from: string; onto: string }
  | { do: 'work'; what: 'draw'; shape: Shape; colour?: string } | { do: 'work'; what: 'fill'; colour: string } | { do: 'work'; what: 'look'; part: Part; bold?: true; italic?: true; underline?: true; size?: number | 'more' | 'less' }
  | { do: 'work'; what: 'mark'; part: Part } | { do: 'work'; what: 'paragraph' } | { do: 'work'; what: 'range'; from: string; to: string } | { do: 'work'; what: 'total'; from: string; to: string; into: string }
  | { do: 'work'; what: 'sort'; from: string; to: string; down?: true } | { do: 'work'; what: 'chart'; from: string; to: string } | { do: 'work'; what: 'over' } | /** marks something in the folder in front, so that the next step has it */ { do: 'work'; what: 'pick'; name: string } | /** opens what lies in the folder in front */ { do: 'work'; what: 'inside'; name: string };

const DO = '(?:karo|karna|kar do|kardo|kar de|kar dena)', IN = '(?:me|mein|main)', IT = '(?:it|this|that|isko|ise|ye|yeh)', THEN = '(?: and then | and | then | aur | phir )', CELL = '(?:cell )?([a-z]{1,3}[1-9]\\d{0,6})', BIN = '(?:banao|bana do|banana)';
const COLOUR: Record<string, string> = { red: 'Red', laal: 'Red', lal: 'Red', blue: 'Blue', neela: 'Blue', nila: 'Blue', green: 'Green', hara: 'Green', yellow: 'Yellow', peela: 'Yellow', pila: 'Yellow', orange: 'Orange', black: 'Black', kaala: 'Black', kala: 'Black', brown: 'Brown', bhura: 'Brown', purple: 'Purple', pink: 'Pink', gulabi: 'Pink', white: 'White', safed: 'White' }, COLOURS = Object.keys(COLOUR).join('|');
const KIND: Record<string, Shape> = { ...Object.fromEntries(SHAPES.map((s) => [s, s])), ghar: 'house', makaan: 'house', 'straight line': 'line', box: 'rectangle', oval: 'circle', gola: 'circle', suraj: 'sun', ped: 'tree', tara: 'star' }, SHAPE = Object.keys(KIND).join('|');
const hit = (a: WorkAct | Act[], tag = 'work'): Hit => ({ kind: 'do', lane: 'instant', acts: Array.isArray(a) ? a : [a], tag });

export function works(t: string, raw: string, x: Ctx): Hit | undefined {
  let m!: RegExpExecArray; const R = (re: string): boolean => { const k = new RegExp(`^(?:${re})$`).exec(t); if (k) m = k; return !!k; };
  const app = (x.open.find((w) => !w.mine)?.app ?? '').toLowerCase().replace(/\.exe$/, ''), word = app === 'winword', excel = app === 'excel', paint = app === 'mspaint'; if (!app) return undefined;
  const name = (s: string): string | undefined => { const n = asSaid(raw, s).replace(/^["“'](.+)["”']$/, '$1').replace(/^the /i, ''); return n && n.length < 80 && !/ (?:and|then|aur|phir) /i.test(n) ? n : undefined; }, bare = (s: string): string => s.replace(/^the /, '').replace(/ (?:button|menu|option|tab|item|setting|list|box|checkbox|tick box|slider)$/, '');

  /* ---------- menus ---------- */
  // "open the insert menu, then shape, then line": every name after the first stands in the menu that the one before opened.
  if (R(`(?:open|go to|click|press|use) (?:on )?(?:the )?(.+?) menu${THEN}(?:(?:choose|click|press|pick|select|open|go to|take) (?:on )?)?(.+)`) || R(`(?:in|from) (?:the )?(.+?) menu (?:choose|click|press|pick|select|open|take) (.+)`) || R(`(.+?) menu (?:kholo|khol ke|kholkar|khol do|${IN}|se)(?: aur| phir)? (.+?) (?:${DO}|chuno|chun lo|select ${DO}|dabao|kholo)`)) {
    const path = [m[1]!, ...m[2]!.split(new RegExp(`${THEN}(?:(?:choose|click|press|pick|select|open|go to|take) (?:on )?)?| (?:me|mein|se) `))].map((s) => name(bare(s.trim()))); if (path.length > 5 || path.some((p) => !p)) return undefined; return hit({ do: 'work', what: 'menu', path: path as string[] }); }
  if (R(`right[ -]?click(?: on)? (.+?)(?:${THEN}(?:choose|click|press|pick|select) (?:on )?(.+))?`) || R(`(.+?) (?:par|pe) right[ -]?click ${DO}(?: aur (.+?) (?:chuno|chun lo|select ${DO}|dabao))?`)) { const on = name(bare(m[1]!)), pick = m[2] && name(bare(m[2])); return on && (!m[2] || pick) ? hit({ do: 'work', what: 'right', on, ...(pick ? { pick } : {}) }) : undefined; }

  /* ---------- boxes, lists, sliders ---------- */
  // "check" alone means to look at something: it ticks only where a box is named.
  if (R(`(?:(un)?(?:tick|check)|(?:put|set) a tick (?:at|on|in)) (?:the )?(?:box |checkbox |tick box )?(.+)`) && (!/^check /.test(t) || /\b(?:check)?box\b/.test(t)) || R(`(.+?) (?:ko |par |pe |ka |se )?(?:tick|check) (?:(hatao|hata do)|${DO}|laga do|lagao)`)) { const first = /^(?:un)?(?:tick|check)|^put|^set/.test(t), n = name(bare(first ? m[2]! : m[1]!)); if (n && !/^(?:it|this|that|out|so|because|which|when|if|whether|for|my|on|in|with|mail|email|whatsapp)\b/i.test(n)) return hit({ do: 'work', what: 'tick', name: n, on: first ? !m[1] : !m[2] }); }
  if (R(`(?:choose|pick|select) (.+?) (?:in|from) (?:the )?(.+?) (?:list|drop ?down(?: list)?|menu list|box)`) || R(`(?:set|change) (?:the )?(.+?) list to (.+)`) || R(`(.+?) (?:list|drop ?down) (?:me|mein|se) (.+?) (?:chuno|chun lo|select ${DO})`)) { const swap = !/^(?:choose|pick|select)/.test(t), item = name(swap ? m[2]! : m[1]!), list = name(swap ? m[1]! : m[2]!); if (item && list) return hit({ do: 'work', what: 'choose', item, list }); }
  if (R(`(?:set|move|put|drag|turn) (?:the )?(.+?) slider to (.+?)(?: percent)?`) || R(`(.+?) slider (?:ko )?(.+?)(?: percent)? (?:par |pe )?(?:${DO}|le jao|rakho)`)) { const n = figure(m[2]!), s = name(m[1]!); if (s && n !== undefined && /^-?\d+$/.test(n)) return hit({ do: 'work', what: 'slide', name: s, to: +n }); }

  /* ---------- the mouse holds something ---------- */
  if (R(`(?:drag|pull)(?: and drop)? (?:the )?(?:file |folder )?(.+?) (?:to|into|onto|on to|in|on) (?:the )?(?:folder )?(.+?)(?: folder)?(?: and drop it)?`) || R(`(.+?) (?:ko )?(?:drag ${DO}|kheench ?kar|khinch ?kar|drag karke) (.+?)(?: folder)? ${IN} (?:da?alo|daal do|dal do|chhodo|chhod do|drop ${DO}|drag ${DO})`) || R(`(.+?) ko (.+?)(?: folder)? ${IN} drag ${DO}`)) { const from = name(m[1]!), onto = name(m[2]!); if (from && onto && !new RegExp(`^${IT}$`, 'i').test(from)) return hit({ do: 'work', what: 'carry', from, onto }, 'folder'); }

  if (app === 'explorer' && (R(`rename (?:the )?(?:file |folder )?(.+?) (?:to|as) (.+)`) || R(`(.+?) (?:file |folder )?ka naam (?:badal ?kar |badal ke )?(.+?) (?:${DO}|rakho|rakh do)`))) { const from = name(m[1]!), to = name(m[2]!); if (from && to && !/^(?:it|this|that|isko|ise|ye|yeh)\b/i.test(from)) return hit([{ do: 'work', what: 'pick', name: from }, { do: 'rename', name: to }], 'folder'); }
  if (app === 'explorer' && R(`(.+?) ko (.+?)(?: folder)? ${IN} (?:da?alo|daal do|dal do|rakho|rakh do|le jao|move ${DO})`)) { const from = name(m[1]!), onto = name(m[2]!); if (from && onto) return hit({ do: 'work', what: 'carry', from, onto }, 'folder'); }
  if (app === 'explorer' && R(`(?:ek )?(?:naya|nayi|new) folder ${BIN} (.+?) (?:naam se|name se|naam ka|naam)`)) { const n = name(m[1]!); if (n) return hit([{ do: 'newFolder', name: n }], 'folder'); }

  /* ---------- Paint ---------- */
  if (paint) {
    if (R(`(?:draw|make|paint|sketch) (?:me )?(?:a |an |the |one )?(?:(?:big|small|simple|nice) )?(?:(${COLOURS}) )?(${SHAPE})`) || R(`(?:ek )?(?:(${COLOURS}) )?(${SHAPE}) (?:${BIN}|draw ${DO})`)) return hit({ do: 'work', what: 'draw', shape: KIND[m[2]!]!, ...(m[1] ? { colour: COLOUR[m[1]]! } : {}) });
    if (R(`(?:colou?r|fill|paint) (?:it|this|that|the (?:${SHAPE})|the inside)(?: in| with)? (${COLOURS})(?: colou?r)?`) || R(`(?:(?:${IT}|(?:${SHAPE}))(?: ko| ${IN})? )?(${COLOURS}) (?:rang |colou?r )?(?:${DO}|bharo|bhar do|rang do)`)) return hit({ do: 'work', what: 'fill', colour: COLOUR[m[1]!]! });
  }

  /* ---------- a letter ---------- */
  if (word) {
    const which = (s: string): Part => (/title|heading|first|pehli/.test(s) ? 'title' : /last/.test(s) ? 'last' : 'all'), WHERE = '((?:the )?(?:title|heading|first line)|(?:the )?last line|everything|all the text|the (?:whole )?letter)';
    if (R(`make ${WHERE} (${LOOK}(?:(?:,| and|, and) ${LOOK})*)`) || R(`(title|heading|pehli line|first line|last line)(?: ko)? (${LOOK}(?: aur ${LOOK})*) (?:${DO}|${BIN})`)) {
      return hit({ do: 'work', what: 'look', part: which(m[1]!), ...looksOf(m[2]!) }); }
    if (R('(?:start |make |begin |add )?(?:a )?(?:new|next) paragraphs?|(?:naya|nayi|nai|agla) paragraph(?: (?:shuru|chalu) karo)?')) return hit({ do: 'work', what: 'paragraph' });
  }
  if ((word || /^(notepad|wordpad|testapp)$/.test(app)) && (R(`(?:select|mark|highlight) (?:the )?(first|last) line`) || R(`(pehli|first|last|aakhri) line select ${DO}`))) return hit({ do: 'work', what: 'mark', part: /last|aakhri/.test(m[1]!) ? 'last' : 'title' });

  /* ---------- a table ---------- */
  const up = (s: string): string => s.toUpperCase();
  if (excel) {
    const SPAN = `${CELL} (?:to|through|till|until|se) ${CELL}`;
    if (R(`(?:select|mark|highlight) ${SPAN}`) || R(`${CELL} se ${CELL} (?:tak )?select ${DO}`)) return hit({ do: 'work', what: 'range', from: up(m[1]!), to: up(m[2]!) });
    if (R(`(?:add up|sum up|total|sum) ${SPAN} (?:in|into|and put (?:it|the (?:sum|total|result)) (?:in|into)) ${CELL}`) || R(`(?:put|write|show) the (?:sum|total) of ${SPAN} (?:in|into) ${CELL}`) || R(`${CELL} se ${CELL} (?:tak )?(?:(?:ka|ki) (?:total|sum|jod)|jodo aur|jod kar|jodkar) ${CELL} ${IN} (?:likho|likh do|da?alo|daal do|${DO})`)) return hit({ do: 'work', what: 'total', from: up(m[1]!), to: up(m[2]!), into: up(m[3]!) });
    if (R(`sort ${SPAN}(?: (?:in )?(ascending|descending|smallest first|largest first|a to z|z to a)(?: order)?)?`) || R(`${CELL} se ${CELL} (?:tak )?(?:(ulta) )?sort ${DO}`)) return hit({ do: 'work', what: 'sort', from: up(m[1]!), to: up(m[2]!), ...(/desc|largest|z to|ulta/.test(m[3] ?? '') ? { down: true as const } : {}) });
    if (R(`(?:make|create|insert|draw|show)(?: me)? (?:a |the )?(?:chart|graph) (?:from|of|with|for) ${SPAN}`) || R(`${CELL} se ${CELL} (?:tak )?(?:ka|ki) (?:chart|graph) ${BIN}`)) return hit({ do: 'work', what: 'chart', from: up(m[1]!), to: up(m[2]!) });
    if (R(`copy (?:the number (?:in|from) |the value (?:in|from|of) )?${CELL} (?:in|into|to) (?:the |my )?(word|notepad|letter)`) || R(`${CELL} (?:ko )?copy (?:karke|kar ke) (word|notepad|letter) ${IN} paste ${DO}`)) {
      const exe = m[2] === 'notepad' ? 'notepad' : 'winword', to = x.open.find((o) => !o.mine && o.app.toLowerCase().replace(/\.exe$/, '') === exe)?.hwnd; return to ? hit([{ do: 'office', app: 'excel', act: 'goto', cell: up(m[1]!) }, { do: 'keys', chord: 'ctrl+c' }, { do: 'focus', windowId: to }, { do: 'keys', chord: 'ctrl+end' }, { do: 'keys', chord: 'ctrl+v' }], 'paste') : undefined; }
  }

  const whole = tables(t, raw, x) ?? slides(t, raw, x) ?? officeOrders(t, raw, x); if (whole) return whole;

  /* ---------- a small window in the way ---------- */
  if (R(`(?:close|dismiss|get rid of|hide|cancel) (?:the |this |that )?(?:small |little )?(?:window|box|message|dialog(?: box)?|pop ?up)(?: that is)? in (?:the|my) way|(?:close|dismiss|get rid of|cancel) (?:the |this |that )?(?:small window|little window|small box|message|dialog(?: box)?|pop ?up)|(?:ye |yeh )?(?:chhoti window|chhota window|dialog|popup|message) (?:band ${DO}|hatao|hata do)`)) return hit([{ do: 'keys', chord: 'esc' }], 'key');
  if (R(`(?:(?:yes|haan|han|ha),? )?(?:replace|overwrite) (?:it|the old one|the file|the old file)|(?:(?:haan|han|ha|yes),? )?(?:purani file ko |purani |purani wali )?replace ${DO}`)) return hit({ do: 'work', what: 'over' }, 'save');
  return undefined;
}
/** "open old plan" with a folder in front, when no program, page or known file has that name: something in this folder is meant. Asked last, so it takes nothing away from the others. */
export function inFront(t: string, raw: string, x: Ctx): Hit | undefined {
  const top = x.open.find((w) => !w.mine); if (!/^explorer(\.exe)?$/i.test(top?.app ?? '') || top?.shell) return undefined; // the empty desktop and the taskbar belong to Explorer too, but they are no folder window
  const m = /^(?:open|show) (?:the |my )?(?:file |folder )?(.+?)(?: file| folder)?$/.exec(t) ?? /^(.+?)(?: file| folder)? (?:kholo|khol do|open karo|dikhao)$/.exec(t), n = m && asSaid(raw, m[1]!); return n && n.length > 2 && n.length < 80 && !/\b(?:tabs?|windows?|pages?|wapas|back|again|last|closed)\b/i.test(n) && !/ (?:and|then|aur|phir|in|on|from|with) /i.test(n) ? hit({ do: 'work', what: 'inside', name: n }) : undefined;
}

/** What the worker needs of the job it belongs to. */
export type Looks = { bold?: true; italic?: true; underline?: true; size?: number | 'more' | 'less' };
/** "bold and bigger", "size 40" */
export const LOOK = '(?:bold|bigger|larger|smaller|italic|underlined?|mota|bada|chhota|size \\d{1,2}|\\d{1,2} points?)', looksOf = (l: string): Looks => { const n = /(\d{1,2})/.exec(l)?.[1]; return { ...(/bold|mota/.test(l) ? { bold: true } : {}), ...(/italic/.test(l) ? { italic: true } : {}), ...(/underline/.test(l) ? { underline: true } : {}), ...(n ? { size: +n } : /bigger|larger|bada/.test(l) ? { size: 'more' } : /smaller|chhota/.test(l) ? { size: 'less' } : {}) }; };
export type Bench = { /** the full path of a folder by the name in the title of its window, with a separator at the end; undefined: not known, or more than one */ dir(name: string): string | undefined; control: ScreenControl; signal: AbortSignal; who(by: By): Who; look(): Promise<Look>; step(s: Step, /** opens the menu again when the click on "Allow" closed it */ again?: () => Promise<string>): Promise<unknown>; /** a step in the Paint window the owner wants drawn in: its tools, its colours and its sheet need no question there (review.ts, painting) */ draw(s: Step, windows: ReadonlySet<string>): Promise<unknown>; /** several steps in one call to the helper, without a look between them: strokes in the Paint `windows`, or keys and words that all go into the field that has the cursor. Says how many were done, and what stopped it */ many(l: Step[], windows?: ReadonlySet<string>): Promise<{ n: number; err?: Error }>; /** finds by name, waits a moment */ named(s: Extract<Step, { do: 'press' | 'type' }>): Promise<void>; when(ok: (l: Look) => boolean, ms: number): Promise<Look | undefined>; /** again after the owner's last key */ calm(s: Step): Promise<void>; pause(ms: number): Promise<void>; tool(name: string, input: unknown): Promise<{ ok: boolean; text: string }> };
type P = [number, number];
const on = (c?: Control): boolean => /\b(on|selected|ticked|checked)\b/.test(c?.role ?? ''), kind = (re: RegExp) => (c: Control): boolean => re.test(c.role), one = (s: string): string => s.replace(/\s+/g, ' ').trim(), still = (e: unknown): void => { if ((e as { code?: string }).code !== 'unchanged') throw e; };
export class Worker {
  private b: Bench; /** where the last shape was drawn, so that "colour it red" knows what */ static last?: { hwnd: string; inside: P; /** "draw a house and colour it red": the second order goes on with what the first one saw */ run: AbortSignal; until: number; at?: Look | undefined };
  constructor(b: Bench) { this.b = b; }

  async run(a: WorkAct): Promise<string | undefined> {
    switch (a.what) {
      case 'office': throw new Unsure('That goes only through Microsoft Office itself, and it does not answer me for this window. Close any small window in it, finish the cell you are writing in, and say it again.');
      case 'grid': case 'stats': case 'order': case 'sum': case 'graph': case 'lift': case 'drop': case 'lend': case 'crown': return new Sheets(this.b, (a, all, l) => this.at(a, all, l)).run(a);
      case 'words': case 'leaf': case 'turn': case 'show': case 'twin': case 'picture': case 'plate': case 'style': return new Slides(this.b, (a) => this.looks(a, 'PowerPoint')).run(a);
      case 'menu': return this.menu(a.path); case 'right': return this.right(a.on, a.pick); case 'tick': return this.tick(a.name, a.on); case 'choose': return this.choose(a.item, a.list); case 'slide': return this.slide(a.name, a.to);
      case 'carry': return this.carry(a.from, a.onto); case 'draw': return this.draw(a.shape, a.colour); case 'fill': return this.fill(a.colour); case 'mark': await this.mark(a.part); return 'Done.'; case 'look': return this.dress(a);
      case 'paragraph': await this.b.calm({ do: 'keys', chord: 'enter' }); return 'Done.'; case 'range': await this.range(a.from, a.to); return `Done. ${a.from} to ${a.to} is selected.`; case 'total': return this.total(a.from, a.to, a.into); case 'sort': return this.sort(a.from, a.to, !!a.down); case 'chart': return this.chart(a.from, a.to); case 'over': return this.over(); case 'inside': return this.inside(a.name); case 'pick': await this.press(await this.get(a.name, kind(/^(item|row|treeitem)\b/), 'the file')); return 'Done.';
    }
  }
  /** The one control of this kind with this name. Never a guess between two. */
  private async get(name: string, is: (c: Control) => boolean, what: string, ms = 1500): Promise<Control> {
    for (const end = Date.now() + ms; ; await sleep(50, this.b.signal)) { const l = await this.b.look(), can = l.controls.filter(is), { hit, many } = findControl({ ...l, controls: can }, name); if (hit) return hit; const bare = many ? [] : can.filter((c) => c.name.replace(/\.\w{2,5}$/, '').toLowerCase() === name.toLowerCase()); if (bare.length === 1) return bare[0]!; /* "old plan" for old plan.txt */ if (Date.now() > end) throw many ? new Unsure(`I see more than one "${name}" here. Which one do you mean: ${many.slice(0, 4).join(', ')}?`) : new Replan(`I cannot find ${what} "${name}" on the screen.`); await this.b.control.clear(this.b.signal); }
  }
  private press(c: Control, more: { button?: 'right'; count?: 2 } = {}, again?: () => Promise<Control>): Promise<unknown> { return this.b.step({ do: 'press', at: { ref: c.ref }, ...more }, again && (async () => (await again()).ref)); }

  private async menu(path: string[]): Promise<string> {
    const find = (i: number): Promise<Control> => this.get(path[i]!, kind(i ? /^(menuitem|item|radio|checkbox)\b/ : /^(menuitem|button|splitbutton|tab)\b/), i ? 'the menu entry' : 'the menu', i ? 2500 : 1500);
    const go = async (to: number): Promise<Control> => { for (let i = 0; i < to; i++) { const c = await find(i); await this.press(c, {}, i ? () => go(i) : undefined); } return find(to); }, last = path.length - 1; await this.press(await go(last), {}, last ? () => go(last) : undefined); return 'Done.';
  }
  private async right(name: string, pick?: string): Promise<string> {
    const open = async (): Promise<void> => { await this.press(await this.get(name, (c) => !/^(window|pane|menubar|toolbar|status)\b/.test(c.role), 'anything called'), { button: 'right' }); }, entry = (): Promise<Control> => this.get(pick!, kind(/^menuitem\b/), 'the menu entry', 2500);
    await open(); if (pick) await this.press(await entry(), {}, async () => { await open(); return entry(); }); return 'Done.';
  }
  private async tick(name: string, want: boolean): Promise<string> {
    const box = kind(/^(checkbox|menuitem|radio)\b/), c = await this.get(name, box, 'a tick box called'); if (on(c) === want) return `${c.name} is ${want ? 'ticked' : 'not ticked'} already.`; await this.press(c);
    const l = await this.b.when((l) => { const n = findControl({ ...l, controls: l.controls.filter(box) }, name).hit; return !n || on(n) === want; }, 1500); if (!l) throw new Unsure(`Not finished: ${c.name} did not change.`); return 'Done.';
  }
  private async choose(item: string, list: string): Promise<string> {
    const c = await this.get(list, kind(/^combo\b/), 'a list called'); if (one(c.value ?? '').toLowerCase() === item.toLowerCase()) return `${c.name} shows ${c.value} already.`; const entry = (): Promise<Control> => this.get(item, kind(/^(item|row|menuitem|listitem)\b/), 'the entry', 2500); await this.press(c); await this.press(await entry(), {}, async () => { await this.press(await this.get(list, kind(/^combo\b/), 'a list called')); return entry(); });
    const now = await this.b.when((l) => one(l.controls.find((x) => kind(/^combo\b/)(x) && x.name === c.name)?.value ?? item).toLowerCase().includes(item.toLowerCase()), 1500); if (!now) throw new Unsure(`Not finished: ${c.name} shows something else.`); return 'Done.';
  }
  /** With the arrow keys, which every slider knows. How far one press goes is measured, never assumed. */
  private async slide(name: string, to: number): Promise<string> {
    const is = kind(/^slider\b/), get = (): Promise<Control> => this.get(name, is, 'a slider called'), read = async (): Promise<number> => { const v = parseFloat((await get()).value ?? ''); if (Number.isNaN(v)) throw new Unsure('I cannot read where this slider stands.'); return v; }; await this.press(await get()).catch(still);
    let at = await read(); for (let n = 0; at !== to && n < 40; n++) {
      const way = to > at ? 'right' : 'left', was = at; await this.b.step({ do: 'keys', chord: way }); at = await read(); const step = Math.abs(at - was); if (!step) { if (n > 2) break; continue; }
      if (Math.sign(to - at) === -Math.sign(to - was)) break; for (let k = Math.min(200, Math.floor(Math.abs(to - at) / step)); k > 0; k--) await this.b.step({ do: 'keys', chord: way }); at = await read();
    } if (at !== to) throw new Unsure(`The slider stands at ${at}. It does not go to ${to} exactly.`); return `Done. ${name} is at ${to}.`;
  }
  private async carry(from: string, onto: string): Promise<string> {
    const is = kind(/^(item|row|treeitem|listitem|image|link|button)\b/), a = await this.get(from, is, 'anything called'), b = await this.get(onto, is, 'anything called'); if (a.ref === b.ref) throw new Unsure('That is the same thing twice.');
    await this.b.step({ do: 'drag', from: { ref: a.ref }, to: { ref: b.ref }, ms: 400 }); const gone = await this.b.when((l) => !l.controls.some((c) => is(c) && c.name === a.name), 2500); if (!gone) throw new Unsure(`I dragged ${a.name} onto ${b.name}, but it still stands where it was.`); return `Done. I dragged ${a.name} onto ${b.name}.`;
  }
  /** By its place on the disk, so that nothing is double-clicked: papers and folders open, anything that could start a program asks (review.ts, 'path'). */
  private async inside(name: string): Promise<string> {
    const title = (await this.b.look()).title.replace(/ [-–—] (File Explorer|Datei-Explorer|Explorer)$/i, '').replace(/ and \d+ more tabs?$/i, ''), dir = this.b.dir(title); if (!dir) throw new Replan(`I do not know where the folder "${title.slice(0, 60)}" lies.`);
    const all = (await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => [])).filter((e) => !/^[.$~]/.test(e.name)), m = pick(clean(name), all.map((e) => ({ names: [e.name, ...(e.isFile() ? [e.name.replace(/\.\w{2,5}$/, '')] : [])], e }))); if (m.kind === 'many') throw new Unsure(`Which one do you mean: ${m.items.slice(0, 4).map((i) => i.e.name).join(', ')}?`); if (m.kind === 'none') throw new Replan(`There is no "${name}" in this folder.`);
    await this.b.step({ do: 'path', path: dir + m.item.e.name + (m.item.e.isDirectory() ? dir.at(-1) : '') }); return `Opened ${m.item.e.name}.`;
  }
  /** After the window said that a file is there already. The yes for that is asked by the gate. */
  private async over(): Promise<string> { const l = await this.b.look(); if (!/^confirm save as$/i.test(l.title) && !l.controls.some((c) => /already exists/i.test(c.name))) throw new Replan('No window asks whether to replace a file.'); await this.b.named({ do: 'press', at: { name: 'Yes', role: 'button' } }); return 'Done. The old file is replaced.'; }

  /* ---------- Paint ---------- */
  private easel: ReadonlySet<string> = new Set(); private rest?: P; /** the tool this order chose last */ private held?: string | undefined; /** the window as it was at the last look of this order: the tools and which of them is chosen */ private seen?: Look; /** something was pressed since, so only the places in it are still true */ private stale = false;
  /** False: it was pressed, but this Paint does not tell which one is chosen. The helper waits only a moment after a press, so "nothing changed" is looked at again: a picker that says something else is chosen stops the work.
   * Pressed with the mouse, at its place: the tools of the new Paint answer "done" to UI Automation and do nothing. The first click after a window came forward can be lost, so one that did not take is given once more. A click at a place is free only on the tools (review.ts, painting); a colour is therefore pressed by its name first, and the click after that asks. */
  private async tool(re: RegExp, what: string): Promise<boolean> {
    if (this.held === what) return true; this.held = undefined; const did = (v: boolean): boolean => { if (v && !/^the (?:colour|paint pot)/.test(what)) this.held = what; return v; }; // Paint keeps its tool until another one is chosen, and between two strokes nobody else chooses
    const pick = (l: Look): Control | undefined => l.controls.find((c) => /^(button|splitbutton|item|radio)\b/.test(c.role) && re.test(one(c.name))), tells = (l: Look): boolean => { const n = pick(l); return on(n) || /\boff\b/.test(n?.role ?? '') || (!!n?.box && l.controls.some((k) => k.ref !== n.ref && on(k) && !!k.box && k.role.split(' ')[0] === n.role.split(' ')[0] && Math.abs(k.box[1] - n.box![1]) < 60)); };
    for (let n = 0; ; n++) {
      const old = n ? undefined : this.seen, was = old ?? (await this.b.look()), c = pick(was); if (!c) throw new Replan(`I cannot find ${what} in Paint.`); if (on(c) && !(old && this.stale)) return did(true); // strokes move no button, so the last look is good for the whole drawing
      const b = c.box, moved = await this.b.draw({ do: 'press', at: b && (n || /^(line|rectangle|oval|fill)$/i.test(one(c.name))) ? { x: Math.round(b[0] + b[2] / 2), y: Math.round(b[1] + b[3] / 2) } : { ref: c.ref } }, this.easel).then(() => true, (e: unknown) => { still(e); return false; });
      this.stale = true; if (!tells(was)) return moved; // this Paint shows of none of them whether it is chosen: a look would tell nothing
      // Only what was pressed is asked again. The whole window is read when that does not say it.
      if (b) { const f = await this.b.control.desktop.fact({ do: 'press', at: { x: Math.round(b[0] + b[2] / 2), y: Math.round(b[1] + b[3] / 2) } }, this.b.signal).catch((e: unknown) => { if (e instanceof Replan) return undefined; throw e; }); if (f?.on && re.test(one(f.name))) return did(true); }
      const l = (this.seen = await this.b.look()); this.stale = false; if (on(pick(l))) return did(true); if (!tells(l)) return moved; const late = await this.b.when((l) => on(pick(l)), 1000); if (late) { this.seen = late; this.stale = false; return did(true); } if (n) throw new Unsure(`Not finished: ${what} was not chosen in Paint.`);
    }
  }
  /** The new Paint has other names for two of them. */
  private colour(name: string): Promise<boolean> { return this.tool(({ Blue: /^(blue|indigo)$/i, Pink: /^(pink|rose)$/i } as Record<string, RegExp>)[name] ?? new RegExp(`^${name}$`, 'i'), `the colour ${name.toLowerCase()}`); }
  /** The part of the sheet that can be seen. In the new Paint it has the id "image" in every language and is called "Using Rectangle tool on Canvas" in English; the list of the helper leaves it out, so it is asked for what lies at a few places in the window. A press on the grey beside it ends a shape: until then the next pull would move that shape instead of drawing. */
  private async sheet(): Promise<{ hwnd: string; at: [number, number, number, number] }> {
    let l = await this.b.look() /* first: it puts Jarvis's own page aside when the sentence was typed there */, win = await this.easelWindow(l); const id = String(win.hwnd), tools = (l: Look): boolean => l.controls.some((c) => /^(line|rectangle|fill|fill with colou?r)$/i.test(one(c.name)));
    this.held = undefined; const is = (c: { name: string; automationId?: string }): boolean => c.automationId === 'image' || /canvas$/i.test(one(c.name)), drawn = (l: Look): Control | undefined => l.controls.filter((c) => is(c) && c.box).sort((a, z) => z.box![2] * z.box![3] - a.box![2] * a.box![3])[0];
    if (!tools(l) && !drawn(l)) l = (await this.b.when((l) => tools(l) || !!drawn(l), 1500)) ?? l; // Paint was opened a moment ago: its window is there before what is in it
    if (!tools(l)) { await this.b.step({ do: 'window', what: 'max', windowId: id }).catch(still); l = (await this.b.when(tools, 2500)) ?? l; win = await this.easelWindow(l); } // a small Paint folds its tools away
    /** The sheet may come after the tools, so there are two rounds. */
    const r = win.rect; let box = drawn(l)?.box; for (let n = 0; !box && n < 2; n++) {
      if (r) for (const [a, b] of [[0.5, 0.6], [0.5, 0.45], [0.35, 0.5], [0.65, 0.5], [0.5, 0.75], [0.2, 0.35]] as const) { const x = Math.round(r[0]! + r[2]! * a), y = Math.round(r[1]! + r[3]! * b), f = await this.b.control.desktop.fact({ do: 'drag', from: { x, y }, to: { x: x + 1, y } }, this.b.signal).catch((e: unknown) => { if (e instanceof Replan) return undefined; throw e; }); if (f && is(f) && f.ticket.windowId === id && f.ticket.box) { box = f.ticket.box; break; } }
      if (!box && !n) box = drawn((await this.b.when((l) => !!drawn(l), 1500)) ?? l)?.box;
    }
    if (!box) throw new Replan('I cannot see the sheet of Paint.');
    this.seen = l; this.stale = false; const [x, y, wide, high] = box; this.easel = new Set([id]); this.rest = r && r[0]! + r[2]! - (x + wide) > 60 ? [Math.round(x + wide + 30), Math.round(y + high * 0.6)] : r && r[1]! + r[3]! - (y + high) > 90 ? [Math.round(x + wide * 0.6), Math.round(y + high + 25)] : undefined; return { hwnd: id, at: box };
  }
  private async easelWindow(l: Look): Promise<Win> { const win = (await this.b.control.desktop.windows()).windows.find((x) => String(x.hwnd) === l.windowId); if (!win || !/^mspaint\.exe$/i.test(win.app)) throw new Replan('I cannot see the sheet of Paint.'); return win; }
  private async draw(shape: Shape, colour?: string): Promise<string> {
    const { hwnd, at: [x, y, w, h] } = await this.sheet(), s = Math.min(w, h) * 0.8, cx = x + w / 2, cy = y + h / 2, p = (a: number, b: number): P => [Math.round(cx + a * s), Math.round(cy + b * s)]; if (s < 60) throw new Replan('The sheet of Paint is too small on the screen.'); if (colour) await this.colour(colour);
    const line = async (...ps: P[]): Promise<void> => { await this.tool(/^line$/i, 'the line'); await this.pulls(ps.slice(1).map((q, i) => [ps[i]!, q])); }, box = async (...l: [P, P][]): Promise<void> => { await this.tool(/^rectangle$/i, 'the rectangle'); await this.pulls(l); }, round = async (a: P, b: P): Promise<void> => { await this.tool(/^(oval|ellipse)$/i, 'the oval'); await this.pulls([[a, b]]); }; let inside = p(0, 0);
    switch (shape) {
      case 'house': await box([p(-0.32, -0.08), p(0.32, 0.42)], [p(-0.07, 0.16), p(0.09, 0.42)], [p(-0.24, 0.04), p(-0.12, 0.16)]); await line(p(-0.32, -0.08), p(0, -0.44), p(0.32, -0.08)); /* the wall is its third side */ inside = p(0.2, 0.3); break;
      case 'line': await line(p(-0.4, 0), p(0.4, 0)); break; case 'rectangle': await box([p(-0.45, -0.25), p(0.45, 0.25)]); break; case 'square': await box([p(-0.3, -0.3), p(0.3, 0.3)]); break; case 'circle': await round(p(-0.3, -0.3), p(0.3, 0.3)); break; case 'triangle': await line(p(0, -0.35), p(0.36, 0.3), p(-0.36, 0.3), p(0, -0.35)); break;
      case 'star': { const q = [...Array(10).keys()].map((i): P => { const r = i % 2 ? 0.16 : 0.42, g = (i * Math.PI) / 5 - Math.PI / 2; return p(r * Math.cos(g), r * Math.sin(g)); }); await line(...q, q[0]!); break; }
      case 'sun': await round(p(-0.18, -0.18), p(0.18, 0.18)); await this.tool(/^line$/i, 'the line'); await this.pulls([...Array(8).keys()].map((i): [P, P] => { const g = (i * Math.PI) / 4; return [p(0.24 * Math.cos(g), 0.24 * Math.sin(g)), p(0.4 * Math.cos(g), 0.4 * Math.sin(g))]; })); break;
      case 'tree': await box([p(-0.05, 0.12), p(0.05, 0.44)]); await round(p(-0.26, -0.42), p(0.26, 0.14)); inside = p(0, -0.15); break;
    } Worker.last = { hwnd, inside, run: this.b.signal, until: Date.now() + 1500, at: this.seen }; return `Done. I drew a ${shape}.`;
  }
  /** All strokes with one tool in as few calls to the helper as possible, and no look between them. After each one a press and release on the grey beside the sheet, which ends the shape. What the helper did not do in a call, because something lies differently now, is done alone and judged anew. */
  private async pulls(l: [P, P][]): Promise<void> {
    const pull = ([a, b]: [P, P], ms: number): Step => ({ do: 'drag', from: { x: a[0], y: a[1] }, to: { x: b[0], y: b[1] }, ms }), all = l.flatMap((x) => [pull(x, 40), ...(this.rest ? [pull([this.rest, this.rest], 8)] : [])]);
    for (let i = 0; i < all.length; ) { const r = await this.b.many(all.slice(i, i + 24), this.easel); i += r.n; if (r.err && !(r.err instanceof Replan)) throw r.err; if (i < all.length && (r.err || !r.n)) await this.b.draw(all[i++]!, this.easel); }
  }
  private async fill(colour: string): Promise<string> { const l = Worker.last, goes = !!l?.at && l.run === this.b.signal && Date.now() < l.until && String((await this.b.control.desktop.windows()).front) === l.hwnd; let [x, y]: P = l?.inside ?? [0, 0];
    if (goes) { this.seen = l.at!; this.stale = true; this.easel = new Set([l.hwnd]); } else { const { hwnd, at } = await this.sheet(); if (l?.hwnd !== hwnd) [x, y] = [Math.round(at[0] + at[2] / 2), Math.round(at[1] + at[3] / 2)]; } const sure = await this.colour(colour); await this.tool(/^(fill|flood fill|fill with colou?r)$/i, 'the paint pot'); await this.b.draw({ do: 'drag', from: { x, y }, to: { x: x + 1, y }, ms: 30 }, this.easel); return sure ? `Done. ${colour}.` : `I picked ${colour.toLowerCase()} and filled it. Paint does not tell me its colour, so please have a look.`; }

  /* ---------- Word ---------- */
  private async mark(part: Part): Promise<void> { if (part === 'here') return; const ks = part === 'all' ? ['ctrl+a'] : part === 'title' ? ['ctrl+home', 'shift+end'] : ['ctrl+end', 'shift+home']; await this.b.calm({ do: 'keys', chord: ks[0]! }); for (const k of ks.slice(1)) await this.b.step({ do: 'keys', chord: k }); }
  private async dress(a: Extract<WorkAct, { what: 'look' }>): Promise<string> {
    if (officeApp(await this.b.look()) !== 'word') throw new Replan('Word is not in front.'); await this.mark(a.part); const did = await this.looks(a, 'Word'); await this.b.step({ do: 'keys', chord: 'ctrl+end' }); /* so that the next words do not land on what is marked */ return `Done. ${did}.`;
  }
  /** Bold, italic, underlined and the size of what is marked: the same buttons in Word and PowerPoint. */
  private async looks(a: Looks, app: string): Promise<string> {
    const did: string[] = [];
    for (const [k, id] of [['bold', 'Bold'], ['italic', 'Italic'], ['underline', 'Underline']] as const) if (a[k]) { const c = ribbon(await this.b.look(), id); if (!c) throw new Replan(`I cannot find ${id} in ${app}.`); if (!on(c)) { await this.press(c); if (!(await this.b.when((l) => { const n = ribbon(l, id); return !!n && (on(n) || !/\b(on|off)\b/.test(n.role)); }, 1500))) throw new Unsure(`Not finished: ${id} did not change.`); } did.push(k); }
    if (a.size) { const f = fontSize(await this.b.look()), was = parseFloat(f?.value ?? ''); if (!f) throw new Replan(`I cannot find the font size in ${app}.`); const n = typeof a.size === 'number' ? a.size : Number.isNaN(was) ? 20 : a.size === 'more' ? Math.max(was + 4, Math.min(72, Math.round(was * 1.6))) : Math.max(6, Math.round(was * 0.75)); await this.b.step({ do: 'type', into: { ref: f.ref }, text: String(n), replace: true }); await this.b.step({ do: 'keys', chord: 'enter' }); if (!(await this.b.when((l) => parseFloat(fontSize(l)?.value ?? '') === n, 1500))) throw new Unsure('Not finished: the font size shows something else than I set.'); did.push(`size ${n}`); }
    return did.join(', ');
  }

  /* ---------- Excel ---------- */
  private async range(from: string, to: string): Promise<void> { await this.at(from, `${from}:${to}`); }
  /** Goes to a cell or marks a block, and gives back the look that proves it. By the Name Box, or without one by Excel's own window "Go To". */
  private async at(a: string, all = a, l?: Look): Promise<Look> {
    if (!all.split(':').every((x) => cellAddr(x))) throw new Unsure('Say the cells as A1 to B4.'); l ??= await this.b.look(); locked(l); const n = nameBox(l), field = (l: Look): Control | undefined => (/^(go to|gehe zu|ir a|atteindre)$/i.test(l.title) ? l.controls.find((c) => /^edit\b/.test(c.role)) : undefined);
    if (n) await this.b.step({ do: 'type', into: { ref: n.ref }, text: all, replace: true }); else { await this.b.step({ do: 'keys', chord: 'f5' }); const g = field((await this.b.when((l) => !!field(l), 2000)) ?? l); if (!g) throw new Replan('I cannot find the Excel Name Box.'); await this.b.step({ do: 'type', into: { ref: g.ref }, text: all, replace: true }); } await this.b.step({ do: 'keys', chord: 'enter' });
    if (n) for (const end = Date.now() + 150; Date.now() < end; await this.b.pause(10)) { const at = await this.b.control.desktop.cursor(this.b.signal), c = at?.control; if (at && c && at.hwnd === l.windowId && (c.automationId ?? c.aid) === a) return { ...l, controls: l.controls.map((x) => { const { focused: _, ...y } = x; return x.ref === c.ref ? c : y; }) }; } // the cursor stands on that cell: nothing else of the window has changed, so it is not read again
    const there = await this.b.when((l) => { const c = cell(l, a); return on(c) || !!c?.focused || nameBox(l)?.value?.toUpperCase() === a; }, 1500); if (!there) throw new Unsure(`Excel did not go to ${a}.`); return there;
  }
  private async total(from: string, to: string, into: string): Promise<string> {
    const n = (l: Look, a: string): number => parseFloat((cell(l, a)?.value ?? '').replace(/[,\s\u00a0₹$€£]/g, '')), l = await this.b.look(), list = cells(from, to), sum = list.reduce((s, a) => s + (Number.isNaN(n(l, a)) ? 0 : n(l, a)), 0);
    if (list.includes(into)) throw new Unsure(`${into} is one of the cells you want to add up. Tell me another one.`); if ((cell(l, into)?.value ?? '').trim()) throw new Unsure(`Something stands in ${into} already. Tell me an empty cell.`); await this.at(into);
    const bar = (await this.b.look()).controls.find((c) => (c.automationId ?? c.aid) === 'FormulaBar' || /^formula bar$/i.test(c.name)); if (!bar) throw new Replan('I cannot find the Excel formula bar.'); await this.b.step({ do: 'type', into: { ref: bar.ref }, text: `=SUM(${from}:${to})`, replace: true }); await this.b.step({ do: 'keys', chord: 'enter' });
    let got = NaN; if (!(await this.b.when((l) => { got = n(l, into); return Math.abs(got - sum) < 0.005 || (!list.every((a) => cell(l, a)) && !Number.isNaN(got)); }, 2000))) throw new Unsure(Number.isNaN(got) ? `Not finished: nothing stands in ${into}.` : `Not finished: ${into} shows ${got}, and I make it ${sum}.`); return `Done. ${into} is ${got}.`;
  }
  private async sort(from: string, to: string, down: boolean): Promise<string> {
    await sorting(this.b, down, await this.at(from, `${from}:${to}`)); return 'Done. It is sorted.';
  }
  private async chart(from: string, to: string): Promise<string> { return charted(this.b, await this.at(from, `${from}:${to}`)); }
}
/** Every cell of a block, at most a thousand. */
export function cells(from: string, to: string): string[] {
  const at = (a: string): [number, number] => { const m = /^([A-Z]+)(\d+)$/.exec(a)!; return [[...m[1]!].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0), +m[2]!]; }, col = (n: number): string => (n > 0 ? col(Math.floor((n - 1) / 26)) + String.fromCharCode(65 + ((n - 1) % 26)) : ''), [a, b] = [at(from), at(to)], out: string[] = [];
  for (let r = Math.min(a[1], b[1]); r <= Math.max(a[1], b[1]) && out.length < 1000; r++) for (let c = Math.min(a[0], b[0]); c <= Math.max(a[0], b[0]); c++) out.push(col(c) + r); return out;
}
