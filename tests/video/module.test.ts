/** The two tools and the spoken orders in the running app: through the real gate, with real files in a home of the test's own. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import type { ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import tools from '../../server/tools/module.ts';
import { PINNED } from '../../server/video/fetch.ts';
import { videoModule, type Fake } from '../../server/video/module.ts';
import { autoAnswer, testApp } from '../helpers.ts';
import { FakeDesk } from '../screen/fake-desk.ts';
import { counted, need, numbers, program, range } from './helpers.ts';

const home = os.homedir(), films = path.join(home, 'Videos'), made = path.join(films, 'Jarvis'), ends: (() => Promise<void>)[] = []; after(async () => { for (const f of ends) await f(); });
before(async () => { fs.mkdirSync(films, { recursive: true }); if (!program) return; let t = Date.now() / 1000 - 5000; for (const [n, frames] of [['trip one.mp4', 50], ['trip two.mp4', 75], ['Rocket build.mp4', 200]] as const) { fs.copyFileSync(await counted(n, { frames, tones: [[0.5, 1]] }), path.join(films, n)); fs.utimesSync(path.join(films, n), t, t); t += 100; } });
async function rig(fake: Fake = {}) { let ctx!: ModuleContext; const app = await testApp([screenModule({ hands: (c) => { ctx = c; return new FakeDesk(); } }), tools, fastlane, videoModule(fake)]); ends.push(() => app.close()); ctx.db.prepare("insert into conversations(id,title,created,updated) values('c','t',0,0)").run(); const say = (text: string, signal = new AbortController().signal) => ctx.services.get('fastlane').tryHandle({ text, conversationId: 'c', source: 'typed', signal }); return { app, ctx, say }; }
type Block = { type: string; text?: string; mediaType?: string; data?: string }; const text = (r: { content: unknown }): string => (r.content as Block[]).filter((b) => b.type === 'text').map((b) => b.text).join('\n');

test('look, draft, make and undo, without a question', need, async () => {
  const { app, ctx } = await rig(), asked = autoAnswer(app, false), run = ctx.runs.create({ origin: 'owner', conversationId: 'c' }); let n = 0; const go = (name: string, input: unknown) => run.exec({ callId: `v${++n}`, name, input });
  const l = await go('look_at_video', { file: 'latest' }); assert.ok(l.ok, text(l)); assert.match(text(l), /Rocket build\.mp4[\s\S]*Video, 8\.0 s, 480 x 320/); assert.match(text(l), /0:00\.5-0:01\.0/); const pic = (l.content as Block[]).find((b) => b.type === 'image'); assert.equal(pic?.mediaType, 'image/jpeg'); assert.equal(Buffer.from(pic!.data!, 'base64').readUInt16BE(0), 0xffd8);
  const d = await go('make_video', { draft: true, clips: [{ type: 'video', file: 'rocket', from: 1, to: 3 }] }); assert.ok(d.ok, text(d)); assert.match(text(d), /no file is kept/); assert.ok(!fs.existsSync(made));
  const m = await go('make_video', { name: 'First', clips: [{ type: 'video', file: 'Videos/Rocket build.mp4', from: 1, to: 3 }] }); assert.ok(m.ok, text(m)); const f = path.join(made, 'First.mp4'); assert.deepEqual(numbers(f), range(25, 75)); assert.match(text(m), /Saved: .*First\.mp4/); assert.equal(asked.length, 0); if (process.platform === 'linux') { assert.deepEqual(await app.core.runs.undo(`v${n}`), { ok: true }); assert.ok(!fs.existsSync(f), 'in the bin'); }
  for (const [input, why] of [[{ clips: [{ type: 'video', file: '/etc/passwd' }] }, /may not use/], [{ clips: [{ type: 'video', file: '\\\\server\\x.mp4' }] }, /Network|no file/i], [{ clips: [{ type: 'video', file: 'nothing like it' }] }, /find no video called/], [{ clips: [{ type: 'video', file: 'rocket', from: 90 }] }, /only 8\.0 s long/], [{ clips: [], x: 1 }, /./]] as const) { const r = await go('make_video', input); assert.equal(r.ok, false); assert.match(text(r), why); }
  const link = path.join(films, 'link.mp4'); if (process.platform !== 'win32') { fs.symlinkSync('/etc/hostname', link); const r = await go('make_video', { clips: [{ type: 'video', file: 'Videos/link.mp4' }] }); assert.match(text(r), /may not use/); fs.rmSync(link); }
});
test('spoken orders: done without a model, and "it" is the last one', need, async () => {
  fs.rmSync(made, { recursive: true, force: true }); const { app, say } = await rig(), asked = autoAnswer(app, false); const a = await say('Cut the first 2 seconds of my latest video'); assert.ok(a.handled && a.ok, JSON.stringify(a)); assert.match(a.say!, /from "Rocket build\.mp4" is ready.*first 2 seconds are gone.*original is as it was/); const f = fs.readdirSync(made); assert.equal(f.length, 1); assert.deepEqual(numbers(path.join(made, f[0]!)), range(50, 200));
  const b = await say('remove 1 to 2 seconds from it'); assert.ok(b.handled && b.ok, JSON.stringify(b)); assert.equal(fs.readdirSync(made).length, 2, 'nothing was replaced'); const j = await say('cut the first 60 seconds of the rocket build video'); assert.ok(j.handled && !j.ok); assert.match(j.say!, /only 0:08/);
  fs.rmSync(made, { recursive: true, force: true }); const join = await say('Join my last three videos'); assert.ok(join.handled && join.ok, JSON.stringify(join)); assert.deepEqual(numbers(path.join(made, fs.readdirSync(made)[0]!)), [...range(0, 50), ...range(0, 75), ...range(0, 200)]); assert.equal(asked.length, 0);
});
test('ffmpeg is missing: one question with size, publisher and licence, and no means no', async () => {
  let fetched = 0; const { app, ctx, say } = await rig({ program: null, windows: true, fetch: () => { fetched++; throw new Error('The publisher does not offer it any more.'); } }), no = autoAnswer(app, false); fs.writeFileSync(path.join(films, 'z.mp4'), 'x');
  const r = await say('Cut the first 2 seconds of my latest video'); assert.ok(r.handled && !r.ok); assert.match(r.say!, /Without ffmpeg/); assert.equal(no.length, 1); assert.equal(fetched, 0); for (const w of [PINNED.version, '119 MB', PINNED.publisher, PINNED.licence, PINNED.url]) assert.ok(no[0]!.preview.includes(w), w);
  const run = ctx.runs.create({ origin: 'owner', conversationId: 'c' }), t = await run.exec({ callId: 'n', name: 'make_video', input: { clips: [{ type: 'video', file: 'latest' }] } }); assert.equal(t.ok, false); assert.match(text(t), /does not want ffmpeg/); no.off(); const yes = autoAnswer(app, true), k = await say('Cut the first 2 seconds of my latest video'); assert.equal(yes.length, 1); assert.equal(fetched, 1); assert.match((k as { say: string }).say, /does not offer it any more/); fs.rmSync(path.join(films, 'z.mp4'));
});
test('an order for a video waits for the normal end of the sentence', async () => {
  const { ctx } = await rig(); await controlOf(ctx.services)!.start(); const lane = ctx.services.get('fastlane'); assert.equal(lane.whole!('open calculator') !== undefined || lane.whole!('volume up') !== undefined, true, 'the rules are awake');
  for (const s of ['cut the first 5 seconds of my latest video', 'make my latest video square', 'take the pauses out of my last video', 'join my last three videos', 'make it upright', 'compress holiday.mp4', 'mute it', 'add the text Hello at the start of my latest video', 'isko upright kar do']) { assert.equal(ctx.services.get('video').knows(s), true, s); assert.equal(lane.whole!(s), undefined, s); }
});
