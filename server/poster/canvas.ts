/** A free picture for Paint, as data: forms, ovals, boxes and lines in the order they are painted. What it shows is thought out by whoever writes it; this file only turns it into strokes a mouse can make. */
import * as z from 'zod';
import { POT } from './paint.ts';
import { H as SH, W as SW, type P, type Poster, type Shape } from './scene.ts';

/** as many paint pots as fit in the strip under the sheet */ export const COLOURS = Math.floor((SW - 20) / POT), MOST_FORMS = 90;
/** Corners closer than this would be a double click for Paint, and that ends the form. */ const NEAR = 14;
const n = z.number().min(-200).max(1400);
export const stroke = z.object({
  what: z.string().max(60).describe('what it is, a few words'), kind: z.enum(['form', 'line', 'oval', 'box']), colour: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  points: z.array(n).max(80).optional().describe('form (3 or more points, filled) and line (2 or more): x1, y1, x2, y2, ...'), soft: z.boolean().optional().describe('form and line: a smooth curve through the points, else straight edges'),
  width: z.number().min(3).max(200).optional().describe('line: how thick'), end: z.number().min(1).max(200).optional().describe('line: how thick at its end, so it can run out thin'), at: z.array(n).length(4).optional().describe('oval and box: left, top, width, height'),
});
export type Stroke = z.infer<typeof stroke>;

/** A curve through all points (Catmull-Rom), closed or open. */
export function curve(p: P[], closed: boolean, parts = 6): P[] {
  if (p.length < 3) return p; const at = (i: number): P => (closed ? p[(i + p.length) % p.length]! : p[Math.max(0, Math.min(p.length - 1, i))]!), out: P[] = [];
  for (let i = 0; i < (closed ? p.length : p.length - 1); i++) for (let k = 0; k < parts; k++) { const t = k / parts, [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)], f = (j: 0 | 1): number => 0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t); out.push([f(0), f(1)]); }
  if (!closed) out.push(p.at(-1)!); return out;
}
/** Only the corners that are seen: what lies on a straight way between two others is left out (Douglas-Peucker). */
export function fewer(p: P[], off: number): P[] {
  if (p.length < 3) return p; const [a, b] = [p[0]!, p.at(-1)!], dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy); let far = 0, at = 0;
  for (let i = 1; i < p.length - 1; i++) { const d = len < 1e-6 ? Math.hypot(p[i]![0] - a[0], p[i]![1] - a[1]) : Math.abs(dy * (p[i]![0] - a[0]) - dx * (p[i]![1] - a[1])) / len; if (d > far) { far = d; at = i; } }
  return far <= off ? [a, b] : [...fewer(p.slice(0, at + 1), off).slice(0, -1), ...fewer(p.slice(at), off)];
}
const apart = (a: P, b: P): boolean => Math.hypot(a[0] - b[0], a[1] - b[1]) >= NEAR;
/** The corners as Paint takes them: inside the sheet, none too close to the one before or to the first. */
function inside(p: P[], W: number, H: number): P[] {
  const out: P[] = []; for (const [x, y] of p) { const q: P = [Math.round(Math.max(0, Math.min(W, x))), Math.round(Math.max(0, Math.min(H, y)))]; if (!out.length || apart(q, out.at(-1)!)) out.push(q); }
  while (out.length > 3 && !apart(out.at(-1)!, out[0]!)) out.pop(); return out;
}
/** The two edges of a line with a thickness, as one form. */
function ribbon(p: P[], a: number, b: number): P[] {
  const left: P[] = [], right: P[] = []; for (const [i, q] of p.entries()) { const u = p[Math.max(0, i - 1)]!, v = p[Math.min(p.length - 1, i + 1)]!, l = Math.hypot(v[0] - u[0], v[1] - u[1]) || 1, w = (a + ((b - a) * i) / Math.max(1, p.length - 1)) / 2, nx = (-(v[1] - u[1]) / l) * w, ny = ((v[0] - u[0]) / l) * w; left.push([q[0] + nx, q[1] + ny]); right.push([q[0] - nx, q[1] - ny]); } return [...left, ...right.reverse()];
}
const pairs = (l: number[]): P[] => Array.from({ length: Math.floor(l.length / 2) }, (_, i) => [l[2 * i]!, l[2 * i + 1]!]);

/** One stroke as a form Paint has. A string says why it cannot be painted. */
export function shapeOf(s: Stroke, W = SW, H = SH): Shape | string {
  const corners = (p: P[]): P[] => inside(p, W, H);
  const c = s.colour.toLowerCase(); if (s.kind === 'oval' || s.kind === 'box') {
    if (!s.at) return `${s.what}: "at" is missing`; const [x, y, w, h] = s.at as [number, number, number, number], a = Math.max(0, x), b = Math.max(0, y), r = Math.min(W, x + w), d = Math.min(H, y + h); if (w < 4 || h < 4 || r - a < 4 || d - b < 4) return `${s.what}: too small, or outside the sheet`;
    if (s.kind === 'box') return { c, k: 'rect', at: [a, b, r - a, d - b] }; if (a === x && b === y && r === x + w && d === y + h) return { c, k: 'oval', at: [x, y, w, h] };
    /* an oval that goes over the edge is cut there */ return { c, k: 'poly', p: corners(Array.from({ length: 28 }, (_, i): P => [x + w / 2 + (Math.cos((i * Math.PI) / 14) * w) / 2, y + h / 2 + (Math.sin((i * Math.PI) / 14) * h) / 2])) };
  }
  const p = pairs(s.points ?? []); if (s.points && s.points.length % 2) return `${s.what}: a y is missing in "points"`; if (p.length < (s.kind === 'form' ? 3 : 2)) return `${s.what}: too few points`;
  if (s.kind === 'form') { const q = s.soft ? curve(p, true) : p, i = Math.floor(q.length / 2), f = corners(s.soft ? [...fewer(q.slice(0, i + 1), 1.6).slice(0, -1), ...fewer([...q.slice(i), q[0]!], 1.6).slice(0, -1)] : q); return f.length < 3 ? `${s.what}: too small for the mouse, use an oval or a box` : { c, k: 'poly', p: f }; }
  const w = s.width ?? 6, way = corners(s.soft ? fewer(curve(p, false), 1.6) : p); if (way.length < 2) return `${s.what}: too short for the mouse, use an oval or a box`;
  // At the thin end the two edges are nearer together than a double click allows, so the end becomes one corner there.
  const f = corners(ribbon(way, w, s.end ?? w)); return f.length < 3 ? { c, k: 'poly', p: [way[0]!, way.at(-1)!, [way[0]![0] + w, way[0]![1] + w]] } : { c, k: 'poly', p: f };
}
/** The picture for the painter, and what had to be left out. */
export function picture(list: Stroke[], W = SW, H = SH): { poster: Poster; left: string[] } {
  const shapes: Shape[] = [], left: string[] = []; for (const s of list) { const x = shapeOf(s, W, H); if (typeof x === 'string') left.push(x); else shapes.push(x); }
  const many = new Set(shapes.map((s) => s.c)).size; if (many > COLOURS) throw new Error(`${many} colours are too many at once. ${COLOURS} is the most for one call.`); return { poster: { layout: 'sunrise', mood: 'fire', w: W, h: H, shapes, lines: [] }, left };
}
