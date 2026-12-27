/**
 * One screen, split: "play lofi on the left and open Wikipedia on the right", "ek taraf YouTube doosri taraf notepad", "swap the sides".
 * Words only. Which windows there are, and what really stands on which side, is looked at when it runs (sides.ts).
 * Every side is a task the fast lane knows already; this file only finds out which words belong to which side.
 */
import type { WindowDo } from '../screen/types.ts';
import { instant, type Act, type Ctx, type Hit } from './grammar.ts';
import { recipe } from './recipes.ts';
import { asked, searchUrl, siteById, siteNamed, type Site } from './sites.ts';
import { asSaid, clean, command } from './text.ts';
import { followUp, nthThen, webTasks, type WebTask } from './web-tasks.ts';

export type Place = Extract<WindowDo, 'left' | 'right' | 'top' | 'bottom' | 'topleft' | 'topright' | 'bottomleft' | 'bottomright'>;
export type Part = { place: Place; words: string };
export type Split = { /** "in incognito": every page of the sentence opens in a private window */ veil?: boolean } & (
  | /** two to four tasks, each on its side. sure: the sentence itself says that the screen is split, so words nobody knows are looked up */ { do: 'start'; parts: Part[]; sure: boolean }
  | /** something on one side. sure: the side stands first, or is called "the left one", so it is meant even when nothing is there */ { do: 'on'; place: Place; words: string; sure: boolean }
  | { do: 'add'; place?: Place; words: string }
  | { do: 'swap' } | { do: 'back' } | { do: 'big' | 'full' | 'small' | 'close'; place: Place });

const NAMES: Record<Place, string> = { left: 'left', right: 'right', top: 'top', bottom: 'bottom', topleft: 'top left', topright: 'top right', bottomleft: 'bottom left', bottomright: 'bottom right' };
export const placeName = (p: Place): string => NAMES[p];
export const OTHER: Record<Place, Place> = { left: 'right', right: 'left', top: 'bottom', bottom: 'top', topleft: 'topright', topright: 'topleft', bottomleft: 'bottomright', bottomright: 'bottomleft' };
/** Where the windows go when nobody says it. */
const USUAL: Record<number, Place[]> = { 2: ['left', 'right'], 3: ['left', 'topright', 'bottomright'], 4: ['topleft', 'topright', 'bottomleft', 'bottomright'] };

/* ---------- which side ---------- */
// The engines write "right" as "write" or "rite" when it stands alone.
const UP = '(?:(top|upper|bottom|lower|upar|neeche|niche)[ -]?)?', LR = '(left|right|write|rite|wright|baye|bayi|baen|bayen|daye|dayi|daen|dayen)', ONE = '(?:one|side|window|half|page|screen|video|corner|part|wala|wale|wali)', IN = '(?:me|mein|main|par|pe)', OF = '(?: of (?:the |my )?(?:screen|display|laptop))?';
const IS_LR = new RegExp(`^${LR}$`), STOPS = '(?= ?(?:[,;:.]|$)| (?:and|aur|while)\\b)';
const at = (up: string | undefined, lr: string): Place => { const right = /^(right|write|rite|wright|daye|dayi|daen|dayen)$/.test(lr), t = !up ? '' : /^(top|upper|upar)$/.test(up) ? 'top' : 'bottom'; return `${t}${right ? 'right' : 'left'}` as Place; };
/** The ways a side is named inside of a sentence. A side without "on" or "me" counts only where its words end. */
const SIDE = new RegExp([
  `\\b(?:on|in|at|to|onto|into) (?:the |my )?${UP}${LR}(?:[ -]?(?:hand )?${ONE})?${OF}(?: ${IN})?\\b`,
  `\\b${UP}${LR}(?: (?:side|taraf|half|corner))? ${IN}\\b`,
  `\\b${UP}${LR} (?:side|taraf|half|corner)${OF}${STOPS}`,
  `\\b(?:on )?(?:the )?(one|ek|other|dusri|doosri|dusre|doosre|dosri) (?:side|taraf|half)(?: ${IN})?\\b`,
  `\\b(?:on|in|at) (?:the )?(top|bottom)(?: half| side)?${OF}${STOPS}`,
  `\\b(?:the )?${UP}${LR}${STOPS}`,
].join('|'), 'g');
type Mark = { from: number; to: number; place: Place };
function marks(low: string): Mark[] {
  const out: Mark[] = []; for (const m of low.matchAll(SIDE)) {
    const g = m.slice(1), i = g.findIndex((x) => x && IS_LR.test(x)), half = g.find(Boolean); if (i < 0 && !half) continue;
    out.push({ from: m.index, to: m.index + m[0].length, place: i >= 0 ? at(i ? g[i - 1] : undefined, g[i]!) : half === 'top' || half === 'bottom' ? half : /^(one|ek)$/.test(half!) ? 'left' : 'right' });
  } return out;
}

/* ---------- the sentence ---------- */
/** Questions, conditions, "don't", and the words of somebody who makes a routine: none of them is an order for now. */
const NOT = /^(how|why|what|whats|when|whenever|where|who|which|should|is|are|did|does|was|if|kaise|kyu|kya|jab|har|every|each)\b|\b(dont|do not|never|mat|unless|remind|remember|yaad|when i say|protocol|routine)\b/;
const NAME = /^\W*(?:(?:hey|ok|okay|hi)\W+)?jarvis\W+/i, POLITE = /^(?:(?:please|can you|could you|will you|would you|just|now|then|and|aur|phir|also|zara|bhai)\s+)+/i, AND = /^\s*(?:[,;:.]\s*)?(?:(?:and then|and also|and|then|also|aur|phir|&|while)\b\s*)?/i, END = /\s*(?:[,;:.]|(?<=^|\s)(?:and then|and also|and|then|aur|phir|&|while))\s*$/i;
const SPLIT = /^(?:let'?s )?(?:splits?|slit|divide) (?:up )?(?:the |my )?(?:screen|display|window|it)(?: (?:in|into) (?:two|2|half|halves|(?:two |three |four )?parts|three|four))?(?: (?:with|between|for|and (?=open|show|put|play)))?\s*[:,.]?\s*|^split ?screen(?: (?:with|between|for))?\s*[:,.]?\s*|^screen (?:ko )?(?:split|do hisso me|do hisse|baant) (?:karo|kar do|do)\s*[:,.]?\s*(?:aur )?/i;
const CORNER = '(?:in|into|to|on) (?:the |all )?(?:four |4 )?corners(?: of (?:the |my )?screen)?|in a grid', LEAD = new RegExp(`^(?:(?:do|run|open|show|put|start|play|keep) )?(?:these|both|all of these|the following|all|them)?(?: ?(?:two|three|four|2|3|4))?(?: ?(?:things|tasks|pages|windows))?\\s*(?:side by side|next to each other|ek saath|${CORNER})\\s*[:,.]?\\s*`, 'i');
const TAIL = new RegExp(`[\\s,]*\\b(?:side by side|next to each other|${CORNER}|(?:charo|chaaro) (?:kono|corners?) (?:me|mein|main|par|pe))(?: (?:please|karo|kar do|kholo|khol do|dikhao|rakho))?\\W*$`, 'i');
const KHOLO = /^(?:kholo|khol do|open karo|open kar do|chalao|chala do|chalu karo|dikhao|dikha do|lagao|laga do|rakho|rakh do|karo|kar do)\b/i;
const EMPTY = /^(?:(?:put|open|show|play|start|and|keep|have|the|screen|please|so|now|karo|kar do|that|with|i want|do|make it|abhi)\s*)*$/i;
const tidy = (s: string): string => { let w = s.trim(); for (let o = ''; o !== w; ) { o = w; w = w.replace(AND, '').replace(END, '').replace(POLITE, '').trim(); } return w.replace(/^(type|write|likho), +/i, '$1 '); }; // the ear writes a small pause as a comma, and it is no part of the note

/** The words between the sides, each with the side it belongs to. undefined: they do not fall into parts. */
function around(raw: string): Part[] | undefined {
  const l = marks(raw.toLowerCase()); if (l.length < 2 || l.length > 4 || new Set(l.map((m) => m.place)).size !== l.length) return undefined;
  const first = tidy(raw.slice(0, l[0]!.from)), out: Part[] = [];
  if (!first || EMPTY.test(first)) { // "on the left X and on the right Y"
    const verb = /^(?:open|play|show)$/i.exec(first)?.[0];
    for (const [i, m] of l.entries()) { const words = tidy(raw.slice(m.to, l[i + 1]?.from ?? raw.length)); if (!words) return undefined; out.push({ place: m.place, words: verb && !i && !/^(?:open|play|show)\b/i.test(words) ? `${verb} ${words}` : words }); } return out;
  }
  for (const [i, m] of l.entries()) {
    let w = i ? raw.slice(l[i - 1]!.to, m.from) : raw.slice(0, m.from); if (i) { const k = KHOLO.exec(w.trim()); if (k) { out[i - 1]!.words += ` ${k[0]}`; w = w.trim().slice(k[0].length); } }
    w = tidy(w); if (!w) return undefined; out.push({ place: m.place, words: w.replace(/^(?:put|keep|place|have|show me|show)\s+/i, 'open ') });
  }
  const rest = tidy(raw.slice(l.at(-1)!.to)), k = KHOLO.exec(rest); if (rest && !(k && k[0].length === rest.length)) return undefined;
  if (k) for (const p of out) if (!/\b(?:kholo|khol do|karo|chalao|dikhao|lagao)$/i.test(p.words) && !/^(?:open|play|search)\b/i.test(p.words)) p.words += ` ${k[0]}`; return out;
}
/** "A, B, C and D". At an "and" it is cut only where both sides of it are something: "rock and roll" is one thing. */
function list(raw: string, knows: (words: string) => boolean): string[] | undefined {
  const strong = raw.split(/\s*[,;]\s*(?:(?:and|aur|then)\s+)?/i).map(tidy).filter(Boolean), out: string[] = []; if (strong.length > 4) return undefined;
  const cut = (s: string, room: number): string[] => { if (room < 2) return [s]; for (const m of s.matchAll(/\s+(?:and then|and|then|aur|&|vs|versus)\s+/gi)) { const a = tidy(s.slice(0, m.index)), b = tidy(s.slice(m.index + m[0].length)); if (!a || !b || !knows(a)) continue; const rest = cut(b, room - 1); if (rest.every(knows)) return [a, ...rest]; } return [s]; };
  for (const [i, s] of strong.entries()) out.push(...cut(s, 4 - out.length - (strong.length - 1 - i))); return out.length >= 2 && out.length <= 4 ? out : undefined;
}

const S = `(?:the |my )?${UP}${LR}`, HI = '(?:karo|kar do|kardo|karna|kar dena)', BIG = '(?:big|bigger|larger|wider)', FULL = '(?:full(?: ?screen)?|the whole screen|full size|maximi[sz]ed|as big as possible)', LITTLE = '(?:small|smaller|narrower)';
const VEIL = /\s*\b(?:(?:in|on|with) (?:an? |the )?(?:(?:in ?cognito|ingonito|in ?private)(?: (?:mode|window|tab)s?)?|private (?:mode|window|tab)s?)|(?:in ?cognito|ingonito)(?: (?:mode|window))? (?:me|mein|main|pe|par))\b/i;
/** "pause the one on the top right" is "pause the top right one". */
const point = (s: string): string => s.replace(/^(?:(?:paused?|paws|pores|pours)(?= )(?=.*\b(?:left|right)\b)|was(?= the one (?:on|in|at) the (?:(?:top|bottom)[ -])?(?:left|right)[.?]?$))/i, 'pause') /* one sound */.replace(/^(\S+(?: (?!the )\S+)?) (?:the )?(?:one|1|video|window|page),? (?:on |in |at )?(?:the )?((?:(?:top|upper|bottom|lower)[ -])?(?:left|right))(?: (?:side|corner))?$/i, (_, a: string, b: string) => `${a} the ${b.replace('-', ' ')} one`);
/** What the sentence asks of the sides. `x`: what is on this laptop, for lists without sides. */
export function split(raw: string, x: Ctx): Split | undefined {
  if (VEIL.test(raw)) { const s = split(raw.replace(VEIL, ' ').replace(/\s+/g, ' ').trim(), x); return s && ((s.do === 'start' && s.parts.some((p) => task(p.words, x)?.kind === 'web')) || ((s.do === 'on' || s.do === 'add') && task(s.words, x)?.kind === 'web')) ? { ...s, veil: true } : undefined; }
  raw = raw.replace(NAME, '').replace(POLITE, '').replace(/\b(left|right)-(?=(?:type|write|search|open|play|pause|scroll|close)\b)/gi, '$1 ') /* heard as one word */.replace(/\b(left|right) (write|right),\s+/gi, '$1 $2 ').trim(); raw = point(raw.replace(/[.!]+$/, '')); const t = command(raw); if (!t || t.length > 400 || NOT.test(t)) return undefined;
  let m!: RegExpExecArray; const R = (re: string): boolean => { const k = new RegExp(`^(?:${re})$`).exec(t); if (k) m = k; return !!k; }, P = (): Place => { const g = m.slice(1), i = g.findIndex((v) => v && IS_LR.test(v)); return at(i ? g[i - 1] : undefined, g[i]!); };

  if (R(`(?:swap|switch|exchange|flip|change|interchange) (?:the )?(?:two |both )?(?:sides?|places|left and right|left right)(?: around| over)?|(?:swap|flip|exchange) (?:them|both|the two|the (?:two )?(?:windows|screens|pages))(?: around| over)?|(?:sides?|left right|left aur right|dono) (?:ko )?(?:badlo|badal do|swap ${HI}|change ${HI}|ulta ${HI})`)) return { do: 'swap' };
  if (R(`(?:so |show |put |bring |i want )?(?:me )?(?:back )?(?:both|all)(?: of them)?(?: (?:sides|windows))?(?: back)?(?: again| side by side(?: again)?)|show (?:me )?both(?: sides)?|(?:go )?back to (?:the )?(?:split(?: screen)?|both(?: sides)?|two sides)|split (?:the |my )?screen again|(?:phir se|wapas) dono(?: side)? (?:dikhao|${HI}|rakho)|dono(?: side)? (?:wapas|phir se) (?:dikhao|${HI}|rakho|lao)`)) return { do: 'back' };
  if (R(`(?:close|shut)(?: down)? ${S} ${ONE}|(?:close|shut)(?: down)? (?:the )?(?:window|page|one|program) (?:on|at) ${S}(?: side)?|${S}(?: ${ONE})?(?: ko)? (?:band|bandh|close) ${HI}`)) return { do: 'close', place: P() };
  if (R(`(?:show |keep |i want )?(?:me )?(?:only|just|sirf) ${S}(?: ${ONE})?(?: (?:dikhao|rakho))?|(?:maximi[sz]e|enlarge) ${S}(?: ${ONE})?|(?:make|turn|get|put) ${S}(?: ${ONE})? (?:a (?:bit|little) )?(?:in |into )?${FULL}|${S} ${ONE} (?:in )?${FULL}|${S}(?: ${ONE})?(?: ko)? (?:full(?: ?screen)?|maximi[sz]e) ${HI}`)) return { do: 'full', place: P() };
  if (R(`(?:make|get) ${S}(?: ${ONE})? (?:a (?:bit|little) )?${BIG}|${S}(?: ${ONE})?(?: ko)? (?:bada|badi) ${HI}`)) return { do: 'big', place: P() };
  if (R(`(?:make|get) ${S}(?: ${ONE})? (?:a (?:bit|little) )?${LITTLE}|shrink ${S}(?: ${ONE})?|${S}(?: ${ONE})?(?: ko)? (?:chhota|chota|chhoti|choti) ${HI}`)) return { do: 'small', place: P() };
  if (R(`(?:also )?add (.+?)(?: (?:in|on|at|to)(?: the)?)? ${UP}${LR}(?: (?:side|corner|half|one))?`)) return { do: 'add', place: P(), words: open(asSaid(raw, m[1]!)) };
  if (R('(?:also )?add (.+?) (?:to|on) (?:the |my )?(?:split(?: screen)?|screen|side|sides|free side|empty side)')) return { do: 'add', words: open(asSaid(raw, m[1]!)) };

  // Several at once.
  const cut = SPLIT.exec(raw), sure = !!cut, body = cut ? raw.slice(cut[0].length) : raw, sides = body ? around(body) : undefined; if (sides) return { do: 'start', parts: sides, sure };
  const lead = LEAD.exec(body)?.[0] ?? '', tail = lead ? undefined : TAIL.exec(body);
  if (sure || lead || tail) {
    const names = body.slice(lead.length, tail?.index).replace(/^(?:open|show|put|keep|start|run) (?=.*(?:,| and | aur ))/i, '').trim(), l = names && marks(names.toLowerCase()).length < 2 ? list(names, (w) => known(w, x)) : undefined, four = /corner|kono|grid/i.test(lead || (tail?.[0] ?? ''));
    if (l) return { do: 'start', parts: l.map((words, i) => ({ place: (four ? USUAL[4]! : USUAL[l.length]!)[i]!, words })), sure: true };
  }

  // One side.
  const l = marks(raw.toLowerCase()), s = l[0];
  if (l.length === 1 && s) {
    const before = tidy(raw.slice(0, s.from)), after = tidy(raw.slice(s.to)), put = /^(?:put|have|keep|move|snap|shift|send|dock|place|drag)\s+/i.exec(before); if (!before && after) return { do: 'on', place: s.place, words: after.replace(/^(?:right|rite|wright),?\s+(?!click\b|one\b|side\b)(?=\S)/i, 'write ') /* the same sound */, sure: true };
    if (before && !after && !/^to\b/i.test(raw.slice(s.from)) && !put && !/\b(?:to|the|a|an|of|turn|go|look)$/i.test(before)) return { do: 'on', place: s.place, words: before.replace(/^(?:show me|show)\s+/i, 'open '), sure: false };
    if (before && !put && KHOLO.exec(after)?.[0].length === after.length) return { do: 'on', place: s.place, words: `${before} ${after}`, sure: false }; // "calculator right me kholo"
    if (put && !after && (siteNamed(asked(before.slice(put[0].length)).name, true) || (!instant(raw, x) && known(before.slice(put[0].length), x)))) return { do: 'on', place: s.place, words: `open ${before.slice(put[0].length)}`, sure: false }; // a program or a window by its name is moved by the older rule (programs.ts)
  }
  // "pause the left one", "scroll the right side down", "left wale ko pause karo".
  if (R(`(.+?) (?:the |my )${UP}${LR} ${ONE}(?: (.+))?`)) { const [, verb, , , rest] = m; if (/^(?:move|put|snap|drag|bring|show|switch to|go to|click|press|open)$/.test(verb!) || /\b(?:to|on|in|at|of)$/.test(verb!)) return undefined; return { do: 'on', place: P(), words: `${asSaid(raw, verb!)}${/^(?:un)?mute$/.test(verb!) ? ' the video' : ''}${rest ? ` ${rest}` : ''}`, sure: true }; }
  if (R(`${UP}${LR} (?:side )?(?:wala|wale|wali|side|taraf|video|one)(?: (?:ko|ka|ki))? (.+)`)) return { do: 'on', place: P(), words: asSaid(raw, m[3]!), sure: true };
  return undefined;
}
const open = (w: string): string => (/^(?:open|play|search|show|google|look|find|read|check|start|type|write)\b/i.test(w) ? w : `open ${w}`);

/* ---------- what one side is asked to do ---------- */
export type Task = { /** how the answer calls it: the owner's own words, or the name of the service */ name: string } & (
  | { kind: 'web'; url: string; site?: Site; /** the owner named this service, so a window of theirs that shows it may be used */ named: boolean; q?: string; then: Act[]; queue?: WebTask[] }
  | { kind: 'app'; start: Act; then: Act[] }
  | /** the window in front, as it is */ { kind: 'this' }
  | /** not clear: said, and nothing done on this side */ { kind: 'which'; choices: string[] });
const THIS = /^(?:open |keep |show )?(?:this|it|that|this (?:page|window|one|tab|video)|the current (?:page|window)|ye|yeh|isko|ye wala|yeh wala)(?: (?:kholo|rakho|open))?$/;
/** Bare words that are something to watch or hear. */
const WATCH = /\b(trailers?|teaser|songs?|music|lo-?fi|videos?|gaana|gaane|gana|gane|highlights|podcast|live ?stream|remix|bhajan|playlist|tutorial|vlog)\b/, LOOKUP = /\b(weather|mausam|temperature|forecast|news|khabar|khabrein|scores?|prices?|rate|meaning|definition|time in|recipes?|results?|schedule|timetable)\b/, MAP = /^(?:open |show |show me )?(?:the |a )?(?:map|naksha) (?:of|for) (.+)$|^(.+?) (?:ka |ki )?(?:map|naksha)$/;
const KHOL = / (?:kholo|khol do|open karo|open kar do|dikhao|dikha do|karo|kar do|lagao|laga do|rakho|rakh do)$/, CHALAO = / (?:chalao|chala do|bajao|baja do|play karo|lagao|laga do)$/;
const NEXT = new Set(['play', 'playHere', 'blank', 'type', 'keys', 'player']);

const web = (url: string, name: string, more: Partial<Extract<Task, { kind: 'web' }>> = {}): Extract<Task, { kind: 'web' }> => ({ kind: 'web', url, name, named: false, then: [], ...more });
const watch = (q: string): Extract<Task, { kind: 'web' }> => web(recipe('youtube.search')!.url({ q }), `"${q}" on YouTube`, { site: siteById('youtube')!, q, then: [{ do: 'play', q }] });
const OF_RECIPE: [string, string][] = [['web.search', 'google'], ['youtube', 'youtube'], ['maps', 'maps'], ['amazon', 'amazon'], ['mail', 'gmail']];
function fromHit(h: Hit, words: string, x: Ctx): Task | undefined {
  if (h?.kind === 'which') return { kind: 'which', name: words, choices: h.choices }; if (h?.kind !== 'do' || !h.acts.length) return undefined; const [a, ...then] = h.acts as [Act, ...Act[]]; if (then.some((y) => !NEXT.has(y.do))) return undefined;
  const says = (s: Site): boolean => s.names.some((n) => ` ${clean(words)} `.includes(` ${n} `));
  if (a.do === 'use') {
    let url: string; try { url = recipe(a.recipe)!.url(a.args); } catch { return undefined; } if (/^ms-settings:/.test(url)) return { kind: 'app', name: 'Settings', start: a, then }; if (!/^https:/.test(url) || /\.(write|compose|add)$/.test(a.recipe)) return undefined;
    const s = siteById(OF_RECIPE.find(([r]) => a.recipe.startsWith(r))?.[1] ?? ''), q = a.args.q; return web(url, q ? `"${q}" on ${s?.name ?? 'the web'}` : s?.name ?? clean(words).replace(/^open /, ''), { ...(s ? { site: s, named: says(s) } : {}), ...(q ? { q } : {}), then });
  }
  if (a.do === 'site') { const mine = x.own?.find((o) => `own:${o.key}` === a.id), s = siteById(a.id); if (mine?.url) return web(mine.url, mine.name, { then }); if (!s) return undefined; const url = a.q ? searchUrl(s, a.q) : s.url; return url ? web(url, a.q ? `"${a.q}" on ${s.name}` : s.name, { site: s, named: says(s), ...(a.q ? { q: a.q } : {}), then }) : undefined; }
  if (a.do === 'open') return /^https:/.test(a.url) ? web(a.url, new URL(a.url).hostname.replace(/^www\./, ''), { then }) : undefined;
  const title = (s: string): string => (s === s.toLowerCase() ? s[0]!.toUpperCase() + s.slice(1) : s);
  if (a.do === 'app' || a.do === 'front') return { kind: 'app', name: title(a.name), start: a, then };
  if (a.do === 'focus') { const w = x.open.find((o) => o.hwnd === a.windowId); return w ? { kind: 'app', name: title(w.names[0] ?? 'the window'), start: a, then } : undefined; }
  if (a.do === 'path') return { kind: 'app', name: a.path.replace(/[\\/]+$/, '').split(/[\\/]/).pop()!, start: a, then }; if (a.do === 'folder') return { kind: 'app', name: a.name, start: a, then };
  if (a.do === 'sum') return { kind: 'app', name: 'Calculator', start: { do: 'app', name: x.apps.find((n) => /^calculator$/i.test(n)) ?? 'Calculator' }, then: [a] };
  return undefined;
}
/**
 * The task in these words, when the fast lane knows one that brings a page, a program or a folder.
 * Searching without a service named means the web here; the page in front is meant only by "on the left search for ..." (sides.ts). `look`: words nobody knows are looked up.
 */
export function task(words: string, x: Ctx, look = false): Task | undefined {
  words = tidy(words).replace(/\bwhether(?= (?:in|at|for|of|today|tomorrow|here)\b)/i, 'weather'); /* the same sound */ const c = command(words);if (!c) return undefined; if (THIS.test(c)) return { kind: 'this', name: 'this window' }; if (nthThen(c)) return undefined; // a video of the page that is there
  const q = webTasks(words); if (q?.length) {
    const [a, ...rest] = q as [WebTask, ...WebTask[]], then = rest.flatMap((r) => (r.kind === 'player' ? [r.act as Act] : [])); if (then.length !== rest.length) return undefined;
    if (a.kind === 'youtube') { const said = asSaid(words, a.query); return { ...watch(said), named: true, then: [...(a.play ? [{ do: 'play', q: said } as Act] : []), ...then] }; }
    if (a.kind === 'repository') return web('https://github.com/', `your ${a.name} repository`, { site: siteById('github')!, named: true, queue: [a] }); if (a.kind === 'inspect') return web(`https://${a.host}/`, a.host, { queue: [a] }); return undefined;
  }
  const bare = c.replace(/^(?:open|show|show me|start|launch) (?:the |a |an |some |my )?/, '').replace(KHOL, ''), named = !!siteNamed(asked(bare).name, true) || x.apps.some((a) => clean(a) === bare), map = named ? null : MAP.exec(c);
  if (map) { const at = asSaid(words, (map[1] ?? map[2])!.replace(/^(?:open|show|show me) /, '')); return web(searchUrl(siteById('maps')!, at)!, `the map of ${at}`, { site: siteById('maps')!, named: true, q: at }); }
  const h = fromHit(instant(words, x), words, x); if (h) return h;
  const f = followUp(c), both = /^play (.+) and (?!open|play|search|close|type|write|make|turn|set|mute|pause|scroll|send|delete|buy)\S/.test(c) ? c.slice(5) : undefined; if (f?.kind === 'youtube' && f.play) return watch(asSaid(words, f.query)); if (both) return watch(asSaid(words, both)); // "play rock and roll": what belongs to another side is cut off already
  const run = CHALAO.exec(c); if (run && !named) { const what = c.slice(0, run.index); if (!/^(?:video|it|this|yeh?|isko)$/.test(what)) return watch(asSaid(words, what)); }
  const verb = /^(?:open|play|search|google|look|find|type|write|scroll|pause|close|click|press|go|refresh|reload|mute|unmute|zoom|make|stop|resume|skip|next|previous|copy|paste|save|undo)\b/.test(c);
  if (!named && WATCH.test(bare) && (!verb || c.startsWith('open '))) return watch(asSaid(words, bare));
  if (!verb) { const o = fromHit(instant(`open ${words}`, x), words, x); if (o) return o; }
  const ask = c.replace(/^(?:search|look|find|google|check|show me|show|open|tell me)(?: up)?(?: for)?(?: the)? /, '').replace(/ (?:dikhao|batao|dekho|search karo|dikha do)$/, ''), seeks = /^(?:search|google|look up|find|look for) /.test(c);
  if (!named && (seeks || ((!verb || c.startsWith('open ')) && (LOOKUP.test(ask) || (look && ask.split(' ').length < 13))))) { const said = asSaid(words, ask); return web(recipe('web.search')!.url({ q: said }), `"${said}" on Google`, { site: siteById('google')!, q: said }); }
  return undefined;
}
const known = (w: string, x: Ctx): boolean => { const k = task(w, x); return !!k && k.kind !== 'which'; };

/** Does this sentence surely belong to the split screen? Asked for by the routines (protocols), which would otherwise take "open A on the left and B on the right" as loose steps, and the sides would not be remembered. */
export function splits(raw: string, x: Ctx): boolean { const s = split(raw, x); return s?.do === 'start' ? s.sure || s.parts.every((p) => !!task(p.words, x)) : !!s && s.do !== 'on'; }
