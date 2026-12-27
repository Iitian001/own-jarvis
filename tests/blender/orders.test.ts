/** Orders for Blender: only Blender's own window gets them, every key belongs to the order, the picture has to say that a step worked, and whatever loses something asks first. */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Line } from '../../server/blender/lines.ts';
import type { Move } from '../../server/blender/moves.ts';
import { ours } from '../../server/blender/rule.ts';
import { drive, GRAVE, type Order } from '../../server/blender/seat.ts';
import type { ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import { nothing, type Who } from '../../server/screen/types.ts';
import { autoAnswer, testApp } from '../helpers.ts';
import { ALL } from './samples.ts';
import { PretendBlender } from './pretend-blender.ts';

type Rig = { d: PretendBlender; few(on: boolean): void; asked: { title: string; preview: string }[]; documents: string; /** may it begin before the pause at the end? */ early(s: string): unknown; say(s: string): Promise<{ ok: boolean; say: string }>; order(o: Order, by?: Who['by'], origin?: string): Promise<string> };
async function on(yes: Parameters<typeof autoAnswer>[1], f: (r: Rig) => Promise<void>, d = new PretendBlender()): Promise<void> {
  const documents = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-blend-')); let ctx!: ModuleContext; const app = await testApp([screenModule({ hands: (c) => { ctx = c; return d; } }), fastlane]), asks = autoAnswer(app, yes);
  try {
    const c = controlOf(ctx.services)!; await c.start(); await c.desktop.apps(); c.clip = { read: async () => (d.paper === 'PICTURE' ? undefined : d.paper), write: async (t) => { d.paper = t; } }; c.documents = async () => documents; ctx.db.prepare("insert into conversations(id,title,created,updated) values('c1','t',0,0)").run();
    await f({ d, documents, few: (v) => { app.core.settings.ownerPatch({ asks: { few: v } }); }, get asked() { return asks as unknown as Rig['asked']; },
      early: (t) => ctx.services.get('fastlane').whole?.(t),
      say: async (text) => { const r = await ctx.services.get('fastlane').tryHandle({ text, conversationId: 'c1', source: 'typed', signal: new AbortController().signal }); return { ok: r.handled && !!r.ok, say: r.handled ? r.say ?? '' : 'not understood' }; },
      order: async (o, by = 'owner', origin = 'owner') => { const run = ctx.runs.create({ origin } as never); return c.blend(o, { run, signal: new AbortController().signal, by, ownerText: 'x' } as never); } });
  } finally { await app.close(); fs.rmSync(documents, { recursive: true, force: true }); }
}
const up: Order = { title: 'move it up 2', done: 'Moved up by 2.', moves: [{ do: 'tool', key: 'g', then: ['z', '2', 'enter'], say: 'move it up 2', path: ['Object', 'Transform', 'Move'] }] };

test('the plain orders work with the keys alone, and no question with the setting for fewer questions', async () => {
  await on(false, async ({ d, say, asked, few }) => { d.paper = 'PICTURE';
    few(true); let r = await say('add a cube'); assert.ok(r.ok, r.say); assert.equal(d.things.length, 2); assert.deepEqual(d.did, ['Add Mesh Cube']);
    r = await say('move it up 2'); assert.ok(r.ok, r.say); assert.deepEqual(d.things[1]!.at, [0, 0, 2]); r = await say('make it twice as big'); assert.ok(r.ok, r.say); assert.equal(d.things[1]!.size, 2); r = await say('make it smooth'); assert.ok(r.ok, r.say); assert.equal(d.things[1]!.smooth, true);
    r = await say('ek gola banao aur isko daaye 3 le jao'); assert.ok(r.ok, r.say); assert.deepEqual(d.things[2], { kind: 'UV Sphere', at: [3, 0, 0], size: 1 }); assert.equal(asked.length, 0);
  });
});
test('without that setting: one question for the whole order, in plain words with the keys under it; no means no key at all', async () => {
  await on(true, async ({ d, say, asked, few }) => { d.paper = 'PICTURE'; few(false); const r = await say('add a ball and move it up 2'); assert.ok(r.ok, r.say); assert.equal(asked.length, 1); assert.match(asked[0]!.preview, /add a ball, move it up 2/i); assert.match(asked[0]!.preview, /f3/); assert.match(asked[0]!.preview, /z 2 enter/); assert.deepEqual(d.things[1]!.at, [0, 0, 2]); });
  await on(false, async ({ d, say, few }) => { d.paper = 'PICTURE'; few(false); assert.ok(!(await say('add a ball')).ok); assert.deepEqual(d.keys, []); assert.equal(d.things.length, 1); });
});
test('deleting asks always, and also with fewer questions; no: it stays', async () => {
  await on(false, async ({ d, say, asked, few }) => { d.paper = 'PICTURE'; few(true); assert.ok(!(await say('delete it')).ok); assert.equal(asked.length, 1); assert.equal(d.things.length, 1); assert.deepEqual(d.keys, []); });
  await on(true, async ({ d, say, asked, few }) => { d.paper = 'PICTURE'; few(true); const r = await say('delete it'); assert.ok(r.ok, r.say); assert.equal(asked.length, 1); assert.equal(d.things.length, 0); });
  await on(true, async ({ d, say, few }) => { d.paper = 'PICTURE'; few(true); await say('add a ball and delete it'); assert.equal(d.did.filter((x) => x === 'Object Delete').length, 1); });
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
  await on(true, async ({ d, say }) => { d.paper = 'PICTURE'; d.before = (k, n) => { if (k === 'g' && n) { d.win('notepad.exe', 'Untitled - Notepad'); } }; const r = await say('move it up 2'); assert.ok(!r.ok); assert.match(r.say, /Another window/); assert.deepEqual(d.things[0]!.at, [0, 0, 0]); assert.ok(!d.keys.includes('enter')); });
});
test('the owner’s mouse, Esc twice and Stop end it in the middle, and the half-done move is not finished', async () => {
  await on(true, async ({ d, say }) => { d.paper = 'PICTURE'; d.before = (k) => { if (k === 'z') d.touch(); }; assert.ok(!(await say('move it up 2')).ok); assert.deepEqual(d.things[0]!.at, [0, 0, 0]); });
  await on(true, async ({ d, say }) => { d.paper = 'PICTURE'; d.before = (k) => { if (k === 'z') d.escEsc(); }; assert.ok(!(await say('move it up 2')).ok); assert.deepEqual(d.things[0]!.at, [0, 0, 0]); });
});
test('Enter only on the entry that was meant; a name that is longer is another one', async () => {
  await on(true, async ({ d, say }) => { d.paper = 'PICTURE'; d.lies = () => 'Object Delete'; const r = await say('add a cube'); assert.ok(!r.ok); assert.deepEqual(d.did, []); assert.ok(!d.keys.includes('enter')); });
  await on(true, async ({ d, say }) => { d.paper = 'PICTURE'; d.lies = (t) => t + ' Global'; assert.ok(!(await say('add a cube')).ok); assert.deepEqual(d.did, []); });
});
test('numbers go out only when the tool has begun; and what the picture does not show is not claimed', async () => {
  await on(true, async ({ d, say }) => { d.paper = 'PICTURE'; d.deaf = true; d.lies = () => 'Nothing'; const r = await say('move it up 2'); assert.ok(!r.ok); assert.ok(!d.keys.includes('2'), d.keys.join(' ')); assert.ok(!d.did.includes('asked to delete')); });
  await on(true, async ({ d, say }) => { d.paper = 'PICTURE'; d.deaf = true; const r = await say('move it up 2'); assert.ok(r.ok, r.say); assert.deepEqual(d.things[0]!.at, [0, 0, 2], 'by its name in the search'); });
  await on(true, async ({ d, say }) => { d.paper = 'PICTURE'; d.dead = true; const r = await say('add a cube'); assert.ok(!r.ok); assert.match(r.say, /nothing in its picture changed/); });
});
test('a key that is not on the list of the order is never pressed, and a list is used once', async () => {
  assert.equal(typeof drive, 'function'); await on(true, async ({ d, order, few }) => { few(true); await order(up); assert.deepEqual(d.things[0]!.at, [0, 0, 2]); assert.equal(d.keys.filter((k) => k === 'enter').length, 1); });
});
const line = (l: Line, hand?: Move[]): Order => ({ title: 'a line', done: 'Done.', moves: [{ do: 'line', line: l, ...(hand ? { hand } : {}) }] }), dye = line({ t: 'colour', colour: 'red' }), bad = { t: 'colour', colour: "red');import os#" } as Line;
test('a line in Blender’s console: our own text, checked by Blender’s answer, the clipboard and the timeline come back', async () => {
  await on(false, async ({ d, order, asked, few }) => { few(true); d.paper = 'what the owner copied'; assert.equal(await order(dye), 'Done.'); assert.equal(asked.length, 0); assert.equal(d.ran.length, 1); assert.match(d.ran[0]!, /^_h=lambda s:/); assert.equal(d.paper, 'what the owner copied'); assert.deepEqual(d.things[0]!.colour, ['0.7454', '0.0052', '0.0052']); assert.equal(d.keys.at(-1), 'shift+f12', 'the timeline is back');
    const n = d.keys.length; await order(dye); assert.deepEqual(d.keys.slice(n), ['shift+f4', 'shift+enter', 'ctrl+v', 'enter', 'shift+f12'], 'the second time the head of the console is known'); });
  await on(false, async ({ d, order, few }) => { few(true); d.mute = true; d.paper = 'mine'; await assert.rejects(order(dye), /did not answer/); assert.equal(d.paper, 'mine'); });
  await on(false, async ({ d, order, few }) => { few(true); d.before = (k) => { if (k === 'ctrl+v') d.touch(); }; d.paper = 'mine'; await assert.rejects(order(dye)); assert.equal(d.paper, 'mine', 'the owner came in the middle'); });
});
test('another window comes in front in the middle of a line: nothing is pasted there', async () => {
  await on(false, async ({ d, order, few }) => { few(true); d.paper = 'mine'; d.before = (k) => { if (k === 'shift+f4') d.win('notepad.exe', 'Untitled - Notepad'); }; await assert.rejects(order(dye), /Another window|did not/); assert.ok(!d.keys.includes('ctrl+v')); assert.deepEqual(d.ran, []); assert.equal(d.paper, 'mine'); });
});
test('moving and sizing go by hand; with "quickly" as a line, proved by numbers; what a line cannot do goes on by hand', async () => {
  await on(false, async ({ d, say, few }) => { few(true); let r = await say('move it up 2'); assert.ok(r.ok, r.say); assert.deepEqual(d.things[0]!.at, [0, 0, 2]); assert.equal(d.ran.length, 0, 'no console'); assert.ok(d.keys.includes('g')); });
  await on(false, async ({ d, say, few }) => { few(true); let r = await say('quickly move it up 2'); assert.ok(r.ok, r.say); r = await say('quickly make it twice as big'); assert.ok(r.ok, r.say); assert.deepEqual([d.things[0]!.at, d.things[0]!.size, d.ran.length], [[0, 0, 2], 2, 2]); assert.ok(!d.keys.includes('g')); });
  await on(false, async ({ d, say, few }) => { few(true); d.hangs = true; const r = await say('quickly move it up 2'); assert.ok(r.ok, r.say); assert.deepEqual(d.things[0]!.at, [0, 0, 2]); assert.ok(d.keys.includes('g'), 'by hand'); });
});
test('a new thing with its colour is one line, and all of it is checked', async () => {
  await on(false, async ({ d, say, asked, few }) => { few(true); const r = await say('add a big red ball'); assert.ok(r.ok, r.say); assert.equal(d.ran.length, 1); assert.deepEqual(d.things.at(-1), { kind: 'Sphere', at: [0, 0, 0], size: 2, smooth: true, colour: ['0.7454', '0.0052', '0.0052'] }); assert.equal(asked.length, 0); });
  await on(false, async ({ d, say, few }) => { few(true); d.dead = true; const r = await say('add a red ball'); assert.ok(!r.ok, 'Blender answered, but nothing was added'); });
});
test('nothing is pasted unless Blender itself has shown that the console is open', async () => {
  await on(false, async ({ d, order, few }) => { few(true); d.stuckKey = 'shift+f4'; await assert.rejects(order(dye), /Clear Line/); assert.deepEqual(d.ran, []); assert.ok(!d.keys.includes('ctrl+v')); });
  await on(false, async ({ d, order, few }) => { few(true); await order(dye); d.stuckKey = 'shift+f4'; const n = d.ran.length, k = d.keys.length; await assert.rejects(order(dye)); assert.equal(d.ran.length, n, 'also when it was open once before'); assert.ok(!d.keys.slice(k).includes('ctrl+v')); });
});
test('a picture or files on the clipboard: the way with the hand if there is one, else it says so; the clipboard is not touched', async () => {
  await on(false, async ({ d, order, few }) => { few(true); d.paper = 'PICTURE'; await assert.rejects(order(dye), /clipboard/); assert.deepEqual(d.keys, []); assert.equal(await order(line({ t: 'smooth', on: true }, [{ do: 'menu', path: ['Object', 'Shade Smooth'], see: 'name' }])), 'Done.'); assert.equal(d.things[0]!.smooth, true); assert.deepEqual(d.ran, []); assert.equal(d.paper, 'PICTURE'); });
});
test('which orders with lines ask: never the owner’s own with fewer questions; all others, and everything that is not surely ours', async () => {
  let why = ''; const look = async (o: Order, few: boolean, who: { by?: Who['by']; origin?: string } = {}): Promise<{ asked: number; ran: number }> => { let r = { asked: 0, ran: 0 }; await on(false, async (x) => { x.few(few); await x.order(o, who.by, who.origin).catch((e: Error) => { why = e.message; }); r = { asked: x.asked.length, ran: x.d.ran.length }; }); return r; };
  await on(false, async (x) => { x.few(true); for (const l of ALL) await x.order(line(l)).catch(() => {}); assert.equal(x.asked.length, 0); assert.ok(x.d.ran.length >= ALL.length); });
  for (const l of ALL) assert.ok(ours(line(l), 'owner'), l.t); assert.deepEqual(await look(dye, false), { asked: 1, ran: 0 }, 'without the setting'); assert.deepEqual(await look(dye, true, { origin: 'schedule' }), { asked: 0, ran: 0 }, 'a schedule'); assert.match(why, /Background work is off/, 'refused before any question');
  await on(true, async ({ d, order, few }) => { few(true); await assert.rejects(order(dye, 'model'), /Only you/); assert.deepEqual(d.ran, []); });
  assert.equal(ours(line(bad), 'owner'), false); assert.equal(ours(dye, 'model'), false); assert.equal(ours({ ...dye, ask: { kind: 'delete', why: 'x' } }, 'owner'), false);
  for (const o of [line(bad), { ...dye, moves: [...dye.moves, ...line(bad).moves] }, { ...dye, moves: [...dye.moves, { do: 'menu', path: ['File', 'Quit'] } as Move] }, { ...dye, ask: { kind: 'delete' as const, why: 'x' } }]) assert.deepEqual(await look(o, true), { asked: 1, ran: 0 }, JSON.stringify(o));
  await on(true, async ({ d, order }) => { await assert.rejects(order(line(bad))); assert.deepEqual(d.ran, [], 'also a yes does not make it one of ours'); });
});
test('saving a new file: no question, the file is really there, and the clipboard comes back', async () => {
  await on(false, async ({ d, say, asked, few, documents }) => { few(true); d.paper = 'mine'; const r = await say('save it as rocket'); assert.ok(r.ok, r.say); assert.match(r.say, /Saved as rocket in Documents/); assert.ok(fs.existsSync(path.join(documents, 'rocket.blend'))); assert.equal(asked.length, 0); assert.equal(d.paper, 'mine'); assert.ok(!d.keys.includes('f3') || !d.did.includes('File Save As...')); assert.equal(d.keys.at(-1), 'shift+f12', 'no console in the file'); });
  await on(false, async ({ d, say, few, documents }) => { few(true); d.liar = true; const r = await say('save it as rocket'); assert.ok(!r.ok); assert.match(r.say, /do not find the new file/); assert.deepEqual(fs.readdirSync(documents), []); });
  await on(false, async ({ d, order, few, documents }) => { few(true); await assert.rejects(order(line({ t: 'save', folder: documents, name: 'x.blend', over: false })), /only saved by its name/); assert.deepEqual(d.ran, [], 'nobody hands in a folder of their own'); });
});
test('a file with that name is there: a question of its own, about deleting; no: it stays as it was', async () => {
  for (const yes of [false, true]) await on(yes, async ({ d, say, asked, few, documents }) => { few(true); const f = path.join(documents, 'rocket.blend'); fs.writeFileSync(f, 'old'); const r = await say('save it as rocket'); assert.equal(r.ok, yes, r.say); assert.equal(asked.length, 1); assert.match(asked[0]!.preview, /already a file called "rocket.blend".*will be lost/); assert.equal(fs.readFileSync(f, 'utf8') === 'old', !yes); assert.equal(d.ran.length > 0, yes); });
  assert.equal(ours(line({ t: 'save', folder: '/x', name: 'a.blend', over: true }), 'owner'), false);
});
test('"it plays" is said only when Blender’s frames really run', async () => {
  await on(false, async ({ d, say, few }) => { few(true); let r = await say('play it'); assert.ok(r.ok, r.say); assert.equal(d.runs, true); assert.ok(!d.keys.includes('esc') || d.ran.length === 1); r = await say('stop the animation'); assert.ok(r.ok, r.say); assert.equal(d.runs, false); });
  await on(false, async ({ d, say, few }) => { few(true); d.frozen = true; const r = await say('play it'); assert.ok(!r.ok); assert.match(r.say, /nothing moves/); });
});
void nothing;
test('an order in Blender waits for the normal end of the sentence: "move it up 2" can still become "move it up 2 and colour it red"', async () => {
  await on(false, async ({ early, say, few }) => { few(true); assert.ok((await say('move it up 1')).ok); for (const t of ['move it up 2', 'build a rocket', 'delete the cube', 'colour it red', 'quickly add a ball', 'add a cube and move it up 2']) assert.equal(early(t), undefined, t); });
});
