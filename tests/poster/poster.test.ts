import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, mock, test } from 'node:test';
import type { ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import poster, { freeName } from '../../server/poster/module.ts';
import type { Shape } from '../../server/poster/scene.ts';
import { mend, readPng, writePng } from '../../server/poster/picture.ts';
import { design, H, LAYOUTS, MOODS, W, wrap } from '../../server/poster/scene.ts';
import { picture, shapeOf } from '../../server/poster/canvas.ts';
import { hear, ownTitle } from '../../server/poster/words.ts';
import { review } from '../../server/screen/review.ts';
import { nothing, type Easel, type Found, type Step } from '../../server/screen/types.ts';
import { screenModule } from '../../server/screen/module.ts';
import tools from '../../server/tools/module.ts';
import { testApp } from '../helpers.ts';
import { FakePaint } from './fake-paint.ts';

// The pretend Paint writes with letters of its own. Windows has the real Impact and the cloud has not: without this the test measured other letters than were painted, only on Windows.
const readFile = fs.readFileSync; mock.method(fs, 'readFileSync', ((f: Parameters<typeof readFile>[0], ...a: unknown[]) => { if (/impact\.ttf$/i.test(String(f))) throw new Error('no such font here'); return (readFile as (...x: unknown[]) => unknown)(f, ...a); }) as typeof readFile);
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
test('a tower in the strip that is cut off at the right edge is not called wrong', { timeout: 100_000 }, async () => { fs.rmSync(path.join(home, 'Pictures', 'Jarvis Posters'), { recursive: true, force: true }); const { d, say, dir } = await rig(true); fs.mkdirSync(dir, { recursive: true }); for (let i = 0; i < 9; i++) fs.writeFileSync(path.join(dir, `filler ${i}.png`), ''); /* the tenth design has one */ good(d, await say('paint a meteor poster in paint')); });
test('what the painter may touch: tools and its own two files, in its own window', () => {
  const NEW = { path: 'C:\\Program Files\\WindowsApps\\Microsoft.Paint_11\\PaintApp\\mspaint.exe', pkg: 'Microsoft.Paint_8wekyb3d8bbwe' }, easel = { windows: new Set(['5']), save: 'C:\\p\\a.png', open: 'C:\\w\\s.png' }, press: Step = { do: 'press', at: { x: 1, y: 1 } };
  const v = (s: Step, o: Partial<Found>, e: Easel | undefined = easel): string => review(s, { ...nothing('desktop', 'mspaint.exe', 'a - Paint'), role: 'button', opaque: false, id: '1', program: NEW, ticket: { windowId: '5' }, ...o }, { ownerText: '', by: 'model', ownPort: 1, ...(e ? { easel: e } : {}) }).level, save = { name: 'Save', class: '#32770', title: 'Save As' };
  assert.equal(v(press, { name: 'Open', class: '#32770', title: 'Open', saveAs: 'C:\\w\\s.png' }), 'go'); assert.equal(v(press, { ...save, saveAs: 'C:\\p\\a.png' }), 'go'); assert.equal(v(press, { name: 'Open', role: 'splitbutton', class: '#32770', title: 'Open', saveAs: 'C:\\w\\s.png' }), 'go'); assert.equal(v(press, { name: 'Open', role: 'splitbutton', class: '#32770', title: 'Open', saveAs: 'C:\\w\\other.png' }), 'ask'); for (const name of ['Colour picker', 'Colour 2: White', 'Color 2: White', 'Solid colour']) assert.equal(v(press, { name }), 'go', name); assert.equal(v(press, { name: 'Shape fill' }), 'go'); assert.equal(v({ do: 'keys', chord: 'ctrl+s' }, { role: 'group' }), 'go'); for (const title of ['holiday.png - Paint', 'album - Paint', 'Untitled - Paint']) assert.notEqual(v({ do: 'keys', chord: 'ctrl+s' }, { role: 'group', title }), 'go', `Ctrl+S over ${title}`); assert.equal(v({ do: 'keys', chord: 'ctrl+s' }, { role: 'group', title: '*a.png - Paint' }), 'go');
  const field = { name: 'File name:', role: 'edit', editable: true, class: '#32770', title: 'Save As' }, type = (text: string): Step => ({ do: 'type', text }), num: Easel = { ...easel, save: 'C:\\p\\Day 4111 1111 (2).png' }; assert.equal(v(type(num.save), field, num), 'go'); assert.equal(v(type('C:\\p\\Day 4111 1111 (3).png'), field, num), 'ask'); assert.equal(v(type(num.save), { ...field, title: 'Open' }, num), 'ask');
  // Being the painter opens no other door: there the answer is the same as for anybody.
  const same = (s: Step, o: Partial<Found>): void => { assert.equal(v(s, o), v(s, o, undefined), JSON.stringify([s, o.name])); }; same(press, { ...save, saveAs: 'C:\\p\\holiday.png' }); same(press, save); same(press, { name: 'Yes', class: '#32770', title: 'Confirm Save As' }); same({ do: 'keys', chord: 'delete' }, { role: 'group' });
  assert.equal(v(press, { name: 'Open', class: '#32770', title: 'Open', saveAs: 'C:\\w\\other.png' }), 'ask'); assert.equal(v(press, { name: 'Yes', class: '#32770', title: 'Confirm Save As' }), 'ask'); assert.equal(v({ do: 'keys', chord: 'ctrl+s' }, { role: 'group', ticket: { windowId: '6' } }), 'ask', 'the picture of the owner');
  // Paint's own window for a colour or the size tells nobody what is in it: only while the painter has it open, only in its own window, only a code or a number.
  const none = { role: 'none', name: '', opaque: true }, dark: Easel = { ...easel, blind: true }; assert.equal(v(press, none, dark), 'go'); assert.equal(v(type('#C9A26B'), none, dark), 'go'); assert.equal(v(type('1240'), none, dark), 'go'); assert.equal(v({ do: 'keys', chord: 'enter' }, none, dark), 'go'); assert.notEqual(v({ do: 'keys', chord: 'delete' }, none, dark), 'go'); assert.notEqual(v({ do: 'keys', chord: 'enter' }, { name: 'Yes', class: '#32770', title: 'Confirm Save As' }, dark), 'go'); assert.notEqual(v(press, none), 'go'); assert.notEqual(v(type('#C9A26B'), none), 'go'); for (const t of ['hello', '#C9A26', '12345', 'ctrl 900']) assert.notEqual(v(type(t), none, dark), 'go', t);
  assert.notEqual(v(press, { ...none, ticket: { windowId: '6' } }, dark), 'go', 'not in another window'); assert.notEqual(v(press, { name: 'Yes', class: '#32770', title: 'Confirm Save As' }, dark), 'go'); assert.notEqual(v(press, { ...none, program: { path: 'C:\\x\\mspaint.exe', pkg: '' } }, dark), 'go');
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

test('a free picture: curves, lines and ovals become corners that Paint can take', () => {
  const far = (p: number[][]): number => Math.min(...p.map((a, i) => { const b = p[(i + 1) % p.length]!; return Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!); }));
  const face = shapeOf({ what: 'face', kind: 'form', colour: '#D9B27C', soft: true, points: [450, 200, 560, 330, 520, 480, 450, 540, 380, 480, 340, 330] }); assert.ok(typeof face !== 'string' && face.k === 'poly'); assert.ok(face.p.length > 8 && face.p.length < 40, String(face.p.length)); assert.ok(far(face.p) >= 13.9);
  const hair = shapeOf({ what: 'hair', kind: 'line', colour: '#201510', soft: true, width: 30, end: 4, points: [400, 200, 330, 330, 340, 500, 300, 640] }); assert.ok(typeof hair !== 'string' && hair.k === 'poly' && hair.p.length >= 6 && far(hair.p) >= 13.9);
  assert.match(String(shapeOf({ what: 'dot', kind: 'form', colour: '#000000', points: [10, 10, 12, 10, 12, 12] })), /too small/); assert.match(String(shapeOf({ what: 'eye', kind: 'oval', colour: '#000000' })), /"at" is missing/); assert.match(String(shapeOf({ what: 'x', kind: 'line', colour: '#000000', points: [1, 2, 30] })), /y is missing/);
  const edge = shapeOf({ what: 'cloud', kind: 'oval', colour: '#ffffff', at: [-100, 100, 300, 200] }); assert.ok(typeof edge !== 'string' && edge.k === 'poly' && edge.p.every(([x]) => x >= 0));
  assert.throws(() => picture(Array.from({ length: 60 }, (_, i) => ({ what: 'c', kind: 'box' as const, colour: `#0000${(i + 16).toString(16)}`, at: [0, i * 10, 50, 10] }))), /too many/);
});
test('the chat model paints a picture of its own, looks at it, and paints over it in the same window', { timeout: 240_000 }, async () => {
  const { d, x } = await rig(false), dir = path.join(home, 'Pictures', 'Jarvis'); d.british = true; const go = async (input: unknown) => { const run = x.runs.create({ origin: 'owner', conversationId: 'c', ownerText: 'paint a sunset at the sea', title: 't' }), r = await run.exec({ callId: 'p1', name: 'paint_picture', input }); run.finish('done'); return r; };
  const at = (px: ReturnType<typeof readPng>, a: number, b: number): string => `#${[0, 1, 2].map((i) => px.data[(b * px.w + a) * 3 + i]!.toString(16).padStart(2, '0')).join('')}`;
  const a = await go({ name: 'Sea', start: 'new', strokes: [{ what: 'sky', kind: 'box', colour: '#F2A65A', at: [0, 0, 900, 700] }, { what: 'sea', kind: 'box', colour: '#1F4E79', at: [0, 700, 900, 500] }, { what: 'sun', kind: 'oval', colour: '#FFE08A', at: [350, 420, 200, 200] }] });
  assert.match(JSON.stringify(a).slice(0, 900), /Painted and saved: .*Sea\.png \(3 strokes\)/); assert.match(JSON.stringify(a), /image\/png/); const file = path.join(dir, 'Sea.png'); let px = readPng(fs.readFileSync(file)); assert.deepEqual([px.w, px.h], [W - 4, H]); assert.deepEqual([at(px, 40, 40), at(px, 40, 900), at(px, 450, 520)], ['#f2a65a', '#1f4e79', '#ffe08a']);
  const wins = d.wins.length, b = await go({ name: 'Sea', start: 'go on', strokes: [{ what: 'boat', kind: 'form', colour: '#3B2314', points: [300, 800, 600, 800, 540, 880, 360, 880] }] }); assert.match(JSON.stringify(b).slice(0, 900), /Sea\.png \(1 strokes\)/); assert.equal(d.wins.length, wins, 'no second Paint');
  px = readPng(fs.readFileSync(file)); assert.deepEqual([px.w, px.h], [W - 4, H]); assert.deepEqual([at(px, 40, 40), at(px, 450, 520), at(px, 450, 840)], ['#f2a65a', '#ffe08a', '#3b2314']); assert.deepEqual(d.spoiled, []); assert.deepEqual(d.asks, []); assert.deepEqual(d.loaded, [], 'nothing is loaded: an empty sheet, and it goes on where it stands'); assert.deepEqual(fs.readdirSync(dir), ['Sea.png']);
});
test('Paint puts a "#" of its own before the code of a colour: it is typed again, and the picture is finished', { timeout: 120_000 }, async () => {
  const { d, x } = await rig(false), act = d.do.bind(d); let bad = 3, seen = 0; d.do = async (steps, m) => { const s = steps[0]!, t = String(s.text ?? ''); if (s.do !== 'type' || !/^#[\dA-F]{6}$/i.test(t) || bad-- <= 0) return act(steps, m); seen++; await act([{ ...s, text: `#${t}`.slice(0, 7) }], m); return { fail: { err: 'value_differs' } }; };
  const run = x.runs.create({ origin: 'owner', conversationId: 'c', ownerText: 'paint a night', title: 't' }), r = await run.exec({ callId: 'p1', name: 'paint_picture', input: { name: 'Night', start: 'new', strokes: [{ what: 'sky', kind: 'box', colour: '#0A0A0A', at: [0, 0, 900, 1200] }, { what: 'moon', kind: 'oval', colour: '#FFE08A', at: [350, 420, 200, 200] }] } }); run.finish('done');
  assert.match(JSON.stringify(r).slice(0, 900), /Painted and saved: .*Night\.png \(2 strokes\)/); assert.ok(seen > 1, String(seen)); const px = readPng(fs.readFileSync(path.join(home, 'Pictures', 'Jarvis', 'Night.png'))), at = (a: number, b: number): number[] => [...px.data.subarray((b * px.w + a) * 3, (b * px.w + a) * 3 + 3)]; assert.deepEqual([at(40, 40), at(450, 520)], [[10, 10, 10], [255, 224, 138]]); assert.deepEqual(d.asks, []);
});
test('a form that fills a corner of the sheet, or touches the middle of a side, is painted whole', { timeout: 120_000 }, async () => {
  const { d, x } = await rig(false), run = x.runs.create({ origin: 'owner', conversationId: 'c', ownerText: 'paint a wall', title: 't' }), r = await run.exec({ callId: 'p1', name: 'paint_picture', input: { name: 'Wall', start: 'new', strokes: [{ what: 'ground', kind: 'box', colour: '#0A0A0A', at: [0, 0, 900, 1200] }, { what: 'light', kind: 'form', colour: '#C8C8D0', points: [0, 0, 600, 0, 300, 200, 0, 500] }, { what: 'floor', kind: 'form', colour: '#B05030', points: [450, 1200, 900, 1200, 900, 700] }] } }); run.finish('done');
  assert.match(JSON.stringify(r).slice(0, 900), /Wall\.png \(3 strokes\)/); const px = readPng(fs.readFileSync(path.join(home, 'Pictures', 'Jarvis', 'Wall.png'))), at = (a: number, b: number): string => `#${[0, 1, 2].map((i) => px.data[(b * px.w + a) * 3 + i]!.toString(16).padStart(2, '0')).join('')}`;
  assert.equal(at(40, 40), '#c8c8d0', 'close to the corner of the sheet'); assert.equal(at(250, 60), '#c8c8d0'); assert.equal(at(850, 1150), '#b05030'); assert.equal(at(500, 500), '#0a0a0a'); assert.deepEqual(d.spoiled, []); assert.deepEqual(d.asks, []);
});
test('a colour that comes again is dipped from its pot, not mixed anew, and no pot stays in the picture', { timeout: 120_000 }, async () => {
  const two = ['#A03050', '#30A050'], strokes = Array.from({ length: 8 }, (_, i) => ({ what: `ring ${i}`, kind: 'box', colour: two[i % 2]!, at: [50 + i * 40, 50 + i * 40, 800 - i * 80, 1000 - i * 80] }));
  const { d, x } = await rig(false), run = x.runs.create({ origin: 'owner', conversationId: 'c', ownerText: 'paint rings', title: 't' }), r = await run.exec({ callId: 'p1', name: 'paint_picture', input: { name: 'Rings', start: 'new', strokes } }); run.finish('done');
  assert.match(JSON.stringify(r).slice(0, 900), /Rings\.png \(8 strokes\)/); const px = readPng(fs.readFileSync(path.join(home, 'Pictures', 'Jarvis', 'Rings.png'))), at = (a: number, b: number): string => `#${[0, 1, 2].map((i) => px.data[(b * px.w + a) * 3 + i]!.toString(16).padStart(2, '0')).join('')}`;
  assert.deepEqual(Array.from({ length: 8 }, (_, i) => at(70 + i * 40, 70 + i * 40)), Array.from({ length: 8 }, (_, i) => two[i % 2]!.toLowerCase())); assert.equal(px.h, H, 'the strip with the pots is cut off'); assert.equal(d.mixes, 3, 'one to try the colours, then each colour once'); assert.deepEqual(d.spoiled, []); assert.deepEqual(d.asks, []);
});
test('the owner opens a photo in the window Jarvis painted in: it is never painted over or saved, and "go on" takes a window of its own', { timeout: 240_000 }, async () => {
  const { d, x } = await rig(false), dir = path.join(home, 'Pictures', 'Jarvis'), go = async (input: unknown) => { const run = x.runs.create({ origin: 'owner', conversationId: 'c', ownerText: 'paint a castle', title: 't' }), r = await run.exec({ callId: 'p1', name: 'paint_picture', input }); run.finish('done'); return JSON.stringify(r).slice(0, 900); };
  assert.match(await go({ name: 'Castle', start: 'new', strokes: [{ what: 'sky', kind: 'box', colour: '#88AACC', at: [0, 0, 900, 1200] }] }), /Castle\.png \(1 strokes\)/); const photo = path.join(dir, 'holiday.png'), first = d.wins.length; fs.copyFileSync(path.join(dir, 'Castle.png'), photo); const was = fs.readFileSync(photo), win = d.wins.find((w) => /^Castle\.png - Paint/.test(w.title))!;
  win.title = 'holiday.png - Paint'; (d as unknown as { file: string }).file = photo; const r = await go({ name: 'Castle', start: 'go on', strokes: [{ what: 'door', kind: 'box', colour: '#3B2314', at: [300, 800, 200, 300] }] });
  assert.ok(fs.readFileSync(photo).equals(was), 'the photo is as it was'); assert.equal(win.title, 'holiday.png - Paint'); assert.equal(d.wins.length, first + 1, 'a window of its own'); assert.match(r, /Castle\.png \(1 strokes\)/);
});

test('only what is wrong is painted again, and what lies on top of it', () => {
  const at = (x: number, y: number, w = 60, h = 60): Shape => ({ k: 'rect', c: '#123456', at: [x, y, w, h] }), far = Array.from({ length: 200 }, (_, i) => at((i % 20) * 70, 300 + Math.floor(i / 20) * 70)), sheet = 1400 * 1200;
  const l: Shape[] = [at(0, 0), at(200, 0), at(30, 30), at(80, 80), at(400, 0), ...far]; assert.deepEqual(mend(l, [{ i: 0, area: 900 }], sheet), [0, 2, 3], 'the one on it, and the one on that');
  assert.deepEqual(mend(l, [{ i: 4, area: 900 }, { i: 1, area: 900 }], sheet), [1, 4]); assert.deepEqual(mend(l, [], sheet), []);
  const under: Shape[] = [at(0, 0, 1400, 1200), ...l]; assert.deepEqual(mend(under, [{ i: 0, area: 900 }, { i: 5, area: 900 }], sheet), [5], 'a little wrong under everything: left as it is'); assert.equal(mend(under, [{ i: 0, area: sheet * 0.5 }], sheet).length, under.length, 'very wrong: all of it');
});
