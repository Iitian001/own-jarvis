/**
 * A whole scene that the model thought out, built in one go. The model gives only a list of parts: shapes, colours and surfaces from our own lists, and numbers. It never writes a line for Blender: `lines.ts` makes them and checks every value again, and Blender itself has to confirm each one.
 * Nothing is deleted: what stood there before is only put out of sight, and Ctrl+Z in Blender takes every line back.
 */
import * as z from 'zod';
import { HEX, render, SHAPE, SURFACE, type Line, type V3 } from './lines.ts';
import type { Move } from './moves.ts';
import type { Order } from './seat.ts';

const words = (o: object): [string, ...string[]] => Object.keys(o) as [string, ...string[]];
const three = (lo: number, hi: number) => z.array(z.number().min(lo).max(hi)).length(3), COLOUR = z.enum(words(HEX));
const Part = z.object({
  shape: z.enum(words(SHAPE)), colour: COLOUR, at: three(-200, 200).describe('middle of the part: x to the right, y away from the viewer, z up; the ground is z = 0'),
  size: three(0.01, 200).describe('half of its width, depth and height: a cube with [1,1,1] is 2 wide. A part that stands on the ground has at z = its size z'),
  turn: three(-360, 360).optional().describe('degrees about x, y and z'), surface: z.enum(words(SURFACE)).optional(), smooth: z.boolean().optional(),
});
export const MOST = 240;
export const SceneInput = z.object({
  title: z.string().min(1).max(80).describe('what it is, in a few words'),
  things: z.array(z.object({ name: z.string().max(40), parts: z.array(Part).min(1).max(60), places: z.array(three(-200, 200)).min(1).max(60).optional().describe('the same thing again at each of these places: added to every "at". For fence posts, trees, wheels, windows') })).min(1).max(60),
  sky: z.object({ colour: COLOUR, strength: z.number().min(0).max(5) }).optional(),
  lamps: z.array(z.object({ kind: z.enum(['sun', 'point', 'area', 'spot']), at: three(-200, 200), turn: three(-360, 360).optional(), strength: z.number().min(0).max(20_000).describe('sun: 1 to 5; the others: 100 to 3000'), colour: COLOUR })).max(8).optional(),
  camera_from: three(-1, 1).optional().describe('from which side the camera looks, for example [0.5,-1,0.35]; it goes as far back as it needs to see everything'),
  picture: z.enum(['none', 'quick', 'full']).default('none').describe('render a picture at the end'),
  keep_old: z.boolean().default(false).describe('true: add to what is in the scene. false: old things are hidden first, not deleted'),
});
export type SceneIn = z.output<typeof SceneInput>;

type Bit = Extract<Line, { t: 'add' }>;
const v = (a: number[]): V3 => a.map((x) => +x.toFixed(4)) as V3, ROUND = /^(?:ball|ring|monkey|cylinder)$/;
export function parts(s: SceneIn): Bit[] {
  return s.things.flatMap((t) => (t.places ?? [[0, 0, 0]]).flatMap((p) => t.parts.map((x): Bit => ({ t: 'add', shape: x.shape, at: v(x.at.map((n, i) => n + p[i]!)), size: v(x.size), turn: v(x.turn ?? [0, 0, 0]), colour: x.colour, surface: x.surface ?? 'plain', smooth: x.smooth ?? (ROUND.test(x.shape) && x.shape !== 'cylinder') }))));
}
/** Which lines a scene of the model may be made of: they only add, light, look or hide. */
const MAY = new Set<Line['t']>(['several', 'show', 'aside', 'sky', 'lamp', 'camera', 'picture']);
export const buildOnly = (o: Order): boolean => !o.ask && o.moves.length > 0 && o.moves.every((m) => { if (m.do !== 'line' || m.hand || !MAY.has(m.line.t)) return false; try { render(m.line, '000000000000'); return true; } catch { return false; } });

export function scene(s: SceneIn): Order {
  const all = parts(s); if (all.length > MOST) throw new Error(`That is ${all.length} parts. At most ${MOST} fit in one go: make it simpler, or build the rest with a second call and keep_old.`);
  const lines: Line[] = [{ t: 'show', as: 'colours' }]; if (!s.keep_old) lines.push({ t: 'aside' }); if (s.sky) lines.push({ t: 'sky', ...s.sky });
  for (let i = 0; i < all.length; i += 4) lines.push({ t: 'several', things: all.slice(i, i + 4) });
  for (const l of s.lamps ?? []) lines.push({ t: 'lamp', kind: l.kind, at: v(l.at), turn: v(l.turn ?? [0, 0, 0]), strength: l.strength, colour: l.colour });
  if (s.camera_from || s.picture !== 'none') lines.push({ t: 'camera', from: v(s.camera_from ?? [0.55, -1, 0.35]) }); if (s.picture !== 'none') lines.push({ t: 'picture', quick: s.picture === 'quick' });
  const name = s.title.replace(/[^\p{L}\p{N} ,'-]+/gu, ' ').trim() || 'a scene';
  return { title: `build ${name}`, done: `Built in Blender: ${all.length} parts${s.lamps?.length ? `, ${s.lamps.length} lamps` : ''}${s.picture === 'none' ? '' : ', and the picture is finished'}. Blender itself confirmed every step.`, moves: lines.map((line): Move => ({ do: 'line', line })) };
}
