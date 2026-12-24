/** Text helpers for the instant lane: clean-up of spoken text and a strict fuzzy matcher. */
const FILLER = /^(hey |ok |okay |hi )?(jarvis )?(please |can you |could you |will you |would you |just |kindly |quickly |now |zara |bhai |bro )*/;
const TAIL = /( please| now| for me| jarvis| na| yaar| zara| bhai| bro)+$/;
export const clean = (s: string) => s.toLowerCase().normalize("NFKC").replace(/[’']/g, "").replace(/[.,!?;:]+(?=\s|$)/g, "").replace(/\s+/g, " ").trim();
export const command = (s: string) => clean(clean(s).replace(FILLER, '').replace(TAIL, ''));
/** A part of a cleaned sentence the way the owner wrote it, with capitals and apostrophes. `rest`: it runs to the end of the sentence. */
export function asSaid(raw: string, part: string, rest = false): string {
  const w = [...raw.matchAll(/\S+/g)]; for (const [i, a] of w.entries()) {
    const from = raw.slice(a.index).trim(); if (rest) { const c = clean(from); if (c === part || c.replace(TAIL, '') === part) return from; continue; }
    for (const b of w.slice(i, i + 60)) { const s = raw.slice(a.index, b.index + b[0].length); if (clean(s) === part) return s.replace(/[.,!?;:]+$/, ''); }
  }
  return part;
}
/** Damerau-Levenshtein (adjacent swap counts once). */
export function dist(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
    const c = a[i - 1] === b[j - 1] ? 0 : 1;
    d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + c);
    if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
  }
  return d[a.length][b.length];
}
const squash = (s: string) => clean(s).replace(/[^\p{L}\p{N}]/gu, '');
export const sim = (a: string, b: string) => { const x = squash(a), y = squash(b); if (!x || !y) return 0; return 1 - dist(x, y) / Math.max(x.length, y.length); };
export type Named = { names: string[] };
export type Match<T> = { kind: 'one'; item: T; score: number; exact: boolean } | { kind: 'many'; items: T[] } | { kind: 'none' };
/** One clear winner or nothing. Exact names win; two equal names are never guessed between. */
export function pick<T extends Named>(said: string, list: T[], min = 0.8, margin = 0.15): Match<T> {
  const s = list.map(item => ({ item, score: Math.max(...item.names.map(n => sim(said, n))) })).sort((a, b) => b.score - a.score);
  if (!s.length) return { kind: 'none' };
  const exact = s.filter(x => x.score === 1);
  if (exact.length === 1) return { kind: 'one', item: exact[0].item, score: 1, exact: true };
  if (exact.length > 1) return { kind: 'many', items: exact.map(x => x.item) };
  if (squash(said).length < 4 || s[0].score < min) return { kind: 'none' };
  const near = s.filter(x => x.score > s[0].score - margin);
  return near.length === 1 ? { kind: 'one', item: s[0].item, score: s[0].score, exact: false } : { kind: 'many', items: near.map(x => x.item) };
}
