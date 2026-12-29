/** What a hand sign may do, kept by the server: harmless things only, never an answer to a question, nothing while Jarvis works except "hold still". */
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import camera from '../../server/camera/module.ts';
import { cameraOrder, handOrder } from '../../server/camera/words.ts';
import fastlane from '../../server/fastlane/module.ts';
import overlay from '../../server/overlay/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import { pairedPage, testApp } from '../helpers.ts';
import { FakeDesk } from '../screen/fake-desk.ts';

const ends: (() => unknown)[] = []; after(async () => { for (const f of ends.reverse()) await f(); }); const nap = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
async function rig(front: [string, string] = ['POWERPNT.EXE', 'Talk.pptx - PowerPoint']) {
  const desk = new FakeDesk(); desk.screen = [1920, 1080]; desk.win(...front); const app = await testApp([overlay, camera, fastlane, screenModule({ hands: () => desk })]), own = await pairedPage(app), page = await own.open(); ends.push(() => app.close());
  const raw = (m: object): void => { page.ws.send(JSON.stringify(m)); }, signs: { text: string; ok: boolean }[] = []; app.core.bus.on('camera.sign', (e) => { signs.push(e); });
  let hands = false; app.core.bus.on('camera.do', (e) => { if (e.do === 'hands') { hands = true; raw({ type: 'camera.is', on: true, hands }); } if (e.do === 'on') raw({ type: 'camera.is', on: true, hands }); if (e.do === 'no-hands') { hands = false; raw({ type: 'camera.is', on: true }); } });
  await nap(80); const did = (): string[] => desk.log.filter((l) => /^(?:key|wheel|media|arrange|window)/.test(l)), made = async (sign: string, dy?: number, ms = 250): Promise<void> => { raw({ type: 'camera.made', sign, ...(dy ? { dy } : {}) }); await nap(ms); }, say = (text: string) => app.ctx.services.get('fastlane').tryHandle({ text, conversationId: 'c', source: 'voice', signal: new AbortController().signal });
  return { app, own, desk, raw, did, made, say, signs, eyes: app.ctx.services.get('camera'), state: async () => (await own.api<{ on: boolean; hands?: boolean; desk?: boolean }>('GET', '/api/camera')).body, c: controlOf(app.ctx.services)! };
}
test('the words', () => {
  for (const t of ['turn on hand control', 'hand control on', 'hand gestures on', 'start gesture control', 'watch my hands', 'control the laptop with my hands', 'control it with my hand', 'haath se control karo', 'enable hand signs']) assert.equal(handOrder(t), 'on', t);
  for (const t of ['turn off hand control', 'hand control off', 'stop watching my hands', 'gesture control band karo', 'stop hand signs']) assert.equal(handOrder(t), 'off', t);
  for (const t of ['hands on', 'hand off', 'my hands', 'on the other hand', 'what is in my hand', 'open the hand document', 'search for hand control', 'turn on the camera', 'hand me the file']) assert.equal(handOrder(t), undefined, t); assert.equal(cameraOrder('hand control on'), undefined);
});
test('each sign does its one harmless thing', async () => {
  const r = await rig(); const on = await r.say('turn on hand control'); assert.ok(on.handled && on.ok, JSON.stringify(on)); assert.equal((await r.state()).hands, true);
  await r.made('next'); await r.made('back'); await r.made('stop'); await r.made('left', undefined, 600); assert.deepEqual(r.did().filter((l) => /^(?:key|media)/.test(l)), ['key right', 'key left', 'media toggle']); assert.deepEqual(r.desk.wins[0]!.rect?.[2], 960); await r.made('scroll', 200); await r.made('scroll', -300, 700); assert.equal(r.did().filter((l) => /^wheel/.test(l)).length, 2); assert.ok(r.signs.every((s) => s.ok), JSON.stringify(r.signs)); assert.equal(r.app.core.gate.pending, 0);
});
test('in a music player next and back change the song', async () => { const r = await rig(['Spotify.exe', 'Spotify Premium']); await r.say('hand control on'); await nap(150); await r.c.desktop.windows(); r.desk.emit('front', {}); await nap(200); await r.made('next'); await r.made('back'); assert.deepEqual(r.did().filter((l) => /^(?:key|media)/.test(l)), ['media next', 'media prev']); });
test('without hand signs, after "off", while stopped and with made-up signs nothing happens', async () => {
  const r = await rig(); await r.made('next'); await r.say('camera on'); await r.made('next'); assert.deepEqual(r.did(), []); await r.say('hand control on'); await r.made('yes'); await r.made('approve'); await r.made('enter'); await r.made('scroll', 99999); assert.deepEqual(r.did(), []);
  await r.say('hand control off'); await nap(80); assert.equal(r.eyes.on, true, 'the camera itself stays'); await r.made('next'); await r.say('hand control on'); r.app.core.safety.kill('test'); await r.made('next'); await r.made('stop'); assert.deepEqual(r.did(), []); assert.equal(r.eyes.on, false);
});
test('while a question is open no sign counts, and none answers it', async () => {
  const r = await rig(); await r.say('hand control on'); const ctl = new AbortController(); let ran = false; const asked = r.app.core.gate.execute({ tool: 't', args: {}, risk: 3, kind: 'send', reversible: false, preview: 'Send it' }, { runId: 'x', origin: 'owner', labels: { private: false, untrusted: false, urls: [], sites: [] }, signal: ctl.signal }, async () => { ran = true; }).catch(() => {});
  await nap(100); assert.equal(r.app.core.gate.pending, 1); for (const s of ['stop', 'next', 'back', 'left', 'full', 'down', 'scroll']) await r.made(s, s === 'scroll' ? 200 : undefined, 60); assert.equal(r.app.core.gate.pending, 1); assert.equal(ran, false); assert.deepEqual(r.did(), []); ctl.abort(); await asked;
});
test('while Jarvis works on the screen a raised hand makes it hold still, and nothing else counts', async () => {
  const r = await rig(); await r.say('hand control on'); const run = r.app.ctx.runs.create({ origin: 'owner', ownerText: 'work', title: 'work' }); let end!: () => void; const job = r.c.use(run, 'work', run.signal, () => new Promise<void>((ok) => { end = ok; })); await nap(80);
  await r.made('next'); await r.made('scroll', 300); assert.deepEqual(r.did(), []); await r.made('stop'); assert.equal(r.c.heldByOwner, true); assert.deepEqual(r.did(), [], 'the music is left alone'); await r.made('stop'); assert.equal(r.c.heldByOwner, true, 'a hand never makes it go on'); end(); await job; run.finish('done');
});
test('a sign that could not be done at once is forgotten', async () => { const r = await rig(); await r.say('hand control on'); r.desk.locked = true; await r.made('next', undefined, 1600); r.desk.locked = false; await nap(500); assert.deepEqual(r.did(), []); assert.equal(r.signs.at(-1)?.ok, false); });
test('behind other programs the camera may stay on only while the display on top of Windows shows its sign', async () => {
  const r = await rig(); await r.say('hand control on'); assert.ok(!(await r.state()).desk); const top = await r.own.open(); top.ws.send(JSON.stringify({ type: 'overlay.here' })); const status = (o: object) => { top.ws.send(JSON.stringify({ type: 'overlay.status', keys: '', why: '', bar: true, glass: true, ...o })); return nap(80); };
  await status({}); assert.ok(!(await r.state()).desk, 'an older jarvis.exe cannot show it'); await status({ eyes: true }); assert.equal((await r.state()).desk, true); assert.equal((await r.state()).hands, true); r.app.core.settings.ownerPatch({ overlay: { glass: false } }); await nap(50); assert.ok(!(await r.state()).desk, 'the display was switched off'); r.app.core.settings.ownerPatch({ overlay: { glass: true } }); await nap(50); assert.equal((await r.state()).desk, true); top.ws.close(); await nap(100); assert.ok(!(await r.state()).desk, 'the display is gone');
});
