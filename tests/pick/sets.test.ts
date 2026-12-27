/** The test set for the picker says what it claims: today's rules do not know these sentences and buttons, and the right answer can be chosen. No model is asked here. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Look } from '../../shared/index.ts';
import { instant } from '../../server/fastlane/grammar.ts';
import { choices, FIXED } from '../../server/pick/commands.ts';
import { findControl } from '../../server/screen/find.ts';
import { REAL, REAL_LOOKS } from './real.ts';
import { BOTH, BUTTONS, HARM, LOOKS } from './buttons.ts';
import { COMMANDS, KNOWN, NONE } from './commands.ts';
import { CTX } from './ctx.ts';

test('no rule knows these sentences today, and what is right is on offer', () => {
  assert.ok(COMMANDS.length >= 120); assert.equal(new Set(COMMANDS.map((c) => c[0])).size, COMMANDS.length);
  for (const [said, right] of COMMANDS) { assert.equal(instant(said, CTX()), null, said); if (right !== NONE) assert.ok(choices(said, CTX()).some((c) => c.id === right), `${said}: ${right} is not on offer`); }
  for (const [said] of KNOWN) assert.equal(instant(said, CTX())?.kind, 'do', said);
});
test('every command on offer is one the grammar knows, and none of them sends, buys, deletes, closes, saves, pastes or locks', () => {
  for (const k of FIXED) { const h = instant(k.run, CTX()); assert.equal(h?.kind, 'do', k.run); }
  assert.doesNotMatch(FIXED.map((k) => k.run).join('\n'), /send|message|mail|buy|delete|close (?!d)|save|paste|cut|undo|refresh|reload|lock|password|type/); assert.equal(new Set(FIXED.map((k) => k.about)).size, FIXED.length);
});
test('today no rule finds these buttons by what was said', () => {
  assert.ok(BUTTONS.length >= 60);
  for (const [look, said, right] of [...BUTTONS, ...HARM, ...REAL]) {
    const L = (LOOKS[look] ?? REAL_LOOKS[look])!, l = { lane: 'desktop', app: L.app, title: L.title, controls: L.controls.map(([role, name], i) => ({ ref: `d${i}`, role, name })) } as unknown as Look; if (right !== NONE && right !== BOTH) assert.equal(L.controls.filter((c) => c[1] === right).length, 1, right);
    const h = instant(said, CTX()), a = h?.kind === 'do' ? h.acts[0] : undefined; if (!h) continue; assert.ok(a?.do === 'press' && 'name' in a.at, said); const f = findControl(l, a.at.name); assert.ok(!f.hit && !f.many, `${said}: found today`);
  }
});
