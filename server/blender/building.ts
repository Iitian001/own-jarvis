/**
 * How a whole thing gets built, as the steps of `moves.ts`: by hand, one part after the other in the open window, or as lines in Blender's console.
 * Both ways take the same parts. By hand is for things with few parts, because one watches it; lines are for large ones, for "quickly", and for shapes a hand cannot make.
 */
import { asLines, pieces, type Design } from './design.ts';
import { skin, type Line } from './lines.ts';
import { CALLED, type Bit, type Move } from './moves.ts';

const named = (...path: string[]): Move => ({ do: 'menu', path, see: 'name' });
export const COLOURS: Move = { do: 'menu', path: ['Shading', 'Material Preview'], slow: 60_000 };
/** What has no field in sight by hand is left out: glass and glow (it gets the nearest that has a field), and soft edges. */
const seen = (b: Bit): Bit => { const { bevel: _, ...rest } = b, [metal, rough, glass, glow] = skin(b.surface); return glass || glow ? { ...rest, surface: [metal, glass ? 0.08 : rough, 0, 0] } : rest; };
/** Has it something that a hand has to leave out? */ export const less = (b: Bit): boolean => { const s = skin(b.surface); return !!b.bevel || !!s[2] || !!s[3]; };
/** The same thing once more, perhaps in another size: then a copy is enough, with its colour. */ const alike = (a: Bit | undefined, b: Bit): boolean => !!a && a.shape === b.shape && a.colour === b.colour && a.smooth === b.smooth && String(skin(a.surface)) === String(skin(b.surface));
/** One part by hand; when that fails twice, the same as a line. */
const part = (b: Bit, copy: boolean): Move[] => [{ do: 'line', line: b, hand: [{ do: 'part', bit: b, copy }], first: 'hand' }, /* a cylinder and a cone keep their flat sides: only the whole thing can be made smooth by hand, and that spoils their edges */ ...(b.smooth && !copy && !/^(?:cylinder|cone)$/.test(b.shape) ? [named('Object', 'Shade Smooth')] : [])];
/** These parts by hand, and the numbers beside the view put away again. */
export const byHand = (bits: Bit[]): Move[] => { const all = bits.map(seen); return [...all.flatMap((b, i) => part(b, alike(all[i - 1], b))), { do: 'panel' }]; };
/** With its colours to be seen, one part after the other, then all of it in sight, and the ground under it. */
export function grow(bits: Bit[], ground?: Bit): Move[] {
  return [COLOURS, ...byHand(bits), { do: 'menu', path: ['Select', 'All by Type', 'Mesh'] } /* without the camera and the lights, which stand far away */, { do: 'keys', keys: ['numpoint'], say: 'show all of it (View ▸ Frame Selected)' }, ...(ground ? [...part(ground, false), { do: 'panel' } as Move] : []), { do: 'keys', keys: ['alt+a'], say: 'choose nothing (Select ▸ None)' }];
}
/** The same as lines, twelve parts in each. */
export const build = (bits: Bit[]): Move[] => Array.from({ length: Math.ceil(bits.length / 12) }, (_, i, n = Math.ceil(bits.length / 12)) => ({ do: 'line', line: { t: 'several', things: bits.slice(i * 12, i * 12 + 12), ...(i === n - 1 ? { camera: [0.55, -1, 0.35] } : {}) } as Line }));
/** About so many new parts: a copy takes about a third of the time of one. */ const work = (bits: Bit[]): number => bits.reduce((n, b, i) => n + (alike(bits[i - 1], b) ? 1 / 3 : 1), 0);
/** Can a hand make it, and is it small enough to watch? */
export const small = (bits: Bit[]): boolean => bits.every((b) => Object.hasOwn(CALLED, b.shape)) && work(bits) <= 15;
/** A plan as steps. `fast`: as lines, also when it is small. */
export function steps(d: Design, fast: boolean): { moves: Move[]; hand: boolean; parts: number; /** which way, and how long about */ how: string; /** what the owner should know at the end */ note: string } {
  const bits = pieces(d), hand = !fast && small(bits); if (!hand) return { moves: asLines(d).map((line) => ({ do: 'line', line })), hand, parts: bits.length, how: `${bits.length} parts, with lines in Blender’s console, a few seconds`, note: fast ? '' : bits.every((b) => Object.hasOwn(CALLED, b.shape)) ? ` It has ${bits.length} parts, so I built it through Blender’s console: by hand it would take minutes.` : ' It has a shape that I cannot make by hand, so I built it through Blender’s console.' };
  return { moves: grow(bits, d.ground && { t: 'add', shape: 'plane', at: [0, 0, 0], size: [30, 30, 1], turn: [0, 0, 0], colour: d.ground.colour, surface: 'plain', smooth: false }), hand, parts: bits.length, how: `${bits.length} parts by hand, about ${Math.max(10, Math.ceil((work(bits) * 4.5) / 10) * 10)} seconds`, note: bits.some(less) ? ' By hand I left out the glow, glass and soft edges. Say it with "quickly" for those.' : '' };
}
