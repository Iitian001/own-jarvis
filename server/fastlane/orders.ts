/**
 * Several orders in one breath: "open iso republic dot com, search for waterfall, open the third picture and download it as blue lake".
 * Cut only when every piece is an order that a rule knows by itself; then they are done one after the other as if the owner had said them one by one, each through its own check. Anything else stays whole.
 */
import { direct } from './direct-words.ts';
import { instant, notPlan, type Ctx } from './grammar.ts';
import { pageWords } from './page-words.ts';
import { split } from './split.ts';
import { clean, command } from './text.ts';
import { webTasks } from './web-tasks.ts';

const JOIN = /\s*[,;]\s*(?:(?:and then|after that|and|then|aur phir|aur|phir|uske baad)[\s,]+)?|\.\s+(?:(?:and then|after that|and|then|aur phir|aur|phir|uske baad)[\s,]+)?|\s+(?:and then|after that|and|then|aur phir|aur|phir|uske baad)\s+/gi;
const FREE = /^(?:(?:please|now) )?(?:type|write|likho|note)\b|\b(?:me|mein) (?:likho|likh do|type karo)\b/i, SIDED = /^(?:on|in|at) (?:the |my )?(?:(?:top|upper|bottom|lower) )?(?:left|right)\b/i, ENDS = /\b(?:on|in|at) (?:the |my )?(?:(?:top|upper|bottom|lower) )?(?:left|right)(?: (?:one|side|window|corner))?[.!]?$/i;
/** Written into a field that is named at the end: there the text is over. */
const BOX = /\b(?:in|into) (?:the |my )?\S+(?: \S+){0,2} (?:box|field)$/i;
const FILE = new Set(['latest', 'moveIt', 'renameIt', 'which']), MOST = 6;
/** "pause the one on the top right" is "pause the top right one". */
const point = (s: string): string => s.replace(/^(\S+(?: (?!the )\S+)?) (?:the )?(?:one|video|window|page) (?:on|in|at) (?:the )?((?:(?:top|upper|bottom|lower) )?(?:left|right))(?: (?:side|corner))?$/i, '$1 the $2 one');

/** One piece as an order of its own, in the words that the lane is given; undefined when no rule knows it. */
function order(raw: string, x: Ctx, site: boolean): { text: string; site: boolean } | undefined {
  const s = point(raw.trim().replace(/[.!]+$/, '')), key = command(s); if (!key || notPlan(key)) return undefined;
  const p = split(s, x); if (p) return p.do === 'start' ? undefined : { text: s, site: false };
  const seek = /^(?:search|look)(?: for)? (.+)$/.exec(key); if (seek && site && !/ (?:on|in) (?:this|the|google|youtube|amazon)\b/.test(key)) return { text: `${s} on this site`, site }; // what was opened just before is what is searched
  const hindi = /^(.+?) (?:search karo|search kar do|dhundo|dhoondo|khojo)$/.exec(key); if (hindi && site && !/\b(?:pe|par|me|mein)\b/.test(key)) return { text: `is site pe ${s}`, site };
  const h = instant(s, x); if (h?.kind === 'do' && h.acts.length) return { text: s, site: h.acts.at(-1)!.do === 'site' || h.acts.at(-1)!.do === 'open' || (site && h.acts.every((a) => a.do === 'scroll')) }; if (h?.kind === 'which') return undefined;
  const d = direct(s); if (d && FILE.has(d.do)) return { text: s, site }; const a = pageWords(s); if (a && (a.act !== 'click' || a.sure || /^(?:click|press|tap|hit|open|download)\b/.test(key))) return { text: s, site: site || a.act === 'click' };
  return undefined;
}

/** The orders in this sentence, in their order. undefined: it is one thing, or a piece of it is not known. */
export function orders(raw: string, x: Ctx): string[] | undefined {
  const said = raw.trim().replace(/^\W*(?:(?:hey|ok|okay|hi)\W+)?jarvis\W+/i, ''), key = command(said); if (said.length > 400 || said.includes('\n') || /\?\s*$/.test(said) || notPlan(key) || pageWords(said)?.act === 'form') return undefined;
  const joins = [...said.matchAll(JOIN)].map((m) => ({ at: m.index, end: m.index + m[0].length })).filter((j) => j.at > 0 && j.end < said.length); if (!joins.length || joins.length > 14) return undefined;
  if (instant(said, x) || webTasks(said)?.length || pageWords(said)) return undefined; const whole = split(said, x); if (whole && whole.do !== 'start') { if (whole.do !== 'on' || FREE.test(whole.words)) return undefined; }
  const go = (from: number, n: number, site: boolean): string[] | undefined => {
    if (n > MOST) return undefined; for (const j of joins) {
      if (j.at <= from) continue; const piece = said.slice(from, j.at), rest = said.slice(j.end); if (FREE.test(piece.replace(SIDED, '').trim()) && !SIDED.test(rest) && !ENDS.test(piece) && !BOX.test(piece)) continue; // what is written goes on until another side is named
      const o = order(piece, x, site); if (!o) continue; const more = go(j.end, n + 1, o.site); if (more) return [o.text, ...more];
    }
    if (!from) return undefined; const o = order(said.slice(from), x, site); return o && [o.text];
  };
  return go(0, 1, false);
}

/** The first words take back what is being done: "no, open BBC", "wait", "nahi ruko". */
export const takesBack = (s: string): boolean => /^\W*(?:(?:hey )?jarvis\W+)?(?:oh )?(?:no|nope|wait|dont|don't|do not|never ?mind|forget (?:it|that)|instead|sorry|nahi|nahin|mat|ruko|cancel)\b/i.test(s);

const TURN = /[\s,.;:–—-]*(?:\b(?:oh )?(?:no[, ]+wait(?:[, ]+no)?|wait[, ]+no|no[, ]+no|no[, ]+sorry|sorry[, ]+no|scratch that|nahi[, ]+nahi|(?:arre[, ]+)?nahi[, ]+ruko|ruko[, ]+nahi|arre[, ]+nahi)\b|(?<=[,.;–—-]\s*)\b(?:sorry|i mean|i meant|actually|rather)\b)[\s,.;:–—-]*/gi;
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
