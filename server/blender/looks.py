# Real surfaces and real daylight for the scenes of Jarvis, used by live.py. Everything is made of Blender's own nodes: no picture files, nothing from the internet.
# Helpers for the builders: tree() and meadow() grow what nobody should build from balls; pbr() makes a surface with colour, roughness and bump that vary as on the real thing, daylight() a sky with one sun. `refine` does the same for surfaces a builder left as one flat colour.
import bpy, math, random, re
from mathutils import Quaternion, Vector

# pattern, features in one metre, how much the colour varies, roughness from and to, height of the bump in metres, metallic
KINDS = {
    'brick': ('brick', 1.0, .42, .72, .95, .008, 0), 'tiles': ('tiles', 1.0, .12, .25, .6, .004, 0), 'paving': ('tiles', .6, .2, .7, .95, .008, 0), 'roof': ('roof', 1.0, .25, .6, .9, .02, 0),
    'stone': ('stone', 1.4, .28, .65, .95, .03, 0), 'rock': ('rough', .8, .35, .75, 1.0, .08, 0), 'concrete': ('rough', 2.5, .14, .7, .95, .004, 0), 'plaster': ('rough', 3.0, .12, .75, .95, .003, 0), 'marble': ('veins', 1.2, .25, .08, .25, .0005, 0),
    'wood': ('wood', 1.0, .35, .4, .75, .003, 0), 'bark': ('wood', 3.0, .4, .85, 1.0, .02, 0), 'metal': ('rough', 9.0, .06, .18, .42, .0004, 1), 'rust': ('rough', 6.0, .45, .55, .95, .002, .5), 'paint': ('rough', 5.0, .06, .28, .5, .0006, 0), 'plastic': ('rough', 20.0, .03, .3, .45, .0003, 0),
    'asphalt': ('grains', 45.0, .3, .75, .98, .004, 0), 'gravel': ('grains', 18.0, .4, .8, 1.0, .02, 0), 'sand': ('ripples', 3.0, .14, .85, 1.0, .015, 0), 'soil': ('rough', 7.0, .4, .85, 1.0, .03, 0), 'grass': ('grains', 26.0, .45, .75, 1.0, .03, 0), 'snow': ('rough', 2.0, .04, .45, .8, .03, 0),
    'leaves': ('grains', 14.0, .4, .45, .75, .02, 0), 'fabric': ('weave', 160.0, .12, .8, 1.0, .0008, 0), 'leather': ('stone', 90.0, .15, .4, .65, .0008, 0), 'skin': ('rough', 60.0, .08, .4, .6, .0003, 0), 'water': ('ripples', 1.2, .06, .02, .08, .03, 0), 'ceramic': ('rough', 4.0, .03, .08, .2, .0003, 0),
}
# What a surface is, by the words in its name. The first that fits.
WORDS = [('brick', 'brick|masonry'), ('roof', 'roof|shingle|thatch'), ('paving', 'pav|cobble|sidewalk|footpath|kerb|curb'), ('tiles', 'tile|mosaic'), ('asphalt', 'asphalt|tarmac|road|street|carriageway'), ('gravel', 'gravel|pebble'), ('grass', 'grass|lawn|turf|meadow|moss'), ('leaves', 'leaf|leaves|foliage|hedge|bush|shrub|canopy green|crown|plant|petal|flower|needle'), ('bark', 'bark|trunk|branch'), ('wood', 'wood|timber|plank|oak|pine|walnut|beam|crate|barrel'),
         ('marble', 'marble'), ('rock', 'rock|cliff|boulder|mountain|asteroid|moon'), ('stone', 'stone|granite|slate|castle'), ('sand', 'sand|desert|beach|dune'), ('snow', 'snow|ice|frost'), ('soil', 'soil|earth|dirt|mud|ground|clay'), ('water', 'water|sea|ocean|lake|river|pond'), ('concrete', 'concrete|cement'), ('plaster', 'plaster|stucco|wall|facade|render'), ('rust', 'rust'),
         ('metal', 'metal|steel|iron|alumin|chrome|brass|copper|gold|silver|titan|bronze'), ('leather', 'leather|seat'), ('fabric', 'fabric|cloth|canvas|curtain|carpet|rug|flag|awning|wool|cotton'), ('skin', 'skin'), ('ceramic', 'ceramic|porcelain|glaze'), ('plastic', 'plastic|rubber|tyre|tire')]

def rgb(c):
    """A colour as '#8A4B2F' (as on the screen) or as three numbers (as Blender counts)."""
    if isinstance(c, str):
        h = c.strip().lstrip('#')
        if len(h) != 6: raise ValueError(f'"{c}" is no colour like "#8A4B2F"')
        return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in (int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)))
    return tuple(float(x) for x in tuple(c)[:3])

class Net:
    """Nodes and wires with few words."""
    def __init__(self, tree): self.t = tree
    def __call__(self, kind, **more):
        n = self.t.nodes.new(kind)
        for k, v in more.items():
            if k == 'to': continue
            setattr(n, k, v)
        return n
    def put(self, n, name, v):
        i = n.inputs[name]
        if isinstance(v, bpy.types.NodeSocket): self.t.links.new(v, i)
        else: i.default_value = v
        return n
    def math(self, how, a, b=0.0, clamp=False):
        n = self('ShaderNodeMath', operation=how); n.use_clamp = clamp; self.put(n, 0, a); self.put(n, 1, b); return n.outputs[0]
    def vec(self, how, a, b=None):
        n = self('ShaderNodeVectorMath', operation=how); self.put(n, 0, a)
        if b is not None: self.put(n, 1, b)
        return n
    def noise(self, at, scale, detail=6.0, rough=.55):
        n = self('ShaderNodeTexNoise'); self.put(n, 'Vector', at); self.put(n, 'Scale', scale); self.put(n, 'Detail', detail); self.put(n, 'Roughness', rough); return n.outputs[0]
    def range(self, v, a, b, c, d):
        n = self('ShaderNodeMapRange')
        for k, x in (('Value', v), ('From Min', a), ('From Max', b), ('To Min', c), ('To Max', d)): self.put(n, k, x)
        return n.outputs[0]

def flat_place():
    """Where a point lies on its own face, in metres: along the wall and up, or on the ground. So bricks lie level on every wall, whichever way it looks."""
    name = 'Jarvis place on the face'; g = bpy.data.node_groups.get(name)
    if g: return g
    g = bpy.data.node_groups.new(name, 'ShaderNodeTree')
    for n in ('Position', 'Normal'): g.interface.new_socket(name=n, in_out='INPUT', socket_type='NodeSocketVector')
    g.interface.new_socket(name='Place', in_out='OUTPUT', socket_type='NodeSocketVector')
    N = Net(g); i, o = N('NodeGroupInput'), N('NodeGroupOutput'); p, n = i.outputs[0], i.outputs[1]
    s = N('ShaderNodeSeparateXYZ'); N.put(s, 0, p); m = N('ShaderNodeSeparateXYZ'); N.put(m, 0, n); up = N.math('GREATER_THAN', N.math('ABSOLUTE', m.outputs[2]), .75)
    along = N.vec('DOT_PRODUCT', p, N.vec('NORMALIZE', N.vec('CROSS_PRODUCT', (0, 0, 1), n).outputs[0]).outputs[0]).outputs['Value']
    x = N.math('ADD', N.math('MULTIPLY', s.outputs[0], up), N.math('MULTIPLY', along, N.math('SUBTRACT', 1.0, up))); y = N.math('ADD', N.math('MULTIPLY', s.outputs[1], up), N.math('MULTIPLY', s.outputs[2], N.math('SUBTRACT', 1.0, up)))
    c = N('ShaderNodeCombineXYZ'); N.put(c, 0, x); N.put(c, 1, y); N.put(o, 0, c.outputs[0]); return g

def dress(m, kind, colour, second=None, scale=1.0, wear=.35, rough=None, moves=False):
    """Puts the surface into the first Principled node of this material. Its middle colour stays the one that was asked for."""
    pattern, per, vary, lo, hi, high, metal = KINDS[kind]; base = rgb(colour); t = m.node_tree; N = Net(t)
    b = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED'); scale = max(.02, float(scale)); wear = max(0.0, min(1.0, float(wear))); f = per / scale; high = high * min(scale, 4)
    if rough is not None: mid = max(0.0, min(1.0, float(rough))); half = min((hi - lo) / 2, .16); lo, hi = max(.02, mid - half), min(1.0, mid + half)
    if moves: c = N('ShaderNodeTexCoord'); at, face = c.outputs['Object'], c.outputs['Normal']
    else: c = N('ShaderNodeNewGeometry'); at, face = c.outputs['Position'], c.outputs['True Normal']
    dark = tuple(x * (1 - vary) for x in base); light = tuple(min(1.0, x * (1 + vary * .45) + vary * .008) for x in base); two = rgb(second) if second is not None else None
    broad = N.noise(at, .35 / min(scale, 3), 5); fine = N.noise(at, f * 6, 8, .62); joint = None
    if pattern in ('brick', 'tiles', 'roof'):
        g = N('ShaderNodeGroup'); g.node_tree = flat_place(); N.put(g, 0, at); N.put(g, 1, face); q = N('ShaderNodeTexBrick'); q.offset = 0.0 if pattern == 'tiles' else .5; N.put(q, 'Vector', g.outputs[0]); N.put(q, 'Scale', 1.0)
        w, h, gap = {'brick': (.23, .076, .009), 'tiles': (.5, .5, .008), 'roof': (.24, .3, .012)}[pattern]; k = scale if kind != 'paving' else scale * 1.2
        for a, v in (('Brick Width', w * k), ('Row Height', h * k), ('Mortar Size', gap * k), ('Mortar Smooth', .25), ('Color1', (0, 0, 0, 1)), ('Color2', (1, 1, 1, 1)), ('Mortar', (.5, .5, .5, 1))): N.put(q, a, v)
        joint = q.outputs['Fac']; mixer = N.math('ADD', N.math('MULTIPLY', q.outputs['Color'], .7), N.math('MULTIPLY', fine, .3)); height = N.math('ADD', N.math('SUBTRACT', 1.0, joint), N.math('MULTIPLY', fine, .3))
    elif pattern == 'stone':
        v = N('ShaderNodeTexVoronoi', feature='DISTANCE_TO_EDGE'); N.put(v, 'Vector', at); N.put(v, 'Scale', f); u = N('ShaderNodeTexVoronoi'); N.put(u, 'Vector', at); N.put(u, 'Scale', f); joint = N.range(v.outputs[0], .0, .07, 1.0, .0)
        z = N('ShaderNodeSeparateColor'); N.put(z, 0, u.outputs['Color']); mixer = N.math('ADD', N.math('MULTIPLY', z.outputs[0], .6), N.math('MULTIPLY', fine, .4)); height = N.math('ADD', N.math('SUBTRACT', 1.0, joint), N.math('MULTIPLY', fine, .45))
    elif pattern == 'wood':
        s = N('ShaderNodeMapping'); N.put(s, 'Vector', at); s.inputs['Scale'].default_value = (14 * f, 14 * f, 1.1 * f) if kind == 'bark' or second is None else (14 * f, 1.1 * f, 14 * f); mixer = N.noise(s.outputs[0], 1.0, 7, .6); height = mixer
    elif pattern == 'veins': n = N.noise(at, f, 9, .6); mixer = N.range(N.math('ABSOLUTE', N.math('SUBTRACT', n, .5)), 0, .12, 0, 1); height = fine
    elif pattern == 'grains': u = N('ShaderNodeTexVoronoi'); N.put(u, 'Vector', at); N.put(u, 'Scale', f); z = N('ShaderNodeSeparateColor'); N.put(z, 0, u.outputs['Color']); mixer = N.math('ADD', N.math('MULTIPLY', z.outputs[0], .45), N.math('MULTIPLY', N.noise(at, 1.6 / min(scale, 3), 6), .55)); height = N.math('SUBTRACT', 1.0, u.outputs['Distance'])
    elif pattern == 'ripples': w = N('ShaderNodeTexWave'); N.put(w, 'Vector', at); N.put(w, 'Scale', f); N.put(w, 'Distortion', 7.0); N.put(w, 'Detail', 4.0); height = N.math('ADD', N.math('MULTIPLY', w.outputs[1], .6), N.math('MULTIPLY', N.noise(at, f * 3, 5), .5)); mixer = height
    elif pattern == 'weave':
        x = N('ShaderNodeSeparateXYZ'); g = N('ShaderNodeGroup'); g.node_tree = flat_place(); N.put(g, 0, at); N.put(g, 1, face); N.put(x, 0, g.outputs[0]); height = N.math('MULTIPLY', N.math('ABSOLUTE', N.math('SINE', N.math('MULTIPLY', x.outputs[0], f * 3.14))), N.math('ABSOLUTE', N.math('SINE', N.math('MULTIPLY', x.outputs[1], f * 3.14)))); mixer = N.math('ADD', N.math('MULTIPLY', height, .5), N.math('MULTIPLY', broad, .5))
    else: mixer = N.math('ADD', N.math('MULTIPLY', fine, .55), N.math('MULTIPLY', broad, .45)); height = fine
    def mix(fac, a, z, how='MIX'):
        n = N('ShaderNodeMix', data_type='RGBA', blend_type=how); s = [i for i in n.inputs if i.enabled]; put = lambda i, v: t.links.new(v, i) if isinstance(v, bpy.types.NodeSocket) else setattr(i, 'default_value', v if not isinstance(v, tuple) or len(v) != 3 else (*v, 1)); put(s[0], fac); put(s[1], a); put(s[2], z); return next(o for o in n.outputs if o.enabled)
    col = mix(N.range(mixer, .25, .75, 0, 1), dark, two if two and joint is None else light)
    if joint is not None: col = mix(joint, col, two or tuple(x * .45 + .12 for x in base) if kind == 'brick' else two or tuple(x * .45 for x in base))
    if wear: col = mix(N.range(broad, .45, .72, 0, wear * .55), col, tuple(x * .45 + y for x, y in zip(base, (.012, .010, .007)))) # dirt in broad patches, as weather leaves it
    if wear and not moves and kind not in ('water', 'leaves', 'grass', 'skin', 'snow', 'sand', 'soil', 'gravel', 'fabric'): # what years do: dirt in corners, streaks of rain down the walls, splashes near the ground, bright worn edges
        a = N('ShaderNodeAmbientOcclusion'); a.samples = 3; a.only_local = False; N.put(a, 'Distance', .55); corner = N.math('MULTIPLY', N.range(a.outputs['AO'], .35, .95, 1.0, 0.0), N.range(fine, .3, .7, .35, 1.0))
        z = N('ShaderNodeSeparateXYZ'); N.put(z, 0, N('ShaderNodeNewGeometry').outputs['Normal']); wall = N.math('SUBTRACT', 1.0, N.math('ABSOLUTE', z.outputs[2]), True); q = N('ShaderNodeMapping'); N.put(q, 'Vector', at); q.inputs['Scale'].default_value = (5.5, 5.5, .22)
        rain = N.math('MULTIPLY', N.range(N.noise(q.outputs[0], 1.0, 6, .65), .52, .78, 0, 1), wall); h = N('ShaderNodeSeparateXYZ'); N.put(h, 0, at); low = N.math('MULTIPLY', N.math('MULTIPLY', N.range(h.outputs[2], .0, .7, 1.0, 0.0), wall), N.range(fine, .3, .65, .1, 1.0))
        dirt = N.math('MULTIPLY', N.math('MAXIMUM', N.math('MAXIMUM', corner, N.math('MULTIPLY', rain, .6)), N.math('MULTIPLY', low, .8)), min(1.0, wear * 1.7), True); col = mix(dirt, col, tuple(x * .3 + y for x, y in zip(base, (.022, .018, .012))))
        if kind in ('paint', 'metal', 'wood', 'stone', 'concrete', 'brick', 'marble'):
            v = N('ShaderNodeBevel'); v.samples = 2; N.put(v, 'Radius', .012 * min(scale, 2)); edge = N.math('SUBTRACT', 1.0, N.vec('DOT_PRODUCT', v.outputs[0], N('ShaderNodeNewGeometry').outputs['Normal']).outputs['Value']); col = mix(N.math('MULTIPLY', N.range(edge, .02, .25, 0, wear * 1.6), N.range(fine, .42, .58, 0, 1), True), col, tuple(min(1.0, x * 1.5 + .06) for x in base))
    N.put(b, 'Base Color', col); N.put(b, 'Roughness', N.range(N.math('ADD', N.math('MULTIPLY', fine, .5), N.math('MULTIPLY', broad, .5)), .3, .7, lo, hi)); N.put(b, 'Metallic', float(metal))
    u = N('ShaderNodeBump'); N.put(u, 'Strength', .8); N.put(u, 'Distance', high); N.put(u, 'Height', height); N.put(b, 'Normal', u.outputs[0])
    if kind == 'leaves' and 'Subsurface Weight' in b.inputs: b.inputs['Subsurface Weight'].default_value = .12
    if kind in ('paint', 'ceramic') and 'Coat Weight' in b.inputs: b.inputs['Coat Weight'].default_value = .25
    m.diffuse_color = (*base, 1); m['jarvis_surface'] = kind; return m

def pbr(kind, colour, second=None, scale=1.0, wear=.35, rough=None, moves=False, name=None):
    """A real surface. kind: one of KINDS. colour, second: '#8A4B2F' or three numbers; second: joints, or the other colour of the grain. scale: 2 makes the pattern twice as large. wear 0 to 1: dirt. moves: for things that are animated."""
    if kind not in KINDS: raise ValueError(f'pbr knows no "{kind}". It knows: {", ".join(KINDS)}')
    m = bpy.data.materials.new(name or f'{kind} {colour if isinstance(colour, str) else ""}'.strip()); m.use_nodes = True; return dress(m, kind, colour, second, scale, wear, rough, moves)

def daylight(direction=135.0, height=38.0, strength=1.0, warm=.35, sky=1.0, clouds=.35, name='Sun'):
    """A real sky and one sun with clear shadows. direction: where the sun stands, seen from above: 0 is +Y, 90 is +X. height: degrees over the horizon; 8 is late evening, 60 noon. clouds: 0 clear to 1 overcast."""
    s = bpy.context.scene; height = max(-4.0, min(90.0, float(height))); a, e = math.radians(float(direction)), math.radians(max(1.5, height)); w = s.world or bpy.data.worlds.new('Sky'); s.world = w; w.use_nodes = True; t = w.node_tree; t.nodes.clear(); N = Net(t)
    out, back, q = N('ShaderNodeOutputWorld'), N('ShaderNodeBackground'), N('ShaderNodeTexSky')
    for k in ('MULTIPLE_SCATTERING', 'NISHITA', 'HOSEK_WILKIE'): # Blender 5, Blender 4, and what both know
        try: q.sky_type = k; break
        except TypeError: pass
    real = q.sky_type in ('MULTIPLE_SCATTERING', 'NISHITA')
    if real: q.sun_disc = False; q.sun_elevation = e; q.sun_rotation = a
    else: q.sun_direction = (math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e))
    d = N('ShaderNodeSeparateXYZ'); N.put(d, 0, N('ShaderNodeTexCoord').outputs['Generated']); up = N.math('MAXIMUM', d.outputs[2], .03); c = N('ShaderNodeCombineXYZ'); N.put(c, 0, d.outputs[0]); N.put(c, 1, d.outputs[1]); N.put(c, 2, up) # under the horizon the haze goes on, not a dark sea
    if 'Vector' in q.inputs: N.put(q, 'Vector', c.outputs[0])
    col = q.outputs[0]
    if clouds > 0:
        f = N('ShaderNodeCombineXYZ'); k = N.math('ADD', up, .11); N.put(f, 0, N.math('DIVIDE', d.outputs[0], k)); N.put(f, 1, N.math('DIVIDE', d.outputs[1], k)); N.put(f, 2, float(direction) * .1); big = N.noise(f.outputs[0], .62, 12, .6); veil = N.noise(f.outputs[0], .19, 4, .5); lid = .66 - .34 * min(1.0, float(clouds))
        cover = N.math('MULTIPLY', N.range(N.math('ADD', N.math('MULTIPLY', big, .72), N.math('MULTIPLY', veil, .28)), lid - .06, lid + .1, 0, 1), N.range(up, .02, .2, .15, .95)); dark = N.range(big, lid, lid + .28, 1.0, .5); lit = 7.5 * (.3 + .7 * min(1.0, max(0.0, height) / 30)); w1 = N('ShaderNodeCombineColor')
        for i, x in enumerate((1.0, .96 - .16 * float(warm), .93 - .3 * float(warm))): N.put(w1, i, N.math('MULTIPLY', dark, lit * x if real else x))
        m = N('ShaderNodeMix', data_type='RGBA'); m.clamp_factor = True; l = [i for i in m.inputs if i.enabled]; t.links.new(cover, l[0]); t.links.new(col, l[1]); t.links.new(w1.outputs[0], l[2]); col = next(o for o in m.outputs if o.enabled)
    v = N('ShaderNodeVectorMath', operation='SCALE'); N.put(v, 0, col); N.put(v, 'Scale', N.range(up, .03, .4, .6, 1.0)); N.put(back, 'Color', v.outputs[0]); N.put(back, 'Strength', float(sky) * (.095 if real else .8)); t.links.new(back.outputs[0], out.inputs[0])
    for o in s.objects: # one sun: two of them give shadows that cross each other
        if o.type == 'LIGHT' and o.data.type == 'SUN': o.hide_render = True; o.hide_viewport = True
    d = bpy.data.lights.new(name, 'SUN'); low = 1 - min(1.0, max(0.0, height) / 45); k = float(warm) * (.35 + .65 * low); d.energy = 5.0 * float(strength) * (.35 + .65 * min(1.0, max(0.0, height) / 25)); d.angle = math.radians(.6); d.color = (1.0, 1 - .42 * k, 1 - .8 * k); d.use_shadow = True
    o = bpy.data.objects.new(name, d); o.rotation_euler = (math.pi / 2 - e, 0, math.pi - a); o.location = (math.sin(a) * 40, math.cos(a) * 40, 40); s.collection.objects.link(o)
    try: s.view_settings.view_transform = 'AgX'; s.view_settings.look = 'AgX - Medium High Contrast'
    except TypeError: pass
    return o

def mesh_of(name, points, faces, where, stuff):
    d = bpy.data.meshes.new(name); d.from_pydata(points, [], faces)
    for m in stuff: d.materials.append(m)
    d.polygons.foreach_set('material_index', where); d.update(); return d

def tree(height=7.0, spread=5.0, leaves='#4C7A2E', bark='#5A4634', seed=1, at=(0, 0, 0), name='Tree', dense=1.0):
    """A tree with a trunk, branches and single leaves, standing on `at`. The same measures and seed share one mesh, so many trees cost little: turn them and change their size. Gives the object back."""
    key = f'Jarvis tree {round(height, 2)} {round(spread, 2)} {leaves} {bark} {seed} {round(dense, 2)}'; d = bpy.data.meshes.get(key)
    if not d:
        z = random.Random(seed); P, F, W, tips = [], [], [], []
        def limb(a, b, ra, rb, sides):
            v = (b - a).normalized(); x = v.orthogonal().normalized(); y = v.cross(x); n = len(P)
            for c, r0 in ((a, ra), (b, rb)):
                for i in range(sides): w = math.tau * i / sides; P.append(tuple(c + (x * math.cos(w) + y * math.sin(w)) * r0))
            for i in range(sides): j = (i + 1) % sides; F.append((n + i, n + j, n + sides + j, n + sides + i)); W.append(0)
        def grow(a, v, long, thick, deep):
            for k in range(3): # a limb bends a little on its way
                b = a + v * long / 3; e = thick * .84; limb(a, b + v * thick * .7, thick, e, 12 if deep > 2 else 6); a, thick = b, e; v = (v + Vector((z.uniform(-.13, .13), z.uniform(-.13, .13), z.uniform(-.02, .1)))).normalized()
                if deep < 2: tips.append(Vector(a))
            if deep == 0: return
            for i in range(4 if deep > 1 else 3): side = Vector((math.cos(i * 1.9 + z.uniform(0, 1.2)), math.sin(i * 1.9 + z.uniform(0, 1.2)), 0)); w = (v if i == 0 else v * z.uniform(.5, .95) + side * z.uniform(.4, .85) * min(1.6, spread / height * 1.35)).normalized(); grow(a, w, long * z.uniform(.55, .75), thick * z.uniform(.5, .66), deep - 1)
        grow(Vector((0, 0, 0)), Vector((0, 0, 1)), height * .3, height * .03, 3)
        n = 12; k = 1.5 # the foot of the trunk is wider
        for i in range(n): x = P[i]; w = k + .35 * math.sin(i * 2.1 + seed); P[i] = (x[0] * w, x[1] * w, -.05)
        size = max(.035, height * .0098); count = int(min(60000, 34000 * dense)); wide = height * .066 * max(.6, spread / height * 1.3)
        for i in range(count):
            c = tips[z.randrange(len(tips))] + Vector((z.gauss(0, 1), z.gauss(0, 1), z.gauss(0, .8))).normalized() * wide * 1.5 * z.random() ** .5; u = Vector((z.gauss(0, 1), z.gauss(0, 1), z.gauss(0, .5))).normalized(); o = u.orthogonal(); o.rotate(Quaternion(u, z.uniform(0, 6.28))); k = size * z.uniform(.65, 1.35); n = len(P)
            g = u.cross(o) * k * .22; P.extend(tuple(q) for q in (c - u * k, c + o * k * .42 + g, c + u * k, c - o * k * .42 + g)); F += [(n, n + 1, n + 2), (n, n + 2, n + 3)]; W += [1 + i % 3] * 2 # a leaf is folded along its middle
        base = rgb(leaves); d = mesh_of(key, P, F, W, [pbr('bark', bark, name='Tree bark', moves=True), *(leaf(tuple(min(1, x * t) for x in base), f'Leaves {i + 1}') for i, t in enumerate((.72, 1.0, 1.35)))]); top = max(q[2] for q in P)
        for v in d.vertices: v.co *= height / top
        d.polygons.foreach_set('use_smooth', [w == 0 for w in W]); d.update()
    o = bpy.data.objects.new(name, d); o.location = at; bpy.context.scene.collection.objects.link(o); return o

def scatter(what, x0, x1, y0, y1, z=0.0, count=250, size=.05, colour=None, seed=1, name=None):
    """Small things that lie on real ground: 'stones', 'leaves' (fallen) or 'flowers'. In metres, on flat ground from x0 to x1 and y0 to y1."""
    kinds = {'stones': '#8B857B', 'leaves': '#8A5A2A', 'flowers': '#E8D44A'}
    if what not in kinds: raise ValueError(f'scatter knows no "{what}". It knows: {", ".join(kinds)}')
    c = rgb(colour or kinds[what]); r = random.Random(seed); P, F, W = [], [], []; count = max(1, min(6000, int(count)))
    for i in range(count):
        x, y, k = r.uniform(x0, x1), r.uniform(y0, y1), size * r.uniform(.4, 1.5); n = len(P); a = r.uniform(0, 6.28)
        if what == 'stones':
            ring = [(math.cos(a + j * 1.05) * k * r.uniform(.7, 1.1), math.sin(a + j * 1.05) * k * r.uniform(.6, 1)) for j in range(6)]; P += [(x + u, y + v, z - k * .1) for u, v in ring] + [(x + u * .72, y + v * .72, z + k * r.uniform(.35, .6)) for u, v in ring]; F += [(n + j, n + (j + 1) % 6, n + 6 + (j + 1) % 6, n + 6 + j) for j in range(6)] + [tuple(n + 6 + j for j in range(6))]; W += [0] * 7
        elif what == 'leaves': u, v = math.cos(a), math.sin(a); P += [(x - u * k, y - v * k, z + .004), (x - v * k * .5, y + u * k * .5, z + k * r.uniform(.05, .4)), (x + u * k, y + v * k, z + .006), (x + v * k * .5, y - u * k * .5, z + k * r.uniform(.05, .4))]; F += [(n, n + 1, n + 2), (n, n + 2, n + 3)]; W += [i % 3] * 2
        else:
            h = z + size * r.uniform(2, 4); P.append((x, y, h))
            for j in range(10): q = a + j * .628; e = k * (.75 if j % 2 else .35); P.append((x + math.cos(q) * e, y + math.sin(q) * e, h + (k * .18 if j % 2 else 0)))
            F += [(n, n + 1 + j, n + 1 + (j + 1) % 10) for j in range(10)]; W += [i % 3] * 10
    stuff = [pbr('rock', c, scale=.3, name='Loose stones')] if what == 'stones' else [leaf(tuple(min(1, x * t) for x in c), f'{what.capitalize()} {i + 1}') for i, t in enumerate((.6, 1.0, 1.4))]
    o = bpy.data.objects.new(name or what.capitalize(), mesh_of(what, P, F, W, stuff)); bpy.context.scene.collection.objects.link(o); return o

def photo(path, seconds=30):
    """The finished picture as from a camera: every ray of light followed (Cycles), on the graphics card when there is one. The settings of the scene come back afterwards. How it was made."""
    s = bpy.context.scene; r = s.render; c = s.cycles; names = ('device', 'samples', 'use_adaptive_sampling', 'adaptive_threshold', 'use_denoising', 'time_limit', 'max_bounces', 'sample_clamp_indirect'); was = {k: getattr(c, k) for k in names}; f = r.image_settings; old = (r.engine, r.filepath, f.file_format, r.use_file_extension, r.resolution_x, r.resolution_y, r.resolution_percentage, r.use_persistent_data); media = getattr(f, 'media_type', None); card = False
    try:
        r.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences
        for t in ('OPTIX', 'CUDA', 'HIP', 'ONEAPI', 'METAL'):
            try: p.compute_device_type = t; p.get_devices()
            except (TypeError, RuntimeError): continue
            l = [d for d in p.devices if d.type == t]
            if l:
                for d in p.devices: d.use = d.type == t
                card = True; break
        c.device = 'GPU' if card else 'CPU'; c.samples = 160 if card else 48; c.use_adaptive_sampling = True; c.adaptive_threshold = .02; c.use_denoising = True; c.time_limit = float(seconds); c.max_bounces = 8; c.sample_clamp_indirect = 6
        k = 1920 / max(r.resolution_x, r.resolution_y); r.resolution_x, r.resolution_y, r.resolution_percentage = round(r.resolution_x * k), round(r.resolution_y * k), 100
        if media is not None: f.media_type = 'IMAGE'
        f.file_format = 'PNG'; r.use_file_extension = False; r.filepath = path; bpy.ops.render.render(write_still=True); return 'graphics card' if card else 'processor'
    finally:
        r.engine, r.filepath = old[:2]
        if media is not None: f.media_type = media
        f.file_format, r.use_file_extension, r.resolution_x, r.resolution_y, r.resolution_percentage, r.use_persistent_data = old[2:]
        for k, v in was.items(): setattr(c, k, v)

def leaf(c, name):
    m = bpy.data.materials.new(name); m.use_nodes = True; t = m.node_tree; N = Net(t); b = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED'); out = next(n for n in t.nodes if n.type == 'OUTPUT_MATERIAL'); r = N('ShaderNodeTexNoise'); N.put(r, 'Vector', N('ShaderNodeNewGeometry').outputs['Position']); N.put(r, 'Scale', 1.3)
    e = N('ShaderNodeHueSaturation'); N.put(e, 'Color', (*c, 1)); N.put(e, 'Value', N.range(r.outputs[0], .3, .7, .6, 1.25)); N.put(e, 'Hue', N.range(N.noise(N('ShaderNodeNewGeometry').outputs['Position'], 5.0, 3), .3, .7, .465, .515)); N.put(e, 'Saturation', .86); N.put(b, 'Base Color', e.outputs[0]); N.put(b, 'Roughness', .5)
    w, x = N('ShaderNodeBsdfTranslucent'), N('ShaderNodeMixShader'); N.put(w, 'Color', (min(1, c[0] * 1.5), min(1, c[1] * 1.6), c[2] * .6, 1)); N.put(x, 0, .3); t.links.new(b.outputs[0], x.inputs[1]); t.links.new(w.outputs[0], x.inputs[2]); t.links.new(x.outputs[0], out.inputs[0]); m.diffuse_color = (*c, 1); return m # light shines through a leaf

def meadow(x0, x1, y0, y1, z=0.0, blade=.12, colour='#5B8A34', thick=1.0, seed=1, name='Grass'):
    """Real blades of grass on flat ground from x0 to x1 and y0 to y1, in metres. For the part near the camera; far away pbr('grass') is enough. `thick`: how close they stand."""
    w, h = abs(x1 - x0), abs(y1 - y0); cell = 2.0; nx, ny = max(1, math.ceil(w / cell)), max(1, math.ceil(h / cell))
    while nx * ny > 900: cell *= 1.25; nx, ny = max(1, math.ceil(w / cell)), max(1, math.ceil(h / cell))
    r = random.Random(seed); m = leaf(rgb(colour), 'Blades of grass'); made = []; dx, dy = w / nx, h / ny
    for v in range(3): # three pieces of lawn, laid like carpet
        P, F = [], []
        for _ in range(int(min(4200, 520 * dx * dy * thick))):
            x, y, a, t = r.uniform(0, dx), r.uniform(0, dy), r.uniform(0, 6.28), blade * r.uniform(.5, 1.25); c, s = math.cos(a), math.sin(a); q = .0045 + blade * .02; b = t * r.uniform(.1, .5); n = len(P)
            P += [(x - c * q, y - s * q, 0), (x + c * q, y + s * q, 0), (x - s * b * .4 + c * q * .6, y + c * b * .4 + s * q * .6, t * .6), (x - s * b * .4 - c * q * .6, y + c * b * .4 - s * q * .6, t * .6), (x - s * b, y + c * b, t)]; F += [(n, n + 1, n + 2, n + 3), (n + 3, n + 2, n + 4)]
        made.append(mesh_of(f'{name} piece {v + 1}', P, F, [0] * len(F), [m]))
    l = []
    for i in range(nx):
        for j in range(ny): o = bpy.data.objects.new(name, made[r.randrange(3)]); o.location = (min(x0, x1) + i * dx, min(y0, y1) + j * dy, z); bpy.context.scene.collection.objects.link(o); l.append(o)
    return l

def guess(m, b):
    n = re.sub(r'[_\W]+', ' ', m.name).lower()
    for kind, words in WORDS:
        if re.search(rf'\b(?:{words})', n): return kind
    return 'metal' if b.inputs['Metallic'].default_value > .5 else 'paint' if b.inputs['Roughness'].default_value < .55 else 'plaster'

def is_flat(m):
    """One colour and nothing else: no texture, nothing wired to it. Glass, lamps and what one can see through are meant to be like that."""
    if not m.node_tree or re.search(r'glass|\bpane|mirror|screen|display|\bink\b', re.sub(r'[_\W]+', ' ', m.name).lower()): return None
    b = [n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED']
    if len(b) != 1 or any(n.type.startswith('TEX') or n.type in ('EMISSION', 'BUMP', 'NORMAL_MAP', 'GROUP') for n in m.node_tree.nodes): return None
    b = b[0]; v = lambda k: b.inputs[k].default_value if k in b.inputs else 0
    if any(i.is_linked for i in b.inputs) or v('Emission Strength') > 0 and sum(tuple(v('Emission Color'))[:3]) > .02 or v('Transmission Weight') > .2 or b.inputs['Alpha'].default_value < .98: return None
    return b

def used():
    l = {}
    for o in bpy.context.scene.objects:
        for s in getattr(o, 'material_slots', []):
            if s.material: l.setdefault(s.material.session_uid, (s.material, []))[1].append(o)
    return l

def refine(old=()):
    """Surfaces that came in this order as one flat colour get the real thing, in the same colour. What was there before stays. How many."""
    done = 0
    for uid, (m, things) in used().items():
        if uid in old or m.library: continue
        b = is_flat(m)
        if not b: continue
        kind = guess(m, b); metal = b.inputs['Metallic'].default_value; r = b.inputs['Roughness'].default_value; size = max((max(o.dimensions) for o in things), default=1); moving = any(o.animation_data or o.parent and o.parent.animation_data for o in things)
        dress(m, kind, tuple(b.inputs['Base Color'].default_value)[:3], scale=1 if size > .4 or KINDS[kind][0] not in ('brick', 'tiles', 'roof', 'stone') else .3, wear=.2, rough=r if abs(r - .5) > .001 else None, moves=moving); b.inputs['Metallic'].default_value = max(metal, KINDS[kind][6]); done += 1
    suns = [o for o in bpy.context.scene.objects if o.type == 'LIGHT' and o.data.type == 'SUN' and not o.hide_render and o.data.use_shadow]
    if len(suns) > 1:
        for o in sorted(suns, key=lambda o: -o.data.energy)[1:]: o.data.use_shadow = False
    return done

def surfaces():
    """For the testers: how many surfaces there are, how many are still one flat colour, and whether a sun throws shadows."""
    l = [m for m, _ in used().values()]; return {'surfaces': len(l), 'flat': sum(1 for m in l if is_flat(m)), 'suns_with_shadow': sum(1 for o in bpy.context.scene.objects if o.type == 'LIGHT' and o.data.type == 'SUN' and not o.hide_render and o.data.use_shadow)}
