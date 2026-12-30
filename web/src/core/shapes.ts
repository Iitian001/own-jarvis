/** The other shapes Jarvis can have. Like the mind, they are counted out here from a fixed number and nothing is loaded. One more shape: a function that puts the points, a line in FIGURES, its name in shared/settings.ts and in shared/looks.ts. */
import type { ShapeId } from '../../../shared/settings.ts';
import { anywhere, mindShape, noise, PLACES, random, smooth, type MindShape, type Place, type V3 } from './mind.ts';

/** How a figure stands and moves. lean: tipped towards the owner and to the side. spin: turns by itself, radians a second. swim: a slow wave runs down through it. */
export interface Figure { make(n: number, threads: number, steps: number): MindShape; lean: [number, number]; spin: number; swim: number; /** the mind looks from side to side; a round thing need not */ look: number }
type Put = (p: V3, n: V3, w: number, glow?: number) => void;
const TAU = Math.PI * 2, add = (a: V3, b: V3, k = 1): V3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], unit = (a: V3): V3 => { const l = Math.hypot(...a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, NONE: V3 = [0, 0, 0];
type Rnd = () => number;
const ball = (R: Rnd): V3 => { const z = R() * 2 - 1, a = R() * TAU, s = Math.sqrt(1 - z * z); return [s * Math.cos(a), z, s * Math.sin(a)]; }, bell = (R: Rnd): number => R() + R() + R() - 1.5;

/** Every figure: its own points, a few stars around it, and threads along which small lights run. */
const figure = (seed: number, point: (R: Rnd, put: Put, i: number) => void, thread: (R: Rnd, t: number) => (x: number) => V3) => (n: number, threads: number, steps: number): MindShape => {
  const R = random(seed), pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), w = new Float32Array(n), glow = new Float32Array(n), dots = new Float32Array(n * 2); let i = 0;
  const put: Put = (p, m, b, g = 0) => { if (i >= n) return; pos.set(p, i * 3); nor.set(m, i * 3); w[i] = b; glow[i] = g; i++; };
  while (i < n) if (R() < .02) { const d = ball(R), r = 1.35 + R() * 1.8; put([d[0] * r * 1.3, d[1] * r * .8, d[2] * r], NONE, .16, -1); } else point(R, put, i);
  for (let k = 0; k < n * 2; k++) dots[k] = R();
  const lines = new Float32Array(threads * (steps - 1) * 10); let o = 0;
  for (let t = 0; t < threads; t++) { const at = thread(R, t), own = R(); let p = at(0); for (let k = 1; k < steps; k++) { const q = at(k / (steps - 1)); lines.set([p[0], p[1], p[2], (k - 1) / (steps - 1), own, q[0], q[1], q[2], k / (steps - 1), own], o); o += 10; p = q; } }
  return { n, pos, nor, w, seed: dots, lines, glow };
};

// ---- a galaxy: two big arms, two faint ones, a warm middle
const arm = (r: number, k: number): number => k * Math.PI / 2 + Math.log(r / .12) * 2.35;
const galaxy = figure(11, (R, put) => {
  const q = R();
  if (q < .2) { const d = ball(R), r = .3 * R() ** 1.7; put([d[0] * r, d[1] * r * .62, d[2] * r], NONE, .75 * (1 - r * 1.6), .55 * (1 - r / .3) ** 1.5); return; }
  const r = .16 + .88 * R() ** .72, k = R() < .76 ? (R() < .5 ? 0 : 2) : R() < .5 ? 1 : 3, in_ = q < .72, wide = in_ ? .34 + .12 * r : 2.6, a = arm(r, k) + bell(R) * wide, near = in_ ? .95 : .6, knot = noise(Math.cos(a) * r * 9 + 5, 3, Math.sin(a) * r * 9 + 5), lane = in_ ? smooth(0, .07, Math.abs(a - arm(r, k) + .13)) : 1;
  put([Math.cos(a) * r, bell(R) * .035 * (1.3 - r), Math.sin(a) * r], NONE, near * (.62 + 1.1 * knot * knot) * (1.25 - .5 * r) * (.35 + .65 * lane), in_ && knot > .7 && R() < .12 ? .55 : 0);
}, (R) => { const k = Math.floor(R() * 4), a = .14 + R() * .7, b = a + .15 + R() * .4, off = bell(R) * 1.1; return (x) => { const r = a + (b - a) * x, h = arm(r, k) + off; return [Math.cos(h) * r, 0, Math.sin(h) * r]; }; });

// ---- a planet: land with lights of cities, a ring, a small moon
const BIG = .74, land = (d: V3): number => noise(d[0] * 2.1 + 7, d[1] * 2.1 + 3, d[2] * 2.1 + 11) * .7 + noise(d[0] * 5 + 1, d[1] * 5, d[2] * 5 + 4) * .3;
const planet = figure(23, (R, put) => {
  const q = R();
  if (q < .66) { let d = ball(R), h = land(d); for (let t = 0; t < 3 && h < .5; t++) { d = ball(R); h = land(d); } const on = h > .5, shore = 1 - smooth(0, .035, Math.abs(h - .5)), town = on && noise(d[0] * 13 + 3, d[1] * 13, d[2] * 13 + 8) > .74; put([d[0] * BIG, d[1] * BIG, d[2] * BIG], d, on ? .55 + .45 * shore : .2 + .3 * shore, town && R() < .35 ? .75 : 0); return; }
  if (q < .985) { const t = R(), r = .93 + .33 * t, gap = Math.abs(t - .58) < .05 ? 0 : 1, a = R() * TAU, b = .35 + .65 * noise(r * 60, 2, 5); if (gap) put([Math.cos(a) * r, bell(R) * .004, Math.sin(a) * r], NONE, .3 + b * .85); return; }
  const d = ball(R), m: V3 = [.86, .62, .5]; put(add(m, d, .07), d, .8);
}, (R) => { let a = ball(R), b = ball(R); for (let t = 0; t < 9 && land(a) < .5; t++) a = ball(R); for (let t = 0; t < 9 && land(b) < .5; t++) b = ball(R); return (x) => { const d = unit(add([a[0] * (1 - x), a[1] * (1 - x), a[2] * (1 - x)], b, x)), r = BIG * (1.01 + .2 * Math.sin(x * Math.PI)); return [d[0] * r, d[1] * r, d[2] * r]; }; });

// ---- a double helix: two strands and the steps between them
const HELIX = 1.14, WIND = 7.6, helixAt = (y: number, s: number, r = .31): V3 => { const a = y * WIND + s * 2.35; return [Math.cos(a) * r, y, Math.sin(a) * r]; };
const helix = figure(37, (R, put) => {
  const q = R(), fade = (y: number): number => smooth(HELIX, HELIX * .72, Math.abs(y));
  if (q < .62) { const y = (R() * 2 - 1) * HELIX, s = R() < .5 ? 0 : 1, c = helixAt(y, s), d = ball(R), bead = .5 + .5 * Math.sin(y * 60), r = .05 + .017 * bead; put(add(c, d, r), d, (.5 + .5 * bead) * fade(y)); return; }
  if (q < .94) { const m = 34, i = Math.floor(R() * m), y = ((i + .5) / m * 2 - 1) * HELIX, a = helixAt(y, 0), b = helixAt(y, 1), t = R(), d = ball(R), left = t < .5; if (Math.abs(t - .5) < .025) return; put(add(add([a[0] * (1 - t), y, a[2] * (1 - t)], [b[0], 0, b[2]], t), d, .02), d, .85 * fade(y), (left === (i % 3 !== 0) ? .42 : 0) * fade(y)); return; }
  const y = (R() * 2 - 1) * HELIX, a = R() * TAU, r = .4 + .5 * R(); put([Math.cos(a) * r, y, Math.sin(a) * r], NONE, .2 * fade(y));
}, (R) => { const s = R() < .5 ? 0 : 1, a = (R() * 2 - 1) * HELIX, b = Math.max(-HELIX, Math.min(HELIX, a + (R() - .5) * 1.4)), off = bell(R) * .03; return (x) => helixAt(a + (b - a) * x, s, .31 + off); });

// ---- a lotus: five rounds of petals around a warm heart
const ROUNDS: [number, number, number][] = [[14, 1.12, .2], [12, .98, .5], [10, .8, .82], [7, .58, 1.1], [5, .36, 1.32]];
const petal = (k: number, i: number, u: number, v: number): V3 => { const [m, len, up] = ROUNDS[k]!, a = (i + (k % 2) * .5) / m * TAU, half = Math.sin(Math.min(1, u * 1.02) ** .8 * Math.PI) ** .75 * len * (.2 + .03 * k), lift = up + u * u * (.55 - .1 * k), r = .07 + len * (Math.cos(lift) * u + .02), y = -.3 + len * Math.sin(lift) * u * .78 + v * v * half * .55, s = v * half; return [Math.cos(a) * r - Math.sin(a) * s, y, Math.sin(a) * r + Math.cos(a) * s]; };
const lotus = figure(41, (R, put) => {
  if (R() < .06) { const d = ball(R), r = .11 * Math.sqrt(R()); put([d[0] * r, -.2 + Math.abs(d[1]) * .13, d[2] * r], d, .9, .7); return; }
  let t = R() * 4.02, k = 0; for (const [, len] of ROUNDS) { if (t < len) break; t -= len; k++; } k = Math.min(4, k); const i = Math.floor(R() * ROUNDS[k]![0]), rim = R() < .3, u = Math.sqrt(R()) * .99 + .005, v = rim ? (R() < .5 ? -1 : 1) * (1 - R() * .05) : R() * 2 - 1, p = petal(k, i, u, v), nu = add(petal(k, i, Math.min(1, u + .01), v), p, -1), nv = add(petal(k, i, u, v + .02), p, -1), vein = .5 + .5 * Math.cos(v * 26);
  put(p, unit(cross(nv, nu)), rim ? 1 : .22 + .4 * vein * (1 - u * .5) + .25 * u, u < .16 && R() < .5 ? .35 : 0);
}, (R) => { const k = Math.floor(R() * 5), i = Math.floor(R() * ROUNDS[k]![0]), v = R() * 1.8 - .9; return (x) => petal(k, i, x * .98 + .01, v); });

// ---- a crystal: twenty faces, and a smaller one inside
const G = (1 + Math.sqrt(5)) / 2, CORNERS: V3[] = ([[-1, G, 0], [1, G, 0], [-1, -G, 0], [1, -G, 0], [0, -1, G], [0, 1, G], [0, -1, -G], [0, 1, -G], [G, 0, -1], [G, 0, 1], [-G, 0, -1], [-G, 0, 1]] as V3[]).map(unit);
const near = Math.hypot(...add(CORNERS[0]!, CORNERS[1]!, -1)) * 1.01, EDGES: [V3, V3][] = [], FACES: [V3, V3, V3][] = [];
for (let a = 0; a < 12; a++) for (let b = a + 1; b < 12; b++) { const far = (x: number, y: number): boolean => Math.hypot(...add(CORNERS[x]!, CORNERS[y]!, -1)) > near; if (far(a, b)) continue; EDGES.push([CORNERS[a]!, CORNERS[b]!]); for (let c = b + 1; c < 12; c++) if (!far(a, c) && !far(b, c)) FACES.push([CORNERS[a]!, CORNERS[b]!, CORNERS[c]!]); }
const crystal = figure(53, (R, put) => {
  const q = R(), inner = q > .72, size = inner ? .36 : .88, spot = (l: V3[], k: number[]): V3 => l.reduce<V3>((s, p, i) => add(s, p, k[i]! * size), [0, 0, 0]);
  if (q < .3 || q > .86) { const e = EDGES[Math.floor(R() * EDGES.length)]!, t = R(), p = spot(e, [1 - t, t]); put(add(p, ball(R), .009), unit(p), 1, inner ? .5 : Math.min(t, 1 - t) < .03 ? .7 : 0); return; }
  const f = FACES[Math.floor(R() * FACES.length)]!; let a = R(), b = R(); if (a + b > 1) { a = 1 - a; b = 1 - b; } const m = unit(add(add(f[0], f[1]), f[2])), bands = .5 + .5 * Math.sin((1 - Math.min(a, b, 1 - a - b) * 3) * 26); put(spot(f, [a, b, 1 - a - b]), m, inner ? .7 : .2 + .5 * bands * bands, inner ? .16 : 0);
}, (R) => { const c = CORNERS[Math.floor(R() * 12)]!, d = CORNERS[Math.floor(R() * 12)]!, e = EDGES[Math.floor(R() * EDGES.length)]!, out = R() < .5; return (x) => (out ? add([e[0][0] * (1 - x) * .88, e[0][1] * (1 - x) * .88, e[0][2] * (1 - x) * .88], e[1], x * .88) : [c[0] * .88 + (d[0] * .36 - c[0] * .88) * x, c[1] * .88 + (d[1] * .36 - c[1] * .88) * x, c[2] * .88 + (d[2] * .36 - c[2] * .88) * x]); });

// ---- a jellyfish: a bell with ribs, frills under it and long threads
const RIBS = 16, dome = (u: number, a: number): V3 => { const t = u * 1.72, r = .6 * Math.sin(t) * (1 + .035 * Math.cos(a * RIBS) * u); return [Math.cos(a) * r, .16 + .56 * Math.cos(t) - .02 * Math.cos(a * RIBS) * u, Math.sin(a) * r]; };
const strand = (i: number, m: number, x: number, r0: number, len: number): V3 => { const a = i / m * TAU + Math.sin(i * 5.1) * .1, r = r0 * (1 - .35 * x) + .07 * Math.sin(x * 9 + i * 2.3) * x, b = a + .35 * Math.sin(x * 5 + i * 1.7) * x; return [Math.cos(b) * r, .07 - x * len * (.75 + .25 * Math.sin(i * 7.7)), Math.sin(b) * r]; };
const jellyfish = figure(67, (R, put) => {
  const q = R();
  if (q < .55) { const u = Math.sqrt(R()), a = R() * TAU, p = dome(u, a), rib = Math.abs(Math.cos(a * RIBS / 2)) ** 6, rim = smooth(.93, 1, u); put(p, unit([Math.cos(a) * Math.sin(u * 1.72), Math.cos(u * 1.72), Math.sin(a) * Math.sin(u * 1.72)]), .16 + .6 * rib * u + .8 * rim, rim > .5 && R() < .07 ? .7 : 0); return; }
  if (q < .6) { const k = Math.floor(R() * 4), a = R() * TAU, r = .095 + .008 * bell(R), c = k / 4 * TAU + .4; put([Math.cos(c) * .17 + Math.cos(a) * r, .44 - .5 * r * Math.cos(a - c), Math.sin(c) * .17 + Math.sin(a) * r], NONE, .62, .05); return; } // the four rings one can see through the bell
  if (q < .8) { const i = Math.floor(R() * 5), x = R(), s = strand(i, 5, x, .17, .62), f = R() * TAU, r = .055 * (1 - x) * (1 + .5 * Math.sin(x * 40 + i)); put([s[0] + Math.cos(f) * r, s[1] + .05, s[2] + Math.sin(f) * r], NONE, .75 * (1 - .75 * x)); return; }
  const x = R(), i = Math.floor(R() * 28); put(add(strand(i, 28, x, .56, .95), ball(R), .005), NONE, 1 - .7 * x, x > .95 ? .4 : 0);
}, (R, t) => { const i = t % 28; if (R() < .6) return (x) => strand(i, 28, x, .56, .95); const a = R() * TAU; return (x) => dome(x, a); });

// ---- a tree: branches that split seven times, with leaves of light
interface Branch { a: V3; b: V3; r: number; tip: boolean }
const BRANCHES: Branch[] = []; { const R = random(83), grow = (a: V3, d: V3, len: number, r: number, k: number): void => { const b = add(a, d, len); BRANCHES.push({ a, b, r, tip: k >= 6 }); if (k >= 7) return; const m = k < 1 ? 4 : k < 3 ? 3 : 2, turn = R() * TAU; for (let i = 0; i < m; i++) { const side = unit(cross(d, unit([.3, .2, 1]))), up = cross(side, d), h = turn + i / m * TAU + (R() - .5) * .5, open = .42 + R() * .28; grow(b, unit(add(add([d[0] * Math.cos(open), d[1] * Math.cos(open) + .06, d[2] * Math.cos(open)], side, Math.cos(h) * Math.sin(open)), up, Math.sin(h) * Math.sin(open))), len * (.7 + R() * .14), r * .66, k + 1); } }; grow([0, -.8, 0], [0, 1, 0], .4, .062, 0); }
const TIPS = BRANCHES.filter((b) => b.tip), WOOD = BRANCHES.reduce<number[]>((l, b) => [...l, (l.at(-1) ?? 0) + b.r ** 1.25], []);
const tree = figure(97, (R, put) => {
  const q = R();
  if (q < .5) { const t = R() * WOOD.at(-1)!, b = BRANCHES[WOOD.findIndex((v) => v >= t)]!, x = R(), d = unit(cross(add(b.b, b.a, -1), ball(R))); put(add(add([b.a[0] * (1 - x), b.a[1] * (1 - x), b.a[2] * (1 - x)], b.b, x), d, b.r * (1 - .3 * x) * Math.sqrt(R())), NONE, .95); return; }
  if (q < .94) { const b = TIPS[Math.floor(R() * TIPS.length)]!, d = ball(R); put(add(b.b, d, .06 * R() ** .5), d, .3 + .6 * R(), R() < .05 ? .6 : 0); return; }
  const a = R() * TAU, r = .8 * Math.sqrt(R()); put([Math.cos(a) * r, -.78 + bell(R) * .01, Math.sin(a) * r], NONE, .4 * (1 - r));
}, (R) => { const b = BRANCHES[Math.floor(R() * BRANCHES.length)]!; return (x) => add([b.a[0] * (1 - x), b.a[1] * (1 - x), b.a[2] * (1 - x)], b.b, x); });

export const FIGURES: Record<Exclude<ShapeId, 'cosmos'>, Figure> = {
  brain: { make: mindShape, lean: [0, 0], spin: 0, swim: 0, look: 1 },
  galaxy: { make: galaxy, lean: [.92, -.3], spin: -.13, swim: 0, look: .45 },
  planet: { make: planet, lean: [.34, -.38], spin: .16, swim: 0, look: .4 },
  helix: { make: helix, lean: [.1, -1.12], spin: .42, swim: 0, look: .3 },
  lotus: { make: lotus, lean: [.72, 0], spin: .07, swim: .35, look: .4 },
  crystal: { make: crystal, lean: [.28, .16], spin: .24, swim: 0, look: .3 },
  jellyfish: { make: jellyfish, lean: [.4, .2], spin: .06, swim: 1, look: .6 },
  tree: { make: tree, lean: [.08, 0], spin: .09, swim: .12, look: .4 },
};

/** How it stands at this moment, as a 3 by 3 matrix, row by row: turned around its own axis, then leaned. */
export function stand(f: Figure, angle: number): number[] {
  const c = Math.cos(angle), s = Math.sin(angle), a = Math.cos(f.lean[0]), b = Math.sin(f.lean[0]), d = Math.cos(f.lean[1]), e = Math.sin(f.lean[1]), m = [[c, 0, s], [b * s, a, -b * c], [-a * s, b, a * c]];
  return [...[0, 1, 2].map((k) => d * m[0]![k]! - e * m[1]![k]!), ...[0, 1, 2].map((k) => e * m[0]![k]! + d * m[1]![k]!), ...m[2]!];
}
const turned = (m: number[], p: V3): V3 => [m[0]! * p[0] + m[1]! * p[1] + m[2]! * p[2], m[3]! * p[0] + m[4]! * p[1] + m[5]! * p[2], m[6]! * p[0] + m[7]! * p[1] + m[8]! * p[2]];
/** Where on this figure a thought lights up: the place on its surface next to where the mind has it, so the words beside it stand where they always do. */
export function placesOn(id: keyof typeof FIGURES, s: MindShape): { places: Record<Place, V3>; any(n: number, angle: number): V3 } {
  if (id === 'brain') return { places: PLACES, any: anywhere };
  const f = FIGURES[id], m = stand(f, 0), some = (k: number): V3 | undefined => { const i = (k * 7919) % s.n, p: V3 = [s.pos[i * 3]!, s.pos[i * 3 + 1]!, s.pos[i * 3 + 2]!]; return Math.hypot(...p) < 1.3 && s.w[i]! > .25 ? p : undefined; };
  const list = Array.from({ length: 1500 }, (_, k) => some(k + 1)).filter((p) => !!p).map((p) => turned(m, p));
  const places = Object.fromEntries(Object.entries(PLACES).map(([k, q]) => { let best = list[0]!, d = Infinity; for (const p of list) { const e = Math.hypot(p[0] - q[0] * .85, p[1] - q[1] * 1.1) - p[2] * .2; if (e < d) { d = e; best = p; } } return [k, best]; })) as Record<Place, V3>;
  return { places, any: (n, angle) => { const now = stand(f, angle); let q: V3 = places.plan; for (let k = 0; k < 12; k++) { const p = some(n * 31 + k * 101 + 1); if (!p) continue; q = turned(now, p); if (q[2] > -.05) break; } return q; } };
}
