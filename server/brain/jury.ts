/** Three testers, one of each model, look at the same thing at the same time (the owner's choice, 29 Dec 2026). Together they take as long as the slowest of them. */
import type { Tier } from '../../shared/index.ts';

export type Tester = { tier: Tier; name: string };
export type Verdict = { ok: boolean; problems: string[] };
export const TESTERS: Tester[] = [{ tier: 'fast', name: 'Quick tester' }, { tier: 'smart', name: 'Strong tester' }, { tier: 'build', name: 'Best tester' }];

/** One alone may be wrong, and a repair that nobody needed costs minutes and can do harm. So something is wrong only when most of those who answered say so; then everything that anybody saw is on the list, what several saw first. `stop`: an error that ends the work, not only this tester. */
export async function jury(ask: (t: Tester) => Promise<Verdict>, stop: (e: unknown) => boolean = () => false): Promise<Verdict & { answered: number }> {
  const all = await Promise.allSettled(TESTERS.map((t) => ask(t))); for (const x of all) if (x.status === 'rejected' && stop(x.reason)) throw x.reason;
  const said = all.flatMap((x) => (x.status === 'fulfilled' ? [x.value] : [])), bad = said.filter((x) => !x.ok && x.problems.some((p) => p.trim())), ok = bad.length * 2 <= said.length;
  // The longest lists do not push the others away: one of each in turn.
  const problems: string[] = [], words = (s: string): Set<string> => new Set(s.toLowerCase().match(/[\p{L}\p{N}]{4,}/gu) ?? []), same = (a: string, b: string): boolean => { const x = words(a), y = words(b), both = [...x].filter((w) => y.has(w)).length; return both >= 2 && both * 2 >= Math.min(x.size, y.size); };
  const lists = [...bad].reverse().map((x) => x.problems.map((p) => p.trim()).filter(Boolean)); for (let i = 0; i < 12; i++) for (const l of lists) { const p = l[i]; if (p && !problems.some((q) => same(p, q))) problems.push(p); }
  return { ok, problems: ok ? [] : problems.slice(0, 9), answered: said.length };
}
