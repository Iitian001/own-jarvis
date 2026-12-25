/** The helper's answer event reaches the gate. A made-up event without via hardware-key does nothing. Linux can run this with a pretend desk. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { screenModule } from '../../server/screen/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import type { ModuleContext } from '../../server/core/module.ts';
import { testApp } from '../helpers.ts';
import { FakeDesk } from './fake-desk.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

test('a hardware-key answer from the helper allows the open question; a fake via does not', async () => {
  const d = new FakeDesk(); let x!: ModuleContext; const app = await testApp([screenModule({ hands: (c) => { x = c; return d; } })]);
  try {
    await controlOf(x.services)!.start();
    const ctx = { runId: 'r', origin: 'owner' as const, labels: { untrusted: false, private: false, urls: [], sites: [] }, signal: new AbortController().signal };
    const send = { tool: 't', args: {}, risk: 3 as const, kind: 'send' as const, reversible: false, preview: 'Send it' };
    const first = app.core.gate.authorize(send, ctx).then(() => 'ran', () => 'not');
    await sleep(20); assert.equal(d.armed, true, 'the helper is armed while the question is open');
    d.emit('answer', { ev: 'answer', yes: true, via: 'page' }); await sleep(20); assert.equal(app.core.gate.pending, 1, 'only hardware-key counts');
    d.emit('answer', { ev: 'answer', yes: true, via: 'hardware-key' });
    assert.equal(await first, 'ran'); await sleep(20); assert.equal(d.armed, false);

    const second = app.core.gate.authorize(send, ctx).then(() => 'ran', () => 'not');
    await sleep(20); d.emit('answer', { ev: 'answer', yes: false, via: 'hardware-key' });
    assert.equal(await second, 'not');
  } finally { await app.close(); }
});
