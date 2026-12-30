import * as THREE from 'three';
import type { AgentNode, CoreState, PulseKind, Quality } from './core.ts';
import * as S from './cosmos-shaders.ts';
import type { ThemeId } from './themes.ts';

/** The first look of Jarvis: threads of light that take another shape for everything he does. It brings its own scene; quality, sound, place and the clock come from the core. */
interface Look { shape: number; spin: number; flow: number; twist: number; breath: number; packet: number; speed: number; dir: number; gain: number; hot: number; heart: number; attn: number; width: number; gather: number }
const L = (o: Partial<Look>): Look => ({ shape: 0, spin: .1, flow: .8, twist: 1.2, breath: 1, packet: .16, speed: .1, dir: 1, gain: 1, hot: .4, heart: .55, attn: 0, width: 1, gather: 0, ...o });
const LOOKS: Record<CoreState, Look> = {
  idle:      L({ gain: .82, packet: .1 }),
  listening: L({ shape: S.SHAPES.iris, spin: .12, flow: .35, twist: .6, packet: .38, speed: .26, dir: -1, heart: .3, hot: .2, gain: 1.05 }),
  thinking:  L({ shape: S.SHAPES.knot, spin: .5, flow: .5, twist: 1.6, packet: .6, speed: .55, heart: .25, hot: .2, gain: .5 }),
  speaking:  L({ shape: S.SHAPES.voice, spin: .22, flow: .18, twist: .9, packet: .3, speed: .45, heart: .7, hot: .7, gain: .85 }),
  working:   L({ shape: S.SHAPES.swarm, spin: .4, flow: .35, twist: 1, packet: .75, speed: .6, heart: .55, hot: .6, gain: .68 }),
  alert:     L({ shape: S.SHAPES.bipyramid, spin: .12, flow: 0, twist: 0, breath: 0, packet: 0, speed: 0, heart: .3, hot: .1, attn: .85, gain: .45 }),
  offline:   L({ spin: .02, flow: .3, twist: .3, breath: .3, packet: 0, speed: 0, heart: .05, gain: .28, gather: 1 }),
};
const Q: Record<Quality, { n: number; seg: number; dust: number }> = { still: { n: 260, seg: 64, dust: 0 }, low: { n: 260, seg: 88, dust: 0 }, medium: { n: 520, seg: 120, dust: 500 }, high: { n: 900, seg: 160, dust: 1100 } };
interface Colours { bg: string; bg2: string; deep: string; mid: string; hot: string; alt: string; attn: string; blocks: number; ink: boolean; bloom: number }
const THEMES: Record<ThemeId, Colours> = {
  halcyon:  { bg: '#060b0d', bg2: '#0c1a1d', deep: '#0e5a60', mid: '#ee9a2a', hot: '#fff0cc', alt: '#2ab3ad', attn: '#ff5638', blocks: 0, ink: false, bloom: .5 },
  vigil:    { bg: '#07080b', bg2: '#11141b', deep: '#30405a', mid: '#a9bccd', hot: '#f6fbff', alt: '#59e0a7', attn: '#ff8a1f', blocks: 0, ink: false, bloom: .42 },
  crimson:  { bg: '#080304', bg2: '#190508', deep: '#5a0713', mid: '#ff1a16', hot: '#ffb48f', alt: '#a80d1c', attn: '#ffd23f', blocks: 1, ink: false, bloom: .55 },
  daylight: { bg: '#ecebe4', bg2: '#f7f6f1', deep: '#14363b', mid: '#5b8286', hot: '#0b2024', alt: '#c0692a', attn: '#c8321a', blocks: 0, ink: true, bloom: 0 },
};
/** What the core knows at this moment. */
export interface Now { dt: number; clock: number; reduced: boolean; auto: boolean; level: number; spec: Float32Array; at: { x: number; y: number; scale: number }; w: number; h: number; pixels: THREE.Vector2 }

export class Cosmos {
  readonly scene = new THREE.Scene();
  private u: Record<string, THREE.IUniform>; private strands?: THREE.Mesh; private dust?: THREE.Points; private back?: THREE.Mesh; private cam = new THREE.PerspectiveCamera(26, 1, .1, 50); private dusty = 0;
  private look = { ...LOOKS.idle }; private pal: Record<string, THREE.Color> = {}; private blocks = 0; private state: CoreState = 'idle'; private queue: CoreState | null = null; private theme: ThemeId = 'halcyon'; private pulseI = 0; private reduced = false;
  private agents = new Map<string, { pos: THREE.Vector3; target: THREE.Vector3; act: number; actT: number }>();
  constructor(theme: ThemeId) {
    const v = (x: unknown) => ({ value: x }), c = () => v(new THREE.Color());
    this.u = { uTime: v(0), uClock: v(0), uSpin: v(0), uFlow: v(1), uTwist: v(1), uBreath: v(1), uLevel: v(0), uBass: v(0), uTreble: v(0), uFracture: v(0), uWidth: v(1), uPx: v(1), uGather: v(0),
      uA: v(0), uB: v(0), uMix: v(1), uSpec: v(new Float32Array(32)), uAgents: v(Array.from({ length: 8 }, () => new THREE.Vector4(1, 0, 0, 0))), uAgentCount: v(0), uRes: v(new THREE.Vector2(1, 1)),
      uVP: v(new THREE.Matrix4()), uCam: v(new THREE.Vector3()), uGain: v(1), uPacket: v(.1), uPacketSpeed: v(.1), uDir: v(1), uHot: v(.5), uInk: v(0), uAttn: v(0), uHeart: v(.5), uScale: v(1), uCenter: v(new THREE.Vector2()),
      uPulse: v(Array.from({ length: 8 }, () => new THREE.Vector4(-99, 0, 1, 0))), uDeep: c(), uMid: c(), uHotC: c(), uAlt: c(), uAttnC: c(), uBg: c(), uBg2: c() };
    this.setTheme(theme, true);
  }
  get ink(): boolean { return THEMES[this.theme].ink; } get bloom(): number { return THEMES[this.theme].bloom; }
  build(quality: Quality, mat: (vs: string, fs: string, extra: Partial<THREE.ShaderMaterialParameters>, u: Record<string, THREE.IUniform>) => THREE.RawShaderMaterial, flat: string): void {
    this.dispose(); const q = Q[quality], pre = { transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor } as const;
    let r = 7; const rnd = (): number => ((r = (r * 16807) % 2147483647) / 2147483647), g = new THREE.InstancedBufferGeometry(), T: number[] = [], side: number[] = [], ix: number[] = []; // from a fixed number: the same at every start
    for (let i = 0; i <= q.seg; i++) { T.push(i / q.seg, i / q.seg); side.push(-1, 1); if (i < q.seg) { const a = i * 2; ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(T.length * 3), 3)); g.setAttribute('aT', new THREE.Float32BufferAttribute(T, 1)); g.setAttribute('aSide', new THREE.Float32BufferAttribute(side, 1)); g.setIndex(ix);
    const seed = new Float32Array(q.n * 4), phi = new Float32Array(q.n); for (let i = 0; i < q.n; i++) { seed.set([rnd(), rnd(), rnd(), rnd()], i * 4); phi[i] = ((i * .61803398875) % 1) * Math.PI * 2; }
    g.setAttribute('iSeed', new THREE.InstancedBufferAttribute(seed, 4)); g.setAttribute('iPhi', new THREE.InstancedBufferAttribute(phi, 1)); g.instanceCount = q.n;
    this.strands = new THREE.Mesh(g, mat(S.strandVert, S.strandFrag, { ...pre, side: THREE.DoubleSide }, this.u)); this.strands.frustumCulled = false; this.strands.renderOrder = 2;
    const b = new THREE.BufferGeometry(); b.setAttribute('aPos', new THREE.Float32BufferAttribute([-1, -1, 3, -1, -1, 3], 2)); b.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3)); this.back = new THREE.Mesh(b, mat(flat, S.bgFrag, {}, this.u)); this.back.frustumCulled = false; this.back.renderOrder = -1; this.scene.add(this.back, this.strands);
    this.dusty = q.dust; if (q.dust) { const d = new THREE.BufferGeometry(); d.setAttribute('iSeed', new THREE.BufferAttribute(new Float32Array(q.dust * 4).map(rnd), 4)); d.setAttribute('position', new THREE.BufferAttribute(new Float32Array(q.dust * 3), 3)); this.dust = new THREE.Points(d, mat(S.dustVert, S.dustFrag, pre, this.u)); this.dust.frustumCulled = false; this.dust.renderOrder = 1; this.scene.add(this.dust); }
  }
  setTheme(t: ThemeId, now = false): void { this.theme = t; const T = THEMES[t]; for (const k of ['bg', 'bg2', 'deep', 'mid', 'hot', 'alt', 'attn'] as const) { const c = new THREE.Color(); c.setStyle(T[k], T.ink ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace); this.pal[k] = c; } this.u.uInk!.value = T.ink ? 1 : 0; if (now) { this.paint(1); this.blocks = T.blocks; } }
  private paint(k: number): void { const m = { uBg: 'bg', uBg2: 'bg2', uDeep: 'deep', uMid: 'mid', uHotC: 'hot', uAlt: 'alt', uAttnC: 'attn' } as const; for (const [u, c] of Object.entries(m)) (this.u[u]!.value as THREE.Color).lerp(this.pal[c]!, k); }
  /** One change of shape is finished before the next begins, so nothing jumps. Working agents show at once. */
  setState(s: CoreState): void {
    if (s === this.state) { this.queue = null; return; } const u = this.u; if (s !== 'working' && this.state !== 'working' && u.uMix!.value < .55) { this.queue = s; return; }
    this.state = s; this.queue = null; const shape = LOOKS[s].shape; if (shape !== u.uB!.value) { u.uA!.value = u.uB!.value; u.uB!.value = shape; u.uMix!.value = this.reduced ? 1 : 0; }
  }
  /** One body for each agent, at most eight. */
  setAgents(list: AgentNode[]): void {
    const ids = new Set(list.map((a) => a.id)); for (const k of this.agents.keys()) if (!ids.has(k)) this.agents.delete(k); const n = Math.min(list.length, 8);
    list.slice(0, 8).forEach((a, i) => { const h = .55 + i / n * Math.PI * 2, R = 1.2 + (n > 5 ? .16 * (i % 2 ? 1 : -1) : 0), t = new THREE.Vector3(Math.cos(h) * R, Math.sin(h) * R * .56 + Math.cos(h) * .16, Math.sin(h) * -R * .75), e = this.agents.get(a.id); if (e) { e.target = t; e.actT = a.activity; } else this.agents.set(a.id, { pos: t.clone().multiplyScalar(.15), target: t, act: 0, actT: a.activity }); });
  }
  /** Something real happened: a shell of light goes through all threads. dir 1 leaves, -1 arrives. */
  pulse(clock: number, strength: number, dir: 1 | -1, kind: PulseKind): void { (this.u.uPulse!.value as THREE.Vector4[])[this.pulseI++ % 8]!.set(clock % 3600, this.reduced ? strength * .4 : strength, dir, kind === 'accent' ? 0 : kind === 'alt' ? 1 : 2); }
  agentScreen(id: string, w: number, h: number): { x: number; y: number; above: boolean } | null { const a = this.agents.get(id); if (!a) return null; const up = a.pos.y > .1, e = a.pos.clone().add(new THREE.Vector3(0, up ? .32 : -.3, 0)).applyMatrix4(this.u.uVP!.value as THREE.Matrix4); return { x: (e.x * .5 + .5) * w, y: (-e.y * .5 + .5) * h, above: up }; }
  /** For a picture that does not move: every change at its end. */
  settle(): void { this.u.uMix!.value = 1; if (this.queue) this.setState(this.queue); this.u.uMix!.value = 1; }
  step(n: Now): void {
    const u = this.u as Record<string, { value: number }>, T = LOOKS[this.state], { dt, level, at } = n, k = (r: number): number => 1 - Math.exp(-dt * r), m = n.reduced ? .12 : 1, l = this.look, loud = n.reduced ? .45 : 1; this.reduced = n.reduced;
    for (const key of Object.keys(l) as (keyof Look)[]) if (key !== 'shape' && key !== 'dir') l[key] += (T[key] - l[key]) * k(3.2);
    (this.u.uSpec!.value as Float32Array).set(n.spec); (this.u.uRes!.value as THREE.Vector2).copy(n.pixels);
    u.uClock!.value = n.clock % 3600; u.uDir!.value = T.dir; u.uLevel!.value = level * loud; u.uBass!.value = (n.spec[0]! + n.spec[1]! + n.spec[2]!) / 3 * loud; u.uTime!.value += dt * m; u.uSpin!.value += dt * l.spin * m * (1 + level * .6);
    u.uMix!.value = Math.min(1, u.uMix!.value + dt / .9); if (this.queue && u.uMix!.value >= .55) this.setState(this.queue);
    u.uFlow!.value = l.flow; u.uTwist!.value = l.twist; u.uBreath!.value = l.breath * m; u.uPacket!.value = l.packet; u.uPacketSpeed!.value = l.speed; u.uGain!.value = l.gain * Math.min(1, .3 + at.scale / 260); /* the same threads on fewer pixels would burn out to white */ u.uHot!.value = l.hot + level * .6; u.uAttn!.value = l.attn; u.uGather!.value = l.gather;
    u.uHeart!.value = l.heart * (1 + level * .9 * loud) + (n.reduced ? 0 : l.breath * .05 * Math.sin(n.clock * .7)); u.uWidth!.value = l.width * Math.max(.55, Math.min(1.25, at.scale / 330)); u.uPx!.value = n.pixels.x / n.w;
    this.paint(k(4)); this.blocks += (Math.max(THEMES[this.theme].blocks, n.auto ? .85 : 0) - this.blocks) * k(2.2); u.uFracture!.value = this.blocks < .01 || this.state === 'alert' ? 0 : this.blocks;
    let i = 0; const A = this.u.uAgents!.value as THREE.Vector4[]; for (const a of this.agents.values()) { a.pos.lerp(a.target, k(2.6)); a.act += (a.actT - a.act) * k(4); A[i++]!.set(a.pos.x, a.pos.y, a.pos.z, a.act); } u.uAgentCount!.value = i;
    this.dust?.geometry.setDrawRange(0, Math.round(this.dusty * Math.min(1, n.w * n.h / 1.3e6 * .8)));
    // it stands anywhere on the page without another size of the canvas: the picture is moved, not the camera
    const c = this.cam, half = Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) * 6.2; c.aspect = n.w / n.h; c.position.set(0, 0, 6.2); c.updateProjectionMatrix(); c.updateMatrixWorld(); const s = at.scale / (n.h / 2) / (1.4 / half), x = at.x / n.w * 2 - 1, y = 1 - at.y / n.h * 2;
    (this.u.uVP!.value as THREE.Matrix4).makeTranslation(x, y, 0).multiply(new THREE.Matrix4().makeScale(s, s, 1)).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); (this.u.uCam!.value as THREE.Vector3).copy(c.position); (this.u.uCenter!.value as THREE.Vector2).set(x, y); u.uScale!.value = at.scale / (n.h / 2) / 1.4 * 1.15;
  }
  dispose(): void { for (const o of [this.strands, this.dust, this.back]) { o?.geometry.dispose(); (o?.material as THREE.Material | undefined)?.dispose(); } this.scene.clear(); this.dust = undefined; }
}
