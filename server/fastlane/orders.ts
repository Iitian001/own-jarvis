/**
 * Several orders in one breath: "open iso republic dot com, search for waterfall, open the third picture and download it as blue lake".
 * Cut only when every piece is an order that a rule knows by itself; then they are done one after the other as if the owner had said them one by one, each through its own check. Anything else stays whole.
 */
import { loosen } from './loose.ts';
import { direct } from './direct-words.ts';
import { instant, later, notPlan, type Act, type Ctx } from './grammar.ts';
import { pageWords } from './page-words.ts';
import { split, splits, task } from './split.ts';
import { asSaid, clean, command } from './text.ts';
import { webTasks } from './web-tasks.ts';

const JOIN = /\s*[,;]\s*(?:(?:and then|after that|and|then|aur phir|aur|phir|uske baad)[\s,]+)?|\.\s+(?:(?:and then|after that|and|then|aur phir|aur|phir|uske baad)[\s,]+)?|\s+(?:and then|after that|and|then|aur phir|aur|phir|uske baad)\s+/gi;
const FREE = /^(?:(?:please|now) )?(?:type|write|right|likho|note)\b|\b(?:me|mein) (?:likho|likh do|type karo)\b/i, SIDED = /^(?:on|in|at) (?:the |my )?(?:(?:top|upper|bottom|lower) )?(?:left|right)\b/i, ENDS = /\b(?:on|in|at) (?:the |my )?(?:(?:top|upper|bottom|lower) )?(?:left|right)(?: (?:one|side|window|corner))?[.!]?$/i;
/** Written into a field that is named at the end: there the text is over. */
const BOX = /\b(?:in|into) (?:the |my )?\S+(?: \S+){0,2} (?:box|field)$/i;
const FORM = /\b(?:fill|complete)(?: in| out| up)? (?:this |the |that |my )?(?:\w+ )?form\b.*$|\bform (?:bharo|bhar do)\b.*$/is;
/** The last words are an order about the text that was just written, and the text is over there: "write dear Priya and save it as arrival". */
const SAVES = /^save (?:it|this|that|(?:the|this|my) (?:letter|file|note|document|text))(?: (?:as|under|in|to) .+)?[.!]?$/i;
const FILE = new Set(['latest', 'moveIt', 'renameIt', 'which']), MOST = 6;

/** One piece as an order of its own, in the words that the lane is given; undefined when no rule knows it. */
function order(raw: string, x: Ctx, site: boolean): { text: string; site: boolean; /** what is in front once it is done: the next piece is meant for that */ x?: Ctx } | undefined {
  const s = loosen(raw.trim().replace(/[.!]+$/, '')), key = command(s); if (!key || notPlan(key)) return undefined;
  if (/ (?:and|then|aur|phir) (?:then )?(?:send|bhej\w*|mail|email) /.test(` ${key} `)) return undefined; const p = split(s, x); if (p?.do === 'on' && !p.sure && !task(p.words, x) && instant(p.words, x)?.kind !== 'do' && !pageWords(p.words)) return undefined; if (p) return p.do === 'start' ? undefined : { text: s, site: p.do === 'full' || p.do === 'big' };
  const seek = /^(?:search|look)(?: for)? (.+)$/.exec(key); if (seek && /[,;]/.test(s)) return undefined; if (seek && site && !/ (?:on|in) (?:this|the|google|youtube|amazon)\b| (?:in|on) (?:it|there|that)$/.test(key)) return { text: `${s} on this site`, site }; // what was opened just before is what is searched
  const hindi = /^(.+?) (?:search karo|search kar do|dhundo|dhoondo|khojo)$/.exec(key); if (hindi && site && !/\b(?:pe|par|me|mein)\b/.test(key)) return { text: `is site pe ${s}`, site };
  const h = instant(s, x); if (h?.kind === 'do' && h.acts.length) return { text: s, x: later(h.acts, x), site: h.acts.at(-1)!.do === 'site' || h.acts.at(-1)!.do === 'open' || (site && h.acts.every((a) => a.do === 'scroll')) }; if (h?.kind === 'which') return undefined;
  const d = direct(s); if (d && FILE.has(d.do)) return { text: s, site }; const a = pageWords(s); if (a && (a.sure || a.act === 'save' || (a.act === 'click' ? /^(?:click|press|tap|hit|open|download)\b/.test(key) : site && a.act !== 'fill')) /* "write a letter to my boss" is work for the model, no field */) return { text: s, site: site || a.act === 'click' };
  return undefined;
}

/** The orders in this sentence, in their order. undefined: it is one thing, or a piece of it is not known. */
export function orders(raw: string, x: Ctx): string[] | undefined {
  const said = raw.trim().replace(/^\W*(?:(?:hey|ok|okay|hi)\W+)?jarvis\W+/i, ''), key = command(said); if (said.length > 700 || said.includes('\n') || /\?\s*$/.test(said) || (notPlan(key) && !FORM.test(said))) return undefined;
  const form = FORM.exec(said); if (form) { if (!form.index) return undefined; const before = said.slice(0, form.index).replace(new RegExp(`(?:${JOIN.source})$`, 'i'), '').replace(/[\s,;.]+$/, ''), first = orders(before, x) ?? [order(before, x, false)?.text]; return first.some((f) => !f) ? undefined : [...(first as string[]), said.slice(form.index)]; } // what belongs to the form is cut on the page itself
  const joins = [...said.matchAll(JOIN)].map((m) => ({ at: m.index, end: m.index + m[0].length })).filter((j) => j.at > 0 && j.end < said.length); if (!joins.length || joins.length > 14) return undefined;
  const page = pageWords(said), field = page?.act === 'fill' && /\b(?:open|kholo|khol do)\b/i.test(page.into?.name ?? ''); /* "excel kholo, A1 me 40 likho" fills no field called "excel kholo A1" */ if (instant(said, x) || webTasks(said)?.length || (page && !field)) return undefined; if (splits(said, x)) return undefined; const whole = split(said, x); if (whole && whole.do !== 'start') { if (whole.do !== 'on' || FREE.test(whole.words)) return undefined; }
  const go = (from: number, n: number, site: boolean, x: Ctx): string[] | undefined => {
    if (n > MOST) return undefined; for (const j of joins) {
      if (j.at <= from) continue; const piece = said.slice(from, j.at), rest = said.slice(j.end); if (FREE.test(piece.replace(SIDED, '').trim()) && !SIDED.test(rest) && !ENDS.test(piece) && !BOX.test(piece) && !SAVES.test(rest)) continue; // what is written goes on until another side is named
      const o = order(piece, x, site); if (!o) continue; const more = go(j.end, n + 1, o.site, o.x ?? x); if (more) return [o.text, ...more];
    }
    if (!from) return undefined; const o = order(said.slice(from), x, site); return o && [o.text];
  };
  return go(0, 1, false, x);
}

/** The first words take back what is being done: "no, open BBC", "wait", "nahi ruko". */
export const takesBack = (s: string): boolean => /^\W*(?:(?:hey )?jarvis\W+)?(?:oh )?(?:no|nope|wait|dont|don't|do not|never ?mind|forget (?:it|that)|instead|sorry|nahi|nahin|mat|ruko|cancel)\b/i.test(s);

const NOT_THAT = /^(?:(?:oh|ok|okay) )*(?:(?:no|nope|nahi|nahin|sorry|oops|wait|arre) (?:(?:no|wait|weight|nahi|nahin|sorry) )*|(?=i mean))((?:i (?:meant|mean|said|wanted) |(?:make|change) (?:it|that) (?:to )?|it should be |should be |actually |rather )*)(.+)$/;
/** "No, I meant 1300" right after an order: the same order once more with the other value in it, and whether the first one is taken back before. undefined: he does not put that order right, or it is not clear how. */
export function corrected(raw: string, last: Act, x: Ctx): { undo: boolean; text: string } | undefined {
  const m = NOT_THAT.exec(clean(raw)); if (!m || m[2]!.split(' ').length > 6 || VERB.test(m[2]!)) return undefined; const value = asSaid(raw, m[2]!, true).replace(/[.!]+$/, '');
  if (last.do === 'office' && last.act === 'cell') { const at = /^(?:in )?(?:cell )?([a-z]{1,3}[1-9]\d{0,6})$/i.exec(value)?.[1]; if (at) return { undo: true, text: `put ${last.text} in ${at} in Excel` }; return /^[-+]?[\d.,]*\d%?$/.test(value) || (m[1] && value.split(' ').length < 4) ? { undo: true, text: `put ${value} in ${last.cell} in Excel` } : undefined; } // "no thanks" is no value
  if (['app', 'front', 'focus', 'path', 'folder'].includes(last.do)) { const h = instant(`open ${value}`, x); return h?.kind === 'do' && h.acts.length === 1 ? { undo: false, text: `open ${value}` } : undefined; } return undefined;
}

const TURN = /[\s,.;:–—-]*(?:\b(?:oh )?(?:no[, ]+wait(?:[, ]+no)?|no weight(?=\s*[,.;:–—-])|wait[, ]+no|no[, ]+no|no[, ]+sorry|sorry[, ]+no|scratch that|nahi[, ]+nahi|(?:arre[, ]+)?nahi[, ]+ruko|ruko[, ]+nahi|arre[, ]+nahi)\b|(?<=[,.;–—-]\s*)\b(?:sorry|i mean|i meant|actually|rather)\b)[\s,.;:–—-]*/gi;
const NAMING = /^(?:(?:please )?(?:call|name) it|(?:its name is|save it as|download it as)|iska naam) (.+)$/i, AS = /^(.*\b(?:as|call it|name it))\s+(.+)$/is, VERB = /^(?:open|play|search|find|look|download|save|scroll|click|press|pause|resume|mute|unmute|write|type|swap|make|close|move|rename|choose|select|tick|untick|set|change|put|go|show|zoom|add|fill|turn|start|remind)\b/i;
/**
 * A sentence that changes its mind in the middle: "... as green hills, no wait, call it blue lake". Only the words that were taken back go; the rest stays as it was said.
 * Text that is being written is left alone, since such words can belong to it. When it is not clear what was taken back, nothing is changed here.
 */
export function settled(raw: string): string {
  const all = [...raw.matchAll(TURN)].filter((m) => m.index > 0), m = all.at(-1); if (!m || all.length > 1 || (!/[,.;:–—-]/.test(m[0]) && !/^\s*(?:oh )?(?:no wait|no sorry|nahi ruko|arre nahi)/i.test(m[0]))) return raw; const before = raw.slice(0, m.index).trim(), after = raw.slice(m.index + m[0].length).trim().replace(/^(?:and|but|then) /i, ''); if (!before || !after || clean(after).split(' ').length > 14) return raw;
  const cut = [...before.matchAll(JOIN)].filter((j) => j.index > 0), last = cut.at(-1), head = last ? before.slice(0, last.index + last[0].length) : '', piece = last ? before.slice(last.index + last[0].length) : before; if (/\b(?:type|write|likho|message|mail|note|remind)\b/i.test(before)) return raw;
  const name = NAMING.exec(after); if (name) { const as = AS.exec(before); return as ? `${as[1]} ${name[1]}` : raw; }
  if (VERB.test(after)) return VERB.test(piece) || !last ? `${head}${after}` : raw; // the whole last order again
  const to = /^(.*\b(?:to|as|for|of|call it|name it|open|play|search|download|on|in))\s+(\S.*)$/is.exec(piece); return to ? `${head}${to[1]} ${after.replace(/^(?:to|as|for|of|on|in) (?=\S)/i, '')}` : raw; // only the last value
}
