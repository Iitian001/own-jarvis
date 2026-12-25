import * as THREE from 'three';
import * as S from './shaders.ts';
import { THEMES, type ThemeId } from './themes.ts';

export type CoreState = 'idle' | 'listening' | 'thinking' | 'speaking' | 'working' | 'alert' | 'offline';
export type PulseKind = 'accent' | 'alt' | 'attn';
export interface AgentNode { id: string; activity: number }
interface Look { shape: number; spin: number; flow: number; twist: number; breath: number; packet: number; speed: number; dir: number; gain: number; hot: number; heart: number; attn: number; width: number; gather: number }
const L = (o: Partial<Look>): Look => ({ shape: 0, spin: .1, flow: .8, twist: 1.2, breath: 1, packet: .16, speed: .1, dir: 1, gain: 1, hot: .4, heart: .55, attn: 0, width: 1, gather: 0, ...o });
/** The whole behaviour table. Tune here, nowhere else. */
export const LOOKS: Record<CoreState, Look> = {
  idle:      L({ gain: .82, packet: .1 }),
  listening: L({ shape: S.SHAPES.iris, spin: .12, flow: .35, twist: .6, packet: .38, speed: .26, dir: -1, heart: .3, hot: .2, gain: 1.05 }),
  thinking:  L({ shape: S.SHAPES.knot, spin: .5, flow: .5, twist: 1.6, packet: .6, speed: .55, heart: .25, hot: .2, gain: .5 }),
  speaking:  L({ shape: S.SHAPES.voice, spin: .22, flow: .18, twist: .9, packet: .3, speed: .45, heart: .7, hot: .7, gain: .85 }),
  working:   L({ shape: S.SHAPES.swarm, spin: .4, flow: .35, twist: 1, packet: .75, speed: .6, heart: .55, hot: .6, gain: .68 }),
  alert:     L({ shape: S.SHAPES.bipyramid, spin: .12, flow: 0, twist: 0, breath: 0, packet: 0, speed: 0, heart: .3, hot: .1, attn: .85, gain: .45 }),
  offline:   L({ spin: .02, flow: .3, twist: .3, breath: .3, packet: 0, speed: 0, heart: .05, gain: .28, gather: 1 }),
};
/** still: one finished picture, drawn again only when something changes. For computers without a graphics chip. */
export type Quality = 'still' | 'low' | 'medium' | 'high';
const LADDER: Quality[] = ['high', 'medium', 'low', 'still'];
const Q = { still: { n: 260, seg: 64, dust: 0, bloom: 3, dpr: 1 }, low: { n: 260, seg: 88, dust: 0, bloom: 3, dpr: 1 }, medium: { n: 520, seg: 120, dust: 500, bloom: 4, dpr: 1.5 }, high: { n: 900, seg: 160, dust: 1100, bloom: 5, dpr: 2 } };

export interface CoreOptions { quality?: Quality; theme?: ThemeId; reducedMotion?: boolean; onQuality?(q: Quality): void;
  /** The quality was chosen by the owner and stays. Without it, it follows what this computer can do. */ fixed?: boolean;
  /** Drawing took so much of the computer that it was cut down although the owner chose this quality: fewer pictures, or a still one. */ onRelief?(how: 'slower' | 'still'): void;
  /** Just before a picture is calculated, and right after it. One loop drives everything that moves with the core. */ before?(): void; after?(): void }

export class JarvisCore {
  state: CoreState = 'idle'; theme: ThemeId; quality: Quality;
  readonly renderer: THREE.WebGLRenderer;
  reduced: boolean;
  /** Auto mode: the threads break into blocks in every theme, so it shows without colour. */
  auto = false;
  /** 0..1 smoothed loudness currently shown. Read by tests and by the HUD's text meter. */
  level = 0;
  private scene = new THREE.Scene(); private fs = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(26, 1, .1, 50); private flat = new THREE.Camera();
  private u: Record<string, THREE.IUniform>; private strands!: THREE.Mesh; private dust?: THREE.Points; private bg!: THREE.Mesh; private quad!: THREE.Mesh;
  private rt!: THREE.WebGLRenderTarget; private mips: THREE.WebGLRenderTarget[] = [];
  private mDown!: THREE.RawShaderMaterial; private mUp!: THREE.RawShaderMaterial; private mFinal!: THREE.RawShaderMaterial;
  private look = { ...LOOKS.idle }; private pal: Record<string, THREE.Color> = {}; private fracture = 0;
  private specT = new Float32Array(32); private spec = new Float32Array(32); private levelT = 0;
  private agents = new Map<string, { id: string; pos: THREE.Vector3; target: THREE.Vector3; act: number; actT: number }>();
  private pulseI = 0; private clock = 0; private raf = 0; private last = 0; private w = 1; private h = 1; private center = { x: 0, y: 0, scale: 1 };
  private queue: CoreState | null = null;
  /** Pictures drawn so far. */ frames = 0; private reasons = new Set<string>(); private seenFrames = 0; private seenSince = 0; private skip = 1; private once = 0; private retryAt = 0; private retryIn = 120_000; private lost = false; private gaps = 0;
  /** Drawing by the processor: shares it with everything else, Jarvis included. */ private soft = false; private cost = 0; private rest = 0; private slow = 0; private chosen: Quality | 'auto' = 'auto'; /** what is shown instead of the owner's choice, because that was too much */ relief: 'slower' | 'still' | null = null;

  constructor(readonly canvas: HTMLCanvasElement, private o: CoreOptions = {}) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: 'high-performance' });
    this.renderer.autoClear = false; this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.soft = software(this.renderer); this.quality = o.quality ?? (this.soft ? 'still' : 'high'); this.theme = o.theme ?? 'halcyon'; this.reduced = !!o.reducedMotion;
    const v = (x: unknown) => ({ value: x });
    this.u = { uTime: v(0), uClock: v(0), uSpin: v(0), uFlow: v(1), uTwist: v(1), uBreath: v(1), uLevel: v(0), uBass: v(0), uTreble: v(0), uFracture: v(0), uWidth: v(1), uPx: v(1), uGather: v(0),
      uA: v(0), uB: v(0), uMix: v(1), uSpec: v(this.spec), uAgents: v(Array.from({ length: 8 }, () => new THREE.Vector4(1, 0, 0, 0))), uAgentCount: v(0), uRes: v(new THREE.Vector2(1, 1)),
      uVP: v(new THREE.Matrix4()), uCam: v(new THREE.Vector3()), uGain: v(1), uPacket: v(.1), uPacketSpeed: v(.1), uDir: v(1), uHot: v(.5), uInk: v(0), uAttn: v(0), uHeart: v(.5), uScale: v(1), uCenter: v(new THREE.Vector2()),
      uPulse: v(Array.from({ length: 8 }, () => new THREE.Vector4(-99, 0, 1, 0))),
      uDeep: v(new THREE.Color()), uMid: v(new THREE.Color()), uHotC: v(new THREE.Color()), uAlt: v(new THREE.Color()), uAttnC: v(new THREE.Color()), uBg: v(new THREE.Color()), uBg2: v(new THREE.Color()) };
    this.setTheme(this.theme, true); this.build();
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; this.stop(); }); canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.build(); this.resize(this.w, this.h); this.start(); });
  }
  private mat(vs: string, fs: string, extra: Partial<THREE.ShaderMaterialParameters> = {}, uniforms: Record<string, THREE.IUniform> = this.u) {
    return new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: vs, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false, ...extra });
  }
  private build() {
    this.scene.clear(); this.strands?.geometry.dispose(); this.dust?.geometry.dispose();
    const q = Q[this.quality], pre = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
    let r = 7; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647);         // seeded: same creature every launch
    const g = new THREE.InstancedBufferGeometry(); const T: number[] = [], Sd: number[] = [], ix: number[] = [];
    for (let i = 0; i <= q.seg; i++) { T.push(i / q.seg, i / q.seg); Sd.push(-1, 1); if (i < q.seg) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    const tri = new Float32Array(T.length * 3); g.setAttribute('position', new THREE.BufferAttribute(tri, 3));
    g.setAttribute('aT', new THREE.Float32BufferAttribute(T, 1)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(Sd, 1)); g.setIndex(ix);
    const seed = new Float32Array(q.n * 4), phi = new Float32Array(q.n);
    for (let i = 0; i < q.n; i++) { seed.set([rnd(), rnd(), rnd(), rnd()], i * 4); phi[i] = ((i * .61803398875) % 1) * Math.PI * 2; }
    g.setAttribute('iSeed', new THREE.InstancedBufferAttribute(seed, 4)); g.setAttribute('iPhi', new THREE.InstancedBufferAttribute(phi, 1)); g.instanceCount = q.n;
    this.strands = new THREE.Mesh(g, this.mat(S.strandVert, S.strandFrag, { ...pre, side: THREE.DoubleSide })); this.strands.frustumCulled = false;
    const tg = () => { const b = new THREE.BufferGeometry(); b.setAttribute('aPos', new THREE.Float32BufferAttribute([-1, -1, 3, -1, -1, 3], 2)); b.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3)); return b; };
    this.bg = new THREE.Mesh(tg(), this.mat(S.heartVert, S.bgFrag)); this.bg.frustumCulled = false; this.bg.renderOrder = -1; this.scene.add(this.bg);
    if (q.dust) { const d = new THREE.BufferGeometry(); const s = new Float32Array(q.dust * 4).map(rnd); d.setAttribute('iSeed', new THREE.BufferAttribute(s, 4)); d.setAttribute('position', new THREE.BufferAttribute(new Float32Array(q.dust * 3), 3));
      this.dust = new THREE.Points(d, this.mat(S.dustVert, S.dustFrag, pre)); this.dust.frustumCulled = false; this.scene.add(this.dust); }
    this.scene.add(this.strands);
    if (!this.quad) { const t = () => ({ value: null as THREE.Texture | null });
      this.mDown = this.mat(S.heartVert, S.downFrag, {}, { tIn: t(), uTexel: { value: new THREE.Vector2() }, uThresh: { value: 0 } });
      this.mUp = this.mat(S.heartVert, S.upFrag, { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor }, { tIn: t(), uTexel: { value: new THREE.Vector2() }, uK: { value: 1 } });
      this.mFinal = this.mat(S.heartVert, S.finalFrag, {}, { tScene: t(), tBloom: t(), uBloom: { value: .5 }, uClock: this.u.uClock, uInk: this.u.uInk, uRes: this.u.uRes });
      this.quad = new THREE.Mesh(tg(), this.mFinal); this.quad.frustumCulled = false; this.fs.add(this.quad); }
  }
  /** x,y: centre of the core in CSS px of the canvas; r: CSS px radius it should fill. Lets the HUD dock the core anywhere without resizing the canvas. */
  place(x: number, y: number, r: number) { if (x !== this.center.x || y !== this.center.y || r !== this.center.scale) this.touch(); this.center = { x, y, scale: r }; this.dust?.geometry.setDrawRange(0, Math.round(Q[this.quality].dust * Math.min(1, this.w * this.h / 1.3e6 * .8))); }
  resize(w: number, h: number, dpr = window.devicePixelRatio) {
    this.w = w; this.h = h; const d = Math.min(dpr, Q[this.quality].dpr); this.renderer.setPixelRatio(d); this.renderer.setSize(w, h, false);
    const W = Math.max(2, Math.round(w * d)), H = Math.max(2, Math.round(h * d)); (this.u.uRes.value as THREE.Vector2).set(W, H); this.u.uPx.value = d;
    this.rt?.dispose(); this.mips.forEach(m => m.dispose()); const op = { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter };
    this.rt = new THREE.WebGLRenderTarget(W, H, op); this.mips = Array.from({ length: Q[this.quality].bloom }, (_, i) => new THREE.WebGLRenderTarget(Math.max(2, W >> (i + 1)), Math.max(2, H >> (i + 1)), op));
    if (this.center.scale === 1) this.place(w / 2, h / 2, Math.min(w, h) * .4);
  }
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
  private settle() { this.u.uMix.value = 1; if (this.queue) this.setState(this.queue); this.u.uMix.value = 1; this.levelT = 0; this.specT.fill(0); for (let i = 0; i < 12; i++) this.step(.4); }
  setTheme(t: ThemeId, now = false) { if (t !== this.theme) this.touch(); this.theme = t; const T = THEMES[t]; for (const k of ['bg', 'bg2', 'deep', 'mid', 'hot', 'alt', 'attn'] as const) { const c = new THREE.Color(); c.setStyle(T[k], T.ink ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace); this.pal[k] = c; }
    this.u.uInk.value = T.ink ? 1 : 0; if (now) { this.applyPal(1); this.fracture = T.fracture; } }
  private applyPal(k: number) { const m = { uBg: 'bg', uBg2: 'bg2', uDeep: 'deep', uMid: 'mid', uHotC: 'hot', uAlt: 'alt', uAttnC: 'attn' } as const; for (const u in m) (this.u[u].value as THREE.Color).lerp(this.pal[m[u as keyof typeof m]], k); }
  setState(s: CoreState) { if (s === this.state) { this.queue = null; return; } if (s !== 'working' && this.state !== 'working' && this.u.uMix.value < .55) { this.queue = s; return; }  // finish the current morph first, then go: never a pop. Working agents show at once.
    this.state = s; this.queue = null; this.touch(); const sh = LOOKS[s].shape; if (sh !== this.u.uB.value) { this.u.uA.value = this.u.uB.value; this.u.uB.value = sh; this.u.uMix.value = this.reduced ? 1 : 0; } }
  /** Feed real audio: 32 bands 0..1 and an overall level 0..1. Call every frame or whenever you have data. */
  setAudio(bands: ArrayLike<number>, level: number) { for (let i = 0; i < 32; i++) this.specT[i] = bands[i] ?? 0; this.levelT = level; }
  /** One lobe per real agent (max 8 drawn; the HUD lists the rest). */
  setAgents(list: AgentNode[]) { this.touch(); const ids = new Set(list.map(a => a.id)); for (const k of this.agents.keys()) if (!ids.has(k)) this.agents.delete(k);
    const n = Math.min(list.length, 8); list.slice(0, 8).forEach((a, i) => { const an = .55 + i / n * Math.PI * 2, R = 1.2 + (n > 5 ? .16 * (i % 2 ? 1 : -1) : 0); const t = new THREE.Vector3(Math.cos(an) * R, Math.sin(an) * R * .56 + Math.cos(an) * .16, Math.sin(an) * -R * .75);
      const e = this.agents.get(a.id); if (e) { e.target = t; e.actT = a.activity; } else this.agents.set(a.id, { id: a.id, pos: t.clone().multiplyScalar(.15), target: t, act: 0, actT: a.activity }); }); }
  /** Something real happened. dir 1 = leaves the core (tool call, message sent), -1 = arrives (result, webhook, memory recalled). */
  pulse(strength = 1, dir: 1 | -1 = 1, kind: PulseKind = 'accent') { const p = (this.u.uPulse.value as THREE.Vector4[])[this.pulseI++ % 8]; p.set(this.clock, this.reduced ? strength * .4 : strength, dir, kind === 'accent' ? 0 : kind === 'alt' ? 1 : 2); }
  /** Screen position (CSS px) of an agent's lobe, for HTML labels. */
  agentScreen(id: string) { const a = this.agents.get(id); if (!a) return null; const vp = this.u.uVP.value as THREE.Matrix4, up = a.pos.y > .1, e = a.pos.clone().add(new THREE.Vector3(0, up ? .32 : -.3, 0)).applyMatrix4(vp);
    return { x: (e.x * .5 + .5) * this.w, y: (-e.y * .5 + .5) * this.h, above: up }; }

  step(dt: number) {
    const u = this.u, T = LOOKS[this.state], k = (r: number) => 1 - Math.exp(-dt * r), m = this.reduced ? .12 : 1;
    this.clock += dt; u.uClock.value = this.clock % 3600; if (this.clock > 3600) { this.clock %= 3600; }
    for (const key in this.look) if (key !== 'shape' && key !== 'dir') { const kk = key as keyof Look; this.look[kk] += (T[kk] - this.look[kk]) * k(3.2); }
    const l = this.look; u.uDir.value = T.dir;
    for (let i = 0; i < 32; i++) { const t = this.specT[i], c = this.spec[i]; this.spec[i] = c + (t - c) * k(t > c ? 16 : 4.5); }              // fast attack, slow release
    this.level += (this.levelT - this.level) * k(this.levelT > this.level ? 18 : 4.5);
    const audio = this.reduced ? .45 : 1; u.uLevel.value = this.level * audio; u.uBass.value = (this.spec[0] + this.spec[1] + this.spec[2]) / 3 * audio;
    u.uTime.value += dt * m; u.uSpin.value += dt * l.spin * m * (1 + this.level * .6);
    u.uMix.value = Math.min(1, u.uMix.value + dt / .9); if (this.queue && u.uMix.value >= .55) this.setState(this.queue);
    u.uFlow.value = l.flow; u.uTwist.value = l.twist; u.uBreath.value = l.breath * m; u.uPacket.value = l.packet; u.uPacketSpeed.value = l.speed; u.uGain.value = l.gain * Math.min(1, .3 + this.center.scale / 260); /* the same threads on fewer pixels would burn out to white */ u.uHot.value = l.hot + this.level * .6; u.uAttn.value = l.attn; u.uWidth.value = l.width; u.uGather.value = l.gather;
    u.uHeart.value = l.heart * (1 + this.level * .9 * audio) + (this.reduced ? 0 : l.breath * .05 * Math.sin(this.clock * .7));
    this.applyPal(k(4)); this.fracture += (Math.max(THEMES[this.theme].fracture, this.auto ? .85 : 0) - this.fracture) * k(2.2); u.uFracture.value = this.fracture < .01 ? 0 : this.fracture * (this.state === 'alert' ? 0 : 1);
    let i = 0; const A = u.uAgents.value as THREE.Vector4[]; for (const a of this.agents.values()) { a.pos.lerp(a.target, k(2.6)); a.act += (a.actT - a.act) * k(4); A[i++].set(a.pos.x, a.pos.y, a.pos.z, a.act); } u.uAgentCount.value = i;
    // off-centre projection: the core is docked with setViewOffset-like NDC shift, no canvas resize
    const c = this.cam, half = Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) * 6.2; c.aspect = this.w / this.h; c.position.set(0, 0, 6.2); c.lookAt(0, 0, 0); c.updateProjectionMatrix(); c.updateMatrixWorld();
    const s = (this.center.scale / (this.h / 2)) / (1.4 / half), sx = this.center.x / this.w * 2 - 1, sy = 1 - this.center.y / this.h * 2;
    const sh = new THREE.Matrix4().set(s, 0, 0, 0, 0, s, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1), tr = new THREE.Matrix4().makeTranslation(sx, sy, 0);
    (u.uVP.value as THREE.Matrix4).copy(tr).multiply(sh).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); (u.uCam.value as THREE.Vector3).copy(c.position);
    (u.uCenter.value as THREE.Vector2).set(sx, sy); u.uScale.value = this.center.scale / (this.h / 2) / 1.4 * 1.15; u.uWidth.value = l.width * Math.max(.55, Math.min(1.25, this.center.scale / 330));
  }
  private pass(m: THREE.RawShaderMaterial, to: THREE.WebGLRenderTarget | null) { this.quad.material = m; this.renderer.setRenderTarget(to); this.renderer.render(this.fs, this.flat); }
  render() {
    this.frames++; const R = this.renderer; R.setRenderTarget(this.rt); R.render(this.scene, this.flat);
    const B = THEMES[this.theme].ink ? 0 : THEMES[this.theme].bloom;
    if (B) { let src = this.rt; const M = this.mips; M.forEach((t, i) => { this.mDown.uniforms.tIn.value = src.texture; this.mDown.uniforms.uTexel.value.set(1 / src.width, 1 / src.height); this.mDown.uniforms.uThresh.value = i ? 0 : .35; this.pass(this.mDown, t); src = t; });
      for (let i = M.length - 1; i > 0; i--) { this.mUp.uniforms.tIn.value = M[i].texture; this.mUp.uniforms.uTexel.value.set(1 / M[i].width, 1 / M[i].height); this.mUp.uniforms.uK.value = .95; this.pass(this.mUp, M[i - 1]); } }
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
  dispose() { this.stop(); this.rt?.dispose(); this.mips.forEach(m => m.dispose()); this.strands.geometry.dispose(); this.renderer.dispose(); }
}
/** Chrome draws with the processor when there is no usable graphics chip. Then even the simplest moving picture takes all of it. */
function software(r: THREE.WebGLRenderer): boolean { try { const g = r.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'); return !!x && /swiftshader|basic render|llvmpipe|softpipe|software/i.test(String(g.getParameter(x.UNMASKED_RENDERER_WEBGL))); } catch { return false; } }
