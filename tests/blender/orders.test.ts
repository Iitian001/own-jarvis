/** Orders for Blender: only Blender's own window gets them, every key belongs to the order, the picture has to say that a step worked, and whatever loses something asks first. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { drive, GRAVE, type Order } from '../../server/blender/seat.ts';
import type { ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import { nothing, type Who } from '../../server/screen/types.ts';
import { autoAnswer, testApp } from '../helpers.ts';
import { PretendBlender } from './pretend-blender.ts';

type Rig = { d: PretendBlender; few(on: boolean): void; asked: { title: string; preview: string }[]; say(s: string): Promise<{ ok: boolean; say: string }>; order(o: Order, by?: Who['by']): Promise<string> };
async function on(yes: Parameters<typeof autoAnswer>[1], f: (r: Rig) => Promise<void>, d = new PretendBlender()): Promise<void> {
  let ctx!: ModuleContext; const app = await testApp([screenModule({ hands: (c) => { ctx = c; return d; } }), fastlane]), asks = autoAnswer(app, yes);
  try {
    const c = controlOf(ctx.services)!; await c.start(); await c.desktop.apps(); c.clip = { read: async () => (d.paper === 'PICTURE' ? undefined : d.paper), write: async (t) => { d.paper = t; } }; ctx.db.prepare("insert into conversations(id,title,created,updated) values('c1','t',0,0)").run();
    await f({ d, few: (v) => { app.core.settings.ownerPatch({ asks: { few: v } }); }, get asked() { return asks as unknown as Rig['asked']; },
      say: async (text) => { const r = await ctx.services.get('fastlane').tryHandle({ text, conversationId: 'c1', source: 'typed', signal: new AbortController().signal }); return { ok: r.handled && !!r.ok, say: r.handled ? r.say ?? '' : 'not understood' }; },
      order: async (o, by = 'owner') => { const run = ctx.runs.create({ origin: 'owner', labels: [] } as never); return c.blend(o, { run, signal: new AbortController().signal, by, ownerText: 'x' } as never); } });
  } finally { await app.close(); }
}
const up: Order = { title: 'move it up 2', done: 'Moved up by 2.', moves: [{ do: 'tool', key: 'g', then: ['z', '2', 'enter'], say: 'move it up 2', path: ['Object', 'Transform', 'Move'] }] };

test('the plain orders work with the keys alone, and no question with the setting for fewer questions', async () => {
  await on(false, async ({ d, say, asked, few }) => {
    few(true); let r = await say('add a cube'); assert.ok(r.ok, r.say); assert.equal(d.things.length, 2); assert.deepEqual(d.did, ['Add Mesh Cube']);
    r = await say('move it up 2'); assert.ok(r.ok, r.say); assert.deepEqual(d.things[1]!.at, [0, 0, 2]); r = await say('make it twice as big'); assert.ok(r.ok, r.say); assert.equal(d.things[1]!.size, 2); r = await say('make it smooth'); assert.ok(r.ok, r.say); assert.equal(d.things[1]!.smooth, true);
    r = await say('ek gola banao aur isko daaye 3 le jao'); assert.ok(r.ok, r.say); assert.deepEqual(d.things[2], { kind: 'UV Sphere', at: [3, 0, 0], size: 1 }); assert.deepEqual(asked, []);
  });
});
test('without that setting: one question for the whole order, in plain words with the keys under it; no means no key at all', async () => {
  await on(true, async ({ d, say, asked, few }) => { few(false); const r = await say('add a ball and move it up 2'); assert.ok(r.ok, r.say); assert.equal(asked.length, 1); assert.match(asked[0]!.preview, /add a ball, move it up 2/i); assert.match(asked[0]!.preview, /f3/); assert.match(asked[0]!.preview, /z 2 enter/); assert.deepEqual(d.things[1]!.at, [0, 0, 2]); });
  await on(false, async ({ d, say, few }) => { few(false); assert.ok(!(await say('add a ball')).ok); assert.deepEqual(d.keys, []); assert.equal(d.things.length, 1); });
});
test('deleting asks always, and also with fewer questions; no: it stays', async () => {
  await on(false, async ({ d, say, asked, few }) => { few(true); assert.ok(!(await say('delete it')).ok); assert.equal(asked.length, 1); assert.equal(d.things.length, 1); assert.deepEqual(d.keys, []); });
  await on(true, async ({ d, say, asked, few }) => { few(true); const r = await say('delete it'); assert.ok(r.ok, r.say); assert.equal(asked.length, 1); assert.equal(d.things.length, 0); });
  await on(true, async ({ d, say, few }) => { few(true); await say('add a ball and delete it'); assert.equal(d.did.filter((x) => x === 'Object Delete').length, 1); });
});
test('an entry that loses something is never free, whoever writes the order', async () => {
  for (const path of [['Object', 'Delete'], ['File', 'Quit'], ['File', 'New', 'General'], ['File', 'Open...'], ['Text', 'Run Script'], ['File', 'Defaults', 'Load Factory Settings']]) assert.match(path.join(' '), GRAVE);
  await on(false, async ({ d, order, asked, few }) => { few(true); await assert.rejects(order({ title: 'tidy', done: 'x', moves: [{ do: 'menu', path: ['File', 'Quit'] }] })); assert.equal(asked.length, 1); assert.deepEqual(d.keys, []); });
});
test('only the owner’s own sentence can start it, never the model or a page', async () => {
  await on(true, async ({ d, order }) => { await assert.rejects(order(up, 'model'), /Only you/); assert.deepEqual(d.keys, []); });
});
test('another program gets nothing: one that only calls itself Blender, or one that comes in front', async () => {
  await on(true, async ({ d, say }) => { assert.ok(!(await say('add a cube')).ok); assert.deepEqual(d.keys, []); }, new PretendBlender('(Unsaved) - Blender 5.0', 'C:\\Users\\x\\Downloads\\other.exe'));
  await on(true, async ({ d, say }) => { d.before = (k, n) => { if (k === 'g' && n) { d.win('notepad.exe', 'Untitled - Notepad'); } }; const r = await say('move it up 2'); assert.ok(!r.ok); assert.match(r.say, /Another window/); assert.deepEqual(d.things[0]!.at, [0, 0, 0]); assert.ok(!d.keys.includes('enter')); });
});
test('the owner’s mouse, Esc twice and Stop end it in the middle, and the half-done move is not finished', async () => {
  await on(true, async ({ d, say }) => { d.before = (k) => { if (k === 'z') d.touch(); }; assert.ok(!(await say('move it up 2')).ok); assert.deepEqual(d.things[0]!.at, [0, 0, 0]); });
  await on(true, async ({ d, say }) => { d.before = (k) => { if (k === 'z') d.escEsc(); }; assert.ok(!(await say('move it up 2')).ok); assert.deepEqual(d.things[0]!.at, [0, 0, 0]); });
});
test('Enter only on the entry that was meant; a name that is longer is another one', async () => {
  await on(true, async ({ d, say }) => { d.lies = () => 'Object Delete'; const r = await say('add a cube'); assert.ok(!r.ok); assert.deepEqual(d.did, []); assert.ok(!d.keys.includes('enter')); });
  await on(true, async ({ d, say }) => { d.lies = (t) => t + ' Global'; assert.ok(!(await say('add a cube')).ok); assert.deepEqual(d.did, []); });
});
test('numbers go out only when the tool has begun; and what the picture does not show is not claimed', async () => {
  await on(true, async ({ d, say }) => { d.deaf = true; d.lies = () => 'Nothing'; const r = await say('move it up 2'); assert.ok(!r.ok); assert.ok(!d.keys.includes('2'), d.keys.join(' ')); assert.ok(!d.did.includes('asked to delete')); });
  await on(true, async ({ d, say }) => { d.deaf = true; const r = await say('move it up 2'); assert.ok(r.ok, r.say); assert.deepEqual(d.things[0]!.at, [0, 0, 2], 'by its name in the search'); });
  await on(true, async ({ d, say }) => { d.dead = true; const r = await say('add a cube'); assert.ok(!r.ok); assert.match(r.say, /nothing in its picture changed/); });
});
test('a key that is not on the list of the order is never pressed, and a list is used once', async () => {
  assert.equal(typeof drive, 'function'); await on(true, async ({ d, order, few }) => { few(true); await order(up); assert.deepEqual(d.things[0]!.at, [0, 0, 2]); assert.equal(d.keys.filter((k) => k === 'enter').length, 1); });
});
const dye: Order = { title: 'colour it red', done: 'It is red now.', moves: [{ do: 'line', line: { t: 'colour', colour: 'red' } }] };
test('a line in Blender’s console: only our own text, always asked for as long as the gate has no rule for it, checked by Blender’s answer, and the clipboard comes back', async () => {
  await on(true, async ({ d, order, asked, few }) => { few(true); d.paper = 'what the owner copied'; assert.equal(await order(dye), 'It is red now.'); assert.equal(asked.length, 1); assert.equal(d.ran.length, 1); assert.match(d.ran[0]!, /^_n=lambda m:/); assert.equal(d.paper, 'what the owner copied'); assert.deepEqual(d.things[0]!.colour, ['0.7454', '0.0052', '0.0052']); assert.equal(d.keys.at(-1), 'shift+f12', 'the timeline is back'); });
  await on(false, async ({ d, order, few }) => { few(true); await assert.rejects(order(dye)); assert.deepEqual(d.ran, []); assert.deepEqual(d.keys, []); });
  await on(true, async ({ d, order }) => { d.mute = true; d.paper = 'mine'; await assert.rejects(order(dye), /did not answer/); assert.equal(d.paper, 'mine'); });
  await on(true, async ({ d, order }) => { d.paper = 'PICTURE'; await assert.rejects(order(dye), /clipboard/); assert.deepEqual(d.ran, []); assert.equal(d.paper, 'PICTURE'); });
  await on(true, async ({ d, order }) => { d.before = (k) => { if (k === 'ctrl+v') d.touch(); }; d.paper = 'mine'; await assert.rejects(order(dye)); assert.deepEqual(d.ran, []); assert.equal(d.paper, 'mine'); });
  await on(true, async ({ d, order }) => { await assert.rejects(order({ ...dye, moves: [{ do: 'line', line: { t: 'colour', colour: "red');import os#" } }] })); assert.deepEqual(d.ran, []); });
});
void nothing;
