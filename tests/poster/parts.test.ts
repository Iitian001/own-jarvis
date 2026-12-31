/** What the small model finds in a photo of a person, and what the painting makes of it. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { PARTS, partsOf, type Part, type Parts } from '../../server/poster/parts.ts';
import type { Pixels } from '../../server/poster/picture.ts';
import { closeup, grounded } from '../../server/poster/trace-work.ts';
import { render } from '../../server/poster/touch.ts';

const W = 400, H = 480, signal = new AbortController().signal;
/** A made-up head: which part a point belongs to, and its colour, with light that glides. */
const part = (x: number, y: number): Part => { const oval = (cx: number, cy: number, a: number, b: number): boolean => ((x - cx) / a) ** 2 + ((y - cy) / b) ** 2 < 1; return oval(200, 300, 34, 11) ? 'mouth' : oval(165, 200, 16, 8) || oval(235, 200, 16, 8) ? 'eyes' : oval(200, 250, 14, 24) ? 'nose' : oval(200, 235, 85, 115) ? 'skin' : oval(200, 190, 105, 125) ? 'hair' : y > 370 && Math.abs(x - 200) < 60 + (y - 370) * 1.4 ? 'clothes' : 'back'; };
const TONE: Record<Part, number[]> = { back: [120, 118, 110], clothes: [235, 235, 238], hair: [32, 26, 24], skin: [214, 164, 134], nose: [220, 168, 140], mouth: [198, 112, 116], eyes: [60, 44, 38] };
const like: Pixels = { w: W, h: H, data: new Uint8Array(W * H * 3) }, parts: Parts = { w: W, h: H, at: new Uint8Array(W * H) }; for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i++) { const n = part(x, y); parts.at[i] = PARTS.indexOf(n); like.data.set(TONE[n].map((v) => Math.min(255, v * (1.12 - x / W * .3 + .06 * Math.sin(y / 9)))), i * 3); }
const bare = (): Pixels => { const p: Pixels = { w: W, h: H, data: new Uint8Array(W * H * 3) }; for (let i = 0; i < W * H; i++) p.data.set(PARTS[parts.at[i]!] === 'back' ? TONE.back : TONE.skin, i * 3); return p; };
const off = (p: Pixels, n: Part): number => { let s = 0, m = 0; for (let i = 0; i < W * H; i++) if (parts.at[i] === PARTS.indexOf(n)) { for (let k = 0; k < 3; k++) s += (p.data[i * 3 + k]! - like.data[i * 3 + k]!) ** 2 / 3; m++; } return Math.sqrt(s / m); };

test('from near the lips get colours of their own and come nearer to the photo', { timeout: 120_000 }, async () => {
  const now = bare(), o = { like, now, have: [], box: [90, 60, 310, 360] as [number, number, number, number], apart: 8 }, [a, b] = await Promise.all([closeup({ ...o, parts }, signal), closeup(o, signal)]), p = off(render(a, W, H, 1, now), 'mouth'), q = off(render(b, W, H, 1, now), 'mouth'); assert.ok(p < q * .9, `${p.toFixed(1)} with the mouth known, ${q.toFixed(1)} without`);
});
test('each upper quarter of the sheet gets the colour of its edge, on top of the white that lies under everything', () => {
  const l = grounded([{ k: 'rect', c: '#fcfbfa', at: [0, 0, W, H] }, { k: 'poly', c: '#59564f', p: [[14, 0], [386, 0], [400, 14], [400, 300], [0, 300], [0, 14]] }], W, H), p = render(l, W, H); assert.deepEqual(l.map((s) => s.c), ['#fcfbfa', '#59564f', '#59564f', '#59564f']); for (const i of [0, W - 1]) assert.deepEqual([...p.data.subarray(i * 3, i * 3 + 3)], [89, 86, 79], 'the upper corners'); assert.equal(p.data[(W * H - 1) * 3], 252, 'the shirt stays white');
});
const file = path.join(process.env.JARVIS_MODELS ?? '', 'parts', 'faceparsing.onnx');
test('the small model says of a plain wall that nobody is there', { skip: fs.existsSync(file) ? false : 'the model is not here (JARVIS_MODELS)' }, async () => { const p: Pixels = { w: 300, h: 300, data: new Uint8Array(270_000).map((_, i) => 150 + ((i / 900) % 60)) }; assert.equal(await partsOf(p, [], file), undefined); });
