/**
 * The owner wishes for a scene, the model thinks it out and writes the building steps, the owner says yes to them, and they run one after the other in a Blender that is open on the screen.
 * The steps are code of a model, so this is a command: it always asks (CLAUDE.md), shows every word, and the yes counts for exactly these words, once. live.py checks them a second time inside Blender.
 * The short spoken orders ("add a red ball") go another way, by fixed lines of our own: orders.ts and seat.ts.
 */
import { spawn } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as z from 'zod';
import { defineTool, output } from '../../shared/index.ts';
import { defineModule } from '../core/module.ts';
import { controlOf } from '../screen/control.ts';
import { ownerWords } from '../screen/module.ts';
import { freeFile, TAKEN, tookAnother } from '../tools/free-file.ts';
import { Places } from '../tools/places.ts';

export const step = z.object({ what: z.string().trim().min(1).max(90).describe('what gets built, in plain words for the owner'), code: z.string().min(1).max(24_000).describe('Python for Blender') });
const input = z.object({
  name: z.string().trim().min(1).max(80).describe('name of the scene and of its file, without .blend'), start: z.enum(['new', 'go on']).describe('new: an empty scene; go on: work further in the scene of this tool that is open'),
  steps: z.array(step).min(1).max(14), look: z.array(z.number().int().min(-1000).max(100_000)).max(3).default([]).describe('frames of which you want a picture back, as the camera sees them'),
});
const said = z.object({ done: z.array(z.string()), error: z.string().optional(), note: z.string().optional(), saved: z.string().optional(), /** the owner has a file of their own open there */ theirs: z.boolean().optional(), /** changes by hand in the scene before were kept here */ aside: z.string().optional(), pictures: z.array(z.object({ frame: z.number(), path: z.string() })), facts: z.record(z.string(), z.unknown()).optional() });
/** The newest Blender on this laptop. */
export function findBlender(roots = [process.env.ProgramFiles ?? 'C:\\Program Files', process.env['ProgramFiles(x86)'] ?? '']): string | undefined {
  const all: { v: number[]; f: string }[] = []; for (const r of roots.filter(Boolean)) { const d = path.join(r, 'Blender Foundation'); for (const n of (() => { try { return fs.readdirSync(d); } catch { return []; } })()) { const f = path.join(d, n, process.platform === 'win32' ? 'blender.exe' : 'blender'); if (fs.existsSync(f)) all.push({ v: (/\d+(?:\.\d+)*/.exec(n)?.[0] ?? '0').split('.').map(Number), f }); } }
  return all.sort((a, b) => (b.v[0]! - a.v[0]!) || ((b.v[1] ?? 0) - (a.v[1] ?? 0)))[0]?.f;
}
type Live = { seat: string; key: string; n: number; pid: number; file?: string; /** looks since something was built */ same: number; open(): boolean };
const HOW = 'You are the builder: nothing is chosen for you. Plan the whole scene first (what stands where, sizes in metres, colours, light, camera, movement), then build it in several steps, each a part one can see grow: ground, big forms, details, colours, light, camera, movement. Detail comes from real forms and many different, well placed parts, not from a few blocks. Equal parts share one mesh, or a laptop runs out of memory. A big scene takes several calls: the forms, then a look at the pictures, then a second and a third time for what makes it real (surfaces, small things, light, camera). If there is a guide for Blender among your skills, read it first. Names made in one step are there in the next. Use bpy, bmesh, mathutils, math, random, colorsys, itertools, functools, collections only; prefer bpy.data and bmesh over bpy.ops. Saving, pictures and showing it are done for you, so no file paths, no render, no bpy.ops.wm. Ask for pictures ("look" with the building, or look_in_blender alone), look at them as a strict artist would (is everything there, in the right place, lit, inside the frame, is the camera inside a wall), then go on with steps that make it better. When they are good, stop and tell the owner; do not check the same thing twice.';

export default defineModule({
  id: 'blender',
  register(ctx) {
    const places = new Places(ctx); let learned: Promise<void> | undefined, live: Live | undefined, /** opened, but not ready yet: it is waited for again, never opened twice */ coming: { seat: string; key: string; pid: number; open(): boolean; why(): string } | undefined;
    const nap = (ms: number, s: AbortSignal): Promise<void> => new Promise((ok, no) => { if (s.aborted) return no(s.reason as Error); const end = (): void => { clearTimeout(t); no(s.reason as Error); }, t = setTimeout(() => { s.removeEventListener('abort', end); ok(); }, ms); s.addEventListener('abort', end, { once: true }); });
    const read = (f: string): unknown => { try { return JSON.parse(fs.readFileSync(f, 'utf8')) as unknown; } catch { return undefined; } };
    const launch = (): NonNullable<typeof coming> => {
      const exe = findBlender(); if (!exe) throw new Error('I cannot find Blender on this laptop. It is free at blender.org.');
      const seat = path.join(ctx.config.dataDir, 'blender', randomBytes(8).toString('hex')), key = randomBytes(32).toString('hex'); fs.mkdirSync(seat, { recursive: true });
      // It is the owner's program from then on: it stays open when Jarvis stops, and the owner closes it.
      const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^JARVIS_|key|token|secret|passw|passphrase|credential/i.test(k))), p = spawn(exe, ['--python', path.join(import.meta.dirname, 'live.py')], { detached: true, stdio: 'ignore', env: { ...env, JARVIS_BLENDER_SEAT: seat, JARVIS_BLENDER_KEY: key } }); let open = true, why = ''; p.once('exit', (code, sig) => { open = false; ctx.log.info('blender', `Blender ended, code ${code ?? sig ?? 'unknown'}`); }); p.once('error', (e) => { open = false; why = e.message; }); p.unref();
      return { seat, key, pid: p.pid!, open: () => open, why: () => why };
    };
    const start = async (signal: AbortSignal, report: (s: string) => void): Promise<Live> => {
      if (!coming?.open()) coming = launch(); const { seat, key, pid, open, why } = coming;
      // The first start after a while, with little free memory, took 25 s on the laptop, and more while the disk was busy (28 Dec 2026).
      const began = Date.now(); let told = false; for (const end = began + 180_000; !read(path.join(seat, 'ready.json')); await nap(200, signal)) if (!told && Date.now() > began + 12_000) { told = true; report('Blender is still loading. That takes longer when little memory is free'); } else if (!open() || Date.now() > end) throw new Error(`Blender did not start${why() ? `: ${why()}` : open() ? ' within 3 minutes. It is still loading: try once more, then I go on waiting for the same one' : ''}.`);
      coming = undefined; return { seat, key, n: 1, same: 0, pid, open };
    };
    const front = async (l: Live, runId: string, signal: AbortSignal): Promise<void> => { const c = controlOf(ctx.services), run = ctx.runs.get(runId); if (!c?.able || !run) return; try { const w = (await c.desktop.windows()).windows.find((x) => /^blender(\.exe)?$/i.test(x.app) && (x as { pid?: number }).pid === l.pid && x.title); if (w) await c.use(run, 'Showing Blender', signal, async (s) => { const who = { run, by: 'model' as const, ownerText: ownerWords(ctx, run), signal: s }; await c.act({ do: 'focus', windowId: String(w.hwnd) }, 'desktop', who); }); } catch (e) { signal.throwIfAborted(); ctx.log.info('blender', `not brought to the front: ${(e as Error).message}`); } }; // the building does not need it
    ctx.tools.register(defineTool({
      name: 'build_in_blender', title: 'Build this in Blender?', core: true, risk: 3, kind: 'shell', reversible: false, timeoutMs: 20 * 60_000, available: () => (findBlender() ? true : 'Blender is not installed.'),
      description: `Builds a 3D scene, model or animation in the owner's real Blender, step by step while they watch, and saves it as .blend in Documents/Jarvis after every call. For every wish for something in Blender; never type into Blender's console or press through its menus for that. The owner agrees once to each call. ${HOW}`, input,
      preview: (a) => `Build "${a.name}" in Blender, ${a.start === 'new' ? `in a new scene${live?.open() ? ' (the one that is open goes away; it stays in its file)' : ''}` : 'in the scene that is open'}:\n${a.steps.map((s, i) => `${i + 1}. ${s.what}`).join('\n')}\n\nIt runs this in Blender:\n${a.steps.map((s, i) => `\n# ${i + 1}. ${s.what}\n${s.code}`).join('\n')}`,
      run: async (a, t) => {
        await (learned ??= places.learn()); if (live && !live.open()) live = undefined; if (!live && a.start === 'go on') throw new Error('The scene of this tool is not open any more. Start with "new".');
        const fresh = a.start === 'new', dir = places.own; fs.mkdirSync(dir, { recursive: true }); t.report('Opening Blender'); live ??= await start(t.signal, (s) => t.report(s)); const l = live; await front(l, t.runId, t.signal); const aside = fresh && l.file ? freeFile(dir, `${path.basename(l.file, '.blend')} with your changes`, '.blend') : undefined; if (fresh || !l.file) l.file = freeFile(dir, a.name, '.blend');
        l.same = 0; return work(l, a, fresh, t, aside);
      },
    }));
    /** One order for the open Blender, and what came of it. */
    const work = async (l: Live, a: { steps: z.infer<typeof step>[]; look: number[] }, fresh: boolean, t: { signal: AbortSignal; report(s: string): void }, aside?: string): Promise<ReturnType<typeof output>> => {
        const n = l.n++, save = a.steps.length ? l.file : undefined, body = JSON.stringify({ n, clear: fresh, steps: a.steps, look: a.look, save, aside }), f = path.join(l.seat, `job-${n}.json`); fs.writeFileSync(`${f}.new`, JSON.stringify({ body, sign: createHmac('sha256', l.key).update(body).digest('hex') })); fs.renameSync(`${f}.new`, f);
        let at = 0, raw: unknown; const stop = (): void => { try { fs.writeFileSync(path.join(l.seat, `stop-${n}`), ''); } catch { /* the folder is gone, and so is Blender */ } }; t.signal.addEventListener('abort', stop, { once: true });
        try { while (!(raw = read(path.join(l.seat, `done-${n}.json`)))) { if (!l.open()) { live = undefined; throw new Error('Blender was closed.'); } const now = read(path.join(l.seat, `now-${n}.json`)) as { at: number } | undefined; if (now && now.at !== at) { at = now.at; t.report(`Built ${at} of ${a.steps.length}: ${a.steps[at - 1]?.what ?? ''}`); } await nap(150, t.signal); } } finally { t.signal.removeEventListener('abort', stop); }
        const r = said.parse(raw), pics = r.pictures.flatMap((p) => { try { const data = fs.readFileSync(path.join(l.seat, path.basename(p.path))); fs.rmSync(path.join(l.seat, path.basename(p.path)), { force: true }); return [{ frame: p.frame, data: data.toString('base64') }]; } catch { return []; } });
        if (r.theirs && live === l) live = undefined; const kept = r.aside ? `The scene before had changes by hand that were in no file. They are kept in ${path.basename(r.aside)}; tell the owner.` : '';
        if (r.error) throw new Error(`${r.error}${r.done.length ? `\nBuilt before that and still there, not saved: ${r.done.join('; ')}.` : ''}${r.facts ? `\nIn the scene now: ${JSON.stringify(r.facts)}` : ''}\nRepair it and go on with the steps that are missing${r.done.length ? ' (start: "go on")' : ''}.${kept ? ` ${kept}` : ''}`);
        const seen = pics.map((p) => ({ type: 'image' as const, mediaType: 'image/jpeg', data: p.data })), frames = `Pictures as the camera sees it, frame ${pics.map((p) => p.frame).join(', ')}:`;
        if (!save || !l.file) return output([{ type: 'text', text: [...(l.same > 1 ? [`Look ${l.same} at this scene, and nothing in it changed in between. If it is good, you are finished: tell the owner. If not, build what is missing.`] : []), ...(r.note ? [`Mind: ${r.note}.`] : []), frames].join('\n') }, ...seen], `Looked at ${pics.length} pictures`);
        const s = fs.statSync(l.file, { throwIfNoEntry: false }); if (!s?.size) throw new Error('Blender says it saved, but I do not find the file.');
        return output([{ type: 'text', text: [`Built and saved: ${l.file} (${Math.round(s.size / 1024)} KB).${tookAnother(l.file) ? TAKEN : ''}`, `In the scene now: ${JSON.stringify(r.facts)}`, ...(kept ? [kept] : []), ...(r.note ? [`Mind: ${r.note}.`] : []), ...(pics.length ? [frames] : [])].join('\n') }, ...seen], `Built ${a.steps.length} steps of ${path.basename(l.file)}`);
    };
    ctx.tools.register(defineTool({
      name: 'look_in_blender', title: 'Look at the scene in Blender', core: true, risk: 0, kind: 'read', reversible: true, flow: { readsPrivate: true, returnsUntrusted: true }, timeoutMs: 5 * 60_000, available: () => (live?.open() ? true : 'No scene of build_in_blender is open.'),
      description: 'Pictures of the scene that build_in_blender has open, as the camera sees it. Changes nothing, so nobody is asked: for every look without building. Ask for all frames you want in one go, once.',
      input: z.object({ frames: z.array(z.number().int().min(-1000).max(100_000)).min(1).max(6) }), preview: (a) => `Look at frame ${a.frames.join(', ')}`, run: async (a, t) => { const l = live; if (!l?.open()) throw new Error('The scene of build_in_blender is not open any more.'); l.same++; return work(l, { steps: [], look: a.frames }, false, t); },
    }));
  },
});
