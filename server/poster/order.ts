/** In which order the forms of a picture are painted, so that the brush is dipped as seldom as possible and the picture stays the same. */
import type { P, Shape } from './scene.ts';

const round = (s: Shape): P[] => (s.k === 'poly' ? s.p : s.k === 'rect' ? [[s.at[0], s.at[1]], [s.at[0] + s.at[2], s.at[1]], [s.at[0] + s.at[2], s.at[1] + s.at[3]], [s.at[0], s.at[1] + s.at[3]]] : Array.from({ length: 20 }, (_, i): P => [s.at[0] + s.at[2] / 2 + (Math.cos((i * Math.PI) / 10) * s.at[2] * 1.03) / 2, s.at[1] + s.at[3] / 2 + (Math.sin((i * Math.PI) / 10) * s.at[3] * 1.03) / 2]));
type Box = [number, number, number, number]; const boxOf = (p: P[]): Box => { const x = p.map((q) => q[0]), y = p.map((q) => q[1]); return [Math.min(...x) - 2, Math.min(...y) - 2, Math.max(...x) + 2, Math.max(...y) + 2]; };
const inside = (p: P[], [x, y]: P): boolean => { let is = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [ax, ay] = p[i]!, [bx, by] = p[j]!; if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) is = !is; } return is; };
const cross = (a: P, b: P, c: P, d: P): boolean => { const s = (p: P, q: P, r: P): number => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return s(a, b, c) * s(a, b, d) <= 0 && s(c, d, a) * s(c, d, b) <= 0; };
/** Does one of these forms lie on the other, anywhere? */
function meet(a: P[], b: P[], p: Box, q: Box): boolean {
  if (p[0] > q[2] || q[0] > p[2] || p[1] > q[3] || q[1] > p[3]) return false; if (inside(a, b[0]!) || inside(b, a[0]!)) return true;
  for (let i = 0; i < a.length; i++) for (let k = 0; k < b.length; k++) if (cross(a[i]!, a[(i + 1) % a.length]!, b[k]!, b[(k + 1) % b.length]!)) return true; return false;
}
/** The same picture with fewer changes of colour: forms that touch keep their order, all others may wait until their colour is on the brush. Dipping took nearly half of the time of a picture (laptop, 29 Dec 2026). */
export function byColour(shapes: Shape[]): Shape[] {
  const p = shapes.map(round), boxes = p.map(boxOf), after: number[][] = shapes.map(() => []), waits = shapes.map(() => 0); for (let k = 1; k < shapes.length; k++) for (let j = 0; j < k; j++) if (shapes[j]!.c.toLowerCase() !== shapes[k]!.c.toLowerCase() && meet(p[j]!, p[k]!, boxes[j]!, boxes[k]!)) { after[j]!.push(k); waits[k]!++; }
  const open = new Map<string, Set<number>>(), out: Shape[] = [], ready = (i: number): void => { const c = shapes[i]!.c.toLowerCase(); let l = open.get(c); if (!l) open.set(c, (l = new Set())); l.add(i); }; for (const [i, n] of waits.entries()) if (!n) ready(i); let colour = '', kind = '';
  while (open.size) {
    /* the colour with the most to do now; of two equal ones the one further back */ if (!open.has(colour)) { let most = 0, first = Infinity; for (const [c, l] of open) { const least = Math.min(...l); if (l.size > most || (l.size === most && least < first)) { most = l.size; first = least; colour = c; } } }
    const mine = open.get(colour)!; let i = Infinity, same = Infinity; for (const k of mine) { if (k < i) i = k; if (k < same && shapes[k]!.k === kind) same = k; } if (same < Infinity) i = same; kind = shapes[i]!.k; out.push(shapes[i]!); mine.delete(i); if (!mine.size) open.delete(colour); for (const k of after[i]!) if (!--waits[k]!) ready(k);
  }
  return out;
}
