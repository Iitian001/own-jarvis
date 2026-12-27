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
const m = { kind: 'mirror', axis: 'x' }; // the other side of it
const robot = { name: 'robot', parts: [
  { shape: 'cube', at: [0, 0, 2.15], size: [1.5, 1, 1.5], colour: '#E8E6E0', rough: 0.3, bevel: 0.16 },
  { shape: 'cube', at: [0, -0.49, 2.25], size: [0.95, 0.1, 0.75], colour: '#20262E', rough: 0.25, bevel: 0.03 },
  { shape: 'cylinder', at: [-0.25, -0.55, 2.4], size: [0.2, 0.2, 0.06], turn: [90, 0, 0], colour: '#FF6A2A', glow: 2 },
  { shape: 'cylinder', at: [0.1, -0.55, 2.4], size: [0.12, 0.12, 0.06], turn: [90, 0, 0], colour: '#50B0F0', glow: 2, repeat: [{ kind: 'row', count: 2, step: [0.2, 0, 0] }] },
  { shape: 'cube', at: [0, -0.55, 2.08], size: [0.65, 0.05, 0.05], colour: '#9AA2AC', metal: 1, rough: 0.3, repeat: [{ kind: 'row', count: 2, step: [0, 0, -0.11] }] },
  { shape: 'cylinder', at: [0, 0, 2.98], size: [0.45, 0.45, 0.3], colour: '#4A525C', metal: 1, rough: 0.35 },
  { shape: 'cube', at: [0, 0, 3.6], size: [1.35, 1, 1], colour: '#E8E6E0', rough: 0.3, bevel: 0.2 },
  { shape: 'cube', at: [0, -0.47, 3.62], size: [1.02, 0.12, 0.55], colour: '#101418', rough: 0.08, bevel: 0.05 },
  { shape: 'ball', at: [0.25, -0.53, 3.64], size: [0.24, 0.08, 0.24], colour: '#50D8FF', glow: 1.5, repeat: [m] },
  { shape: 'cylinder', at: [0.72, 0, 3.6], size: [0.4, 0.4, 0.14], turn: [0, 90, 0], colour: '#FF6A2A', rough: 0.3, repeat: [m] },
  { shape: 'cylinder', at: [0, 0, 4.3], size: [0.05, 0.05, 0.45], colour: '#9AA2AC', metal: 1, rough: 0.3 },
  { shape: 'ball', at: [0, 0, 4.57], size: [0.18, 0.18, 0.18], colour: '#FF6A2A', glow: 2 },
  { shape: 'ball', at: [0.92, 0, 2.65], size: [0.5, 0.5, 0.5], colour: '#FF6A2A', rough: 0.3, repeat: [m] },
  { shape: 'cylinder', at: [1.02, 0, 2.15], size: [0.28, 0.28, 0.8], turn: [0, -8, 0], colour: '#4A525C', metal: 1, rough: 0.35, repeat: [m] },
  { shape: 'cube', at: [1.1, -0.05, 1.55], size: [0.42, 0.46, 0.6], turn: [0, -8, 0], colour: '#E8E6E0', rough: 0.3, bevel: 0.08, repeat: [m] },
  { shape: 'ball', at: [1.14, -0.05, 1.2], size: [0.34, 0.34, 0.3], colour: '#4A525C', rough: 0.5, repeat: [m] },
  { shape: 'cylinder', at: [0.38, 0, 1.15], size: [0.34, 0.34, 0.7], colour: '#4A525C', metal: 1, rough: 0.35, repeat: [m] },
  { shape: 'cube', at: [0.38, 0, 0.7], size: [0.5, 0.52, 0.6], colour: '#E8E6E0', rough: 0.3, bevel: 0.08, repeat: [m] },
  { shape: 'cube', at: [0.38, -0.12, 0.2], size: [0.6, 0.95, 0.4], colour: '#FF6A2A', rough: 0.3, bevel: 0.1, repeat: [m] },
], ground: { colour: '#5A616C', rough: 0.6 }, light: 'studio', camera: { around: 28, above: 10, lens: 70 } };
const car = { name: 'sports car', parts: [
  { shape: 'cube', at: [0, 0, 0.55], size: [1.9, 4.3, 0.5], colour: '#C01818', rough: 0.15, bevel: 0.18 },
  { shape: 'cube', at: [0, 0.35, 0.98], size: [1.5, 2, 0.6], colour: '#0C1014', rough: 0.05, bevel: 0.24 },
  { shape: 'cube', at: [0, 0.4, 1.25], size: [1.3, 1.3, 0.1], colour: '#C01818', rough: 0.15, bevel: 0.045 },
  { shape: 'cylinder', at: [0.88, -1.35, 0.36], size: [0.72, 0.72, 0.28], turn: [0, 90, 0], colour: '#101010', rough: 0.85, bevel: 0.04, repeat: [{ kind: 'row', count: 2, step: [0, 2.7, 0] }, m] },
  { shape: 'cylinder', at: [1, -1.35, 0.36], size: [0.44, 0.44, 0.08], turn: [0, 90, 0], colour: '#C8CCD2', metal: 1, rough: 0.2, repeat: [{ kind: 'row', count: 2, step: [0, 2.7, 0] }, m] },
  { shape: 'cube', at: [0.62, -2.12, 0.64], size: [0.42, 0.08, 0.12], colour: '#FFF4D8', glow: 3, bevel: 0.02, repeat: [m] },
  { shape: 'cube', at: [0.62, 2.12, 0.66], size: [0.46, 0.08, 0.1], colour: '#FF2010', glow: 2, bevel: 0.02, repeat: [m] },
  { shape: 'cube', at: [0, -2.13, 0.45], size: [0.9, 0.08, 0.16], colour: '#0C1014', rough: 0.4, bevel: 0.02 },
  { shape: 'cube', at: [0.62, 1.85, 0.93], size: [0.06, 0.2, 0.3], colour: '#0C1014', rough: 0.3, repeat: [m] },
  { shape: 'cube', at: [0, 1.88, 1.1], size: [1.7, 0.36, 0.05], colour: '#0C1014', rough: 0.3, bevel: 0.02 },
], ground: { colour: '#50565E', rough: 0.5 }, light: 'studio', camera: { around: 38, above: 14, lens: 60 } };
export const PLANS: Record<string, { say: string; plan: Design }> = { castle: { say: 'a castle', plan: design(castle) }, house: { say: 'a small house', plan: design(house) }, rocket: { say: 'a rocket', plan: design(rocket) }, robot: { say: 'a robot', plan: design(robot) }, car: { say: 'a sports car', plan: design(car) } };
