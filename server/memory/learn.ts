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
/** Facts the owner states plainly. Rules only: no model, no cost, and always the owner's own words. */
export function plainFacts(text: string): Found[] {
  if (text.length > 4000) return []; const out: Found[] = [];
  for (const line of text.split(/(?<=[.!?])\s+|\n+/)) {
    if (/\?\s*$/.test(line) || /^\s*(if|suppose|imagine|pretend|say)\b/i.test(line) || /["“”]/.test(line)) continue;
    for (const [i, r] of RULES.entries()) { const m = line.match(r.re); if (!m) continue; if (i > 0 && DELICATE.test(line)) continue; out.push({ area: r.area, text: r.area === 'routines' ? cap(third(end(m[0]))).replace(/^The owner (always|usually|never) /, 'The owner $1: ') : r.say(m), quote: end(m[0]), importance: r.importance, replaces: r.replaces }); if (i === 0) break; }
  }
  return out.slice(0, 5);
}
