import assert from 'node:assert/strict';
import { test } from 'node:test';
import { covers, num, type Pixels } from '../../server/poster/picture.ts';
import type { P, Shape } from '../../server/poster/scene.ts';
import { snap, straighten, trace, type Corners } from '../../server/poster/trace.ts';

const W = 640, H = 480; /** A drawing on white paper that hangs at an angle on a brown wall in uneven light. */
const CORNERS: Corners = [[110, 60], [560, 30], [590, 430], [90, 400]];
export function wall(): Pixels {
  // the map from the picture to the paper is the one that straighten() turns round
  const p: Pixels = { w: W, h: H, data: new Uint8Array(W * H * 3) }, [a, b, c, d] = CORNERS, sx = a[0] - b[0] + c[0] - d[0], sy = a[1] - b[1] + c[1] - d[1], dx1 = b[0] - c[0], dx2 = d[0] - c[0], dy1 = b[1] - c[1], dy2 = d[1] - c[1], det = dx1 * dy2 - dx2 * dy1, g = (sx * dy2 - dx2 * sy) / det, h = (dx1 * sy - sx * dy1) / det, m = [b[0] - a[0] + g * b[0], d[0] - a[0] + h * d[0], a[0], b[1] - a[1] + g * b[1], d[1] - a[1] + h * d[1], a[1]] as const;
  for (let i = 0; i < W * H; i++) p.data.set([120, 100, 80], i * 3);
  for (let v = 0; v < 1; v += 1 / 1100) for (let u = 0; u < 1; u += 1 / 1300) { const z = g * u + h * v + 1, x = Math.round((m[0] * u + m[1] * v + m[2]) / z), y = Math.round((m[3] * u + m[4] * v + m[5]) / z), light = .62 + .38 * u, ink = drawn(u, v); p.data.set(ink.map((q) => Math.round(q * light)), (y * W + x) * 3); }
  return p;
}
const drawn = (u: number, v: number): number[] => { const x = u * 400, y = v * 300; if (Math.hypot(x - 90, y - 80) < 42) return [250, 200, 30]; if (x > 220 && x < 330 && y > 130 && y < 230) return [210, 40, 40]; if (Math.abs(y - 262) < 3 && x > 40 && x < 360) return [20, 20, 30]; if (Math.abs(x - 300) < 2.5 && y > 30 && y < 60) return [30, 70, 200]; return [250, 250, 246]; };
const top = (s: Shape[], x: number, y: number): string => s.filter((q) => covers(q, x, y)).at(-1)?.c ?? '#ffffff', like = (a: string, b: string, off = 60): boolean => num(a).every((v, i) => Math.abs(v - num(b)[i]!) < off);

test('a drawing that hangs at an angle comes out straight, in its own colours, without the shadow of the room', () => {
  const t0 = performance.now(), t = trace(straighten(wall(), CORNERS), { W: 896, H: 1200 }), ms = performance.now() - t0, [x0, y0, w, h] = t.at, at = (x: number, y: number): string => top(t.shapes, x0 + (x / 400) * w, y0 + (y / 300) * h);
  assert.ok(like(at(90, 80), '#fac81e'), `the sun: ${at(90, 80)}`); assert.ok(like(at(275, 180), '#d22828'), `the red box: ${at(275, 180)}`); assert.ok(like(at(200, 262), '#14141e', 70), `the ground line: ${at(200, 262)}`); assert.ok(like(at(300, 45), '#1e46c8', 70), `the short blue line: ${at(300, 45)}`);
  for (const [x, y] of [[20, 20], [200, 60], [380, 200], [180, 180]] as const) assert.equal(at(x, y), '#ffffff', `paper at ${x},${y}`); assert.ok(t.shapes.length <= 12, String(t.shapes.length)); assert.ok(ms < 5000, `${ms} ms`); assert.deepEqual(trace(straighten(wall(), CORNERS), { W: 896, H: 1200 }).shapes, t.shapes);
});
test('Paint can take every form: inside the sheet, no two clicks so near that they count as a double click', () => {
  const noise: Pixels = { w: 320, h: 240, data: new Uint8Array(320 * 240 * 3) }; let s = 7; const r = (): number => (s = (s * 16807) % 2147483647) / 2147483647, spots = Array.from({ length: 60 }, () => [r() * 320, r() * 240, 8 + r() * 45, r() * 255, r() * 255, r() * 255]);
  for (let y = 0; y < 240; y++) for (let x = 0; x < 320; x++) { let c = [90, 60, 120]; for (const [a, b, q, ...k] of spots as [number, number, number, number, number, number][]) if (Math.hypot(x - a, y - b) < q) c = k; noise.data.set(c.map((v) => v + r() * 14 - 7), (y * 320 + x) * 3); }
  for (const p of [noise, straighten(wall(), CORNERS)]) for (const most of [40, 160]) { const t = trace(p, { W: 896, H: 1200, most }); assert.ok(t.shapes.length > 3 && t.shapes.length <= most, String(t.shapes.length));
    for (const q of t.shapes) if (q.k === 'poly') { assert.ok(q.p.length >= 3 && q.p.length <= 60); const near = q.p.map((a, i): number => { const b: P = q.p[(i + 1) % q.p.length]!; return Math.hypot(a[0] - b[0], a[1] - b[1]); }); assert.ok(Math.min(...near) >= 10 /* 4 dots on the screen at 40%, the smallest a normal screen needs */, `${Math.min(...near)}`); assert.ok(q.p.every(([x, y]) => x >= 0 && y >= 0 && x <= 896 && y <= 1200)); } }
});
test('corners that are no surface, and an empty wall', () => {
  assert.throws(() => straighten(wall(), [[10, 10], [10, 10], [10, 10], [10, 10]])); const white: Pixels = { w: 60, h: 40, data: new Uint8Array(7200).fill(250) }; assert.equal(trace(white, { W: 896, H: 1200 }).shapes.length, 0);
});
test('corners given only roughly move to the real edges, and stay where there is no edge', () => {
  const rough = CORNERS.map(([x, y], i): P => [x + [9, -10, 8, -9][i]!, y + [-8, 9, 10, -7][i]!]) as Corners, s = snap(wall(), rough); for (const [i, [x, y]] of s.entries()) assert.ok(Math.hypot(x - CORNERS[i]![0], y - CORNERS[i]![1]) < 4, `corner ${i}: ${x.toFixed(1)}, ${y.toFixed(1)} and not ${CORNERS[i]}`);
  const plain: Pixels = { w: 300, h: 200, data: new Uint8Array(180_000).fill(120) }, c: Corners = [[40, 40], [250, 45], [245, 160], [42, 158]]; assert.deepEqual(snap(plain, c).map((p) => p.map(Math.round)), c);
});

test('a person in front of a bright wall is no drawing on paper: wall, shirt and light on the face stay', () => { // the owner on a chair came out as a head on white (laptop, 29 Dec 2026)
  const w = 480, h = 360, p: Pixels = { w, h, data: new Uint8Array(w * h * 3) }, one = (x: number, y: number): number[] => (Math.hypot((x - 240) / 1.1, y - 90) < 48 && y < 90 ? [34, 29, 35] : Math.hypot(x - 240, (y - 110) / 1.25) < 46 ? (x < 240 ? [205, 170, 150] : [120, 90, 82]) : y > 180 && Math.abs(x - 240) < 60 + (y - 180) * .5 ? [214, 222, 236] : [226, 220, 208]);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) p.data.set(one(x, y).map((v) => Math.min(255, v + ((x * 7 + y * 13) % 5) - 2)), (y * w + x) * 3);
  const t = trace(p, { W: 1596, H: 1155, most: 160, colours: 20, room: true }), [x0, y0, W1, H1] = t.at, at = (x: number, y: number): string => top(t.shapes, x0 + (x / w) * W1, y0 + (y / h) * H1);
  for (const [what, x, y, c] of [['wall', 60, 60, '#e2dcd0'], ['wall on the right', 430, 120, '#e2dcd0'], ['shirt', 240, 280, '#d6deec'], ['light half of the face', 215, 125, '#cdaa96'], ['dark half of the face', 265, 125, '#785a52'], ['hair', 240, 60, '#221d23']] as const) assert.ok(like(at(x, y), c, 14), `${what}: ${at(x, y)}, not ${c}`);
});
