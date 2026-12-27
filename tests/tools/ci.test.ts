import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
// @ts-expect-error a plain script without types
import { jobs } from '../../scripts/ci-jobs.mjs';

test('a push starts the Windows checks it needs, and no script in tests/windows is forgotten', () => {
  const all = () => true, names = (...f: string[]) => (jobs(f, all) as { name: string }[]).map((j) => j.name).join(' '), every = 'unit unit2 unit3 browser start app tools hands watch attack screen uia programs programs11';
  assert.equal(names('web/src/App.tsx'), 'unit unit2 unit3 browser start app'); assert.equal(names('server/schedule/when.ts'), 'unit unit2 unit3 browser start tools'); assert.equal(names('native/windows-hands/src/main.rs'), 'unit unit2 unit3 app hands watch attack screen uia programs programs11'); assert.equal(names('docs/HANDOFF.md'), ''); assert.equal(names('docs/x.md', 'server/core/gate.ts'), every); assert.equal(names('package-lock.json'), every); assert.equal(names('server/new-part/a.ts').includes('unit'), true);
  assert.equal((jobs(null, all) as unknown[]).length, 14); assert.equal((jobs(null, all, true) as unknown[]).length, 19, 'by hand also the slow ones'); assert.ok(!(jobs(null, (f: string) => !f.includes('attack')) as { name: string }[]).some((j) => j.name === 'attack'), 'a script that is not there yet starts nothing');
  const flows = fs.readdirSync('.github/workflows').map((f) => fs.readFileSync(`.github/workflows/${f}`, 'utf8')).join('\n') + JSON.stringify(jobs(null, undefined, true)); // These two look at the real Word, Excel and PowerPoint, which GitHub's machines do not have. They must stand in the owner's steps for the laptop instead.
  const laptop = ['look-at-powerpoint.ts', 'office-live.ts'], steps = fs.readFileSync('docs/TESTED.md', 'utf8'); for (const f of laptop) { assert.ok(fs.existsSync(`tests/windows/${f}`), `${f} is gone`); assert.ok(steps.includes(`node --import tsx tests/windows/${f}`), `${f} is not in the steps for the laptop`); }
  for (const f of fs.readdirSync('tests/windows').filter((x) => /\.(ts|mjs)$/.test(x) && !laptop.includes(x))) assert.ok(flows.includes(`tests/windows/${f}`), `${f} runs in no workflow`);
});
