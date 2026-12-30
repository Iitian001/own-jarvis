/** Copying Jarvis's own code must not make it stand still: no voice, no screen control and no Stop for seconds (laptop, 28 Dec 2026). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { copyCalmly, copySource, removeCopy, treeOf } from '../../scripts/versions.mjs';
import { tempDir } from '../helpers.ts';

test('a calm copy is the same copy, leaves room for other work, and stops when told', async () => {
  const d = tempDir(), home = path.join(d, 'home'), a = path.join(d, 'a'), b = path.join(d, 'b'), c = path.join(d, 'c'); fs.mkdirSync(path.join(home, 'node_modules'), { recursive: true });
  /* so many that also a very fast disk needs clearly longer than a few turns of 10 ms */ const MANY = 4000; for (let i = 0; i < MANY; i++) { fs.mkdirSync(path.join(home, 'server', String(i % 20)), { recursive: true }); fs.writeFileSync(path.join(home, 'server', String(i % 20), `f${i}.ts`), `export const n = ${i};\n`.repeat(50)); }
  copySource(home, a, home); let turns = 0, on = true; const other = (): void => { if (on) { turns++; setImmediate(other); } }; setImmediate(other); await copyCalmly(home, b, home); on = false;
  assert.deepEqual(treeOf(b).tree, treeOf(a).tree); assert.equal(Object.keys(treeOf(b).tree).length, MANY); assert.ok(turns > 3, `${turns} turns for other work`); assert.ok(fs.lstatSync(path.join(b, 'node_modules')).isSymbolicLink());
  const stop = new AbortController(); setImmediate(() => stop.abort()); await assert.rejects(copyCalmly(home, c, home, [], stop.signal)); assert.ok(Object.keys(treeOf(c).tree).length < MANY, 'it went on after the stop');
  for (const x of [a, b, c]) removeCopy(x);
});
