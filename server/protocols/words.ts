/**
 * The owner's words to steps and starts, and back. No model. Every step also has a plain sentence that reads back to the same step,
 * so a protocol can be changed as lines of text. A part that no rule explains is said so and never guessed.
 */
import type { JobWhen, ProtocolPlace, ProtocolStart, ProtocolStep, Told } from '../../shared/index.ts';
import { appNames, figure, instant, STOP, type Act, type Ctx } from '../fastlane/grammar.ts';
import { place } from '../fastlane/programs.ts';
import { siteNamed } from '../fastlane/sites.ts';
import { asSaid, clean, command } from '../fastlane/text.ts';
import { parseWhen, sayWhen } from '../schedule/when.ts';

export type Understood = { steps: Told<ProtocolStep>[]; unknown: string[]; notes: string[] };
const PLACES: Record<ProtocolPlace, string> = { left: 'on the left', right: 'on the right', top: 'at the top', bottom: 'at the bottom', topleft: 'in the top left corner', topright: 'in the top right corner', bottomleft: 'in the bottom left corner', bottomright: 'in the bottom right corner', center: 'in the middle', next: 'on the other screen', max: 'full screen', min: 'minimised' };
const cap = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1), quote = (s: string): string => `"${s.replaceAll('"', "'")}"`;
export function tellStep(s: ProtocolStep): string {
  switch (s.do) {
    case 'open': return `Open ${s.name}${s.place ? ` ${PLACES[s.place]}` : ''}`;
    case 'place': return s.place === 'min' ? `Minimise ${s.name}` : `Put ${s.name} ${PLACES[s.place]}`;
    case 'close': return `Close ${s.name}`; case 'closeAll': return s.mine ? 'Close everything Jarvis opened' : 'Close everything';
    case 'volume': return s.mute !== undefined ? (s.mute ? 'Mute the sound' : 'Unmute the sound') : s.level !== undefined ? `Set the volume to ${s.level}` : `Turn the volume ${(s.by ?? 0) > 0 ? 'up' : 'down'}`;
    case 'brightness': return s.level !== undefined ? `Set the brightness to ${s.level}` : `Turn the brightness ${(s.by ?? 0) > 0 ? 'up' : 'down'}`;
    case 'media': return { play: 'Play the music', pause: 'Pause the music', next: 'Next song', prev: 'Previous song' }[s.what];
    case 'say': return `Say ${quote(s.words)}`; case 'event': return `Tell me ${s.day}'s first event`; case 'briefing': return 'Give me the briefing'; case 'weather': return 'Tell me the weather';
    case 'sort': return 'Sort the Downloads folder'; case 'wait': { const n = s.seconds % 60 ? s.seconds : s.seconds / 60; return `Wait ${n} ${s.seconds % 60 ? 'second' : 'minute'}${n === 1 ? '' : 's'}`; } case 'lock': return 'Lock the laptop'; case 'order': return cap(s.words);
  }
}
export const told = <T extends ProtocolStep>(s: T): Told<T> => ({ ...s, text: tellStep(s) });

/* ---------- steps ---------- */
const DO = '(?:karo|karna|kar do|kardo|kar dena|kar de|karo na)', KHOLO = '(?:kholo|kholna|khol do|khol dena|khol|open karo|open kar do|start karo|chalu karo|chalu kar do|chalao|chala do)', BAND = `(?:band ${DO}|close ${DO})`;
/** A part that starts like this is an order of its own and never the rest of a list of names. */
const VERB = /^(open|start|launch|run|close|shut|quit|exit|put|move|snap|keep|place|arrange|maximi[sz]e|minimi[sz]e|set|turn|make|mute|unmute|lower|raise|increase|decrease|reduce|dim|brighten|volume|brightness|play|pause|resume|stop|next|previous|skip|search|google|look|find|type|write|click|press|scroll|go|switch|show|hide|tell|say|read|give|send|message|email|mail|whatsapp|text|call|remind|wait|lock|sort|clean|tidy|organi[sz]e|delete|save|copy|paste|select|order|buy|pay|book|bolo|batao|ask|check|enable|disable|connect|download|upload|create|add)\b/;
const NAME_LAST = new RegExp(`^(?:${KHOLO}|${BAND})$`);
type Shape = { steps: ProtocolStep[]; /** the verb a following bare name takes over */ verb?: 'open' | 'close' | 'put'; notes?: string[] };
const lvl = (s: string): number | undefined => { const n = figure(s) ?? ({ full: '100', max: '100', maximum: '100', half: '50', zero: '0', minimum: '0' } as Record<string, string>)[s]; return n !== undefined && /^\d+$/.test(n) && +n <= 100 ? +n : undefined; };
/** "… on the left", "… full screen" at the end of a name. */
function spot(s: string): { name: string; place: ProtocolPlace } | undefined {
  const full = /^(.+?) (?:in |on )?(?:full ?screen|maximi[sz]ed|full size|bada)$/.exec(s); if (full) return { name: full[1]!, place: 'max' }; const min = /^(.+?) minimi[sz]ed$/.exec(s); if (min) return { name: min[1]!, place: 'min' };
  const m = /^(.+?) (?:(?:to|on|in|into|at|ko) )?((?:the |my )?(?:left|right|top|bottom|upper|lower|middle|center|centre|other|second|baye|bayi|daye|dayi|upar|neeche|niche|beech|bich|dusri|doosri)(?: (?:left|right|half|side|corner|screen|monitor|taraf|edge))*(?: of (?:the |my )?(?:screen|display))?)(?: (?:me|mein|par|pe))?$/.exec(s); const p = m && place(m[2]!); return p && p !== 'max' ? { name: m[1]!.replace(/ ko$/, ''), place: p as ProtocolPlace } : undefined;
}
/** The program, page, file or folder of this name, as the fast lane would open it. `name` is what is saved and shown. */
type Target = { act?: Act; name: string; which?: string[] };
const looked = new WeakMap<Ctx, Map<string, Target>>();
export function target(name: string, x: Ctx): Target { // one sentence asks for the same names again and again
  let m = looked.get(x); if (!m) looked.set(x, (m = new Map())); let t = m.get(name); if (!t) m.set(name, (t = find1(name, x))); return t;
}
function find1(name: string, x: Ctx): Target {
  const h = instant(`open ${name}`, x); if (h?.kind === 'which') return { name, which: h.choices }; if (h?.kind !== 'do' || h.acts.length !== 1) return { name }; const a = h.acts[0]!;
  if (a.do === 'app') return { act: a, name: a.name }; if (a.do === 'front') return { act: a, name: x.apps.find((n) => instant(`open ${n}`, { ...x, open: x.open.filter((w) => w.app === a.app) })?.kind === 'do' && x.open.some((w) => w.app === a.app && w.names.some((m) => m === n.toLowerCase()))) ?? name };
  if (a.do === 'site') return { act: a, name: siteNamed(name)?.name ?? name }; if (a.do === 'keys' || a.do === 'window') return { name }; return { act: a, name };
}
function naming(said: string, raw: string, x: Ctx): { name: string; note?: string } | undefined {
  const words = said.replace(/^(?:the|my|a|an) /, '').replace(/ (?:app|application|program|website)$/, ''); if (!words || words.split(' ').length > 5) return undefined; const t = target(words, x), own = asSaid(raw, words);
  if (t.which) return { name: own, note: `"${own}" can mean ${t.which.join(' or ')}. Say the full name.` }; if (t.act) return { name: t.name === words ? own : t.name }; if (/["<>|*;$`]|(?:^|\s)[-/]\w/.test(own)) return undefined; return { name: cap(own), ...(x.apps.length ? { note: `I do not find "${own}" on this laptop.` } : {}) };
}
/** Speech brings no commas: "notepad calculator paint". Only when every word belongs to something that is really there. */
function several(said: string, x: Ctx): string[] | undefined {
  const w = said.split(' '), out: string[] = []; if (w.length < 2 || w.length > 24) return undefined;
  for (let i = 0; i < w.length; ) { if (/^(?:the|my|a|an)$/.test(w[i]!) && i < w.length - 1) { i++; continue; } let n = 0; for (let k = Math.min(4, w.length - i); k > 0 && !n; k--) { const t = target(w.slice(i, i + k).join(' '), x); if (t.act) { out.push(t.name === w.slice(i, i + k).join(' ') ? cap(t.name) : t.name); n = k; } } if (!n) return undefined; i += n; }
  return out.length > 1 ? out : undefined;
}
function one(raw: string, x: Ctx): Shape | undefined {
  raw = raw.replace(/^(open|close|put|set|start|play|pause|mute|turn|tell|lock|sort|say|show|move|dim|wait|clean)s\b/i, '$1'); // "a protocol that opens Chrome"
  const t = command(raw); let m!: RegExpExecArray; const R = (re: RegExp | string): boolean => { const k = (typeof re === 'string' ? new RegExp(`^(?:${re})$`) : re).exec(t); if (k) m = k; return !!k; }; if (!t || STOP.test(t)) return undefined;
  const s = (...steps: ProtocolStep[]): Shape => ({ steps });
  if (R(`(?:close|shut|quit|exit)(?: down)? (?:everything|all|all of it|(?:all|every)(?: the| my| open)* (?:apps?|programs?|windows?))(?: (?:that )?(?:i|we)(?: have|ve)? (?:opened|open|started)| (?:that is |that are )?(?:open|running))?|(?:sab|sab kuch|sabhi|saare|saari|sare)(?: (?:apps?|programs?|windows?|cheez|cheezen))?(?: (?:jo )?(?:maine|mene) (?:khola|kholi|khole)(?: hai| hain)?)? ${BAND}`)) return s({ do: 'closeAll' });
  if (R(`(?:close|shut|quit) (?:everything|all|all (?:the )?(?:apps|programs|windows))(?: that| which)? (?:you|jarvis|this|it)(?: have|ve| has)? (?:opened|started)`)) return s({ do: 'closeAll', mine: true });
  if (R(/^(?:(?:tell|read|show|give)(?: me)?(?: about)?|what is|whats) (?:my |the )?(today|tomorrow)s? (?:first|next) (?:event|meeting|appointment|class|calendar event)$/) || R(/^(?:tell|read|show|give)(?: me)? (?:my |the )?(?:first|next) (?:event|meeting|appointment|class) (?:of |for |on )?(today|tomorrow)$/)) return s({ do: 'event', day: m[1] as 'today' });
  if (R(/^(kal|aaj) (?:ka|ki) (?:pehla|pehli|pahla|pahli) (?:event|meeting|class|appointment) (?:batao|bata do|batana|sunao)$/)) return s({ do: 'event', day: m[1] === 'kal' ? 'tomorrow' : 'today' });
  if (R(/^(?:(?:give|read|tell|play|start|show|do)(?: me)? )?(?:the |my |a )?(?:morning |daily )?briefing(?: (?:sunao|batao|do|bata do|suna do))?$/)) return s({ do: 'briefing' });
  if (R(/^(?:(?:tell|show|give|read)(?: me)? |what is |whats )?(?:the |todays )?weather(?: today| report)?$/) || R(/^(?:aaj ka )?(?:mausam|weather) (?:batao|bata do|sunao)$/)) return s({ do: 'weather' });
  if (R(/^say (.+)$/) || R(/^(?:tell me|bolo|bolna) (?:that |ki )?(["“'].+["”'])$/)) { const text = asSaid(raw, m[1]!, true).replace(/^["“'](.+?)["”']?$/s, '$1').trim(); return text ? s({ do: 'say', words: text.slice(0, 300) }) : undefined; }
  if (R(/^(?:wait|pause) (?:for )?(.+?) ?(seconds?|secs?|minutes?|mins?)$/) || R(/^(.+?) (seconds?|minutes?|mins?) (?:ruko|wait karo|ruk jao)$/)) { const n = Number(figure(m[1]!) ?? (/^an?$/.test(m[1]!) ? 1 : NaN)) * (m[2]!.startsWith('m') ? 60 : 1); return n >= 1 && n <= 600 ? s({ do: 'wait', seconds: Math.round(n) }) : undefined; }
  if (R(/^(?:sort|clean|clean up|tidy|tidy up|organi[sz]e|arrange|sort out)(?: up)? (?:the |my )?downloads?(?: folder)?(?: up)?(?: into (?:folders|types))?$/) || R(`downloads?(?: folder)?(?: ko)? (?:saaf|sort|organi[sz]e|clean|theek) ${DO}`)) return s({ do: 'sort' });
  if (R(/^(?:turn |put |set |change |make )?(?:the |my )?(?:volume|sound|awaaz|awaz)(?: ko)? (?:to |at )?(.+?)(?: ?percent| ?%)?(?: (?:par|pe)?(?: ?set)? ?(?:karo|kar do|rakho|rakh do))?$/)) { const n = lvl(m[1]!); if (n !== undefined) return s({ do: 'volume', level: n }); }
  if (R(/^(?:turn |put |set |change |make )?(?:the |my )?(?:screen )?brightness(?: ko)? (?:to |at )?(.+?)(?: ?percent| ?%)?(?: (?:par|pe)?(?: ?set)? ?(?:karo|kar do|rakho|rakh do))?$/)) { const n = lvl(m[1]!); if (n !== undefined) return s({ do: 'brightness', level: n }); }
  if (R(/^(?:turn )?(?:the )?(?:screen )?brightness (?:thoda |thodi )?(up|down|kam|badhao|badha do|zyada)(?: (?:karo|kar do))?$/) || R(/^turn (up|down) (?:the )?(?:screen )?brightness$/) || R(/^(dim|brighten|lower|raise|increase|decrease|reduce) (?:the |my )?(?:screen|brightness|screen brightness|display)$/)) return s({ do: 'brightness', by: /up|badha|zyada|brighten|raise|incr/.test(m[1]!) ? 15 : -15 });
  if (R(/^(?:mute|silence)(?: (?:the |my )?(?:sound|laptop|audio|volume|everything))?$/) || R(/^(?:turn |switch )?(?:the )?(?:sound|awaaz|awaz) (?:off|band karo|band kar do)$/)) return s({ do: 'volume', mute: true });
  if (R(/^lock (?:the |my |this )?(?:laptop|computer|pc|screen)$/) || R(`(?:laptop|computer|pc|screen) (?:ko )?lock ${DO}`)) return s({ do: 'lock' });

  // Windows go by the name of the program, not by what is open while the owner says this.
  const max = /^(maximi[sz]e|minimi[sz]e) (.+)$/.exec(t) ?? /^(?:(make|show|put)) (.+?) (?:in )?(?:full ?screen|full size|as big as possible)$/.exec(t); if (max && !/^(?:this|it|that|the window|window|everything|all.*)$/.test(max[2]!)) { const n = naming(max[2]!, raw, x); if (n) return { steps: [{ do: 'place', name: n.name, place: max[1]!.startsWith('min') ? 'min' : 'max' }], verb: 'put', ...(n.note ? { notes: [n.note] } : {}) }; }
  if (R(/^(?:put|move|snap|keep|place|dock|shift|arrange) (.+)$/) || R(/^(.+? (?:ko )?(?:left|right|baye|bayi|daye|dayi|upar|neeche|niche|beech|bich)(?: (?:side|taraf|half))?(?: (?:me|mein|par|pe))?) (?:karo|kar do|rakho|rakh do|lagao|laga do)$/)) { const p = spot(m[1]!), n = p && naming(p.name, raw, x); if (n) return { steps: [{ do: 'place', name: n.name, place: p.place }], verb: 'put', ...(n.note ? { notes: [n.note] } : {}) }; }
  const open = /^(?:open|start|launch|run|bring up|open up) (.+)$/.exec(t)?.[1] ?? new RegExp(`^(.+?) ${KHOLO}$`).exec(t)?.[1];
  if (open && !/^(?:a |another )?new tab$|^(?:the |a )?(?:timer|stopwatch|countdown|music|song)\b/.test(open)) {
    const p = spot(open), said = p?.name ?? open, n = naming(said, raw, x), more = !p && (!n || n.note) && !instant(raw, x) ? several(open, x) : undefined; if (more) return { steps: more.map((name) => ({ do: 'open', name })), verb: 'open' }; if (n && (!n.note || !instant(raw, x))) return { steps: [{ do: 'open', name: n.name, ...(p ? { place: p.place } : {}) }], verb: 'open', ...(n.note ? { notes: [n.note] } : {}) };
  }
  const shut = /^(?:close|quit|exit|shut) (.+)$/.exec(t)?.[1] ?? new RegExp(`^(.+?) ${BAND}$`).exec(t)?.[1]; if (shut && !/^(?:this|it|that|(?:this |the |current )?window|the tab|tab|this tab|gaana|gana|music|song)$/.test(shut)) { const n = naming(shut, raw, x); if (n) return { steps: [{ do: 'close', name: n.name }], verb: 'close', ...(n.note ? { notes: [n.note] } : {}) }; }
  const h = instant(raw, x); if (h?.kind !== 'do' || h.acts.some((a) => a.do === 'prefer' || ((a.do === 'window' || a.do === 'focus') && !!a.windowId))) return undefined; const a = h.acts[0]!;
  if (h.acts.length === 1) { if (a.do === 'volume') { const { do: _, ...r } = a; return s({ do: 'volume', ...r }); } if (a.do === 'media' && a.what !== 'toggle') return s({ do: 'media', what: a.what }); if (a.do === 'brightness') return s({ do: 'brightness', by: a.by }); if (a.do === 'tool' && a.name === 'set_brightness') return s({ do: 'brightness', level: a.input.level as number }); if (a.do === 'tool' && a.name === 'lock_laptop') return s({ do: 'lock' }); }
  return s({ do: 'order', words: raw.trim().replace(/[.!;,]+$/, '') });
}
const CUT = /\s*(?:[,;\n]|\.(?=\s|$)|(?<![\p{L}\p{M}])(?:and then|and also|and|then|aur phir|aur|phir|&)(?![\p{L}\p{M}]))\s*/giu;
/** The sentence in parts, with what stood between them. What is in quotes stays whole. */
function parts(raw: string): { text: string; before: string }[] {
  const kept: string[] = [], hidden = raw.replace(/["“][^"”]{1,300}["”]/g, (q) => `\u0001${kept.push(q) - 1}\u0001`), out: { text: string; before: string }[] = []; let at = 0, before = '';
  const back = (s: string): string => s.replace(/\u0001(\d+)\u0001/g, (_, n: string) => kept[+n]!); const add = (s: string, sep: string): void => { if (s.trim()) out.push({ text: back(s.trim()), before }); before = s.trim() ? sep : before + sep; };
  for (const m of hidden.matchAll(CUT)) { add(hidden.slice(at, m.index), m[0]); at = m.index + m[0].length; } add(hidden.slice(at), ''); return out;
}
/** Names that are also a verb: "open Spotify, WhatsApp and Google Chrome". Only the exact name of something that is there, perhaps with its place. */
const nameToo = (t: string, x: Ctx): boolean => { if (!VERB.test(t)) return false; const n = spot(t)?.name ?? t, a = target(n, x).act; return !!a && ((a.do === 'site' && !!siteNamed(n, true)) || (a.do === 'app' && appNames(a.name).concat(a.name).some((y) => y.toLowerCase() === n)) || (a.do === 'front' && x.open.some((w) => w.app === a.app && w.names.some((y) => y.toLowerCase() === n)))); };
export function understand(raw: string, x: Ctx): Understood {
  const out: Understood = { steps: [], unknown: [], notes: [] }, list = parts(raw.replace(/\s+(?:for me|please|jarvis)\s*$/i, '')).slice(0, 60); let verb: Shape['verb'], last: ProtocolStep | undefined;
  const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
  const take = (h: Shape): void => {
    for (const s of h.steps) { // "open Chrome … put Chrome left" is one step
      const o = s.do === 'place' && s.place !== 'min' ? out.steps.findLast((y): y is Told<Extract<ProtocolStep, { do: 'open' }>> => y.do === 'open' && same(y.name, s.name) && !y.place) : undefined; if (o && s.do === 'place') { o.place = s.place; o.text = tellStep(o); } else out.steps.push(told(s)); last = s;
    } for (const n of h.notes ?? []) if (!out.notes.includes(n)) out.notes.push(n); verb = h.verb;
  };
  for (let i = 0; i < list.length; i++) {
    const { text, before } = list[i]!, t = command(text);
    if (/^(?:side by side|next to each other)$/.test(t) || / (?:side by side|next to each other)$/.test(t)) { // "open Notepad and Calculator side by side"
      const rest = text.replace(/\s+(?:side by side|next to each other)\W*$/i, ''); if (rest !== text) { const h = one(rest, x) ?? (verb ? one(`${verb === 'put' ? 'open' : verb} ${rest}`, x) : undefined); if (h) take(h); }
      const two = out.steps.filter((s) => s.do === 'open').slice(-2); if (two.length === 2) { two.forEach((o, n) => { o.place = n ? 'right' : 'left'; o.text = tellStep(o); }); continue; } out.unknown.push(text); continue;
    }
    // Words after "say" without quotes belong to what is said, unless they are an order themselves.
    const named = nameToo(t, x); let h = named ? undefined : one(text, x); if (last?.do === 'say' && !h && !named && !VERB.test(t)) { const s = out.steps.at(-1)!; if (s.do === 'say') { s.words = `${s.words}${before.replace(/^\s*,/, ',')}${/\s$/.test(before) ? '' : ' '}${text}`.slice(0, 300); s.text = tellStep(s); continue; } }
    if (!h && (named || !VERB.test(t))) { // a bare name takes the verb before it, or in Hinglish the one after it
      if (verb === 'put') h = one(`put ${text}`, x); else if (verb) h = one(`${verb} ${text}`, x);
      if (!h) for (let j = i + 1; j < Math.min(list.length, i + 8); j++) { const n = command(list[j]!.text), k = new RegExp(`(${KHOLO}|${BAND}|(?:left|right)(?: (?:me|mein|par|pe|side))? ?(?:karo|kar do|rakho|rakh do))$`).exec(n); if (k) { h = NAME_LAST.test(k[1]!) ? one(`${text} ${k[1]}`, x) : / (?:left|right|baye|daye)$/.test(` ${t}`) ? one(`${text} karo`, x) : undefined; break; } if (VERB.test(n) && !nameToo(n, x)) break; }
    }
    // "search rock and roll on youtube": the cut was inside of one order.
    if (!h) for (let j = i + 1, long = text; j < Math.min(list.length, i + 4); j++) { long += list[j]!.before.replace(/^\s*,\s*/, ', ').replace(/^(?=\S)(?!,)/, ' ') + list[j]!.text; const l = one(long, x); if (l && l.steps[0]?.do === 'order') { h = l; i = j; break; } }
    if (h) take(h); else { out.unknown.push(text); }
  }
  return out;
}

/* ---------- when it starts by itself ---------- */
/** Hinglish times for the reader of times. */
const hindi = (s: string): string => s.replace(/\b(?:roz|rozana|har roz|har din)\b/g, 'every day').replace(/\bhar (?=(?:mon|tues|wednes|thurs|fri|satur|sun)day)/g, 'every ').replace(/\b(?:subah|savere)\b/g, 'morning').replace(/\bdopahar\b/g, 'afternoon').replace(/\b(?:shaam|sham)\b/g, 'evening').replace(/\braat\b/g, 'night').replace(/\bkal\b/g, 'tomorrow').replace(/(?:^| )(\d{1,2}(?:[:.]\d\d)?) baje\b/g, ' at $1').replace(/\s+/g, ' ').trim();
export function start(said: string, tz: string, x: Ctx, now = Date.now()): ProtocolStart | undefined {
  const t = command(said).replace(/^(?:when|whenever|as soon as|every time|once|after|if|jab bhi|jab|jaise hi|agar) /, '').replace(/ (?:to|toh|tab|hi|then)$/, ''); let m!: RegExpExecArray; const R = (re: RegExp): boolean => { const k = re.exec(t); if (k) m = k; return !!k; };
  const PC = '(?:the |my |this )?(?:laptop|computer|pc|windows|jarvis)', MINE = '(?:the |my |a )?';
  if (R(new RegExp(`^${PC} (?:starts?(?: up)?|boots?(?: up)?|turns on|is (?:turned|switched) on|start ho(?: jaye)?|chalu ho(?: jaye)?|on ho(?: jaye)?)$`)) || R(new RegExp(`^i (?:start|turn on|switch on|boot) ${PC}$`)) || R(/^i (?:sign|log) in$/)) return { on: 'boot' };
  if (R(new RegExp(`^${PC} wakes?(?: up)?$|^i (?:wake|open) ${PC}$|^i open the lid$|^${PC} (?:jaage|uthe|jag jaye)$`))) return { on: 'wake' };
  if (R(new RegExp(`^${MINE}(?:charger|power cable|power) (?:is |gets )?(?:connected|plugged in|attached|plugged)$|^i (?:plug in|connect) ${MINE}(?:charger|laptop|power cable|power)$|^i plug ${MINE}(?:charger|laptop) in$|^(?:laptop )?(?:starts? )?charging(?: starts)?$|^(?:the |my )?laptop (?:is |starts )charging$|^charger (?:lage|lagau|lagaun|lagaaun|lag jaye|connect ho|connect karu|connect karun)$`))) return { on: 'charger', plugged: true };
  if (R(new RegExp(`^${MINE}(?:charger|power cable|power) (?:is |gets )?(?:disconnected|unplugged|removed|taken out|detached)$|^i (?:unplug|remove|disconnect) ${MINE}(?:charger|laptop|power cable|power)$|^charger (?:hate|nikle|nikalu|nikalun|hataun|hatau|nikal jaye)$`))) return { on: 'charger', plugged: false };
  if (R(new RegExp(`^${MINE}battery (?:is |gets |goes |falls |drops )?(?:low|almost empty|kam ho|kam ho jaye|khatam hone lage)$`))) return { on: 'battery', below: 20 };
  if (R(new RegExp(`^${MINE}battery (?:is |gets |goes |falls |drops )?(?:below|under|less than|to|se kam) (\\w+(?: \\w+)??)(?: ?percent| ?%)?$|^${MINE}battery (\\d+)(?: ?percent| ?%)? se (?:kam|neeche) (?:ho|jaye|ho jaye)$`))) { const n = Number(figure((m[1] ?? m[2])!)); return n >= 3 && n <= 95 ? { on: 'battery', below: n } : undefined; }
  if (R(/^(?:a |the |my |any )?(?:new )?(?:download|file) (?:is |has )?(?:finished|finishes|done|complete|completes|completed|ready|downloaded|(?:download )?(?:pura|poora|complete|khatam) ho(?: jaye)?)$|^(?:something|a file|a new file) (?:is |has )?(?:been )?(?:downloaded|finished downloading|finishes downloading)$|^(?:a |the )?new file (?:is |appears )?in (?:the |my )?downloads(?: folder)?$/)) return { on: 'download' };
  const net = (n: string): ProtocolStart => ({ on: 'network', name: asSaid(said, n) });
  if (R(/^i (?:connect to|join|am on|get on|reach) (?:the |my )?(?:wifi |wi-fi |network )?(.+?)(?: (?:wifi|wi-fi|network))?$/) && /\b(?:wifi|wi-fi|network)\b|connect to|join/.test(t)) return net(m[1]!);
  if (R(/^(?:the |my )?(?:wifi|wi-fi|network) (.+?) (?:appears|is there|is connected|connects|is found|is available|mile|aaye|aa jaye|connect ho)$/) || R(/^(?:the |my )?(.+?) (?:wifi|wi-fi|network) (?:appears|is there|is connected|connects|is found|is available|mile|aaye|aa jaye|connect ho|connect ho jaye|se connect ho)$/)) return net(m[1]!);
  const app = (n: string, on: 'open' | 'close'): ProtocolStart | undefined => { if (/^(?:this|it|that|the lid|everything|something)$/.test(n) || n.split(' ').length > 4) return undefined; return { on, app: naming(n, said, x)!.name }; };
  if (R(/^i (?:open|start|launch) (.+)$/) || R(/^(.+?) (?:opens|starts|launches|is opened|is started|khule|khul jaye|khulta hai|open ho|chalu ho)$/) || R(/^(?:main )?(.+?) (?:kholu|kholun|kholoon)$/)) return app(m[1]!, 'open');
  if (R(/^i (?:close|quit|exit) (.+)$/) || R(/^(.+?) (?:closes|is closed|quits|band ho|band ho jaye)$/) || R(/^(?:main )?(.+?) band (?:karu|karun|karoon)$/)) return app(m[1]!, 'close');
  const w = hindi(t); if (!/\b(every|each|daily|weekdays?|weekends?|tomorrow|today|tonight|at|noon|midnight|\d{1,2}(?::\d\d)? ?(?:am|pm)|(?:mon|tues|wednes|thurs|fri|satur|sun)days?)\b/.test(w) || /\b(minutes?|hours?|seconds?) ?(?:later|ago)?$|^in /.test(w) || w.split(' ').length > 9) return undefined;
  if (!/^(?:(?:on|at|every|each|daily|in|the|a|am|pm|and|to|from|until|day|days|morning|evening|night|noon|midnight|afternoon|week|weekday|weekdays|weekend|weekends|other|second|third|tomorrow|today|tonight|o'?clock|oclock|month|\d{1,2}(?:[:.]\d\d)?(?:st|nd|rd|th|am|pm)?|(?:mon|tue|tues|wed|wednes|thu|thurs|fri|sat|satur|sun)(?:days?)?|january|february|march|april|may|june|july|august|september|october|november|december)(?:\s+|$))+$/.test(w)) return undefined;
  const p = parseWhen(w, tz, now); return p.ok ? { on: 'time', when: p.when } : undefined;
}
export function tellStart(s: ProtocolStart, tz: string, now = Date.now()): string {
  switch (s.on) {
    case 'time': { const t = sayWhen(s.when as JobWhen, tz, now); return cap(t); } case 'boot': return 'When the laptop starts'; case 'wake': return 'When the laptop wakes up';
    case 'open': return `When ${s.app} opens`; case 'close': return `When ${s.app} closes`; case 'battery': return `When the battery is below ${s.below} percent`; case 'charger': return s.plugged ? 'When the charger is connected' : 'When the charger is unplugged';
    case 'download': return 'When a download is finished'; case 'network': return `When the network ${s.name} appears`;
  }
}

/* ---------- whole sentences ---------- */
export type Known = { id: string; name: string; phrases: string[]; on: boolean };
export type Heard =
  | { do: 'make'; phrase?: string; words: string; starts?: ProtocolStart; got: Understood }
  | { do: 'start'; id: string; starts: ProtocolStart } | { do: 'add' | 'remove'; id: string; words: string }
  | { do: 'run' | 'try' | 'tell' | 'on' | 'off' | 'delete' | 'nostart'; id: string; /** the owner used a word such as "start" or "protocol" */ plain?: boolean } | { do: 'list' };
const flat = (s: string): string => clean(s).replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim(), core = (s: string): string => flat(s).replace(/^(?:the|my) /, '').replace(/ (?:mode|protocol|routine|wala|wali)$/, '').trim();
const find = (said: string, list: Known[]): Known | undefined => { const f = flat(said).replace(/^(?:the|my) /, ''), c = core(said); return list.find((p) => [p.name, ...p.phrases].some((n) => flat(n) === f)) ?? (c ? list.find((p) => [p.name, ...p.phrases].some((n) => core(n) === c)) : undefined); };
const WORDS_AT = /^(?:\W*(?:then|to|toh|please|you should|i want you to|should|jarvis|tab|do)\b)?\W*/i;
/** "work mode, open Chrome …" without a comma: the shortest name behind which every word is explained; else the first word that starts an order. */
function divide(rest: string, x: Ctx): { phrase: string; words: string; got: Understood } | undefined {
  const q = /^["“']([^"”']{2,60})["”'][\s,:]*(.+)$/s.exec(rest); if (q) { const words = q[2]!.replace(WORDS_AT, ''); return { phrase: q[1]!, words, got: understand(words, x) }; }
  const cut = /^([^,:;]{2,60}?)\s*[,:;]\s*(.+)$/s.exec(rest), by = cut && { phrase: cut[1]!, words: cut[2]!.replace(WORDS_AT, '') }; if (by && by.phrase.split(/\s+/).length <= 6) { const got = understand(by.words, x); if (got.steps.length || VERB.test(command(by.words))) { const early = divide2(by.phrase); if (!early) return { ...by, got }; } }
  function divide2(s: string): boolean { return s.split(/\s+/).slice(1).some((w) => /^(open|close|put|set|start|kholo)$/i.test(w)); } // "work mode open Chrome, VS Code": the comma belongs to the steps
  const w = rest.split(/\s+/); let first: { phrase: string; words: string; got: Understood } | undefined;
  for (let i = 1; i <= Math.min(6, w.length - 1); i++) { const words = w.slice(i).join(' ').replace(WORDS_AT, ''); if (!VERB.test(command(words)) && !new RegExp(`${KHOLO}|${BAND}`).test(command(words))) continue; const got = understand(words, x), h = { phrase: w.slice(0, i).join(' ').replace(/\s+(?:to|toh|then)$/i, ''), words, got }; if (!got.unknown.length && got.steps.length) return h; if (got.steps.length || VERB.test(command(words))) first ??= h; }
  return first;
}
/** What a sentence asks of the protocols, or undefined when it is about something else. */
export function hear(raw: string, x: Ctx, known: Known[], tz: string, now = Date.now()): Heard | undefined {
  raw = raw.trim().replace(/^\W*(?:(?:hey|ok|okay|hi)\W+)?jarvis\W+(?=\S)/i, '').replace(/^(?:please|can you|could you|from now on|bhai)\s+/i, ''); const t = clean(raw), c = command(raw); if (!t || raw.length > 2000 || STOP.test(t)) return undefined; let m: RegExpExecArray | null;
  const make = (d: ReturnType<typeof divide>, min = 0): Heard | undefined => (d && d.got.steps.length >= min && !STOP.test(d.phrase) && flat(d.phrase).length > 1 ? { do: 'make', phrase: d.phrase.trim(), words: d.words, got: d.got } : undefined);
  if ((m = /^(?:when(?:ever)?|if|every time|as soon as) (?:i|you hear me) say\s+(?:that\s+)?(.+)$/is.exec(raw)) || (m = /^jab(?: bhi)?(?: main| mai| mein)?\s+(?:bolu|bolun|boloon|kahu|kahun|kahoon)\s+(.+)$/is.exec(raw))) return make(divide(m[1]!, x));
  if ((m = /^jab(?: bhi)?(?: main| mai| mein)?\s+(.{2,60}?)\s+(?:bolu|bolun|boloon|kahu|kahun|kahoon)[\s,]*(?:to|toh|tab)?[\s,:]+(.+)$/is.exec(raw)) || (m = /^(.{2,60}?)\s+(?:bolne (?:pe|par)|bole to|bolu to|bolun to|bolun toh|kehne (?:pe|par))[\s,]+(.+)$/is.exec(raw)) || (m = /^(.{2,60}?)\s+ka matlab(?:\s+(?:hai|hota hai|he))?(?:\s+ki)?[\s,:]+(.+)$/is.exec(raw))) return make({ phrase: m[1]!.replace(/^["“'](.+)["”']$/, '$1'), words: m[2]!, got: understand(m[2]!, x) }, 1);
  if ((m = /^(?:make|create|add|set up|new|build)\s+(?:me\s+)?(?:a\s+)?(?:new\s+)?(?:protocol|routine|mode)\s+(?:called|named|for)?\s*(.+)$/is.exec(raw))) { const d = divide(m[1]!.replace(/^([^,:]{2,60}?)\s+(?:that|which|to|and it should|so that it)\s+(?=\w)/i, (_a, n: string) => `${n}, `), x); if (d) return make(d); }
  if ((m = /^["“']?([^"”',:]{2,60}?)["”']?\s+(?:should mean|means|shall mean)(?:\s+(?:that\s+)?(?:you|i want you to))?(?:\s+(?:should|to))?[\s,:]+(.+)$/is.exec(raw)) && !/^(?:what|which|who|how|that|this|it|when|where|why)\b/i.test(m[1]!)) { const got = understand(m[2]!, x); if (/\b(?:should|shall) mean\b/i.test(raw) || (!got.unknown.length && !got.notes.length)) return make({ phrase: m[1]!, words: m[2]!, got }, 1); } // "success means opening doors" is no order

  /* ---------- about one that is there ---------- */
  if (/^(?:(?:show|list|open|tell)(?: me)? (?:all )?(?:my |the )?(?:protocols?|routines?)|what (?:protocols|routines) (?:do i have|are there)|(?:mere |saare )?(?:protocols?|routines?) (?:dikhao|batao|kholo))$/.test(c)) return { do: 'list' };
  const about = (re: RegExp, what: 'try' | 'tell' | 'on' | 'off' | 'delete' | 'nostart' | 'run', plain = true): Heard | undefined => { const k = re.exec(c), p = k && find(k.slice(1).find(Boolean) ?? '', known); return p ? { do: what, id: p.id, ...(plain ? { plain } : {}) } : undefined; };
  const P = '(?: protocol| routine)?';
  const h = about(/^(?:delete|remove|forget|erase) (?:the |my )?(?:protocol |routine )?(.+?)$/, 'delete') ?? about(/^(.+?) (?:protocol |routine )?(?:hata do|hatao|delete karo|delete kar do|bhool jao)$/, 'delete') ?? about(new RegExp(`^(?:try|test|dry run|try out|rehearse) (?:the |my )?(?:protocol |routine )?(.+?)${P}(?: without (?:doing|effect|doing anything).*)?$`), 'try') ?? about(/^what would (.+?) do$/, 'try')
    ?? about(/^(?:what does|what is in|explain|describe) (?:the |my )?(.+?)(?: do| mean)?$/, 'tell') ?? about(/^(.+?) (?:me |mein )?(?:kya karta hai|kya hota hai|kya hai)$/, 'tell') ?? about(/^(?:enable|turn on|switch on) (?:the |my )?(.+?) (?:protocol|routine)$/, 'on') ?? about(/^enable (?:the |my )?(.+)$/, 'on') ?? about(/^(?:disable|turn off|switch off) (?:the |my )?(.+?)$/, 'off')
    ?? about(/^(?:never|do not|dont|stop) (?:start(?:ing)? )?(?:the |my )?(.+?) (?:by itself|automatically|on its own|by itself any ?more)$/, 'nostart'); if (h && !(h.do === 'tell' && !/\b(?:mode|protocol|routine|do|karta)\b/.test(c) && !known.some((p) => p.id === (h as { id: string }).id && p.on))) return h; // "what does focus mean" is a question about the word
  if ((m = /^(?:also )?add (.+) to (?:the |my )?(.+?)$/is.exec(raw))) { const p = find(m[2]!, known); if (p) return { do: 'add', id: p.id, words: VERB.test(command(m[1]!)) ? m[1]! : `open ${m[1]!}` }; }
  if ((m = /^(?:remove|take|drop) (.+) (?:from|out of) (?:the |my )?(.+?)$/is.exec(raw))) { const p = find(m[2]!, known); if (p) return { do: 'remove', id: p.id, words: m[1]! }; }

  /* ---------- when it starts by itself ---------- */
  const go = /^(?:start|run|do|launch|activate|begin|switch to|go to|turn on|play)\s+(?:the\s+|my\s+)?/i;
  const each = (left: string, right: string): Heard | undefined => {
    const s = start(left, tz, x, now); if (!s) return undefined; right = right.replace(WORDS_AT, ''); const p = find(right.replace(go, ''), known) ?? find(right.replace(/\s+(?:chalu|shuru|start)\s+(?:karo|kar do)\s*$/i, ''), known); if (p) return { do: 'start', id: p.id, starts: s };
    const got = understand(right, x); if (!got.steps.length || got.unknown.length || got.notes.length) return undefined; if (s.on === 'time' && got.steps.every((y) => ['say', 'briefing', 'event', 'weather', 'wait'].includes(y.do))) return undefined; // the reminders do that already
    return { do: 'make', words: right, starts: s, got };
  };
  if (/^(?:when|whenever|every|each|at|on|as soon as|if|jab|jaise hi|roz|har|daily|after|once|agar)\b/i.test(raw)) {
    const comma = /^([^,]+),\s*(.+)$/s.exec(raw); if (comma) { const r = each(comma[1]!, comma[2]!); if (r) return r; }
    const w = raw.split(/\s+/); for (let i = Math.min(w.length - 1, 12); i > 0; i--) { const r = each(w.slice(0, i).join(' '), w.slice(i).join(' ')); if (r) return r; }
  }
  if (go.test(raw)) { const w = raw.split(/\s+/); for (let i = w.length - 1; i > 1; i--) { const p = find(w.slice(0, i).join(' ').replace(go, ''), known); if (!p) continue; const s = start(w.slice(i).join(' '), tz, x, now); if (s) return { do: 'start', id: p.id, starts: s }; } }

  /* ---------- starting one now ---------- */
  const exact = known.find((p) => p.phrases.some((n) => flat(n) === flat(c) || flat(n) === flat(raw))); if (exact) return { do: 'run', id: exact.id };
  return about(/^(?:start|run|activate|begin|launch|turn on|switch to|go (?:in)?to|initiate|execute|its time for|time for) (?:the |my )?(.+?)$/, 'run') ?? about(/^open (?:the |my )?(.+ (?:mode|protocol|routine))$/, 'run') ?? about(/^(.+?) (?:chalu|shuru|start|on|activate) (?:karo|kar do|kardo)$/, 'run') ?? about(/^(.+?) (?:protocol|routine|chalao|chala do)$/, 'run');
}
