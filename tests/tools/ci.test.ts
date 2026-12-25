import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
// @ts-expect-error a plain script without types
import { jobs } from '../../scripts/ci-jobs.mjs';

test('a push starts the Windows checks it needs, and no script in tests/windows is forgotten', () => {
  const all = () => true, names = (...f: string[]) => (jobs(f, all) as { name: string }[]).map((j) => j.name).join(' '), every = 'unit unit2 unit3 browser start app tools hands watch attack screen uia programs programs11';
  assert.equal(names('web/src/App.tsx'), 'unit unit2 unit3 browser start app'); assert.equal(names('server/schedule/when.ts'), 'unit unit2 unit3 browser start tools'); assert.equal(names('native/windows-hands/src/main.rs'), 'unit unit2 unit3 app hands watch attack screen uia programs programs11'); assert.equal(names('docs/HANDOFF.md'), ''); assert.equal(names('docs/x.md', 'server/core/gate.ts'), every); assert.equal(names('package-lock.json'), every); assert.equal(names('server/new-part/a.ts').includes('unit'), true);
  assert.equal((jobs(null, all) as unknown[]).length, 14); assert.equal((jobs(null, all, true) as unknown[]).length, 16, 'by hand also the slow ones'); assert.ok(!(jobs(null, (f: string) => !f.includes('attack')) as { name: string }[]).some((j) => j.name === 'attack'), 'a script that is not there yet starts nothing');
  const flows = fs.readdirSync('.github/workflows').map((f) => fs.readFileSync(`.github/workflows/${f}`, 'utf8')).join('\n') + JSON.stringify(jobs(null, undefined, true)); for (const f of fs.readdirSync('tests/windows').filter((x) => /\.(ts|mjs)$/.test(x))) assert.ok(flows.includes(`tests/windows/${f}`), `${f} runs in no workflow`);
});
