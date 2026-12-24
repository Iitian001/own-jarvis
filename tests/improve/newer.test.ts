import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { inspect, readState, writeState } from '../../scripts/versions.mjs';
import type { Improver } from '../../server/improve/improver.ts';
import { improveModule } from '../../server/improve/module.ts';
import { autoAnswer, tempDir, testApp } from '../helpers.ts';
import { checkout, GOOD, GRAM, IDEA } from './lab.ts';
import { wait } from './small.ts';
import { stubBrain } from './stub.ts';

const apps: { stop(): Promise<void> }[] = []; after(async () => { for (const a of apps) await a.stop(); });
const home = checkout(), started = async (dir: string, version = 0, root = home, from = home) => { let i!: Improver; const app = await testApp([stubBrain(GOOD), improveModule({ home: from, root, version, starter: true, quietMs: 0, tickMs: 50 }, (x) => { i = x; })], dir); apps.push(app); return { app, i, one: (id: string) => i.status().updates.find((u) => u.id === id)! }; };

test('a newer download: what still fits goes on top without a model, the rest is given to the coder, and both need a new yes', async () => {
  const mine = checkout(), dir = tempDir(), go = (v = 0) => started(dir, v, v ? path.join(dir, 'versions', String(v)) : mine, mine), pull = (f: string, t: (x: string) => string) => fs.writeFileSync(path.join(mine, f), t(fs.readFileSync(path.join(mine, f), 'utf8')));
  let a = await go(), q = autoAnswer(a.app, true); const one = a.i.create(IDEA); await wait(() => a.one(one).state === 'waiting', 'installed', 60_000); await a.app.stop(); assert.equal(q.length, 1);
  // Another file is new: the change still fits. The starter has put the version aside.
  pull('server/tools/calc.ts', (x) => `${x}// newer\n`); assert.equal(inspect(mine, path.join(dir, 'versions'), 1)?.kind, 'older'); const s = readState(path.join(dir, 'versions')); s.aside = 1; writeState(path.join(dir, 'versions'), s);
  a = await go(); q = autoAnswer(a.app, true); assert.deepEqual(a.i.status().redo, { version: 1, titles: [IDEA.title] }); assert.equal(a.i.status().versions[0]!.older, true); assert.match(a.i.use(1).say, /older download/);
  const two = a.i.fromIdea('redo'); assert.throws(() => a.i.fromIdea('redo'), /still busy/); await wait(() => ['waiting', 'failed'].includes(a.one(two).state), 'on top', 60_000); assert.equal(a.one(two).state, 'waiting', a.one(two).error); assert.equal(a.one(two).version, 2); assert.equal(q.length, 1); assert.equal(a.app.db.prepare("select count(*) from runs where title like 'My own code%'").pluck().get(), 1); // the coder was needed only for the first one
  assert.equal(inspect(mine, path.join(dir, 'versions'), 2), null); assert.deepEqual(readState(path.join(dir, 'versions')).stack, [0]); await a.app.stop();
  // The same file is new: the coder does it again.
  pull(GRAM, (x) => `${x}\n// newer\n`); s.aside = 2; s.active = 2; writeState(path.join(dir, 'versions'), s); a = await go(); q = autoAnswer(a.app, true); const three = a.i.fromIdea('redo'); await wait(() => ['waiting', 'failed'].includes(a.one(three).state), 'by the coder', 60_000); assert.equal(a.one(three).state, 'waiting', a.one(three).error);
  assert.match(a.app.db.prepare('select data from improve_updates where id=?').pluck().get(three) as string, /DO NOT FIT ANY MORE[^]*hide \(\?:all/); assert.equal(inspect(mine, path.join(dir, 'versions'), 3), null); assert.equal(q.length, 1); await a.app.close();
});
