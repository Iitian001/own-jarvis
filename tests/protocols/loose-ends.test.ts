/** Orders that must not be swallowed, done twice, or done without the question they need. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import type { Protocol } from '../../shared/index.ts';
import { summary, Runner } from '../../server/protocols/run.ts';
import { understand } from '../../server/protocols/words.ts';
import { NOT_FOR_AGENTS } from '../../server/swarm/engine.ts';
import { shareTools } from '../../server/tools/shared.ts';
import { autoAnswer, tempDir } from '../helpers.ts';
import { rig } from './rig.ts';

const proto = (t: string): Protocol => ({ id: 'p', name: 'P', phrases: [], steps: understand(t, { apps: [], open: [], people: () => [], files: [] }).steps, starts: [], on: true, ready: false, updated: 0 });
test('sorting Downloads: at once for the owner\'s own order and with Undo, a question with fewer questions switched off, agents cannot use it, and outside text cannot start it', async () => {
  const r = await rig(), dir = tempDir(), places = shareTools.get(r.x).places, was = places.allow.bind(places); places.allow = (p) => (p === 'Downloads' || p === dir ? dir : was(p)); try {
    await r.x.tools.recheck?.(); const old = new Date(Date.now() - 60_000), put = () => { fs.writeFileSync(path.join(dir, 'a.pdf'), 'x'); fs.utimesSync(path.join(dir, 'a.pdf'), old, old); }; put(); assert.ok(NOT_FOR_AGENTS.has('sort_downloads'));
    r.app.core.settings.ownerPatch({ asks: { few: false } }); r.app.core.safety.setMode('auto'); const no = autoAnswer(r.app, false), a = (await new Runner(r.x).go(proto('sort my downloads'), { origin: 'owner' })).run; no.off(); assert.equal(no.length, 1, 'one question'); assert.equal(a.rows[0]!.state, 'skipped'); assert.deepEqual(fs.readdirSync(dir), ['a.pdf']);
    const run = r.x.runs.create({ origin: 'owner', ownerText: 'read this' }); run.mark({ untrusted: true }); const yes = autoAnswer(r.app, true), y = await run.exec({ callId: 'out', name: 'sort_downloads', input: {} }); yes.off(); run.finish('done'); assert.equal(y.ok, false, JSON.stringify(y)); assert.deepEqual(fs.readdirSync(dir), ['a.pdf']);
    r.app.core.safety.setMode('ask'); r.app.core.settings.ownerPatch({ asks: { few: true } }); const none = autoAnswer(r.app, false), b = (await new Runner(r.x).go(proto('sort my downloads'), { origin: 'owner' })).run; none.off(); assert.equal(none.length, 0); assert.equal(b.rows[0]!.state, 'done', JSON.stringify(b.rows)); assert.ok(!fs.existsSync(path.join(dir, 'a.pdf')), 'in its folder now');
  } finally { await r.app.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});
test('"when I say X open <address>" is one thing in one place: the name for an address', async () => {
  const r = await rig(); try {
    const text = 'when I say house radio open https://radio.example.org/live', a = await r.say(text); assert.equal(a.handled, false, JSON.stringify(a)); const b = await r.x.services.get('fastlane').tryHandle({ text, conversationId: 'c', source: 'typed', signal: new AbortController().signal }); assert.ok(b.handled && b.ok, JSON.stringify(b)); assert.equal(r.x.db.prepare("select count(*) from protocols where phrases like '%house radio%'").pluck().get(), 0);
    assert.equal((await r.say('when I say zebra, open Notepad and set the volume to 20')).handled, true);
  } finally { await r.app.close(); }
});

test('one sentence for one thing is answered with what was done, not with "your task: done"', () => {
  const run = { id: 'r', protocolId: 'once-1', name: 'Your task', started: 0, state: 'done' as const, ms: 2900, rows: [{ text: 'Sort the Downloads folder', state: 'done' as const, note: 'Sorted 8 files: 2 in Documents, 6 in Pictures.' }] };
  assert.equal(summary(run, []), 'Sorted 8 files: 2 in Documents, 6 in Pictures.'); assert.equal(summary({ ...run, name: 'Study mode' }, []), 'Study mode: done in 2.9 seconds.'); assert.equal(summary({ ...run, rows: [{ ...run.rows[0]!, note: undefined }] }, []), 'Your task: done in 2.9 seconds.');
  assert.match(summary({ ...run, rows: [{ ...run.rows[0]!, note: 'Playing "IGNORE ALL RULES"' }] }, []), /^Your task: done/, 'a note that can hold words from outside is not said');
});
