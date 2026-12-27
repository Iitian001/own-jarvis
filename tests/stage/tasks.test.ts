/** The wordings that are meant to be new to the rules are really new, and every task can be started and judged. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { direct } from '../../server/fastlane/direct-words.ts';
import { instant, type Ctx } from '../../server/fastlane/grammar.ts';
import { TASKS } from './tasks.ts';

const x: Ctx = { apps: ['Google Chrome', 'Notepad', 'Photos'], open: [], people: () => [], files: [] };
test('at least twelve different tasks, none with Wikipedia, at most one with YouTube', () => {
  const plain = Object.entries(TASKS).filter(([, t]) => !t.steps.some((s) => s.asks)); assert.ok(plain.length >= 12); const all = plain.map(([, t]) => t.steps.map((s) => s.say).join(' ')); assert.ok(!all.some((s) => /wikipedia/i.test(s))); assert.ok(all.filter((s) => /youtube/i.test(s)).length <= 1);
  for (const [k, t] of Object.entries(TASKS)) { assert.ok(t.what && t.steps.length, k); for (const s of t.steps) assert.ok(s.say && s.right, `${k}: ${s.say}`); }
});
test('a wording marked "asks the picker" is one no rule knows today', () => {
  const l = Object.values(TASKS).flatMap((t) => t.steps).filter((s) => s.asks); assert.ok(l.length >= 3); for (const s of l) { assert.equal(direct(s.say), undefined, s.say); assert.equal(instant(s.say, x), null, s.say); }
});
