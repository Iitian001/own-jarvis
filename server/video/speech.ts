/** Where somebody speaks. By the loudness alone, measured against the quiet of the same recording: no model is needed, and a fan or a street in the background is not taken for a voice as long as it stays the same. */
export type Stretch = { from: number; to: number };
export const STEP = 0.02, LISTEN = 16_000;
/** Loudness of each fiftieth of a second, in decibels below the loudest possible. */
export function levels(pcm: Int16Array, step = Math.round(LISTEN * STEP)): Float32Array { const o = new Float32Array(Math.floor(pcm.length / step)); for (let i = 0; i < o.length; i++) { let s = 0; for (let k = i * step; k < (i + 1) * step; k++) s += pcm[k]! * pcm[k]!; o[i] = 10 * Math.log10(s / step / 1.0737e9 + 1e-10); } return o; }
/** The stretches with words. `gap`: a shorter pause belongs to the sentence. Empty when nothing stands out from the background. */
export function speaking(db: Float32Array, o: { gap?: number; least?: number } = {}): Stretch[] {
  if (db.length < 5) return []; const sorted = [...db].sort((a, b) => a - b), at = (q: number): number => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * q))]!, floor = Math.max(-75, at(0.1)), loud = at(0.97); if (loud < -50) return [];
  // Without a pause anywhere (music, or one sentence) floor and voice lie close together: then all that is not silent counts.
  const line = loud - floor < 9 ? loud - 12 : Math.max(floor + 6, Math.min(loud - 14, floor + (loud - floor) * 0.45)), gap = Math.round((o.gap ?? 0.5) / STEP), least = Math.round((o.least ?? 0.12) / STEP), out: [number, number][] = [];
  for (let i = 0; i < db.length; i++) { if (db[i]! < line) continue; const l = out.at(-1); if (l && i - l[1] <= gap) l[1] = i + 1; else out.push([i, i + 1]); }
  return out.filter(([a, b]) => b - a >= least).map(([a, b]) => ({ from: a * STEP, to: b * STEP }));
}
/** What stays when the pauses go: the words with a little air around them, so no sound at their edges is cut off. */
export function withWords(l: Stretch[], from: number, to: number, before = 0.12, after = 0.2): Stretch[] {
  const out: Stretch[] = []; for (const s of l) { const a = Math.max(from, s.from - before), b = Math.min(to, s.to + after); if (b <= a) continue; const p = out.at(-1); if (p && a - p.to < 0.25) p.to = b; else out.push({ from: a, to: b }); } return out;
}
/** How loud the music may be at each hundredth of a second: down shortly before the first word, back slowly after the last. */
export function duck(l: Stretch[], s: number, down = 0.22): Int16Array {
  const o = new Int16Array(Math.ceil(s * 100) + 100).fill(32_767), k = 1 - down; for (const x of l) for (let i = Math.max(0, Math.floor((x.from - 0.35) * 100)); i < Math.min(o.length, (x.to + 0.8) * 100); i++) { const t = i / 100, d = t < x.from - 0.05 ? (t - x.from + 0.35) / 0.3 : t > x.to + 0.15 ? 1 - (t - x.to - 0.15) / 0.65 : 1, g = 1 - k * (0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, d)))); o[i] = Math.min(o[i]!, Math.round(g * 32_767)); } return o;
}
