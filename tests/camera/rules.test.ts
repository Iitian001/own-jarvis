/** The camera's rules, kept by code: who may look, when it goes on and off, and that no picture stays behind. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import brain from '../../server/brain/module.ts';
import camera from '../../server/camera/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import providers from '../../server/providers/module.ts';
import { writePng } from '../../server/poster/picture.ts';
import { FakeModel } from '../fake-model/server.ts';
import { pairedPage, testApp } from '../helpers.ts';

const ends: (() => unknown)[] = []; after(async () => { for (const f of ends.reverse()) await f(); });
const png = writePng({ w: 64, h: 48, data: new Uint8Array(64 * 48 * 3).map((_, i) => (i * 7919) % 251) }).toString('base64'), jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.from('SECRET-ROOM-PICTURE-'.repeat(12)), Buffer.from([0xff, 0xd9])]).toString('base64');
async function rig(o: { page?: boolean; answers?: boolean } = {}) {
  const fake = await new FakeModel().start(), app = await testApp([providers, brain, fastlane, camera]), own = await pairedPage(app); ends.push(() => app.close(), () => fake.stop());
  const p = await own.api<{ id: string }>('POST', '/api/providers', { label: 'T', kind: 'openai-chat', baseUrl: fake.url, key: 'k', models: { fast: 'fake-fast', smart: 'fake-smart' } }); await own.api('POST', `/api/providers/${p.body.id}/test`);
  const page = o.page === false ? undefined : await own.open(), asked: string[] = [], raw = (m: object): void => { page!.ws.send(JSON.stringify(m)); };
  app.core.bus.on('camera.do', (e) => { asked.push(e.do); if (o.answers === false || !page) return; if (e.do === 'on') raw({ type: 'camera.is', on: true }); else if (e.do === 'look') void own.api('POST', '/api/camera/picture', { id: e.id, jpeg, png, w: 64, h: 48 }); });
  app.ctx.db.prepare("insert into conversations(id,title,created,updated) values('c','t',0,0)").run();
  const words = (text: string): void => { app.ctx.db.prepare("insert into messages(id,conversation_id,role,origin,text,ts) values(?,'c','user','owner',?,?)").run(String(Math.random()), text, Date.now()); };
  const look = async (origin: 'owner' | 'voice' | 'agent' | 'schedule' | 'watcher' | 'proactive') => { app.core.settings.ownerPatch({ background: { enabled: true } }); const run = app.ctx.runs.create({ origin, conversationId: 'c', ownerText: '', title: 't' }), r = await run.exec({ callId: 'l', name: 'look_through_camera', input: {} }); run.finish('done'); return { ok: r.ok, text: JSON.stringify(r.content), labels: run.labels }; };
  const say = (text: string) => app.ctx.services.get('fastlane').tryHandle({ text, conversationId: 'c', source: 'typed', signal: new AbortController().signal }); return { app, own, page: page!, asked, look, say, words, raw, fake, eyes: app.ctx.services.get('camera') };
}

test('the camera is off, and only the owner\'s own words or the button turn it on', async () => {
  const r = await rig(); assert.equal(r.eyes.on, false); r.words('what is the weather'); const no = await r.look('owner'); assert.equal(no.ok, false); assert.match(no.text, /camera is off/); assert.deepEqual(r.asked, [], 'the page was not even asked');
  const on = await r.say('turn on the camera'); assert.ok(on.handled && 'ok' in on && on.ok, JSON.stringify(on)); assert.equal(r.eyes.on, true); const yes = await r.look('owner'); assert.ok(yes.ok, yes.text); assert.ok(yes.labels.private && yes.labels.untrusted, 'a picture of the room is private, and what is written on it is no order');
  const off = await r.say('camera off'); assert.ok(off.handled); assert.equal(r.eyes.on, false); assert.equal((await r.look('owner')).ok, false);
});
test('one look without turning it on, when the words need eyes', async () => { const r = await rig(); r.words('what am I holding'); const y = await r.look('voice'); assert.ok(y.ok, y.text); assert.equal(r.eyes.on, false, 'it does not stay on'); assert.deepEqual(r.asked, ['look']); });
test('agents, schedules, watchers and own ideas of Jarvis never look, also while the camera is on', async () => { const r = await rig(); await r.say('camera on'); r.words('what am I holding'); r.asked.length = 0; for (const o of ['agent', 'schedule', 'watcher', 'proactive'] as const) { const x = await r.look(o); assert.equal(x.ok, false, o); } assert.deepEqual(r.asked, []); });
test('stop everything turns it off and forgets the picture; turning on is refused while stopped', async () => { const r = await rig(); await r.say('camera on'); await r.look('owner'); assert.ok(r.eyes.last); r.app.core.safety.kill('test'); assert.equal(r.eyes.on, false); assert.equal(r.eyes.last, undefined); assert.equal(r.asked.at(-1), 'off'); r.raw({ type: 'camera.is', on: true }); await new Promise((ok) => setTimeout(ok, 80)); assert.equal(r.eyes.on, false); });
test('a picture nobody asked for is not taken, and what is no picture neither', async () => { const r = await rig({ answers: false }); const send = (b: object) => r.own.api('POST', '/api/camera/picture', { id: crypto.randomUUID(), jpeg, png, w: 64, h: 48, ...b }); assert.equal((await send({})).status, 409); assert.equal(r.eyes.last, undefined); r.app.core.bus.on('camera.do', (e) => { void r.own.api('POST', '/api/camera/picture', { id: e.id, jpeg: png, png, w: 64, h: 48 }).then((x) => { assert.equal(x.status, 400); r.raw({ type: 'camera.is', on: false, id: e.id, why: 'Windows does not let Jarvis use the camera.' }); }); }); r.words('what am I holding'); const x = await r.look('owner'); assert.equal(x.ok, false); assert.match(x.text, /Windows does not let/); });
test('without a window there is no camera, and it says so', async () => { const r = await rig({ page: false }); const x = await r.say('camera on'); assert.ok(x.handled && 'say' in x); assert.match(x.say ?? '', /window is not open/i); });
test('a question that needs eyes takes the picture along at once, and no picture is ever written to the disk', async () => {
  const r = await rig(); r.fake.script((s) => ({ text: JSON.stringify(s.body).includes(jpeg.slice(20, 80)) ? 'I see a room.' : 'I see nothing.' })); const id = crypto.randomUUID(); r.page.send({ type: 'chat.send', conversationId: id, text: 'what am I holding' } as never); const end = await r.page.waitFor('turn.end', () => true, 15_000); assert.match(end.text ?? '', /I see a room/);
  r.words('what am I holding'); await r.look('owner'); let n = 0; r.fake.script(() => (n++ ? { text: 'Done.' } : { toolCalls: [{ name: 'look_through_camera', args: {} }] })); r.page.send({ type: 'chat.send', conversationId: id, text: 'look through the camera again' } as never); await r.page.waitFor('turn.end', (e) => e.text === 'Done.', 15_000); await new Promise((ok) => setTimeout(ok, 300));
  const bits = [jpeg.slice(24, 64), png.slice(60, 110), 'SECRET-ROOM-PICTURE'], walk = (d: string): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? walk(path.join(d, f.name)) : f.isFile() ? [path.join(d, f.name)] : [])); for (const f of walk(r.app.dir)) { const b = fs.readFileSync(f); for (const s of bits) assert.ok(!b.includes(s), `the picture is in ${path.basename(f)}`); }
});
