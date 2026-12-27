/**
 * What the owner says about the page he sees: "click on the second one", "put Delhi in the first box", "fill the form: name ..., email ...". Words in, wish out; nothing happens here.
 * Which thing on the page he means is found by page-spots.ts on a fresh look, and page-hand.ts does it, step by step through the gate like everything else.
 */
import { nthVideo } from './web-tasks.ts';
import { asSaid, clean, command } from './text.ts';

export type Kind = 'field' | 'button' | 'link' | 'tick' | 'combo' | 'slider' | 'tab' | 'option' | 'picture';
export type Side = 'left' | 'right' | 'top' | 'bottom' | 'middle';
/** One thing on the page, as a person points at it. by: it stands next to this. it: the one we just had. */
export type Spot = { name?: string; nth?: number; kind?: Kind; side?: Side; by?: string; it?: true };
export type Dir = 'left' | 'right' | 'up' | 'down';
export type Part = { into: Spot; text: string };
/** sure: these words can only mean the page. Without it the sentence counts only when the page really has such a thing. */
export type PageAct = { do: 'page'; sure?: true } & (
  | { act: 'click'; what: Spot; how?: 'double' | 'right' } | { act: 'fill'; into: Spot; text: string } | { act: 'form'; parts: Part[]; /** formRest(), put in by the hand */ rest?: string } | { /** "change the city to Jaipur and the guests to 2" */ act: 'fix'; pairs: { name: string; text: string }[]; ticks?: { name: string; on: boolean }[] } | { act: 'choose'; option: Spot; from?: Spot } | { act: 'tick'; what: Spot; on: boolean }
  | { act: 'slide'; what: Spot; to?: number; percent?: number; by?: number } | { act: 'drag'; what: Spot; to?: Spot; dir?: Dir; far?: number } | { act: 'scroll'; in: Spot; dy: number }
  | { /** this video of a site that is not YouTube */ act: 'play'; what: Spot } | { act: 'copy'; what: Spot } | { act: 'paste'; into?: Spot } | { act: 'popup'; cookies?: true } | { /** words on the page itself, with the browser's own search; go: to the next or the one before */ act: 'seek'; text?: string; go?: 1 | -1 } | { /** a calendar that is open on the page: another month, or a day of it */ act: 'month'; go: 1 | -1 } | { act: 'day'; day: number } | { /** a table: all of it, one line by its number, or the lines about something */ act: 'read'; nth?: number; about?: string } | { act: 'save'; what: Spot; as?: string } | { act: 'find'; text: string });

const NTH: Record<string, number> = { last: -1, aakhri: -1, akhri: -1 };
for (const [i, l] of ['first 1st pehla pehle pehli pahla pahle pahli', 'second 2nd doosra doosre doosri dusra dusre dusri', 'third 3rd teesra teesre teesri tisra tisre tisri', 'fourth 4th chautha chauthe chauthi', 'fifth 5th paanchva paanchve panchva', 'sixth 6th', 'seventh 7th', 'eighth 8th', 'ninth 9th', 'tenth 10th'].entries()) for (const w of l.split(' ')) NTH[w] = i + 1;
const COUNT: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, ek: 1, do: 2, teen: 3, chaar: 4, char: 4, paanch: 5 };
/** What people call things. "one", "result", "item": whatever the page is a list of. */
const NOUN: [RegExp, Kind | undefined][] = [
  [/^(?:text ?|input ?|search ?)?(?:box|field|bar)$|^(?:text ?area|input)$/, 'field'], [/^(?:push ?)?button$|^icon$|^arrow$/, 'button'], [/^link$/, 'link'], [/^(?:check|tick) ?box$|^(?:radio button|switch|toggle)$/, 'tick'],
  [/^(?:drop ?down(?: (?:list|menu|box))?|list|menu)$/, 'combo'], [/^slider$/, 'slider'], [/^tab$/, 'tab'], [/^(?:option|suggestion|choice)$/, 'option'], [/^(?:picture|pic|image|photo|photograph|foto|tasveer|clip|video)$/, 'picture'],
  [/^(?:one|wala|wale|wali|item|result|product|article|card|entry|row|line|story|headline|book|train|flight|hotel|place|title|heading)$/, undefined]];
const SIDE: Record<string, Side> = { left: 'left', right: 'right', top: 'top', upper: 'top', bottom: 'bottom', lower: 'bottom', middle: 'middle', centre: 'middle', center: 'middle', baaye: 'left', baye: 'left', daaye: 'right', daye: 'right', upar: 'top', neeche: 'bottom', niche: 'bottom', beech: 'middle' };
const DIR: Record<string, Dir> = { left: 'left', right: 'right', up: 'up', down: 'down', top: 'up', bottom: 'down', upwards: 'up', downwards: 'down', baaye: 'left', baye: 'left', daaye: 'right', daye: 'right', upar: 'up', neeche: 'down', niche: 'down' };
const IT = /^(?:it|that|this|that one|this one|isko|ise|usko|use|yeh|ye|woh|wo)$/, ORD = Object.keys(NTH).join('|'), SIDES = Object.keys(SIDE).join('|'), DIRS = Object.keys(DIR).join('|');
const noun = (s: string): { kind?: Kind } | undefined => { const n = NOUN.find(([re]) => re.test(s) || re.test(s.replace(/s$/, ''))); return n && (n[1] ? { kind: n[1] } : {}); };
/** "second edit button", "the one on the left", "edit next to Bach", "name field". */
export function spot(s: string): Spot | undefined {
  let t = clean(s).replace(/^(?:on |the |this |my |a |an )+(?=\S)/, ''); if (IT.test(clean(s)) || IT.test(t)) return { it: true }; if (!t || t.length > 90) return undefined; let m: RegExpExecArray | null;
  if ((m = /^(.+?) (?:next to|beside|near|under|below|above|across from) (?:the )?(.+)$/.exec(t)) || (m = /^((?:\S+ )?(?:one|button|link|box|field|icon|check ?box|slider)) (?:for|of|with|from|in the row of) (?:the )?(.+)$/.exec(t))) { const a = spot(m[1]!); return a && !a.it ? { ...a, by: m[2]! } : undefined; }
  if ((m = /^(.+?) ke (?:paas|saath|bagal) (?:wala|wale|wali)(?: (.+))?$/.exec(t))) return { ...(m[2] ? spot(m[2]) : {}), by: m[1]! };
  if ((m = new RegExp(`^(.+?) (?:on|at|in) the (${SIDES})(?: (?:side|corner))?$`).exec(t)) || (m = new RegExp(`^(${SIDES}) (?:wala |wale |wali |side (?:wala |wale |wali )?)?(.+)$`).exec(t))) { const [a, b] = m[1]! in SIDE ? [m[2]!, m[1]!] : [m[1]!, m[2]!], k = noun(a); if (k) return { ...k, side: SIDE[b]! }; }
  if ((m = new RegExp(`^(${ORD})(?: (.+))?$`).exec(t)) || (m = /^(?:number|no) (\d{1,2}|\w+)()$/.exec(t))) { const nth = NTH[m[1]!] ?? COUNT[m[1]!] ?? (/^\d+$/.test(m[1]!) ? +m[1]! : 0); if (!nth) return undefined; if (!m[2]) return { nth }; const k = noun(m[2]); if (k) return { nth, ...k }; const r = spot(m[2]); return r && !r.it && r.nth === undefined ? { nth, ...r } : undefined; }
  if ((m = /^(.+?) (?:number )?(\d{1,2})$/.exec(t)) && noun(m[1]!) && !/^(?:option|item|check ?box|tab|row)$/.test(m[1]!)) return { nth: +m[2]!, ...noun(m[1]!) }; // "option 2" is what many pages write themselves
  const k = noun(t); if (k) return /^search (?:box|field|bar)$/.test(t) ? { name: 'search', kind: 'field' } : k.kind ? k : undefined;
  if ((m = /^(.+?) (search box|search bar|text box|text field|text ?area|input|box|field|push button|button|icon|link|check ?box|tick ?box|radio button|switch|toggle|drop ?down(?: (?:list|menu))?|list|menu|slider|tab)$/.exec(t))) return { name: m[1]!, ...noun(m[2]!) };
  return { name: t };
}
const JOIN = /[,;]| (?:and|then|aur|phir|and then) (?!drop\b)/, points = (s: Spot | undefined): s is Spot => !!s && (s.nth !== undefined || !!s.side || !!s.by);
const act = <T extends object>(a: T, sure = true): PageAct => ({ do: 'page', ...a, ...(sure ? { sure: true } : {}) }) as unknown as PageAct;
const DO = '(?:karo|kar do|kardo|karna|kar)', PUT = `(?:likho|likh do|likhna|daalo|dalo|daal do|dal do|bharo|bhar do|type ${DO}|enter ${DO})`;

/* ---------- a whole form in one sentence ---------- */
/** What forms ask for. The longer names first: an "email address" is no address. */
const ASKED = '(?:first|last|full|middle|company|user|my|your|the)? ?names?|surname|naam|e-?mail(?: ?(?:address|id))?|(?:phone|mobile|contact|telephone)(?: ?(?:number|no))?|number|subject|title|city|town|state|country|(?:current |permanent |home |street )?address|zip(?: ?code)?|pin ?code|company|age|date of birth|message|comments?|note|feedback|query', LONG = /^(?:message|comment|note|feedback|query)/;
const PART = new RegExp(`(^|[,;.] ?|\\b(?:and|aur|then|phir) (?:the |my )?| )(${ASKED})\\b(?:[:=]| (?:is|as|field|box|me|mein|ko|should be))*[:=]? +`, 'giu'), MAILISH = /@|\bat\b.+(?:\.| dot )/i;
/** "name Sam Example, email sam at example dot com, message this is a test". After "message" everything belongs to it, unless a comma or "and" is followed by a name of a field. */
export function formParts(raw: string): Part[] {
  const cut: { label: string; from: number; at: number }[] = [];
  for (const m of raw.matchAll(PART)) {
    const label = clean(m[2]!), at = m.index + m[1]!.length, from = m.index + m[0].length, bound = !m[1] || m[1] !== ' ', last = cut.at(-1);
    if (!last && raw.slice(0, m.index).trim()) return []; if (last && !bound && (LONG.test(last.label) || /^(?:number|note|title|state|company|age|query|names?)$/.test(label))) continue; // "message my name is Sam" is one message
    if (/^e-?mail/.test(label) && !MAILISH.test(raw.slice(from, from + 90))) continue; if (cut.some((c) => field(c.label) === field(label))) continue; cut.push({ label, from, at }); // a form asks once: ", my name is Sam" in a message stays there
  }
  return cut.map((c, i) => ({ into: { name: field(c.label), kind: 'field' as const }, text: tidy(raw.slice(c.from, cut[i + 1]?.at)) })).filter((p) => p.text);
}
const field = (s: string): string => s.replace(/^(?:my|your|the) /, '').replace(/^naam$/, 'name').replace(/^e-?mail(?: ?(?:address|id))?$/, 'email').replace(/ (?:number|no)$/, '');
const VALUE = '(.+?)', KO = '(?:karo|kar do|kardo|rakho|rakh do|set karo|set kar do|badal do)';
/** "A ko B pe drag karo", "chrome ko band karo": the word before "karo" is what is to be done, and no value for a field. */
const DOING = /\b(?:drag|drop|tick|untick|check|uncheck|select|choose|click|tap|press|copy|cut|paste|sort|scroll|open|close|band|chalu|play|pause|mute|unmute|download|upload|save|delete|remove|clear|search|find|send|share|rename|move|print|zoom|refresh|reload|maximi[sz]e|minimi[sz]e|bada|chhota|full ?screen|install|swap|read|translate|call|message|mail|start|stop|on|off|side|upar|neeche|niche|left|right|aage|peeche|remind|karna|yaad|baye|baen|dahine|daye|pe|par|me|mein|tak)$/i;
/** Several corrections in one sentence: "change the city to Jaipur and the guests to 2", "budget ko 80 karo aur breakfast ka tick hata do". One alone is only taken in the Hindi way; the English one has its own rule. */
function fixes(raw: string): { act: 'fix'; pairs: { name: string; text: string }[]; ticks?: { name: string; on: boolean }[] } | undefined {
  const pairs: { name: string; text: string }[] = [], ticks: { name: string; on: boolean }[] = [], en = /^(?:(?:please|now) )?(?:change|set|correct|fix|make|put) /i.exec(raw), parts = raw.replace(/[.!?]+$/, '').split(/\s*[,;]\s*(?:(?:and|aur|then|phir)\s+)?|\s+(?:and|aur|then|phir)\s+/i); if (parts.length > 6 || raw.length > 260) return undefined;
  for (const [i, p] of parts.entries()) {
    const w = p.trim(), a = en && new RegExp(`^(?:(?:change|set|correct|fix|make|put) )?(?:the |my )?${VALUE} (?:to|into|as) (.+)$`, 'i').exec(w), h = new RegExp(`^(?:the )?${VALUE} (?:ko |= ?)(.+?) ${KO}$`, 'i').exec(w), off = /^(.+?) (?:ka|se|pe se|par se) tick (?:hatao|hata do)$/i.exec(w) ?? /^(?:untick|uncheck) (?:the )?(.+)$/i.exec(w), on = new RegExp(`^(.+?) (?:pe|par|ko) tick (?:karo|kar do|lagao|laga do)$`, 'i').exec(w) ?? /^tick (?:the )?(.+)$/i.exec(w), text = new RegExp(`^(.+?) (?:me|mein) (?:likho|likh do) (.+)$|^(.+?) (?:me|mein) (.+?) (?:likho|likh do)$`, 'i').exec(w);
    if (off || on) ticks.push({ name: (off ?? on)![1]!, on: !off }); else if (h) { if (DOING.test(h[2]!)) return undefined; pairs.push({ name: h[1]!, text: h[2]! }); } else if (text) { const name = (text[1] ?? text[3])!, from = raw.indexOf(w), rest = text[2] ? raw.slice(from + w.length - text[2].length).replace(/[.!?]+$/, '') : text[4]!; pairs.push({ name, text: rest }); if (text[2]) return done(i + 1); } else if (a) pairs.push({ name: a[1]!, text: a[2]! }); else return undefined;
  }
  return done(parts.length);
  function done(n: number): ReturnType<typeof fixes> { return n > 1 || (pairs.length === 1 && !en && !/ (?:me|mein) /i.test(raw)) ? { act: 'fix', pairs, ...(ticks.length ? { ticks } : {}) } : undefined; }
}
/** Without the full stop and the quote marks that the ear puts around a name. */
const bare = (s: string): string => s.replace(/[.!?]+$/, '').replace(/^["“'](.+)["”']$/s, '$1').replace(/[.!?]+$/, '');
const tidy = (s: string): string => s.trim().replace(/(?:[,;]| and| aur| then| phir)+(?: (?:the|my))?$/i, '').trim().replace(new RegExp(`[ ,]+${PUT}[.!]?$`, 'i'), '').replace(/[.!,;]+$/, '').replace(/^["“'](.+)["”']$/s, '$1').replace(/[.!,;]+$/, '').trim();
/** An address as the ear hears it: "sam at example dot com", "Sam at Example.com". Anything that is no address stays as it is. */
export function mailText(s: string): string {
  if (/^\S+@\S+\.\S+$/.test(s)) return s; const t = s.toLowerCase().replace(/\s+(?:at the rate(?: of)?|at|@)\s+|\s*@\s*/, '@').replace(/\s+dot\s+/g, '.').replace(/\s+underscore\s+/g, '_').replace(/\s+(?:dash|minus|hyphen)\s+/g, '-').replace(/\s*\.\s*/g, '.'), [a, b] = t.split('@'); const r = b === undefined ? '' : `${a!.replace(/\s+/g, '')}@${b.replace(/\s+/g, '')}`;
  return /^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/.test(r) ? r : s;
}

/** All that was said after "fill the form": what else the page asks for is looked up in it (page-hand.ts). */
export const formRest = (said: string): string | undefined => (/^(?:.*?\b)?(?:fill|complete)(?: in| out| up)? (?:this |the |that |my )?(?:\w+ )?form\b(?: (?:with|as|like this))?[\s:,.-]*(.*)$/is.exec(said) ?? /^(?:.*?\b)?(?:form|फॉर्म) (?:bharo|bhar do|fill karo|fill kar do)\b[\s:,.-]*(.*)$/is.exec(said))?.[1]?.trim();
export function pageWords(raw: string): PageAct | undefined {
  const said = raw.trim(), t = command(said); if (!t || t.length > 700 || said.includes('\n')) return undefined; let m!: RegExpExecArray; const R = (re: RegExp): boolean => { const k = re.exec(t); if (k) m = k; return !!k; };
  const own = (part: string): string => bare(asSaid(said, part, t.endsWith(part))), S = (s: string): Spot | undefined => (JOIN.test(s) ? undefined : spot(s));
  const rest = formRest(said);
  if (rest !== undefined) { const parts = formParts(rest.replace(/^name[ds]\b/i, 'name')); // the ear joins "form, name Sam" to "form named Sam"
    return parts.length || /[,;]|\b(?:and|aur)\b/.test(rest) ? act({ act: 'form', parts }) : undefined; }
  { const l = fixes(said); if (l) return act(l, false); }
  if (new RegExp(`\\b${PUT}$`).test(t) && /\b(?:me|mein)\b/.test(t)) { const parts = formParts(said.replace(new RegExp(`[ ,]+${PUT}(?=[ ,.;]+(?:aur |phir |and )?(?:${ASKED})\\b)`, 'gi'), ',')); if (parts.length > 1) return act({ act: 'form', parts }); }
  if (t.length > 260) return undefined;
  if (R(/^(?:close|dismiss|remove|get rid of|shut|hide) (?:this |the |that )?(?:annoying )?(?:pop[ -]?up(?: window)?|(?:cookies?|privacy) (?:banner|window|message|notice|pop[ -]?up|box|bar)|cookies?|banner|notice|overlay|newsletter(?: (?:window|pop[ -]?up))?|ad|advert(?:isement)?|dialog(?: box)?|modal)$/) || R(new RegExp(`^(?:pop[ -]?up|cookie banner|cookie notice|banner|ad)(?: ko)? (?:band ${DO}|hatao|hata do)$`)) || R(/^(?:reject|decline|refuse|say no to) (?:all |the )*cookies?$/) || R(new RegExp(`^cookies?(?: ko)? (?:reject ${DO}|mana ${DO}|band ${DO}|hatao|hata do)$`))) return act({ act: 'popup', ...(/\b(?:cookies?|privacy)\b/.test(t) ? { cookies: true } : {}) });
  // words on the page in front, as Ctrl+F does
  { const w = /^(?:search|look|find)(?: for)?(?: the words?)? (.+?) (?:on|in) (?:this|the) (?:page|web ?page|article)$/.exec(t) ?? /^search (?:this|the) (?:page|article) for (.+)$/.exec(t) ?? new RegExp(`^(?:is|iss) (?:page|article) (?:pe|par|me|mein) (.+?) (?:dhundo|dhoondo|dhund do|khojo|search ${DO})$`).exec(t); if (w) { const text = own(w[1]!); return text && !JOIN.test(w[1]!) ? act({ act: 'seek', text }) : undefined; } }
  if (/^(?:go to |show |find )?(?:the )?next (?:match|hit|occurrence|place|mention)$|^find (?:the )?next(?: one)?$|^agla (?:match|wala) (?:dikhao|dhundo)$/.test(t)) return act({ act: 'seek', go: 1 }, false); if (/^(?:go to |show |find )?(?:the )?previous (?:match|hit|occurrence|place|mention)$|^find (?:the )?previous(?: one)?$|^pichla (?:match|wala) (?:dikhao|dhundo)$/.test(t)) return act({ act: 'seek', go: -1 }, false);
  // a calendar on the page
  { const go = /^(?:go to |show |open )?(?:the )?(next|previous|last) month(?: (?:in|on|of) (?:the |this )?calendar)?$/.exec(t) ?? /^(agla|agle|pichla|pichle) (?:mahina|mahine)(?: (?:dikhao|kholo|pe jao|par jao))?$/.exec(t); if (go) return act({ act: 'month', go: /^(?:next|agl)/.test(go[1]!) ? 1 : -1 }, false);
    const d = /^(?:pick|choose|select|click(?: on)?|take) (?:the )?(?:day |date )?(\d{1,2})(st|nd|rd|th)?(?: (?:in|on|from) (?:the |this )?calendar| of (?:the|this) month)?$/.exec(t) ?? /^(\d{1,2}) (?:tarikh|tareekh) (?:chuno|select karo|choose karo)$/.exec(t); if (d && +d[1]! >= 1 && +d[1]! <= 31 && (d[2] || /calendar|month|day |date |tari|tare/.test(t))) return act({ act: 'day', day: +d[1]! }, /calendar/.test(t)); }
  // a table read out
  { const line = new RegExp(`^(?:read|show|tell)(?: out| me)* (?:the )?(${ORD}) (?:row|line|entry)(?: (?:of|in|from) (?:the |this )?table)?$`).exec(t) ?? new RegExp(`^table ki (${ORD}) (?:row|line) (?:padho|padh do|batao)$`).exec(t); if (line) return act({ act: 'read', nth: NTH[line[1]!]! }, / table/.test(t));
    const about = /^(?:what does (?:the|this) table say (?:about|for)|read (?:out )?(?:the )?(?:row|line) (?:for|of|about|with)|what is in the (?:row|line) (?:for|of)) (?:the )?(.+)$/.exec(t) ?? /^table me(?:in)? (.+?) ka kya (?:hai|likha hai)$/.exec(t); if (about) return act({ act: 'read', about: own(about[1]!) }, /table/.test(t)); if (/^read (?:me )?(?:out )?(?:the|this) table(?: out| to me| for me| aloud)?$|^(?:yeh |ye |is |iss )?table (?:ko )?(?:padho|padh do|padh ke sunao)$/.test(t)) return act({ act: 'read' }); }
  // the search of the page itself, not of the web
  if (R(/^(?:search|look|find|search up)(?: for)? (.+?) (?:(?:on|in|at|inside|with) (?:this|the) (?:site|website|shop|store)|(?:over )?here)$/) || R(/^search (?:on |in )?(?:this|the) (?:site|website|shop|store) for (.+)$/) || R(new RegExp(`^(?:(?:is|iss) (?:site|page|website) (?:pe|par|me|mein)|yahan|yaha|idhar)(?: pe| par)? (.+?) (?:search ${DO}|dhundo|dhoondo|dhund do|khojo)$`))) { const text = own(m[1]!); return text && !JOIN.test(m[1]!) ? act({ act: 'find', text }) : undefined; }
  // one picture of the page, or the button that the page has for it
  { const as = /^(.+?)(?: (?:and )?(?:as|(?:and )?(?:call|name) it(?: as)?|naam se|naam))[ :]+(.+)$/.exec(t), d = as?.[1] ?? t, w = /^(?:download|save) (.+)$/.exec(d) ?? new RegExp(`^(.+?) (?:ko )?(?:download|save) ${DO}$`).exec(d), what = w && S(w[1]!.replace(/ (?:on|from) (?:this|the) (?:page|site|website|screen)$/, '').replace(/^(?:yeh|ye|is|iss) /, 'this '));
    if (as && what?.it) return act({ act: 'save', what: { kind: 'picture' }, as: own(as[2]!) }, false); // "download it as blue lake": the picture he has in front of him
    if (what?.kind === 'picture' && !/\b(?:video|clip)s?\b/.test(w![1]!)) return act({ act: 'save', what, ...(as ? { as: own(as[2]!) } : {}) });
    if (!as && /^download (?:it|this|that|(?:the |this |that )?(?:file|pdf|video|clip|document|book|song|free version))$|^(?:isko|ise|ye|yeh|is|iss)?(?: ?(?:file|pdf|video|clip|document|book))? ?(?:ko )?download (?:karo|kar do|kardo)$/.test(t)) return act({ act: 'click', what: { name: 'download' } }, false); }
  // sliders before fields: "set the price slider to 40"
  if (R(/^(?:move|set|put|drag|slide|turn|push|pull) (?:the )?(.*?) ?\b(?:slider|knob)\b (.+)$/) && !JOIN.test(m[2]!)) {
    const what: Spot = { ...(m[1] ? spot(m[1]) : {}), kind: 'slider' }, to = m[2]!, n = /^(?:to |at |up to |on )?(-?\d+(?:\.\d+)?)( ?%| percent| per cent)?$/.exec(to), d = new RegExp(`^(?:(a (?:bit|little)|slightly|some|more) )?(?:more )?(?:to(?:wards)? the )?(left|right|up|down)(?: (a (?:bit|little)))?$`).exec(to);
    if (n) return act({ act: 'slide', what, ...(n[2] ? { percent: +n[1]! } : { to: +n[1]! }) }); if (/^(?:to |at )?(?:the )?(?:middle|centre|center|half(?:way)?)$/.test(to)) return act({ act: 'slide', what, percent: 50 });
    if (/^(?:to |at )?(?:the )?(?:very )?(?:end|max(?:imum)?|far right|right end)$|^all the way (?:up|to the right|right)$/.test(to)) return act({ act: 'slide', what, percent: 100 }); if (/^(?:to |at )?(?:the )?(?:very )?(?:start|beginning|min(?:imum)?|zero|far left|left end)$|^all the way (?:down|to the left|left)$/.test(to)) return act({ act: 'slide', what, percent: 0 });
    if (d) return act({ act: 'slide', what, by: /left|down/.test(d[2]!) ? -10 : 10 }); return undefined;
  }
  if (R(new RegExp(`^(?:drag|pull|push) (.+?) (?:(a bit|a little|far|all the way) )?(?:more )?(?:to(?:wards)? the )?(${DIRS})(?: side)?(?: (a bit|a little|some more|by (\\d{1,4})(?: pixels)?))?$`)) || R(new RegExp(`^(.+?)(?: ko|(?<=^isko|^usko|^ise)) (?:(thoda) )?(${DIRS})(?: side)?(?: me| mein| ki taraf)? (?:drag ${DO}|khincho|kheencho|le jao|sarkao)$`))) { const what = S(m[1]!); return what && act({ act: 'drag', what, dir: DIR[m[3]!]!, far: m[5] ? +m[5] : /bit|little|thoda/.test(`${m[2] ?? ''}${m[4] ?? ''}`) ? 60 : /far|all/.test(m[2] ?? '') ? 400 : 160 }); }
  if (R(/^(?:drag|pull|push) (.+?) (?:and drop it )?(?:on ?to|into) (?:the )?(.+)$/) || R(/^(?:drag|pull|push) (.+?) (?:and drop it )?(?:over(?: to)?|to|on|in) (?:the )?(.+)$/) || R(new RegExp(`^(.+?)(?: ko|(?<=^isko|^usko|^ise)) (.+?) (?:pe|par|me|mein|tak) (?:drag ${DO}|khincho|kheencho|le jao)$`))) { const what = S(m[1]!), to = S(m[2]!); return what && to && act({ act: 'drag', what, to }); }
  if (R(new RegExp(`^(?:untick|uncheck|un tick|un check|deselect) (.+)$`)) || R(/^(?:take|remove) the tick (?:from|off|of|on) (.+)$/) || R(/^(.+?) (?:ka|se|pe se|par se) tick (?:hatao|hata do)$/)) { const what = S(m[1]!); return what && act({ act: 'tick', what, on: false }); }
  if (R(/^(?:tick|put a tick (?:on|in|at|next to)|tick off) (.+)$/) || R(new RegExp(`^(.+?) (?:pe|par|ko) (?:tick|check) (?:${DO}|lagao|laga do)$`))) { const what = S(m[1]!); return what && act({ act: 'tick', what, on: true }); }
  if (R(/^check (.+)$/)) { const what = S(m[1]!); return what && (what.kind === 'tick' || (what.kind === 'field' && what.nth !== undefined)) ? act({ act: 'tick', what, on: true }) : undefined; } // "check my mail" is no tick
  if (R(/^scroll (?:a (?:bit|little) )?(up|down)(?: a (?:bit|little)| more| further)? (?:in|inside|on|within) (?:the )?(.+)$/)) { const into = S(m[2]!); return into && !/^(?:page|site|website|window|screen)$/.test(into.name ?? '') ? act({ act: 'scroll', in: into, dy: m[1] === 'up' ? -400 : 400 }) : undefined; }
  if (R(new RegExp(`^(.+?) (?:me|mein) (neeche|niche|upar) (?:scroll ${DO}|jao)$`))) { const into = S(m[1]!); return into && act({ act: 'scroll', in: into, dy: m[2] === 'upar' ? -400 : 400 }); }
  if (R(/^paste (?:it |that |this |them )?(?:here|there)$/)) return act({ act: 'paste' }); if (R(/^(?:paste|put) (?:it |that |this |them )(?:in|into|to|on) (?:the )?(.+)$/) || R(/^paste (?:in|into) (?:the )?(.+)$/) || R(new RegExp(`^(?:ise |isko |use |usko )?(.+?) (?:me|mein) paste ${DO}$`))) { const into = S(m[1]!); return into && act({ act: 'paste', into }, /^paste|paste/.test(t)); }
  if (R(/^copy (?:the )?(.+)$/) || R(new RegExp(`^(.+?) (?:ko )?copy ${DO}$`))) { const what: Spot | undefined = /^(?:(?:page|article|video|book|product|main|its) )?(?:title|heading|headline)(?: of (?:this|the) \w+)?$/.test(m[1]!) ? { name: 'title' } : S(m[1]!); return what && !what.it && !/^(?:all|everything|all of it|text|page|selection)$/.test(what.name ?? '') ? act({ act: 'copy', what }, false) : undefined; }
  if (R(/^(?:clear|empty|wipe) (?:the )?(.+? (?:box|field)|(?:box|field))$/)) { const into = S(m[1]!); return into && act({ act: 'fill', into, text: '' }); }
  if (R(/^(?:in|into) (?:the )?(.+?) (?:put|type|write|right|enter) (.+)$/)) { const into = S(m[1]!); if (into) return act({ act: 'fill', into, text: own(m[2]!) }, into.kind === 'field'); } // the ear cannot tell "write" from "right"
  if (R(new RegExp(`^(.+?) (?:me|mein|main) (.+?) ${PUT}$`))) { const into = S(m[1]!); if (into) return act({ act: 'fill', into, text: own(m[2]!) }, into.kind === 'field'); }
  if (R(/^(?:change|correct|fix) (?:the |my )?(.+?) (?:to|into) (.+)$/)) { const into = S(m[1]!); if (into && !into.it) return act({ act: 'fill', into, text: own(m[2]!) }, into.kind === 'field'); }
  if (R(/^(?:put|enter|type|write|right(?! ?click)|fill in|fill) (.+) (?:in|into|to|on|at) (?:the )?(.+?)$/) && !/\b(?:notepad|word|excel|list|note|notes)$/.test(t)) { const into = S(m[2]!); if (into && !into.it) return act({ act: 'fill', into, text: own(m[1]!) }, into.kind === 'field'); }
  if (R(/^(?:fill in|fill|set) (?:the )?(.+?) (?:with|to|as) (.+)$/)) { const into = S(m[1]!); if (into && !into.it) return act({ act: 'fill', into, text: own(m[2]!) }, into.kind === 'field'); }
  if (R(/^(?:sort|order|arrange)(?: it| them| these| this| the (?:results|list|products|items|table|page))? by (?:the )?(.+)$/) || R(new RegExp(`^(.+?) (?:ke hisaab se|se) sort ${DO}$`))) return JOIN.test(m[1]!) ? undefined : act({ act: 'choose', option: { name: m[1]! }, from: { name: 'sort' } });
  if (R(/^(?:choose|select|pick) (.+?) (?:from|in|under|for|out of|as) (?:the )?(.+)$/)) { const option = S(m[1]!), from = S(m[2]!); if (option && from) return act({ act: 'choose', option, from }, !!from.kind); }
  if (R(/^(?:choose|select|pick) (.+)$/) || R(new RegExp(`^(.+?) (?:ko )?(?:select ${DO}|choose ${DO}|chuno|chun lo)$`))) { const option = S(m[1]!); return option && act({ act: 'choose', option }, option.kind === 'option' || points(option)); }
  if (R(/^(double|right)[ -]?click(?: on)? (.+)$/) || R(new RegExp(`^()(.+?) (?:pe|par|ko) right[ -]?click ${DO}$`))) { const what = S(m[2]!); return what && act({ act: 'click', what, how: m[1] === 'double' ? 'double' : 'right' }); }
  { const n = /\b(?:play|start|watch|chala\w*|chala do|baja\w*)\b/.test(t) ? nthVideo(t) : undefined; if (n) return act({ act: 'play', what: { nth: n, kind: 'picture' } }, false); } // on YouTube the web jobs have taken it already
  if (R(/^(?:click|press|tap|hit)(?: on)? (.+)$/) || R(new RegExp(`^(.+?) (?:(?:pe|par|ko) )?(?:click ${DO}|tap ${DO}|press ${DO}|dabao|daba do)$`))) { if (/^(?:the )?(?:enter|return|escape|esc|tab|space|space ?bar|delete|backspace|(?:ctrl|control|alt|shift|win(?:dows)?)\b.*|f\d{1,2})(?: key)?$/.test(m[1]!)) return undefined; const what = S(m[1]!); return what && act({ act: 'click', what }, points(what)); }
  if (R(/^(?:open|show(?: me)?|go to) (?:up )?(.+)$/) || R(new RegExp(`^(.+?) (?:kholo|khol do|open ${DO}|dikhao|dikha do)$`))) { const what = S(m[1]!); return points(what) && what.kind !== 'tab' ? act({ act: 'click', what }) : undefined; } // a plain name is a program or a site
  return undefined;
}
/** The answer to "which one do you mean": a number, a side, or what it stands next to. */
export function answerWords(raw: string): Spot | undefined {
  const t = command(raw).replace(/^(?:i mean |click |press )(?:on )?/, ''); if (!t || t.split(' ').length > 6 || /^(?:what|who|when|where|why|how|is|are|open|close|stop|play|search|yes|no|cancel|never)\b/.test(t)) return undefined;
  const m = /^(?:the )?(?:one )?(?:next to|beside|near|with|for|of|from) (?:the )?(.+)$/.exec(t); if (m) return { by: m[1]! }; const s = spot(t); if (!s || s.it) return undefined; if (s.nth !== undefined || s.side || s.by) { const { kind: _, name: __, ...x } = s; return x; } return s.name ? { by: s.name } : undefined;
}
