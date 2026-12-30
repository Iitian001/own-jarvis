/** A text somebody wrote about themselves, as single facts. Nothing is saved here: the page shows the list first. */
import type { MemoryArea } from '../../../shared/index.ts';

export type Fact = { text: string; area: MemoryArea };
export const AREAS: [MemoryArea, string][] = [['about', 'About you'], ['preferences', 'What you like'], ['people', 'People'], ['routines', 'Routines'], ['projects', 'Projects'], ['corrections', 'Things you corrected']];
/** More at once is a book, not a list that somebody reads before saving it. */
export const MOST = 100, LONGEST = 600;

const HEADS: [MemoryArea, RegExp][] = [
  ['corrections', /correct|how to answer|rules? for jarvis/], ['preferences', /what (?:you|i) like|like|prefer|favou?rite|taste/], ['people', /people|family|friends?|contacts?|colleagues?|team/],
  ['routines', /routine|habit|every ?day|daily|week|schedule/], ['projects', /projects?|work|studies|study|jobs?|goals?/], ['about', /about|me|profile|basics?|myself/],
];
const area = (head: string): MemoryArea => HEADS.find(([, r]) => r.test(head.toLowerCase()))?.[0] ?? 'about';
const pieces = (line: string): string[] => {
  if (line.length <= LONGEST) return [line];
  const out: string[] = []; for (const s of line.split(/(?<=[.!?\u0964])\s+/)) { const last = out.at(-1); if (last !== undefined && last.length + s.length + 1 <= LONGEST / 2) out[out.length - 1] = `${last} ${s}`; else out.push(s); }
  return out.flatMap((s) => (s.length <= LONGEST ? [s] : s.match(new RegExp(`.{1,${LONGEST}}(?:\\s|$)|.{1,${LONGEST}}`, 'gsu')) ?? [])).map((s) => s.trim());
};

/** One line is one fact. "# Family", "**Family**" or "Family:" alone on a line says where the next ones belong. `more`: how many did not fit. */
export function factsIn(text: string): { facts: Fact[]; more: number } {
  let now: MemoryArea = 'about'; const seen = new Set<string>(), all: Fact[] = [];
  for (const raw of text.replace(/^\uFEFF/, '').split(/\r\n|[\r\n]/)) {
    const line = raw.trim(); if (!line || /^[-*_=\s]+$/.test(line) || line.startsWith('```')) continue;
    const head = /^#{1,6}\s+(.+?)\s*#*$/.exec(line)?.[1] ?? /^\*\*([^*]{1,40})\*\*:?$/.exec(line)?.[1] ?? /^([\p{L} ]{2,40}):$/u.exec(line)?.[1]; if (head) { now = area(head); continue; }
    const clean = line.replace(/^(?:[-*\u2022+]|\d{1,3}[.)])\s+/, '').replace(/^\[[ xX]\]\s+/, '').replace(/\*\*([^*]+)\*\*/g, '$1').trim();
    for (const s of pieces(clean)) { const key = s.toLowerCase(); if (s.length < 3 || seen.has(key)) continue; seen.add(key); all.push({ text: s, area: now }); }
  }
  return { facts: all.slice(0, MOST), more: Math.max(0, all.length - MOST) };
}
/** The other way: what is kept, as a text that can be read, changed, and put in again on another computer. */
export const asText = (facts: readonly Fact[]): string => AREAS.flatMap(([a, label]) => { const own = facts.filter((f) => f.area === a); return own.length ? [`# ${label}`, ...own.map((f) => `- ${f.text.replace(/\s+/g, ' ')}`), ''] : []; }).join('\n').trim();
