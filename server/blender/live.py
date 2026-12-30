# Runs inside the owner's Blender, started by server/blender/module.ts. It takes building steps that the owner has said yes to and does them one after the other, so that it can be watched.
# A job is a file in a folder of its own, signed with a key that only this Blender and Jarvis know. Before a step runs, its words are checked against the list below. That is a second lock; the first is the owner's yes to exactly these words.
import ast, bpy, hashlib, hmac, json, math, os, sys, time, traceback
from mathutils import Euler, Vector
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
try: import looks # real surfaces and daylight, looks.py beside this file
finally: sys.path.pop(0)

SEAT, KEY = os.environ.pop('JARVIS_BLENDER_SEAT', ''), os.environ.pop('JARVIS_BLENDER_KEY', '')
MODULES = {'bpy', 'bmesh', 'mathutils', 'math', 'random', 'colorsys', 'itertools', 'functools', 'collections'}
NAMES = {'open', 'exec', 'eval', 'compile', 'globals', 'locals', 'vars', 'input', 'breakpoint', 'help', 'exit', 'quit', 'delattr', 'dir', 'memoryview'}
MEMBERS = {'as_module', 'libraries', 'texts', 'handlers', 'timers', 'driver_namespace', 'save', 'save_render', 'filepath', 'filepath_raw', 'load', 'write', 'preferences', 'user_preferences', 'addons', 'script_directories', 'binary_path', 'online_access', 'keyconfigs'}
BPY = {'data', 'context', 'ops', 'types', 'props'}
OPS = {'wm', 'script', 'text', 'preferences', 'file', 'console', 'extensions', 'image', 'sound', 'export_scene', 'import_scene', 'export_mesh', 'import_mesh', 'import_anim', 'export_anim', 'import_curve', 'render', 'screen', 'asset', 'buttons', 'poselib', 'cloth', 'fluid', 'ptcache', 'outliner', 'wm_', 'uv', 'workspace'}

def check(code):
    """Why these words are not run, or None."""
    try: tree = ast.parse(code)
    except SyntaxError as e: return f'line {e.lineno}: {e.msg}'
    up, blenders = {}, {'bpy'}
    for n in ast.walk(tree):
        for c in ast.iter_child_nodes(n): up[c] = n
        if isinstance(n, ast.Import):
            for a in n.names:
                if a.name.split('.')[0] not in MODULES or (a.name.startswith('bpy.')): return f'line {n.lineno}: "import {a.name}" is not allowed. Allowed: {", ".join(sorted(MODULES))}'
                if a.name == 'bpy': blenders.add(a.asname or 'bpy')
        if isinstance(n, ast.ImportFrom):
            if n.level or (n.module or '').split('.')[0] not in MODULES or (n.module or '').split('.')[0] == 'bpy' and n.module not in ('bpy.types', 'bpy.props'): return f'line {n.lineno}: "from {n.module} import" is not allowed'
            if any(a.name.startswith('_') for a in n.names): return f'line {n.lineno}: hidden names are not allowed'
    for n in ast.walk(tree):
        at = f'line {getattr(n, "lineno", "?")}'
        if isinstance(n, ast.Match): return f'{at}: use if and elif, not match' # a pattern can read names that are not looked at here
        if isinstance(n, ast.Name):
            if n.id in NAMES or n.id.startswith('__'): return f'{at}: "{n.id}" is not allowed here'
            if n.id in blenders and not isinstance(up.get(n), ast.Attribute): return f'{at}: use bpy only as bpy.data, bpy.context, bpy.ops, bpy.types or bpy.props'
            if n.id in ('getattr', 'setattr', 'hasattr'):
                c = up.get(n); w = c.args[1] if isinstance(c, ast.Call) and c.func is n and len(c.args) > 1 else None
                if not (isinstance(w, ast.Constant) and isinstance(w.value, str)) or w.value.startswith('_') or w.value in MEMBERS or w.value in NAMES: return f'{at}: {n.id} needs a plain, allowed name in quotes'
        if isinstance(n, ast.Attribute):
            if n.attr.startswith('_') or n.attr in MEMBERS or n.attr in ('format_map', 'attrgetter', 'methodcaller'): return f'{at}: ".{n.attr}" is not allowed here'
            if isinstance(n.value, ast.Name) and n.value.id in blenders and n.attr not in BPY: return f'{at}: "bpy.{n.attr}" is not allowed here'
            if n.attr == 'ops':
                p = up.get(n)
                if not isinstance(p, ast.Attribute) or p.attr in OPS: return f'{at}: "bpy.ops{"." + p.attr if isinstance(p, ast.Attribute) else ""}" is not allowed here. Saving and pictures are done by the tool itself'
    return None

def view3d():
    for w in bpy.context.window_manager.windows:
        for a in w.screen.areas:
            if a.type == 'VIEW_3D':
                for r in a.regions:
                    if r.type == 'WINDOW': return w, a, r
    return None

def free_mb():
    """Free memory in MB, or plenty where nobody can say."""
    try:
        import ctypes
        class M(ctypes.Structure): _fields_ = [('n', ctypes.c_ulong), ('load', ctypes.c_ulong)] + [(k, ctypes.c_ulonglong) for k in ('total', 'free', 'a', 'b', 'c', 'd', 'e')]
        m = M(); m.n = ctypes.sizeof(m); return m.free // 1048576 if ctypes.windll.kernel32.GlobalMemoryStatusEx(ctypes.byref(m)) else 99999
    except Exception: return 99999

def hue(m):
    """The colour of a surface for the light view: its own if somebody gave one, or the one its nodes begin with."""
    try:
        if tuple(round(c, 2) for c in m.diffuse_color[:3]) != (0.8, 0.8, 0.8) or not m.node_tree: return
        for n in m.node_tree.nodes:
            if n.type not in ('BSDF_PRINCIPLED', 'EMISSION', 'BSDF_DIFFUSE', 'BSDF_GLASS'): continue
            i = n.inputs.get('Base Color') or n.inputs.get('Color'); c = None
            if n.type == 'BSDF_PRINCIPLED' and n.inputs.get('Emission Strength') and n.inputs['Emission Strength'].default_value > 0.5 and not n.inputs['Emission Color'].is_linked: i = n.inputs['Emission Color']
            for _ in range(6): # back along the wires, to the first colour that stands somewhere
                if i is None: break
                if not i.is_linked: c = tuple(i.default_value) if hasattr(i.default_value, '__len__') and len(i.default_value) == 4 else None; break
                f = i.links[0].from_node
                if f.type == 'VALTORGB': e = f.color_ramp.elements; c = tuple(sum(x.color[k] for x in e) / len(e) for k in range(4)); break
                if f.type == 'RGB': c = tuple(f.outputs[0].default_value); break
                i = next((x for x in f.inputs if x.type == 'RGBA'), None)
            if c: m.diffuse_color = (c[0], c[1], c[2], 1)
            return
    except Exception: pass

def light_view(s):
    """The view with real materials takes 1.8 GB more, even for one cube (measured 28 Dec 2026), and with little free memory Blender stands still. So the building is shown in the light view, in the same colours, with shadows and edges."""
    for m in bpy.data.materials: hue(m)
    if s.shading.type != 'SOLID': s.shading.type = 'SOLID'
    s.shading.color_type = 'MATERIAL'; s.shading.show_shadows = True; s.shading.show_cavity = True

def show(camera=False):
    """The owner sees all of it, in its colours; at the end through the camera and in its real light."""
    v = view3d()
    if not v: return
    w, a, r = v; s = a.spaces.active
    light_view(s)
    if camera and free_mb() > (900 if state.get("lit") else 1900): s.shading.type = 'RENDERED'; state['lit'] = True
    with bpy.context.temp_override(window=w, area=a, region=r):
        if camera and bpy.context.scene.camera: s.region_3d.view_perspective = 'CAMERA'
        elif len(bpy.data.objects): 
            if s.region_3d.view_perspective == 'CAMERA': s.region_3d.view_perspective = 'PERSP'
            bpy.ops.view3d.view_all(center=False)

def box(things):
    """Middle and size of these objects, or None."""
    p = [o.matrix_world @ Vector(c) for o in things if o.type in ('MESH', 'CURVE', 'FONT', 'SURFACE') for c in o.bound_box]
    if not p: return None
    lo, hi = Vector([min(v[i] for v in p) for i in range(3)]), Vector([max(v[i] for v in p) for i in range(3)]); return (lo + hi) / 2, max((hi - lo).length, 0.5)

def pace(many):
    """How long one step takes to appear. All steps of an order share about 25 seconds: with 24 steps the show took two minutes while everything stood there already (laptop, 29 Dec 2026)."""
    return min(0.6 + 0.12 * many, 9.0, max(0.7, 25.0 / max(1, len((state.get('job') or {}).get('steps', [])))))

def grow(new):
    """What a step made is hidden, and comes back piece by piece in the order it was made, so that one sees it being built."""
    new = sorted((o for o in new if not o.hide_get()), key=lambda o: o.session_uid)
    for o in new: o.hide_set(True)
    v = view3d(); r = v[1].spaces.active.region_3d if v else None
    if v: light_view(v[1].spaces.active)
    if r and r.view_perspective == 'CAMERA': r.view_perspective = 'PERSP'
    state.update(new=new, shown=0, began=time.time(), takes=pace(len(new)), turn=state.get('turn', 0.6))

def growing():
    """One more look at it. False when everything stands there."""
    new, part = state['new'], min(1.0, (time.time() - state['began']) / state['takes']); to = len(new) if part >= 1 else int(len(new) * part)
    for o in new[state['shown']:to]:
        try: o.hide_set(False)
        except (ReferenceError, RuntimeError): pass
    v = view3d(); near = box(new[max(0, to - 25):max(1, to)]) if v and to != state['shown'] else None
    if near: # the eye goes along with the work, softly
        r = v[1].spaces.active.region_3d; r.view_location = r.view_location.lerp(near[0], 0.18); r.view_distance += (near[1] * 2.2 + 3 - r.view_distance) * 0.12; state['turn'] += 0.006; r.view_rotation = Euler((math.radians(66), 0, state['turn'])).to_quaternion()
    state['shown'] = to; return part < 1

def all_there():
    for o in state.get('new', [])[state.get('shown', 0):]:
        try: o.hide_set(False)
        except (ReferenceError, RuntimeError): pass
    state.update(new=[], shown=0)

def writes_files():
    """Has somebody put a part into the compositor that writes files of its own with every picture?"""
    trees = [t for t in (*(getattr(s, 'node_tree', None) for s in bpy.data.scenes), *(getattr(s, 'compositing_node_group', None) for s in bpy.data.scenes), *bpy.data.node_groups) if t]
    return any(n.type == 'OUTPUT_FILE' for t in trees for n in t.nodes)

def picture(path, frame):
    """A quick, small picture as the camera sees it. Everything it changes for that is put back."""
    s = bpy.context.scene
    if not s.camera: return 'there is no camera, so no picture'
    if frame is not None: s.frame_set(int(frame))
    ee = s.eevee; rays = getattr(ee, 'use_raytracing', None); r = s.render; was = (r.engine, r.resolution_x, r.resolution_y, r.resolution_percentage, r.filepath, r.image_settings.file_format, r.use_file_extension); media = getattr(r.image_settings, 'media_type', None); samples = getattr(s.eevee, 'taa_render_samples', None); mixing = r.use_compositing
    try:
        if mixing and writes_files(): r.use_compositing = False # a look writes no files
        for e in ('BLENDER_EEVEE', 'BLENDER_EEVEE_NEXT'):
            try: r.engine = e; break
            except TypeError: pass
        if samples is not None: s.eevee.taa_render_samples = 24
        if rays is not None: ee.use_raytracing = True # reflections and soft light, as in the finished picture
        k = min(1, 1024 / max(r.resolution_x, r.resolution_y)); r.resolution_x, r.resolution_y, r.resolution_percentage = max(16, round(r.resolution_x * k)), max(16, round(r.resolution_y * k)), 100
        if media is not None: r.image_settings.media_type = 'IMAGE'
        r.image_settings.file_format = 'JPEG'; r.use_file_extension = False; r.filepath = path; bpy.ops.render.render(write_still=True); return None
    finally:
        r.use_compositing = mixing
        r.engine, r.resolution_x, r.resolution_y, r.resolution_percentage, r.filepath = was[:5]
        if media is not None: r.image_settings.media_type = media
        r.image_settings.file_format, r.use_file_extension = was[5:]
        if samples is not None: s.eevee.taa_render_samples = samples
        if rays is not None: ee.use_raytracing = rays

state = {'n': 1, 'job': None, 'i': 0, 'out': None, 'loaded': False, 'home': ''}
@bpy.app.handlers.persistent
def other_file(*_): state['loaded'] = True # File, New or Open: from then on it may be a scene of the owner
def theirs():
    """Is a scene open that is not ours? Then nothing in it is touched. Our own file, loaded once more, is ours."""
    if state['loaded'] and state['home'] and os.path.normcase(bpy.data.filepath) == os.path.normcase(state['home']): state['loaded'] = False
    return state['loaded']
space = {'__name__': 'jarvis_scene', '__builtins__': __builtins__}
def put(name, data):
    p = os.path.join(SEAT, name)
    with open(p + '.new', 'w', encoding='utf-8') as f: json.dump(data, f)
    os.replace(p + '.new', p)
def finish(**more): all_there(); put(f'done-{state["n"]}.json', {**state['out'], **more}); state.update(n=state['n'] + 1, job=None, i=0, out=None)
def facts():
    s = bpy.context.scene; kinds = {}; seen = looks.surfaces()
    for o in s.objects: kinds[o.type.lower()] = kinds.get(o.type.lower(), 0) + 1
    return {'objects': len(s.objects), 'kinds': kinds, 'materials': len(bpy.data.materials), **seen, 'frames': [s.frame_start, s.frame_end], 'fps': s.render.fps, 'camera': s.camera.name if s.camera else None, 'moving': sum(1 for o in s.objects if o.animation_data and o.animation_data.action)}

def refined(job):
    """What came in this order as one flat colour gets a real surface. That never stops the building."""
    try: state['refined'] = state.get('refined', 0) + looks.refine(state.get('known', ()))
    except Exception as e: state['out']['note'] = f'a surface stayed plain: {type(e).__name__}: {e}'[:200]

def tick():
    try:
        if state['job'] is None:
            p = os.path.join(SEAT, f'job-{state["n"]}.json')
            if not os.path.exists(p): return 0.15
            with open(p, encoding='utf-8') as f: raw = json.load(f)
            os.remove(p)
            if not hmac.compare_digest(hmac.new(KEY.encode(), raw['body'].encode(), hashlib.sha256).hexdigest(), raw['sign']): state['n'] += 1; return 0.15
            job = json.loads(raw['body']); state.update(job=job, i=0, out={'done': [], 'pictures': [], 'failed': []})
            if job['n'] != state['n']: finish(error='That order came twice.'); return 0.15
            for i, s in enumerate(job['steps']):
                why = check(s['code'])
                if why and job.get('each'): s['why'] = why # the parts of several builders: a mistake of one does not stop the others
                elif why: finish(error=f'Nothing was built. Step {i + 1} ("{s["what"]}"), {why}'); return 0.15
            state['known'] = {m.session_uid for m in bpy.data.materials}
            if theirs(): finish(error='The owner opened another file in this Blender, so I left it alone and did nothing there. Start with "new": that opens a Blender of its own.', theirs=True); return 0.15
            if job.get('clear'):
                if bpy.data.is_dirty and job.get('aside') and len(bpy.data.objects) and state['n'] > 1: # changes by hand that are in no file yet
                    bpy.ops.wm.save_as_mainfile(filepath=job['aside'], check_existing=False, copy=True); state['out']['aside'] = job['aside']
                for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
                for c in list(bpy.data.collections): bpy.data.collections.remove(c)
                bpy.data.orphans_purge(do_recursive=True)
            return 0.05
        job, i = state['job'], state['i']
        if os.path.exists(os.path.join(SEAT, f'stop-{state["n"]}')): finish(error='It was stopped.'); return 0.15
        if i < len(job['steps']):
            if state.get('new'):
                if growing(): return 0.05
                state['new'] = []; state['i'] += 1; show(); put(f'now-{state["n"]}.json', {'at': i + 1, 'what': job['steps'][i]['what']}); return 0.5 if len(job['steps']) < 7 else 0.1
            s = job['steps'][i]; old = {o.session_uid for o in bpy.context.scene.objects}
            if s.get('why'): state['out']['failed'].append({'at': i, 'what': s['what'], 'why': s['why']}); state['i'] += 1; return 0.02
            space.update(pbr=looks.pbr, daylight=looks.daylight, tree=looks.tree, meadow=looks.meadow, scatter=looks.scatter) # whatever a builder called something of its own
            try: exec(compile(s['code'], f'step {i + 1}', 'exec'), space)
            except BaseException as e:
                line = next((f.lineno for f in reversed(traceback.extract_tb(e.__traceback__)) if f.filename == f'step {i + 1}'), '?')
                if job.get('each') and isinstance(e, Exception): # half a step is taken away again, so that the repaired one does not stand there twice
                    for o in [o for o in bpy.data.objects if o.session_uid not in old and o.name in bpy.context.scene.objects]: bpy.data.objects.remove(o, do_unlink=True)
                    state['out']['failed'].append({'at': i, 'what': s['what'], 'why': f'line {line}: {type(e).__name__}: {e}'[:900]}); state['i'] += 1; return 0.02
                finish(error=f'Step {i + 1} ("{s["what"]}") stopped at line {line}: {type(e).__name__}: {e}'[:900], facts=facts()); return 0.15
            state['out']['done'].append(s['what']); bpy.context.view_layer.update(); refined(job)
            new = [o for o in bpy.context.scene.objects if o.session_uid not in old]
            if new: grow(new); return 0.05
            state['i'] += 1; show(); put(f'now-{state["n"]}.json', {'at': i + 1, 'what': s['what']}); return 0.35 if len(job['steps']) < 7 else 0.1
        if not job.get('looked'):
            job['looked'] = True; left = job.get('look') or []
            if left: show(True); return 0.4
        left = job.get('look') or []
        if left:
            k = left.pop(0); p = os.path.join(SEAT, f'look-{state["n"]}-{len(state["out"]["pictures"])}.jpg'); why = picture(p, k)
            if why: state['out']['note'] = why; job['look'] = []
            else: state['out']['pictures'].append({'frame': k, 'path': p})
            return 0.05
        if job.get('photo') and bpy.context.scene.camera and not writes_files():
            p = job.pop('photo'); t = time.time()
            try: how = looks.photo(p); state['out']['photo'] = {'path': p, 'seconds': round(time.time() - t), 'on': how}
            except Exception as e: state['out']['note'] = f'the finished photo did not work: {type(e).__name__}: {e}'[:300]
            return 0.05
        bpy.context.scene.frame_set(bpy.context.scene.frame_start)
        if job.get('save'): bpy.ops.wm.save_as_mainfile(filepath=job['save'], check_existing=False); state['home'] = bpy.data.filepath
        finish(facts=facts(), saved=bpy.data.filepath); return 0.15
    except BaseException as e:
        if state['out'] is not None: finish(error=f'{type(e).__name__}: {e}'[:900])
        return 0.3

if SEAT and KEY:
    v = bpy.context.preferences.view; splash = v.show_splash; v.show_splash = False
    def back(): bpy.context.preferences.view.show_splash = splash; bpy.context.preferences.is_dirty = False; put('ready.json', {'version': list(bpy.app.version), 'pid': os.getpid()})
    bpy.app.timers.register(back, first_interval=1.0); bpy.app.timers.register(tick, first_interval=1.2, persistent=True); bpy.app.handlers.load_post.append(other_file)
elif '--check' in sys.argv: # only for the tests: which words are let through
    print('CHECK ' + json.dumps([check(c) for c in json.loads(sys.stdin.read())]))
