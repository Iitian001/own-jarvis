/**
 * Names that were heard, not typed: "Goa" comes back as "goer" or "go a". A name that is known wins when exactly one sounds the same.
 * For opening: only a folder or file that really exists. For saving: only a name the owner said before in this conversation, or the one of the document in front.
 * Names out of web pages and mails are never given to these functions. Nothing here is kept on disk or written to a log.
 */
const letters = (s: string): string => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, '');
/** How a name sounds, roughly, as the recogniser mixes it up: no spaces, no r that British English leaves out, one sign for two vowels in a row, one letter for a double one. Two names that are only similar ("Goa", "Gowa trip") do not get the same. */
export function tune(s: string): string {
  return letters(s).replace(/ph/g, 'f').replace(/ck|q/g, 'k').replace(/([aeiou])r(?![aeiou])/g, '$1').replace(/([aeiou])[aeiou]+/g, (m, a: string) => (/^(.)\1+$/.test(m) ? a + a : `${a}~`)).replace(/([^aeiou~])\1/g, '$1');
}
const flat = (s: string): string => s.toLowerCase().trim().replace(/\s+/g, ' ');
const same = (a: string, b: string): boolean => letters(b).length > 2 && /[^aeiou~]/.test(tune(b)) && tune(a) === tune(b);
/** The only one of these that sounds like it. Two that do: nobody guesses. */
export function alike(heard: string, names: Iterable<string>): string | undefined {
  const l = [...new Set(names)].filter((n) => same(heard, n)); return l.length === 1 ? l[0] : undefined;
}

type Place = { names: string[]; path: string };
const OPEN = [/^((?:hey |ok )?(?:jarvis[, ]+)?(?:please )?(?:open|show)(?: me)? (?:the |my )?)(.{2,60}?)( (folder|file)(?: please)?[.!?]*)$/i, /^((?:hey |ok )?(?:jarvis[, ]+)?(?:mera |meri )?)(.{2,60}?)( (folder|file) (?:kholo|khol do|dikhao)[.!?]*)$/i];
/** "Open the goer folder" with a folder Goa there: the same sentence with the name as it stands on the disk. undefined: it is no such sentence, the name is there as heard, or not exactly one thing sounds like it. */
export function openLike(text: string, places: Place[]): string | undefined {
  const m = OPEN.map((r) => r.exec(text.trim())).find(Boolean); if (!m) return undefined; const dir = m[4]!.toLowerCase() === 'folder', l = places.filter((p) => /[\\/]$/.test(p.path) === dir); if (l.some((p) => p.names.some((n) => flat(n) === flat(m[2]!)))) return undefined;
  const hits = l.filter((p) => p.names.some((n) => same(m[2]!, n))); return hits.length === 1 ? m[1]! + hits[0]!.names[0]! + m[3]! : undefined;
}

/** The names in a sentence of the owner: words with a capital that does not come from the beginning of a sentence. */
export const namesIn = (text: string): string[] => [...text.matchAll(/(?<=[\p{Ll}\p{N},;]\s)\p{Lu}[\p{L}\p{M}'-]{2,30}/gu)].map((m) => m[0]);
/** A new name as the owner meant it. `front`: the document in front, `said`: names from the owner's own sentences. One or two words that sound like a name give way to it; a word that is such a name already stays. */
export function saveLike(name: string, front: string[], said: string[]): string {
  const known = [...front, ...said]; if (known.some((k) => flat(k) === flat(name))) return name; const whole = alike(name, front); if (whole) return whole;
  const w = name.split(' '), out: string[] = []; for (let i = 0; i < w.length; ) {
    if (said.some((s) => flat(s) === flat(w[i]!))) { out.push(w[i++]!); continue; }
    const n = [2, 1].find((n) => i + n <= w.length && alike(w.slice(i, i + n).join(' '), said)); out.push(n ? alike(w.slice(i, i + n).join(' '), said)! : w[i]!); i += n ?? 1;
  } return out.join(' ');
}
