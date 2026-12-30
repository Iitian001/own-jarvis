/** Several painters write one picture at the same time, one hand paints it with few changes of colour, testers look, and several agents repair at once. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, test } from 'node:test';
import type { BrainService, CompleteOptions, CompleteResult } from '../../shared/index.ts';
import type { ModuleContext } from '../../server/core/module.ts';
import poster from '../../server/poster/module.ts';
import { byColour } from '../../server/poster/order.ts';
import { covers, readPng } from '../../server/poster/picture.ts';
import { read } from '../../server/poster/team.ts';
import type { Shape } from '../../server/poster/scene.ts';
import { screenModule } from '../../server/screen/module.ts';
import tools from '../../server/tools/module.ts';
import { testApp } from '../helpers.ts';
import { FakePaint } from './fake-paint.ts';

const nap = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms)), ends: (() => unknown)[] = []; after(async () => { for (const f of ends) await f(); });
const home = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'team-home-'))), was = [process.env.HOME, process.env.USERPROFILE]; process.env.HOME = process.env.USERPROFILE = home; ends.push(() => { [process.env.HOME, process.env.USERPROFILE] = was; fs.rmSync(home, { recursive: true, force: true }); });

test('the lines of a painter become forms; what cannot be read is left out and named', () => {
  const pal = ['#112233', '#AABBCC'], size = { w: 900, h: 1200 }, r = read('Here it is:\nbox 1 0,0 900,400\n- soft 2 100,300 200,260 300,300 200,380\noval c2 400,400 60,60  # sun\nline 1 w12 e4 10,500 300,520\ncurve 2 w8 10,600 200,560 400,600\nbox 9 1,1 50,50\noval 1 5,5\nnothing more', pal, size);
  assert.deepEqual(r.shapes.map((s) => [s.k, s.c]), [['rect', '#112233'], ['poly', '#aabbcc'], ['oval', '#aabbcc'], ['poly', '#112233'], ['poly', '#aabbcc']]); assert.equal(r.left.length, 2); assert.deepEqual((r.shapes[2] as { at: number[] }).at, [400, 400, 60, 60]);
});
test('sorted by colour the picture stays the same, with far fewer changes of colour', () => {
  let seed = 7; const rnd = (n: number): number => { seed = (seed * 48271) % 2147483647; return seed % n; }, pal = ['#110000', '#220000', '#330000', '#440000', '#550000', '#660000'];
  const l: Shape[] = Array.from({ length: 140 }, (_, i): Shape => { const x = rnd(800), y = rnd(1100), w = 20 + rnd(90), h = 20 + rnd(90), c = pal[rnd(6)]!; return i % 3 === 0 ? { k: 'rect', c, at: [x, y, w, h] } : i % 3 === 1 ? { k: 'oval', c, at: [x, y, w, h] } : { k: 'poly', c, p: [[x, y], [x + w, y + 10], [x + w / 2, y + h]] }; }), t = Date.now(), s = byColour(l); assert.ok(Date.now() - t < 1500);
  const top = (a: Shape[], x: number, y: number): string => a.findLast((q) => covers(q, x, y))?.c ?? '', turns = (a: Shape[]): number => a.filter((q, i) => q.c !== a[i - 1]?.c).length; assert.equal(s.length, l.length); assert.equal(new Set(s).size, l.length); for (let y = 3; y < 1200; y += 9) for (let x = 3; x < 900; x += 9) assert.equal(top(s, x, y), top(l, x, y), `${x},${y}`); assert.ok(turns(s) * 3 < turns(l), `${turns(s)} of ${turns(l)}`);
});
test('a team paints: all write at once while Paint opens, each colour is mixed once, the repairs come in the same go', { timeout: 100_000 }, async () => {
  let now = 0, most = 0; const seen: CompleteOptions[] = [], d = new FakePaint(false); let x!: ModuleContext;
  const say = async (o: CompleteOptions): Promise<string> => { const t = typeof o.input === 'string' ? o.input : JSON.stringify(o.input); seen.push(o); if (o.system?.startsWith('You are a strict tester')) return JSON.stringify(o.tier === 'fast' ? { ok: true, problems: [] } : { ok: false, problems: ['The door is missing at 650,700,100,200', 'There is no moon at 1100,80,90,90'] }); if (o.system?.startsWith('A picture in')) return /REPAIR THIS:\\nThe door/.test(t) ? 'box 4 650,700 100,200' : 'oval 5 1100,80 90,90';
    most = Math.max(most, ++now); await nap(300); now--; const who = /YOUR PART: (\w+)/.exec(t)![1]!; if (who === 'Birds') throw new Error('no connection'); return who === 'Sky' ? 'box 1 0,0 1500,600' : who === 'Ground' ? 'box 2 0,560 1500,400' : 'box 3 450,400 500,400\nform 4 430,410 700,250 970,410'; };
  const brain = { complete: async (o: CompleteOptions): Promise<CompleteResult> => { const text = await say(o); let json: unknown; try { json = JSON.parse(text); } catch { /* strokes */ } return { text, json, usage: { inputTokens: 1, outputTokens: 1 } as never, providerId: 'p', model: 'm' }; } } as unknown as BrainService;
  const app = await testApp([screenModule({ hands: (c) => { x = c; return d; } }), tools, poster]); ends.push(() => app.close()); x.services.provide('brain', brain); x.bus.on('approval.request', (e) => { d.asks.push(e.approval.preview); }); x.db.prepare("insert into conversations(id,title,created,updated) values('c','t',0,0)").run();
  const run = x.runs.create({ origin: 'owner', conversationId: 'c', ownerText: 'paint a house at night', title: 't' }), part = (name: string, where: number[]): object => ({ name, task: `Paint the ${name}`, where });
  const r = JSON.stringify(await run.exec({ callId: 'p1', name: 'paint_together', input: { name: 'House', sheet: 'wide', plan: 'A small house on a wide field at night, the moon stands on the right side and lights the wall from there.', palette: ['#101830 sky', '#204020 field', '#806040 wall', '#402010 roof and door', '#F0E8C0 moon', '#888888 stone'], parts: [part('Sky', [0, 0, 1496, 600]), part('Ground', [0, 560, 1496, 400]), part('House', [430, 250, 540, 550]), part('Birds', [100, 100, 200, 80])] } })); run.finish('done');
  assert.match(r.slice(0, 1200), /House\.png \(6 strokes\)/, r.slice(0, 600)); assert.match(r, /NOT painted, so do it yourself.*Birds/); assert.match(r, /2 agents repaired this/); assert.equal(most, 4); assert.equal(seen.filter((o) => o.system?.startsWith('A picture in')).length, 2);
  const px = readPng(fs.readFileSync(path.join(home, 'Pictures', 'Jarvis', 'House.png'))), at = (a: number, b: number): string => `#${[0, 1, 2].map((i) => px.data[(b * px.w + a) * 3 + i]!.toString(16).padStart(2, '0')).join('')}`; assert.deepEqual([px.w, px.h], [1496, 960]); assert.deepEqual([at(100, 100), at(100, 900), at(500, 600), at(700, 330), at(700, 750), at(1145, 125)], ['#101830', '#204020', '#806040', '#402010', '#402010', '#f0e8c0']);
  assert.equal(d.mixes, 7, 'one to try the colours, then each colour once'); assert.deepEqual(d.spoiled, []); assert.deepEqual(d.asks, []);
});
