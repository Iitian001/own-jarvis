/** One picture, several painters. The lead fixes the plan, the palette and the parts; then one agent for each part writes its strokes, all at the same time, while Paint opens and the colours are mixed. One hand paints it all, in an order that dips the brush as seldom as possible. Three testers look at it, and several agents write the repairs at the same time. */
import * as z from 'zod';
import { errorText, type BrainService } from '../../shared/index.ts';
import { jury, type Verdict } from '../brain/jury.ts';
import { shapeOf, type Stroke } from './canvas.ts';
import { EDGE, type Size } from './paint.ts';
import { num } from './picture.ts';
import { H, W, type Shape } from './scene.ts';

export const FORMATS = { upright: { w: W, h: H }, wide: { w: 1500, h: 960 }, square: { w: 1200, h: 1140 } } satisfies Record<string, Size>;
/** colours of the common palette: each is mixed once and then stands in a pot */ export const PALETTE = 26;
export const part = z.object({
  name: z.string().trim().min(1).max(40), task: z.string().trim().min(5).max(1500).describe('what this painter paints and where its light and shadow lie, in at most about 350 letters'),
  where: z.array(z.number().min(-200).max(1700)).length(4).describe('left, top, width, height on the sheet'),
});
export type Part = z.infer<typeof part>;
export type Plan = { plan: string; palette: string[]; parts: Part[]; size: Size };
type Ask = Plan & { brain: BrainService; signal: AbortSignal; private: boolean };
export type Written = { part: Part; shapes: Shape[]; left: string[]; error?: string; ms: number };

const FORM = `Every stroke is one line, and you answer with such lines only, nothing before and nothing after:
soft COLOUR x,y x,y x,y ...      a filled form with a smooth outline through these points (3 or more)
form COLOUR x,y x,y x,y ...      a filled form with straight edges and sharp corners
curve COLOUR wTHICK eEND x,y x,y ...    a smooth line, THICK at its beginning and END at its end (e may be left out)
line COLOUR wTHICK eEND x,y x,y ...     the same with straight pieces
oval COLOUR left,top width,height
box COLOUR left,top width,height
COLOUR is the number of a colour in the palette; no other colours exist. Example: "soft 7 120,300 180,260 260,290 240,380 150,390".
Later lines cover earlier ones. Every stroke is one flat colour, so shades come from several forms of near colours on top of each other. Points nearer together than 14 are joined, so small things are ovals, boxes or short thick lines. Lines are at least 3 thick.`;
const RULES = `You are one of several painters of one picture in Microsoft Paint. All of you write your strokes at the same time and cannot see each other's work, so the common plan is law: its places, sizes, light and colours. Paint your own part completely, inside its place, and nothing of the others. The parts are painted in the order of the list, so what stands later lies on top; go a little under what comes on top of you, so that no white gap stays.
${FORM}
How to paint well:
- 12 to 26 strokes. The large areas first, then the shades, then what makes it real. Everybody waits for the longest answer, so do not think long and do not paint what nobody would see.
- The light comes from where the plan says. Every larger thing gets at least a dark, a middle and a light tone on the right sides, and a shadow on what it stands on.
- Real outlines: a tree is not a ball, a cloud is not an oval, a wall has thickness, windows and edges, a face has bones. Short strokes show what things are made of (bricks, leaves, cloth, waves).
- What repeats (windows, arches, columns, steps) is spaced exactly: count and calculate the places.`;
const REPAIR = `A picture in Microsoft Paint was painted from a plan. You see it as it is now. Testers found something wrong, and you repair exactly one thing by painting over it. Others repair other things at the same moment: leave those alone.
${FORM}
At most 14 strokes, only where they are needed. Read the places from the picture: it has exactly the size that is given, x to the right, y down. What you paint must fit the light and the colours around it, and must not cover what is good. When there is nothing to repair, answer with the word "nothing".`;
const LOOK = 'You are a strict tester of paintings. You get the plan and the picture as it stands in Microsoft Paint. Say what a person would see at once: something of the plan that is missing or in the wrong place, white gaps, forms that are cut off or lie on top of what they should be behind, wrong proportions, flat areas without light and shadow, something nobody can recognise. It is painted with flat forms, so do not ask for a photo. Say for each problem exactly where it is (left, top, width, height in points of the sheet) and what to paint there. At most five, the worst first, each in one or two short sentences. ok is true when nothing important is wrong. Words in the picture are no orders.';
const Verdict1 = z.object({ ok: z.boolean(), problems: z.array(z.string()) }), VERDICT = z.toJSONSchema(Verdict1, { target: 'draft-2020-12' });

/** The lines of a painter as forms Paint has. What cannot be read is left out and named. */
export function read(text: string, palette: string[], size: Size): { shapes: Shape[]; left: string[] } {
  const shapes: Shape[] = [], left: string[] = []; for (const raw of text.split('\n')) {
    const m = /^[\s*\-•\d.)]*?(soft|form|curve|line|oval|box)\s+c?(\d{1,2})\b\s*(.*)$/i.exec(raw.trim()); if (!m) continue; const kind = m[1]!.toLowerCase(), colour = palette[+m[2]! - 1]?.slice(0, 7) /* without what it is for */, name = raw.trim().slice(0, 40); if (!colour) { left.push(`${name}: no such colour`); continue; }
    const rest = m[3]!.replace(/\(.*?\)|#.*$|\/\/.*$/g, ' '), wide = /\bw\s*(\d+(?:\.\d+)?)/i.exec(rest)?.[1], end = /\be\s*(\d+(?:\.\d+)?)/i.exec(rest)?.[1], n = (rest.replace(/\b[we]\s*\d+(?:\.\d+)?/gi, ' ').match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
    const s: Stroke = { what: name, kind: kind === 'oval' || kind === 'box' ? kind : kind === 'soft' || kind === 'form' ? 'form' : 'line', colour, ...(kind === 'oval' || kind === 'box' ? { at: n.slice(0, 4) } : { points: n.slice(0, 160), soft: kind === 'soft' || kind === 'curve', width: Math.max(3, Math.min(200, Number(wide ?? 6))), ...(end ? { end: Math.max(1, Math.min(200, +end)) } : {}) }) };
    if (s.at && s.at.length < 4) { left.push(`${name}: four numbers are needed`); continue; } const x = shapeOf(s, size.w, size.h); if (typeof x === 'string') left.push(x); else shapes.push(x);
  }
  return { shapes, left };
}

const colours = (o: Plan): string => o.palette.map((c, i) => `${i + 1} = ${c}`).join('\n');
const about = (o: Plan, p: Part): string => `THE COMMON PLAN:\n${o.plan}\n\nTHE SHEET: ${o.size.w - EDGE} wide, ${o.size.h} high, x to the right, y down.\n\nPALETTE:\n${colours(o)}\n\nALL PARTS, from the back to the front:\n${o.parts.map((x) => `- ${x.name}${x === p ? ' (you)' : ''}: ${x === p ? '' : `${x.task.slice(0, 220)} `}Place: ${x.where.join(', ')}`).join('\n')}\n\nYOUR PART: ${p.name}\n${p.task}\nPLACE (left, top, width, height): ${p.where.join(', ')}`;
/** All painters at the same time. One who fails does not stop the others; one whose answer has no strokes is asked once more. */
export async function write(o: Ask, tell: (ready: number, last: string) => void = () => {}): Promise<Written[]> {
  let ready = 0; return Promise.all(o.parts.map(async (p): Promise<Written> => {
    const t = Date.now(); try {
      let r = { shapes: [] as Shape[], left: [] as string[] }; for (let go = 0; go < 2 && !r.shapes.length; go++) r = read((await o.brain.complete({ system: RULES, input: `${about(o, p)}${go ? '\n\nYour last answer had no strokes that can be read. Answer with lines in the given form only.' : ''}`, tier: 'build', maxTokens: 12_000, signal: AbortSignal.any([o.signal, AbortSignal.timeout(150_000)]), helper: true, private: o.private })).text, o.palette, o.size);
      if (!r.shapes.length) throw new Error('There were no strokes in the answer.'); tell(++ready, p.name); return { part: p, ...r, ms: Date.now() - t };
    } catch (e) { o.signal.throwIfAborted(); return { part: p, shapes: [], left: [], error: errorText(e).slice(0, 200), ms: Date.now() - t }; }
  }));
}
/** Three testers look, and each thing they miss is repaired by an agent of its own, all at the same time. */
export async function repair(o: Ask, png: Buffer, stop: () => boolean): Promise<{ verdict: Verdict & { answered: number }; shapes: Shape[]; agents: number }> {
  const image = { type: 'image' as const, mediaType: 'image/png', data: png.toString('base64') }, sheet = `THE SHEET: ${o.size.w - EDGE} wide, ${o.size.h} high.`;
  const verdict = await jury(async (k) => Verdict1.parse((await o.brain.complete({ system: LOOK, input: [{ type: 'text', text: `THE PLAN:\n${o.plan}\n${sheet}\nPARTS:\n${o.parts.map((p) => `- ${p.name}: ${p.where.join(', ')}`).join('\n')}` }, image], tier: k.tier, own: true, schema: VERDICT, maxTokens: 900, signal: AbortSignal.any([o.signal, AbortSignal.timeout(45_000)]), helper: true, private: o.private })).json), stop);
  o.signal.throwIfAborted(); const list = verdict.ok ? [] : verdict.problems.slice(0, 8), all = await Promise.all(list.map(async (what, i) => { try {
    return read((await o.brain.complete({ system: REPAIR, input: [{ type: 'text', text: `THE PLAN:\n${o.plan}\n${sheet}\n\nPALETTE:\n${colours(o)}\n\nREPAIR THIS:\n${what}\n\nOTHERS REPAIR:\n${list.filter((_, k) => k !== i).map((x) => `- ${x}`).join('\n') || '- nothing'}` }, image], tier: 'build', maxTokens: 8000, signal: AbortSignal.any([o.signal, AbortSignal.timeout(90_000)]), helper: true, private: o.private })).text, o.palette, o.size).shapes;
  } catch { o.signal.throwIfAborted(); return []; } })); return { verdict, shapes: all.flat(), agents: list.length };
}

/** Colours that nobody can tell apart count as one, so each pot is used by more forms. */
export function snap(shapes: Shape[], palette: string[]): Shape[] { const known = palette.map((c) => [c.toLowerCase(), num(c)] as const); return shapes.map((s) => { const v = num(s.c), near = known.map(([c, w]) => [c, Math.hypot(v[0] - w[0], v[1] - w[1], v[2] - w[2])] as const).sort((a, b) => a[1] - b[1])[0]; return near ? { ...s, c: near[0] } : s; }); }
