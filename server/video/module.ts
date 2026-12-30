/** Videos: cut, zoom, join, titles, music, and new ones from nothing. One plan (plan.ts) says what the result is; our own code makes it. Works by a sentence without a model, and as a tool. */
import fs from 'node:fs';
import path from 'node:path';
import * as z from 'zod';
import { defineTool, output, type Json, type RunHandle } from '../../shared/index.ts';
import { GateRefused } from '../core/gate.ts';
import { defineModule } from '../core/module.ts';
import { mb } from '../media/save.ts';
import { finderOf } from '../tools/find.ts';
import { Places } from '../tools/places.ts';
import { shareTools } from '../tools/shared.ts';
import { fetchProgram, PINNED, question } from './fetch.ts';
import { BASE, findProgram, run, type Program } from './ffmpeg.ts';
import { input, locate, probe, type Source } from './files.ts';
import { listen, loudness } from './mix.ts';
import { BadPlan, dull, lint, PlanInput, type Plan } from './plan.ts';
import { make, type Made } from './render.ts';
import { clock, contactSheet, spread } from './sheet.ts';
import { speaking } from './speech.ts';
import { hear, needsThought, planOf, tell } from './words.ts';

const AN_HOUR = 3_600_000;
/** What tests put in the place of this computer and of the publisher. */
export type Fake = { /** null: there is no ffmpeg here */ program?: Program | null; windows?: boolean; fetch?: typeof fetchProgram };
type Heard = { ok: boolean; say: string; why?: 'refused' | 'stopped' | 'no' };
const size = (s: { w: number; h: number }): string => `${s.w} x ${s.h}${s.h > s.w * 1.05 ? ', upright' : ''}`;
export const videoModule = (fake: Fake = {}) => defineModule({
  id: 'video',
  register(ctx) {
    let own: Places | undefined, got: Program | undefined; const places = (): Places => { try { return shareTools.get(ctx).places; } catch { return (own ??= new Places(ctx)); } }, data = path.join(ctx.config.dataDir, 'video'), bin = path.join(ctx.config.dataDir, 'ffmpeg');
    /** The newest video of each chat, for "it". `from`: when the work on it began. "It" ends after ten minutes, and as soon as the owner said anything else in this chat: then it may mean what is open in Word. */
    const last = new Map<string, { file: string; from: number; at: number }>(), between = ctx.db.prepare("select count(*) from messages where conversation_id=? and role='user' and ts>?").pluck();
    // The sentence that is asked now is one of the messages itself.
    const recent = (id?: string): { file: string; age: number } | undefined => { const l = id ? last.get(id) : undefined; return l && Date.now() - l.at < 10 * 60_000 && (between.get(id, l.from) as number) <= 1 && fs.existsSync(l.file) ? { file: l.file, age: Date.now() - l.at } : undefined; };
    const remember = (id: string | undefined, file: string, from: number): void => { if (!id) return; if (last.size > 200) last.delete(last.keys().next().value!); last.set(id, { file, from, at: Date.now() }); };
    /** One at a time: two would only make each other slow. */
    let line: Promise<void> = Promise.resolve(), busy = 0; const alone = async <T>(signal: AbortSignal, note: (s: string) => void, f: () => Promise<T>): Promise<T> => {
      const before = line; let free = (): void => {}; line = new Promise<void>((r) => { free = r; }); if (busy++) note('Waiting for the other video');
      try { await new Promise<void>((ok, no) => { const stop = (): void => no(new Error('Stopped.')); if (signal.aborted) return stop(); signal.addEventListener('abort', stop, { once: true }); void before.then(() => { signal.removeEventListener('abort', stop); ok(); }); }); return await f(); } finally { busy--; void before.then(free); }
    };
    /** ffmpeg as it is on this computer, or, after one yes of the owner, the one its publisher offers. */
    const program = async (r: RunHandle, signal: AbortSignal, note: (s: string) => void): Promise<Program> => {
      if (got && fs.existsSync(got.ffmpeg)) return got; const p = fake.program === undefined ? await findProgram(bin, signal, (s) => ctx.log.info('[video]', s)) : fake.program ?? undefined; if (p) return (got = p);
      if (!(fake.windows ?? process.platform === 'win32')) throw new Error('The program ffmpeg is missing here, or it is older than version 6. Please install it, for example with: sudo apt install ffmpeg');
      return (got = await ctx.gate.execute({ tool: 'get_ffmpeg', args: { version: PINNED.version, url: PINNED.url, sha256: PINNED.sha256 }, risk: 3, kind: 'shell', reversible: true, preview: question(bin) }, { runId: r.id, origin: r.origin, labels: r.labels, signal, agentId: r.agentId }, () => (fake.fetch ?? fetchProgram)(bin, { signal, note }), { title: 'Get the video program ffmpeg?' }));
    };
    const produce = async (plan: Plan, r: RunHandle, signal: AbortSignal, note: (s: string) => void): Promise<Made> => { lint(plan); await fs.promises.mkdir(data, { recursive: true }); const p = await program(r, signal, note); return alone(signal, note, () => make(plan, { program: p, places: places(), data, signal, note, log: (s) => ctx.log.warn('[video]', s) })); };
    /** As a JPEG, because a sheet as PNG would be many times larger for the model. */
    const picture = async (p: Program, png: Buffer, signal: AbortSignal): Promise<{ type: 'image'; mediaType: 'image/jpeg'; data: string }> => ({ type: 'image', mediaType: 'image/jpeg', data: (await run(p.ffmpeg, [...BASE, '-f', 'png_pipe', '-i', 'pipe:0', '-frames:v', '1', '-c:v', 'mjpeg', '-q:v', '3', '-pix_fmt', 'yuvj420p', '-f', 'image2pipe', 'pipe:1'], { signal, ms: 30_000, max: 20e6, feed: (to) => { to.end(png); return Promise.resolve(); } })).out.toString('base64') });
    const running = (id: string): RunHandle => { const r = ctx.runs.get(id); if (!r) throw new Error('This work has already ended.'); return r; };
    const noProgram = (e: unknown): never => { if (e instanceof GateRefused && e.code === 'owner') throw new Error('The owner does not want ffmpeg to be fetched, and without it no video can be opened or made. Nothing was done; do not ask again now.', { cause: e }); throw e; };

    /** Was there text from outside before a drawing was written? Core marks a run as soon as this tool starts, so it is looked up one moment earlier. A video of ours without any file adds nothing from outside; any other tool in between may have. */
    const outside = new Map<string, boolean>(), onlyOurs = new Set<string>(); ctx.onStop(ctx.bus.on('tool.start', (e) => { if (e.name !== 'make_video') { onlyOurs.delete(e.runId); return; } if (outside.size > 100) outside.clear(); outside.set(e.callId, !!ctx.runs.get(e.runId)?.labels.untrusted && !onlyOurs.has(e.runId)); }));

    ctx.tools.register(defineTool({
      name: 'look_at_video', title: 'Look at a video', risk: 0, kind: 'read', reversible: true, timeoutMs: 10 * 60_000, flow: { readsPrivate: true, returnsUntrusted: true },
      description: 'See what is in a video, recording, picture or sound file of the owner before editing it: length, size, and a contact sheet of small pictures, each with its time in the file (minutes:seconds). For a video or sound also when somebody speaks. Look at the whole file first, then again with "from" and "to" to find the exact moment of an action. make_video wants the same times, in seconds.',
      input: z.strictObject({ file: z.string().trim().min(1).max(1000).describe('a path ("Videos/x.mp4"), words of its name, or "latest"'), sort: z.enum(['video', 'picture', 'sound']).default('video'), from: z.number().min(0).max(36_000).default(0).describe('seconds'), to: z.number().min(0).max(36_000).optional().describe('seconds'), pictures: z.number().int().min(1).max(40).default(20).describe('how many small pictures') }),
      preview: (a) => `Look at the ${a.sort} "${a.file}"`,
      run: async (a, c) => {
        const since = Date.now(), p = await program(running(c.runId), c.signal, (s) => c.report(s)).catch(noProgram), f = await locate(places(), a.file, a.sort, c.signal); c.report(`Looking at ${path.basename(f)}`); const s = await probe(p, f, a.sort, c.signal), to = Math.min(a.to ?? s.seconds, s.seconds); if (a.sort === 'video') remember(c.conversationId, f, since);
        if (a.sort === 'picture') { const png = (await run(p.ffmpeg, [...BASE, ...input(s), '-frames:v', '1', '-vf', `${['', 'transpose=clock,', 'hflip,vflip,', 'transpose=cclock,'][s.turn]!}scale=1000:1000:force_original_aspect_ratio=decrease`, '-c:v', 'png', '-f', 'image2pipe', 'pipe:1'], { signal: c.signal, ms: 60_000, max: 40e6 })).out; return output([{ type: 'text', text: `${f}\nPicture, ${size(s)}, ${mb(s.bytes)}.` }, await picture(p, png, c.signal)], `Looked at ${s.name}`); }
        if (to <= a.from) throw new BadPlan(`"${s.name}" is ${s.seconds.toFixed(1)} s long, so there is nothing to see from ${a.from} to ${to.toFixed(1)}.`);
        const talk = s.hasSound ? speaking(await listen({ program: p, signal: c.signal }, s, a.from, to), { gap: 0.6 }).map((x) => `${clock(x.from + a.from)}-${clock(x.to + a.from)}`) : [], loud = a.sort === 'sound' ? await loudness({ program: p, signal: c.signal }, input(s)) : undefined;
        const facts = [f, a.sort === 'video' ? `Video, ${s.seconds.toFixed(1)} s, ${size(s)}, ${Math.round((s.fps.n / s.fps.d) * 100) / 100} pictures a second, ${mb(s.bytes)}, ${s.hasSound ? 'with sound' : 'without sound'}.` : `Sound, ${s.seconds.toFixed(1)} s, ${mb(s.bytes)}.`, talk.length ? `Loud parts, found by loudness only (mostly somebody speaking; the words are not known): ${talk.slice(0, 60).join(', ')}${talk.length > 60 ? ' and more' : ''}.` : s.hasSound ? 'Nothing stands out in its sound, so probably nobody speaks.' : '', loud ? `Loudness ${loud.lufs} LUFS.` : ''].filter(Boolean).join('\n'); if (a.sort === 'sound') return facts;
        const sheet = await contactSheet(p, s, spread(a.from, to, Math.min(a.pictures, Math.max(1, Math.floor((to - a.from) * (s.fps.n / s.fps.d))))), c.signal); return output([{ type: 'text', text: `${facts}\nThe pictures are from ${clock(a.from)} to ${clock(to)}; the time stands in the corner of each. x and y of a view go from 0 (left, top) to 1 (right, bottom) of one picture.` }, await picture(p, sheet.png, c.signal)], `Looked at ${s.name}, ${s.seconds.toFixed(0)} s`);
      },
    }));
    ctx.tools.register(defineTool({
      name: 'make_video', title: 'Make a video', risk: 1, kind: 'write', reversible: true, timeoutMs: 3 * AN_HOUR, flow: { readsPrivate: true, returnsUntrusted: true },
      description: 'Edit videos and recordings of the owner, or create a new one: cut, trim, join, crop, zoom, upright reel for Instagram, square, text and titles, music that goes down under speech, sound effects, silence out, speed, smaller file for WhatsApp, slideshow from pictures, intro and animated titles, motion graphics from HTML and canvas. Give the plan of the WHOLE result: "clips" come one after the other; "titles", "steps", "music" and "sounds" lie over them. The original files are never changed; the result is a new file in Videos/Jarvis. Look at a recording with look_at_video first. For more than two or three clips call it with "draft": true, look at the contact sheet that comes back, correct the plan once or twice, then call it without draft. Messages, notifications and reminders that pop up in a screen recording are private and never stay in the picture: crop them away or take another moment. Choose every crop on the contact sheet so that no panel, menu, face or text is cut in half: a closer or wider zoom, another middle, or another moment. In an upright video the apps cover the upper and lower edge; titles are placed clear of that by themselves. Titles by "clips" need no adding up of times. A video for people to watch has an opening, a camera that moves, drawn scenes between its parts and an ending; the draft tells you what is missing. The name of a file is only for finding it: words from it such as "try 4" or "final" never stand in the picture. Speech keeps its real speed unless the owner asks. Say only what the last sheet really shows.',
      input: PlanInput,
      preview: (a) => [`Make a ${a.draft ? 'draft of a video, only to look at' : `video${a.name ? ` "${a.name}"` : ''} in Videos/Jarvis`}`, `From: ${[...new Set(a.clips.map((c) => ('file' in c ? c.file : c.type === 'scene' ? `a drawn ${c.scene} "${c.text}"` : c.type === 'drawing' ? 'a drawing' : 'a colour')))].join(', ')}`, ...(a.music ? [`Music: ${a.music.file ?? `made by Jarvis (${a.music.own})`}`] : []), ...a.titles.map((t) => `Text: ${t.text}`)].join('\n'),
      run: async (a, c) => {
        const since = Date.now(), r = running(c.runId), m = await produce(a, r, c.signal, (s) => c.report(s)).catch(noProgram); if (m.file) { c.undoable({ file: m.file, bytes: m.bytes }); remember(c.conversationId, m.file, since); }
        const strange = outside.get(c.callId) ?? true; outside.delete(c.callId); if (onlyOurs.size > 100) onlyOurs.clear(); if (!strange && !m.used.length) onlyOurs.add(r.id); else onlyOurs.delete(r.id);
        const text = [m.file ? `Saved: ${m.file}` : 'A draft: small and quick, and no file is kept. Look at it, correct the plan where needed, then call it without "draft".', `${m.seconds.toFixed(1)} s, ${size(m)}, ${Math.round(m.fps * 100) / 100} pictures a second${m.file ? `, ${mb(m.bytes)}` : ''}.`, m.used.length ? `Files used: ${m.used.join(', ')}.` : '', `The clips begin at: ${m.starts.map((x, i) => `${i + 1} at ${clock(x)}`).join(', ')}.`, ...m.notes, ...((l) => (l.length ? ['If this is to be shown to people (a reel, a trailer, behind the scenes), these are its weak points. Correct them, unless the owner wanted it so, and make one more draft:', ...l.map((x) => `- ${x}`)] : []))(m.file ? [] : dull(a, m.starts, m.seconds)), m.sheet.dark.length ? `Black or nearly black pictures at ${m.sheet.dark.map(clock).join(', ')}. Is that meant to be so?` : '', strange && a.clips.some((x) => x.type === 'drawing') ? 'The drawing was written while text from outside (a page, a mail or a file) was in this work. Tell the owner, so they look at it before they show it to anybody.' : '', 'The contact sheet shows the finished video with its times.'].filter(Boolean).join('\n');
        return output([{ type: 'text', text }, await picture(await program(r, c.signal, () => {}), m.sheet.png, c.signal)], m.file ? `Made ${path.basename(m.file)}, ${m.seconds.toFixed(0)} s` : `Draft, ${m.seconds.toFixed(0)} s`);
      },
      undo: async (d) => { const { file, bytes } = d as { file: string; bytes: number }, f = places().allow(file); if (fs.statSync(f, { throwIfNoEntry: false })?.size !== bytes) throw new Error('The video is not there any more, or it was changed.'); const { default: trash } = await import('trash'); await trash([f], { glob: false }); },
    }));

    ctx.services.provide('video', {
      knows: (text) => !!hear(text, true),
      async heard(o) {
        const since = Date.now(), it = recent(o.conversationId), w = hear(o.text, !!it); if (ctx.safety.state.halted) return undefined;
        if (!w) return needsThought(o.text) && ctx.services.tryGet('providers')?.ready() === false ? { ok: false, say: 'For that video I need my thinking model, because the moments and the words have to be chosen, and no model is connected yet. Sign in with ChatGPT in Settings, or add another provider there. Without it I can do clear orders, such as "cut the first 5 seconds of my latest video" or "make it upright".' } : undefined;
        // "Add the title Sales at the start" fits a document as well: without the word video only right after one.
        if (w.title && w.which === 'it' && it!.age > 60_000 && !/video|recording|clip|reel|film|movie/i.test(o.text.replace(w.title.text, ''))) return undefined; const r = ctx.runs.create({ origin: o.source === 'voice' ? 'voice' : 'owner', conversationId: o.conversationId, ownerText: o.text, title: o.text.slice(0, 80), signal: o.signal, maxToolCalls: 1 }), signal = r.signal;
        const end = (ok: boolean, say: string, why?: Heard['why']): Heard => { r.finish(ok ? 'done' : signal.aborted ? 'stopped' : 'failed', say); return { ok, say, ...(why ? { why } : {}) }; };
        try {
          const p = await program(r, signal, () => {}), pl = places(), names = typeof w.which === 'number' ? await newest(pl, w.which, signal) : [w.which === 'it' ? pl.allow(it!.file) : await locate(pl, w.which, 'video', signal)], src: Source[] = []; for (const n of names) src.push(await probe(p, n, 'video', signal));
          const made = planOf(w, src); if (typeof made === 'string') return end(false, made); const plan = PlanInput.parse(made), from = src.map((s) => `"${s.name}"`).join(', ');
          const out = await ctx.gate.execute({ tool: 'make_video', args: made as Json, risk: 1, kind: 'write', reversible: true, preview: `Make a new video from ${from}` }, { runId: r.id, origin: r.origin, labels: r.labels, signal, agentId: r.agentId }, () => produce(plan, r, signal, () => {})); remember(o.conversationId, out.file!, since);
          return end(true, [`Your new video from ${from} is ready: ${path.basename(out.file!)}, ${out.seconds.toFixed(0)} seconds, ${mb(out.bytes)}.`, tell(w), ...out.notes, 'It is in Videos, Jarvis, and the original is as it was.'].filter(Boolean).join(' '));
        } catch (e) {
          const no = e instanceof GateRefused; if (!signal.aborted && !(e instanceof BadPlan) && !no) ctx.log.error('[video]', e);
          return signal.aborted ? end(false, 'Stopped.', 'stopped') : no && e.code === 'owner' ? end(false, 'Without ffmpeg I can make no videos, so nothing was done.', 'no') : end(false, e instanceof Error ? e.message : String(e), no && e.code === 'rule' ? 'refused' : undefined);
        }
      },
    });
  },
});
/** The last few videos, the oldest first, as they were filmed. */
async function newest(p: Places, n: number, signal: AbortSignal): Promise<string[]> { const l = (await finderOf(p).find({ type: 'video', max: 100 }, signal)).hits.filter((h) => { try { return !!p.allow(h.path); } catch { return false; } }).sort((a, b) => b.changed - a.changed).slice(0, n); if (l.length < n) throw new BadPlan(`I find only ${l.length} video${l.length === 1 ? '' : 's'} in your folders.`); return l.reverse().map((h) => p.allow(h.path)); }
export default videoModule();
