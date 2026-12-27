"""For the judge of the stage only, never for the product: writes what is really in Blender's scene to a file, five times a second."""
import bpy, json, os

OUT = os.environ.get('JUDGE_OUT', 'state.json')
R = lambda v, n=2: [round(x, n) + 0.0 for x in v]


def material(o):
    m = getattr(o, 'active_material', None)
    if not m: return None
    t = {'name': m.name}
    for n in (m.node_tree.nodes if m.node_tree else []):
        if n.type == 'BSDF_PRINCIPLED':
            for k, j in (('Base Color', 'color'), ('Metallic', 'metal'), ('Roughness', 'rough'), ('Transmission Weight', 'glass'), ('Emission Color', 'glow'), ('Emission Strength', 'glowing')):
                if k in n.inputs:
                    v = n.inputs[k].default_value
                    t[j] = R(v[:3]) if hasattr(v, '__len__') else round(v, 2)
    return t


def curves(o):
    a = o.animation_data and o.animation_data.action
    if not a: return []
    try: l = list(a.fcurves)
    except AttributeError: l = [f for y in a.layers for s in y.strips for b in s.channelbags for f in b.fcurves]
    return [[f.data_path, f.array_index, [[round(k.co[0]), round(k.co[1], 2)] for k in f.keyframe_points]] for f in l]


def thing(o, on):
    d = dict(n=o.name, t=o.type, at=R(o.location), rot=[round(x * 57.29578, 1) + 0.0 for x in o.rotation_euler], size=R(o.scale), dim=R(o.dimensions), sel=o.select_get(), act=o == on, mods=[[m.type, m.name] for m in o.modifiers])
    if o.type == 'MESH':
        d['verts'] = len(o.data.vertices); d['smooth'] = bool(len(o.data.polygons)) and all(p.use_smooth for p in o.data.polygons)
        m = material(o)
        if m: d['mat'] = m
    if o.type == 'LIGHT': d['light'] = [o.data.type, round(o.data.energy, 1), R(o.data.color)]
    c = curves(o)
    if c: d['keys'] = c
    if o.rigid_body: d['body'] = o.rigid_body.type
    return d


def fill(s):
    """How much of the camera's picture the things fill (0 to 1 each way), and whether all of them are inside."""
    from bpy_extras.object_utils import world_to_camera_view
    from mathutils import Vector
    c = s.camera; l = [world_to_camera_view(s, c, o.matrix_world @ Vector(v)) for o in s.objects if o.type == 'MESH' and max(o.dimensions) < 25 for v in o.bound_box] if c else []
    if not l: return None
    x, y = [p.x for p in l], [p.y for p in l]
    return dict(w=round(max(x) - min(x), 2), h=round(max(y) - min(y), 2), all=min(x) >= 0 and max(x) <= 1 and min(y) >= 0 and max(y) <= 1)


def look():
    try:
        s = bpy.context.scene; wm = bpy.context.window_manager; w = wm.windows[0]; on = w.view_layer.objects.active
        wd = s.world; bg = None
        if wd and wd.node_tree:
            for n in wd.node_tree.nodes:
                if n.type == 'BACKGROUND': bg = R(n.inputs['Color'].default_value[:3])
        rr = bpy.data.images.get('Render Result')
        d = dict(file=bpy.data.filepath, dirty=bpy.data.is_dirty, mode=on.mode if on else 'OBJECT', frame=s.frame_current, start=s.frame_start, end=s.frame_end, playing=w.screen.is_animation_playing, work=w.workspace.name, engine=s.render.engine, bg=bg,
                 windows=len(wm.windows), modal=[o.bl_idname for x in wm.windows for o in getattr(x, 'modal_operators', [])], last=[o.bl_idname for o in wm.operators][-4:], rendered=bool(rr and rr.has_data),
                 obj=[thing(o, on) for o in s.objects], fill=fill(s))
        for a in w.screen.areas:
            if a.type == 'VIEW_3D':
                v = a.spaces[0].region_3d; d['view'] = dict(p=v.view_perspective, sh=a.spaces[0].shading.type, turn=R(v.view_rotation)); break
        t = OUT + '.t'
        with open(t, 'w') as f: json.dump(d, f)
        os.replace(t, OUT)
    except Exception as e: print('judge', repr(e), flush=True)
    return .2


bpy.app.timers.register(look, first_interval=.2, persistent=True)
