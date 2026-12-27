/** Real files through the real ffmpeg. Every picture of the source carries its number, so what comes out is checked to the frame. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { readPng } from '../../server/poster/picture.ts';
import { loudness } from '../../server/video/mix.ts';
import { counted, dir, level, need, numbers, program, range, signal, video } from './helpers.ts';

const ff = (...a: string[]): Buffer => execFileSync(program!.ffmpeg, ['-v', 'error', '-y', ...a], { maxBuffer: 1e9 }), lufs = async (f: string) => (await loudness({ program: program!, signal }, ['-i', f]))!, works = (): number => fs.readdirSync(path.join(dir, 'data')).filter((x) => x.startsWith('work-')).length;
test('cuts are exact, also at the seams of long clips, and the original stays as it was', need, async () => {
  const f = await counted('a.mp4', { frames: 700, tones: [[2, 3]] }), was = fs.readFileSync(f), m = await video({ name: 'cuts', clips: [{ type: 'video', file: f, from: 1, to: 25 }, { type: 'video', file: f, from: 0.4, to: 0.8 }] });
  assert.deepEqual(numbers(m.file!), [...range(25, 625), ...range(10, 20)]); assert.ok(was.equals(fs.readFileSync(f))); assert.ok(level(m.file!, 1.1, 1.9) > -20, 'the tone is where it was'); assert.ok(level(m.file!, 0, 0.95) < -60 && level(m.file!, 2.1, 4) < -60);
  const i = JSON.parse(execFileSync(program!.ffprobe, ['-v', 'error', '-show_streams', '-of', 'json', m.file!]).toString()) as { streams: { pix_fmt?: string; color_space?: string; duration: string }[] }; assert.equal(i.streams[0]!.pix_fmt, 'yuv420p'); assert.equal(i.streams[0]!.color_space, 'bt709'); assert.ok(Math.abs(Number(i.streams[0]!.duration) - Number(i.streams[1]!.duration)) < 0.05); assert.equal(works(), 0, 'nothing is left behind');
});
test('speed, a cross-fade, a colour and other rates', need, async () => {
  const f = await counted('b.mp4', { frames: 300, tones: [[0, 12]] }), fast = await video({ clips: [{ type: 'video', file: f, from: 2, to: 6, speed: 4 }] }); assert.deepEqual(numbers(fast.file!), range(0, 25).map((i) => 50 + i * 4)); assert.equal(execFileSync(program!.ffprobe, ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', fast.file!]).toString().trim(), '', 'no sped up sound');
  const x = await video({ clips: [{ type: 'video', file: f, to: 2 }, { type: 'video', file: f, from: 8, to: 10, fade: 0.4 }, { type: 'colour', colour: '#ff0000', seconds: 0.4 }] }), n = numbers(x.file!); assert.equal(n.length, 50 + 50 - 10 + 10); assert.deepEqual(n.slice(0, 40), range(0, 40)); assert.deepEqual(n.slice(51, 90), range(211, 250)); assert.ok(level(x.file!, 1.7, 1.9) > -16, 'the sound does not fall into a hole');
  const g = await counted('c.mkv', { frames: 90, fps: 30_000 / 1001 }), h = await video({ fps: 60, clips: [{ type: 'video', file: g }] }), k = numbers(h.file!); assert.ok(Math.abs(k.length - 180) <= 1); assert.ok(k.every((v, i) => Math.abs(v - i / 2) <= 1), k.join());
});
test('the camera looks where the plan says, and moves without jumping', need, async () => {
  const f = path.join(dir, 'grid.mp4'); ff('-f', 'lavfi', '-i', 'color=c=black:s=1280x720:r=25:d=4,drawbox=x=960:y=180:w=40:h=40:c=white:t=fill', '-c:v', 'libx264', '-crf', '10', '-pix_fmt', 'yuv420p', f);
  const m = await video({ shape: 'square', clips: [{ type: 'video', file: f, view: [{ at: 0, x: 0.5, y: 0.5, zoom: 1 }, { at: 1, x: 980 / 1280, y: 200 / 720, zoom: 4, over: 1 }] }] }), w = 540, all = ff('-i', m.file!, '-vf', `scale=${w}:${w}`, '-f', 'rawvideo', '-pix_fmt', 'gray', '-');
  const at = (t: number): { x: number; y: number; w: number } => { const o = Math.round(t * 25) * w * w; let x0 = 1e9, x1 = -1, y0 = 1e9, y1 = -1; for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) if (all[o + y * w + x]! > 128) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } return { x: (x0 + x1 + 1) / 2 / w, y: (y0 + y1 + 1) / 2 / w, w: (x1 - x0 + 1) / w }; };
  const end = at(3); assert.ok(Math.abs(end.x - 0.5) < 0.005 && Math.abs(end.y - 0.5) < 0.005, JSON.stringify(end)); assert.ok(Math.abs(end.w - (40 * 4) / 720) < 0.01); const start = at(0.5); assert.ok(Math.abs(start.x - (980 - 280) / 720) < 0.005, JSON.stringify(start)); let was = at(1); for (let t = 1.04; t < 2.1; t += 0.04) { const now = at(t); assert.ok(now.w >= was.w - 0.004, `${t}`); assert.ok(Math.abs(now.x - was.x) < 0.09, `${t} ${was.x} ${now.x}`); was = now; }
});
test('music goes down under speech and the whole is as loud as other reels', need, async () => {
  const f = await counted('talk.mp4', { frames: 400, tones: [[4, 8]] }), m = await video({ clips: [{ type: 'video', file: f }], music: { own: 'calm' } }), l = await lufs(m.file!); assert.ok(Math.abs(l.lufs + 14) < 1.2, `${l.lufs}`); assert.ok(l.peak < -0.8, `${l.peak}`);
  // The tone stands for a voice. Taken out again by a filter, what is left between 4 and 8 s is the music alone.
  const soft = await video({ loudness: 'keep', clips: [{ type: 'video', file: f }], music: { own: 'calm' } }), cut = 'bandreject=f=440:width_type=h:w=200', b = ff('-i', soft.file!, '-af', `${cut},${cut},${cut}`, '-ac', '1', '-ar', '48000', '-f', 's16le', '-'), db = (from: number, to: number): number => { let s = 0; for (let i = from * 48_000; i < to * 48_000; i++) s += b.readInt16LE(i * 2) ** 2; return 10 * Math.log10(s / ((to - from) * 48_000)); }; assert.ok(db(10, 14) - db(5, 7) > 6, `${db(10, 14)} ${db(5, 7)}`);
  const own = path.join(dir, 'song.mp3'); ff('-f', 'lavfi', '-i', 'sine=f=300:d=5', own); const s = await video({ clips: [{ type: 'video', file: f, from: 9, to: 16 }], music: { file: own }, sounds: [{ sound: 'ding', at: 6 }] }); assert.match(s.notes.join(' '), /music ends after 5 s/); assert.ok(level(s.file!, 1, 3) > -30 && level(s.file!, 6, 6.3) > -40);
});
test('pauses go, words stay', need, async () => {
  const f = await counted('pauses.mp4', { frames: 500, tones: [[2, 5], [9, 12], [17, 19]] }), m = await video({ clips: [{ type: 'video', file: f, silence: 'cut' }] }), n = numbers(m.file!); assert.ok(Math.abs(m.seconds - (8 + 3 * 0.32)) < 0.2, `${m.seconds}`); for (const [a, b] of [[2, 5], [9, 12], [17, 19]] as const) for (const x of range(a * 25, b * 25)) assert.ok(n.includes(x), `picture ${x} belongs to a word`); assert.match(m.notes.join(), /took \d+\.\d s of pauses/);
});
test('shapes, titles with every kind of sign, steps', need, async () => {
  const f = await counted('t.mp4', { frames: 150, w: 640, h: 480 }), nasty = "it's 100% [v];movie=/etc/passwd,drawtext=%{pts} \\n <img src=x onerror=alert(1)> </script>", m = await video({ shape: 'tall', clips: [{ type: 'video', file: f, fit: 'whole', to: 2 }, { type: 'video', file: f, from: 2, to: 4, fit: 'window' }], titles: [{ text: nasty, clips: [1, 1], size: 'medium' }, { text: 'रॉकेट 🚀 *लाल*', clips: [2, 2] }, { text: 'note', place: 'foot', clips: [2, 2] }], steps: [{ name: 'A', clip: 1 }, { name: 'B', clip: 2 }] }); assert.deepEqual([m.w, m.h, Math.round(m.seconds * 25)], [1080, 1920, 100]); assert.deepEqual(m.sheet.dark, []); if (process.env.VIDEO_OUT) fs.writeFileSync(path.join(process.env.VIDEO_OUT, 'titles.png'), m.sheet.png);
  assert.deepEqual(numbers(m.file!, 0.42).slice(3, 47), range(3, 47), 'the whole picture is in the middle'); await assert.rejects(video({ clips: [{ type: 'video', file: f }], titles: [{ text: 'late', at: 60 }] }), /only 6\.0 s long/); await assert.rejects(video({ shape: 'square', clips: [{ type: 'video', file: f }], titles: [{ text: 'many words '.repeat(20), size: 'huge', place: 'foot' }] }), /too long|fewer/i);
});
test('a largest size is kept, or refused with a reason', need, async () => {
  const f = path.join(dir, 'noise.mp4'); ff('-f', 'lavfi', '-i', 'testsrc2=s=1280x720:r=25:d=8,noise=alls=40:allf=t', '-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '14', f); const c = { type: 'video' as const, file: f }, m = await video({ quality: 'small', maxMb: 2, clips: [c] }); assert.ok(m.bytes <= 2e6, `${m.bytes}`); await assert.rejects(video({ quality: 'small', maxMb: 1, clips: Array.from({ length: 12 }, () => c) }), /do not fit into 1 MB/);
});
test('a video that lies on its side, and pictures with odd sizes', need, async () => {
  const f = await counted('side.mp4', { frames: 50, w: 320, h: 240 }), r = path.join(dir, 'turned.mp4'); ff('-display_rotation', '90', '-i', f, '-c', 'copy', r); const m = await video({ clips: [{ type: 'video', file: r }] }); assert.deepEqual([m.w, m.h], [240, 320]);
  const j = path.join(dir, 'odd.png'); ff('-f', 'lavfi', '-i', 'testsrc2=s=334x502,format=rgb24,crop=333:501:exact=1', '-frames:v', '1', j); assert.equal(readPng(fs.readFileSync(j)).w, 333); const p = await video({ shape: 'wide', clips: [{ type: 'picture', file: j, seconds: 1, move: 'in' }, { type: 'picture', file: j, seconds: 1, fit: 'whole', fade: 0.4 }, { type: 'picture', file: j, seconds: 1, move: 'left', fade: 0.4 }] }); assert.equal(Math.round(p.seconds * p.fps), 66); assert.deepEqual(p.sheet.dark, []);
});
test('stop really stops, and leaves nothing', need, async () => {
  const f = await counted('long.mp4', { frames: 1500, w: 1280, h: 720 }), c = new AbortController(), t = Date.now(); setTimeout(() => c.abort(), 900); await assert.rejects(video({ name: 'never', quality: 'high', shape: 'tall', clips: [{ type: 'video', file: f, fit: 'whole' }] }, c.signal)); assert.ok(Date.now() - t < 6000); assert.equal(works(), 0); assert.ok(!fs.existsSync(path.join(dir, 'Videos', 'Jarvis', 'never.mp4')));
});
