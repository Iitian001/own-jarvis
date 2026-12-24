import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { Improver } from '../../server/improve/improver.ts';
import { improveModule } from '../../server/improve/module.ts';
import type { Step } from '../fake-model/server.ts';
import { pairedPage, tempDir, testApp } from '../helpers.ts';
import { checkout, GOOD } from './lab.ts';
import { wait } from './small.ts';
import { stubBrain } from './stub.ts';

const apps: { close(): Promise<void> }[] = []; after(async () => { for (const a of apps) await a.close(); });
const home = checkout();
const start = async (s: Step[], o: { now?: () => number; tickMs?: number } = {}) => { let i!: Improver; const app = await testApp([stubBrain(s), improveModule({ home, root: home, version: 0, starter: true, quietMs: 0, tickMs: 50, ...o }, (x) => { i = x; })], tempDir()); apps.push(app); return { app, i, one: (id: string) => i.status().updates.find((u) => u.id === id)! }; };

test('once a week it looks back and says so; it prepares an idea by itself only when both switches are on, and does not ask in the background', async () => {
  let now = Date.parse('2026-12-10T15:00:00'); const x = await start(GOOD, { now: () => now, tickMs: 20 }), p = await pairedPage(x.app), page = await p.open(), told = () => page.events.filter((e) => e.type === 'notice' && /looked back at the week/.test(e.text)).length, rest = () => new Promise((r) => setTimeout(r, 250)); await rest();
  x.app.db.prepare("insert into conversations values('c1','',0,1,1)").run(); for (let k = 0; k < 3; k++) x.app.ctx.bus.emit({ type: 'lane', conversationId: 'c1', text: 'hide everything', result: { handled: true, lane: 'plan', ok: true, ms: 2000 } });
  now += 6 * 864e5; await rest(); assert.equal(told(), 0); now += 2 * 864e5; await wait(() => told() === 1, 'the weekly look'); await rest(); assert.equal(told(), 1); assert.equal(x.i.status().updates.length, 0);
  await p.api('PATCH', '/api/settings', { improve: { prepare: true } }); await rest(); assert.equal(x.i.status().updates.length, 0); // background work is still off
  await p.api('PATCH', '/api/settings', { background: { enabled: true } }); await wait(() => x.i.status().updates[0]?.state === 'ready', 'prepared', 40_000); assert.equal(x.app.core.gate.open().length, 0); await page.waitFor('notice', (e) => /I prepared an update of myself/.test(e.text)); page.close();
});
