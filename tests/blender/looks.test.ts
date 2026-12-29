/** Real surfaces, one sun, trees and grass (server/blender/looks.py), in a real Blender without a window; without Blender it is skipped. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { findBlender } from '../../server/blender/module.ts';

const exe = findBlender();
test('no surface stays one flat colour, and what is meant to be plain or was there before stays', { skip: exe ? false : 'no Blender here' }, () => {
  const r = spawnSync(exe!, ['--background', '--factory-startup', '--python', path.join(import.meta.dirname, 'looks.py')], { encoding: 'utf8', timeout: 240_000 }), l = r.stdout.split('\n').find((x) => x.startsWith('LOOKS ')); assert.ok(l, r.stdout + r.stderr); const o = JSON.parse(l.slice(6));
  assert.ok(Object.keys(o.kinds).length >= 25); for (const [k, v] of Object.entries(o.kinds)) assert.deepEqual(v, [true, true, true], k);
  assert.deepEqual([o.before.flat, o.before.suns_with_shadow, o.refined, o.again, o.after.flat, o.after.suns_with_shadow], [2, 2, 1, 0, 1, 1]); assert.equal(o.wall, 'plaster'); assert.deepEqual(o.colour, [0.4, 0.05, 0.03, 1]); assert.deepEqual(o.alone, []);
  assert.equal(o.suns, 1); assert.deepEqual(o.tree, [true, 7, true]); assert.equal(o.grass, 6); assert.match(o.wrong, /knows no "cheese"/);
});
