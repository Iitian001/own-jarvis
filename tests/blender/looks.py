# Run in a real Blender by looks.test.ts: every surface, the sky, trees and grass, and what `refine` leaves alone.
import bpy, json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'server', 'blender')); import looks
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
out = {'kinds': {}}
b = lambda m: next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
for k in looks.KINDS: n = b(looks.pbr(k, '#8A6B4F')); out['kinds'][k] = [n.inputs[i].is_linked for i in ('Base Color', 'Roughness', 'Normal')]
def plain(name, **v):
    m = bpy.data.materials.new(name); m.use_nodes = True
    for k, x in v.items(): b(m).inputs[k.replace('_', ' ')].default_value = x
    bpy.ops.mesh.primitive_cube_add(); bpy.context.object.data.materials.append(m); return m
old = plain('Old wall'); known = {m.session_uid for m in bpy.data.materials}; red = (.4, .05, .03, 1)
wall, glass, lamp = plain('Garden wall', Base_Color=red), plain('Dark_pane', Roughness=.1), plain('Lamp', Emission_Color=(1, .8, .5, 1), Emission_Strength=5.0)
for e in (3.0, 5.0): d = bpy.data.lights.new('S', 'SUN'); d.energy = e; bpy.context.scene.collection.objects.link(bpy.data.objects.new('S', d))
out['before'] = looks.surfaces(); out['refined'] = looks.refine(known); out['again'] = looks.refine(known); out['after'] = looks.surfaces(); out['wall'] = wall.get('jarvis_surface'); out['colour'] = [round(x, 2) for x in wall.diffuse_color]
out['alone'] = [m.name for m in (old, glass, lamp) if m.get('jarvis_surface')]
looks.daylight(200, 20); out['suns'] = looks.surfaces()['suns_with_shadow']
a, c = looks.tree(seed=1), looks.tree(seed=1, at=(5, 0, 0)); out['tree'] = [a.data == c.data, round(max(v.co.z for v in a.data.vertices), 3), len(a.data.polygons) > 5000]; out['grass'] = len(looks.meadow(0, 6, 0, 4))
try: looks.pbr('cheese', '#FFFFFF')
except ValueError as e: out['wrong'] = str(e)
print('LOOKS ' + json.dumps(out))
