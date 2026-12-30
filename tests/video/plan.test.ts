import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import * as z from 'zod';
import { chain } from '../../server/video/chain.ts';
import type { Source } from '../../server/video/files.ts';
import { dull, lint, PlanInput, type PlanIn } from '../../server/video/plan.ts';
import { duck, levels, speaking, withWords } from '../../server/video/speech.ts';
import { sound, tune } from '../../server/video/music.ts';
import { boxOf, camera, ease, frameOf, header, lay, pieces, rectOf, seconds, type Frame } from '../../server/video/timeline.ts';
import { room, runs } from '../../server/video/titles.ts';
import { hear, needsThought, planOf } from '../../server/video/words.ts';

const film = (over: Partial<Source> = {}): Source => ({ path: '/v/a.mp4', name: 'a.mp4', sort: 'video', read: 'mov', bytes: 1, stamp: '1', seconds: 60, w: 1280, h: 960, fps: { n: 25, d: 1 }, hasPicture: true, hasSound: true, hdr: false, full: false, turn: 0, ...over }), v = (o: object = {}) => ({ type: 'video' as const, file: 'a.mp4', ...o }), plan = (p: PlanIn) => PlanInput.parse(p);
const bad = (p: PlanIn, why: RegExp): void => { assert.throws(() => lint(plan(p)), why); };

test('a plan has no room for anything but the plan', () => {
  for (const x of [{ clips: [v()], args: ['-y'] }, { clips: [v({ filter: 'drawtext' })] }, { clips: [v()], output: '/etc/x' }, { clips: [v()], background: 'red[a];movie=x' }, { clips: [] }, { clips: [v({ speed: 0 })] }, { clips: [v()], fps: 1000 }, { clips: [v()], music: {} }, { clips: [v()], music: { own: 'beat', file: 'x.mp3' } }, { clips: [v()], sounds: [{ sound: 'pop' }] }]) assert.equal(PlanInput.safeParse(x).success, false, JSON.stringify(x));
  const s = JSON.stringify(z.toJSONSchema(PlanInput, { io: 'input', unrepresentable: 'any' })); assert.ok(s.length < 14_000, `the schema goes to the model with every call: ${s.length}`);
  bad({ clips: [v({ from: 5, to: 4 })] }, /must be after/); bad({ clips: [v({ fade: 1 })] }, /nothing before/); bad({ clips: [v({ fit: 'window' })] }, /tall or portrait/); bad({ clips: [v()], titles: [{ text: 'x', clips: [1, 2] }] }, /only 1/); bad({ clips: [v()], titles: [{ text: 'x', clips: [1, 1], at: 2 }] }, /either/); bad({ clips: [{ type: 'drawing', seconds: 2 }] }, /html/); bad({ clips: [{ type: 'scene', scene: 'number', text: 'x' }] }, /number/); bad({ clips: [v()], music: { own: 'calm', onBeat: true } }, /onBeat/);
});
test('every picture of the result belongs to exactly one piece', () => {
  const f: Frame = { w: 1080, h: 1920, fps: { n: 30_000, d: 1001 } }, p = plan({ shape: 'tall', clips: [v({ to: 7, view: [{ at: 1, zoom: 2, over: 1 }, { at: 1.5, zoom: 1, over: 2 }, { at: 5, zoom: 3 }] }), v({ from: 3, to: 5.03, fade: 0.5, view: [{ at: 3.2, zoom: 2, over: 1 }] }), { type: 'colour', colour: '#000000', seconds: 0.1, fade: 3 }, v({ to: 40, speed: 4 })] }), t = lay(p, [{ src: film() }, { src: film() }, {}, { src: film() }], f), l = pieces(t.parts, 100);
  let at = 0; for (const x of l) { assert.equal(x.start, at); assert.ok(x.frames > 0); at += x.frames; for (const [part, from] of [x.from, ...(x.over ? [x.over] : [])]) { assert.ok(from >= 0 && from + x.frames <= part.frames); assert.equal(part.start + from, x.start); if (part.what === 'video') assert.ok(part.spans.some((s) => s.a <= from && s.b >= from + x.frames), 'one move for one piece'); } } assert.equal(at, t.frames); assert.ok(Math.abs(seconds(at, f.fps) - (7 + 2.03 + 0.1 + 10 - 0.5 - 0.05)) < 0.12);
  for (const x of l) { const g = chain(x, [], f, '#000000'); assert.doesNotMatch(g, /NaN|undefined|Infinity|movie|\/v\//); }
});
test('cuts fall on the beat and do not drift', () => {
  const f: Frame = { w: 1080, h: 1920, fps: { n: 25, d: 1 } }, clips = Array.from({ length: 20 }, (_, i) => v({ from: i, to: i + 1.13 })), t = lay(plan({ clips, music: { own: 'beat', onBeat: true } }), clips.map(() => ({ src: film() })), f); for (const s of t.starts) { const x = seconds(s, f.fps) * 2; assert.ok(Math.abs(x - Math.round(x)) <= 0.041, `${x}`); }
  assert.throws(() => lay(plan({ clips: [v({ from: 61 })] }), [{ src: film() }], f), /only 60.0 s long/);
});
test('the camera stays inside the picture and ends where it should', () => {
  const s = { w: 1280, h: 960 }; for (const x of [0, 0.3, 1]) for (const y of [0, 0.5, 1]) for (const zoom of [1, 1.7, 8]) { const r = rectOf({ x, y, zoom }, s, { x: 0, y: 0, w: 1080, h: 1350 }); assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 1280.001 && r.y + r.h <= 960.001); assert.ok(Math.abs(r.w / r.h - 0.8) < 1e-9); }
  const a = { x: 0, y: 0, w: 10, h: 10 }, b = { x: 5, y: 0, w: 5, h: 5 }, l = camera([{ at: -10, over: 20, to: b }, { at: 50, over: 0, to: a }], a, 60); assert.deepEqual(l.map((x) => [x.a, x.b]), [[0, 10], [10, 50], [50, 60]]); assert.equal(l[0]!.t0, -10); assert.equal(ease(0), 0); assert.equal(ease(1), 1);
});
test('upright: a large window, and no words where the apps have their buttons', () => {
  const f = frameOf(plan({ shape: 'tall', clips: [v()] }), film()); assert.deepEqual([f.w, f.h], [1080, 1920]);
  for (const steps of [true, false]) for (const note of [true, false]) { const o = { steps, note }, w = boxOf('window', f, film(), '4:5', o), top = room('top', f, w, o), foot = room('foot', f, w, o); assert.equal(w.h, 1350, 'four to five'); assert.ok(w.y + w.h < 1920); for (const r of [top, ...(note ? [foot] : [])]) assert.ok(r.y >= 220 && r.y + r.h <= w.y, 'above the picture'); if (steps) assert.ok(header(f, o).row * f.h - 36 >= top.y + top.h); assert.ok(boxOf('window', f, film(), '16:9', o).h > 600);
    for (const place of ['top', 'middle', 'bottom', 'foot'] as const) { const r = room(place, f, undefined, o); assert.ok(r.y >= 220 && r.y + r.h <= 1500, `${place} ${r.y} ${r.h}`); } }
  assert.deepEqual(frameOf(plan({ shape: 'same', quality: 'small', clips: [v()] }), film({ w: 1920, h: 1080, fps: { n: 60, d: 1 } })), { w: 1280, h: 720, fps: { n: 30, d: 1 } });
  assert.deepEqual(runs('Build a *rocket* 2 * 3\nnow'), [[{ t: 'Build a ', a: false }, { t: 'rocket', a: true }, { t: ' 2 * 3', a: false }], [{ t: 'now', a: false }]]);
});
test('words and pauses, by loudness', () => {
  const s = 16_000, x = new Int16Array(s * 10), on: [number, number][] = [[1, 2.5], [2.8, 4], [7, 8]]; for (let i = 0; i < x.length; i++) { const t = i / s, loud = on.some(([a, b]) => t >= a && t < b); x[i] = Math.round((loud ? 6000 : 60) * Math.sin(i * 0.31)); }
  const l = speaking(levels(x), { gap: 0.5 }); assert.equal(l.length, 2); assert.ok(Math.abs(l[0]!.from - 1) < 0.05 && Math.abs(l[0]!.to - 4) < 0.05 && Math.abs(l[1]!.from - 7) < 0.05); const k = withWords(l, 0, 10); assert.ok(k[0]!.from < 1 && k[1]!.to > 8 && k[1]!.to <= 10); assert.deepEqual(speaking(new Float32Array(500).fill(-80)), []);
  const d = duck(l, 10); assert.equal(d[0], 32_767); assert.ok(d[300]! < 32_767 * 0.25); assert.ok(d[550]! > 32_000);
});
test('own music: the length asked for, never too loud, the same every time', () => {
  for (const name of ['beat', 'calm'] as const) for (const s of [0.4, 3.7, 26]) { const x = tune(name, s, s > 20 ? 2 : 0), most = x.reduce((a, b) => Math.max(a, Math.abs(b)), 0); assert.equal(x.length, Math.round(s * 48_000) * 2); assert.ok(most < 1 && (s < 1 || most > 0.05), `${name} ${s} ${most}`); assert.ok(x.every(Number.isFinite)); }
  assert.deepEqual(tune('beat', 2), tune('beat', 2)); for (const n of ['pop', 'ding', 'whoosh', 'boom', 'click'] as const) { const x = sound(n); assert.ok(x.every((y) => Math.abs(y) <= 1)); assert.ok(x.some((y) => Math.abs(y) > 0.1), n); }
});
test('simple orders without a model', () => {
  const is = (s: string, w: object, recent = false): void => assert.deepEqual(hear(s, recent), w, s);
  is('Cut the first 5 seconds of my latest video', { head: 5, which: 'latest' }); is('Jarvis, please trim the last ten seconds from the rocket video', { tail: 10, which: 'rocket' }); is('make my latest recording upright for Instagram', { shape: 'tall', which: 'latest' }); is('take the silence out of my last video', { silence: true, which: 'latest' }); is('Join my last three videos', { which: 3, join: true });
  is('keep only 0:10 to 1:05 of the video called My trip', { keep: [10, 65], which: 'my trip' }); is('remove 10 to 20 seconds from my latest video', { drop: [10, 20], which: 'latest' }); is('Add the text "Build a Rocket" at the start of my latest video', { title: { text: 'Build a Rocket', at: 'start' }, which: 'latest' }); is('make it smaller for WhatsApp', { small: true, which: 'it' }, true); is('compress holiday.mp4', { small: true, which: 'holiday.mp4' }); is('make my latest video 2x faster', { speed: 2, which: 'latest' });
  is('cut the first 5 seconds of my latest video and make it square', { head: 5, shape: 'square', which: 'latest' }); is('meri latest video ke pehle 5 second kaat do', { head: 5, which: 'latest' }); is('isko upright kar do', { shape: 'tall', which: 'it' }, true); is('remove the pauses', { silence: true, which: 'it' }, true);
  for (const s of ['make it smaller', 'cut the first 5 seconds', 'remove the pauses', 'cut the grass', 'make my latest video better', 'make a video about cats', 'delete my latest video', 'send my latest video to Ravi', 'cut the first 5 seconds of my latest video and send it to Ravi', 'how do I cut the first 5 seconds of my latest video?', 'open my latest video', 'make the window smaller', 'save the file', 'remove the first line', 'join the meeting', 'play the first video', 'download the last 3 videos', 'mute', 'make text smaller', 'mute the left video', 'make the left video square', 'cut the first 5 seconds of the big video', 'make the background video upright', 'compress the playing video', 'make the full screen video square', 'meri upar wali video ke pehle 5 second kaat do', 'mera baaye wala video ko square karo', 'make a 25 second reel from this recording', 'make a reel from my latest video', 'zoom in on the rocket at 0:20', "don't cut my latest video"]) assert.equal(hear(s, false), undefined, s);
  for (const s of ['make the text smaller', 'delete it', 'open it', 'save it', 'make it better', 'close it', 'make it dark', 'cut it', 'remove it', 'mute the laptop', 'mute it', 'mute this video', 'mute the video', 'mute the rocket video', 'make the window wide', 'delete the first 5 mails', 'add the text hello to my notes', 'export it', 'make it smaller']) assert.equal(hear(s, true), undefined, s);
});
test('no other sentence of the whole project is taken for a video order, also right after one', () => {
  const all = new Set<string>(), root = new URL('../../', import.meta.url).pathname.replace(/^\/(?=[A-Z]:)/, ''), walk = (d: string): void => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const f = path.join(d, e.name); if (e.isDirectory()) { if (!/node_modules$|tests[\\/]video$/.test(f)) walk(f); } else if (/\.(ts|md|json)$/.test(e.name)) for (const m of fs.readFileSync(f, 'utf8').matchAll(/(['"`])((?:(?!\1)[^\\\n]|\\.){6,160})\1/g)) all.add(m[2]!.replace(/\\'/g, "'")); } }; walk(path.join(root, 'tests')); walk(path.join(root, 'skills')); assert.ok(all.size > 20_000, String(all.size));
  // The sentences of the journal's own test for video titles. Anything new here has to be looked at and written down.
  const right = ['add the text "Hazel at the end" at the start of my latest video', 'add the text […] at the start of my latest video'], after = [...right, 'add the title Marzipan at the end', 'add the title […] at the end']; for (const [recent, may] of [[false, right], [true, after]] as const) assert.deepEqual([...all].filter((s) => hear(s, recent)).sort(), [...may].sort());
});
test('what only a model can do is known as such', () => {
  for (const s of ['make a 25 second reel from this recording', 'Jarvis, please make me a 15 second intro with my name', 'create a video from these pictures with music', 'turn my recording into a short reel', 'mere naam ka intro bana do']) assert.equal(needsThought(s), true, s); for (const s of ['make a video call to Asha', 'make the video bigger', 'can you make a video?', 'open the video', 'make a poster', 'play a video about cats']) assert.equal(needsThought(s), false, s);
});
test('what an order becomes', () => {
  const one = [{ path: '/v/a.mp4', seconds: 30 }]; for (const w of [{ which: 'x', head: 5 }, { which: 'x', drop: [10, 20] as [number, number] }, { which: 'x', shape: 'tall' as const, silence: true as const }, { which: 'x', title: { text: 'a*b*', at: 'end' as const } }]) lint(plan(planOf(w, one) as PlanIn));
  assert.deepEqual((planOf({ which: 'x', drop: [10, 20] }, one) as { clips: unknown[] }).clips, [{ type: 'video', file: '/v/a.mp4', to: 10 }, { type: 'video', file: '/v/a.mp4', from: 20 }]); assert.match(planOf({ which: 'x', head: 40 }, one) as string, /only 0:30/);
});
test('a draft of several clips says what is dull about it, a plain cut says nothing', () => {
  assert.deepEqual(dull(plan({ clips: [v(), v()] }), [0, 20], 40), []); const flat = plan({ clips: [v(), v(), v(), v()], music: { own: 'beat' } }), l = dull(flat, [0, 2, 12, 14], 16).join('\n');
  for (const w of [/stands still .* clip 2:/, /Clip 2 lasts longer than 7 s/, /no opening/, /just stops/, /Every cut is hard/, /Nothing drawn stands between/, /Clip 1, 2, 3, 4 shows the lower right corner/, /on the beat/]) assert.match(l, w);
  const scene = (scene: 'intro' | 'title' | 'end') => ({ type: 'scene' as const, scene, text: 'x', seconds: 2, fade: scene === 'intro' ? 0 : 0.4 }), moves = v({ view: [{ at: 0, zoom: 1.8 }, { at: 0, zoom: 2.2, over: 5 }] });
  assert.deepEqual(dull(plan({ clips: [moves, { ...scene('intro'), fade: 0.4 }, moves, scene('title'), moves, scene('end')], music: { own: 'beat', onBeat: true } }), [0, 2, 4, 10, 12, 18], 20), []);
});
