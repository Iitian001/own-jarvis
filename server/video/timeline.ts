/** Pure arithmetic: from the plan and what is in the files to frames, views and pieces. Nothing here touches a file, so all of it can be tested at once. */
import { BadPlan, MOST, SHAPES, type ClipPlan, type Move, type Plan } from './plan.ts';
import type { Fps, Source } from './files.ts';

export type Rect = { x: number; y: number; w: number; h: number };
/** The camera goes from one view to another in the frames a to b of its part. Equal views: it stands. */
export type Span = { a: number; b: number; from: Rect; to: Rect; /** the whole way, of which this may be only a part */ t0: number; t1: number; even?: boolean };
/** A stretch without a cut in it. One clip gives one part, or several when its pauses are taken out. */
export type Part = {
  clip: number; what: 'video' | 'still' | 'colour'; src?: Source; colour?: string; from: number; speed: number; frames: number; /** first frame in the finished video */ start: number; /** frames that lie over the end of the part before */ fade: number;
  box: Rect; fit: 'fill' | 'whole' | 'window'; spans: Span[]; volume: number;
};
export type Frame = { w: number; h: number; fps: Fps };
export const seconds = (frames: number, f: Fps): number => (frames * f.d) / f.n, framesOf = (s: number, f: Fps): number => Math.round((s * f.n) / f.d);
const even = (n: number): number => Math.max(2, Math.round(n / 2) * 2);

/** Size and speed of the result. "small" is for messages, a draft for one look. */
export function frameOf(p: Plan, first: Source | undefined): Frame {
  let [w, h] = p.shape === 'same' && first ? [first.w, first.h] : (() => { const [a, b] = SHAPES[p.shape === 'same' ? 'wide' : p.shape]; return a > b ? [Math.round((1080 * a) / b), 1080] : [1080, Math.round((1080 * b) / a)]; })();
  const short = Math.min(w, h), most = p.draft ? 480 : p.quality === 'small' ? 720 : p.quality === 'normal' && p.shape === 'same' ? 1440 : 2160, k = Math.min(1, most / short, 3840 / Math.max(w, h)); w *= k; h *= k;
  let fps: Fps = p.fps ? { n: p.fps, d: 1 } : first?.fps ?? { n: 30, d: 1 }; if (p.draft || p.quality === 'small') while (fps.n / fps.d > 31) fps = { n: fps.n / 2, d: fps.d }; return { w: even(w), h: even(h), fps };
}
/** An upright video in the shape of a phone. The app that shows it lays its own buttons over the upper 220 and the lower 420 of 1920 lines, so no words stand there. */
export const phone = (f: Frame): boolean => f.h / f.w > 1.5;
/** What stands above a window: a row of steps, and a small note. */
export type Above = { steps: boolean; note: boolean };
export const above = (p: Plan): Above => ({ steps: !!p.steps, note: p.titles.some((t) => t.place === 'foot') });
/** The lines of a video with a window, as parts of its height: the titles, then the steps and the note when there are any, then the picture down to almost the end. So nothing covers the picture. */
export const header = (f: Frame, o: Above): { from: number; to: number; row: number; note: number; window: number } => { const [to, row, note, window] = (phone(f) ? (o.steps ? (o.note ? [0.2, 0.225, 0.256, 0.271] : [0.205, 0.232, 0, 0.262]) : o.note ? [0.205, 0, 0.222, 0.238] : [0.222, 0, 0, 0.23]) : o.steps ? (o.note ? [0.12, 0.15, 0.19, 0.212] : [0.135, 0.166, 0, 0.2]) : o.note ? [0.125, 0, 0.148, 0.17] : [0.15, 0, 0, 0.16]) as [number, number, number, number]; return { from: phone(f) ? 0.117 : 0.025, to, row, note, window }; };
/** Where the picture stands: all of the frame, as much as keeps its shape, or a window with the titles above it. */
export function boxOf(fit: Part['fit'], f: Frame, s: { w: number; h: number }, window = '4:5', top: Above = { steps: false, note: false }): Rect {
  if (fit === 'window') { const y = f.h * header(f, top).window, room = f.h * 0.975 - y, [a, b] = window.split(':').map(Number) as [number, number], h = Math.min(even(room), even((f.w * b) / a)); return { x: 0, y: even(y + Math.max(0, (Math.min(room, f.h * 0.72) - h) / 2)), w: f.w, h }; }
  if (fit === 'fill') return { x: 0, y: 0, w: f.w, h: f.h }; const k = Math.min(f.w / s.w, f.h / s.h), w = Math.min(f.w, even(s.w * k)), h = Math.min(f.h, even(s.h * k)); return { x: even((f.w - w) / 2 + 0.01), y: even((f.h - h) / 2 + 0.01), w, h };
}
/** The part of the source that is seen: the largest piece in the shape of the box, made smaller by the zoom, never over the edge. */
export function rectOf(m: Pick<Move, 'x' | 'y' | 'zoom'>, s: { w: number; h: number }, box: Rect): Rect {
  const a = box.w / box.h, w = Math.min(s.w, s.h * a) / m.zoom, h = w / a, stay = (v: number, most: number) => Math.min(Math.max(0, v), Math.max(0, most)); return { x: stay(m.x * s.w - w / 2, s.w - w), y: stay(m.y * s.h - h / 2, s.h - h), w, h };
}
export const mix = (a: Rect, b: Rect, u: number): Rect => ({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u, w: a.w + (b.w - a.w) * u, h: a.h + (b.h - a.h) * u });
export const ease = (u: number, linear = false): number => { const v = Math.min(1, Math.max(0, u)); return linear ? v : (1 - Math.cos(Math.PI * v)) / 2; };
const same = (a: Rect, b: Rect): boolean => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.w - b.w) < 0.01;
/** The camera of one part. `at` are frames of this part and may lie before it: then the camera is already on its way, or there. */
export function camera(moves: { at: number; over: number; to: Rect }[], start: Rect, frames: number, linear = false): Span[] {
  const out: Span[] = []; let here = start, t = -Infinity; const add = (s: Span): void => { const a = Math.max(0, Math.round(s.a)), b = Math.min(frames, Math.round(s.b)); if (b > a) out.push({ ...s, a, b }); };
  for (const [i, m] of moves.entries()) {
    const end = moves[i + 1]?.at ?? Infinity, there = m.at + m.over; if (m.at > t) add({ a: t, b: m.at, from: here, to: here, t0: 0, t1: 1 });
    if (m.over > 0 && !same(here, m.to)) { add({ a: m.at, b: Math.min(there, end), from: here, to: m.to, t0: m.at, t1: there, ...(linear ? { even: true } : {}) }); if (end < there) { here = mix(here, m.to, ease((end - m.at) / m.over, linear)); t = end; continue; } }
    here = m.to; t = Math.max(m.at, m.over > 0 ? there : m.at); if (t > end) t = end;
  }
  if (frames > t) add({ a: t, b: frames, from: here, to: here, t0: 0, t1: 1 }); return out;
}
const PICTURE_MOVES: Record<string, [Partial<Move>, Partial<Move>]> = { in: [{ zoom: 1 }, { zoom: 1.14 }], out: [{ zoom: 1.14 }, { zoom: 1 }], left: [{ zoom: 1.14, x: 1 }, { zoom: 1.14, x: 0 }], right: [{ zoom: 1.14, x: 0 }, { zoom: 1.14, x: 1 }] };

/** What a clip shows: its file, or for a drawn one the video we made of it. `cuts`: the pieces with words in them, when the pauses go. */
export type Ready = { src?: Source; cuts?: { from: number; to: number }[] };
export function lay(p: Plan, ready: Ready[], f: Frame): { parts: Part[]; frames: number; /** where each clip begins, and the end of the last */ starts: number[]; notes: string[] } {
  const parts: Part[] = [], starts: number[] = [], notes: string[] = []; let at = 0; const beat = !!p.music?.onBeat;
  for (const [i, c] of p.clips.entries()) {
    const src = ready[i]!.src, mine: Omit<Part, 'start' | 'fade'>[] = [];
    if (c.type === 'video') {
      const all = src!.seconds, grid = (s: number) => Math.round((s * src!.fps.n) / src!.fps.d) * (src!.fps.d / src!.fps.n); if (c.from >= all) throw new BadPlan(`Clip ${i + 1}: "${src!.name}" is only ${all.toFixed(1)} s long, so it cannot begin at ${c.from}.`); if (c.to !== undefined && c.to > all + 0.5) throw new BadPlan(`Clip ${i + 1}: "${src!.name}" is only ${all.toFixed(1)} s long, so it cannot go to ${c.to}.`);
      for (const k of ready[i]!.cuts ?? [{ from: c.from, to: Math.min(c.to ?? all, all) }]) mine.push(filmed(i, c, src!, grid(k.from), Math.max(1, framesOf((k.to - k.from) / c.speed, f.fps)), f, above(p)));
    } else if (c.type === 'picture') mine.push(still(i, c, src!, Math.max(1, framesOf(c.seconds, f.fps)), f, above(p)));
    else if (c.type === 'colour') mine.push({ clip: i, what: 'colour', colour: c.colour, from: 0, speed: 1, frames: Math.max(1, framesOf(c.seconds, f.fps)), box: { x: 0, y: 0, w: f.w, h: f.h }, fit: 'fill', spans: [], volume: 0 });
    else { const box = { x: 0, y: 0, w: f.w, h: f.h }, n = Math.max(1, framesOf(c.seconds, f.fps)), whole = { x: 0, y: 0, w: src!.w, h: src!.h }; mine.push({ clip: i, what: 'video', src: src!, from: 0, speed: 1, frames: n, box, fit: 'fill', spans: [{ a: 0, b: n, from: whole, to: whole, t0: 0, t1: 1 }], volume: 0 }); }
    let n = mine.reduce((a, x) => a + x.frames, 0);
    const prev = parts.at(-1), fade = c.fade && prev ? Math.min(framesOf(c.fade, f.fps), Math.floor(prev.frames / 2), Math.floor(mine[0]!.frames / 2)) : 0;
    // On the beat: the last part gives or takes a little, measured from the start of the video, so it never drifts. Where the file has no more to give, it takes.
    if (beat) { const l = mine.at(-1)!, spare = c.type === 'video' && l.src ? Math.floor(framesOf((l.src.seconds - l.from) / l.speed, f.fps)) - l.frames : drawn(c) ? 0 : Infinity, from = at - fade, k = Math.round(seconds(from + n, f.fps) * 2), to = (b: number): number => framesOf(b / 2, f.fps) - from - n; let want = to(k); if (want > spare) want = to(k - 1); if (n + want >= framesOf(0.25, f.fps) && l.frames + want > 0) { stretch(l, l.frames + want); n += want; } }
    at -= fade; starts.push(at); for (const [k, x] of mine.entries()) { parts.push({ ...x, start: at, fade: k === 0 ? fade : 0 }); at += x.frames; }
  }
  starts.push(at); if (seconds(at, f.fps) > MOST.seconds) throw new BadPlan(`That would be ${Math.round(seconds(at, f.fps) / 60)} minutes. I make at most ${MOST.seconds / 60}.`); return { parts, frames: at, starts, notes };
}
const drawn = (c: ClipPlan): boolean => c.type === 'scene' || c.type === 'drawing';
const stretch = (p: Omit<Part, 'start' | 'fade'>, frames: number): void => { p.spans = p.spans.filter((s) => s.a < frames).map((s, i, l) => (i === l.length - 1 ? { ...s, b: same(s.from, s.to) ? frames : Math.min(s.b, frames) } : s)); const l = p.spans.at(-1); if (l && l.b < frames) p.spans.push({ a: l.b, b: frames, from: l.to, to: l.to, t0: 0, t1: 1 }); p.frames = frames; };
function filmed(clip: number, c: Extract<ClipPlan, { type: 'video' }>, src: Source, from: number, frames: number, f: Frame, top: Above): Omit<Part, 'start' | 'fade'> {
  const box = boxOf(c.fit, f, src, c.window, top), to = (m: Pick<Move, 'x' | 'y' | 'zoom'>) => rectOf(m, src, box), local = (s: number) => framesOf((s - from) / c.speed, f.fps), quiet = c.speed !== 1 && !c.keepSound;
  // The first view holds from the beginning when it only says how things stand; a move that takes time begins where it says.
  const view = c.view[0] && c.view[0].over === 0 && c.view[0].at === 0 ? [{ ...c.view[0], at: from }, ...c.view.slice(1)] : c.view;
  return { clip, what: 'video', src, from, speed: c.speed, frames, box, fit: c.fit, spans: camera(view.map((m) => ({ at: local(m.at), over: framesOf(m.over, f.fps), to: to(m) })), to({ x: 0.5, y: 0.5, zoom: 1 }), frames), volume: src.hasSound && !quiet ? c.volume : 0 };
}
function still(clip: number, c: Extract<ClipPlan, { type: 'picture' }>, src: Source, frames: number, f: Frame, top: Above): Omit<Part, 'start' | 'fade'> {
  const box = boxOf(c.fit, f, src, c.window, top), to = (m: Partial<Move>) => rectOf({ x: 0.5, y: 0.5, zoom: 1, ...m }, src, box), slow = c.view.length ? undefined : PICTURE_MOVES[c.move];
  const spans = slow ? camera([{ at: 0, over: frames, to: to(slow[1]) }], to(slow[0]), frames, true) : camera(c.view.map((m) => ({ at: framesOf(m.at, f.fps), over: framesOf(m.over, f.fps), to: to(m) })), to({}), frames); return { clip, what: 'still', src, from: 0, speed: 1, frames, box, fit: c.fit, spans, volume: 0 };
}
/** One call of ffmpeg: a stretch of one part in which the camera stands or makes one move. `over`: the part that comes in lies over it, and `done` frames of the change are behind us. */
export type Piece = { start: number; frames: number; from: [Part, number]; over?: [Part, number]; done: number };
export function pieces(parts: Part[], /** a longer stretch is cut in two, so that they can be drawn side by side */ most: number): Piece[] {
  const out: Piece[] = [], turns = (p: Part, from: number, to: number): number[] => p.spans.map((s) => s.a).filter((a) => a > from && a < to).map((a) => a - from);
  for (const [i, p] of parts.entries()) {
    if (p.fade) { const b = parts[i - 1]!, at = b.frames - p.fade, marks = [...new Set([0, ...turns(b, at, b.frames), ...turns(p, 0, p.fade), p.fade])].sort((x, y) => x - y); for (let k = 0; k + 1 < marks.length; k++) out.push({ start: p.start + marks[k]!, frames: marks[k + 1]! - marks[k]!, from: [b, at + marks[k]!], over: [p, marks[k]!], done: marks[k]! }); }
    const end = p.frames - (parts[i + 1]?.fade ?? 0), marks = [p.fade, ...turns(p, p.fade, end).map((a) => a + p.fade), end];
    for (let k = 0; k + 1 < marks.length; k++) { const n = marks[k + 1]! - marks[k]!, many = p.what === 'video' ? Math.ceil(n / most) : 1; for (let j = 0; j < many; j++) { const a = marks[k]! + Math.round((n * j) / many), b = marks[k]! + Math.round((n * (j + 1)) / many); if (b > a) out.push({ start: p.start + a, frames: b - a, from: [p, a], done: 0 }); } }
  } return out;
}
