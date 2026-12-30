import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Settings, SHAPE_IDS, SHAPES, shapeWish } from '../../shared/index.ts';
import { PLACES, type Place } from '../../web/src/core/mind.ts';
import { FIGURES, placesOn, stand } from '../../web/src/core/shapes.ts';

const points = SHAPE_IDS.filter((x) => x !== 'cosmos');
test('every figure is counted out quickly, is always the same, holds no broken number and stays on its stage', () => {
  for (const id of points) {
    const t0 = performance.now(), a = FIGURES[id].make(52_000, 1500, 26), ms = performance.now() - t0, b = FIGURES[id].make(400, 20, 8); assert.ok(ms < 1500, `${id}: ${ms} ms`); assert.deepEqual(b, FIGURES[id].make(400, 20, 8), id);
    for (const k of ['pos', 'nor', 'w', 'seed', 'lines', 'glow'] as const) assert.ok(a[k].every(Number.isFinite), `${id}: ${k}`); assert.equal(a.lines.length, 1500 * 25 * 10);
    let far = 0, stars = 0; for (let i = 0; i < a.n; i++) { if (a.glow[i]! < 0) { stars++; continue; } if (Math.hypot(a.pos[i * 3]!, a.pos[i * 3 + 1]!, a.pos[i * 3 + 2]!) > 1.42) far++; } assert.ok(far < a.n * .001, `${id}: ${far} points outside`); assert.ok(stars > 0 && stars < a.n * .05, `${id}: ${stars} stars`);
  }
});
test('a thought has a place on every figure, on its surface and near where the mind has it', () => {
  for (const id of points) { const s = FIGURES[id].make(16_000, 10, 4), on = placesOn(id, s); for (const [k, p] of Object.entries(on.places) as [Place, number[]][]) { assert.ok(p.every(Number.isFinite) && Math.hypot(...p) < 1.42, `${id} ${k}`); assert.ok(Math.hypot(p[0]! - PLACES[k][0], p[1]! - PLACES[k][1]) < .75, `${id} ${k}: ${p.join()}`); } for (let n = 0; n < 20; n++) assert.ok(on.any(n, n).every(Number.isFinite)); }
  const m = stand(FIGURES.galaxy, 1.3), len = (r: number): number => Math.hypot(m[r]!, m[r + 1]!, m[r + 2]!); for (const r of [0, 3, 6]) assert.ok(Math.abs(len(r) - 1) < 1e-9, 'it is turned, not bent');
});
test('the brain is what everybody has who chose nothing, and an unknown look is refused', () => { assert.equal(Settings.parse({}).look.shape, 'brain'); assert.equal(Settings.safeParse({ look: { shape: 'arc' } }).success, false); assert.deepEqual(Object.keys(SHAPES), [...SHAPE_IDS]); });
test('a new look by voice, in both languages, and nothing else is taken for one', () => {
  for (const [s, id] of [['Look like a galaxy', 'galaxy'], ['Jarvis, change your look to the crystal', 'crystal'], ['become a jellyfish please', 'jellyfish'], ['turn into a tree', 'tree'], ['be the first look', 'cosmos'], ['galaxy jaisa ban jao', 'galaxy'], ['lotus ki tarah dikho', 'lotus'], ['use the planet look', 'planet'], ['look like a flower.', 'lotus'], ['change to your old look', 'cosmos'], ['look like a brain', 'brain'], ['show me your looks', 'which'], ['which shapes can you take?', 'which']] as const) assert.equal(shapeWish(s), id, s);
  for (const s of ['paint a galaxy', 'open galaxy', 'what does a jellyfish look like', 'look for a tree in my pictures', 'be quiet', 'look at my screen', 'change to dark mode', 'turn into a frog', 'make the shape blue', 'show the planet', 'use the crystal report', 'plant a tree', 'look like me', 'tree', 'change the look of the slides to crystal', 'become rich']) assert.equal(shapeWish(s), undefined, s);
});
