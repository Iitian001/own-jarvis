/** Is the new code really faster? One measurement can be off by more than a tenth for the same code: another program woke up, or this start of Node happened to translate the code differently. */
export const ROUNDS = 9, LEAST = 0.9;
const middle = (l: number[]): number => { const s = [...l].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2; };
export type Compared = { old: number; new: number; faster: boolean; rounds: number };
/**
 * Old and new in pairs, each pair right after the other, and the order changes every round: a computer that gets slower and slower must not favour one of them.
 * Faster means all three: the middle of the pairs, the middle time and the best time are at least a tenth better, and in nearly every pair the new one won.
 * It ends early only when it is hopeless; a yes always needs all rounds.
 */
export async function compare(old: () => Promise<number>, next: () => Promise<number>, rounds = ROUNDS): Promise<Compared> {
  const a: number[] = [], b: number[] = [], out = (): Compared => {
    const pairs = a.map((x, i) => b[i]! / x), won = pairs.filter((p) => p < 1).length, best = (l: number[]): number => Math.min(...l);
    return { old: middle(a), new: middle(b), rounds: a.length, faster: middle(pairs) <= LEAST && middle(b) <= middle(a) * LEAST && best(b) <= best(a) * LEAST && won >= Math.ceil(a.length * 0.75) };
  };
  for (let i = 0; i < rounds; i++) { if (i % 2) { b.push(await next()); a.push(await old()); } else { a.push(await old()); b.push(await next()); } const lost = a.filter((x, n) => b[n]! >= x).length; if (rounds - lost < Math.ceil(rounds * 0.75)) break; }
  return out();
}
