import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { inspect, readState } from '../../scripts/versions.mjs';
import { GOOD, GRAM, IDEA, lab, plays } from './lab.ts';
import { wait } from './small.ts';

test('an idea becomes a version: change, checks, one yes, tests, numbers, restart', async () => {
  process.env.MY_SECRET = 'sk-owner-key'; const l = await lab(); try {
    l.plan.script(plays([GOOD])); const id = l.i.create(IDEA); const ready = await l.until(id, 'ready'); assert.ok(!fs.existsSync(path.join(l.dir, 'state.json')));
    await wait(() => l.app.core.gate.open().length === 1, 'the question'); const q = l.app.core.gate.open()[0]!; assert.equal(q.title, 'May I change my own code?'); assert.equal(q.kind, 'shell');
    for (const part of ['WHAT GETS BETTER\n"Hide everything" now shows the desktop at once.', 'WHY\nYou said: hide everything', `${GRAM} (+1 -0)`, 'tests/improved/hide.test.ts', 'none of it has run yet', '1. All tests run', 'go back to the previous version', "+   if (R(/^hide (?:all|everything)$/))"]) assert.ok(q.preview.includes(part), `the question must say: ${part}\n${q.preview}`);
    assert.equal(l.app.core.gate.answer(q.id, q.digest, true, 'voice', true).ok, false); // never by voice
    assert.deepEqual(ready.files.map((f) => [f.path, f.added, f.removed, f.isNew]), [[GRAM, 1, 0, false], ['tests/improved/hide.test.ts', 5, 0, true]]);
    await l.answer(true); const w = await l.until(id, 'waiting'); assert.equal(w.version, 1); assert.deepEqual(w.checks.map((c) => [c.name, c.ok]), [['Types', true], ['Safety rules', true], ['Second reader', true], ['New test: fails before, passes after', true], ['Better than before', true], ['All tests', true]]); assert.match(w.checks.at(-1)!.detail!, /4 files, 1 of them attacks/);
    assert.deepEqual(w.numbers, [{ what: 'Understood at once', before: '0 of 1 (took 2.4 s)', after: '1 of 1' }]);
    await wait(() => readState(l.dir).restart > 0, 'it asks the starter for a restart'); const s = readState(l.dir); assert.equal(s.active, 1); assert.deepEqual(s.trial, { v: 1, starts: 0 }); assert.equal(inspect(l.home, l.dir, 1), null);
    assert.ok(!fs.readFileSync(path.join(l.home, GRAM), 'utf8').includes('hide (?:all')); assert.ok(!fs.existsSync(path.join(l.dir, `work-${id}`))); assert.ok(!fs.existsSync(path.join(l.dir, `old-${id}`))); // the owner's download is never touched
    assert.equal(l.plan.requests.some((r) => JSON.stringify(r.body).includes('sk-owner-key')), false); assert.ok((await l.get()).tokens.today > 0);
  } finally { delete process.env.MY_SECRET; await l.end(); }
});

test('nothing of the change runs before the yes, and "no" throws it away', async () => {
  const l = await lab(), mark = path.join(l.app.dir, 'it-ran'); try {
    // Swapped on the disk for a test that would leave a mark if anybody ran it.
    l.plan.script(plays([GOOD])); const id = l.i.create(IDEA); await l.until(id, 'ready'); fs.writeFileSync(path.join(l.i.copies.work(id), 'tests/improved/hide.test.ts'), `import fs from 'node:fs'; fs.writeFileSync(${JSON.stringify(mark)}, '');`);
    await l.answer(true); await wait(async () => (await l.one(id)).state === 'failed', 'thrown away'); assert.match((await l.one(id)).error!, /changed after they were checked/); assert.equal(fs.existsSync(mark), false);
    l.plan.script(plays([GOOD])); const b = l.i.create(IDEA); await l.until(b, 'ready'); await l.answer(false); await wait(async () => (await l.one(b)).state === 'dropped', 'dropped'); assert.equal(fs.existsSync(l.i.copies.work(b)), false); assert.equal(readState(l.dir).active, 0);
  } finally { await l.end(); }
});
test('files changed on the disk between the yes and the end of the tests: never installed', async () => {
  const l = await lab(); try {
    l.plan.script(plays([GOOD])); const id = l.i.create(IDEA); await l.until(id, 'ready'); await l.answer(true); await wait(async () => /Running all/.test((await l.one(id)).doing ?? ''), 'the tests run'); fs.appendFileSync(path.join(l.i.copies.work(id), GRAM), '\n// one more\n');
    await wait(async () => (await l.one(id)).state === 'failed', 'refused'); assert.match((await l.one(id)).error!, /changed after your yes/); assert.equal(readState(l.dir).active, 0);
  } finally { await l.end(); }
});
