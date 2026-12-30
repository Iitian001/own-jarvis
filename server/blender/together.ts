/** One scene, several builders. The lead fixes the plan; then one agent for each part writes its building steps, all at the same time, because writing them is what takes long, not Blender. Nothing here runs anything: the steps go to the owner first, like all others (module.ts). */
import * as z from 'zod';
import { errorText, type BrainService } from '../../shared/index.ts';
import { wrapOutside } from '../core/runs.ts';

export const part = z.object({
  name: z.string().trim().min(1).max(40).describe('short name, such as "Roof" or "Light and camera"'),
  task: z.string().trim().min(10).max(2500).describe('what this builder makes and the details that make it good to look at, in at most about 500 letters: the builder is an artist too, and everybody waits for you'),
  where: z.string().trim().min(3).max(600).describe('its place and room in metres: x, y and z from ... to ..., and what it touches'),
});
export type Part = z.infer<typeof part>;
export type Step = { what: string; code: string };
export type Written = { part: Part; steps: Step[]; error?: string; ms: number };
const Answer = z.object({ steps: z.array(z.object({ what: z.string().trim().min(1).max(90), code: z.string().min(1).max(24_000) })).min(1).max(4) });
const SHAPE = z.toJSONSchema(Answer, { target: 'draft-2020-12' });

const RULES = `You are one of several builders of one 3D scene in Blender. All of you write at the same time and cannot see each other's work, so the common plan is law: its sizes, places, colours and directions. Build your own part completely, and nothing of the others.
Answer with JSON: {"steps":[{"what":"what gets built, in plain words","code":"Python for Blender"}]}, one or two steps (three at most), each something one can see grow.
How to write the code:
- It runs in the open Blender (version 4 or 5) after the parts of others. Every step begins with its own imports. Allowed: bpy, bmesh, mathutils, math, random, colorsys, itertools, functools, collections. Nothing else, no files, no render, no bpy.ops.wm, no operators for UV.
- Begin the name of every object, mesh, material, collection and of every function and variable at the top level with the short name of your part. Names from your earlier steps are still there in your later ones; names of other builders are not yours. Never delete, move or change what others made, and never clear the scene.
- Prefer bpy.data and bmesh over bpy.ops. Link new objects to bpy.context.scene.collection. Equal things share one mesh. All together at most about 250 objects and 100,000 faces for your part.
- Get the richness from loops, helper functions and random numbers with a fixed seed, not from long lists: at most about 5,000 letters of code in all your steps together. Everybody waits for the longest answer, so write without comments and without long thinking.
- Surfaces: these helpers are there without an import. Nothing real is one flat colour, so every surface comes from pbr(): it has colour, roughness and bump that vary in real measures, and gives the material back.
  pbr(kind, colour, second=None, scale=1.0, wear=0.35, rough=None, moves=False, name=None), colours as "#8A4B2F". kind is one of: brick, tiles, paving, roof, stone, rock, concrete, plaster, marble, wood, bark, metal, rust, paint, plastic, asphalt, gravel, sand, soil, grass, snow, leaves, fabric, leather, skin, water, ceramic. second: colour of the joints. scale 2: pattern twice as large. wear 0 to 1: dirt. moves=True for what is animated. Make each surface once and use it for many objects.
  Only glass, lamps, screens and things of a special kind get a material of your own: use_nodes, the node of type 'BSDF_PRINCIPLED' found by its type, inputs by name and only after looking whether the name is there ("Emission Color" and "Emission Strength", "Transmission Weight").
- Plants: tree(height=7, spread=5, leaves="#4C7A2E", bark="#5A4634", seed=1, at=(x, y, z)) grows a tree with branches and single leaves and gives the object back; use three or four seeds, then turn and size the copies. meadow(x0, x1, y0, y1, z=0) lays real blades of grass on flat ground near the camera. Never build trees from balls or cones, unless the plan wants a toy style.
- Smooth round forms (shade_smooth), and a small bevel on edges, so that they catch the light.
- Real forms: bevels, thickness, many different, well placed details, small differences in size and turn. Not a few plain blocks.
- Only the builder who has light and camera makes lights, the world, the camera (and makes it the camera of the scene), the frames and the settings of the scene. Outside by day that builder calls daylight(direction=135, height=38, strength=1, warm=0.35) once: a real sky and one sun with clear shadows (direction as on a compass, 0 is +Y, 90 is +X; height in degrees, 8 is late evening), and no other sun. The sun stands to the side of the view, never behind the camera, so that shadows fall across the picture. Inside or at night: one strong light that gives shadows, a weaker one of another colour, and lamps that really shine.
- Be exact with brackets and names: nobody corrects it before it runs.`;

const json = (t: string): unknown => { try { return JSON.parse(t.trim().replace(/^```(?:json)?\s*|\s*```$/g, '')) as unknown; } catch { return undefined; } };
type Ask = { brain: BrainService; signal: AbortSignal; plan: string; parts: Part[]; private: boolean };
async function one(o: Ask, input: string): Promise<Step[]> {
  let why = ''; for (let go = 0; go < 2; go++) {
    const r = await o.brain.complete({ system: RULES, input: `${input}${why ? `\n\nYour last answer could not be used: ${why}. Answer again, complete.` : ''}`, tier: 'build', schema: SHAPE, maxTokens: 24_000, signal: AbortSignal.any([o.signal, AbortSignal.timeout(300_000)]), helper: true, private: o.private });
    const v = Answer.safeParse(r.json ?? json(r.text)); if (v.success) return v.data.steps; why = z.prettifyError(v.error).slice(0, 300);
  }
  throw new Error('The answer was not in the right form.');
}
const about = (o: Ask, p: Part): string => `THE COMMON PLAN:\n${o.plan}\n\nALL BUILDERS:\n${o.parts.map((x) => `- ${x.name}${x === p ? ' (you)' : ''}: ${x.task.slice(0, x === p ? 0 : 240)} Place: ${x.where}`).join('\n')}\n\nYOUR PART: ${p.name}\n${p.task}\nPLACE: ${p.where}`;

/** All parts at the same time, one promise for each. A builder who fails does not stop the others. */
export function begin(o: Ask, tell: (ready: number, last: string) => void, extra: (p: Part) => string = () => ''): Promise<Written>[] {
  let ready = 0; return o.parts.map(async (p): Promise<Written> => {
    const t = Date.now(); try { const steps = await one(o, `${about(o, p)}${extra(p)}`); tell(++ready, p.name); return { part: p, steps: steps.map((s) => ({ what: `${p.name}: ${s.what}`.slice(0, 90), code: s.code })), ms: Date.now() - t }; } catch (e) { o.signal.throwIfAborted(); return { part: p, steps: [], error: errorText(e).slice(0, 300), ms: Date.now() - t }; }
  });
}
export const write = (...a: Parameters<typeof begin>): Promise<Written[]> => Promise.all(begin(...a));
/** Enough to begin building: all of them, or two thirds and nobody else for `more` ms after that. The slowest of seven once held up the six others for minutes (laptop, 29 Dec 2026). What is still being written comes in the second round. */
export async function enough(jobs: Promise<Written>[], more = 15_000): Promise<{ now: Written[]; late: Promise<Written>[] }> {
  const got = new Map<number, Written>(); for (const j of jobs) j.catch(() => {}); // a stop reaches all of them; the first one tells
  let t: NodeJS.Timeout | undefined; try { await new Promise<void>((ok, no) => { for (const [i, j] of jobs.entries()) j.then((w) => { got.set(i, w); if (got.size === jobs.length) return ok(); if (got.size * 3 >= jobs.length * 2 && [...got.values()].some((x) => x.steps.length)) { clearTimeout(t); t = setTimeout(ok, more); } }, no); }); } finally { clearTimeout(t); }
  return { now: [...got.entries()].sort((a, b) => a[0] - b[0]).map((x) => x[1]), late: jobs.filter((_, i) => !got.has(i)) };
}
/** What a builder hears whose steps did not run. The steps that did are not written again. */
export const mending = (did: Step[], failed: { what: string; why: string; code: string }[]): string => `\n\nThese of your steps have run and stand in the scene:\n${did.map((s) => `- ${s.what}\n${s.code}`).join('\n').slice(0, 24_000) || '- none'}\n\nThese did not run, and nothing of them is there:\n${failed.map((f) => `- ${f.what}\nTHE ERROR: ${wrapOutside(f.why, 'Blender')}\n${f.code}`).join('\n\n').slice(0, 40_000)}\n\nWrite only the steps that are missing, repaired.`;
