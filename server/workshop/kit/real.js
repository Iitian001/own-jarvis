// What a page of the workshop gets as the global THREE: three.js itself, the parts for film-like pictures, and helpers for real surfaces and a stage. Packed into one ordinary script by ../three.ts, so that it works from a folder and without internet.
import * as T from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
export * from 'three';
export { EffectComposer, RenderPass, UnrealBloomPass, BokehPass, OutputPass, ShaderPass, RoomEnvironment };
export { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
export { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
export { Sky } from 'three/examples/jsm/objects/Sky.js';
export { Reflector } from 'three/examples/jsm/objects/Reflector.js';
export { MeshSurfaceSampler } from 'three/examples/jsm/math/MeshSurfaceSampler.js';
export { SimplexNoise } from 'three/examples/jsm/math/SimplexNoise.js';
export { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const N = 512, mix = (a, b, t) => a + (b - a) * t, soft = (t) => t * t * (3 - 2 * t), step = (a, b, x) => soft(Math.min(1, Math.max(0, (x - a) / (b - a))));
/** Noise that repeats without a seam. */
function noise(seed) {
  const h = (x, y) => { let n = Math.imul(x + seed * 131, 374761393) + Math.imul(y + seed * 17, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967295; };
  // The random numbers of a grid are made once, and looked up for each of the 262,144 points.
  const grids = new Map(), grid = (px, py, k = 0) => { const id = (px * 4096 + py) * 4 + k; let g = grids.get(id); if (!g) { g = new Float32Array(px * py); for (let y = 0, i = 0; y < py; y++) for (let x = 0; x < px; x++, i++) g[i] = h(x + k * 5701, y + k * 977 + px * 31); grids.set(id, g); } return g; };
  const one = (u, v, px, py) => { const g = grid(px, py), x = (u - Math.floor(u)) * px, y = (v - Math.floor(v)) * py, i = Math.min(px - 1, x | 0), j = Math.min(py - 1, y | 0), a = soft(x - i), b = soft(y - j), i1 = i + 1 === px ? 0 : i + 1, r0 = j * px, r1 = j + 1 === py ? 0 : r0 + px; return mix(mix(g[r0 + i], g[r0 + i1], a), mix(g[r1 + i], g[r1 + i1], a), b); };
  const many = (u, v, px, py = px, n = 5) => { let s = 0, w = 0.5, all = 0; for (let k = 0; k < n && px <= N && py <= N; k++) { s += w * one(u, v, px, py); all += w; w /= 2; px *= 2; py *= 2; } return s / all; };
  /** Distance to the nearest edge between cells, a number of the cell, and the distance to its middle. */
  const cells = (u, v, p) => {
    const X = grid(p, p, 1), Y = grid(p, p, 2), I = grid(p, p, 3), x = (u - Math.floor(u)) * p, y = (v - Math.floor(v)) * p, i = x | 0, j = y | 0; let a = 9, b = 9, id = 0;
    for (let n = -1; n < 2; n++) { const r = ((j + n + p) % p) * p; for (let m = -1; m < 2; m++) { const k = r + ((i + m + p) % p), dx = i + m + X[k] - x, dy = j + n + Y[k] - y, d = dx * dx + dy * dy; if (d < a) { b = a; a = d; id = I[k]; } else if (d < b) b = d; } }
    a = Math.sqrt(a); return [Math.sqrt(b) - a, id, a];
  };
  return { one, many, cells };
}
// height 0..1, tone (how dark or light the colour gets) -1..1, roughness 0..1
const KINDS = {
  wood: (n, u, v) => { const w = n.many(u, v, 3, 2, 2), g = n.many(u + w * 0.025, v, 72, 2, 4), p = n.one(u, v, 256, 16), r = 0.5 + 0.5 * Math.sin((u * 14 + w * 1.5) * 6.283), k = step(0.78, 0.98, p) * 0.4; return [g * 0.6 + r * 0.2 - k * 0.25 + 0.2, (g - 0.5) * 0.9 + (r - 0.5) * 0.3 - k * 0.25, 0.42 + g * 0.3]; },
  stone: (n, u, v) => { const [e, id] = n.cells(u, v, 6), f = n.many(u, v, 12); return [step(0, 0.12, e) * 0.7 + f * 0.3, (id - 0.5) * 0.6 + (f - 0.5) * 0.7 - (1 - step(0, 0.1, e)) * 0.7, 0.75 + f * 0.2]; },
  marble: (n, u, v) => { const w = Math.abs(n.many(u, v, 4, 4, 6) - 0.5) * 2, m = 1 - step(0, 0.13, w), f = n.many(u, v, 3); return [0.5, -m * 0.75 + (f - 0.5) * 0.25, 0.12 + m * 0.1]; },
  concrete: (n, u, v) => { const f = n.many(u, v, 5, 5, 6), p = n.one(u, v, 90, 90); return [f * 0.6 + (p > 0.93 ? 0 : 0.4), (f - 0.5) * 0.7, 0.8 + f * 0.15]; },
  plaster: (n, u, v) => { const f = n.many(u, v, 9, 9, 5); return [f, (n.many(u, v, 2, 2, 3) - 0.5) * 0.35, 0.85]; },
  metal: (n, u, v) => { const g = n.one(u, v, 3, 256), s = n.many(u, v, 4, 4, 4); return [g, (g - 0.5) * 0.12, 0.2 + g * 0.18 + (s - 0.5) * 0.2]; },
  hammered: (n, u, v) => { const [, , a] = n.cells(u, v, 14); return [Math.min(1, a * a * 1.4), a * 0.2 - 0.1, 0.22 + a * 0.12]; },
  rust: (n, u, v) => { const f = n.many(u, v, 7, 7, 6), k = step(0.42, 0.6, f); return [f, (f - 0.5) * 1.3, 0.5 + k * 0.45]; },
  leather: (n, u, v) => { const [e] = n.cells(u, v, 44), f = n.many(u, v, 4); return [step(0, 0.35, e), (f - 0.5) * 0.45 - (1 - step(0, 0.25, e)) * 0.25, 0.5 + f * 0.2]; },
  fabric: (n, u, v) => { const a = Math.abs(Math.sin(u * 402.1)), b = Math.abs(Math.sin(v * 402.1)), c = (Math.floor(u * 128) + Math.floor(v * 128)) % 2 ? a : b; return [c, (c - 0.6) * 0.4 + (n.many(u, v, 5) - 0.5) * 0.3, 0.95]; },
  paper: (n, u, v) => { const f = n.many(u, v, 40, 40, 4); return [f, (f - 0.5) * 0.12, 0.92]; },
  crust: (n, u, v) => { const f = n.many(u, v, 4, 4, 6), b = n.many(u, v, 34, 34, 4), [e] = n.cells(u + f * 0.12, v + b * 0.05, 13), k = (1 - step(0, 0.035, e)) * step(0.45, 0.6, f), flour = step(0.58, 0.72, n.many(u, v, 9, 9, 5)) * step(0.4, 0.62, b); return [f * 0.35 + b * 0.5 - k * 0.12, (f - 0.5) * 1.5 + (b - 0.5) * 0.5 - k * 0.2 + flour * 0.75, 0.5 + flour * 0.45 + b * 0.15]; },
  soil: (n, u, v) => { const [, id, a] = n.cells(u, v, 34), f = n.many(u, v, 6); return [(1 - a) * 0.6 + f * 0.4, (id - 0.5) * 0.8 + (f - 0.5) * 0.7, 0.95]; },
  leaf: (n, u, v) => { const [e] = n.cells(u, v, 20), f = n.many(u, v, 5); return [step(0, 0.2, e), (f - 0.5) * 0.8 + (1 - step(0, 0.12, e)) * 0.35, 0.45 + f * 0.2]; },
  ice: (n, u, v) => { const w = Math.abs(n.many(u, v, 5, 5, 6) - 0.5) * 2, m = 1 - step(0, 0.08, w); return [0.5 + m * 0.5, m * 0.5, 0.06 + m * 0.4]; },
  glaze: (n, u, v) => { const f = n.many(u, v, 5); return [f, (f - 0.5) * 0.2, 0.08 + f * 0.08]; },
};
const kept = new Map();
/** Colour, roughness and normal pictures of a real surface, calculated here. They repeat without a seam. */
export function textures(kind, colour = '#a08060', { repeat = 1, seed = 1, bump = 1 } = {}) {
  const f = KINDS[kind]; if (!f) throw new Error(`textures knows no "${kind}". It knows: ${Object.keys(KINDS).join(', ')}`);
  const key = [kind, colour, seed, bump].join(); let m = kept.get(key);
  if (!m) {
    const n = noise(seed), H = new Float32Array(N * N), c = new T.Color(colour).convertLinearToSRGB(), [R, G, B] = [c.r * 255, c.g * 255, c.b * 255], put = () => { const e = document.createElement('canvas'); e.width = e.height = N; const x = e.getContext('2d', { willReadFrequently: true }); return [e, x, x.createImageData(N, N)]; }, a = put(), r = put(), o = put();
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { const [h, t, q] = f(n, x / N, y / N), k = 1 + t * 0.62, w = Math.max(0, t) * 26; H[i] = h; const j = i * 4, A = a[2].data, Q = r[2].data; A[j] = R * k + w; A[j + 1] = G * k + w * 0.9; A[j + 2] = B * k + w * 0.7; Q[j] = Q[j + 1] = Q[j + 2] = q * 255; A[j + 3] = Q[j + 3] = 255; }
    for (let y = 0, i = 0; y < N; y++) for (let x = 0; x < N; x++, i++) { const u = (H[y * N + ((x + N - 1) % N)] - H[y * N + ((x + 1) % N)]) * 5 * bump, v = (H[((y + 1) % N) * N + x] - H[((y + N - 1) % N) * N + x]) * 5 * bump, l = Math.hypot(u, v, 1); const j = i * 4, O = o[2].data; O[j] = (u / l * 0.5 + 0.5) * 255; O[j + 1] = (v / l * 0.5 + 0.5) * 255; O[j + 2] = (0.5 / l + 0.5) * 255; O[j + 3] = 255; }
    m = [a, r, o].map(([e, x, d], i) => { x.putImageData(d, 0, 0); const t = new T.CanvasTexture(e); t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 8; if (!i) t.colorSpace = T.SRGBColorSpace; return t; }); kept.set(key, m);
  }
  const [map, roughnessMap, normalMap] = m.map((t) => { const q = t.clone(); q.repeat.set(...(Array.isArray(repeat) ? repeat : [repeat, repeat])); q.needsUpdate = true; return q; }); return { map, roughnessMap, normalMap };
}
/** A physical material with a real surface. `more`: anything MeshPhysicalMaterial knows (clearcoat, sheen, transmission, metalness ...). */
export function surface(kind, colour, { repeat, seed, bump, ...more } = {}) {
  const metal = /^(metal|hammered)$/.test(kind); return new T.MeshPhysicalMaterial({ ...textures(kind, colour, { repeat, seed, bump }), color: 0xffffff, roughness: 1, metalness: metal ? 1 : 0, ...(kind === 'glaze' ? { clearcoat: 1, clearcoatRoughness: 0.08 } : kind === 'fabric' ? { sheen: 0.6, sheenRoughness: 0.6 } : kind === 'ice' ? { transmission: 0.7, thickness: 0.6, ior: 1.31 } : {}), ...more });
}
/** Everything a film-like scene needs: renderer, soft light from a room, one sun with soft shadows, bloom, the right size, rest when nobody looks. `each(seconds, passed)` runs before each picture. Null when this computer cannot draw it: then show a still picture. */
export function stage(canvas, { fov = 35, bloom = 0.35, exposure = 1, light = 0.55, background = null, shadow = 12, sun = [5, 8, 4] } = {}) {
  let renderer; try { renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: background === null, powerPreference: 'high-performance' }); } catch { return null; }
  const still = matchMedia('(prefers-reduced-motion: reduce)'), scene = new T.Scene(), camera = new T.PerspectiveCamera(fov, 1, 0.1, 400), room = new T.PMREMGenerator(renderer); renderer.toneMapping = T.ACESFilmicToneMapping; renderer.toneMappingExposure = exposure; renderer.shadowMap.enabled = true; renderer.shadowMap.type = T.PCFShadowMap;
  scene.environment = room.fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = light; if (background !== null) scene.background = new T.Color(background); camera.position.set(0, 1.5, 7);
  const key = new T.DirectionalLight(0xfff1dd, 3.2); key.position.set(...sun); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.radius = 5; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.03; Object.assign(key.shadow.camera, { left: -shadow, right: shadow, top: shadow, bottom: -shadow, near: 0.1, far: 80 }); scene.add(key);
  // Bloom needs a full picture; with a clear ground the page behind must stay visible, so there it is left out.
  let film; if (bloom > 0 && background !== null) { film = new EffectComposer(renderer, new T.WebGLRenderTarget(1, 1, { type: T.HalfFloatType, samples: 4 })); film.addPass(new RenderPass(scene, camera)); film.addPass(new UnrealBloomPass(new T.Vector2(1, 1), bloom, 0.7, 0.85)); film.addPass(new OutputPass()); }
  const s = { renderer, scene, camera, sun: key, film, each: null, still: still.matches, draw: () => (film ? film.render() : renderer.render(scene, camera)), stop() { off = true; cancelAnimationFrame(id); eye.disconnect(); wide.disconnect(); renderer.dispose(); } };
  let id = 0, off = false, seen = true, last = 0, all = 0; const size = () => { const w = canvas.clientWidth || 1, h = canvas.clientHeight || 1, d = Math.min(devicePixelRatio, 2); renderer.setPixelRatio(d); renderer.setSize(w, h, false); film?.setPixelRatio(d); film?.setSize(w, h); camera.aspect = w / h; camera.updateProjectionMatrix(); once(); };
  const once = () => { if (off) return; s.each?.(0, all); s.draw(); }, run = (t) => { id = 0; if (off || !seen || document.hidden) return; const dt = Math.min(0.05, last ? (t - last) / 1000 : 0.016); last = t; all += dt; s.each?.(dt, all); s.draw(); go(); }, go = () => { if (!id && !off && !s.still) id = requestAnimationFrame(run); };
  s.redraw = once; still.addEventListener('change', () => { s.still = still.matches; last = 0; go(); }); const eye = new IntersectionObserver((l) => { seen = l.at(-1).isIntersecting; last = 0; if (seen) go(); }), wide = new ResizeObserver(size); eye.observe(canvas); wide.observe(canvas); document.addEventListener('visibilitychange', () => { last = 0; go(); }); return s;
}
/** Calls `f` with 0..1 while `element` goes through the window, softly following. 0: its top reaches the lower edge of the window, 1: its end leaves at the top. Works backwards too. */
export function scrolled(element, f, { ease = 0.12 } = {}) {
  const still = matchMedia('(prefers-reduced-motion: reduce)'); let now = -1, id = 0; const to = () => { const r = element.getBoundingClientRect(); return Math.min(1, Math.max(0, (innerHeight - r.top) / (innerHeight + r.height))); };
  const run = () => { id = 0; const t = to(); now = now < 0 || still.matches || Math.abs(t - now) < 0.0004 ? t : now + (t - now) * ease; f(now); if (now !== t) id = requestAnimationFrame(run); }, go = () => { if (!id) id = requestAnimationFrame(run); }; addEventListener('scroll', go, { passive: true }); addEventListener('resize', go); go(); return () => { removeEventListener('scroll', go); removeEventListener('resize', go); cancelAnimationFrame(id); };
}
