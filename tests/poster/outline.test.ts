/** Logos are copied by their outlines: few forms, real corners, letters that can be read, in Paint and as a vector file. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import type { ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import poster from '../../server/poster/module.ts';
import { drawnPart, onSheet, outlines, svg } from '../../server/poster/outline.ts';
import { readPng, writePng, type Pixels } from '../../server/poster/picture.ts';
import { pieces } from '../../server/poster/paint.ts';
import type { P, Shape } from '../../server/poster/scene.ts';
import { readShapes } from '../../server/poster/trace-work.ts';
import { render, resized } from '../../server/poster/touch.ts';
import { screenModule } from '../../server/screen/module.ts';
import tools from '../../server/tools/module.ts';
import { testApp } from '../helpers.ts';
import { FakePaint } from './fake-paint.ts';

const ends: (() => unknown)[] = []; after(async () => { for (const f of ends) await f(); });
const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'outline-home-'))), was = [process.env.HOME, process.env.USERPROFILE]; process.env.HOME = process.env.USERPROFILE = home; ends.push(() => { [process.env.HOME, process.env.USERPROFILE] = was; fs.rmSync(home, { recursive: true, force: true }); });
/** A made-up logo: a green disc with an orange sun, a white E with short arms, small brick boxes, and a leaf with a soft side. Soft edges, as in every saved picture. */
function logo(n: number): Pixels {
  const k = n / 100, e: P[] = [[24, 40], [42, 40], [42, 44], [29, 44], [29, 48], [40, 48], [40, 52], [29, 52], [29, 57], [42, 57], [42, 61], [24, 61]], leaf: P[] = Array.from({ length: 60 }, (_, i): P => { const t = i / 30 - 1; return i < 30 ? [50 + 22 * (t + 1), 74 - 9 * Math.sin(Math.PI * (t + 1)) * .9] : [50 + 22 * (2 - (t + 1)), 74 + 5 * Math.sin(Math.PI * t)]; });
  const s: Shape[] = [{ k: 'rect', c: '#ffffff', at: [0, 0, 100, 100] }, { k: 'oval', c: '#0a4d2c', at: [10, 10, 80, 80] }, { k: 'oval', c: '#f59b1d', at: [54, 26, 24, 24] }, { k: 'poly', c: '#ffffff', p: e }, { k: 'poly', c: '#3fae49', p: leaf }, ...[0, 1, 2].map((i): Shape => ({ k: 'rect', c: '#c8553d', at: [54 + i * 8, 54, 4, 6] }))];
  return resized(render(s, n * 3, n * 3, k * 3), n, n);
}
const wrong = (a: Pixels, b: Pixels): number => { let n = 0; for (let i = 0; i < a.w * a.h * 3; i += 3) if (Math.abs(a.data[i]! - b.data[i]!) + Math.abs(a.data[i + 1]! - b.data[i + 1]!) + Math.abs(a.data[i + 2]! - b.data[i + 2]!) > 150) n++; return n / (a.w * a.h); };

test('a logo becomes a few clean outlines, and they are the logo', () => {
  const p = logo(500), o = outlines(p), shapes = onSheet(o, 500, 500); assert.equal(o.colours.length, 5, o.colours.join(' ')); assert.equal(o.patches.length, 8, 'one form for each thing, none for the soft edges'); assert.ok(o.flat > .85);
  assert.equal(shapes.filter((s) => s.k === 'oval').length, 2, 'circles stay circles'); assert.equal(shapes.filter((s) => s.k === 'rect').length, 3, 'boxes stay boxes');
  const e = shapes.find((s) => s.k === 'poly' && s.c === '#ffffff'); assert.ok(e?.k === 'poly' && e.p.length >= 12 && e.p.length <= 16, 'the E has its twelve corners'); for (const [x, y] of [[120, 200], [210, 200], [210, 220], [145, 260]] as P[]) assert.ok(e.p.some((q) => Math.hypot(q[0] - x, q[1] - y) < 2.2), `corner ${x},${y}`);
  const off = wrong(p, render(shapes, 500, 500)); assert.ok(off < .004, `${(off * 100).toFixed(2)}% is wrong`);
});
test('a seal that came out a little too tall is made round, with rings around one middle, and no slivers of the soft edges stay', () => {
  const ring = (c: string, r: number): Shape => ({ k: 'oval', c, at: [50 - r, 50 - r * 1.025, 2 * r, 2.05 * r] }), n = 600, p = resized(render([{ k: 'rect', c: '#fefefd', at: [0, 0, 100, 100] }, ring('#d79503', 45), ring('#fcd005', 43.5), ring('#023f0b', 42), ring('#fefefd', 32), { k: 'rect', c: '#fe8303', at: [40, 45, 20, 10] }], n * 3, n * 3, (n * 3) / 100), n, n), o = outlines(p);
  const discs = o.patches.flatMap((q) => (q.is?.k === 'oval' ? [q.is.at] : [])); assert.equal(discs.length, 4); assert.equal(o.patches.length, 6, 'the paper, four discs and the box'); assert.ok(o.colours.includes('#ffffff'), 'nearly white paper is white');
  for (const [x, y, w, h] of discs) { assert.ok(Math.abs(w - h) < .01, 'round'); assert.ok(Math.hypot(x + w / 2 - discs[0]![0] - discs[0]![2] / 2, y + h / 2 - discs[0]![1] - discs[0]![3] / 2) < .01, 'one middle'); }
});
test('the vector file holds the same forms and nothing that runs', () => {
  const s = svg(outlines(logo(300)), 'A <b> & "c"'); assert.match(s, /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 300 300">/); assert.equal((s.match(/<(ellipse|path|rect)\b/g) ?? []).length, 8); assert.doesNotMatch(s, /<b>|NaN|undefined|script|href/);
});
test('a photo is no logo', () => { const p: Pixels = { w: 200, h: 200, data: new Uint8Array(200 * 200 * 3) }; let r = 7; for (let i = 0; i < p.data.length; i++) { r = (r * 1103515245 + 12345) & 0x7fffffff; p.data[i] = 60 + ((i / 3) % 200) / 2 + (r >> 16) % 60; } assert.ok(outlines(p).flat < .6); });
test('a person before a softly lit wall is a photo, however smooth it is, and a logo with grain stays a logo', () => {
  const n = 300, soft: Pixels = { w: n, h: n, data: new Uint8Array(n * n * 3) }; for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const l = 1 - Math.hypot(x - 60, y - 40) / 420, head = Math.hypot((x - 150) / 60, (y - 130) / 80) < 1, shirt = y > 215 && Math.abs(x - 150) < y - 120; soft.data.set((shirt ? [246, 245, 243] : head ? [235, 185, 155] : [165, 160, 150]).map((v) => v * (shirt ? 1 : l)), (y * n + x) * 3); }
  const grain = logo(n); let r = 7; for (let i = 0; i < grain.data.length; i++) { r = (r * 1103515245 + 12345) & 0x7fffffff; grain.data[i] = Math.max(0, Math.min(255, grain.data[i]! + ((r >> 16) % 17) - 8)); }
  const read = (p: Pixels) => readShapes({ png: writePng(p), corners: [0, 0, 100, 0, 100, 100, 0, 100], care: [], detail: 'quick', room: true, file: 'mine' }); assert.ok(outlines(soft).flat > .6, 'smooth like a logo'); assert.equal(read(soft).svg, undefined, 'painted with strokes'); assert.ok(read(grain).svg, 'copied by its outlines'); assert.ok(read(logo(n)).svg);
});
test('the owner\'s own logo is painted in Paint by its outlines, close corners too, and saved as a vector file', { timeout: 240_000 }, async () => {
  const d = new FakePaint(false); let x!: ModuleContext; const app = await testApp([screenModule({ hands: (c) => { x = c; return d; } }), tools, fastlane, poster]); ends.push(() => app.close()); x.bus.on('approval.request', (e) => { d.asks.push(e.approval.preview); }); x.db.prepare("insert into conversations(id,title,created,updated) values('c','t',0,0)").run();
  const dir = path.join(home, 'Pictures', 'My logos', 'Improved'), src = logo(500); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, '1b.png'), writePng(src)); fs.writeFileSync(path.join(dir, '1a.png'), writePng(logo(200))); const before = fs.readFileSync(path.join(dir, '1b.png'));
  const go = async (input: unknown): Promise<string> => { const run = x.runs.create({ origin: 'owner', conversationId: 'c', ownerText: 'build my logo', title: 't' }); try { return JSON.stringify(await run.exec({ callId: 'p1', name: 'paint_from_file', input })); } finally { run.finish('done'); } };
  assert.match(await go({ file: 'no such thing', name: 'X' }), /found no picture/); const said = await go({ file: 'My logos 1b', name: 'Club' }); assert.match(said, /Painted and saved: .*Club\.png \([78] strokes\)/); assert.match(said, /Club\.svg/);
  const out = path.join(home, 'Pictures', 'Jarvis'), got = readPng(fs.readFileSync(path.join(out, 'Club.png'))); if (process.env.POSTER_OUT) fs.copyFileSync(path.join(out, 'Club.png'), path.join(process.env.POSTER_OUT, 'club.png')); assert.deepEqual(d.spoiled, []); assert.deepEqual(d.asks, []); assert.deepEqual(fs.readdirSync(out).sort(), ['Club.png', 'Club.svg']); assert.ok(fs.readFileSync(path.join(dir, '1b.png')).equals(before), 'the original stays as it is');
  // the drawn part with its margin, on the sheet
  const like = render(onSheet(outlines(src), got.w, got.h, .5, [6, 6, 488, 488].map((v, i) => (i < 2 ? 50 - 20 : 440)) as [number, number, number, number]), got.w, got.h), off = wrong(like, got); assert.ok(off < .02, `${(off * 100).toFixed(2)}% is wrong`);
});
test('a form that is too high for the screen from near is cut, and its pieces together are the form', () => {
  const ring: P[] = Array.from({ length: 60 }, (_, i): P => [300 + 200 * Math.cos((i * Math.PI) / 30), 550 + 480 * Math.sin((i * Math.PI) / 30)]), u: Shape = { k: 'poly', c: '#024b13', p: [[600, 100], [700, 100], [700, 900], [760, 900], [760, 100], [860, 100], [860, 1000], [600, 1000]] }, whole: Shape[] = [{ k: 'poly', c: '#024b13', p: ring }, u], cut = pieces(whole, 600);
  assert.equal(cut.length, 4); for (const s of cut) { assert.ok(s.k === 'poly'); const y = s.p.map((q) => q[1]); assert.ok(Math.max(...y) - Math.min(...y) <= 600); } const off = wrong(render(whole, 900, 1100), render(cut, 900, 1100)); assert.ok(off < .0005, `${off}`);
});
test('a high shield with much white around it: Jarvis asks Paint where the mouse stands, and nothing is left out', { timeout: 240_000 }, async () => {
  const d = new FakePaint(false); let x!: ModuleContext; const app = await testApp([screenModule({ hands: (c) => { x = c; return d; } }), tools, fastlane, poster]); ends.push(() => app.close()); x.db.prepare("insert into conversations(id,title,created,updated) values('c','t',0,0)").run();
  const shield = (m: number): P[] => [[28 + m, 6 + m], [72 - m, 6 + m], [72 - m, 45], [66 - m, 58], [50, 72 - m * 1.4], [34 + m, 58], [28 + m, 45]], n = 600, src = resized(render([{ k: 'rect', c: '#ffffff', at: [0, 0, 100, 100] }, { k: 'poly', c: '#024b13', p: shield(0) }, { k: 'poly', c: '#ffffff', p: shield(1.5) }, { k: 'rect', c: '#f39e03', at: [44, 20, 12, 8] }, ...[20, 32, 44, 56, 68].map((a): Shape => ({ k: 'rect', c: '#024b13', at: [a, 84, 8, 8] }))], n * 3, n * 3, (n * 3) / 100), n, n);
  const dir = path.join(home, 'Pictures', 'My logos'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, 'shield.png'), writePng(src)); const run = x.runs.create({ origin: 'owner', conversationId: 'c', ownerText: 'build my logo', title: 't' }), said = JSON.stringify(await run.exec({ callId: 'p1', name: 'paint_from_file', input: { file: 'shield', name: 'Shield' } })).slice(0, 900); run.finish('done');
  assert.match(said, /Painted and saved/); assert.doesNotMatch(said, /Mind:/); assert.match(said, /(99\.[6-9]|100\.0)% of the sheet has the same colour.*nothing is missing/); assert.deepEqual(d.spoiled, []); const o = outlines(src), got = readPng(fs.readFileSync(path.join(home, 'Pictures', 'Jarvis', 'Shield.png'))), off = wrong(render(onSheet(o, got.w, got.h, .12, drawnPart(o)), got.w, got.h), got); assert.ok(off < .004, `${(off * 100).toFixed(2)}% is wrong`);
});
