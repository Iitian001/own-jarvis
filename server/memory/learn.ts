import type { MemoryArea } from '../../shared/index.ts';

export type Found = { area: MemoryArea; text: string; quote: string; importance: number; replaces?: RegExp };
const end = (s: string) => s.replace(/[\s,;:]+$/, '').trim(), cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1), thing = String.raw`([^.!?\n;]{2,120})`;
/** From "I" to "the owner": "my sister" stays readable for the model later. */
const third = (s: string) => s.replace(/\bI am\b|\bI'm\b/gi, 'the owner is').replace(/\bI have\b|\bI've\b/gi, 'the owner has').replace(/\bmyself\b/gi, 'the owner').replace(/\bmy\b/gi, "the owner's").replace(/\bI\b/g, 'the owner').replace(/\bme\b/gi, 'the owner');
type Rule = { re: RegExp; area: MemoryArea; importance: number; say(m: RegExpMatchArray): string; replaces?: RegExp };
const RULES: Rule[] = [
  { re: new RegExp(String.raw`\b(?:please )?remember(?: that|:)? (?!to\b|when\b|how\b|the time\b|me\b)${thing}`, 'i'), area: 'about', importance: 8, say: (m) => cap(third(end(m[1]!))) },
  { re: /\b[Mm]y name is ([\p{Lu}][\p{L}'-]+(?: [\p{Lu}][\p{L}'-]+){0,2})/u, area: 'about', importance: 9, say: (m) => `The owner's name is ${m[1]}`, replaces: /^The owner's name is / },
  { re: /\b(?:please )?[Cc]all me ([\p{Lu}][\p{L}'-]+)\b(?! (?:at|in|on|when|back|later|tomorrow))/u, area: 'preferences', importance: 9, say: (m) => `The owner wants to be called ${m[1]}`, replaces: /^The owner wants to be called / },
  { re: /\bI (?:now )?live in ([\p{Lu}][\p{L}' -]{1,60}?)(?= now\b| with\b| and\b|[.,!?;\n]|$)/u, area: 'about', importance: 8, say: (m) => `The owner lives in ${end(m[1]!)}`, replaces: /^The owner lives in / },
  { re: /\bI(?:'m| am) (allergic to [^.!?\n;]{2,80})/i, area: 'about', importance: 10, say: (m) => `The owner is ${end(m[1]!)}` },
  { re: /\bmy birthday is (?:on )?([^.!?\n;,]{3,40})/i, area: 'about', importance: 8, say: (m) => `The owner's birthday is ${end(m[1]!)}`, replaces: /^The owner's birthday is / },
  { re: /\b[Mm]y ((?:best )?(?:wife|husband|partner|girlfriend|boyfriend|son|daughter|brother|sister|mother|mom|mum|father|dad|boss|friend|dog|cat|doctor|dentist))(?:'s name is| is called| is named) ([\p{Lu}][\p{L}'-]+(?: [\p{Lu}][\p{L}'-]+)?)/u, area: 'people', importance: 8, say: (m) => `The owner's ${m[1]} is called ${m[2]}` },
  { re: new RegExp(String.raw`\bI (always|usually|never) (?!said\b|knew\b|thought\b|heard\b)${thing}`), area: 'routines', importance: 6, say: (m) => `The owner ${m[1]!.toLowerCase()} says about themselves: "${end(m[0])}"` },
  { re: new RegExp(String.raw`\bI (prefer|love|like|hate|don't like|do not like|can't stand) (?!to know\b|it\b|that\b|this\b|you\b|when you\b|what\b|how\b|your\b)${thing}`), area: 'preferences', importance: 6, say: (m) => `The owner ${({ prefer: 'prefers', love: 'loves', like: 'likes', hate: 'hates', "don't like": 'does not like', 'do not like': 'does not like', "can't stand": 'hates' } as Record<string, string>)[m[1]!.toLowerCase()]} ${end(m[2]!)}` },
];
/** Health, money, belief and love life are kept only when the owner says "remember". */
const DELICATE = /\b(diagnos|depress|anxiety|hiv|cancer|pregnan|medicat|therap|disease|salary|debt|loan|bank|earn|income|relig|pray|church|mosque|temple|vote|politic|sexual|gay|lesbian|divorc|affair)/i;
/** Orders for good, said as an order. The owner's exact words are kept, because a rewritten order can turn into another one. */
const LEAD = String.raw`^(?:(?:no|nope|ok|okay|hey|please|and|but|so|well|jarvis|sorry|actually)[,.!:]? +)*`, FILLER = String.raw`(?:(?:you should|you must|i want you to|i'd like you to|i would like you to|remember to|make sure to|make sure you|try to|please) )?`;
const ORDERS = [
  new RegExp(LEAD + FILLER + String.raw`(?:always|never) (?!mind\b|again\b|been\b|seen\b|heard\b|had\b|knew\b|thought\b|said\b|did\b|was\b|got\b|works?\b|worked\b|happen|ever\b|a\b|the\b|in my\b)\S+ \S`, 'i'),
  new RegExp(LEAD + String.raw`(?:from now on|from here on|in (?:the )?future|going forward|next time|whenever|every time)\b.{8,}`, 'i'),
  new RegExp(LEAD + FILLER + String.raw`(?!i\b|we\b|he\b|she\b|they\b|it\b|my\b|the\b|what\b|how\b|why\b|when\b|who\b|that\b)\S+ .{3,}\b(?:from now on|in future|in the future|going forward|next time)$`, 'i'),
  new RegExp(LEAD + String.raw`(?:do not|don't|dont) (?:ever )?.{6,} (?:again|any ?more)$`, 'i'),
  new RegExp(LEAD + String.raw`stop (?:using|calling|adding|writing|starting|ending|putting|saying|repeating|making|giving|opening) \S.{2,}`, 'i'),
];
/** Never a lesson: anything about asking or permission (the gate decides that, not a memory), and things for the clock. */
const NOT_MINE = /\bwithout (?:asking|checking|confirm|my (?:ok|okay|permission|consent)|permission|approval)|\b(?:stop|don't|dont|do not|never|no need to|needn't) (?:\w+ )?(?:ask|asking|confirm|confirming|check with)\b|\b(?:always|automatically|just) (?:allow|approve|accept|agree|say yes|confirm|send|pay|buy|order|delete|run|install)\b|\b(?:permission|approv|auto mode|password|passcode)|\b(?:remind|wake) me\b|\bset (?:a|an) (?:alarm|timer|reminder)\b/i;
/** "that" and "it" alone say nothing later. */
const EMPTY = /\b(?:do|does|did|say|says|call|make|use|write|open|put) (?:me )?(?:that|this|it|so)(?: (?:again|any ?more|from now on|next time|in future|in the future))?$/i;
export const aboutPermission = (s: string): boolean => NOT_MINE.test(s);
export function lessons(text: string): string[] {
  if (text.length > 2000) return []; const out: string[] = [];
  for (const raw of text.split(/(?<=[.!?])\s+|\n+/)) { const line = end(raw.trim().replace(/[.!]+$/, '')); if (line.length < 10 || line.length > 300 || /\?$/.test(line) || /^["“”'>]/.test(line)) continue; if (NOT_MINE.test(line) || DELICATE.test(line) || EMPTY.test(line)) continue; if (ORDERS.some((r) => r.test(line))) out.push(line); }
  return out.slice(0, 3);
}
/** Two orders about the same thing: "always use metric" and "never use metric". The newer one replaces the older one. */
export const sameOrder = (s: string): string => s.toLowerCase().normalize('NFKC').replace(/\b(always|never|don't|dont|do not|stop|please|from now on|in the future|in future|next time|again|any ?more|jarvis|no|ok|okay|actually)\b/g, ' ').replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\b(\w{4,}?)(?:ing|e)\b/g, '$1').trim();
/** Short words that say "that was wrong" without a rule in them. */
export const isCorrection = (s: string): boolean => s.length < 600 && !/^\W*no,? *(?:thanks?|thank you|thx|need|problem|worries|that'?s (?:all|it|fine|ok)|it'?s (?:fine|ok))\b/i.test(s) && !/^\W*no\W*$/i.test(s) && /^\W*(?:no\b[, .!]|nope\b|not (?:like|what|that)\b|that'?s (?:not|wrong)\b|that (?:is|was) (?:not|wrong)\b|wrong\b|i (?:meant|didn'?t (?:mean|ask|want))\b|you (?:misunderstood|should(?:n'?t)? have|got (?:it|that) wrong)\b|(?:way )?too (?:long|short|much|loud|formal|many|slow|fast)\b)/i.test(s);
/** Facts the owner states plainly. Rules only: no model, no cost, and always the owner's own words. */
export function plainFacts(text: string): Found[] {
  if (text.length > 4000) return []; const out: Found[] = [];
  for (const line of text.split(/(?<=[.!?])\s+|\n+/)) {
    if (/\?\s*$/.test(line) || /^\s*(if|suppose|imagine|pretend|say)\b/i.test(line) || /["“”]/.test(line)) continue;
    for (const [i, r] of RULES.entries()) { const m = line.match(r.re); if (!m) continue; if (i > 0 && DELICATE.test(line)) continue; out.push({ area: r.area, text: r.area === 'routines' ? cap(third(end(m[0]))).replace(/^The owner (always|usually|never) /, 'The owner $1: ') : r.say(m), quote: end(m[0]), importance: r.importance, replaces: r.replaces }); if (i === 0) break; }
  }
  return out.slice(0, 5);
}
