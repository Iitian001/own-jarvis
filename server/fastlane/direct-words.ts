/**
 * Everyday wishes that one tool of Jarvis answers by itself: weather, a reminder, a list, a sum, "where is my car", an email with its words. Words in, wish out; nothing happens here.
 * Only whole sentences in which every word is understood. A second order, a "don't" or an unknown word: undefined, and the thinking part gets the sentence as it was said.
 */
import { city } from './cities.ts';
import { fileWant, type FileWant } from './downloads.ts';
import { aboutPermission, plainFacts } from '../memory/learn.ts';
import { figure } from './grammar.ts';
import { asSaid, command } from './text.ts';

export type Want =
  | { do: 'weather'; place?: string; day: 0 | 1; rain?: true; /** goes on from the weather just told */ more?: true }
  | { do: 'remind'; text: string; when: string } | { do: 'timer'; seconds: number; label?: string }
  | { do: 'add'; list?: string; items: string[] } | { do: 'list'; list: string } | { do: 'note'; text: string }
  | { do: 'remember'; text: string; quote: string } | { do: 'recall'; about: string[]; /** he asks what he told: "nothing" is an answer too */ sure?: true }
  | { do: 'sum'; expression: string; /** goes on with the last result */ more?: true } | { do: 'money'; amount: number; from: string; to: string } | { do: 'clock'; place: string } | { do: 'now'; what: 'time' | 'day' }
  | FileWant | { do: 'laptop'; what: 'memory' | 'busy' | 'battery' | 'disk' } | { do: 'find'; name: string; open: boolean } | { do: 'which'; nth: number; /** "open it": there was only one */ only?: true } | { do: 'news'; topic?: string }
  | { do: 'mail'; to: string; subject?: string; text: string } | { do: 'undo'; /** the words can mean nothing else, not even the text in front */ sure?: true };

const NOT = /\b(?:dont|do not|never|unless|except|mat|nahi|instead)\b/, OR = /\b(?:or|ya)\b/;
/** Another order behind the first one. */
const MORE = /\b(?:and|then|aur|phir|also) (?:then |also |please )?(?:open|play|send|search|remind|set|call me|text|message|email|mail|turn|close|start|tell|show|read|write|create|delete|download|translate|mute|pause|add|find|check|scroll|type|make|kholo|chalao|bhejo)\b/;
const DO = '(?:karo|kar do|kardo|kar dena|karna|kar)', SAY = '(?:batao|bata do|bataiye|dikhao|dikha do|sunao|suna do)', IN = '(?:me|mein|main|m)', ASK = '(?:whats|what is|hows|how is|tell me|show me|show|check|give me|get me|get)';
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1), tidy = (s: string): string => s.replace(/[\s,;:.!?]+$/, '').trim();

/** "twenty five minutes" as "25 minutes". Only a number right before one of these units is touched. */
const digits = (t: string, unit: string): string => t.replace(new RegExp(`((?:\\b(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand|and)[ -])+)(?=${unit})`, 'g'), (all, n: string) => { const and = /^and /.exec(n)?.[0] ?? '', f = figure(n.slice(and.length).trim()); return f ? `${and}${f} ` : all; });

/* ---------- weather ---------- */
const PLACE = '([\\p{L}][\\p{L}.\' -]{1,40}?(?:, ?[\\p{L} ]{2,30})?)', NO_PLACE = /\b(?:my|me|this|that|the|here|and|then|or|aur|ya|weather|forecast|morning|evening|night|week|weekend|celsius|fahrenheit|general|detail|details|hindi|english|today|tomorrow|kal|aaj|made)\b|^(?:in|at|for|kya|yahan|yaha)$/;
function weather(t: string, raw: string): Want | undefined {
  const day = (...w: (string | undefined)[]): 0 | 1 => (w.some((x) => /tomorrow|kal/.test(x ?? '')) ? 1 : 0), place = (s: string | undefined): string | undefined | null => (s === undefined ? undefined : NO_PLACE.test(s) ? null : cap(city(asSaid(raw, s))));
  const of = (p: string | undefined, d: 0 | 1, more: object = {}): Want | undefined => { const at = place(p); return at === null ? undefined : { do: 'weather', ...(at ? { place: at } : {}), day: d, ...more }; }; let m: RegExpExecArray | null; const WHEN = '(today|tomorrow|now|right now)', R = (s: string): boolean => !!(m = new RegExp(`^(?:${s})$`, 'u').exec(t));
  if (R(`(?:${ASK} |what will |how will )?(?:the )?(?:weather|temperature)(?: be| look)?(?: like)?(?: ${WHEN})?(?: (?:in|at|for|of) ${PLACE})?(?: (?:be )?(?:like )?${WHEN})?`) && !/^(?:temperature|the temperature)$/.test(t)) return of(m![2], day(m![1], m![3]));
  if (R(`(?:how (?:hot|cold|warm) (?:is|will) it(?: be)?)(?: in ${PLACE})?(?: ${WHEN})?`)) return of(m![1], day(m![2]));
  if (R(`(?:will it rain|is it raining|is it going to rain|will there be rain|do i need an umbrella)(?: ${WHEN})?(?: in ${PLACE})?(?: ${WHEN})?`)) return of(m![2], day(m![1], m![3]), { rain: true });
  if (R(`(?:(aaj|kal) )?(?:${PLACE} (?:ka|ki|${IN}) )?(?:(aaj|kal) )?(?:ka |ki )?(?:mausam|weather|temperature)(?: kaisa| kya| kitna)?(?: hai| he| rahega| hoga| ${SAY})?`) && /\b(?:mausam|hai|he|rahega|hoga|batao|bata do|dikhao|sunao)\b|(?:ka|ki|me|mein) (?:weather|temperature)/.test(t)) return of(m![2], day(m![1], m![3]));
  if (R(`(?:(aaj|kal) )?(?:${PLACE} ${IN} )?(?:(aaj|kal) )?(?:barish|baarish)(?: hogi| hone wali hai| ho rahi hai)(?: kya)?`)) return of(m![2], day(m![1], m![3]), { rain: true });
  if (R('(?:and |what about |how about |and what about |aur )?(?:for )?(?:tomorrow|kal)(?: ka)?')) return { do: 'weather', day: 1, more: true };
  if (R(`(?:and|what about|how about|and what about) (?:in )?${PLACE}`) && / in |^and in /.test(`${t} `)) return of(m![1], 0, { more: true });
  return undefined;
}
/** The answer of the weather tool in one or two sentences to be heard. */
export function weatherSay(text: string, day: 0 | 1, rain = false): string {
  const [first = '', ...rest] = text.split('\n'), now = /^(.+?): (-?\d+°[CF]), ([^,]+)/.exec(first), line = rest.find((l) => l.startsWith(day ? 'Tomorrow: ' : 'Today: '))?.replace(/^\w+: /, ''), place = now?.[1]?.split(',')[0] ?? ''; if (!now || !line) return text.replace(/\nSource:.*$/, '');
  if (rain) { const chance = /(\d+)% chance of rain/.exec(line)?.[1], sky = /°[CF], ([^,]+)/.exec(line)?.[1] ?? '', wet = chance !== undefined ? +chance >= 40 : /rain|drizzle|thunder|sleet/.test(sky), t = /^-?\d+ to -?\d+°[CF]/.exec(line)?.[0] ?? ''; return `${wet ? 'It may rain' : 'It does not look like rain'} in ${place} ${day ? 'tomorrow' : 'today'}: ${chance !== undefined ? `${chance}% chance` : sky}, ${t}.`; }
  return day ? `Tomorrow in ${place}: ${line}.` : `It is ${now[2]} and ${now[3]} in ${place}. Today ${line}.`;
}

/* ---------- reminders and timers ---------- */
const UNIT = '(?:seconds?|secs?|minutes?|mins?|hours?|hrs?|ghante|ghanta|days?|weeks?)', DAYS = '(?:mon|tues|wednes|thurs|fri|satur|sun)day', CLOCK = '\\d{1,2}(?:[:.]\\d\\d)?(?: ?(?:a\\.?m|p\\.?m|oclock))?|noon|midnight';
const SOON = `(?:in|after) (?:\\d+|an?|half an) ${UNIT}(?: and (?:\\d+ ${UNIT}|a half))?`, DATE = `(?:today|tomorrow|tonight|(?:on |next )?${DAYS}|every ${DAYS}|every (?:day|weekday|weekend|morning|evening|night)|daily)(?: (?:morning|afternoon|evening|night))?`, TIME = `(?:${SOON}|(?:${DATE} )?(?:at|by) (?:${CLOCK})(?: (?:${DATE}|in the (?:morning|afternoon|evening)))?|${DATE})`;
const HINDI = '(?:(aaj|kal|roz|har roz) )?(?:(subah|dopahar|shaam|sham|raat) )?(?:(?:ko )?(\\d{1,2})(?:[:.](\\d\\d))? baje|(?:ko|me|mein)\\b)?';
function remind(t0: string, raw: string): Want | undefined {
  const t = digits(t0, UNIT), of = (what: string, when: string): Want | undefined => { const w = what.trim(); return !w || OR.test(w) || NOT.test(w) || MORE.test(w) || new RegExp(`(?:^| )${SOON}(?: |$)| (?:at|by) \\d`).test(w) ? undefined : { do: 'remind', text: tidy(asSaid(raw, w)), when: when.trim() }; };
  let m = new RegExp(`^remind me (${TIME}) (?:to|about|that) (.+)$`).exec(t); if (m) return of(m[2]!, m[1]!); m = new RegExp(`^remind me (?:to|about|that) (.+?) (${TIME})$`).exec(t); if (m) return of(m[1]!, m[2]!);
  const end = / (?:(?:ka|ki|ke liye|ko) )?(?:yaad (?:dilana|dila do|dila dena|dilao|karana|kara do|kara dena)|remind (?:karo|kar do|karna|kar dena|karwana))$/.exec(t); if (!end) return undefined; const body = t.slice(0, end.index).replace(/^mujhe /, '').replace(/ mujhe /, ' '), h = new RegExp(`^(\\d+|ek|aadha|aadhe) (${UNIT}) (?:ke )?(?:baad|bad|${IN}) (.+)$`).exec(body);
  if (h) return of(h[3]!, `in ${{ ek: '1', aadha: 'half an', aadhe: 'half an' }[h[1]!] ?? h[1]} ${h[2]!.replace(/^ghant[ae]$/, 'hour').replace(/s$/, '')}${/^(?:1|ek|aadh.)$/.test(h[1]!) ? '' : 's'}`);
  const d = new RegExp(`^${HINDI} (.+)$`).exec(body); if (!d || !(d[1] || d[3])) return undefined; const part = d[2] ?? '', hour = d[3], ap = /subah/.test(part) ? ' am' : part ? ' pm' : '', day = { aaj: 'today', kal: 'tomorrow', roz: 'every day', 'har roz': 'every day' }[d[1] ?? ''] ?? '';
  return of(d[5]!, `${day}${hour ? ` at ${hour}${d[4] ? `:${d[4]}` : ''}${ap}` : /subah/.test(part) ? ' morning' : part ? ' evening' : ''}`);
}
const SPAN = '(\\d+|an?|half an) (seconds?|secs?|minutes?|mins?|hours?|hrs?|ghante|ghanta)(?: (?:and )?(\\d+) (seconds?|secs?|minutes?|mins?))?';
function timer(t0: string, raw: string): Want | undefined {
  const t = digits(t0, '(?:sec|min|hour|hr)'), m = new RegExp(`^(?:(?:set|start|put on|put)(?: me)? )?(?:a |the )?timer (?:for|of) ${SPAN}(?: (?:for|to) (.+))?$`).exec(t) ?? new RegExp(`^(?:set|start|put on)(?: me)? (?:a |an )?${SPAN.replaceAll(') (', ')[ -](')} timer(?: (?:for|to) (.+))?$`).exec(t) ?? new RegExp(`^${SPAN} (?:ka|ke liye) timer(?: (?:lagao|laga do|set ${DO}|start ${DO}|chalu ${DO}))?()$`).exec(t); if (!m) return undefined;
  const one = (n: string, u: string): number => (/^an?$/.test(n) ? 1 : n === 'half an' ? 0.5 : +n) * (/^s/.test(u) ? 1 : /^m/.test(u) ? 60 : 3600), seconds = one(m[1]!, m[2]!) + (m[3] ? one(m[3], m[4]!) : 0), label = m[5]; if (seconds < 1 || seconds > 86_400 || (label && (MORE.test(label) || label.includes('/')))) return undefined;
  return { do: 'timer', seconds, ...(label ? { label: asSaid(raw, label) } : {}) };
}

/* ---------- lists, notes, memory ---------- */
const LIST = '((?:shopping|grocery|groceries|to[ -]?do|todo|packing|gift|guest|book|movie|bucket|task|work|homework|sabzi|kharidari|[\\p{L}]+))[ -]list', NO_LIST = /^(?:play|wish|watch|reading|black|white|the|this|that|my|a|contact|mailing|favourites?|first|last|long|short|price)$/, THING = /^(?:it|this|that|these|those|them|him|her|this \w+|that \w+|isko|ise|ye|yeh|something|everything)\b/;
const listName = (n: string): string | undefined => (NO_LIST.test(n) ? undefined : `${cap(n.replace(/^to ?do$/, 'to-do'))} list`);
function lists(t: string, raw: string): Want | undefined {
  const things = (s: string, list?: string): Want | undefined => { const items = asSaid(raw, s).split(/\s*,\s*(?:and\s+|aur\s+)?|\s+(?:and|aur)\s+/i).map((x) => cap(tidy(x))).filter(Boolean); return !items.length || items.some((x) => THING.test(x.toLowerCase()) || x.length > 80) || MORE.test(s) || NOT.test(s) ? undefined : { do: 'add', ...(list ? { list } : {}), items }; };
  let m = new RegExp(`^(?:add|put|write) (.+) (?:to|on|in|onto) (?:my |the |our )?${LIST}$`, 'u').exec(t); if (m) { const l = listName(m[2]!); return l ? things(m[1]!, l) : undefined; }
  m = new RegExp(`^(?:meri |my |mere )?${LIST} (?:${IN}|par|pe) (.+?) (?:bhi )?(?:add ${DO}|add|likho|likh do|daalo|daal do|dalo|dal do|jodo|jod do)$`, 'u').exec(t) ?? new RegExp(`^(?<b>.+?) (?:ko )?(?:meri |my )?${LIST.replace('((', '(?<n>(')} (?:${IN}|par|pe) (?:add ${DO}|add|likho|likh do|daalo|daal do|dalo|dal do|jodo|jod do)$`, 'u').exec(t); if (m) { const l = listName(m.groups?.n ?? m[1]!); return l ? things(m.groups?.b ?? m[2]!, l) : undefined; }
  m = /^(?:also )?(?:add|put) (.+?) (?:to|on) (?:it|the list|that list)$/.exec(t); if (m) return things(m[1]!);
  m = new RegExp(`^(?:whats|what is|what do i have|read|read out|show|show me|tell me|tell me whats)(?: me)?(?: on| in)? (?:my |the )?${LIST}$`, 'u').exec(t) ?? new RegExp(`^(?:meri |my )?${LIST}(?: ${IN})? (?:${SAY}|padho|padh do|kya hai|kya kya hai)$`, 'u').exec(t); if (m) { const l = listName(m[1]!); return l ? { do: 'list', list: l } : undefined; }
  m = /^(?:(?:make|take|save|create|add|write)(?: me)? (?:a |an )?(?:quick |new )?note (?:that says|that|saying)|note down(?: that)?|note (?:karo|kar lo|kar do|kar lena)(?: ki)?) (.+)$/.exec(t); if (m && !THING.test(m[1]!) && !MORE.test(m[1]!)) return { do: 'note', text: cap(tidy(asSaid(raw, m[1]!, true))) };
  return undefined;
}
const SMALL = new Set('is are was were do does did i you me my the a an of to in on at for about that what where when who which how it now again tell told remember know have has had kahan kaha kya kab kaun hai he hain tha thi meri mera mere ka ki ke ko par pe se'.split(' '));
function memory(t: string, raw: string): Want | undefined {
  if (/\?\s*$/.test(raw) && /^(?:do|did|can|will) you/.test(t)) return undefined;
  if (/^(?:please )?remember /.test(t) && !aboutPermission(raw) && !MORE.test(t)) { const f = plainFacts(raw)[0]; if (f && f.area === 'about' && /^(?:please )?remember/i.test(f.quote) && !THING.test(command(f.quote).replace(/^remember (?:that )?/, ''))) return { do: 'remember', text: f.text, quote: f.quote }; return undefined; }
  const h = /^(?:ye |yeh )?yaad (?:rakho|rakhna|rakh lo|rakh lena)(?: ki)? (.+)$/.exec(t); if (h && !aboutPermission(raw) && !MORE.test(h[1]!) && h[1]!.split(' ').length > 2) { const q = tidy(asSaid(raw, h[1]!, true)); return { do: 'remember', text: `In the owner's words: "${q}"`, quote: q }; }
  const about = (s: string, sure?: true): Want | undefined => { const w = (s.match(/[\p{L}\p{N}]+/gu) ?? []).filter((x) => !SMALL.has(x)); return w.length && w.length < 7 && !OR.test(s) && !MORE.test(s) ? { do: 'recall', about: w, ...(sure ? { sure } : {}) } : undefined; };
  let m = /^(?:what do you (?:remember|know) about|what did i (?:tell|say)(?: to)?(?: you)? about) (?:my )?(.+)$/.exec(t); if (m) return about(m[1]!, true); m = /^(?:where|when|who|what) (?:is|are|was|were|did i put|did i park|did i keep|do i keep) (my .+)$/.exec(t) ?? /^(?:wheres|whens|whos|whats) (my .+)$/.exec(t); if (m) return about(m[1]!);
  m = /^((?:meri|mera|mere) .+?) (?:kahan|kaha|kab|kya|kaun)(?: rakhi| rakha| park ki| par| pe)? (?:hai|he|hain|thi|tha)$/.exec(t); return m ? about(m[1]!) : undefined;
}

/* ---------- sums, money, clocks ---------- */
const CUR: Record<string, string> = { dollar: 'USD', dollars: 'USD', 'us dollars': 'USD', usd: 'USD', rupee: 'INR', rupees: 'INR', rupaye: 'INR', rupay: 'INR', rupaiye: 'INR', inr: 'INR', euro: 'EUR', euros: 'EUR', eur: 'EUR', pound: 'GBP', pounds: 'GBP', gbp: 'GBP', yen: 'JPY', jpy: 'JPY', dirham: 'AED', dirhams: 'AED', aed: 'AED', yuan: 'CNY', 'swiss francs': 'CHF', chf: 'CHF', 'canadian dollars': 'CAD', cad: 'CAD', 'australian dollars': 'AUD', aud: 'AUD', 'singapore dollars': 'SGD', sgd: 'SGD', baht: 'THB' }, CURS = Object.keys(CUR).sort((a, b) => b.length - a.length).join('|'), SIGNS: Record<string, string> = { $: 'dollars', '₹': 'rupees', '€': 'euros', '£': 'pounds' };
function numbers(t0: string): Want | undefined {
  let t = t0.replace(/([$₹€£]) ?(\d[\d,.]*)/g, (_a, s: string, n: string) => `${n} ${SIGNS[s]}`).replace(/(\d),(?=\d)/g, '$1'); t = digits(t, `(?:${CURS})\\b`);
  let m = new RegExp(`^(?:(?:how much|what) (?:is|are) |whats |convert |change )?(\\d+(?:\\.\\d+)?|a|one) (${CURS}) (?:in|to|into) (${CURS})(?: today| now)?$`).exec(t) ?? new RegExp(`^(\\d+(?:\\.\\d+)?|ek) (${CURS}) (?:(?:ko|ka|ke|${IN}) )?(?:kitne )?(${CURS}) (?:${IN} )?(?:(?:convert|change) ${DO}|(?:kitne |kitna )?(?:hota hai|hote hain|hote hai|hai|hain|hue|${SAY}))$`).exec(t); if (m && CUR[m[2]!] !== CUR[m[3]!]) return { do: 'money', amount: /^(?:a|one|ek)$/.test(m[1]!) ? 1 : +m[1]!, from: CUR[m[2]!]!, to: CUR[m[3]!]! };
  m = /^(?:and )?(?:divide|split) (?:it|that|this) (?:equally )?(?:by|between|among|into) (\w+)(?: (?:people|persons?|friends|of us|parts))?$/.exec(t); if (m) { const n = figure(m[1]!); return n && +n > 0 ? { do: 'sum', expression: `/${n}`, more: true } : undefined; }
  m = /^(\d+(?:\.\d+)?) ka (\d+(?:\.\d+)?) ?(?:percent|pratishat|%)(?: kitna| kya)?(?: hai| hota hai| hoga| batao)?$/.exec(t); if (m) return { do: 'sum', expression: `${m[2]}% of ${m[1]}` };
  const lead = /^(?:whats|what is|how much is|how much are|calculate|work out|compute|tell me|kitna hai) /.exec(t)?.[0] ?? ''; let e = t.slice(lead.length).replace(/ (?:kitna hai|kitna hota hai|kitna hoga|kitne hote hain|batao|equals?)$/, '').replace(/ ?= ?$/, ''); const hindi = e !== t.slice(lead.length); if (!lead && !hindi) return undefined;
  const sign = ' plus | minus | times | multiplied by | divided by | percent of | percent$|%'; e = e.split(new RegExp(`(${sign})`)).map((p) => (new RegExp(`^(?:${sign})$`).test(p) ? p : figure(p.trim()) ?? p)).join('').replace(/percent of/g, '% of').replace(/plus/g, '+').replace(/minus/g, '-').replace(/times|multiplied by/g, '*').replace(/divided by/g, '/').replace(/ percent/g, '%').replace(/(?<=\d) ?x ?(?=\d)/g, ' * ').replace(/\s+/g, ' ').trim();
  if (!/^[\d .+\-*/×÷%()^]+$/.test(e.replace(/% of /g, '% '))) return undefined; if (/^\d+ ?% ?\d/.test(e) || (e.match(/\d+(?:\.\d+)?/g)?.length ?? 0) < 2) return undefined; if (/^\d+ ?\/ ?\d+(?: ?\/ ?\d+)?$/.test(e) && !/divided/.test(t) && !/^calculate|^work out|^compute/.test(t)) return undefined; return { do: 'sum', expression: e }; // "9/11" and "24/7" are no sums
}
function clock(t: string, raw: string): Want | undefined {
  // The clock of the laptop itself: no internet and no model is needed for it.
  if (/^(?:whats the time|what is the time|tell me the time|what time is it|(?:abhi )?(?:kitne baje (?:hai|hain|he|hue hain)|kya time (?:hai|hua hai|ho raha hai)|time kya (?:hai|hua hai|ho raha hai)))(?: right now| now| abhi)?$/.test(t)) return { do: 'now', what: 'time' };
  if (/^(?:whats|what is|tell me) (?:the date|todays date|the date today)$|^what (?:day|date) is it(?: today)?$|^what (?:day|date) is today$|^aaj (?:kya (?:date|tarikh|din)|kaun ?sa din) hai$/.test(t)) return { do: 'now', what: 'day' };
  const m = new RegExp(`^(?:whats the time|what is the time|tell me the time|what time is it|time)(?: right now| now)? in ${PLACE}(?: right now| now)?$`, 'u').exec(t) ?? new RegExp(`^${PLACE} ${IN} (?:abhi )?(?:kitne baje (?:hai|hain|he|hue hain)|kya time (?:hai|hua hai|ho raha hai)|time kya (?:hai|hua hai|ho raha hai))$`, 'u').exec(t);
  return m && !NO_PLACE.test(m[1]!) ? { do: 'clock', place: cap(asSaid(raw, m[1]!)) } : undefined;
}

/* ---------- the laptop, files, news, mail, undo ---------- */
function laptop(t: string): Want | undefined {
  const MINE = '(?:my |the |this )?(?:laptops?|computers?|pcs?)', of = (what: 'memory' | 'busy' | 'battery' | 'disk'): Want => ({ do: 'laptop', what });
  if (new RegExp(`^(?:what|which (?:program|app)|whats|what is|who is)(?: is)? (?:using|eating|taking|taking up|hogging|filling)(?: up)?(?: all| so much| most| most of)?(?: of)?(?: (?:${MINE}|my|the))? (?:memory|ram)(?: right now| now)?$|^(?:${MINE} )?(?:ki |ka )?(?:ram|memory) (?:kaun|kya|kon) (?:kha|use|le) (?:kar )?raha hai$`).test(t)) return of('memory');
  if (new RegExp(`^(?:why is ${MINE} (?:so |running )?(?:so )?(?:slow|hot|loud)|(?:what|whats|what is)(?: is)? (?:slowing (?:down )?${MINE}(?: down)?|(?:using|eating)(?: up)?(?: ${MINE}| my| the)? (?:cpu|processor))|(?:mera |my )?(?:laptop|computer|pc) (?:itna )?(?:slow|garam|hang) (?:kyu|kyun|kyon|kyo)(?: chal raha| ho raha)? (?:hai|he))$`).test(t)) return of('busy');
  if (new RegExp(`^(?:(?:how much|whats the|what is the|check the|check my|hows the) (?:charge|battery)(?: level)?(?: is| do i have)?(?: left)?(?: on ${MINE})?|(?:laptop ki )?battery kitni (?:hai|bachi hai|he))$`).test(t)) return of('battery');
  if (new RegExp(`^(?:how much (?:disk |free |storage )?(?:space|storage)(?: is| do i have)?(?: left| free)?(?: on ${MINE})?|(?:laptop me |disk me |laptop mein )?(?:kitni )?(?:jagah|storage) (?:kitni )?(?:bachi|khali) hai)$`).test(t)) return of('disk'); return undefined;
}
const KIND = '(?:file|document|pdf|photo|picture|image|spreadsheet|excel sheet|presentation|ppt|bill|invoice|ticket|resume|cv|report|notes)';
function find(t: string, raw: string): Want | undefined {
  const of = (n: string, open: boolean): Want | undefined => { const w = tidy(asSaid(raw, n)); return !w || w.length > 80 || THING.test(n) || MORE.test(n) || NOT.test(n) || /\b(?:on|from|online|near)\b/.test(n) ? undefined : { do: 'find', name: w, open }; }; let m: RegExpExecArray | null;
  const nth = /^(?:(?:open )?the )?(first|second|third|newest|1st|2nd|3rd|pehla|pehli|doosra|doosri|teesra|teesri)(?: one| file| wala| wali)?(?: kholo)?$/.exec(t); if (nth) return { do: 'which', nth: /^(?:first|newest|1st|pehl)/.test(nth[1]!) ? 1 : /^(?:second|2nd|doosr)/.test(nth[1]!) ? 2 : 3 };
  if (/^open (?:it|that|that file|the file)$/.test(t)) return { do: 'which', nth: 1, only: true };
  const OPEN = '(?: and then| and|,)? (?:then )?open (?:it|that)(?: for me)?'; if ((m = new RegExp(`^(?:find|look for|search for|locate) (?:me )?(?:my|the) (?:file|document|pdf|photo|picture|presentation|spreadsheet) (?:called |named |with the name )(.+?)(${OPEN})?$`).exec(t))) return of(m[1]!, !!m[2]);
  if ((m = new RegExp(`^(?:find|look for|locate) (?:me )?my (.+?)${OPEN}$`).exec(t))) return of(m[1]!.replace(/ (?:file|document)$/, ''), true); if ((m = new RegExp(`^(?:find|look for|locate|search for) (?:me )?the (.+?) (?:file|document|pdf|photo|picture|presentation|spreadsheet)${OPEN}$`).exec(t))) return of(m[1]!, true);
  if ((m = new RegExp(`^(?:find|locate|look for|where is|wheres|where did i (?:save|put)) (?:me )?my (.+?)( ${KIND})$`).exec(t))) return of(/^ (?:file|document|pdf)$/.test(m[2]!) ? m[1]! : m[1]! + m[2]!, false);
  if ((m = /^(?:meri |mera |my )?(.+?)(?: (?:wali|wala|ki|naam ki|naam wali))? file (?:dhundo|dhoondo|dhundho|khojo|dhundh do|dhundh ke|dhund ke|dhoondh ke)( (?:aur |phir )?(?:kholo|khol do|open karo))?$/.exec(t))) return of(m[1]!, !!m[2]); return undefined;
}
function news(t: string, raw: string): Want | undefined {
  const m = new RegExp(`^(?:(?:${ASK}|whats|what are|read me|read|tell me about) )?(?:the |todays |some )?(?:todays |latest |top |new )*(?:news|headlines|top stories)(?: headlines)?(?: (?:today|now|this morning))?(?: (?:about|on) (.+?))?(?: today| right now)?$`).exec(t); if (m && t !== 'news' && !/^(?:show|get) /.test(t.replace(/^(?:show|get) me/, ''))) return m[1] ? (OR.test(m[1]) || MORE.test(m[1]) || SITEY.test(m[1]) ? undefined : { do: 'news', topic: asSaid(raw, m[1]) }) : { do: 'news' };
  return new RegExp(`^(?:mujhe )?(?:aaj ki |aaj ka |taza |taaza |latest )*(?:khabar|khabre|khabrein|khabren|news|samachar|headlines) ${SAY}$`).test(t) ? { do: 'news' } : undefined;
}
const SITEY = /\b(?:bbc|google|youtube|twitter|cnn|ndtv|tv|my)\b/;
function mail(t: string, raw: string): Want | undefined {
  const m = /^(?:(?:send|write) (?:an? )?(?:quick )?(?:e-?mail|mail) to|(?:e-?mail|mail)) (?:my friend )?([\p{L}][\p{L}.' -]{0,40}?)(?: with(?: the)? subject (.+?))? (?:saying(?: that)?|that says|and say(?: that)?|and tell (?:him|her|them)(?: that)?|to say(?: that)?) (.+)$/u.exec(t) ?? /^([\p{L}][\p{L}.' -]{0,40}?) ko (?:ek )?(?:e-?mail|mail) (?:karo|kar do|bhejo|bhej do|likho|likh do)()(?: ki)? (.+)$/u.exec(t);
  if (!m || /^(?:my|the|him|her|them|me|all|everyone|a|an)\b|\b(?:and|or|aur|about|with)\b/.test(m[1]!)) return undefined; const text = asSaid(raw, m[3]!, true).replace(/^["“](.+)["”]$/s, '$1'); return { do: 'mail', to: asSaid(raw, m[1]!), ...(m[2] ? { subject: cap(asSaid(raw, m[2])) } : {}), text: cap(text.trim()).replace(/\.$/, '') };
}
const undo = (t: string): Want | undefined => (/^(?:undo|undo (?:that|it|this)|(?:isko |ise )?undo (?:karo|kar do))$/.test(t) ? { do: 'undo' } : /^(?:undo (?:the |that )?last (?:thing|change|step|one|action)|undo what you (?:just )?did|put (?:everything|all of them|all the files|the files|them) back(?: (?:where (?:they were|it was)|again|as (?:they were|it was)))?|(?:sab|sab kuch|files) wapas (?:rakho|rakh do|kar do|karo|le aao))$/.test(t) ? { do: 'undo', sure: true } : undefined);

const RULES: ((t: string, raw: string) => Want | undefined)[] = [undo, remind, timer, lists, fileWant, find, memory, numbers, clock, laptop, weather, news];
export function direct(raw: string): Want | undefined {
  const said = raw.trim(); if (said.length > 600 || said.includes('\n')) return undefined; const t = command(said).replace(/ right$/, (r) => (/\bright now\W*$/i.test(said) ? '' : r)); if (!t) return undefined; const m = mail(t, said); if (m) return m; // what is written to somebody may hold any word
  if (t.length > 200 || /^(?:dont|do not|never)\b/.test(t)) return undefined; for (const r of RULES) { const w = r(t, said); if (w) return w; } return undefined;
}
