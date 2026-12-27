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

const setup = (s: Stage): void => { s.extra = () => ({ blend: s.scene() }); };
const task = (what: string, ...steps: Step[]): Task => ({ what, setup, steps });
export const BLEND: Record<string, Task> = {
  /** The first one: the plain orders. */
  blender: task('Blender by voice', open, moves('move it up 2', [0, 0, 2]), adds('add a ball', /^Sphere/), moves('move it to the right 3', [3, 0, 0]), smooth, paints('colour it red', 'E01010'), sizes('make it twice as big', 2), adds('add a cone', /^Cone/), moves('move it left 3', [-3, 0, 0]), paints('colour it yellow', 'F0C010'), looks('look through the camera', 'CAMERA'), picture(), saves('save it as first try', 'first try')),
  /** For the film: a rocket at night over a planet, built, lit and rendered from spoken orders. All of it is in view of the camera at the end. */
  blenderscene: task('A rocket at night', open, { say: 'delete the cube', settle: 5000, press: 'Allow once', right: (n) => is(!!scene(n) && !objs(n).some((o) => o.n === 'Cube'), 'the cube is still there') },
    { say: 'build a rocket', settle: 12_000, right: (n, w) => is(objs(n).length === objs(w).length + 7 && has(act(n), 'F06010'), `there were ${objs(w).length} things, now ${objs(n).length}`) },
    { say: 'show it with colours', settle: 8000, right: (n) => is(scene(n)?.view.sh === 'MATERIAL', `shown as ${scene(n)?.view.sh}`) },
    adds('add a big blue ball', /^Sphere/, { hex: '1040E0', size: 2 }), moves('move it to the back 6', [0, 6, 0]), moves('move it to the left 5', [-5, 0, 0]),
    adds('add a yellow donut', /^Torus/, { hex: 'F0C010' }), sizes('make it twice as big', 2), moves('move it down 1', [0, 0, -1]),
    { say: 'make it metal', settle: 3000, right: (n) => is(act(n)?.mat?.metal === 1, tell(act(n))) },
    { say: 'make the background dark blue', settle: 3000, right: (n) => is(lin('081050').every((v, i) => near(v, (scene(n) as unknown as { bg: number[] }).bg[i]!, 0.02)), `the background is ${JSON.stringify((scene(n) as unknown as { bg: number[] }).bg)}`) },
    { say: 'make the light much brighter', settle: 3000, right: (n, w) => { const e = (x: Seen): number => Number((objs(x).find((o) => o.t === 'LIGHT') as unknown as { light: [string, number] } | undefined)?.light[1] ?? 0); return is(e(n) > e(w) * 1.5, `the light went from ${e(w)} to ${e(n)}`); } },
    looks('point the camera at everything', 'CAMERA'), picture(), saves('save it as rocket', 'rocket')),
  blenderhindi: task('Blender in Hinglish', ...[open, adds('ek gola banao', /^Sphere/), moves('isko upar 2 karo', [0, 0, 2]), paints('isko laal karo', 'E01010'), adds('ek cube banao', /^Cube/), moves('daaye 3 le jao', [3, 0, 0]), sizes('isko bada karo', 1.5), looks('camera se dekho', 'CAMERA')].map((x) => ({ ...x, typed: true as const }))),
};
