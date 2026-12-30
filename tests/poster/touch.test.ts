/** The small strokes at the end: they bring a painting nearer to its photo, Paint can take them, and "touch it up" goes on in the same picture. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import type { ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { Painter } from '../../server/poster/paint.ts';
import poster from '../../server/poster/module.ts';
import { missing, readPng, writePng, type Pixels } from '../../server/poster/picture.ts';
import { render, resized, touches } from '../../server/poster/touch.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import tools from '../../server/tools/module.ts';
import { closeup, crew, readBeside } from '../../server/poster/trace-work.ts';
import { testApp } from '../helpers.ts';
import type { Shape } from '../../server/poster/scene.ts';
import { FakePaint } from './fake-paint.ts';

const ends: (() => unknown)[] = []; after(async () => { for (const f of ends) await f(); });
const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'touch-home-'))), was = [process.env.HOME, process.env.USERPROFILE]; process.env.HOME = process.env.USERPROFILE = home; ends.push(() => { [process.env.HOME, process.env.USERPROFILE] = was; fs.rmSync(home, { recursive: true, force: true }); });
/** A made-up face before a wall, with small things in it: pupils, brows, a mouth. */
function face(w: number, h: number): Pixels {
  const p: Pixels = { w, h, data: new Uint8Array(w * h * 3) }; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = x / w, v = y / h, e = Math.min(Math.hypot((u - .4) * 3, (v - .42) * 4), Math.hypot((u - .6) * 3, (v - .42) * 4)), l = 1 - Math.abs(u - .42) * .9; let c = [225, 222, 215]; if (Math.hypot((u - .5) / .26, (v - .48) / .3) < 1) c = [215 * l, 170 * l, 148 * l]; if (v < .3 && Math.hypot((u - .5) / .29, (v - .4) / .28) < 1) c = [40, 32, 34]; if (e < .13) c = [245, 243, 240]; if (e < .06) c = [35, 25, 22]; if (Math.abs(v - .35 - Math.abs(Math.abs(u - .5) - .1) * .3) < .007 && Math.abs(Math.abs(u - .5) - .1) < .06) c = [50, 36, 32]; if (Math.hypot((u - .5) / .09, (v - .63) / .018) < 1) c = [150, 60, 62]; if (v > .8 && Math.abs(u - .5) < v - .55) c = [90, 30, 40]; p.data.set(c, (y * w + x) * 3); } return p;
}
const off = (a: Pixels, b: Pixels, [x0, y0, x1, y1]: number[]): number => { let s = 0, n = 0; for (let y = Math.floor(y0! * a.h); y < y1! * a.h; y++) for (let x = Math.floor(x0! * a.w); x < x1! * a.w; x++) for (let c = 0; c < 3; c++) { s += Math.abs(a.data[(y * a.w + x) * 3 + c]! - b.data[(y * a.w + x) * 3 + c]!); n++; } return s / n; }, FACE = [.22, .16, .78, .8] as [number, number, number, number];

test('small strokes bring the face nearer to its photo, and Paint can take each of them', () => {
  const like = resized(face(300, 400), 896, 1200), now = render([{ c: '#e1ded7', k: 'rect', at: [0, 0, 896, 1200] }, { c: '#c49a86', k: 'oval', at: [215, 220, 466, 716] }], 896, 1200), t = touches({ like, now, most: 260, colours: 12, have: ['#e1ded7', '#c49a86'], care: [FACE] });
  assert.ok(t.length > 100 && t.length <= 260, String(t.length)); assert.ok(new Set(t.map((s) => s.c)).size <= 14); const a = off(like, now, FACE), b = off(like, render(t, 896, 1200, 1, now), FACE); assert.ok(b < a * .3, `${a.toFixed(1)} before, ${b.toFixed(1)} after`);
  for (const s of t) if (s.k === 'poly') { assert.ok(s.p.length >= 4 && s.p.length <= 6); for (const [i, p] of s.p.entries()) { const q = s.p[(i + 1) % s.p.length]!; assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) >= 13, JSON.stringify(s.p)); assert.ok(p[0] > 0 && p[1] > 0 && p[0] < 896 && p[1] < 1200); } } else assert.ok(s.at[2] >= 4 && s.at[3] >= 4 && s.at[0] >= 0 && s.at[1] >= 0 && s.at[0] + s.at[2] <= 896 && s.at[1] + s.at[3] <= 1200, JSON.stringify(s.at));
  assert.deepEqual(touches({ like, now, most: 60, colours: 8, care: [FACE] }), touches({ like, now, most: 60, colours: 8, care: [FACE] }), 'the same picture gives the same strokes'); assert.deepEqual(touches({ like, now: like, most: 200, colours: 8 }), [], 'nothing to do');
});
test('the check after painting does not hold Jarvis up, also with a thousand strokes', () => {
  const like = resized(face(300, 400), 896, 1200), now = render([], 896, 1200), t = Array.from({ length: 4 }, (_, i) => touches({ like, now, most: 250, colours: 8 + i })).flat(), px = render(t, 896, 1200), t0 = performance.now(), bad = missing(px, t), ms = performance.now() - t0; assert.ok(ms < 1500, `${ms} ms`); assert.ok(bad.length < t.length * .05, `${bad.length} of ${t.length}`);
});
test('the owner names a number of strokes: that many at the most, and nearer to the photo than without', async () => {
  const photo = face(300, 400), job = { png: writePng(photo), corners: [0, 0, 100, 0, 100, 100, 0, 100], care: [[22, 16, 56, 64]], detail: 'quick' as const, room: true }, no = new AbortController().signal, [a, b] = await Promise.all([readBeside(job, no), readBeside({ ...job, strokes: 300 }, no)]);
  assert.ok(b.shapes.length > a.shapes.length && b.shapes.length <= 310, `${a.shapes.length}, ${b.shapes.length}`); const how = (r: typeof a): number => { const { like } = r.source!; return off(like, render(r.shapes, like.w, like.h), FACE); }; assert.ok(how(b) < how(a) * .7, `${how(a)} ${how(b)}`);
});
test('many painters share the picture: nearer everywhere, no more strokes than asked for, and Paint can take each', { timeout: 120_000 }, async () => {
  const like = resized(face(300, 400), 448, 600), now = render([], 448, 600), l = await crew({ like, now, have: ['#ffffff'], care: [FACE], most: 6000, whole: true, painters: 6 }, new AbortController().signal); assert.ok(l.length > 300 && l.length <= 6050, String(l.length));
  const then = render(l, 448, 600); for (const part of [FACE, [0, 0, .5, .5], [.5, 0, 1, .5], [0, .5, .5, 1], [.5, .5, 1, 1]]) assert.ok(off(like, then, part) < 9, `${part}: ${off(like, then, part)}`); for (const s of l) if (s.k === 'poly') for (const [i, p] of s.p.entries()) { const q = s.p[(i + 1) % s.p.length]!; assert.ok(Math.hypot(p[0] - q[0], p[1] - q[1]) >= 13); }
});
test('a camera picture is painted, and "touch it up" goes on in the same picture without a new photo', { timeout: 240_000 }, async () => {
  const d = new FakePaint(false); let x!: ModuleContext; const app = await testApp([screenModule({ hands: (c) => { x = c; return d; } }), tools, fastlane, poster]); ends.push(() => app.close()); x.bus.on('approval.request', (e) => { d.asks.push(e.approval.preview); }); x.db.prepare("insert into conversations(id,title,created,updated) values('c','t',0,0)").run();
  const photo = face(480, 640); let last: unknown = { png: writePng(photo).toString('base64'), jpeg: '', at: Date.now() }; x.services.provide('camera', { get last() { return last; } } as never);
  const go = async (name: string, input: unknown): Promise<string> => { const run = x.runs.create({ origin: 'owner', conversationId: 'c', ownerText: 'paint me', title: 't' }); try { return JSON.stringify(await run.exec({ callId: 'p1', name, input })); } finally { run.finish('done'); } };
  assert.match(await go('touch_up_painting', {}), /no longer have the photo/);
  assert.match(await go('paint_what_you_see', { name: 'Me', corners: [0, 0, 100, 0, 100, 100, 0, 100], of: 'room', detail: 'quick', care: [[22, 16, 56, 64]] }), /Painted and saved: .*Me\.png/);
  const file = path.join(home, 'Pictures', 'Jarvis', 'Me.png'), first = readPng(fs.readFileSync(file)), one = off(resized(photo, first.w, first.h), first, FACE), wins = d.wins.length; last = undefined; // the camera has forgotten its picture by now
  assert.match(await go('touch_up_painting', { strokes: 150 }), /Me\.png \(1[0-5]\d strokes\)/); const then = readPng(fs.readFileSync(file)), two = off(resized(photo, then.w, then.h), then, FACE); assert.deepEqual([then.w, then.h], [first.w, first.h]); assert.ok(two < one * .75, `${one.toFixed(1)} before, ${two.toFixed(1)} after`);
  assert.equal(d.wins.length, wins, 'the same window'); assert.deepEqual(d.asks, []); assert.deepEqual(d.spoiled, []); assert.deepEqual(fs.readdirSync(path.dirname(file)), ['Me.png']); if (process.env.POSTER_OUT) fs.copyFileSync(file, path.join(process.env.POSTER_OUT, 'touch.png'));
});

for (const way of [{ name: 'a normal screen, and the owner turns the wheel in between', scale: 1, room: [1920, 1032], notch: 97, owner: 260 }, { name: 'a laptop at 150%', scale: 1.5, room: [2880, 1704], notch: 240, owner: 0 }] as const) test(`Jarvis goes near for the face, with zoom and wheel: ${way.name}`, { timeout: 180_000 }, async () => {
  const d = new FakePaint(false); d.scale = way.scale; d.room = [...way.room]; d.shown = way.scale; d.notch = way.notch; d.jolt = 170; let x!: ModuleContext; const app = await testApp([screenModule({ hands: (c) => { x = c; return d; } }), tools, fastlane, poster]); ends.push(() => app.close()); x.db.prepare("insert into conversations(id,title,created,updated) values('c','t',0,0)").run();
  const W = 799, H = 1200, like = resized(face(600, 900), W, H), base: Shape[] = [{ c: '#e1ded7', k: 'rect', at: [0, 0, W + 4, H] }, { c: '#c49a86', k: 'oval', at: [192, 216, 414, 716] }, { c: '#282022', k: 'poly', p: [[190, 350], [230, 190], [400, 130], [570, 190], [610, 350]] }, { c: '#5a1e28', k: 'poly', p: [[190, 1190], [260, 980], [540, 980], [610, 1190]] }];
  base.push(...touches({ like, now: render(base, W, H), most: 150, colours: 12, care: [FACE] })); const file = path.join(home, `near ${way.scale}.png`), run = x.runs.create({ origin: 'owner', conversationId: 'c', ownerText: 'paint', title: 't' }), signal = new AbortController().signal, notes: string[] = [], c = controlOf(x.services)!; let planned: Shape[] = []; const parts: [number, Shape[]][] = [];
  const bad = await c.use(run, 'painting', signal, async (stop) => { const h = new Painter(c, { run, by: 'model', ownerText: 'paint', signal: stop }, (s) => { notes.push(s); }, { w: W + 4, h: H }); await h.open(); return h.paint({ shapes: base, lines: [], w: W + 4, h: H } as never, '', file, '', undefined, () => {}, undefined, { places: [[.3, .3, .7, .55]], think: async (now, box, apart) => { if (way.owner) d.moveOwnerAt ||= d.log.length + way.owner; const l = (await closeup({ like, now, have: [], box, apart }, stop)).slice(0, 420); parts.push([box[1], l]); planned = parts.sort((a, b) => a[0] - b[0]).flatMap(([, m]) => m); return l; } }); }); run.finish('done');
  const got = readPng(fs.readFileSync(file)), was = render(base, W, H), want = render([...base, ...planned], W, H), eyes = [.32, .32, .68, .53]; if (process.env.POSTER_OUT) fs.copyFileSync(file, path.join(process.env.POSTER_OUT, `near-${way.scale}.png`));
  assert.deepEqual([got.w, got.h], [W, H]); assert.ok(planned.length > 300, String(planned.length)); assert.ok(off(like, got, eyes) < off(like, was, eyes) * .75, `${off(like, was, eyes)} ${off(like, got, eyes)}\n${notes.join('\n')}`); assert.ok(off(want, got, eyes) < 1.5, `not where it was planned: ${off(want, got, eyes)}\n${notes.join('\n')}`); assert.ok(off(want, got, [0, .6, 1, 1]) < 1.5, `nothing outside: ${off(want, got, [0, .6, 1, 1])}`);
  assert.deepEqual(bad, []); assert.deepEqual(d.spoiled, []); const colours = new Set([...base, ...planned].map((s) => s.c)).size; assert.ok(d.mixes <= colours + 8, `${d.mixes} times mixed for ${colours} colours: the others are dipped in the picture itself`); if (way.owner) assert.ok(d.owner > 0, 'the owner did come in between');
});
