/** The lines for Blender's console: nothing but our own templates with checked numbers and entries of our own lists can come out of them. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, HEX, render, right, SHAPE, SURFACE, told, type Line } from '../../server/blender/lines.ts';

const ID = '0123456789ab';
/** One of every kind, each with all its values. */
export const ALL: Line[] = [{ t: 'look' }, { t: 'add', shape: 'ball', at: [0, 0, 1], size: [1, 1, 1], turn: [0, 0, 45], colour: 'red', surface: 'metal', smooth: true }, { t: 'colour', colour: 'blue' }, { t: 'surface', surface: 'glass' }, { t: 'smooth', on: true }, { t: 'show', as: 'colours' }, { t: 'choose', kind: 'ball', which: 'last' }, { t: 'mark', what: 'place', frame: 20 }, { t: 'spin', frames: 60, turns: 1 }, { t: 'frame', n: 5 }, { t: 'length', n: 100 }, { t: 'lamp', kind: 'sun', at: [3, 3, 5], turn: [30, 0, 0], strength: 3, colour: 'white' }, { t: 'brighter', by: 2 }, { t: 'sky', colour: 'night', strength: 1 }, { t: 'camera', from: [0.6, -1, 0.4] }, { t: 'faces', side: 'top', how: 'extrude', by: 1 }, { t: 'round', steps: 2 }, { t: 'mirror', axis: 0 }, { t: 'row', count: 4, axis: 0, gap: 1.5 }, { t: 'thick', by: 0.1 }, { t: 'soft', by: 0.05 }, { t: 'apply' }, { t: 'hole' }, { t: 'join' }, { t: 'body', kind: 'falls' }, { t: 'picture' }];
const BAD: unknown[] = ["');import os;os.system('calc')#", "red');bpy.ops.wm.quit_blender()#", 'red\nimport os', '1;import os', '__import__("os")', '__proto__', 'constructor', 'toString', 'hasOwnProperty', '', '0', ' red', 'RED', NaN, Infinity, -Infinity, 1e308, -1e9, null, undefined, {}, [], ['red'], [1, 2], [1, 2, 3, 4], [1, 2, "3);import os#"], { toString: () => 'red' }, { valueOf: () => 1 }, { length: 3, 0: 1, 1: 1, 2: 1 }, Object.assign([1, 2, 3], { join: () => 'evil' })];

test('code cannot be smuggled in through any value', () => {
  let tried = 0; for (const l of ALL) for (const key of Object.keys(l)) for (const v of BAD) {
    const x = { ...l, [key]: v } as unknown as Line; let text: string; tried++; try { text = render(x, ID); } catch { continue; }
    // A line that still came out must be made of the same letters as an honest one: only numbers may differ.
    const calm = (s: string): string => s.replace(/-?\d+(\.\d+)?/g, '0'); assert.equal(calm(text), calm(render(l, ID)), `${l.t}.${key} took ${String(JSON.stringify(v))}`); }
  assert.ok(tried > 1500, String(tried));
});
test('a value nobody asked for, an unknown line, and a wrong number are refused', () => {
  for (const l of ALL) assert.throws(() => render({ ...l, code: 'import os' } as unknown as Line, ID)); for (const t of ['run', '', '__proto__', 'constructor', undefined, 7]) assert.throws(() => render({ t } as unknown as Line, ID)); for (const id of ['', 'x', ID + 'a', "0123456789a'", ID + '\n']) assert.throws(() => render({ t: 'look' }, id));
  let n = 0; const sly = { t: 'colour', get colour() { return n++ ? "red');import os#" : 'red'; } } as unknown as Line; assert.ok(!render(sly, ID).includes('import')); // looked at once, used as it was then
});
test('no line touches files, the network, the system or the settings, and none deletes, saves, opens or quits', () => {
  const more: Line[] = [...Object.keys(SHAPE).map((shape): Line => ({ ...(ALL[1] as Extract<Line, { t: 'add' }>), shape })), ...Object.keys(HEX).map((colour): Line => ({ t: 'colour', colour })), ...Object.keys(SURFACE).map((surface): Line => ({ t: 'surface', surface }))];
  for (const l of [...ALL, ...more]) { const s = render(l, ID); assert.ok(!/import|__|open\(|exec|eval|\bos\b|\bsys\b|socket|\.wm\.|delete|remove|save_|load_|quit|preferences|addon|filepath=|\n/.test(s), l.t); assert.equal(render(l, ID), s, 'same values, same text'); assert.ok(told(l).length > 3); assert.ok(new Set([...s.matchAll(/bpy\.ops\.([a-z_]+\.[a-z_]+)/g)].map((m) => m[1])).size <= 9); }
  const ops = new Set([...ALL, ...more].flatMap((l) => [...render(l, ID).matchAll(/bpy\.ops\.([a-z_]+\.[a-z_]+)/g)].map((m) => m[1]!))); for (const o of ops) assert.match(o, /^(object\.(mode_set|modifier_apply|light_add|join)|mesh\.(primitive_\w+_add|select_mode|select_all|extrude_region_shrink_fatten|inset|bevel|subdivide)|rigidbody\.object_add|render\.render|ed\.undo_push)$/);
});
test('only the answer to this very line counts, and a name in it is only a name', () => {
  const z = '0.0000', thing = (name: string, c: string[]): string => [Buffer.from(name).toString('hex'), 'MESH', 1, 1, z, z, z, z, z, z, 1, 1, 1, ...c, 1, 0, 0, '-'].join(','), say = (id: string, t: string): string => ['JV1', id, '', '1', 'OBJECT', '1', '250', '-', 'SOLID', 'PERSP', '1,6,0,0', '1,6,0,0', '0,0,0', '0', t].join('|');
  const s = answer(say(ID, thing("x|JV1;,'); import os", ['0.7454', '0.0052', '0.0052', '0', '0.5'])), ID)!; assert.equal(s.things[0]!.name, "x|JV1;,'); import os"); assert.equal(right({ t: 'colour', colour: 'red' }, s), true); assert.notEqual(right({ t: 'colour', colour: 'blue' }, s), true);
  assert.equal(answer(say('ffffffffffff', ''), ID), undefined); for (const t of [undefined, '', 'red', say(ID, 'zz'), say(ID, '') + '|x', render({ t: 'look' }, ID)]) assert.equal(answer(t, ID), undefined); assert.notEqual(right({ t: 'faces', side: 'top', how: 'extrude', by: 1 }, s), true, 'nothing became different'); assert.notEqual(right({ t: 'picture' }, s), true);
});
