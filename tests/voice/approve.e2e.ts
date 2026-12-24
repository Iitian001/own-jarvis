/** A spoken yes, through the real gate: it can approve only small actions, and only after the owner turned that on. */
import assert from 'node:assert/strict';
import path from 'node:path';
import { describe, test } from 'node:test';
import * as z from 'zod';
import { defineTool } from '../../shared/index.ts';
import { skip, voiceRig, type Hook } from './rig.ts';

const at = (f: string) => path.join(import.meta.dirname, f);
describe('spoken yes', { concurrency: 2 }, () => {
for (const allowed of [true, false]) test(`a spoken yes ${allowed ? 'approves a small action once the owner turned that on' : 'approves nothing by default'}`, { skip, timeout: 1_200_000 }, async () => {
  const done: string[] = [], r = await voiceRig(at('yes.wav'), async (t, ctx) => {
    if (!/move/i.test(t)) return 'All right.'; const run = ctx.runs.create({ origin: 'owner', ownerText: t, conversationId: 'c' }), x = await run.exec({ callId: 'call-1', name: 'move_file', input: { to: 'Reports' } }); run.finish('done'); return x.ok ? 'It is moved.' : 'I left it where it is.';
  }, { approveByVoice: allowed }, (ctx) => ctx.tools.register(defineTool({ name: 'move_file', title: 'Move the report?', description: 'x', input: z.object({ to: z.string() }), risk: 2, kind: 'write', reversible: true, flow: {}, preview: (a) => a.to, run: async (a) => { done.push(a.to); return 'moved'; } })));
  try {
    await r.start(); await r.page.waitForTimeout(24_500); const { ev } = await r.read(); const said = ev.filter((e) => e.what === 'play').map((e) => e.data!.text).join(' ');
    assert.match(said, /I need your OK/); assert.deepEqual(done, allowed ? ['Reports'] : []); if (allowed) assert.match(said, /It is moved/); else { assert.match(said, /That one needs a click/); assert.equal(r.app.core.gate.open().length, 1, 'still waiting for a click'); }
    const log = r.app.db.prepare('select text from speech_log').pluck().all() as string[]; assert.ok(log.length > 0 && !log.some((t) => /harbour/.test(t)), 'a normal chat keeps what was said');
    if (allowed) { // mute gives the microphone back; a second tab takes the voice over
      const { page } = r; await page.evaluate(() => (window as never as Hook).v.mute(true)); await page.waitForTimeout(300); assert.deepEqual(await page.evaluate(() => { const v = (window as never as Hook).v; return [v.status.muted, v.level()]; }), [true, 0]);
      await page.evaluate(() => (window as never as Hook).v.mute(false)); await page.waitForTimeout(800); assert.equal(await page.evaluate(() => (window as never as Hook).v.status.state !== 'error'), true);
      const two = await page.context().newPage(); await two.goto(r.app.url); await two.waitForFunction(() => document.title === 'ready'); await two.evaluate(async () => { const w = window as never as Hook; w.v = await w.jarvisVoice(); await w.v.start(); }); await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => (window as never as Hook).v.status.state), 'off'); assert.equal(await two.evaluate(() => (window as never as Hook).v.status.state), 'waiting');
    }
    assert.deepEqual(r.errors, []);
  } finally { await r.close(); }
});
});
