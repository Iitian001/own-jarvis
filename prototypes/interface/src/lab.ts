import { JarvisCore, type CoreState } from './core';
import type { ThemeId } from './themes';
const q = new URLSearchParams(location.search), st = (q.get('state') ?? 'idle') as CoreState;
const core = new JarvisCore(document.getElementById('c') as HTMLCanvasElement, { theme: (q.get('theme') ?? 'halcyon') as ThemeId, quality: (q.get('q') ?? 'high') as any, reducedMotion: q.has('reduced') });
core.resize(innerWidth, innerHeight);
if (st === 'working') core.setAgents(Array.from({ length: +(q.get('agents') ?? 5) }, (_, i) => ({ id: 'a' + i, activity: [.9, .4, 1, .6, .2, .8, .5, .7][i] })));
core.setState(st);
// synthetic vowel-like spectrum, ONLY for still captures of the lab page
if (st === 'speaking' || st === 'listening') { const lv = +(q.get('level') ?? .7); const f = (x: number, c: number, w: number, a: number) => a * Math.exp(-(((x - c) / w) ** 2)); core.setAudio(Array.from({ length: 32 }, (_, i) => lv * (f(i, 3, 3, 1) + f(i, 11, 2.4, .75) + f(i, 18, 2, .5) + f(i, 25, 3, .28))), lv); }
const T = +(q.get('t') ?? 6), at = q.get('mix'); if (at) { for (let i = 0; i < 120; i++) core.step(1 / 60); }
for (let i = 0; i < T * 60; i++) core.step(1 / 60);
if (q.get('pulse')) { core.pulse(1, 1, 'accent'); for (let i = 0; i < 40; i++) core.step(1 / 60); }
core.render(); (window as any).core = core; document.title = 'ready'; if (q.has('live')) core.start();
