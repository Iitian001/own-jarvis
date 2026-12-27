/** The plans we ship, in the same format as every other plan (design.ts), and checked the same way. */
import { design, type Design } from './design.ts';

const castle = {
  name: 'castle', parts: [
    // Walls, the keep in the middle, and the battlements on the walls: one grey, so by hand each is a copy of the one before.
    { shape: 'cube', at: [0, -4, 1.3], size: [7, 0.7, 2.6], colour: '#8C8A84', repeat: [{ kind: 'mirror', axis: 'y' }] }, { shape: 'cube', at: [4, 0, 1.3], size: [0.7, 7, 2.6], colour: '#8C8A84', repeat: [{ kind: 'mirror', axis: 'x' }] },
    { shape: 'cube', at: [0, 0.8, 2.6], size: [2.8, 2.8, 5.2], colour: '#8C8A84' },
    { shape: 'cube', at: [-1.9, -4, 2.85], size: [0.8, 0.7, 0.5], colour: '#8C8A84', repeat: [{ kind: 'row', count: 3, step: [1.9, 0, 0] }, { kind: 'mirror', axis: 'y' }] },
    { shape: 'cube', at: [4, -1.9, 2.85], size: [0.7, 0.8, 0.5], colour: '#8C8A84', repeat: [{ kind: 'row', count: 3, step: [0, 1.9, 0] }, { kind: 'mirror', axis: 'x' }] },
    { shape: 'cylinder', at: [4, -4, 2.1], size: [2.1, 2.1, 4.2], colour: '#B4B0A6', repeat: [{ kind: 'mirror', axis: 'both' }] },
    { shape: 'cone', at: [4, -4, 5.2], size: [2.9, 2.9, 2], colour: '#A82418', repeat: [{ kind: 'mirror', axis: 'both' }] }, { shape: 'cone', at: [0, 0.8, 6.4], size: [4.2, 4.2, 2.4], colour: '#A82418' },
    { shape: 'cube', at: [0, -4.38, 0.95], size: [1.9, 0.14, 1.9], colour: '#4A2812' }, { shape: 'cube', at: [0, 0.8, 8.2], size: [0.1, 0.1, 1.6], colour: '#4A2812' },
    { shape: 'cube', at: [0.65, 0.8, 8.65], size: [1.2, 0.05, 0.65], colour: '#F0B030' },
  ], ground: { colour: '#4C7A34' }, light: 'day', camera: { around: 32, above: 20, lens: 50 },
};
const house = {
  name: 'small house', parts: [
    { shape: 'cube', at: [0, 0, 1.2], size: [3.6, 3, 2.4], colour: '#E8D9B0', bevel: 0.03 }, { shape: 'pyramid', at: [0, 0, 3.1], size: [4.6, 4, 1.4], colour: '#9C2C1C' }, { shape: 'cube', at: [1, 0.5, 3.4], size: [0.45, 0.45, 1.4], colour: '#7A3A28', bevel: 0.02 },
    { shape: 'cube', at: [0, -1.52, 0.8], size: [0.8, 0.1, 1.6], colour: 'brown', bevel: 0.02 }, { shape: 'ball', at: [0.27, -1.6, 0.8], size: [0.09, 0.09, 0.09], colour: 'gold', metal: 1, rough: 0.25 },
    { shape: 'cube', at: [1.2, -1.51, 1.35], size: [0.7, 0.08, 0.7], colour: 'light blue', rough: 0.05, repeat: [{ kind: 'mirror', axis: 'x' }] }, { shape: 'cube', at: [1.2, -1.54, 0.96], size: [0.9, 0.16, 0.08], colour: 'white', bevel: 0.01, repeat: [{ kind: 'mirror', axis: 'x' }] }, { shape: 'cube', at: [0, -1.95, 0.06], size: [1.3, 0.9, 0.12], colour: 'grey', bevel: 0.02 },
  ], ground: { colour: '#5A8A3C' }, light: 'day', camera: { around: 32, above: 16, lens: 50 },
};
const rocket = {
  name: 'rocket', parts: [
    { shape: 'cylinder', at: [0, 0, 2.5], size: [1.2, 1.2, 3], colour: 'white', rough: 0.25 }, { shape: 'cone', at: [0, 0, 4.7], size: [1.2, 1.2, 1.4], colour: 'red', rough: 0.25 }, { shape: 'ring', at: [0, -0.56, 3.2], size: [0.62, 0.62, 0.12], turn: [90, 0, 0], colour: 'silver', metal: 1, rough: 0.25 }, { shape: 'ball', at: [0, -0.52, 3.2], size: [0.5, 0.2, 0.5], colour: 'light blue', rough: 0.05 },
    { shape: 'cube', at: [0.8, 0, 1.15], size: [0.75, 0.1, 1], colour: 'red', rough: 0.25, bevel: 0.03, repeat: [{ kind: 'ring', count: 3 }] }, { shape: 'cylinder', at: [0, 0, 0.9], size: [0.8, 0.8, 0.3], colour: 'grey', metal: 1, rough: 0.35 }, { shape: 'cone', at: [0, 0, 0.4], size: [0.65, 0.65, 0.8], turn: [180, 0, 0], colour: 'orange', glow: 1.5 },
  ], light: 'studio', camera: { around: 25, above: 12, lens: 60 },
};
export const PLANS: Record<string, { say: string; plan: Design }> = { castle: { say: 'a castle', plan: design(castle) }, house: { say: 'a small house', plan: design(house) }, rocket: { say: 'a rocket', plan: design(rocket) } };
