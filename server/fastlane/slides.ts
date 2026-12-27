/**
 * PowerPoint: "make a new slide called Costs with three points: rent, food and travel", "write the title Our trip", "next slide", "start the slide show".
 * It works with the keys Microsoft describes (Ctrl+M, Ctrl+Enter, Page Down, F5, Ctrl+Shift+D) and goes into a text field by pressing it. How the real PowerPoint calls the fields of a slide is not proven (docs/research/windows-apps.md): TITLE, SUB and BODY below are a guess until it was seen.
 * What stands on a slide is data: it is only compared with what was typed. When the slide cannot be read back, that is said, never "Done".
 */
import type { Control, Look } from '../../shared/index.ts';
import { isOwnPage } from '../screen/desktop.ts';
import { Replan } from '../screen/types.ts';
import type { Act, Ctx, Hit } from './grammar.ts';
import { pasted } from './paste.ts';
import { borrowed, pairs } from './sheets.ts';
import { asSaid } from './text.ts';
import { Unsure } from './web.ts';
import { LOOK, looksOf, type Bench, type Looks } from './works.ts';

export type SlideField = 'title' | 'subtitle' | 'points';
export type SlideAct = /** words into a field of the slide in front */ { do: 'work'; what: 'words'; where: SlideField; lines: string[] } | /** a new slide after this one */ { do: 'work'; what: 'leaf'; title?: string; points?: string[] }
  | { do: 'work'; what: 'turn'; to: 'next' | 'back' | 'first' | 'last' | number } | /** the show on the full screen */ { do: 'work'; what: 'show'; how: 'start' | 'here' | 'end' } | /** a picture of the owner on the slide: the newest, or the one of this name */ { do: 'work'; what: 'picture'; name?: string } | /** a real table on the slide */ { do: 'work'; what: 'plate'; /** without: the table that was just read in Excel */ rows?: string[][] } | /** how a text of the slide looks */ ({ do: 'work'; what: 'style'; where: SlideField } & Looks) | /** a second one of the slide in front */ { do: 'work'; what: 'twin' };

const DO = '(?:karo|karna|kar do|kardo|kar de|kar dena)', BIN = '(?:banao|bana do|banana)', NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, ek: 1, do: 2, teen: 3, char: 4, paanch: 5 }, N = `(\\d{1,2}|${Object.keys(NUM).join('|')})`, count = (s: string): number => NUM[s] ?? +s;
const MORE = /\b(?:and|then|aur|phir) (?:then |please )?(?:send|mail|email|e-mail|message|whatsapp|post|share|upload|save|delete|remove|open|close|print|insert|start|run|play|show|copy|duplicate|move|go|export|bhejo|bhej do|kholo|hatao|save karo)\b/;
/** "rent, food and travel" as three points. The number that was said decides whether "and" parts the last two: "three points: rent, food and travel" and "two points: bed and breakfast, taxi". */
function points(s: string, said?: number): string[] | undefined {
  const by = (re: RegExp): string[] => s.split(re).map((x) => x.trim().replace(/^(?:and|aur) /i, '')).filter(Boolean), commas = by(/\s*[,;]\s*/), all = by(/\s*[,;]\s*(?:and |aur )?|\s+(?:and|aur)\s+/i), l = said === undefined ? all : [commas, all].find((l) => l.length === said) ?? by(/(?:\s|,|;)+(?:(?:and|aur)\s+)?/); /* heard without commas: one word each */
  return !l.length || l.length > 12 || (said !== undefined && l.length !== said) || l.some((x) => x.length > 200) ? undefined : l.map((x) => x.replace(/[.]$/, '')).map((x) => x[0]!.toUpperCase() + x.slice(1));
}
export function slides(t: string, raw: string, x: Ctx): Hit | undefined {
  if ((x.open.find((w) => !w.mine)?.app ?? '').toLowerCase().replace(/\.exe$/, '') !== 'powerpnt') return undefined;
  let m!: RegExpExecArray; const R = (re: string): boolean => { const k = new RegExp(`^(?:${re})$`).exec(t); if (k) m = k; return !!k; }, hit = (a: SlideAct, tag = 'work'): Hit => ({ kind: 'do', lane: 'instant', acts: [a] satisfies Act[], tag }), own = (s: string): string => { const n = asSaid(raw, s).trim().replace(/^["“'](.+)["”']$/, '$1').replace(/[.]$/, ''); return n ? n[0]!.toUpperCase() + n.slice(1) : n; };
  if (MORE.test(t)) return undefined; // a second order is hidden in it: nobody writes that on a slide
  const NEW = '(?:(?:make|create|add|insert|start) )?(?:a |an |one )?(?:new|another) slide', WITH = `(?:with|and write|and) (?:the |these )?(?:${N} )?(?:bullet )?(?:points?|bullets?|lines?)(?: |: ?)(.+)`;
  if (R(NEW) || R(`(?:ek )?(?:naya|nayi|new) slide(?: ${BIN})?`)) return hit({ do: 'work', what: 'leaf' });
  if (R(`${NEW} ${WITH}`)) { const p = points(asSaid(raw, m[2]!), m[1] ? count(m[1]) : undefined); return p && hit({ do: 'work', what: 'leaf', points: p }); }
  if (R(`${NEW} (?:called|named|titled|with the title|about) (.+?) ${WITH}`)) { const p = points(asSaid(raw, m[3]!), m[2] ? count(m[2]) : undefined); return p && hit({ do: 'work', what: 'leaf', title: own(m[1]!), points: p }); }
  if (R(`${NEW} (?:called|named|titled|with the title|about) (.+)`) || R(`(?:ek )?(?:naya|nayi|new) slide ${BIN} (.+?) (?:naam se|naam ka|naam)`)) return m[1]!.length < 80 ? hit({ do: 'work', what: 'leaf', title: own(m[1]!) }) : undefined;
  if (R(`(?:write|add|put|type) (?:the |these )?(?:${N} )?(?:bullet )?(?:points?|bullets?)(?: |: ?)(.+)`)) { const p = points(asSaid(raw, m[2]!), m[1] ? count(m[1]) : undefined); return p && hit({ do: 'work', what: 'words', where: 'points', lines: p }); }
  if (R(`(?:make|turn) (?:the )?(sub ?title|title|heading|points|bullets|text) (${LOOK}(?:(?:,| and|, and) ${LOOK})*)`) || R(`(sub ?title|title|heading|points)(?: ko)? (${LOOK}(?: aur ${LOOK})*) ${DO}`)) return hit({ do: 'work', what: 'style', where: /^sub/.test(m[1]!) ? 'subtitle' : /^(?:title|heading)/.test(m[1]!) ? 'title' : 'points', ...looksOf(m[2]!) });
  if (R('(?:write|make|set|put|type|change|add) (?:the |a )?(sub ?title|title|heading)(?: (?:of|on) (?:this|the) slide)?(?: (?:to|as))?(?: |: ?)(.+)') || R('(?:the )?(sub ?title|title|heading)(?: of (?:this|the) slide)? (?:is|should be) (.+)') || R(`(sub ?title|title|heading)(?: me| mein)? (.+?) (?:likho|likh do|rakho|${DO})`)) return /^(?:bold|bigger|larger|smaller|italic|underlined?|red|blue|green|yellow|black|white|orange|purple|pink|size \d|mota|bada|chhota)\b/.test(m[2]!) || m[2]!.length > 120 ? undefined : hit({ do: 'work', what: 'words', where: /^sub/.test(m[1]!) ? 'subtitle' : 'title', lines: [own(m[2]!)] });
  if (R('(?:(?:go to|show|open) )?(?:the )?(next|previous|last|first) slide') || R('go (back) (?:a|one) slide') || R(`(agli|pichhli|pichli|pehli|aakhri) slide(?: (?:pe jao|par jao|dikhao|kholo))?`)) return hit({ do: 'work', what: 'turn', to: /next|agli/.test(m[1]!) ? 'next' : /prev|back|pich/.test(m[1]!) ? 'back' : /first|pehli/.test(m[1]!) ? 'first' : 'last' }, 'key');
  if (R(`(?:go to |show |open )?slide (?:number )?${N}(?: (?:pe jao|par jao|dikhao|kholo))?`)) return hit({ do: 'work', what: 'turn', to: count(m[1]!) }, 'key');
  if (R('(?:start|begin|play|show|run|open) (?:the |my )?(?:slide ?show|presentation|show)(?: (from (?:here|this slide)|from the (?:start|beginning)))?') || R(`(?:slide ?show|presentation) (?:shuru|chalu|start) ${DO}`)) return hit({ do: 'work', what: 'show', how: /here|this/.test(m[1] ?? '') ? 'here' : 'start' }, 'key');
  if (R('(?:end|stop|close|leave|exit|finish) (?:the |my )?(?:slide ?show|presentation show|show)') || R(`(?:slide ?show|show) (?:band|khatam|bandh|stop) ${DO}`)) return hit({ do: 'work', what: 'show', how: 'end' }, 'key');
  const PIC = '(?:picture|photo|image|pic|photograph|tasveer)', PUT = '(?:insert|put|add|place|paste)', HERE = `(?: (?:on|in|into|onto|to) (?:this|the) (?:slide|presentation)| here)?`;
  if (R(`${PUT} (?:the |my )?(?:newest|latest|last|most recent) ${PIC}${HERE}`) || R(`(?:sabse )?(?:nayi|naya|latest|aakhri) (?:wali |wala )?${PIC} (?:lagao|laga do|daalo|dalo|daal do)`)) return hit({ do: 'work', what: 'picture' });
  if (R(`${PUT} (?:the |my |a )?${PIC} (?:called |named |of (?:the |my )?)?(.+?)${HERE}`) || R(`${PUT} (?:the |my )?(.+?) ${PIC}${HERE}`) || R(`(.+?) (?:wali |wala |ki |ka )?${PIC} (?:lagao|laga do|daalo|dalo|daal do)`)) return m[1]!.length > 60 || /^(?:it|this|that|a|an|new|some|any)$/.test(m[1]!) ? undefined : hit({ do: 'work', what: 'picture', name: m[1]! });
  if (R(`(?:make|create|insert|add|put|build)(?: me)? (?:a |the )?(?:new )?table(?: (?:with|of|for) (?:the )?(?:columns? )?([a-z]+) and ([a-z]+))?(?::| with| of)? ?(.*\\d.*?)${HERE}`)) { const l = pairs(asSaid(raw, m[3]!)), cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1); return l && hit({ do: 'work', what: 'plate', rows: [m[1] && m[2] ? [cap(m[1]), cap(m[2])] : ['Item', 'Amount'], ...l] }); }
  if (R('(?:copy|duplicate|double) (?:this|the) slide') || R(`(?:is |iss )?slide (?:ko |ki )?(?:copy|duplicate) ${DO}`)) return hit({ do: 'work', what: 'twin' });
  return undefined;
}

const one = (s: string): string => s.replace(/\s+/g, ' ').trim(), low = (s: string): string => one(s).replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/[–—]/g, '-').toLowerCase();
const TITLE = /^(?:cent(?:er|re)ed )?title\b/i, SUB = /^sub ?title\b/i, BODY = /^(?:content|text|body|vertical text)\b.*\bplaceholder\b|^outline\b/i;
const text = (c: Control): boolean => /^(?:edit|document|textbox)\b/.test(c.role) && !c.secret;
const field = (l: Look, w: SlideField): Control | undefined => { const f = (re: RegExp): Control | undefined => { const a = l.controls.filter((c) => text(c) && re.test(one(c.name))); return a.length ? a[0] : undefined; }; return w === 'title' ? f(TITLE) : w === 'subtitle' ? f(SUB) ?? f(BODY) : f(BODY) ?? f(SUB); };
/** "Slide 2 of 4" stands in the bar below; without it the marked one in the list on the left tells. */
export function at(l: Look): { n: number; of?: number } | undefined {
  for (const c of l.controls) { const m = /\bslide (\d+) of (\d+)\b/i.exec(`${c.name} ${c.value ?? ''}`); if (m && !text(c)) return { n: +m[1]!, of: +m[2]! }; }
  const on = l.controls.filter((c) => /^(?:item|tab)\b.*\bselected\b/.test(c.role)).map((c) => /^slide (\d+)\b/i.exec(one(c.name))).filter(Boolean); return on.length === 1 ? { n: +on[0]![1]! } : undefined;
}
export class Slides {
  private b: Bench; private looks: (a: Looks) => Promise<string>; constructor(b: Bench, looks: (a: Looks) => Promise<string>) { this.b = b; this.looks = looks; }
  async run(a: SlideAct): Promise<string> { switch (a.what) { case 'words': return this.write(a.where, a.lines); case 'leaf': return this.leaf(a.title, a.points); case 'turn': return this.turn(a.to); case 'show': return this.show(a.how); case 'twin': return this.twin(); case 'picture': return this.picture(a.name); case 'style': { const l = await this.edits(), c = await this.enter(a.where, l); if (!one(c.value ?? '')) throw new Unsure('Nothing is written there yet.'); await this.key('ctrl+a'); const did = await this.looks(a); await this.out(await this.b.look()); return `Done. ${did}.`; } case 'plate': { const rows = a.rows ?? borrowed(); if (!rows) throw new Replan('I have no table to put there.'); return this.paste({ rows, colour: '1F4E9E' }, /^table\b/i, 'table'); } } }
  private key(k: string): Promise<unknown> { return this.b.step({ do: 'keys', chord: k }); }
  /** The window the show runs in fills the screen and has a class of its own. A typed order leaves Jarvis's own page in front: then the one behind it counts. */
  private async running(): Promise<boolean> { const w = await this.b.control.desktop.windows(), top = w.windows.find((x) => x.hwnd === w.front), on = top && isOwnPage(top) ? w.windows.find((x) => !x.min && !isOwnPage(x)) : top; return !!on && /^screenclass$/i.test(on.class); }
  private async edits(): Promise<Look> { if (await this.running()) throw new Unsure('The slide show is running. End it first, then I can write.'); return this.b.look(); }
  /** The cursor into this field, by pressing it. */
  private async enter(w: SlideField, l: Look): Promise<Control> {
    const c = field(l, w); if (!c) throw new Replan('I cannot find the text fields of this slide.'); const has = (l: Look): boolean => !!field(l, w)?.focused; if (!has(l)) { await this.b.step({ do: 'press', at: { ref: c.ref } }); if (!(await this.b.when(has, 1500))) throw new Unsure('The cursor did not go into the text of the slide, so I wrote nothing.'); } return c;
  }
  private async fill(lines: string[]): Promise<void> { for (const [i, s] of lines.entries()) { if (i) await this.key('enter'); await this.b.step({ do: 'type', text: s, replace: false }); } }
  /** Reads the field again. The program may put capitals and its own quotes. */
  private async stands(w: SlideField, lines: string[]): Promise<boolean> { const want = low(lines.join(' ')); return !!(await this.b.when((l) => low(field(l, w)?.value ?? '').endsWith(want), 2000)); }
  private async write(w: SlideField, lines: string[]): Promise<string> {
    const l = await this.edits(), c = await this.enter(w, l), was = one(c.value ?? ''); if (was && w === 'points') { await this.key('ctrl+end'); await this.key('enter'); } else if (was) await this.key('ctrl+a'); // a title is written anew, and that asks; points come under the ones that stand there
    await this.fill(lines); if (!(await this.stands(w, lines))) throw new Unsure('I typed it, but the slide shows something else. Please have a look.'); return 'Done.';
  }
  private async leaf(title?: string, list?: string[]): Promise<string> {
    const l = await this.edits(), was = at(l); await this.key('ctrl+m'); const next = await this.b.when((l) => { const n = at(l); return was && n ? n.n === was.n + 1 && (n.of === undefined || was.of === undefined || n.of === was.of + 1) : !was && !!field(l, 'title') && !one(field(l, 'title')!.value ?? ''); }, 2500); if (!next) throw new Unsure('Not finished: I see no new slide.');
    if (title) { await this.enter('title', next); await this.fill([title]); } if (list) { if (title) await this.key('ctrl+enter'); else await this.enter('points', next); await this.fill(list); }
    if ((title && !(await this.stands('title', [title]))) || (list && !(await this.stands('points', list)))) throw new Unsure('The new slide is there, but it shows something else than I typed. Please have a look.'); return 'Done.';
  }
  /** Out of the text: in a text the keys for pages move the cursor, and what is pasted goes between the words. */
  private async out(l: Look): Promise<Look> { for (let i = 0; i < 2 && l.controls.some((c) => text(c) && c.focused); i++) { await this.key('esc'); l = (await this.b.when((l) => !l.controls.some((c) => text(c) && c.focused), 500)) ?? l; } return l; }
  private async picture(name?: string): Promise<string> {
    const r = await this.b.tool('find_files', { type: 'picture', max: 5, ...(name ? { name } : {}) }), at = r.text.indexOf('{"files"'), files = r.ok && at >= 0 ? (JSON.parse(r.text.slice(at, r.text.lastIndexOf('}') + 1)) as { files: { path: string }[] }).files.map((f) => f.path) : [], stem = (f: string): string => low(f.split(/[\\/]/).pop()!.replace(/\.\w+$/, '')), same = name ? files.filter((f) => stem(f) === low(name)) : [], pick = same[0] ?? (name && files.length > 1 ? undefined : files[0]);
    if (!files.length) throw new Unsure(name ? `I find no picture called ${name}.` : 'I find no picture in your folders.'); if (!pick) throw new Unsure(`I find ${files.length} pictures with that name. Say the whole name of one.`); return this.paste({ picture: pick }, /^(?:picture|image|graphic|photo)\b/i, 'picture');
  }
  /** One key instead of a walk through the ribbon and the window for files, whose names differ from version to version. What comes onto the slide is counted before and after. */
  private async paste(what: { picture: string } | { rows: string[][]; colour?: string }, is: RegExp, name: string): Promise<string> {
    const many = (l: Look): number => l.controls.filter((c) => is.test(one(c.name)) && !/^(?:button|menuitem|tab|splitbutton|menu|combo)\b/.test(c.role) || (/^image\b/.test(c.role) && name === 'picture')).length, l = await this.out(await this.edits()), was = many(l);
    if (!(await pasted(this.b, what, `I cannot copy the ${name}, so nothing was changed.`, () => this.b.when((l) => many(l) > was, 4000)))) throw new Unsure(`I pasted the ${name}, but I cannot see it on the slide. Please have a look.`); return 'Done.';
  }
  private async turn(to: Extract<SlideAct, { what: 'turn' }>['to']): Promise<string> {
    if (await this.running()) { if (to !== 'next' && to !== 'back') { await this.key(to === 'first' ? 'home' : 'end'); return 'Done.'; } await this.key(to === 'next' ? 'pagedown' : 'pageup'); return 'Done.'; }
    let l = await this.b.look(); const now = at(l); if (!now) throw new Replan('I cannot see which slide is in front.'); const goal = to === 'next' ? now.n + 1 : to === 'back' ? now.n - 1 : to === 'first' ? 1 : to === 'last' ? now.of ?? NaN : to;
    if (goal < 1 || (now.of !== undefined && goal > now.of)) throw new Unsure(to === 'next' ? 'This is the last slide.' : to === 'back' ? 'This is the first slide.' : `There is no slide ${goal}.`); if (goal === now.n) return `This is slide ${goal}.`; if (Number.isNaN(goal) || Math.abs(goal - now.n) > 60) throw new Replan('I cannot see how many slides there are.');
    l = await this.out(l);
    for (let n = now.n; n !== goal; n += Math.sign(goal - n)) await this.key(goal > n ? 'pagedown' : 'pageup'); if (!(await this.b.when((l) => at(l)?.n === goal, 2000))) throw new Unsure('Not finished: another slide is in front.'); return `Slide ${goal}.`;
  }
  private async show(how: 'start' | 'here' | 'end'): Promise<string> {
    const wait = async (on: boolean): Promise<boolean> => { for (const end = Date.now() + 5000; Date.now() < end; ) { if ((await this.running()) === on) return true; await this.b.pause(60); } return false; }, runs = await this.running();
    if (how === 'end') { if (!runs) throw new Unsure('No slide show is running.'); await this.key('esc'); if (!(await wait(false))) throw new Unsure('Not finished: the slide show is still running.'); return 'Done.'; }
    if (runs) return 'It is running already.'; await this.key(how === 'here' ? 'shift+f5' : 'f5'); if (!(await wait(true))) throw new Unsure('Not finished: the slide show did not start.'); return 'Done.';
  }
  private async twin(): Promise<string> { const was = at(await this.edits()); if (!was) throw new Replan('I cannot see which slide is in front.'); await this.key('ctrl+shift+d'); if (!(await this.b.when((l) => { const n = at(l); return !!n && (n.of !== undefined && was.of !== undefined ? n.of === was.of + 1 : n.n === was.n + 1); }, 2500))) throw new Unsure('Not finished: I see no copy of the slide.'); return 'Done.'; }
}
