import * as THREE from 'three';
import type { ShapeId } from '../../../shared/settings.ts';
import { Cosmos } from './cosmos.ts';
import { crowd, picture, PLACES, sign, type Form, type MindShape, type Place, type V3 } from './mind.ts';
import { FIGURES, placesOn, stand } from './shapes.ts';
import * as S from './shaders.ts';
import { THEMES, type ThemeId } from './themes.ts';

export type CoreState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'working' | 'alert' | 'offline';
export type PulseKind = 'accent' | 'alt' | 'attn';
export interface AgentNode { id: string; activity: number }
/** act: how much goes on. turn, tilt: how he faces the owner. voice: where it is heard or made. sign: another shape than the mind. loose: not together. */
interface Look { act: number; turn: number; tilt: number; gain: number; attn: number; loose: number; drift: number; voice?: Place; sign?: boolean; many?: boolean }
const L = (o: Partial<Look>): Look => ({ act: .15, turn: .1, tilt: .1, gain: 1, attn: 0, loose: 0, drift: 1, ...o });
/** The whole behaviour table. Tune here, nowhere else. */
export const LOOKS: Record<CoreState, Look> = {
  idle:      L({ turn: -.3 }),
  listening: L({ turn: .12, tilt: .04, act: .3, voice: 'hear' }),
  thinking:  L({ turn: .28, tilt: .12, act: 1 }),
  speaking:  L({ turn: -.34, tilt: .06, act: .4, voice: 'speak' }),
  working:   L({ turn: 0, act: .8, many: true }),
  alert:     L({ turn: -.2, act: 0, attn: 1, sign: true, drift: .5 }),
  offline:   L({ act: 0, gain: .5, loose: 1, drift: .3 }),
};
/** still: one finished picture, drawn again only when something changes. For computers without a graphics chip. */
export type Quality = 'still' | 'low' | 'medium' | 'high';
const LADDER: Quality[] = ['high', 'medium', 'low', 'still'];
const Q = { still: { n: 40_000, threads: 700, steps: 18, bloom: 5, dpr: 1 }, low: { n: 16_000, threads: 300, steps: 14, bloom: 4, dpr: 1 }, medium: { n: 32_000, threads: 800, steps: 20, bloom: 5, dpr: 1.5 }, high: { n: 52_000, threads: 1500, steps: 26, bloom: 6, dpr: 2 } };
const MORPH = 1.5, HOP = .7, DIST = 3.4, NEVER = -99;

export interface CoreOptions { quality?: Quality; theme?: ThemeId; shape?: ShapeId; reducedMotion?: boolean; onQuality?(q: Quality): void;
  /** The quality was chosen by the owner and stays. Without it, it follows what this computer can do. */ fixed?: boolean;
  /** Drawing took so much of the computer that it was cut down although the owner chose this quality: fewer pictures, or a still one. */ onRelief?(how: 'slower' | 'still'): void;
  /** Just before a picture is calculated, and right after it. One loop drives everything that moves with the core. */ before?(): void; after?(): void }

export class JarvisCore {
  state: CoreState = 'idle'; theme: ThemeId; quality: Quality; /** what he looks like */ figure: ShapeId;
  readonly renderer: THREE.WebGLRenderer;
  reduced: boolean;
  /** Auto mode: the points stand in little cubes in every theme, so it shows without colour. */
  auto = false;
  /** 0..1 smoothed loudness currently shown. Read by tests and by the HUD's text meter. */
  level = 0;
  /** The first look draws itself; it is there only while it is chosen. */ private cosmos: Cosmos | null = null; private spots!: ReturnType<typeof placesOn>; private angle = 0; private nodes: AgentNode[] = [];
  private scene = new THREE.Scene(); private fs = new THREE.Scene(); private flat = new THREE.Camera();
  private u: Record<string, THREE.IUniform>; private points!: THREE.Points; private threads!: THREE.LineSegments; private bg!: THREE.Mesh; private quad!: THREE.Mesh; private shape!: MindShape;
  private rt!: THREE.WebGLRenderTarget; private mips: THREE.WebGLRenderTarget[] = [];
  private mDown!: THREE.RawShaderMaterial; private mUp!: THREE.RawShaderMaterial; private mFinal!: THREE.RawShaderMaterial;
  private look = { ...LOOKS.idle }; private pal: Record<string, THREE.Color> = {}; private blocks = 0;
  private specT = new Float32Array(32); private spec = new Float32Array(32); private levelT = 0;
  private agents = new Map<string, { x: number; y: number; tx: number; ty: number; act: number; actT: number }>(); private jobSize = .37;
  private clock = 0; private raf = 0; private last = 0; private w = 1; private h = 1; private center = { x: 0, y: 0, scale: 1 }; /** where it is now: it glides there */ private at = { x: 0, y: 0, scale: 0 };
  /** What lights up: where, and when on this clock. */ private fires: { p: V3; t: number }[] = []; private hop: { p: V3; q: V3; t: number } | null = null; private lastThought: { p: V3; t: number } = { p: PLACES.plan, t: NEVER };
  /** The other shape: what is loaded, what is wanted, and until when. */ private loaded = ''; private form: Form | null = null; private seen: { key: string; form: Form; until: number } | null = null; private mix = 0; /** what the question is about */ asks: 'question' | 'mail' = 'question';
  /** Pictures drawn so far. */ frames = 0; private reasons = new Set<string>(); private seenFrames = 0; private seenSince = 0; private skip = 1; private once = 0; private retryAt = 0; private retryIn = 120_000; private lost = false; private gaps = 0;
  /** Drawing by the processor: shares it with everything else, Jarvis included. */ private soft = false; private cost = 0; private rest = 0; private slow = 0; private chosen: Quality | 'auto' = 'auto'; /** what is shown instead of the owner's choice, because that was too much */ relief: 'slower' | 'still' | null = null;

  constructor(readonly canvas: HTMLCanvasElement, private o: CoreOptions = {}) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.autoClear = false; this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.soft = software(this.renderer); this.quality = o.quality ?? (this.soft ? 'still' : 'high'); this.theme = o.theme ?? 'halcyon'; this.figure = o.shape ?? 'brain'; this.reduced = !!o.reducedMotion;
    const v = (x: unknown) => ({ value: x });
    this.u = { uTime: v(0), uClock: v(0), uRot: v(new THREE.Matrix3()), uTurn: v(new THREE.Matrix3()), uSwim: v(0), uCenter: v(new THREE.Vector2()), uR: v(new THREE.Vector2(1, 1)), uDist: v(DIST), uInk: v(0), uFire: v(Array.from({ length: 14 }, () => new THREE.Vector4(0, 0, 0, -1))),
      uPx: v(1), uM: v(0), uMany: v(0), uSize: v(.37), uWave: v(0), uSpec: v(new Float32Array(8)), uLoose: v(0), uBlocks: v(0), uGo: v(0), uGain: v(1), uFrom: v(new THREE.Vector3()), uP: v(new THREE.Vector3()), uQ: v(new THREE.Vector3()), uJobs: v(Array.from({ length: 8 }, () => new THREE.Vector4())), uCount: v(1),
      uShow: v(1), uThin: v(1), uAct: v(.2), uAttn: v(0), uRes: v(new THREE.Vector2(1, 1)), uCool: v(new THREE.Color()), uW1: v(new THREE.Color()), uW2: v(new THREE.Color()), uW3: v(new THREE.Color()), uAttnC: v(new THREE.Color()), uBg: v(new THREE.Color()), uBg2: v(new THREE.Color()) };
    this.setTheme(this.theme, true); this.build();
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; this.stop(); }); canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.build(); this.resize(this.w, this.h); this.start(); });
  }
  private mat(vs: string, fs: string, extra: Partial<THREE.ShaderMaterialParameters> = {}, uniforms: Record<string, THREE.IUniform> = this.u) {
    return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, ...extra });
  }
  private build() {
    this.scene.clear(); this.points?.geometry.dispose(); this.threads?.geometry.dispose(); if (this.figure !== 'cosmos') { this.cosmos?.dispose(); this.cosmos = null; } this.flatWork(); this.fires = []; this.hop = null; this.seenSpots = [];
    if (this.figure === 'cosmos') { const c = this.cosmos ??= new Cosmos(this.theme); c.setState(this.state); c.setAgents(this.nodes); c.build(this.quality, (vs, fs, extra, u) => this.mat(vs, fs, extra, u), S.flatVert); this.spots = { places: PLACES, any: () => PLACES.plan }; return; }
    const q = Q[this.quality], pre = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const, s = this.shape = FIGURES[this.figure].make(q.n, q.threads, q.steps); // counted out from a fixed number: the same at every start
    this.spots = placesOn(this.figure, s); this.lastThought = { p: this.spots.places.plan, t: NEVER };
    const g = new THREE.BufferGeometry(), put = (name: string, a: Float32Array, k: number): void => { g.setAttribute(name, new THREE.BufferAttribute(a, k)); };
    put('position', s.pos, 3); put('aPos', s.pos, 3); put('aNor', s.nor, 3); put('aW', s.w, 1); put('aGlow', s.glow, 1); put('aSeed', s.seed, 2); put('bPos', new Float32Array(q.n * 3), 3); put('bCol', new Float32Array(q.n * 3), 3);
    this.points = new THREE.Points(g, this.mat(S.pointVert, S.pointFrag, pre)); this.points.frustumCulled = false; this.loaded = ''; this.form = null; this.mix = 0;
    const l = new THREE.BufferGeometry(), ib = new THREE.InterleavedBuffer(s.lines, 5); l.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0)); l.setAttribute('aPos', new THREE.InterleavedBufferAttribute(ib, 3, 0)); l.setAttribute('aRun', new THREE.InterleavedBufferAttribute(ib, 2, 3));
    this.threads = new THREE.LineSegments(l, this.mat(S.lineVert, S.lineFrag, pre)); this.threads.frustumCulled = false; this.threads.renderOrder = 1; this.points.renderOrder = 2;
    this.bg = new THREE.Mesh(plane(), this.mat(S.flatVert, S.bgFrag)); this.bg.frustumCulled = false; this.bg.renderOrder = -1; this.scene.add(this.bg, this.threads, this.points);
  }
  /** What every figure needs: the passes that make the light glow. */
  private flatWork() {
    if (!this.quad) { const t = () => ({ value: null as THREE.Texture | null });
      this.mDown = this.mat(S.flatVert, S.downFrag, {}, { tIn: t(), uTexel: { value: new THREE.Vector2() }, uThresh: { value: 0 } });
      this.mUp = this.mat(S.flatVert, S.upFrag, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }, { tIn: t(), uTexel: { value: new THREE.Vector2() }, uK: { value: 1 } });
      this.mFinal = this.mat(S.flatVert, S.finalFrag, {}, { tScene: t(), tBloom: t(), uBloom: { value: .5 }, uClock: this.u.uClock, uInk: this.u.uInk, uRes: this.u.uRes });
      this.quad = new THREE.Mesh(plane(), this.mFinal); this.quad.frustumCulled = false; this.fs.add(this.quad); }
  }
  /** x,y: centre of the core in CSS px of the canvas; r: CSS px radius it should fill. Lets the HUD dock the core anywhere without resizing the canvas. */
  place(x: number, y: number, r: number) { if (x !== this.center.x || y !== this.center.y || r !== this.center.scale) this.touch(); this.center = { x, y, scale: r }; if (!this.at.scale || this.quality === 'still' || this.reduced) this.at = { ...this.center }; }
  private dpr = 1;
  resize(w: number, h: number, dpr = window.devicePixelRatio) {
    this.w = w; this.h = h; const d = Math.min(dpr, Q[this.quality].dpr); this.renderer.setPixelRatio(d); this.renderer.setSize(w, h, false);
    const W = Math.max(2, Math.round(w * d)), H = Math.max(2, Math.round(h * d)); (this.u.uRes.value as THREE.Vector2).set(W, H); this.dpr = d;
    this.rt?.dispose(); this.mips.forEach(m => m.dispose()); const op = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.rt = new THREE.WebGLRenderTarget(W, H, op); this.mips = Array.from({ length: Q[this.quality].bloom }, (_, i) => new THREE.WebGLRenderTarget(Math.max(2, W >> (i + 1)), Math.max(2, H >> (i + 1)), op));
    if (this.center.scale === 1) this.place(w / 2, h / 2, Math.min(w, h) * .4);
  }
  /** Another figure. The points are counted out anew; where he stands, what he does and his jobs stay. */
  setShape(f: ShapeId) { if (f === this.figure) return; this.figure = f; this.seen = null; this.build(); this.measure(); this.touch(); }
  setQuality(q: Quality) { if (q !== this.quality) { this.quality = q; this.build(); this.resize(this.w, this.h); this.o.onQuality?.(q); } this.measure(); if (this.started) this.start(); }
  /** What the owner chose in Settings. 'auto' starts where the graphics chip suggests and goes down when pictures come too slowly. */
  choose(q: Quality | 'auto') { const same = q === this.chosen; this.chosen = q; this.o.fixed = q !== 'auto'; if (same && this.relief) return; this.relief = null; this.cost = this.rest = this.slow = 0; if (q !== 'auto') this.setQuality(q); else if (this.soft) this.setQuality('still'); }
  private relieve(how: 'slower' | 'still') { const was = this.relief; this.relief = how; if (how === 'still') this.setQuality('still'); if (was !== how) this.o.onRelief?.(how); }
  /** Without a graphics chip every picture is made by the processor, on all its cores. So one is measured now and then, drawing gets at most a third of the time, and when that leaves too few pictures it becomes a still one. */
  private weigh() { if (!this.soft || this.quality === 'still') return; const t = performance.now(); this.renderer.getContext().readPixels(0, 0, 1, 1, 0x1908, 0x1401, new Uint8Array(4)); const ms = performance.now() - t; this.cost = this.cost ? this.cost * .8 + ms * .2 : ms; }
  /** Stop drawing while nobody can see it, or while the screen must stay quiet. The last picture stays. */
  pause(why: string, on: boolean) { const was = this.reasons.size > 0; if (on) this.reasons.add(why); else this.reasons.delete(why); if (on && !was) { cancelAnimationFrame(this.raf); this.raf = 0; clearTimeout(this.once); this.once = 0; } else if (!on && was && !this.reasons.size && this.started) this.start(); }
  get paused(): boolean { return this.reasons.size > 0; }
  /** Pictures are being made one after the other. */
  get drawing(): boolean { return this.raf !== 0; }
  private measure() { this.seenSince = 0; this.seenFrames = 0; this.skip = 1; }
  /** Something changed. Only a still picture needs to know; the running loop shows it anyway. */
  touch() { if (this.quality !== 'still' || !this.started || this.paused || this.once) return; this.once = window.setTimeout(() => { this.once = 0; if (this.quality !== 'still' || this.paused || !this.started) return; this.o.before?.(); this.settle(); this.render(); this.o.after?.(); }, 120); }
  /** The end of every movement at once: for a picture that does not move. */
  private settle() { this.cosmos?.settle(); this.at = { ...this.center }; this.levelT = 0; this.specT.fill(0); for (let i = 0; i < 12; i++) this.step(.4); }
  setTheme(t: ThemeId, now = false) { if (t !== this.theme) this.touch(); this.theme = t; const T = THEMES[t]; for (const k of ['bg', 'bg2', 'cool', 'w1', 'w2', 'w3', 'attn'] as const) { const c = new THREE.Color(); c.setStyle(T[k], T.ink ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace); this.pal[k] = c; }
    this.u.uInk.value = T.ink ? 1 : 0; this.cosmos?.setTheme(t, now); if (now) { this.applyPal(1); this.blocks = T.blocks; } }
  private applyPal(k: number) { const m = { uBg: 'bg', uBg2: 'bg2', uCool: 'cool', uW1: 'w1', uW2: 'w2', uW3: 'w3', uAttnC: 'attn' } as const; for (const u in m) (this.u[u].value as THREE.Color).lerp(this.pal[m[u as keyof typeof m]], k); }
  setState(s: CoreState) { if (s === this.state) return; this.state = s; this.cosmos?.setState(s); this.touch(); }
  /** Feed real audio: 32 bands 0..1 and an overall level 0..1. Call every frame or whenever you have data. */
  setAudio(bands: ArrayLike<number>, level: number) { for (let i = 0; i < 32; i++) this.specT[i] = bands[i] ?? 0; this.levelT = level; }
  /** One small mind per real agent (max 8 drawn; the page lists the rest). */
  setAgents(list: AgentNode[]) { this.nodes = list; this.cosmos?.setAgents(list); this.touch(); const ids = new Set(list.map((a) => a.id)); for (const k of this.agents.keys()) if (!ids.has(k)) this.agents.delete(k); if (!list.length) return; const c = crowd(list.length); this.jobSize = c.size;
    c.at.forEach((p, i) => { const a = list[i]!, e = this.agents.get(a.id); if (e) { e.tx = p.x; e.ty = p.y; e.actT = a.activity; } else this.agents.set(a.id, { x: p.x * .3, y: p.y * .3, tx: p.x, ty: p.y, act: 0, actT: a.activity }); }); }
  private light(p: V3, wait = 0) { this.fires.push({ p, t: this.clock + wait }); if (this.fires.length > 9) this.fires.shift(); this.touch(); }
  /** A thought or a step at its place. Shortly after another one the light runs over from there first. */
  think(place: Place) { const q = this.spots.places[place], from = this.lastThought, near = this.clock - from.t < 12 && from.p !== q && !this.reduced; this.lastThought = { p: q, t: this.clock }; if (near) this.hop = { p: from.p, q, t: this.clock }; this.light(q, near ? HOP * .85 : 0); }
  /** Something real happened: a message arrived, a result came back. dir and kind are how the page tells them apart; the mind shows where. */
  pulse(strength = 1, dir: 1 | -1 = 1, kind: PulseKind = 'accent') { this.cosmos?.pulse(this.clock, strength, dir, kind); if (strength >= .5) this.light(this.spots.places[kind === 'alt' ? 'recall' : kind === 'attn' ? 'choose' : dir < 0 ? 'hear' : 'move']); }
  /** Where a part of the mind is on the page now (CSS px). */
  spot(place: Place) { return this.screen(this.spots.places[place]); }
  private screen(p: V3) { const m = (this.u.uRot.value as THREE.Matrix3).elements, x = m[0]! * p[0] + m[3]! * p[1] + m[6]! * p[2], y = m[1]! * p[0] + m[4]! * p[1] + m[7]! * p[2], z = m[2]! * p[0] + m[5]! * p[1] + m[8]! * p[2], k = DIST / (DIST - z) * this.at.scale; return { x: this.at.x + x * k, y: this.at.y - y * k }; }
  /** A picture the owner showed, or one he made: for a few seconds his whole mind becomes it. */
  imagine(rgba: ArrayLike<number>, w: number, h: number, seconds = 4.5) { if (this.cosmos) return; /* threads cannot become a picture */ this.seen = { key: `picture ${++this.pictures}`, form: picture(rgba, w, h, this.shape.n), until: this.clock + seconds + MORPH }; this.touch(); if (this.quality === 'still') setTimeout(() => { this.seen = null; this.touch(); }, seconds * 1000); /* a still mind has no clock of its own */ } private pictures = 0;
  /** Screen position (CSS px) for the name under an agent's small mind. */
  agentScreen(id: string) { if (this.cosmos) return this.cosmos.agentScreen(id, this.w, this.h); const a = this.agents.get(id); if (!a) return null; const s = this.at.scale; return { x: this.at.x + a.x * s, y: this.at.y - (a.y - this.jobSize * .74) * s, above: false }; }

  /** Which other shape the points should take now, if any. It is only changed while nobody can see it. */
  private wanted(): string { if (this.seen && (this.clock > this.seen.until || LOOKS[this.state].sign || !this.seen.form.pos.length || this.seen.form.pos.length !== this.shape.n * 3)) this.seen = null; return LOOKS[this.state].sign ? this.asks : this.seen?.key ?? ''; }
  private morph(dt: number) { if (this.cosmos) return;
    const want = this.wanted(); if (want && want !== this.loaded && this.mix <= 0) { this.form = want === 'question' || want === 'mail' ? sign(want, this.shape.n) : this.seen!.form; this.loaded = want; const g = this.points.geometry; for (const [k, a] of [['bPos', this.form.pos], ['bCol', this.form.col]] as const) { const b = g.getAttribute(k) as THREE.BufferAttribute; (b.array as Float32Array).set(a); b.needsUpdate = true; } }
    const up = !!want && want === this.loaded; this.mix = Math.min(1, Math.max(0, this.reduced ? (up ? 1 : 0) : this.mix + (up ? dt : -dt * (want ? 2 : 1)) / MORPH));
  }
  step(dt: number) {
    const u = this.u, T = LOOKS[this.state], k = (r: number) => 1 - Math.exp(-dt * r), m = this.reduced ? .12 : 1, l = this.look, still = this.reduced ? 0 : 1;
    this.clock += dt; u.uClock.value = this.clock % 3600; u.uTime.value = (u.uTime.value + dt * m) % 7200;
    for (const key of ['act', 'turn', 'tilt', 'gain', 'attn', 'loose', 'drift'] as const) l[key] += (T[key] - l[key]) * k(2.4);
    for (const key of ['x', 'y', 'scale'] as const) this.at[key] += (this.center[key] - this.at[key]) * k(4.5);
    for (let i = 0; i < 32; i++) { const t = this.specT[i]!, c = this.spec[i]!; this.spec[i] = c + (t - c) * k(t > c ? 16 : 4.5); } // fast attack, slow release
    this.level += (this.levelT - this.level) * k(this.levelT > this.level ? 18 : 4.5); const bands = u.uSpec.value as Float32Array; for (let i = 0; i < 8; i++) bands[i] = (this.spec[i * 4]! + this.spec[i * 4 + 1]! + this.spec[i * 4 + 2]! + this.spec[i * 4 + 3]!) / 4;
    u.uWave.value = this.level * (this.reduced ? .45 : 1); if (T.voice) (u.uFrom.value as THREE.Vector3).fromArray(this.spots.places[T.voice]);
    if (this.cosmos) { this.cosmos.step({ dt, clock: this.clock, reduced: this.reduced, auto: this.auto, level: this.level, spec: this.spec, at: this.at, w: this.w, h: this.h, pixels: u.uRes.value as THREE.Vector2 }); return; }
    const F = FIGURES[this.figure as Exclude<ShapeId, 'cosmos'>]; this.angle += dt * m * F.spin * (1 + l.act * 1.2 + this.level); (u.uTurn.value as THREE.Matrix3).set(...(stand(F, this.angle) as Parameters<THREE.Matrix3['set']>)); u.uSwim.value = F.swim;
    const yaw = l.turn * F.look + Math.sin(u.uTime.value * .33) * .15 * l.drift, tilt = l.tilt * F.look + Math.sin(u.uTime.value * .27 + 1) * .04 * l.drift, cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(tilt), sp = Math.sin(tilt), b = 1 + Math.sin(u.uTime.value * 1.5) * .006 * still;
    (u.uRot.value as THREE.Matrix3).set(cy * b, 0, sy * b, sp * sy * b, cp * b, -sp * cy * b, -cp * sy * b, sp * b, cp * cy * b);
    this.morph(dt); u.uM.value = this.mix; const many = T.many && this.agents.size ? 1 : 0; u.uMany.value += (many - u.uMany.value) * (this.reduced ? 1 : k(3.4)); if (u.uMany.value < .002) u.uMany.value = 0;
    let i = 0; const J = u.uJobs.value as THREE.Vector4[]; for (const a of this.agents.values()) { a.x += (a.tx - a.x) * k(2.6); a.y += (a.ty - a.y) * k(2.6); a.act += (a.actT - a.act) * k(4); J[i++]!.set(a.x, a.y, 0, a.act * .7); } if (i) u.uCount.value = i; u.uSize.value += (this.jobSize - u.uSize.value) * k(4);
    this.burn(); u.uAct.value = l.act; u.uLoose.value = l.loose; u.uAttn.value = l.attn; u.uShow.value = (1 - this.mix) ** 3 * (1 - u.uMany.value) * (1 - l.loose * .8) * l.gain;
    if (this.hop) { const g = (this.clock - this.hop.t) / HOP; u.uGo.value = g; (u.uP.value as THREE.Vector3).fromArray(this.hop.p); (u.uQ.value as THREE.Vector3).fromArray(this.hop.q); if (g >= 1) { this.hop = null; u.uGo.value = 0; } }
    this.applyPal(k(4)); this.blocks += (Math.max(THEMES[this.theme].blocks, this.auto ? 1 : 0) - this.blocks) * k(2.2); u.uBlocks.value = this.blocks < .01 ? 0 : this.blocks;
    const r = this.at.scale, px = r * this.dpr / 315; (u.uCenter.value as THREE.Vector2).set(this.at.x / this.w * 2 - 1, 1 - this.at.y / this.h * 2); (u.uR.value as THREE.Vector2).set(r / (this.w / 2), r / (this.h / 2)); u.uPx.value = px; u.uThin.value = Math.min(1, px);
    u.uGain.value = l.gain * (1 + this.level * .35) * Math.sqrt(52_000 / this.shape.n); // fewer points have to be a little brighter each
  }
  /** Real thoughts first, then his own small sparks: few at rest, many while he thinks. */
  private burn() {
    const F = this.u.uFire.value as THREE.Vector4[], act = this.look.act, time = this.u.uTime.value as number; this.fires = this.fires.filter((f) => this.clock - f.t < 5); let n = 0; for (const f of this.fires) { const age = this.clock - f.t; if (age > 0 && n < 8) F[n++]!.set(f.p[0], f.p[1], f.p[2], age); }
    const beat = 2.6 - 1.9 * Math.min(1, act); this.phase += Math.max(0, time - this.phaseAt) / (beat * 6); this.phaseAt = time; if (this.state !== 'offline') for (let k = 0; k < 6; k++) { const x = this.phase + k / 6, i = Math.floor(x), p = this.where(k, i), age = (x - i) * beat * 6; if (age < 5) F[n++]!.set(p[0], p[1], p[2], age); }
    while (n < 14) F[n++]!.w = -1;
  }
  private phase = .35; private phaseAt = 0; private seenSpots: { i: number; p: V3 }[] = [];
  private where(k: number, i: number): V3 { const s = this.seenSpots[k]; if (s?.i === i) return s.p; const p = this.spots.any(k * 57 + i, this.angle); this.seenSpots[k] = { i, p }; return p; }
  private pass(m: THREE.RawShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.renderer.setRenderTarget(to); this.renderer.render(this.fs, this.flat); }
  render() {
    this.frames++; const R = this.renderer; R.setRenderTarget(this.rt); R.render(this.cosmos?.scene ?? this.scene, this.flat); const c = this.cosmos;
    const B = THEMES[this.theme].ink ? 0 : c?.bloom ?? THEMES[this.theme].bloom;
    if (B) { let src = this.rt; const M = this.mips; M.forEach((t, i) => { this.mDown.uniforms.tIn.value = src.texture; this.mDown.uniforms.uTexel.value.set(1 / src.width, 1 / src.height); this.mDown.uniforms.uThresh.value = c && !i ? .35 : 0; this.pass(this.mDown, t); src = t; });
      for (let i = M.length - 1; i > 0; i--) { this.mUp.uniforms.tIn.value = M[i].texture; this.mUp.uniforms.uTexel.value.set(1 / M[i].width, 1 / M[i].height); this.mUp.uniforms.uK.value = c ? .95 : .6; this.pass(this.mUp, M[i - 1]); } }
    this.mFinal.uniforms.tScene.value = this.rt.texture; this.mFinal.uniforms.tBloom.value = this.mips[0].texture; this.mFinal.uniforms.uBloom.value = B; this.pass(this.mFinal, null);
  }
  private started = false;
  /** Visible and active: full rate. Idle: 30 a second. Slower than half of that for a second: one step down, much slower: straight to a still picture. */
  start() {
    this.started = true; if (this.raf || this.paused || this.lost) return; this.last = performance.now(); this.measure(); if (this.quality === 'still') return this.touch();
    const f = (t: number) => { if (this.quality === 'still') { this.raf = 0; return this.touch(); } this.raf = requestAnimationFrame(f); const el = t - this.last, want = Math.max(this.rest, this.reduced ? 90 : ['idle', 'offline', 'alert'].includes(this.state) ? 31 : 0);
      if (el < want) return; this.last = t; this.o.before?.(); this.step(Math.min(this.rest ? .3 : .05, el / 1000)); const t0 = performance.now(); this.render(); this.o.after?.(); if (this.soft) return this.share(performance.now() - t0); if (!this.o.fixed) this.judge(t, el, want ? 1000 / (want + 3) : 60); else this.mind(t, el); };
    this.raf = requestAnimationFrame(f);
  }
  /** `made`: what the page itself needed. The picture is really finished only when a pixel of it can be read. */
  private share(made: number) {
    if (this.quality === 'still') return; const first = !this.cost; this.weigh(); if (first) return; if (this.seenFrames++ < 3) return; const all = made + this.cost; this.rest = Math.max(50, all * 3);
    if (this.rest <= 400) { this.slow = 0; if (this.rest > 120) this.relieve('slower'); return; } if (++this.slow >= 4) this.relieve('still'); // fewer than three pictures a second are no movement
  }
  /** A quality chosen by hand on a graphics chip that cannot keep up: after five seconds of standing pictures one step down, never up again by itself. */
  private mind(t: number, el: number) {
    if (el > 1500) return; if (!this.seenSince) { this.seenSince = t; this.seenFrames = 0; return; } this.seenFrames++; const ms = t - this.seenSince; if (ms < 1200) return; const fps = this.seenFrames / ms * 1000; this.seenSince = t; this.seenFrames = 0; if (this.skip) { this.skip--; return; }
    if (fps >= 9) { this.slow = 0; return; } if (++this.slow < 4) return; this.slow = 0; const q = LADDER[LADDER.indexOf(this.quality) + 1] ?? 'still'; if (q === 'still') this.relieve('still'); else { this.setQuality(q); this.relief = 'slower'; this.o.onRelief?.('slower'); }
  }
  /** Counts pictures against the clock. The first moment after a change is left out: starting up is slow on every computer. */
  private judge(t: number, el: number, wanted: number) {
    if (el > 1500) { this.seenSince = 0; if (++this.gaps > 2) this.setQuality('still'); return; } // once is a laptop waking up, three times is a slow one
    if (!this.seenSince) { this.seenSince = t; this.seenFrames = 0; return; } this.seenFrames++; const ms = t - this.seenSince; if (ms < 1200) return; const fps = this.seenFrames / ms * 1000; this.seenSince = t; this.seenFrames = 0; if (this.skip) { this.skip--; return; }
    this.gaps = 0; if (fps < (this.quality === 'low' ? Math.min(15, wanted * .55) : wanted * .55)) { this.setQuality(fps < 7 ? 'still' : LADDER[LADDER.indexOf(this.quality) + 1]!); this.retryAt = t + this.retryIn; this.retryIn *= 5; }
    else if (this.retryAt && t > this.retryAt && this.quality !== 'high' && fps > wanted * .9) { this.retryAt = 0; this.setQuality(LADDER[LADDER.indexOf(this.quality) - 1]!); } // it was only busy for a while
  }
  stop() { this.started = false; cancelAnimationFrame(this.raf); this.raf = 0; clearTimeout(this.once); this.once = 0; }
  dispose() { this.stop(); this.rt?.dispose(); this.mips.forEach(m => m.dispose()); this.points?.geometry.dispose(); this.threads?.geometry.dispose(); this.cosmos?.dispose(); this.renderer.dispose(); }
}
/** One triangle that covers the whole picture. */
function plane(): THREE.BufferGeometry { const b = new THREE.BufferGeometry(); b.setAttribute('aPos', new THREE.Float32BufferAttribute([-1, -1, 3, -1, -1, 3], 2)); b.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3)); return b; }
/** Chrome draws with the processor when there is no usable graphics chip. Then even the simplest moving picture takes all of it. */
function software(r: THREE.WebGLRenderer): boolean { try { const g = r.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'); return !!x && /swiftshader|basic render|llvmpipe|softpipe|software/i.test(String(g.getParameter(x.UNMASKED_RENDERER_WEBGL))); } catch { return false; } }
