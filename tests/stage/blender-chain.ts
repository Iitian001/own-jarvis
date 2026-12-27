/**
 * Spoken orders for a real Blender. The judge reads the true scene out of Blender itself (blender-judge.py) and the saved file on the disk, never what Jarvis says. Jarvis sees only the picture of the window, as on Windows.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Step } from './chain.ts';
import type { Seen, Stage } from './stage.ts';
import type { Task } from './tasks.ts';

type Mat = { name: string; color: [number, number, number]; metal: number; rough: number; glass: number; glowing: number };
export type Obj = { n: string; t: string; at: [number, number, number]; rot: [number, number, number]; size: [number, number, number]; sel?: boolean; act?: boolean; mat?: Mat; mods: { t: string }[]; smooth?: boolean; keys?: unknown };
export type Scene = { file: string; dirty: boolean; mode: string; frame: number; playing: boolean; windows: number; rendered: boolean; modal: string[]; last: string[]; view: { p: string; sh: string; turn: number[] }; obj: Obj[] };
type R = true | string; const is = (ok: boolean, or: string): R => ok || or;
const scene = (n: Seen): Scene | undefined => (n as Seen & { more?: { blend?: Scene } }).more?.blend, objs = (n: Seen): Obj[] => scene(n)?.obj ?? [], act = (n: Seen): Obj | undefined => objs(n).find((o) => o.act);
const tell = (o?: Obj): string => (o ? `${o.n} at ${o.at.map((v) => +v.toFixed(2)).join(' ')}, size ${o.size.map((v) => +v.toFixed(2)).join(' ')}, turn ${o.rot.map((v) => Math.round(v)).join(' ')}${o.mat ? `, colour ${o.mat.color.map((v) => v.toFixed(2)).join(' ')}` : ', no colour'}` : 'nothing is chosen'), near = (a: number, b: number, by = 0.03): boolean => Math.abs(a - b) <= by;
/** Colours in Blender's own numbers. */
const lin = (hex: string): number[] => [0, 2, 4].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }), has = (o: Obj | undefined, hex: string): boolean => !!o?.mat && lin(hex).every((v, i) => near(v, o.mat!.color[i]!, 0.05));

export const open: Step = { say: 'open Blender', settle: 40_000, right: (n) => is(/^Blender/.test(n.panes[0]?.app ?? '') && !!scene(n), `in front is ${n.panes[0]?.app ?? 'nothing'}`) };
/** One more thing of this kind than before, chosen, and (if given) with this colour and size. */
export const adds = (say: string, kind: RegExp, more: { hex?: string; size?: number } = {}): Step => ({ say, settle: 4000, right: (n, w) => { const o = act(n); return is(objs(n).length === objs(w).length + 1 && !!o && kind.test(o.n) && (!more.hex || has(o, more.hex)) && (!more.size || near(o.size[0], more.size)), `there were ${objs(w).length} things, now ${objs(n).length}; ${tell(o)}`); } });
export const moves = (say: string, by: [number, number, number]): Step => ({ say, settle: 3000, right: (n, w) => { const o = act(n), b = objs(w).find((x) => x.n === o?.n); return is(!!o && !!b && by.every((v, i) => near(o.at[i]! - b.at[i]!, v)), `before: ${tell(b)}; now: ${tell(o)}`); } });
export const sizes = (say: string, by: number): Step => ({ say, settle: 3000, right: (n, w) => { const o = act(n), b = objs(w).find((x) => x.n === o?.n); return is(!!o && !!b && o.size.every((v, i) => near(v / b.size[i]!, by)), `before: ${tell(b)}; now: ${tell(o)}`); } });
export const turns = (say: string, by: [number, number, number]): Step => ({ say, settle: 3000, right: (n, w) => { const o = act(n), b = objs(w).find((x) => x.n === o?.n); return is(!!o && !!b && by.every((v, i) => near(o.rot[i]! - b.rot[i]!, v, 0.5)), `before: ${tell(b)}; now: ${tell(o)}`); } });
export const paints = (say: string, hex: string): Step => ({ say, settle: 4000, right: (n) => is(has(act(n), hex), tell(act(n))) });
export const smooth: Step = { say: 'make it smooth', settle: 3000, right: (n) => is(act(n)?.smooth === true, `${tell(act(n))}, smooth: ${act(n)?.smooth}`) };
export const looks = (say: string, p: string): Step => ({ say, settle: 4000, right: (n) => is(scene(n)?.view.p === p, `the view is ${scene(n)?.view.p}`) });
export const picture = (say = 'render it'): Step => ({ say, settle: 60_000, right: (n) => is(scene(n)?.rendered === true, 'there is no finished picture') });
export const saves = (say: string, name: string): Step => ({ say, settle: 6000, right: (n) => { const f = scene(n)?.file ?? ''; return is(path.basename(f) === `${name}.blend` && !scene(n)!.dirty && fs.existsSync(f) && fs.readFileSync(f).subarray(0, 4).length === 4, `the file is "${f}"`); } });

const mods = (o?: Obj): string[] => (o?.mods ?? []).map((m) => String((m as unknown as string[])[0])), verts = (o?: Obj): number => (o as unknown as { verts?: number })?.verts ?? 0;
/** Judged by several facts at once: each is a sentence that must be true of the scene. */
const facts = (say: string, f: (n: Seen, w: Seen) => [string, boolean][], more: Partial<Step> = {}): Step => ({ say, settle: 8000, ...more, right: (n, w) => { const no = f(n, w).filter(([, ok]) => !ok).map(([t]) => t); return is(!no.length, `not so: ${no.join('; ')} (${tell(act(n))})`); } });
const count = (n: Seen, w: Seen, by: number): [string, boolean] => [`${by} more things (there were ${objs(w).length}, now ${objs(n).length})`, objs(n).length === objs(w).length + by];
/** The things fill 65 to 92 percent of the picture one way, nothing is cut off, and the camera really went somewhere. */
const framed = (say: string): Step => facts(say, (n, w) => { const f = (scene(n) as unknown as { fill?: { w: number; h: number; all: boolean } })?.fill, c = (x: Seen): string => JSON.stringify(objs(x).find((o) => o.t === 'CAMERA')?.at); return [['through the camera', scene(n)?.view.p === 'CAMERA'], ['the camera moved', c(n) !== c(w)], ['everything is inside', !!f?.all], [`it fills the picture (${f?.w} by ${f?.h})`, !!f && Math.max(f.w, f.h) >= 0.65 && Math.max(f.w, f.h) <= 0.92]]; });
const setup = (s: Stage): void => { s.extra = () => ({ blend: s.scene() }); };
const task = (what: string, ...steps: Step[]): Task => ({ what, setup, steps });
export const BLEND: Record<string, Task> = {
  /** The first one: the plain orders. */
  blender: task('Blender by voice', open, moves('move it up 2', [0, 0, 2]), adds('add a ball', /^Sphere/), moves('move it to the right 3', [3, 0, 0]), smooth, paints('colour it red', 'E01010'), sizes('make it twice as big', 2), adds('add a cone', /^Cone/), moves('move it left 3', [-3, 0, 0]), paints('colour it yellow', 'F0C010'), looks('look through the camera', 'CAMERA'), picture(), saves('save it as first try', 'first try')),
  /** For the film: a rocket and a planet between the stars, seen through the camera, flown around, rendered. */
  blenderscene: task('A rocket between the stars', open, { say: 'delete the cube', settle: 5000, press: 'Allow once', right: (n) => is(!!scene(n) && !objs(n).some((o) => o.n === 'Cube'), 'the cube is still there') },
    { say: 'show it with colours', settle: 12_000, right: (n) => is(scene(n)?.view.sh === 'MATERIAL', `shown as ${scene(n)?.view.sh}`) },
    facts('build a rocket', (n, w) => [count(n, w, 7), ['orange fire', has(act(n), 'F06010')]], { settle: 12_000 }), facts('build a planet with a ring', (n, w) => [count(n, w, 2), ['a golden ring', has(act(n), 'F0B030')]]),
    facts('make the background dark blue', (n) => [['a dark blue sky', lin('081050').every((v, i) => near(v, (scene(n) as unknown as { bg: number[] }).bg[i]!, 0.02))]]), facts('add stars', (n, w) => [count(n, w, 1), ['stars', objs(n).some((o) => /^Stars/.test(o.n))]]),
    facts('add a white light', (n, w) => [count(n, w, 1), ['a light', act(n)?.t === 'LIGHT']]), facts('make the light brighter', (n, w) => { const e = (x: Seen): number => Number((objs(x).filter((o) => o.t === 'LIGHT').at(-1) as unknown as { light: [string, number] } | undefined)?.light[1] ?? 0); return [['much more light', e(n) > e(w) * 1.7]]; }),
    adds('add a red ball', /^Sphere/, { hex: 'E01010' }), moves('move it to the left 4', [-4, 0, 0]), facts('make it glowing', (n) => [['it glows', (act(n)?.mat?.glowing ?? 0) > 1]]), framed('point the camera at everything'),
    facts('let the camera fly around it', (n) => [['the camera moves', !!objs(n).find((o) => o.t === 'CAMERA')?.keys]]), { say: 'play it', settle: 6000, right: (n) => is(scene(n)?.playing === true, 'it does not play') }, { say: 'stop the animation', settle: 4000, right: (n) => is(scene(n)?.playing === false, 'it still plays') },
    saves('save it as rocket', 'rocket'), picture('render a quick picture')),
  /** By hand, as a person builds: every part comes with Shift+A, its numbers and its colour. */
  blenderhand: task('A rocket by hand', open, { say: 'delete the cube', settle: 5000, press: 'Allow once', right: (n) => is(!!scene(n) && !objs(n).some((o) => o.n === 'Cube'), 'the cube is still there') },
    facts('build a rocket', (n, w) => [count(n, w, 7), ['orange fire', has(act(n), 'F06010')], ['a white body', objs(n).some((o) => /^Cylinder/.test(o.n) && has(o, 'F0F0F0'))], ['three red fins', objs(n).filter((o) => /^Cube/.test(o.n) && has(o, 'E01010')).length === 3], ['a light blue window', objs(n).some((o) => /^Sphere/.test(o.n) && has(o, '50B0F0'))]], { settle: 200_000 })),
  /** The same with "quickly": lines in Blender's console. */
  blenderquick: task('A rocket, quickly', open, { say: 'delete the cube', settle: 5000, press: 'Allow once', right: (n) => is(!!scene(n) && !objs(n).some((o) => o.n === 'Cube'), 'the cube is still there') },
    facts('build a rocket quickly', (n, w) => [count(n, w, 7), ['orange fire', has(act(n), 'F06010')]], { settle: 30_000 }), adds('add a red ball quickly', /^Sphere/, { hex: 'E01010' }), moves('quickly move it up 3', [0, 0, 3]), sizes('quickly make it twice as big', 2), paints('quickly colour it blue', '1040E0')),
  /** Harder and harder: each level has more in one sentence. */
  blenderhard: task('Blender, harder and harder', open,
    facts('add a red ball and move it up 3', (n, w) => [count(n, w, 1), ['a red ball', has(act(n), 'E01010')], ['3 up', near(act(n)?.at[2] ?? 0, 3)]]),
    facts('make it twice as big and make it metal and move it left 4', (n, w) => { const b = objs(w).find((x) => x.n === act(n)?.n); return [['twice as big', near(act(n)?.size[0] ?? 0, (b?.size[0] ?? 0) * 2)], ['metal', act(n)?.mat?.metal === 1], ['4 to the left', near(act(n)?.at[0] ?? 0, -4)], ['still red', has(act(n), 'E01010')]]; }),
    facts('select the cube and extrude the top by 2 and bevel it', (n, w) => { const c = objs(n).find((o) => o.n === 'Cube'), b = objs(w).find((o) => o.n === 'Cube'); return [['the cube is chosen', act(n)?.n === 'Cube'], ['it is higher', ((c as unknown as { dim: number[] })?.dim[2] ?? 0) > 3.5], ['it has soft edges', verts(c) > verts(b) + 20]]; }),
    facts('colour it gold and make it smooth and copy it to the right', (n, w) => [count(n, w, 1), ['gold', has(act(n), 'F0B030')], ['smooth', act(n)?.smooth === true]]),
    facts('ek neela gola banao aur isko upar 5 karo aur bada karo', (n, w) => [count(n, w, 1), ['blue', has(act(n), '1040E0')], ['5 up', near(act(n)?.at[2] ?? 0, 5)], ['bigger', (act(n)?.size[0] ?? 0) > 1.2]], { typed: true }),
    facts('make a row of five and make it spin', (n) => [['five in a row', mods(act(n)).includes('ARRAY')], ['it turns', !!act(n)?.keys]]),
    facts('build a snowman', (n, w) => [count(n, w, 9), ['the scarf is red', has(act(n), 'E01010')], ['seen through the camera', scene(n)?.view.p === 'CAMERA']], { settle: 12_000 }),
    facts('undo', (n, w) => [['the camera is where it was', JSON.stringify(objs(n).find((o) => o.t === 'CAMERA')?.at) !== JSON.stringify(objs(w).find((o) => o.t === 'CAMERA')?.at)], count(n, w, 0)]),
    facts('build a small house and make the background light blue and make the light much brighter', (n, w) => [count(n, w, 6), ['light blue sky', lin('50B0F0').every((v, i) => near(v, (scene(n) as unknown as { bg: number[] }).bg[i]!, 0.02))]], { settle: 15_000 }),
    picture('make a picture'), saves('save it as hard one', 'hard one')),
  blenderhindi: task('Blender in Hinglish', ...[open, adds('ek gola banao', /^Sphere/), moves('isko upar 2 karo', [0, 0, 2]), paints('isko laal karo', 'E01010'), adds('ek cube banao', /^Cube/), moves('daaye 3 le jao', [3, 0, 0]), sizes('isko bada karo', 1.5), looks('camera se dekho', 'CAMERA')].map((x) => ({ ...x, typed: true as const }))),
};
