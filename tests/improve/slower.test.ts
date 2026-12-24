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

test('a speed goal is not reached when it is not faster', async () => {
  const same = await start(steps(`${SLOW.replace('i <= n', 'n >= i')}`)); autoAnswer(same.app, true); const a = same.i.create(idea); await wait(() => /at least 10% faster/.test(JSON.stringify(same.app.db.prepare('select data from improve_updates where id=?').pluck().get(a))), 'not faster', 50_000); assert.notEqual(same.one(a).state, 'waiting');
});
