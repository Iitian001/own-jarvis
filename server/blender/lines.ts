/**
 * Short lines for Blender's own Python Console, for steps that have no sure key, and for asking Blender what is true.
 * Every line is one of the templates below. What is filled in: numbers within limits, and entries of the lists in this file, written here in our own words. Never text: not from a model, not from the screen, not the owner's words, not the name of an object.
 * No line touches files, the network, the operating system, Blender's settings or add-ons, imports anything, deletes an object, saves, opens or quits. Those stay outside and ask as before.
 * `render()` is the only way to a text. It checks every value again, so whoever has the values can check the text: same values, same text.
 */
type V3 = [number, number, number];
/** Colours by name, as six letters. */
export const HEX: Record<string, string> = { red: 'E01010', blue: '1040E0', green: '10A020', yellow: 'F0C010', orange: 'F06010', purple: '7020C0', pink: 'F060A0', white: 'F0F0F0', black: '080808', brown: '603010', grey: '808080', 'light blue': '50B0F0', 'dark blue': '081050', 'dark green': '084010', 'dark red': '700808', turquoise: '10B0A0', gold: 'F0B030', silver: 'C0C0C8', skin: 'E0A080', sand: 'D0B070', night: '05081A', /** Blender's own grey of new things */ clay: 'E7E7E7' };
/** Kinds of surface: metal, rough, glass, glow. */
export const SURFACE: Record<string, [metal: number, rough: number, glass: number, glow: number]> = { plain: [0, 0.5, 0, 0], shiny: [0, 0.08, 0, 0], metal: [1, 0.2, 0, 0], rough: [0, 0.95, 0, 0], glass: [0, 0.03, 1, 0], glowing: [0, 0.5, 0, 6] };
export const SHAPE: Record<string, string> = { cube: 'mesh.primitive_cube_add(size=2)', ball: 'mesh.primitive_uv_sphere_add(segments=48,ring_count=24)', cylinder: 'mesh.primitive_cylinder_add(vertices=48)', cone: 'mesh.primitive_cone_add(vertices=48)', roof: 'mesh.primitive_cone_add(vertices=4)', ring: 'mesh.primitive_torus_add()', monkey: 'mesh.primitive_monkey_add()', plane: 'mesh.primitive_plane_add(size=2)', rock: 'mesh.primitive_ico_sphere_add(subdivisions=2)' };
const LAMP = { sun: 'SUN', point: 'POINT', area: 'AREA', spot: 'SPOT' } as const, VIEW = { solid: 'SOLID', colours: 'MATERIAL', finished: 'RENDERED', lines: 'WIREFRAME' } as const, WHAT = { place: 'location', turn: 'rotation_euler', size: 'scale' } as const;
const SIDE: Record<string, string> = { top: 'p.normal.z>.9', bottom: 'p.normal.z<-.9', front: 'p.normal.y<-.9', back: 'p.normal.y>.9', left: 'p.normal.x<-.9', right: 'p.normal.x>.9', all: 'True' };
const FACE = { extrude: [-50, 50], inset: [0.001, 10], bevel: [0.001, 10], subdivide: [1, 6] } as const;
/** What stands in Blender's own list, for choosing by kind. */ const BASE: Record<string, string> = { cube: 'Cube', ball: 'Sphere', cylinder: 'Cylinder', cone: 'Cone', roof: 'Cone', ring: 'Torus', monkey: 'Suzanne', plane: 'Plane', rock: 'Icosphere', text: 'Text', camera: 'Camera', light: 'Light', sun: 'Sun' };

export type Line =
  | { t: 'look' }
  /** one new thing, in its place, sized, turned (degrees) and coloured */ | { t: 'add'; shape: string; at: V3; size: V3; turn: V3; colour: string; surface: string; smooth: boolean }
  /** up to four new things at once, so that a whole snowman does not need nine lines */ | { t: 'several'; things: Extract<Line, { t: 'add' }>[] }
  | { t: 'colour'; colour: string } | { t: 'surface'; surface: string } | { t: 'smooth'; on: boolean }
  | { t: 'show'; as: keyof typeof VIEW } | { t: 'choose'; kind: string; which: 'first' | 'last' }
  | /** at the frame Blender stands on */ { t: 'mark'; what: keyof typeof WHAT } | { t: 'spin'; frames: number; turns: number } | { t: 'frame'; n: number } | { t: 'length'; n: number }
  | { t: 'lamp'; kind: keyof typeof LAMP; at: V3; turn: V3; strength: number; colour: string } | { t: 'brighter'; by: number } | { t: 'sky'; colour: string; strength: number }
  /** the camera goes where it sees everything */ | { t: 'camera'; from: V3 }
  | { t: 'faces'; side: string; how: keyof typeof FACE; by: number }
  | { t: 'round'; steps: number } | { t: 'mirror'; axis: 0 | 1 | 2 } | { t: 'row'; count: number; axis: 0 | 1 | 2; gap: number } | { t: 'thick'; by: number } | { t: 'soft'; by: number } | { t: 'apply' } | { t: 'hole' } | { t: 'join' }
  | { t: 'body'; kind: 'falls' | 'stays' }
  /** starts the picture; the answer comes only when Blender is done with it */ | { t: 'picture' };

/* ---------- the only ways from a value into a line ---------- */
export class Wrong extends Error { constructor(why: string) { super(`That does not belong in a line for Blender: ${why}.`); this.name = 'Wrong'; } }
const num = (v: unknown, lo: number, hi: number, whole = false): string => { if (typeof v !== 'number' || !Number.isFinite(v) || v < lo || v > hi || (whole && !Number.isInteger(v))) throw new Wrong('a number outside its limits'); return String(+v.toFixed(4)).replace(/e.*$/, ''); };
const v3 = (v: unknown, lo: number, hi: number): string => { if (!Array.isArray(v) || v.length !== 3) throw new Wrong('three numbers were expected'); return `(${v.map((x) => num(x, lo, hi)).join(',')})`; };
const of = <T>(l: Record<string, T>, k: unknown, what: string): T => { if (typeof k !== 'string' || !Object.hasOwn(l, k)) throw new Wrong(`an unknown ${what}`); return l[k]!; };
const yes = (v: unknown): string => { if (typeof v !== 'boolean') throw new Wrong('yes or no was expected'); return v ? 'True' : 'False'; };
const only = (l: object, keys: string[]): void => { for (const k of Object.keys(l)) if (k !== 't' && !keys.includes(k)) throw new Wrong('a value nobody asked for'); };
/** Blender counts light, not what the eye sees. */
export const linear = (hex: string): V3 => [0, 2, 4].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return +(v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).toFixed(4); }) as V3;
const rgba = (c: unknown): string => `(${linear(of(HEX, c, 'colour')).join(',')},1)`;
const deg = (v: unknown): string => `tuple(radians(a) for a in ${v3(v, -3600, 3600)})`;

/* ---------- the lines ---------- */
const SOLID = "{'MESH','CURVE','SURFACE','META','FONT'}", SEL = `[o for o in C.selected_objects if o.type in ${SOLID}]`, MESH = "[o for o in C.selected_objects if o.type=='MESH']";
/** Small helpers a line begins with. _m: the thing's own material, a new one when it has none or shares it. _n: the node with its colour. _s: sets one value of it. */
const HELP = {
  m: "_m=lambda o:(setattr(o,'active_material',D.materials.new('Jarvis')) if not o.active_material else setattr(o,'active_material',o.active_material.copy()) if o.active_material.users>1 else None,setattr(o.active_material,'use_nodes',True),o.active_material)[-1]",
  n: "_n=lambda m:next((n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED'),None) if m and m.node_tree else None",
  s: "_s=lambda n,k,v:setattr(n.inputs[k],'default_value',v) if k in n.inputs else None",
  c: "_c=lambda o,v:(_s(_n(_m(o)),'Base Color',v),setattr(o.active_material,'diffuse_color',v))",
  f: "_f=lambda o,m,r,g,e:(_s(_n(_m(o)),'Metallic',m),_s(_n(o.active_material),'Roughness',r),_s(_n(o.active_material),'Transmission Weight',g),_s(_n(o.active_material),'Transmission',g),_s(_n(o.active_material),'Emission Color',_n(o.active_material).inputs['Base Color'].default_value[:]),_s(_n(o.active_material),'Emission Strength',e),setattr(o.active_material,'metallic',m),setattr(o.active_material,'roughness',r))",
  o: "bpy.ops.object.mode_set(mode='OBJECT') if C.object and C.mode!='OBJECT' else None",
};
const DYE = [HELP.m, HELP.n, HELP.s, HELP.c], FINE = [HELP.m, HELP.n, HELP.s, HELP.f], fine = (s: unknown): string => of(SURFACE, s, 'surface').map((v) => num(v, 0, 10)).join(','), polish = (o: string, on: string): string => `(${o}.data.polygons.foreach_set('use_smooth',[${on}]*len(${o}.data.polygons)),${o}.data.update())`;
function body(l: Line): string[] {
  switch (l.t) {
    case 'look': only(l, []); return [];
    case 'add': only(l, ['shape', 'at', 'size', 'turn', 'colour', 'surface', 'smooth']); return [HELP.o, ...DYE, HELP.f, `bpy.ops.${of(SHAPE, l.shape, 'shape')}`, `C.object.location=${v3(l.at, -1000, 1000)}`, `C.object.rotation_euler=${deg(l.turn)}`, `C.object.scale=${v3(l.size, 0.001, 1000)}`, `_c(C.object,${rgba(l.colour)})`, `_f(C.object,${fine(l.surface)})`, polish('C.object', yes(l.smooth))];
    case 'several': { only(l, ['things']); if (!Array.isArray(l.things) || l.things.length < 1 || l.things.length > 4 || l.things.some((x) => x?.t !== 'add')) throw new Wrong('one to four new things were expected'); const all = l.things.map((x) => body(x)); return [...new Set(all.flatMap((x) => x.slice(0, 6))), ...all.flatMap((x) => x.slice(6))]; } // the first six pieces of "add" are the helpers, the same for each
    case 'colour': only(l, ['colour']); return [...DYE, `[_c(o,${rgba(l.colour)}) for o in ${SEL}]`];
    case 'surface': only(l, ['surface']); return [...FINE, `[_f(o,${fine(l.surface)}) for o in ${SEL}]`];
    case 'smooth': only(l, ['on']); return [`[${polish('o', yes(l.on))} for o in ${MESH}]`];
    case 'show': only(l, ['as']); return [`[setattr(s.shading,'type','${of(VIEW, l.as, 'view')}') for a in C.screen.areas for s in a.spaces if s.type=='VIEW_3D']`];
    case 'choose': { only(l, ['kind', 'which']); const at = of({ first: '0', last: '-1' }, l.which, 'place'); return [HELP.o, `_l=[o for o in C.scene.objects if o.name.split('.')[0]=='${of(BASE, l.kind, 'kind')}' and o.visible_get()]`, '_l and [o.select_set(False) for o in C.selected_objects]', `_l and (_l[${at}].select_set(True),setattr(C.view_layer.objects,'active',_l[${at}]))`]; }
    case 'mark': only(l, ['what']); return [`1/int(all([o.keyframe_insert('${of(WHAT, l.what, 'value')}') for o in C.selected_objects]))`]; // Blender says for each whether it took it; if not, the line ends here and there is no answer
    case 'spin': only(l, ['frames', 'turns']); return [`_e=${num(l.frames, 2, 10_000, true)}`, `[(o.keyframe_insert('rotation_euler',frame=1),setattr(o.rotation_euler,'z',o.rotation_euler.z+radians(360*${num(l.turns, -100, 100)})),o.keyframe_insert('rotation_euler',frame=_e)) for o in C.selected_objects]`, 'C.scene.frame_end=_e', 'C.scene.frame_set(1)'];
    case 'frame': only(l, ['n']); return [`C.scene.frame_set(${num(l.n, 0, 10_000, true)})`];
    case 'length': only(l, ['n']); return [`C.scene.frame_end=${num(l.n, 1, 10_000, true)}`];
    case 'lamp': only(l, ['kind', 'at', 'turn', 'strength', 'colour']); return [HELP.o, `bpy.ops.object.light_add(type='${of(LAMP, l.kind, 'light')}',location=${v3(l.at, -1000, 1000)},rotation=${deg(l.turn)})`, `C.object.data.energy=${num(l.strength, 0, 100_000)}`, `C.object.data.color=${rgba(l.colour)}[:3]`];
    case 'brighter': only(l, ['by']); return [`[setattr(o.data,'energy',min(1000000,o.data.energy*${num(l.by, 0.01, 100)})) for o in C.scene.objects if o.type=='LIGHT' and (o in C.selected_objects or not [q for q in C.selected_objects if q.type=='LIGHT'])]`];
    case 'sky': only(l, ['colour', 'strength']); return [`[(setattr(n.inputs[0],'default_value',${rgba(l.colour)}),setattr(n.inputs[1],'default_value',${num(l.strength, 0, 100)})) for n in (C.scene.world.node_tree.nodes if C.scene.world and C.scene.world.node_tree else []) if n.type=='BACKGROUND']`];
    case 'camera': only(l, ['from']); return ['C.view_layer.update()', `_p=[o.matrix_world@Vector(v) for o in C.scene.objects if o.type in ${SOLID} and o.visible_get() and max(o.dimensions)<25 for v in o.bound_box] or [Vector((-1,-1,-1)),Vector((1,1,1))]`, '_o=sum(_p,Vector())/len(_p)', `_d=Vector(${v3(l.from, -1, 1)}).normalized()`, '_k=C.scene.camera', "_k and (setattr(_k,'location',_o+_d*max((v-_o).length for v in _p)*1.08/sin(atan(tan(_k.data.angle/2)*.5625))),setattr(_k,'rotation_euler',(-_d).to_track_quat('-Z','Y').to_euler()))", "[setattr(a.spaces.active.region_3d,'view_perspective','CAMERA') for a in C.screen.areas if a.type=='VIEW_3D' and _k]"];
    case 'faces': { only(l, ['side', 'how', 'by']); const [lo, hi] = of(FACE as unknown as Record<string, [number, number]>, l.how, 'way'), n = num(l.by, lo, hi, l.how === 'subdivide'), what = { extrude: `mesh.extrude_region_shrink_fatten(TRANSFORM_OT_shrink_fatten={'value':${n}})`, inset: `mesh.inset(thickness=${n})`, bevel: `mesh.bevel(offset=${n},segments=3)`, subdivide: `mesh.subdivide(number_cuts=${n})` }[l.how];
      return [HELP.o, "_g=C.object if C.object and C.object.type=='MESH' else None", `_g and (bpy.ops.object.mode_set(mode='EDIT'),bpy.ops.mesh.select_mode(type='FACE'),bpy.ops.mesh.select_all(action='DESELECT'),bpy.ops.object.mode_set(mode='OBJECT'),[setattr(p,'select',${of(SIDE, l.side, 'side')}) for p in _g.data.polygons],bpy.ops.object.mode_set(mode='EDIT'),bpy.ops.${what},bpy.ops.object.mode_set(mode='OBJECT'))`]; }
    case 'round': only(l, ['steps']); return [`[(lambda m:(setattr(m,'levels',${num(l.steps, 1, 4, true)}),setattr(m,'render_levels',${num(l.steps, 1, 4, true)})))(o.modifiers.new('Round','SUBSURF')) for o in ${MESH}]`, `[${polish('o', 'True')} for o in ${MESH}]`];
    case 'mirror': only(l, ['axis']); return [`[setattr(o.modifiers.new('Mirror','MIRROR'),'use_axis',${of({ 0: '(True,False,False)', 1: '(False,True,False)', 2: '(False,False,True)' }, String(l.axis), 'axis')}) for o in ${MESH}]`];
    case 'row': only(l, ['count', 'axis', 'gap']); return [`[(lambda m:(setattr(m,'count',${num(l.count, 2, 100, true)}),setattr(m,'relative_offset_displace',${of({ 0: '(1,0,0)', 1: '(0,1,0)', 2: '(0,0,1)' }, String(l.axis), 'axis')}),setattr(m,'relative_offset_displace',Vector(m.relative_offset_displace)*${num(l.gap, 1, 20)})))(o.modifiers.new('Row','ARRAY')) for o in ${MESH}]`];
    case 'thick': only(l, ['by']); return [`[setattr(o.modifiers.new('Thick','SOLIDIFY'),'thickness',${num(l.by, 0.001, 10)}) for o in ${MESH}]`];
    case 'soft': only(l, ['by']); return [`[(lambda m:(setattr(m,'width',${num(l.by, 0.001, 10)}),setattr(m,'segments',4)))(o.modifiers.new('Soft','BEVEL')) for o in ${MESH}]`, `[${polish('o', 'True')} for o in ${MESH}]`];
    case 'apply': only(l, []); return [HELP.o, '[bpy.ops.object.modifier_apply(modifier=n) for n in [m.name for m in C.object.modifiers]] if C.object else None'];
    case 'hole': only(l, []); return ["_g=[o for o in C.scene.objects if o.type=='MESH' and o!=C.object][-1:]", "C.object and C.object.type=='MESH' and _g and (lambda m:(setattr(m,'operation','DIFFERENCE'),setattr(m,'object',C.object)))(_g[0].modifiers.new('Hole','BOOLEAN'))", "C.object and _g and setattr(C.object,'display_type','WIRE')", "C.object and _g and setattr(C.object,'hide_render',True)"];
    case 'join': only(l, []); return [HELP.o, `len(${MESH})>1 and C.object in ${MESH} and bpy.ops.object.join()`];
    case 'body': only(l, ['kind']); return [HELP.o, `_g=C.object if C.object and C.object.type=='MESH' else None`, '_g and not _g.rigid_body and bpy.ops.rigidbody.object_add()', `_g and setattr(_g.rigid_body,'type','${of({ falls: 'ACTIVE', stays: 'PASSIVE' }, l.kind, 'kind')}')`];
    case 'picture': only(l, []); return [HELP.o, "_r=bpy.ops.render.render('INVOKE_DEFAULT')"];
    default: throw new Wrong('an unknown line');
  }
}
/** What Blender says about itself, on the clipboard: words as numbers (hex), so that no name can look like anything else. */
const H = '_h=lambda s:s.encode().hex()', TELL = (id: string): string => `setattr(bpy.context.window_manager,'clipboard','|'.join(['JV1','${id}',_h(D.filepath),str(int(D.is_dirty)),C.mode if C.object else 'OBJECT',str(C.scene.frame_current),str(C.scene.frame_end),_w[0],_w[1],_w[2],_b,_t(),_y(),str(int(any(i.type=='RENDER_RESULT' and i.has_data for i in D.images))),';'.join(','.join([_h(o.name),o.type,str(int(o.select_get())),str(int(o==C.view_layer.objects.active)),*['%.4f'%v for v in (*o.location,*o.rotation_euler,*o.scale)],*(['%.4f'%v for v in _q(o)] or ['-']*5),str(int(o.type=='MESH' and len(o.data.polygons)>0 and all(p.use_smooth for p in o.data.polygons))),str(len(o.modifiers)),str(int(bool(o.animation_data and o.animation_data.action))),o.rigid_body.type if o.rigid_body else '-']) for o in C.scene.objects)]))`;
/** Counted before and after: things, faces, light, modifiers. So a line whose work cannot be seen in one number still has to show that something became different. */
const COUNT = ["_t=lambda:','.join(str(v) for v in (len(C.scene.objects),sum(len(o.data.polygons) for o in C.scene.objects if o.type=='MESH'),round(sum(o.data.energy for o in C.scene.objects if o.type=='LIGHT'),2),sum(len(o.modifiers) for o in C.scene.objects)))", '_b=_t()'];
const SEE = ["_y=lambda:','.join('%.4f'%v for n in (C.scene.world.node_tree.nodes if C.scene.world and C.scene.world.node_tree else []) if n.type=='BACKGROUND' for v in n.inputs[0].default_value[:3])","_w=([a.spaces[1].type for a in C.screen.areas if a==C.area and len(a.spaces)>1]+['-'])[:1]+([a.spaces.active.shading.type for a in C.screen.areas if a.type=='VIEW_3D']+['-'])[:1]+([a.spaces.active.region_3d.view_perspective for a in C.screen.areas if a.type=='VIEW_3D']+['-'])[:1]", "_q=lambda o:(lambda n:[*n.inputs['Base Color'].default_value[:3],n.inputs['Metallic'].default_value,n.inputs['Roughness'].default_value] if n else [])(_n(o.active_material))"];
const NEVER = /import|__|\bopen\b|exec|eval|compile|globals|getattr|subprocess|\bos\b|\bsys\b|socket|urllib|script|preferences|wm\.|\.remove|delete|quit|save|load|\\|\n|\r/;

/** Undo: the console adds a step of its own after each line, but takes the last one away first when it has the same name ("Console Execute"). With our own step of that name right before it, each line is one step of its own, and one Ctrl+Z takes back one line. */
/** The one text for these values. `id`: twelve letters made for this one line; the answer carries it. */
export function render(l: Line, id: string): string {
  if (!/^[0-9a-f]{12}$/.test(id)) throw new Wrong('its number'); if (!l || typeof l !== 'object') throw new Wrong('no line'); l = JSON.parse(JSON.stringify(l)) as Line; /* plain values that cannot change between the look and the use */ const b = body(l), have = b.includes(HELP.n), quiet = l.t === 'look' || l.t === 'picture' || l.t === 'show' || l.t === 'frame';
  const tell = l.t === 'picture' ? [`bpy.app.timers.register(lambda:.2 if bpy.app.is_job_running('RENDER') else ${TELL(id)},first_interval=.4)`] : [TELL(id)];
  const text = [...(have ? [] : [HELP.n]), H, ...COUNT, ...b, ...(quiet ? [] : ["bpy.ops.ed.undo_push(message='Console Execute')"]), ...SEE, ...tell].join(';'); if (NEVER.test(text) || !/^[\x20-\x7e]+$/.test(text)) throw new Wrong('something that never stands there'); return text;
}

/* ---------- the answer ---------- */
export type Thing = { name: string; type: string; chosen: boolean; active: boolean; at: V3; turn: V3; size: V3; /** Blender's own numbers */ colour?: V3; metal?: number; rough?: number; smooth: boolean; modifiers: number; moves: boolean; body: string };
export type Scene = { file: string; dirty: boolean; mode: string; frame: number; end: number; /** what the area was before the console */ was: string; view: string; from: string; picture: boolean; /** things, faces, light and modifiers before the line and after it */ before: number[]; after: number[]; sky: number[]; things: Thing[] };
const words = (h: string): string => { if (!/^([0-9a-f]{2})*$/.test(h)) throw new Wrong('the answer'); return Buffer.from(h, 'hex').toString('utf8'); };
/** Reads the answer to exactly this line. undefined: it is something else. It is data about the scene and never anything more. */
export function answer(text: string | undefined, id: string): Scene | undefined {
  const p = text?.split('|'); if (p?.length !== 15 || p[0] !== 'JV1' || p[1] !== id) return undefined;
  try {
    const list = (t: string): number[] => t.split(',').filter(Boolean).map(Number), things = p[14]!.split(';').filter(Boolean).map((s): Thing => { const f = s.split(','), n = (i: number): number => { const v = Number(f[i]); if (!Number.isFinite(v)) throw new Wrong('the answer'); return v; }, t = (i: number): V3 => [n(i), n(i + 1), n(i + 2)]; if (f.length !== 22) throw new Wrong('the answer'); return { name: words(f[0]!), type: f[1]!, chosen: f[2] === '1', active: f[3] === '1', at: t(4), turn: t(7), size: t(10), ...(f[13] === '-' ? {} : { colour: t(13), metal: n(16), rough: n(17) }), smooth: f[18] === '1', modifiers: n(19), moves: f[20] === '1', body: f[21]! }; });
    return { file: words(p[2]!), dirty: p[3] === '1', mode: p[4]!, frame: Number(p[5]), end: Number(p[6]), was: p[7]!, view: p[8]!, from: p[9]!, before: list(p[10]!), after: list(p[11]!), sky: list(p[12]!), picture: p[13] === '1', things };
  } catch { return undefined; }
}
/** Did it work? true, or what is wrong, in words for the owner. Only what Blender itself said counts. */
export function right(l: Line, s: Scene): true | string {
  const on = s.things.filter((o) => o.chosen), act = s.things.find((o) => o.active), solid = on.filter((o) => /^(MESH|CURVE|SURFACE|META|FONT)$/.test(o.type)), near = (a: number | undefined, b: number, by = 0.006): boolean => a !== undefined && Math.abs(a - b) <= by, none = 'Nothing with a surface is selected in Blender.', nope = 'Blender did not take it.', more = (i: number): number => s.after[i]! - s.before[i]!, mesh = on.some((o) => o.type === 'MESH');
  const dyed = (o: Thing | undefined, c: string): boolean => linear(HEX[c]!).every((v, i) => near(o?.colour?.[i], v)), fined = (o: Thing | undefined, k: string): boolean => near(o?.metal, SURFACE[k]![0]) && near(o?.rough, SURFACE[k]![1]);
  switch (l.t) {
    case 'look': return true; case 'picture': return s.picture || 'Blender has no finished picture.';
    case 'add': return (more(0) === 1 && !!act && l.at.every((v, i) => near(act.at[i], v)) && dyed(act, l.colour)) || nope;
    case 'several': return (more(0) === l.things.length && l.things.every((x) => s.things.some((o) => x.at.every((v, i) => near(o.at[i], v)) && x.size.every((v, i) => near(o.size[i], v)) && dyed(o, x.colour) && fined(o, x.surface)))) || nope;
    case 'colour': return !solid.length ? none : solid.every((o) => dyed(o, l.colour)) || nope; case 'surface': return !solid.length ? none : solid.every((o) => fined(o, l.surface)) || nope;
    case 'smooth': return !mesh ? none : on.every((o) => o.type !== 'MESH' || o.smooth === l.on) || nope;
    case 'show': return s.view === VIEW[l.as] || nope; case 'choose': return (on.length === 1 && act?.chosen && act.name.split('.')[0] === BASE[l.kind]) || `I do not see any ${l.kind} in this scene.`;
    case 'mark': return !on.length ? 'Nothing is selected in Blender.' : on.every((o) => o.moves) || nope; case 'spin': return !on.length ? 'Nothing is selected in Blender.' : (s.end === l.frames && on.every((o) => o.moves)) || nope;
    case 'frame': return s.frame === l.n || nope; case 'length': return s.end === l.n || nope; case 'lamp': return (more(0) === 1 && act?.type === 'LIGHT' && l.at.every((v, i) => near(act.at[i], v))) || nope;
    case 'brighter': return !s.things.some((o) => o.type === 'LIGHT') ? 'There is no light in this scene.' : more(2) !== 0 || nope; case 'sky': return !s.sky.length ? 'This scene has no background to colour.' : linear(HEX[l.colour]!).every((v, i) => near(s.sky[i], v)) || nope; case 'camera': return !s.things.some((o) => o.type === 'CAMERA') ? 'There is no camera in this scene.' : s.from === 'CAMERA' || nope;
    case 'faces': return act?.type !== 'MESH' ? none : more(1) > 0 || nope; case 'round': case 'mirror': case 'row': case 'thick': case 'soft': return !mesh ? none : more(3) > 0 || nope;
    case 'apply': return !act ? 'Nothing is selected in Blender.' : !s.before[3] ? 'There is no modifier on it.' : act.modifiers === 0 || nope; case 'hole': return more(3) === 1 || 'For a hole there have to be two things: the last one is cut out of the other.'; case 'join': return more(0) < 0 || 'Select two things or more first.';
    case 'body': return act?.type === 'MESH' ? act.body === (l.kind === 'falls' ? 'ACTIVE' : 'PASSIVE') || nope : none;
  }
}
/** In plain words, for the question and the log. */
export function told(l: Line): string {
  const at = (v: V3): string => v.map((x) => +x.toFixed(2)).join(', ');
  switch (l.t) {
    case 'look': return 'look at the scene'; case 'add': return `add a ${l.surface === 'plain' ? '' : `${l.surface} `}${l.colour} ${l.shape} at ${at(l.at)}`; case 'several': return l.things.map(told).join('; '); case 'colour': return `colour it ${l.colour}`; case 'surface': return `make it ${l.surface}`; case 'smooth': return l.on ? 'make it smooth' : 'make it flat'; case 'show': return `show it: ${l.as}`; case 'choose': return `choose the ${l.which} ${l.kind}`;
    case 'mark': return `remember its ${l.what} at this moment`; case 'spin': return `turn it ${l.turns} times in ${l.frames} frames`; case 'frame': return `go to frame ${l.n}`; case 'length': return `end the animation at frame ${l.n}`; case 'lamp': return `add a ${l.colour} ${l.kind} light at ${at(l.at)}`; case 'brighter': return `light times ${l.by}`; case 'sky': return `${l.colour} background`; case 'camera': return 'put the camera where it sees everything';
    case 'faces': return `${l.how} the ${l.side} side by ${l.by}`; case 'round': return 'round it off'; case 'mirror': return 'mirror it'; case 'row': return `${l.count} in a row`; case 'thick': return `make it ${l.by} thick`; case 'soft': return `soft edges, ${l.by}`; case 'apply': return 'apply its modifiers'; case 'hole': return 'cut it out of the other one'; case 'join': return 'join them'; case 'body': return l.kind === 'falls' ? 'let it fall' : 'let it stand firm'; case 'picture': return 'make a picture';
  }
}
