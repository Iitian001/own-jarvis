/** Jarvis closes: the helper ends a moment after the database was closed, and its end is told to the part that answers questions by key. That must not break anything. Seen on the laptop, 26 Dec 2026: screen-live.ts ended with "The database connection is not open" (Gate.open, called from approval-keys.ts). */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ModuleContext } from '../../server/core/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import { testApp } from '../helpers.ts';
import { FakeDesk } from './fake-desk.ts';

test('the helper ends after Jarvis has closed: nothing breaks, and no question is open', async () => {
  const d = new FakeDesk(); let ctx!: ModuleContext; const app = await testApp([screenModule({ hands: (c) => { ctx = c; return d; } })]);
  await controlOf(ctx.services)!.start(); await app.close();
  assert.doesNotThrow(() => d.emit('gone', {})); assert.doesNotThrow(() => d.emit('watching', {}));
  assert.deepEqual(app.core.gate.open(), [], 'after closing nothing waits, so nothing is open');
});

test('while Jarvis runs, the end of the helper is told and breaks nothing either', async () => {
  const d = new FakeDesk(); let ctx!: ModuleContext; const app = await testApp([screenModule({ hands: (c) => { ctx = c; return d; } })]);
  try { await controlOf(ctx.services)!.start(); assert.doesNotThrow(() => d.emit('gone', {})); assert.deepEqual(app.core.gate.open(), []); } finally { await app.close(); }
});
