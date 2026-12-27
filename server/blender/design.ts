/**
 * A plan for a thing in Blender, as data only: which parts, where, how big, which colour. The owner's own lists, a thinking model or somebody's guide can write one; the same checks hold for all.
 * There is no text in it that reaches Blender: every value is a number within limits or a word of a list in this file. The one free text, `name`, is only said and shown.
 * The format is described for writers of plans in docs/blender-plan.md. Keep both the same.
 */
import { z } from 'zod';
import { HEX, hexOf, type Line } from './lines.ts';
import type { Bit } from './moves.ts';

/** The shapes, and how large Blender makes each of them (width, depth, height) before it is sized. */
export const NATURAL: Record<string, [number, number, number]> = { cube: [2, 2, 2], ball: [2, 2, 2], cylinder: [2, 2, 2], cone: [2, 2, 2], pyramid: [2, 2, 2], ring: [2.5, 2.5, 0.5], plane: [2, 2, 1], rock: [2, 2, 2], monkey: [2.734, 1.703, 1.969] };
export const LIMITS = { parts: 60, all: 200, place: 40, size: 60, turn: 360, bevel: 0.5 } as const;
const num = (lo: number, hi: number) => z.number().min(lo).max(hi), /* a list of three, not a tuple: some model providers do not take the schema of a tuple */ three = (lo: number, hi: number) => z.array(num(lo, hi)).length(3) as unknown as z.ZodType<[number, number, number]>, colour = z.string().refine((c) => Object.hasOwn(HEX, c) || /^#[0-9a-fA-F]{6}$/.test(c), 'a colour is a name from the list or six hex letters like #C04020');
const far = LIMITS.place, Repeat = z.discriminatedUnion('kind', [
  /** the same part again, each one a step further */ z.strictObject({ kind: z.literal('row'), count: z.int().min(2).max(40), step: three(-far, far) }),
  /** the same part all round a point */ z.strictObject({ kind: z.literal('ring'), count: z.int().min(2).max(40), around: (z.array(num(-far, far)).length(2) as unknown as z.ZodType<[number, number]>).default([0, 0]), /** each one looks outward */ face: z.boolean().default(true) }),
  /** the same part on the other side */ z.strictObject({ kind: z.literal('mirror'), axis: z.enum(['x', 'y', 'both']) }),
]);
const Part = z.strictObject({
  shape: z.enum(Object.keys(NATURAL) as [string, ...string[]]), /** its middle, in metres; z is up, the front looks to -y */ at: three(-far, far), /** its whole width, depth and height */ size: three(0.01, LIMITS.size), turn: three(-LIMITS.turn, LIMITS.turn).default([0, 0, 0]),
  colour, rough: num(0, 1).default(0.5), metal: num(0, 1).default(0), glass: num(0, 1).default(0), glow: num(0, 10).default(0), /** width of the rounded edges */ bevel: num(0, LIMITS.bevel).default(0), smooth: z.boolean().optional(), repeat: z.array(Repeat).max(2).default([]),
});
export const Design = z.strictObject({
  name: z.string().trim().min(1).max(40).regex(/^[\p{L}\p{N} ,'-]+$/u, 'letters, numbers and spaces'), parts: z.array(Part).min(1).max(LIMITS.parts),
  ground: z.strictObject({ colour, rough: num(0, 1).default(0.9) }).optional(), light: z.enum(['day', 'studio', 'evening', 'night']).default('day'),
  /** from where: degrees round the thing (0 = the front, 90 = its right side), degrees above the ground, and the lens in millimetres */ camera: z.strictObject({ around: num(-180, 180).default(35), above: num(-10, 85).default(20), lens: num(18, 150).default(50) }).default({ around: 35, above: 20, lens: 50 }),
});
export type Design = z.infer<typeof Design>;
/** A plan that was not taken, in words that help its writer. */
export class BadPlan extends Error { constructor(why: string) { super(why); this.name = 'BadPlan'; } }
/** The only way from outside data to a plan. */
export function design(data: unknown): Design {
  const r = Design.safeParse(data); if (!r.success) throw new BadPlan(`This plan cannot be built: ${r.error.issues.slice(0, 4).map((i) => `${i.path.map(String).join('.') || 'the plan'}: ${i.message}`).join('; ')}.`);
  const n = pieces(r.data).length; if (n > LIMITS.all) throw new BadPlan(`This plan cannot be built: with everything repeated it has ${n} parts, and ${LIMITS.all} is the most.`); if (pieces(r.data).some((b) => b.at.some((v) => Math.abs(v) > 2 * far))) throw new BadPlan('This plan cannot be built: a repeated part would stand too far away.'); return r.data;
}

/** Strong light of a colour burns out to white in the picture, so only what is nearly white may glow more than this. */ const GLOW = 1.5, bright = (c: string, glow: number): number => (glow > GLOW && Math.min(...[0, 2, 4].map((i) => parseInt(hexOf(c).slice(i, i + 2), 16))) < 170 ? GLOW : glow);
const tidy = (v: number): number => +v.toFixed(3) + 0;
/** Every single part of it, with what is repeated written out. Parts of one shape and one look stand together, so that by hand each is a copy of the one before. */
export function pieces(d: Design): Bit[] {
  const out: Bit[] = []; for (const p of d.parts) {
    const n = NATURAL[p.shape]!, round = p.shape === 'ball' || p.shape === 'ring' || p.shape === 'cylinder' || p.shape === 'cone' || p.shape === 'monkey'; const one: Bit = { t: 'add', shape: p.shape, at: p.at, size: p.size.map((v, i) => tidy(p.shape === 'plane' && i === 2 ? 1 : v / n[i]!)) as Bit['size'], turn: p.turn, colour: p.colour.startsWith('#') ? p.colour.toUpperCase() : p.colour, surface: [p.metal, p.rough, p.glass, bright(p.colour.startsWith('#') ? p.colour.toUpperCase() : p.colour, p.glow)].map(tidy) as [number, number, number, number], smooth: p.smooth ?? round, ...(p.bevel ? { bevel: tidy(p.bevel) } : {}) };
    let all = [one]; for (const r of p.repeat) all = all.flatMap((b) => again(b, r)); out.push(...all.map((b) => ({ ...b, at: b.at.map(tidy) as Bit['at'], turn: b.turn.map(tidy) as Bit['turn'] })));
  }
  const seen = new Set<string>(), only = out.filter((b) => { const k = JSON.stringify([b.shape, b.at, b.size, b.turn]); return !seen.has(k) && !!seen.add(k); }); /* mirrored onto itself: once */
  const key = (b: Bit): string => JSON.stringify([b.shape, b.colour, b.surface, b.smooth, b.bevel ? [b.bevel, b.size] : 0]), order = [...new Set(only.map(key))]; return order.flatMap((k) => only.filter((b) => key(b) === k));
}
function again(b: Bit, r: z.infer<typeof Repeat>): Bit[] {
  if (r.kind === 'row') return Array.from({ length: r.count }, (_, i) => ({ ...b, at: b.at.map((v, k) => v + i * r.step[k]!) as Bit['at'] }));
  if (r.kind === 'ring') return Array.from({ length: r.count }, (_, i) => { const a = (i * 2 * Math.PI) / r.count, x = b.at[0] - r.around[0], y = b.at[1] - r.around[1]; return { ...b, at: [r.around[0] + x * Math.cos(a) - y * Math.sin(a), r.around[1] + x * Math.sin(a) + y * Math.cos(a), b.at[2]] as Bit['at'], turn: r.face ? ([b.turn[0], b.turn[1], (b.turn[2] + (i * 360) / r.count) % 360] as Bit['turn']) : b.turn }; });
  // A part that is turned about x comes back turned the same way on the other side of x, and the other way about y and z; for y it is the other way round.
  const flip = (q: Bit, k: 0 | 1): Bit => ({ ...q, at: q.at.map((v, i) => (i === k ? -v : v)) as Bit['at'], turn: q.turn.map((v, i) => (i === k ? v : -v)) as Bit['turn'] }), x = r.axis === 'y' ? [b] : [b, flip(b, 0)]; return r.axis === 'x' ? x : [...x, ...x.map((q) => flip(q, 1))];
}
/** The lines that build it: twelve parts in each, then the ground, the light and the camera. */
export function asLines(d: Design): Line[] {
  const all = pieces(d), out: Line[] = []; for (let i = 0; i < all.length; i += 12) out.push({ t: 'several', things: all.slice(i, i + 12) });
  const a = (d.camera.around * Math.PI) / 180, h = (d.camera.above * Math.PI) / 180; return [...out, ...(d.ground ? [{ t: 'ground' as const, colour: d.ground.colour, rough: d.ground.rough }] : []), { t: 'stage', light: d.light }, { t: 'camera', from: [tidy(Math.sin(a) * Math.cos(h)), tidy(-Math.cos(a) * Math.cos(h)), tidy(Math.sin(h))], lens: d.camera.lens }];
}
