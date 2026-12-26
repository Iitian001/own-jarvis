import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import type { ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import poster, { freeName } from '../../server/poster/module.ts';
import { readPng, writePng } from '../../server/poster/picture.ts';
import { design, H, LAYOUTS, MOODS, W, wrap } from '../../server/poster/scene.ts';
import { hear, ownTitle } from '../../server/poster/words.ts';
import { review } from '../../server/screen/review.ts';
import { nothing, type Easel, type Found, type Step } from '../../server/screen/types.ts';
import { screenModule } from '../../server/screen/module.ts';
import tools from '../../server/tools/module.ts';
import { testApp } from '../helpers.ts';
import { FakePaint } from './fake-paint.ts';

const ends: (() => unknown)[] = []; after(async () => { for (const f of ends) await f(); });
const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'poster-home-'))), was = [process.env.HOME, process.env.USERPROFILE]; process.env.HOME = process.env.USERPROFILE = home; /* Windows takes the home from USERPROFILE: with HOME alone the posters of this test went into the owner's real Pictures */ ends.push(() => { [process.env.HOME, process.env.USERPROFILE] = was; fs.rmSync(home, { recursive: true, force: true }); });
async function rig(old: boolean) {
  const stop = new AbortController(), d = new FakePaint(old); let x!: ModuleContext; const app = await testApp([screenModule({ hands: (c) => { x = c; return d; } }), tools, fastlane, poster]); ends.push(() => app.close());
  x.bus.on('approval.request', (e) => { d.asks.push(e.approval.preview); stop.abort(); }); x.db.prepare("insert into conversations(id,title,created,updated) values('c','t',0,0)").run();
  const say = async (text: string): Promise<{ ok: boolean; say: string }> => { const r = await x.services.get('fastlane').tryHandle({ text, conversationId: 'c', source: 'typed', signal: stop.signal }); assert.ok(r.handled, 'not understood'); return r as { ok: boolean; say: string }; }; return { d, x, app, say, stop, dir: path.join(home, 'Pictures', 'Jarvis Posters') };
}
const keep = (name: string, f: string): void => { if (process.env.POSTER_OUT) fs.copyFileSync(f, path.join(process.env.POSTER_OUT, `${name}.png`)); };

test('sentences', () => {
  assert.deepEqual(hear('Make a poster in Paint: THE LAST SUNRISE'), { count: 1, title: 'THE LAST SUNRISE', layout: 'sunrise' }); assert.equal(hear('make a doomsday poster in paint')?.count, 1); assert.equal(hear('make 3 doomsday posters in paint')?.count, 3); assert.equal(hear('paint mein do doomsday poster banao')?.count, 2);
  assert.deepEqual(hear('jarvis, open paint and make a doomsday poster'), { count: 1 }); assert.deepEqual(hear('use Paint to make 2 posters: THE END'), { count: 2, title: 'THE END' }); assert.equal(hear('paint kholo aur ek doomsday poster banao')?.count, 1); assert.deepEqual(hear('make two posters in paint, one meteor and one storm')?.layouts, ['meteor', 'storm']); assert.equal(hear('Create few posters in Paint related to doomsday')?.count, 3);
  const p = hear('make a poster in paint from my picture burning sky with the title NO TOMORROW'); assert.equal(p?.title, 'NO TOMORROW'); assert.equal(p?.picture, 'burning sky');
  for (const s of ['make a birthday poster in paint', "don't make a poster in paint", 'how do I make a poster in paint', 'make a poster in paint and send it to Ravi', 'open paint', 'make a poster', 'make a poster in paint with the words KEEP CALM and send it to mom', 'open paint and make a poster and send it to Ravi']) assert.equal(hear(s), undefined, s);
});
test('every layout in every mood fits on the sheet', () => {
  for (const layout of LAYOUTS) for (const mood of MOODS) for (const seed of [1, 7, 30]) { const p = design({ title: 'THE DAY THE SUN WENT OUT', second: 'Look up one last time', layout, mood, seed }, (s) => s.length * 0.62); assert.ok(new Set([...p.shapes, ...p.lines].map((s) => s.c)).size * 24 + 20 < W, 'room for all paint pots'); for (const l of p.lines) assert.ok(l.y > 0 && l.y + l.cap < H && l.text.length * 0.62 * l.cap <= l.max + 1, `${layout} ${l.text}`); }
  assert.deepEqual(wrap('THE LAST SUNRISE'), ['THE LAST', 'SUNRISE']);
});
test('names of files never replace one', () => { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'poster-')); ends.push(() => { fs.rmSync(d, { recursive: true }); }); assert.equal(path.basename(freeName(d, 'A: B/C?')), 'A B c.png'); fs.writeFileSync(path.join(d, 'No Tomorrow.png'), ''); assert.equal(path.basename(freeName(d, 'NO TOMORROW')), 'No Tomorrow (2).png'); assert.equal(path.basename(freeName(d, 'con')), 'Poster Con.png'); const p = { w: 3, h: 2, data: new Uint8Array(18).map((_, i) => i * 9) }; assert.deepEqual(readPng(writePng(p)), p); });

const good = (d: FakePaint, r: { ok: boolean; say: string }): void => { assert.ok(r.ok, JSON.stringify([r, d.asks, d.spoiled]) + d.log.slice(-15).join('\n')); assert.deepEqual(d.spoiled, []); assert.deepEqual(d.asks, []); assert.doesNotMatch(r.say, /different|not exactly|still under/); };
for (const old of [false, true]) test(`paints a whole poster in the ${old ? 'older' : 'new'} Paint without a question`, { timeout: 240_000 }, async () => {
  const { d, say, dir } = await rig(old), title = old ? 'Storm Without End' : 'The Last Sunrise'; const mine = d.win('mspaint.exe', 'holiday.png - Paint', [], { class: 'MSPaintApp' }); // a picture the owner has open
  const r = await say(`Make a poster in Paint: ${title.toUpperCase()}`); good(d, r); assert.ok(r.say.includes(`painted in Paint: ${title}.png`), r.say);
  const f = path.join(dir, `${title}.png`), p = readPng(fs.readFileSync(f)); assert.equal(p.w, W - 4); assert.equal(p.h, H); assert.ok(d.wins.includes(mine)); assert.equal(mine.title, 'holiday.png - Paint'); keep(old ? 'old' : 'new', f);
});
test('the owner touches the mouse, a shape gets lost, and Paint takes no typed size: still the whole poster', { timeout: 240_000 }, async () => {
  const { d, say, dir } = await rig(false); d.moveOwnerAt = 90; d.lose = 9; d.typedSizes = false; const r = await say('paint a meteor poster in paint with the title NO TOMORROW'); assert.ok(d.owner > 0); assert.equal(d.lose, 0); assert.doesNotMatch(r.say, /different/, 'the lost shape was painted again'); assert.deepEqual(d.spoiled, []); assert.ok(r.ok, r.say); assert.match(r.say, /only smaller letters/, 'the list of sizes ends at 72, and that is said'); assert.doesNotMatch(r.say, /not exactly/, 'smaller, but still in the middle'); keep('hard', path.join(dir, 'No Tomorrow.png'));
});
for (const [name, room, scale, shown] of [['a small screen', [1366, 720], 1, 1], ['a screen at 150%', [1920, 1008], 1.5, 1], ['a screen at 125% that shows the sheet larger', [1920, 1020], 1.25, 1.25]] as const) test(`paints a whole poster on ${name}`, { timeout: 240_000 }, async () => {
  const { d, say, dir } = await rig(false); d.room = [...room]; d.scale = scale; d.shown = shown; const r = await say(`make a poster in paint: Small ${room[0]} ${scale}`); good(d, r); keep(`screen-${room[0]}-${scale}`, path.join(dir, fs.readdirSync(dir).find((f) => f.startsWith(`Small ${room[0]} ${String(scale)[0]}`))!));
});
test('a long Hindi title, and a title without spaces', { timeout: 240_000 }, async () => { const { d, say, dir } = await rig(false); good(d, await say('make a poster in paint: आख़िरी सूरज की आख़िरी रोशनी और उसके बाद का सन्नाटा')); assert.ok(fs.readdirSync(dir).some((f) => f.normalize('NFC').startsWith('आख'.normalize('NFC')))); const r = await say(`make a poster in paint: ${'W'.repeat(58)}`); assert.ok(r.ok, r.say); assert.deepEqual(d.spoiled, []); });
test('several posters of one scene have different titles', () => { for (const l of LAYOUTS) assert.equal(new Set([0, 1, 2].map((n) => ownTitle(l, n).title)).size, 3); });
test('Esc twice ends it, and it says so', { timeout: 60_000 }, async () => { const { d, say } = await rig(true); setTimeout(() => { d.escEsc(); }, 4000); const r = await say('make a doomsday poster in paint'); assert.equal(r.ok, false); assert.match(r.say, /not finished|topped/); const n = d.log.length; await new Promise((x) => setTimeout(x, 500)); assert.equal(d.log.length, n); });
test('two posters in a row', { timeout: 240_000 }, async () => { const { d, say, dir } = await rig(true); const r = await say('make 2 doomsday posters in paint'); good(d, r); assert.match(r.say, /2 posters are ready/); const all = fs.readdirSync(dir); assert.ok(all.length >= 2); all.forEach((f, i) => keep(`all-${i}`, path.join(dir, f))); });
test('what the painter may touch: tools and its own two files, in its own window', () => {
  const NEW = { path: 'C:\\Program Files\\WindowsApps\\Microsoft.Paint_11\\PaintApp\\mspaint.exe', pkg: 'Microsoft.Paint_8wekyb3d8bbwe' }, easel = { windows: new Set(['5']), save: 'C:\\p\\a.png', open: 'C:\\w\\s.png' }, press: Step = { do: 'press', at: { x: 1, y: 1 } };
  const v = (s: Step, o: Partial<Found>, e: Easel | undefined = easel): string => review(s, { ...nothing('desktop', 'mspaint.exe', 'a - Paint'), role: 'button', opaque: false, id: '1', program: NEW, ticket: { windowId: '5' }, ...o }, { ownerText: '', by: 'model', ownPort: 1, ...(e ? { easel: e } : {}) }).level, save = { name: 'Save', class: '#32770', title: 'Save As' };
  assert.equal(v(press, { name: 'Open', class: '#32770', title: 'Open', saveAs: 'C:\\w\\s.png' }), 'go'); assert.equal(v(press, { ...save, saveAs: 'C:\\p\\a.png' }), 'go'); assert.equal(v(press, { name: 'Shape fill' }), 'go'); assert.equal(v({ do: 'keys', chord: 'ctrl+s' }, { role: 'group' }), 'go');
  const field = { name: 'File name:', role: 'edit', editable: true, class: '#32770', title: 'Save As' }, type = (text: string): Step => ({ do: 'type', text }), num: Easel = { ...easel, save: 'C:\\p\\Day 4111 1111 (2).png' }; assert.equal(v(type(num.save), field, num), 'go'); assert.equal(v(type('C:\\p\\Day 4111 1111 (3).png'), field, num), 'ask'); assert.equal(v(type(num.save), { ...field, title: 'Open' }, num), 'ask');
  // Being the painter opens no other door: there the answer is the same as for anybody.
  const same = (s: Step, o: Partial<Found>): void => { assert.equal(v(s, o), v(s, o, undefined), JSON.stringify([s, o.name])); }; same(press, { ...save, saveAs: 'C:\\p\\holiday.png' }); same(press, save); same(press, { name: 'Yes', class: '#32770', title: 'Confirm Save As' }); same({ do: 'keys', chord: 'delete' }, { role: 'group' });
  assert.equal(v(press, { name: 'Open', class: '#32770', title: 'Open', saveAs: 'C:\\w\\other.png' }), 'ask'); assert.equal(v(press, { name: 'Yes', class: '#32770', title: 'Confirm Save As' }), 'ask'); assert.equal(v({ do: 'keys', chord: 'ctrl+s' }, { role: 'group', ticket: { windowId: '6' } }), 'ask', 'the picture of the owner');
  assert.equal(v(press, { name: 'Open', class: '#32770', title: 'Open', saveAs: 'C:\\w\\s.png', program: { path: 'C:\\x\\mspaint.exe', pkg: '' } }), 'ask', 'another program with that name');
});
test('the chat model has the same as a tool', { timeout: 240_000 }, async () => {
  const { d, x, dir } = await rig(false); const run = x.runs.create({ origin: 'owner', conversationId: 'c', ownerText: 'a poster about frozen towers please', title: 't' });
  const r = await run.exec({ callId: 'p1', name: 'paint_poster', input: { title: 'Frozen Towers', second: 'Bring a coat', layout: 'eclipse', mood: 'ice', picture: 'nothing like this' } }); run.finish('done'); const said = JSON.stringify(r);
  assert.deepEqual(d.asks, []); assert.deepEqual(d.spoiled, []); assert.match(said, /Your poster is ready/); assert.match(said, /found no picture called/); keep('tool', path.join(dir, 'Frozen Towers.png')); assert.ok(fs.existsSync(path.join(dir, 'Frozen Towers.png')));
});

test('nothing is read, copied or made before the gate allowed the poster', async () => {
  const { x, say } = await rig(false) as never as { x: { gate: { execute: unknown }; config: { dataDir: string } }; say(t: string): Promise<{ ok: boolean }> };
  const gate = x.gate as { execute(a: { tool: string }, ...o: unknown[]): Promise<unknown> }, real = gate.execute.bind(gate); let before: boolean | undefined; const work = path.join(x.config.dataDir, 'posters'); gate.execute = async (a, ...o) => { if (a.tool === 'poster') { before = fs.existsSync(work); throw new Error('no'); } return real(a, ...o); };
  fs.mkdirSync(path.join(home, 'Pictures'), { recursive: true }); fs.writeFileSync(path.join(home, 'Pictures', 'mine.png'), 'x'); await say('make a poster in paint from my picture with the title NO TOMORROW'); assert.equal(before, false); assert.equal(fs.existsSync(work), false);
});
