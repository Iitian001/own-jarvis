/** Hand signs from made-up hands: each sign once, and ordinary movements are none. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { poseOf, Signs, type Made, type Point, type Pose } from '../../shared/index.ts';

/** A hand with its palm at x,y (heights of the picture), `s` from the wrist to the middle knuckle. */
function hand(pose: Pose | 'fist' | 'point', x: number, y: number, s = .2, turn = 0): Point[] {
  const up = { open: [1, 1, 1, 1], two: [1, 1, 0, 0], point: [1, 0, 0, 0], fist: [0, 0, 0, 0], none: [0, 0, 0, 0], pinch: [1, 1, 1, 1] }[pose]!, p: Point[] = [{ x: 0, y: .5 }]; const thumb = pose === 'open' ? { x: -.95, y: -.35 } : pose === 'pinch' ? { x: -.42, y: -1.05 } : { x: -.1, y: -.45 };
  for (const k of [.3, .55, .8, 1]) p.push({ x: thumb.x * k, y: .5 + (thumb.y - .5) * k }); [-.3, 0, .22, .42].forEach((fx, i) => { const base = { x: fx, y: i === 1 ? -.5 : -.42 }; p.push(base); if (pose === 'pinch' && i === 0) { p.push({ x: -.42, y: -.8 }, { x: -.45, y: -.95 }, { x: -.38, y: -1.02 }); return; } if (up[i]) p.push({ x: fx * 1.15, y: -.85 }, { x: fx * 1.25, y: -1.1 }, { x: fx * 1.35, y: -1.35 }); else p.push({ x: fx, y: -.7 }, { x: fx, y: -.45 }, { x: fx, y: -.2 }); });
  const c = Math.cos(turn), n = Math.sin(turn); return p.map((q) => ({ x: x + (q.x * c - q.y * n) * s, y: y + (q.x * n + q.y * c) * s }));
}
type Bit = { pose: Pose | 'fist' | 'point' | 'away'; ms: number; from: [number, number]; to?: [number, number]; s?: number; turn?: number };
/** Plays movements at 20 pictures a second, with a little shaking. */
function play(bits: Bit[], g = new Signs(), t0 = 0): Made[] { const out: Made[] = []; let t = t0; for (const b of bits) { const n = Math.max(1, Math.round(b.ms / 50)); for (let i = 1; i <= n; i++) { t += 50; const k = i / n, to = b.to ?? b.from, jit = Math.sin(t * 1.7) * .004, m = g.see(t, b.pose === 'away' ? undefined : hand(b.pose, b.from[0] + (to[0] - b.from[0]) * k + jit, b.from[1] + (to[1] - b.from[1]) * k - jit, b.s, b.turn)); if (m) out.push(m); } } return out; }
const names = (l: Made[]): string[] => l.map((m) => m.sign), M: [number, number] = [.9, .55];

test('the poses are told apart', () => { for (const p of ['open', 'two', 'pinch'] as const) for (const turn of [-.35, 0, .35]) assert.equal(poseOf(hand(p, .9, .5, .2, turn)).pose, p, `${p} ${turn}`); for (const p of ['fist', 'point'] as const) assert.equal(poseOf(hand(p, .9, .5)).pose, 'none', p); assert.equal(poseOf(hand('open', .9, .5, .2, Math.PI)).pose, 'none', 'a hand that hangs down'); assert.equal(poseOf(hand('open', .9, .5, .04)).pose, 'none', 'somebody far behind'); });
test('an open hand held still: once, not again until it was away', () => { assert.deepEqual(names(play([{ pose: 'open', ms: 3000, from: M }])), ['stop']); assert.deepEqual(names(play([{ pose: 'open', ms: 1200, from: M }, { pose: 'fist', ms: 400, from: M }, { pose: 'open', ms: 1200, from: M }])), ['stop', 'stop']); assert.deepEqual(names(play([{ pose: 'open', ms: 600, from: M }, { pose: 'away', ms: 500, from: M }])), [], 'only shown for a moment'); });
test('a swipe to the left is next, to the right is back, and the way back is no sign', () => {
  const l: Bit = { pose: 'open', ms: 300, from: [1.2, .55], to: [.6, .55] }, r: Bit = { pose: 'open', ms: 300, from: [.6, .55], to: [1.2, .55] }; assert.deepEqual(names(play([l])), ['next']); assert.deepEqual(names(play([r])), ['back']);
  assert.deepEqual(names(play([l, { ...r, ms: 500 }, { pose: 'open', ms: 500, from: [1.2, .55] }, l])), ['next', 'next'], 'three slides on, with the hand coming back in between'); assert.deepEqual(names(play([l, { pose: 'open', ms: 2500, from: [.6, .55] }])), ['next'], 'resting after the swipe is no stop');
});
test('slow or upward movements and far people are no signs', () => { assert.deepEqual(play([{ pose: 'open', ms: 2500, from: [1.2, .55], to: [.6, .55] }]), []); assert.deepEqual(play([{ pose: 'open', ms: 300, from: [.9, .9], to: [.9, .3] }]), []); assert.deepEqual(play([{ pose: 'open', ms: 300, from: [1.2, .5], to: [.6, .5], s: .04 }]), []); assert.deepEqual(play([{ pose: 'fist', ms: 300, from: [1.2, .5], to: [.6, .5] }, { pose: 'point', ms: 900, from: M }]), []); });
test('two fingers are a stick: up or down, faster further away, nothing in the middle', () => {
  const go = (dy: number): number => play([{ pose: 'two', ms: 300, from: M }, { pose: 'two', ms: 200, from: M, to: [M[0], M[1] + dy] }, { pose: 'two', ms: 1000, from: [M[0], M[1] + dy] }]).reduce((a, m) => a + (m.sign === 'scroll' ? m.dy! : NaN), 0);
  assert.equal(go(.03), 0); assert.ok(go(.12) > 300); assert.ok(go(-.12) < -300); assert.ok(go(.3) > go(.12) * 1.5); assert.ok(play([{ pose: 'two', ms: 1500, from: M, to: [M[0], .9] }]).every((m) => m.dy! % 100 === 0));
});
test('pinch and pull: four directions, once for each time it is grabbed', () => { for (const [to, sign] of [[[.5, .55], 'left'], [[1.3, .55], 'right'], [[.9, .2], 'full'], [[.9, .9], 'down']] as const) assert.deepEqual(names(play([{ pose: 'pinch', ms: 250, from: M }, { pose: 'pinch', ms: 500, from: M, to: [...to] }, { pose: 'pinch', ms: 800, from: [...to] }])), [sign]); assert.deepEqual(play([{ pose: 'pinch', ms: 1500, from: M }]), []); });
test('one picture read wrong does not break a sign or make one', () => { const g = new Signs(), out: Made[] = []; for (let t = 50, i = 0; t <= 1500; t += 50, i++) { const m = g.see(t, i % 7 === 3 ? undefined : hand('open', ...M)); if (m) out.push(m); } assert.deepEqual(names(out), ['stop']); assert.deepEqual(play([{ pose: 'fist', ms: 500, from: M }, { pose: 'open', ms: 50, from: M }, { pose: 'fist', ms: 500, from: M }]), []); });
