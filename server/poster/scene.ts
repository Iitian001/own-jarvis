/** What a poster looks like, as plain filled shapes in the order they are painted. Paint draws exactly these; nothing here touches the screen. */
export type P = [x: number, y: number];
type Box = [x: number, y: number, w: number, h: number];
export type Shape = { c: string; k: 'rect'; at: Box } | { c: string; k: 'oval'; at: Box } | { c: string; k: 'poly'; /** corners, in order */ p: P[] };
export type Line = { text: string; /** the middle of the line, and the top of its letters */ x: number; y: number; /** height of a capital letter, pixels */ cap: number; c: string; /** widest it may become */ max: number };
export const LAYOUTS = ['sunrise', 'meteor', 'storm', 'eclipse'] as const, MOODS = ['fire', 'ash', 'toxic', 'ice', 'night'] as const;
export type Layout = (typeof LAYOUTS)[number]; export type Mood = (typeof MOODS)[number];
export type Poster = { layout: Layout; mood: Mood; w: number; h: number; shapes: Shape[]; lines: Line[] };
export const W = 900, H = 1200;
/** sky: from the top down to the horizon. glow: from the outer ring to the middle. far, mid, near: ruins. */
type Look = { sky: [string, string, string, string]; glow: [string, string, string]; core: string; far: string; mid: string; near: string; title: string; second: string; spark: string };
const LOOKS: Record<Mood, Look> = {
  fire: { sky: ['#1a0b1e', '#5a1230', '#c8351f', '#ff9a3c'], glow: ['#e85a24', '#ff8a30', '#ffc15a'], core: '#fff1c4', far: '#8f2424', mid: '#4a1424', near: '#12070f', title: '#fff1c4', second: '#ffc15a', spark: '#ffd98a' },
  ash: { sky: ['#17191d', '#343a42', '#77736f', '#d8b48a'], glow: ['#a58a72', '#cfa57a', '#f0cf9c'], core: '#fff6df', far: '#5f5a58', mid: '#33343a', near: '#0d0e11', title: '#f6ead2', second: '#e0925a', spark: '#f0b070' },
  toxic: { sky: ['#071512', '#0f3b33', '#4d7f2e', '#d4d64a'], glow: ['#86a834', '#bccb42', '#e6e66e'], core: '#fbffd0', far: '#2f5d2f', mid: '#173a2c', near: '#04100d', title: '#f4ffc0', second: '#c8d84a', spark: '#eaff80' },
  ice: { sky: ['#07101f', '#12355b', '#3f7fa8', '#cfe6ea'], glow: ['#7fb2c8', '#a9d0da', '#d8eef0'], core: '#ffffff', far: '#3b6b8c', mid: '#1b3c59', near: '#050d18', title: '#f2fbff', second: '#9ed2e4', spark: '#e4f7ff' },
  night: { sky: ['#06060f', '#1b1540', '#5a2a6b', '#e0607a'], glow: ['#9a3f78', '#d85a80', '#ff9a90'], core: '#ffe9d8', far: '#4b2a5e', mid: '#251840', near: '#07050f', title: '#ffe9d8', second: '#ff9a90', spark: '#ffd0b8' },
};
const rgb = (c: string): number[] => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a: string, b: string, t: number): string => { const x = rgb(a), y = rgb(b); return '#' + x.map((v, i) => Math.round(v + (y[i]! - v) * t).toString(16).padStart(2, '0')).join(''); };
const along = (l: string[], t: number): string => { const k = Math.min(l.length - 2, Math.floor(t * (l.length - 1))); return mix(l[k]!, l[k + 1]!, t * (l.length - 1) - k); };
/** The same number gives the same poster. */
export const dice = (n: number) => { let s = (n * 2654435761) >>> 0 || 1; return (a = 0, b = 1): number => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return a + (s / 4294967296) * (b - a); }; };
type Dice = ReturnType<typeof dice>;
/** Even numbers: at half size every corner then lies on a whole screen pixel. */
const e = (n: number): number => Math.round(n / 2) * 2;
const rect = (c: string, x: number, y: number, w: number, h: number): Shape => ({ c, k: 'rect', at: [e(x), e(y), e(w), e(h)] }), oval = (c: string, x: number, y: number, r: number, ry = r): Shape => ({ c, k: 'oval', at: [e(x - r), e(y - ry), e(r * 2), e(ry * 2)] }), poly = (c: string, ...p: P[]): Shape => ({ c, k: 'poly', p: p.map(([x, y]) => [e(Math.max(0, Math.min(W, x))), e(Math.max(0, Math.min(H, y)))]) });

/** Bands from the top down. Each one reaches the bottom, so no gap can stay between two. */
const sky = (l: Look, to: number, n = 9): Shape[] => Array.from({ length: n }, (_, i) => rect(along(l.sky, i / (n - 1)), 0, i ? to * (i / n) ** 0.92 : 0, W, 0)).map((s) => { const a = (s as { at: number[] }).at; a[3] = H - a[1]!; return s; });
/** The outline of a broken city in one piece, from the left edge to the right one: towers with torn tops, gaps, a leaning one. */
function ruins(c: string, r: Dice, o: { base: number; low: number; high: number; wide: number; torn: number; /** keep free around here */ gap?: [number, number] }): Shape {
  const p: P[] = [[0, H]]; let x = 0;
  while (x < W) {
    const w = r(o.wide * 0.6, o.wide * 1.4), mid = x + w / 2, free = o.gap && mid > o.gap[0] && mid < o.gap[1], h = free ? r(8, 34) : r() < 0.2 ? r(14, 50) : r(o.low, o.high), top = o.base - h, x1 = Math.min(W, x + w), kind = r();
    if (free || h < 50) p.push([x, top + 10], [x + w * 0.4, top - 6], [x1, top + 12]);
    else if (kind < 0.3) p.push([x, top], [x + w * 0.3, top], [x + w * 0.42, top + o.torn], [x + w * 0.6, top + o.torn * 0.5], [x + w * 0.74, top + o.torn * 1.5], [x1, top + o.torn * 1.2]); // torn open
    else if (kind < 0.5) p.push([x, top + o.torn], [x1, top - o.torn * 0.4]); // the roof slid
    else if (kind < 0.7) p.push([x, top], [x + w * 0.45, top], [x + w * 0.45, top - o.torn * 1.8], [x + w * 0.53, top - o.torn * 1.8], [x + w * 0.53, top], [x1, top + 6]); // a mast
    else if (kind < 0.85) p.push([x + 8, top], [x + w * 0.5, top + o.torn * 0.8], [x + w * 0.7, top - 4], [x1 + 6, top + o.torn * 0.6]);
    else p.push([x, top], [x1, top]);
    p.push([x1, o.base + r(-10, 6)]); x = x1 + (r() < 0.5 ? r(6, 26) : 0); if (x < W && x > x1) p.push([x, o.base + r(-10, 6)]); if (W - x < 14) break;
  }
  p.push([W, p[p.length - 1]![1]], [W, H]); return poly(c, ...p);
}
/** Lit windows that stayed: small and few. */
const lights = (c: string, r: Dice, n: number, y0: number, y1: number): Shape[] => Array.from({ length: n }, () => rect(c, r(20, W - 40), r(y0, y1), 8, 12));
/** Birds far away: two thin wings. */
const bird = (c: string, x: number, y: number, s: number): Shape => poly(c, [x - s, y - s * 0.45], [x, y], [x + s, y - s * 0.55], [x, y + s * 0.3]);
/** Someone small, seen from behind, on the ground at y. */
const figure = (c: string, x: number, y: number, h: number): Shape[] => [poly(c, [x - h * 0.17, y], [x - h * 0.13, y - h * 0.45], [x - h * 0.17, y - h * 0.74], [x - h * 0.08, y - h * 0.82], [x + h * 0.08, y - h * 0.82], [x + h * 0.17, y - h * 0.74], [x + h * 0.14, y - h * 0.45], [x + h * 0.19, y], [x + h * 0.06, y], [x, y - h * 0.38], [x - h * 0.05, y]), oval(c, x, y - h * 0.9, h * 0.09, h * 0.1)];
/** A burning rock with its tail, flying down to the left. a: how steep. */
function meteor(l: Look, x: number, y: number, s: number, len: number, a = 0.85): Shape[] {
  const dx = Math.cos(a), dy = -Math.sin(a), nx = -dy, ny = dx, tail = (c: string, w: number, n: number, wob: number): Shape => poly(c, [x + nx * w - dx * w * 0.3, y + ny * w - dy * w * 0.3], [x + nx * w * 0.75 + dx * n * 0.45, y + ny * w * 0.75 + dy * n * 0.45], [x + nx * w * wob + dx * n * 0.62, y + ny * w * wob + dy * n * 0.62], [x + dx * n, y + dy * n], [x - nx * w * 0.35 + dx * n * 0.55, y - ny * w * 0.35 + dy * n * 0.55], [x - nx * w * 0.9 + dx * n * 0.3, y - ny * w * 0.9 + dy * n * 0.3], [x - nx * w - dx * w * 0.3, y - ny * w - dy * w * 0.3]);
  return [tail(l.glow[0], s * 1.25, len, 0.75), oval(l.glow[0], x, y, s * 1.3), tail(l.glow[1], s * 0.95, len * 0.8, 0.5), oval(l.glow[1], x, y, s * 1.08), tail(l.glow[2], s * 0.62, len * 0.55, 0.4), oval(l.glow[2], x - dx * s * 0.08, y - dy * s * 0.08, s * 0.86), oval(l.core, x - dx * s * 0.22, y - dy * s * 0.22, s * 0.6)];
}
const crack = (c: string, x: number, y: number, h: number, r: Dice, s = 1): Shape => { const l: P[] = [], b: P[] = []; let at = x; for (let i = 0; i <= 5; i++) { const w = 15 * s * (1 - i / 5.5), yy = y + (h * i) / 5, k = i % 2 ? r(26, 50) * s : -r(14, 40) * s; l.push([at - w, yy]); b.unshift([at + w, yy + (i < 5 ? 10 : 0)]); at += i % 2 ? k : k * 1.1; } return poly(c, ...l, ...b); };

const PAINT: Record<Layout, (l: Look, r: Dice) => { shapes: Shape[]; /** where the title stands: middle, and how high its letters may be */ y: number; cap: number; low?: boolean }> = {
  sunrise: (l, r) => { const y = 690, x = W / 2; return { y: 84, cap: 108, shapes: [...sky(l, 800), oval(mix(l.glow[0], l.sky[2], 0.45), x, y, 420), oval(l.glow[0], x, y, 350), oval(l.glow[1], x, y, 285), oval(l.glow[2], x, y, 225), oval(l.core, x, y, 170),
    ...[0, 1, 2, 3].map((i) => rect(mix(l.glow[1], l.glow[2], i % 2 ? 0.2 : 0.7), x - 176 + i * 9, y + 46 + i * 30, 352 - i * 18, 5 + i * 3)), ruins(l.far, r, { base: 860, low: 40, high: 170, wide: 74, torn: 18, gap: [390, 510] }), ruins(l.mid, r, { base: 960, low: 60, high: 230, wide: 96, torn: 26, gap: [330, 570] }), bird(l.mid, 300, 520, 22), bird(l.mid, 356, 488, 15), bird(l.mid, 640, 556, 18),
    ruins(l.near, r, { base: 1090, low: 50, high: 330, wide: 128, torn: 36, gap: [230, 690] }), ...lights(l.spark, r, 6, 1010, 1080), ...figure(l.near, x, 1096, 120)] }; },
  meteor: (l, r) => ({ y: 870, cap: 104, low: true, shapes: [...sky(l, 760), ...Array.from({ length: 16 }, () => { const s = r(2, 4.4); return oval(l.core, r(20, W - 20), r(20, 420), s); }), oval(mix(l.glow[0], l.sky[2], 0.5), 300, 800, 296, 130), oval(l.glow[0], 300, 800, 220, 92), oval(l.glow[1], 300, 800, 150, 60),
    ...meteor(l, 330, 470, 92, 690), ...[[690, 520, 13, 150], [780, 360, 9, 110], [120, 250, 10, 120], [560, 640, 8, 90]].flatMap(([x, y, s, n]) => meteor(l, x!, y!, s!, n!).filter((_, i) => i === 2 || i === 5)), ruins(l.far, r, { base: 800, low: 30, high: 130, wide: 66, torn: 16, gap: [210, 390] }), ruins(l.mid, r, { base: 840, low: 40, high: 170, wide: 92, torn: 24, gap: [170, 420] }), ruins(l.near, r, { base: 850, low: 14, high: 70, wide: 120, torn: 18 }), ...lights(l.spark, r, 7, 790, 830)] }),
  storm: (l, r) => { const cloud = (c: string, y: number, s: number, n: number): Shape[] => [rect(c, 0, 0, W, y), ...Array.from({ length: n }, (_, i) => { const x = Math.max(s + 2, Math.min(W - s - 2, (i + 0.5) * (W / n) + r(-20, 20))); return oval(c, x, y + r(-14, 16), s, s * r(0.5, 0.72)); })];
    return { y: 128, cap: 112, shapes: [...sky(l, 820, 8), oval(l.glow[1], W / 2, 830, 380, 130), oval(l.glow[2], W / 2, 830, 260, 78), ...cloud(mix(l.sky[1], l.sky[2], 0.35), 430, 122, 5), ...cloud(mix(l.sky[1], l.sky[0], 0.1), 380, 116, 5), ...cloud(mix(l.sky[0], l.sky[1], 0.35), 330, 104, 6), crack(l.core, 640, 440, 400, r, 1.15), crack(l.glow[2], 220, 420, 300, r, 0.7), crack(l.glow[2], 830, 410, 240, r, 0.55),
      ruins(l.far, r, { base: 880, low: 40, high: 190, wide: 76, torn: 20 }), ruins(l.mid, r, { base: 950, low: 60, high: 250, wide: 104, torn: 30, gap: [360, 560] }), ruins(l.near, r, { base: 1080, low: 40, high: 260, wide: 130, torn: 34, gap: [260, 640] }), ...lights(l.spark, r, 5, 1000, 1070), ...figure(l.near, 450, 1088, 104), poly(l.near, [494, 1088], [486, 1000], [452, 996], [470, 978], [494, 972], [520, 980], [534, 998], [496, 1000], [502, 1088])] }; },
  eclipse: (l, r) => { const x = W / 2, y = 590, R = 176, ray = (a: number, n: number, w: number): Shape => poly(l.glow[2], [x + Math.cos(a - w) * (R + 8), y + Math.sin(a - w) * (R + 8)], [x + Math.cos(a) * n, y + Math.sin(a) * n], [x + Math.cos(a + w) * (R + 8), y + Math.sin(a + w) * (R + 8)]);
    return { y: 78, cap: 100, shapes: [...sky(l, 920), oval(mix(l.glow[0], l.sky[1], 0.55), x, y, 300), oval(l.glow[0], x, y, 252), oval(l.glow[1], x, y, 216), ...Array.from({ length: 8 }, (_, i) => ray((i * Math.PI) / 4 + 0.3, i % 2 ? 280 : 330, 0.09)), oval(l.core, x, y, R + 16), oval(l.near, x, y, R),
      ruins(l.far, r, { base: 930, low: 40, high: 200, wide: 70, torn: 20, gap: [380, 520] }), ruins(l.mid, r, { base: 1010, low: 40, high: 210, wide: 100, torn: 26, gap: [300, 600] }), poly(l.near, [0, 1090], [150, 1050], [330, 1000], [450, 984], [580, 1002], [760, 1062], [W, 1100], [W, H], [0, H]), ...figure(l.near, x, 990, 132), poly(l.near, [742, 1080], [752, 930], [700, 868], [706, 862], [754, 904], [758, 820], [766, 820], [768, 896], [822, 836], [828, 842], [774, 930], [784, 1080])] }; },
};
/** Words into at most three lines of about the same length. */
export function wrap(text: string, max = 3): string[] {
  const w = text.trim().split(/\s+/).filter(Boolean); if (w.length < 2) return [w.join(' ')]; const all = w.join(' ').length, n = Math.min(max, w.length, all <= 11 ? 1 : all <= 24 ? 2 : 3); let best: string[] = [w.join(' ')], score = Infinity;
  const go = (i: number, left: number, acc: string[]): void => { if (left === 1) { const l = [...acc, w.slice(i).join(' ')], s = Math.max(...l.map((x) => x.length)); if (l.every(Boolean) && s < score) { score = s; best = l; } return; } for (let k = i + 1; k < w.length; k++) go(k, left - 1, [...acc, w.slice(i, k).join(' ')]); }; go(0, n, []); return best;
}
export type Ask = { title: string; second?: string; layout?: Layout; mood?: Mood; /** '#rrggbb' instead of the usual ones, for the sky from the top down */ colours?: string[]; seed?: number; /** the owner's own picture is the background */ photo?: boolean };
/** width: how wide a line is, for letters with capitals one pixel high. */
export function design(a: Ask, width: (s: string) => number): Poster {
  const seed = a.seed ?? 1, r = dice(seed + 7), layout = a.layout ?? LAYOUTS[(seed - 1) % 4]!, mood = a.mood ?? (['fire', 'night', 'toxic', 'ash', 'fire', 'ice'] as const)[(seed - 1) % 6]!; let l = LOOKS[mood];
  if (a.colours?.length) { const c = a.colours, s = [0, 1 / 3, 2 / 3, 1].map((t) => (c.length === 1 ? mix('#0a0a12', c[0]!, 0.15 + t * 0.85) : along(c, t))) as Look['sky']; l = { ...l, sky: s, glow: [mix(s[2], s[3], 0.5), mix(s[3], '#ffffff', 0.2), mix(s[3], '#ffffff', 0.5)], core: mix(s[3], '#ffffff', 0.88), far: mix(s[1], s[2], 0.4), mid: mix(s[0], s[1], 0.6), near: mix(s[0], '#000000', 0.65), title: mix(s[3], '#ffffff', 0.88), second: mix(s[3], '#ffffff', 0.45), spark: mix(s[3], '#ffffff', 0.6) }; }
  const p = PAINT[layout](l, r), rows = wrap(a.title.toUpperCase()); let shapes = p.shapes, y = p.y, low = p.low;
  if (a.photo) { shapes = [ruins(l.near, r, { base: 880, low: 20, high: 120, wide: 120, torn: 24 })]; y = 890; low = true; }
  const max = W - 110, cap = Math.min(p.cap, ...rows.map((t) => max / width(t)), (low ? (a.second ? 214 : 260) : 250) / (rows.length * 1.2)), step = cap * 1.2, lines = rows.map((text, i): Line => ({ text, x: W / 2, y: Math.round(y + i * step), cap, c: l.title, max }));
  if (a.second) { const t = a.second.toUpperCase(), s = Math.min(26, max / width(t)); lines.push({ text: t, x: W / 2, y: low ? Math.round(y + rows.length * step + 14) : 1138, cap: s, c: l.second, max }); }
  return { layout, mood, w: W, h: H, shapes, lines };
}
