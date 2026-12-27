/** Text helpers for the instant lane: clean-up of spoken text and a strict fuzzy matcher. */
const FILLER = /^(hey |ok |okay |hi )?(jarvis )?(please |can you |could you |will you |would you |just |kindly |quickly |now |zara |bhai |bro )*/;
const TAIL = /( please| now| for me| jarvis| na| yaar| zara| bhai| bro)+$/;
export const clean = (s: string) => s.toLowerCase().normalize("NFKC").replace(/[’']/g, "").replace(/[.,!?;:]+(?=\s|$)/g, "").replace(/\s+/g, " ").trim();
/** Sounds of thinking at the start and in the middle of an order: "um can you put uh 45 in B2". Never for words that are to be written down. */
export const unhummed = (s: string): string => s.replace(/(^|\s)(?:u+m+|u+h+|erm+|hmm+)\b[,.]?(?=\s)/gi, '$1').replace(/\s+/g, ' ').trim();
export const command = (s: string) => clean(clean(s).replace(FILLER, '').replace(TAIL, ''));
/** The ear sometimes ends a sentence with a quote mark that was never opened. It is not the owner's, so it does not go to anybody. After a number it means inches. */
const noLoneQuote = (s: string): string => { const m = /^(.*[^\d\s])(["”])([.!?]?)$/s.exec(s); return m && !/["“]/.test(m[1]!) ? m[1]! + m[3]! : s; };
/** A part of a cleaned sentence the way the owner wrote it, with capitals and apostrophes. `rest`: it runs to the end of the sentence. */
export function asSaid(raw: string, part: string, rest = false): string {
  const w = [...raw.matchAll(/\S+/g)]; for (const [i, a] of w.entries()) {
    const from = raw.slice(a.index).trim(); if (rest) { const c = clean(from); if (c === part || c.replace(TAIL, '') === part) return noLoneQuote(from); continue; }
    for (const b of w.slice(i, i + 60)) { const s = raw.slice(a.index, b.index + b[0].length); if (clean(s) === part) return s.replace(/[.,!?;:]+$/, ''); }
  }
  return part;
}
/** Damerau-Levenshtein (adjacent swap counts once). */
export function dist(a: string, b: string): number {
  const n = b.length; let two = new Uint16Array(n + 1), one = new Uint16Array(n + 1), now = new Uint16Array(n + 1); for (let j = 1; j <= n; j++) one[j] = j;
  for (let i = 1; i <= a.length; i++) {
    now[0] = i; const x = a.charCodeAt(i - 1);
    for (let j = 1; j <= n; j++) {
      const y = b.charCodeAt(j - 1); let v = Math.min(one[j] + 1, now[j - 1] + 1, one[j - 1] + (x === y ? 0 : 1));
      if (i > 1 && j > 1 && x === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === y) v = Math.min(v, two[j - 2] + 1); now[j] = v;
    }
    const old = two; two = one; one = now; now = old;
  }
  return one[n];
}
/** Kept, because the names of all programs and files are compared again with every sentence. */
export const kept = (f: (s: string) => string): ((s: string) => string) => { const m = new Map<string, string>(); return (s) => { let q = m.get(s); if (q === undefined) { if (m.size > 20_000) m.clear(); m.set(s, (q = f(s))); } return q; }; };
const squash = kept((s) => clean(s).replace(/[^\p{L}\p{N}]/gu, ''));
export const sim = (a: string, b: string) => { const x = squash(a), y = squash(b); if (!x || !y) return 0; return 1 - dist(x, y) / Math.max(x.length, y.length); };
export type Named = { names: string[] };
export type Match<T> = { kind: 'one'; item: T; score: number; exact: boolean } | { kind: 'many'; items: T[] } | { kind: 'none' };
/** One clear winner or nothing. Exact names win; two equal names are never guessed between. */
export function pick<T extends Named>(said: string, list: T[], min = 0.8, margin = 0.15): Match<T> {
  const me = squash(said), s: { item: T; score: number }[] = [];
  for (const item of list) { // a name too different in length to count is not compared letter by letter
    let score = 0; for (const n of item.names) { const y = squash(n), k = Math.min(me.length, y.length) / Math.max(me.length, y.length, 1); if (k >= min - margin && k > score) score = Math.max(score, me === y ? 1 : 1 - dist(me, y) / Math.max(me.length, y.length)); } if (score >= min - margin) s.push({ item, score });
  }
  s.sort((a, b) => b.score - a.score);
  if (!s.length) return { kind: 'none' };
  const exact = s.filter(x => x.score === 1);
  if (exact.length === 1) return { kind: 'one', item: exact[0].item, score: 1, exact: true };
  if (exact.length > 1) return { kind: 'many', items: exact.map(x => x.item) };
  if (squash(said).length < 4 || s[0].score < min) return { kind: 'none' };
  const near = s.filter(x => x.score > s[0].score - margin);
  return near.length === 1 ? { kind: 'one', item: s[0].item, score: s[0].score, exact: false } : { kind: 'many', items: near.map(x => x.item) };
}
