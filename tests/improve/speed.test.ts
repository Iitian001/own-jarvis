import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import type { Improver } from '../../server/improve/improver.ts';
import { improveModule } from '../../server/improve/module.ts';
import type { Step } from '../fake-model/server.ts';
import { autoAnswer, tempDir, testApp } from '../helpers.ts';
import { call, checkout } from './lab.ts';
import { wait } from './small.ts';
import { stubBrain } from './stub.ts';

const CALC = 'server/tools/calc.ts', SLOW = 'for (let i = 1; i <= 200_000; i++) if (i <= n) s += i; return s;', apps: { close(): Promise<void> }[] = []; after(async () => { for (const a of apps) await a.close(); });
const home = checkout(); fs.appendFileSync(path.join(home, CALC), `\n/** 1 + 2 + ... + n */\nexport function addUp(n: number): number { let s = 0; ${SLOW} }\n`);
const goal = { kind: 'time' as const, text: 'Adding up is faster.' }, idea = { title: 'Add up faster', words: 'add up faster', goal };
const T = (n: number, want: number): string => `import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { addUp } from '../../server/tools/calc.ts';\ntest('adding up gives the same answer', () => { assert.equal(addUp(${n}), ${want}); });\n`;
const steps = (code: string, t = T(100, 5050)): Step[] => [call('code_edit', { path: CALC, old: SLOW, new: code }), call('code_write', { path: 'tests/improved/add.test.ts', text: t }), call('code_write', { path: 'tests/improved/add.bench.ts', text: "import { addUp } from '../../server/tools/calc.ts';\nexport default (): number => addUp(100);\n" }), call('code_check', {}), { text: 'Adding up is faster now.' }];
const start = async (s: Step[], o: { now?: () => number; tickMs?: number } = {}) => { let i!: Improver; const app = await testApp([stubBrain(s), improveModule({ home, root: home, version: 0, starter: true, quietMs: 0, tickMs: 50, ...o }, (x) => { i = x; })], tempDir()); apps.push(app); return { app, i, one: (id: string) => i.status().updates.find((u) => u.id === id)! }; };
const ends = async (s: Step[]) => { const x = await start(s), q = autoAnswer(x.app, true), id = x.i.create(idea); await wait(() => ['waiting', 'failed'].includes(x.one(id).state) || q.length > 1, 'the end', 50_000); return { u: x.one(id), q }; };

test('a speed goal: the answer stays the same, the time gets better, and both numbers are shown', async () => {
  const { u, q } = await ends(steps('s = n * (n + 1) / 2; return s;')); assert.equal(u.state, 'waiting', u.error); assert.match(q[0]!.preview, /at least a tenth faster[^]*give the same answer before and after/); assert.doesNotMatch(q[0]!.preview, /must fail on the old code/);
  assert.equal(u.numbers.length, 1); assert.equal(u.numbers[0]!.what, 'Time'); assert.notEqual(u.numbers[0]!.before, u.numbers[0]!.after); assert.ok(u.checks.some((c) => c.name === 'New test: the same answer before and after' && c.ok));
});
test('a speed goal is not reached when the answer changed', async () => {
  const other = await start(steps('s = n; return s;', T(100, 100))); autoAnswer(other.app, true); const b = other.i.create(idea); await wait(() => /must pass on the old code too/i.test(JSON.stringify(other.app.db.prepare('select data from improve_updates where id=?').pluck().get(b))), 'another answer', 50_000); assert.notEqual(other.one(b).state, 'waiting');
});
