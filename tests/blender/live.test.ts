/** The lock inside Blender (live.py): what a building step may say. It runs in a real Blender without a window; without Blender it is skipped. */
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { test } from 'node:test';
import { findBlender } from '../../server/blender/module.ts';

const exe = findBlender(), verdicts = (codes: string[]): (string | null)[] => { const r = spawnSync(exe!, ['--background', '--factory-startup', '--python', path.join(import.meta.dirname, '../../server/blender/live.py'), '--', '--check'], { input: JSON.stringify(codes), encoding: 'utf8', timeout: 240_000 }), l = r.stdout.split('\n').find((x) => x.startsWith('CHECK ')); assert.ok(l, r.stdout + r.stderr); return JSON.parse(l.slice(6)) as (string | null)[]; };
const GOOD = ['import bpy, math, random\nfor i in range(9):\n o = bpy.data.objects.new("a", bpy.data.meshes.new("a")); bpy.context.scene.collection.objects.link(o); o.location.x = math.sin(i)', 'import bpy as b\nfrom mathutils import Vector\nb.ops.mesh.primitive_cube_add(size=2)\nD = b.data\nsetattr(b.context.scene, "frame_end", 240)', 'import bmesh, bpy\nm = bmesh.new(); bmesh.ops.create_cube(m, size=1)', 'def f(x): return x * 2\nprint(f(2))'];
const BAD = ['import os', 'import sys as math', 'from subprocess import run', 'import bpy.utils', 'open("x","w")', 'exec("1")', '__import__("os")', '().__class__', 'import random\nrandom._os', 'import bpy\nbpy.app.timers.register(f)', 'import bpy\nx = bpy\nx.utils', 'import bpy\nbpy.ops.wm.quit_blender()', 'import bpy\nbpy.ops.wm.open_mainfile()', 'import bpy\no = bpy.ops\no.wm.quit_blender()', 'import bpy\nbpy.ops.script.python_file_run()', 'import bpy\nbpy.ops.export_scene.gltf()', 'import bpy\nbpy.ops.render.render(write_still=True)', 'import bpy\nbpy.context.scene.render.filepath = "C:/x"', 'import bpy\nbpy.data.libraries.load("x")', 'import bpy\nbpy.data.images["a"].save()', 'import bpy\nbpy.data.texts["a"].as_module()', 'import bpy\nbpy.context.preferences.addons', 'import bpy\ngetattr(bpy.data, "lib" + "raries")', 'import bpy\ngetattr(bpy.data, "libraries")', 'g = getattr\n', 'import bpy as b\nb.msgbus', 'from bpy import utils', 'from bpy import ops', 'x = ('];
test('what a building step may say, and what never runs, even after a yes', { skip: exe ? false : 'no Blender here' }, () => {
  const v = verdicts([...GOOD, ...BAD]); GOOD.forEach((c, i) => assert.equal(v[i], null, c)); BAD.forEach((c, i) => assert.equal(typeof v[GOOD.length + i], 'string', c));
});
