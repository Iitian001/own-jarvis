/**
 * The whole voice loop in real Chromium with a WAV file as the microphone (a synthetic voice plays the owner). The brain is a stand-in; everything else is real.
 * Needs the model files (JARVIS_MODELS); without them it is skipped unless JARVIS_VOICE_DOWNLOAD=1. VOICE_TIER=full uses the bigger engines.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import * as z from 'zod';
import { defineTool } from '../../shared/index.ts';
import { skip, voiceRig, type Hook } from './rig.ts';

const at = (f: string) => path.join(import.meta.dirname, f), { seconds } = JSON.parse(readFileSync(at('mic.json'), 'utf8')) as { seconds: number };

test('wake word, answer sentence by sentence, interruption, next question', { skip, timeout: 1_200_000 }, async () => {
  const previews: string[] = [], r = await voiceRig(at('mic.wav'), (t) => (/weather/i.test(t) ? 'Of course. It is eleven degrees and overcast in Edinburgh, with a light wind from the west. I would take a coat, sir. Rain is likely after four, and it should clear by the evening. Shall I move your walk to the morning?' : /time/i.test(t) ? 'It is a quarter past three.' : 'You are welcome.'), {},
    (ctx) => ctx.services.provide('fastlane', { preview: (t) => { previews.push(t); }, tryHandle: async () => ({ handled: false }) }));
  const { app, page, errors, asked } = r; try {
    await r.start(); await page.waitForTimeout(seconds * 1000 + 1500); const { ev, caps, peak, status } = await r.read();
    const get = (w: string) => ev.filter((e) => e.what === w), heard = get('heard'), play = get('play');
    const cmd = heard.find((h) => h.data?.action === 'command')!; const before = ev.filter((e) => e.what === 'pause in speech' && e.t <= cmd.t).at(-1)!;
    console.log(JSON.stringify({ pauseToFirstSoundMs: Math.round(play[0]!.t - before.t), pausedMs: get('reply paused')[0]?.data?.afterMs, wake: get('wake').map((w) => w.data?.score), previews, status, peak }));
    assert.equal(heard[0]?.data?.action, 'no-wake', 'small talk is ignored'); assert.equal(heard[0]?.data?.text, undefined, 'and its words are not sent to the page');
    assert.ok(get('wake').length, 'the wake word model fired'); assert.match(asked[0]!, /weather.*Edinburgh/i); assert.match(asked[1]!, /time/i);
    assert.ok(play.filter((p) => p.data!.id === play[0]!.data!.id).length >= 3, 'spoken in pieces'); assert.ok(get('reply paused').length, 'speech over the reply pauses it');
    const cancel = get('cancel')[0]!; assert.equal(cancel.data!.id, play[0]!.data!.id); assert.ok(!play.some((p) => p.data!.id === cancel.data!.id && p.t > cancel.t), 'nothing more of a cancelled reply'); assert.ok(play.some((p) => /quarter past three/.test(p.data!.text!)));
    assert.ok(previews.some((p) => /weather|what/i.test(p)), 'words so far reached the fast lane'); assert.ok(caps.some((c) => c.who === 'owner' && /weather/i.test(c.text)) && caps.some((c) => c.who === 'jarvis' && /coat/.test(c.text)));
    assert.ok(peak.mic > 0.05 && peak.talk > 0.05 && peak.bands > 0.2, 'real levels'); const log = app.db.prepare('select text, heard from speech_log order by ts').all() as { text: string; heard: number }[]; assert.ok(log.some((l) => !l.heard) || log.length > 3); assert.ok(!log.some((l) => /harbour/.test(l.text)));
    assert.deepEqual(errors, []);
    await page.evaluate(() => (window as never as Hook).v.stop()); await page.waitForTimeout(300); assert.equal(await page.evaluate(() => (window as never as Hook).v.status.state), 'off');
  } finally { await r.close(); }
});

for (const allowed of [true, false]) test(`a spoken yes ${allowed ? 'approves a small action once the owner turned that on' : 'approves nothing by default'}`, { skip, timeout: 1_200_000 }, async () => {
  const done: string[] = [], r = await voiceRig(at('yes.wav'), async (t, ctx) => {
    if (!/move/i.test(t)) return 'All right.'; const run = ctx.runs.create({ origin: 'owner', ownerText: t, conversationId: 'c' }), x = await run.exec({ callId: 'call-1', name: 'move_file', input: { to: 'Reports' } }); run.finish('done'); return x.ok ? 'It is moved.' : 'I left it where it is.';
  }, { approveByVoice: allowed }, (ctx) => ctx.tools.register(defineTool({ name: 'move_file', title: 'Move the report?', description: 'x', input: z.object({ to: z.string() }), risk: 2, kind: 'write', reversible: true, flow: {}, preview: (a) => a.to, run: async (a) => { done.push(a.to); return 'moved'; } })));
  try {
    await r.start(); await r.page.waitForTimeout(24_500); const { ev } = await r.read(); const said = ev.filter((e) => e.what === 'play').map((e) => e.data!.text).join(' ');
    assert.match(said, /I need your OK/); assert.deepEqual(done, allowed ? ['Reports'] : []); if (allowed) assert.match(said, /It is moved/); else { assert.match(said, /That one needs a click/); assert.equal(r.app.core.gate.open().length, 1, 'still waiting for a click'); }
    if (allowed) { // mute gives the microphone back; a second tab takes the voice over
      const { page } = r; await page.evaluate(() => (window as never as Hook).v.mute(true)); await page.waitForTimeout(300); assert.deepEqual(await page.evaluate(() => { const v = (window as never as Hook).v; return [v.status.muted, v.level()]; }), [true, 0]);
      await page.evaluate(() => (window as never as Hook).v.mute(false)); await page.waitForTimeout(800); assert.equal(await page.evaluate(() => (window as never as Hook).v.status.state !== 'error'), true);
      const two = await page.context().newPage(); await two.goto(r.app.url); await two.waitForFunction(() => document.title === 'ready'); await two.evaluate(async () => { const w = window as never as Hook; w.v = await w.jarvisVoice(); await w.v.start(); }); await page.waitForTimeout(300);
      assert.equal(await page.evaluate(() => (window as never as Hook).v.status.state), 'off'); assert.equal(await two.evaluate(() => (window as never as Hook).v.status.state), 'waiting');
    }
    assert.deepEqual(r.errors, []);
  } finally { await r.close(); }
});
