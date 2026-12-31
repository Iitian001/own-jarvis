import { execFile } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import * as z from 'zod';
import { defineTool, output, type RunHandle } from '../../shared/index.ts';
import { GateRefused } from '../core/gate.ts';
import { defineModule } from '../core/module.ts';
import { controlOf } from '../screen/control.ts';
import { ownerWords } from '../screen/module.ts';
import { OwnerMoved, Refused, Replan, Stopped, type Who } from '../screen/types.ts';
import { Places } from '../tools/places.ts';
import { freeFile, TAKEN, tookAnother } from '../tools/free-file.ts';
import { picture as drawn, stroke, COLOURS, MOST_FORMS, type Stroke } from './canvas.ts';
import { EDGE, Painter, POT, pots, SHEET, STRIP, type Size, type Team } from './paint.ts';
import { FORMATS, PALETTE, part, repair, write, type Written } from './team.ts';
import { render } from './touch.ts';
import { ModelStore } from '../voice/models.ts';
import { closeup, crew, readBeside, type Read, type Source } from './trace-work.ts';
import { alike, block, font, readPng, writePng, type Pixels } from './picture.ts';
import { design, H, LAYOUTS, MOODS, W, type Ask, type Poster, type Shape } from './scene.ts';
import { hear, MOST, ownTitle, sceneIn, titled, toneIn, type Wish } from './words.ts';

const WIN = process.env.SystemRoot ?? 'C:\\Windows', IMPACT = path.join(WIN, 'Fonts', 'impact.ttf'), PICTURE = /\.(jpe?g|png|bmp)$/i;
const plain = (s: string): string => s.toLowerCase().normalize('NFKD').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** "THE LAST SUNRISE" as the name of a file. Numbered when it is there already, so nothing is replaced. */
export function freeName(dir: string, title: string): string {
  const small = title.toLowerCase().replace(/(^|\s)\p{L}/gu, (c) => c.toUpperCase()), n = small.replace(/[\\/:*?"<>|.\p{Cc}]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 60).trim() || 'Poster', safe = /^(con|prn|aux|nul|com\d|lpt\d)$/i.test(n) ? `Poster ${n}` : n;
  for (let i = 1; ; i++) { const f = path.join(dir, `${safe}${i > 1 ? ` (${i})` : ''}.png`); if (!fs.existsSync(f)) return f; }
}
/** Copies the owner's picture into the shape of a poster: the middle of it, as large as fits. The picture itself stays as it is. Windows' own drawing part does it, and gets the names outside the command. */
const crop = (from: string, to: string): Promise<boolean> => new Promise((ok) => {
  const s = `Add-Type -AssemblyName System.Drawing; $i=[Drawing.Image]::FromFile($env:JP_FROM); if ($i.PropertyIdList -contains 274) { switch ($i.GetPropertyItem(274).Value[0]) { 3 {$i.RotateFlip('Rotate180FlipNone')} 6 {$i.RotateFlip('Rotate90FlipNone')} 8 {$i.RotateFlip('Rotate270FlipNone')} } }; $b=New-Object Drawing.Bitmap ${W},${H},([Drawing.Imaging.PixelFormat]::Format24bppRgb); $g=[Drawing.Graphics]::FromImage($b); $g.InterpolationMode='HighQualityBicubic'; $g.PixelOffsetMode='HighQuality'; $k=[Math]::Max(${W}/$i.Width,${H}/$i.Height); $w=[int][Math]::Ceiling($i.Width*$k); $h=[int][Math]::Ceiling($i.Height*$k); $g.DrawImage($i,[int]((${W}-$w)/2),[int]((${H}-$h)/2),$w,$h); $b.Save($env:JP_TO,[Drawing.Imaging.ImageFormat]::Png)`;
  execFile(path.join(WIN, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', s], { windowsHide: true, timeout: 30_000, env: { ...process.env, JP_FROM: from, JP_TO: to } }, (e) => { ok(!e && fs.existsSync(to)); });
});
/** Any picture of the owner as a plain PNG on white, at most 2,400 points long; the picture itself stays as it is. */
const asPng = (from: string, to: string): Promise<boolean> => new Promise((ok) => {
  const s = `Add-Type -AssemblyName System.Drawing; $i=[Drawing.Image]::FromFile($env:JP_FROM); if ($i.PropertyIdList -contains 274) { switch ($i.GetPropertyItem(274).Value[0]) { 3 {$i.RotateFlip('Rotate180FlipNone')} 6 {$i.RotateFlip('Rotate90FlipNone')} 8 {$i.RotateFlip('Rotate270FlipNone')} } }; $k=[Math]::Min(1,2400/[Math]::Max($i.Width,$i.Height)); $w=[Math]::Max(1,[int]($i.Width*$k)); $h=[Math]::Max(1,[int]($i.Height*$k)); $b=New-Object Drawing.Bitmap $w,$h,([Drawing.Imaging.PixelFormat]::Format24bppRgb); $g=[Drawing.Graphics]::FromImage($b); $g.Clear([Drawing.Color]::White); $g.InterpolationMode='HighQualityBicubic'; $g.PixelOffsetMode='HighQuality'; $g.DrawImage($i,0,0,$w,$h); $b.Save($env:JP_TO,[Drawing.Imaging.ImageFormat]::Png)`;
  execFile(path.join(WIN, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'), ['-NoProfile', '-NonInteractive', '-Command', s], { windowsHide: true, timeout: 30_000, env: { ...process.env, JP_FROM: from, JP_TO: to } }, (e) => { ok(!e && fs.existsSync(to)); });
});
/** The empty sheet, or the copy of the picture, with the strip of paint pots under it. */
export function sheet(p: Poster, photo?: Pixels): Buffer {
  const s: Pixels = { w: p.w, h: p.h + STRIP, data: new Uint8Array(p.w * (p.h + STRIP) * 3).fill(255) }; if (photo) s.data.set(photo.data.subarray(0, p.w * p.h * 3)); block(s, '#ffffff', 0, p.h, p.w, STRIP);
  for (const [c, [x]] of pots(p)) block(s, c, x - POT / 2, p.h + 4, POT, STRIP - 8); return writePng(s);
}

type Job = Wish & { colours?: string[] };
type Why = 'refused' | 'stopped' | 'no';
/** For the journal: stopped, not allowed, or simply not finished. */
const whyNot = (e: unknown, signal: AbortSignal): { why?: Why } => { const why: Why | undefined = signal.aborted || e instanceof Stopped || e instanceof OwnerMoved ? 'stopped' : e instanceof GateRefused ? (e.code === 'owner' ? 'no' : e.code === 'rule' ? 'refused' : undefined) : undefined; return why ? { why } : {}; };
export default defineModule({
  id: 'poster',
  register(ctx) {
    const places = new Places(ctx); let learned: Promise<void> | undefined;
    /** The newest picture, or the one with these words in its name. Names only. Pictures that Jarvis fetched come first. */
    const picture = (name: string): string | undefined => {
      const words = plain(name.replace(PICTURE, '')).split(' ').filter(Boolean); let all: { f: string; t: number; first: boolean }[] = [];
      for (const d of ['Pictures/Jarvis', 'Pictures', 'Downloads', 'Desktop']) { let dir: string; try { dir = places.expand(d); } catch { continue; } for (const e of (() => { try { return fs.readdirSync(dir, { withFileTypes: true }); } catch { return []; } })()) if (e.isFile() && PICTURE.test(e.name)) all.push({ f: path.join(dir, e.name), t: fs.statSync(path.join(dir, e.name), { throwIfNoEntry: false })?.mtimeMs ?? 0, first: d === 'Pictures/Jarvis' }); }
      if (words.length) all = all.filter((x) => { const n = ` ${plain(path.parse(x.f).name)} `; return words.every((w) => n.includes(` ${w}`)); }); else if (all.some((x) => x.first)) all = all.filter((x) => x.first);
      return all.sort((a, b) => Number(b.first) - Number(a.first) || b.t - a.t)[0]?.f;
    };
    /** The picture with these words in its name or in the name of its folder, also one or two folders deep in Pictures. The exact name wins, then the newest. */
    const anyPicture = (name: string): string | undefined => {
      const words = plain(name.replace(PICTURE, '')).split(' ').filter(Boolean), all: { f: string; t: number; n: string; same: boolean }[] = []; if (!words.length) return undefined; let seen = 0;
      const look = (dir: string, deep: number, folder: string): void => { let l: fs.Dirent[]; try { l = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; } for (const e of l) { if (++seen > 20_000) return; const f = path.join(dir, e.name); if (e.isDirectory() && deep > 0 && !e.name.startsWith('.')) look(f, deep - 1, `${folder} ${e.name}`); else if (e.isFile() && PICTURE.test(e.name)) { const own = plain(path.parse(e.name).name); all.push({ f, t: fs.statSync(f, { throwIfNoEntry: false })?.mtimeMs ?? 0, n: ` ${plain(folder)} ${own} `, same: words.join(' ') === own || words.slice(-own.split(' ').length).join(' ') === own }); } } };
      for (const [d, deep] of [['Pictures', 3], ['Downloads', 1], ['Desktop', 1]] as const) try { look(places.expand(d), deep, ''); } catch { /* this folder is not there */ }
      return all.filter((x) => words.every((w) => x.n.includes(` ${w}`))).sort((a, b) => Number(b.same) - Number(a.same) || b.t - a.t)[0]?.f;
    };
    const paint = async (job: Job, run: RunHandle, by: Who['by'], ownerText: string, stop: AbortSignal, say: (s: string) => void): Promise<{ ok: boolean; say: string; why?: Why }> => {
      const c = controlOf(ctx.services); if (!c?.able) return { ok: false, say: `I cannot paint now: ${c?.status().note ?? 'screen control is not running.'}` };
      await (learned ??= places.learn()); const dir = places.expand('Pictures/Jarvis Posters'), work = path.join(ctx.config.dataDir, 'posters'), notes: string[] = [], count = Math.min(job.count, MOST); if (job.count > MOST) notes.push(`I make at most ${MOST} at once.`);
      let photo: Pixels | undefined, from = '';
      /** Only after the gate said yes: it reads the owner's folders and makes a copy. */
      const background = async (): Promise<void> => { if (job.picture === undefined) return; const f = picture(job.picture); if (!f) notes.push(job.picture ? `I found no picture called "${job.picture}" in your Pictures, Downloads or Desktop, so I painted all of it myself.` : 'I found no picture in your Pictures, Downloads or Desktop, so I painted all of it myself.'); else { fs.mkdirSync(work, { recursive: true }); const to = path.join(work, `copy ${run.id.replace(/\W/g, '')}.png`); if (await crop(f, to)) { photo = readPng(fs.readFileSync(to)); from = path.basename(f); } else notes.push(`I could not read ${path.basename(f)}, so I painted all of it myself.`); fs.rmSync(to, { force: true }); } };
      const buf = (() => { try { return fs.readFileSync(IMPACT); } catch { return undefined; } })(), letters = buf && font(buf), made: string[] = []; let begun = '';
      const trace = (s: string): void => ctx.log.info('[poster]', s);
      return c.use(run, `Painting ${count > 1 ? `${count} posters` : 'a poster'} in Paint`, stop, async (signal) => {
        await ctx.gate.execute({ tool: 'poster', args: { count, title: job.title ?? '' }, risk: 1, kind: 'local', reversible: true, preview: `Paint ${count > 1 ? `${count} posters` : 'a poster'} in Paint and save it in ${dir}` }, { runId: run.id, origin: run.origin, labels: run.labels, signal, agentId: run.agentId }, () => { fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(work, { recursive: true }); return background(); });
        const had = fs.readdirSync(dir).length, who: Who = { run, by, ownerText, signal }, hand = new Painter(c, who, trace); await hand.open();
        try {
          for (let i = 0; i < count; i++) {
            const seed = had + i + 1, layout = job.layouts?.[i % job.layouts.length] ?? job.layout ?? LAYOUTS[(seed - 1) % LAYOUTS.length]!, own = ownTitle(layout, job.layout ? seed - 1 : Math.floor((seed - 1) / LAYOUTS.length)), title = job.title || own.title, second = job.second ?? (job.title ? undefined : own.second);
            const latin = /^[\x20-\u024f\u2018-\u201d]*$/.test(title + (second ?? '')), known = latin ? letters : undefined, a: Ask = { title, ...(second ? { second } : {}), layout, ...(job.mood ? { mood: job.mood } : {}), ...(job.colours?.length ? { colours: job.colours } : {}), seed, ...(photo ? { photo: true } : {}) };
            const p = design(a, (s) => known?.width(s) ?? s.length * 0.75), file = (begun = freeName(dir, title)), base = path.join(work, `Jarvis sheet ${seed}.png`); fs.writeFileSync(base, sheet(p, photo));
            say(`Poster ${i + 1} of ${count}`); const t0 = Date.now(); try { const bad = await hand.paint(p, base, file, latin ? 'Impact' : 'Nirmala UI', known, (s) => say(`Poster ${i + 1} of ${count}: ${s}`)); notes.push(...bad.map((b) => `${path.basename(file)}: ${b}.`)); } finally { fs.rmSync(base, { force: true }); }
            trace(`${path.basename(file)} ready in ${Math.round((Date.now() - t0) / 1000)} s`); made.push(path.basename(file));
          }
        } catch (e) { if (!(e instanceof Refused || e instanceof Replan || e instanceof OwnerMoved || e instanceof Stopped || e instanceof GateRefused) && !signal.aborted) throw e; const why = e instanceof Error ? e.message : String(e); return { ok: false, ...whyNot(e, signal), say: [made.length ? `${made.length} of ${count} posters are ready: ${made.join(', ')}.` : 'The poster is not finished.', why, begun && !made.includes(path.basename(begun)) && fs.existsSync(begun) ? `What I had so far is in Pictures, Jarvis Posters: ${path.basename(begun)}.` : '', ...notes].filter(Boolean).join(' ') }; }
        return { ok: true, say: [`${made.length > 1 ? `${made.length} posters are` : 'Your poster is'} ready, painted in Paint${from ? ` on a copy of ${from}` : ''}: ${made.join(', ')}. ${made.length > 1 ? 'They are' : 'It is'} in Pictures, Jarvis Posters.`, ...notes].join(' ') };
      });
    };
    ctx.services.provide('poster', {
      async heard(o) {
        const w = hear(o.text); if (!w || ctx.safety.state.halted) return undefined; const run = ctx.runs.create({ origin: o.source === 'voice' ? 'voice' : 'owner', conversationId: o.conversationId, ownerText: o.text, title: o.text.slice(0, 80), signal: o.signal, maxToolCalls: 1 });
        try { const r = await paint(w, run, 'owner', o.text, run.signal, () => {}); run.finish(r.ok ? 'done' : run.signal.aborted ? 'stopped' : 'failed', r.say); return r; }
        catch (e) { const known = e instanceof Refused || e instanceof Replan || e instanceof Stopped || e instanceof OwnerMoved || e instanceof GateRefused; if (!known && !run.signal.aborted) ctx.log.error('[poster]', e); const say = known ? (e as Error).message : run.signal.aborted ? 'Stopped.' : 'That did not work.'; run.finish(run.signal.aborted ? 'stopped' : 'failed', say); return { ok: false, ...whyNot(e, run.signal), say }; }
      },
    });
    /** The small model that finds hair, skin, eyes and mouth in a photo. It is fetched once, when a photo is painted for the first time; when that does not work the painters share the picture by squares. */
    const store = new ModelStore(ctx.config.modelsDir), model = async (t: { signal: AbortSignal; report: (s: string) => void }): Promise<string | undefined> => {
      if (!store.has('parts')) { if (process.env.JARVIS_DOWNLOADS === 'off') return undefined; try { await store.ensure(['parts'], (n) => t.report(`Getting the small model that finds eyes, mouth and hair, only this once: ${Math.round(n)} %`), AbortSignal.any([t.signal, AbortSignal.timeout(120_000)])); } catch (e) { if (t.signal.aborted) throw e; ctx.log.info('[painting]', `without the model for faces: ${(e as Error).message}`); return undefined; } }
      return path.join(store.folder('parts'), 'faceparsing.onnx');
    };
    /** The free picture that is being painted: only that one is ever painted over. */ let open: { file: string; hand: Painter; /** the photo it was made from, in memory only and for an hour at most */ from?: Source & { colours: string[]; until: number } } | undefined;
    const free = async (a: { name: string; start: 'new' | 'go on'; strokes: Stroke[]; /** ready forms instead of strokes, read while Paint opens */ traced?: (signal: AbortSignal) => Promise<Read>; /** go near for faces and hands afterwards: those of the photo, or these */ near?: true | Source['care']; /** strokes that are thought out from how the painting looks now */ more?: (now: Pixels, signal: AbortSignal) => Promise<Shape[]>; /** a team writes the strokes while Paint opens */ team?: { size: Size; make: (signal: AbortSignal) => Team; words: () => string[] } }, run: RunHandle, stop: AbortSignal, report: (s: string) => void) => {
      const c = controlOf(ctx.services); if (!c?.able) throw new Error(`I cannot paint now: ${c?.status().note ?? 'screen control is not running.'}`); if (a.start === 'go on' && (!open || !fs.existsSync(open.file))) throw new Error('There is no picture of mine to go on with. Use start "new".');
      let size: Size = a.start === 'go on' ? { w: open!.hand.wide, h: open!.hand.high } : (a.team?.size ?? SHEET); const { poster: p, left } = drawn(a.strokes, size.w, size.h); if (!p.shapes.length && !a.traced && !a.team && !a.more) throw new Error(`Nothing of this can be painted: ${left.slice(0, 6).join('; ')}.`);
      await (learned ??= places.learn()); const dir = places.expand('Pictures/Jarvis'), work = path.join(ctx.config.dataDir, 'posters');
      return c.use(run, `Painting "${a.name.slice(0, 50)}" in Paint`, stop, async (signal) => {
        fs.mkdirSync(dir, { recursive: true }); fs.mkdirSync(work, { recursive: true }); const who: Who = { run, by: 'model', ownerText: ownerWords(ctx, run), signal }, on = a.start === 'go on' ? open! : undefined, t0 = Date.now(), trace = (s: string): void => ctx.log.info('[painting]', s); let source: Source | undefined, vector: string | undefined, outlined: Shape[] | undefined, team = a.team?.make(signal); team?.first.catch(() => {}); // they begin now; whoever waits for them hears what went wrong
        let hand = on?.hand; const same = !!hand && (await hand.resume(who)); if (!hand || !same) { const h = (hand = new Painter(c, who, trace, size)), read = a.traced?.(signal); await Promise.all([h.open(), read]); const r = await read; if (r) { if (!r.shapes.length) throw new Error('There is nothing drawn between these four corners. Look again and give other corners.'); size = r.size; h.onSheet(size); p.shapes = r.shapes; source = r.source; vector = r.svg; if (vector) outlined = r.shapes; p.w = size.w; p.h = size.h; } }
        if (team && !hand.mixes) { p.shapes = await team.first; team = undefined; } // the older Paint gets its pots with the sheet, so the strokes have to be there first
        // A picture begins on Paint's own empty sheet and goes on where it stands, with every colour mixed by its code. Only the older Paint, or a picture whose window was closed, is loaded with a strip of paint pots under it. When painting over it fails, the file is put back as it was.
        const file = on?.file ?? freeFile(dir, a.name, '.png'), was = on && fs.readFileSync(file), base = on ? file : path.join(work, `Jarvis sheet ${run.id.replace(/\W/g, '').slice(0, 12)}.png`); let old: Pixels | undefined;
        if (was) { const q = readPng(was); const { w, h } = size; old = { w, h, data: new Uint8Array(w * h * 3).fill(255) }; for (let y = 0; y < Math.min(h, q.h); y++) for (let x = 0; x < w; x++) { const i = (y * q.w + Math.min(x, q.w - 1)) * 3; old.data.set(q.data.subarray(i, i + 3), (y * w + x) * 3); } }
        if (a.more && old) { const w = size.w - EDGE, now: Pixels = { w, h: size.h, data: new Uint8Array(w * size.h * 3) }; for (let y = 0; y < size.h; y++) now.data.set(old.data.subarray(y * old.w * 3, (y * old.w + w) * 3), y * w * 3); p.shapes = await a.more(now, signal); if (!p.shapes.length && !a.near) throw new Error('It is as near to the photo as these strokes can bring it. Nothing was painted.'); }
        const load = !hand.mixes || (!!on && !same); if (load) fs.writeFileSync(base, sheet(p, old)); let bad: string[]; const kept = source ? { ...source, colours: [...new Set(p.shapes.map((s) => s.c.toLowerCase()))], until: Date.now() + 60 * 60_000 } : on?.from; open = { file, hand, ...(kept ? { from: kept } : {}) };
        try { bad = await hand.paint(p, load ? base : '', file, '', undefined, report, team, vector ? { places: [], think: () => Promise.resolve([]), exact: true } : a.near && kept?.care.length ? { places: a.near === true ? kept.care : a.near, think: (now, box, apart) => closeup({ like: kept.like, now, have: [], box, apart, ...(kept.parts ? { parts: kept.parts } : {}) }, signal) } : undefined); } catch (e) { if (was) fs.writeFileSync(file, was); throw e; } finally { if (!on) fs.rmSync(base, { force: true }); }
        const same100 = outlined ? alike(render(outlined, size.w - EDGE, size.h), readPng(fs.readFileSync(file))) * 100 : 0; const sharp = vector ? file.replace(/\.png$/i, '.svg') : ''; if (vector && !fs.existsSync(sharp)) fs.writeFileSync(sharp, vector, { flag: 'wx' });
        trace(`${path.basename(file)}: ${p.shapes.length} strokes in ${Math.round((Date.now() - t0) / 1000)} s`);
        return output([{ type: 'text', text: [`Painted and saved: ${file} (${p.shapes.length} strokes).${tookAnother(file) ? TAKEN : ''}`, ...(sharp ? [`The same outlines as a vector file, sharp at every size: ${sharp}.`, `Compared point by point with the outlines of the original: ${same100.toFixed(1)}% of the sheet has the same colour, a point of play at the edges allowed.${same100 > 99.5 ? ' So nothing is missing and it need not be compared, copied or painted again.' : ' Something in it differs; look at the picture.'}`] : []), ...bad.map((b) => `Mind: ${b}.`), ...(a.team?.words() ?? []), ...(left.length ? [`Left out: ${left.slice(0, 12).join('; ')}.`] : []), ...(size === SHEET || (size.w === W && size.h === H) ? [] : [`This sheet is ${size.w - EDGE} wide and ${size.h} high; strokes with start "go on" are measured on it.`]), 'This is how it looks in Paint now:'].join('\n') }, { type: 'image', mediaType: 'image/png', data: fs.readFileSync(file).toString('base64') }], `Painted ${p.shapes.length} strokes of ${path.basename(file)}`);
      });
    };
    ctx.tools.register(defineTool({
      name: 'paint_together', title: 'Paint a picture with several painters', core: true,
      description: `For every new picture that is more than a small or simple one: you are the lead and only plan. Up to twelve painters then write the strokes of their parts at the same time, one hand paints them in the real Microsoft Paint while the owner watches, three testers look at it, several agents repair what they miss at the same time, and it is saved as PNG in Pictures/Jarvis. Much faster and richer than writing all strokes yourself with paint_picture. Famous old paintings belong to everybody and may be painted as a study.
Call it at once: no guide is needed for it. For a real place or thing you may look for a photo once with download_media; when that finds nothing, go by what you know, and do not browse for it.
The painters cannot see each other, so decide what they need: what the picture shows and how it is composed, the horizon and the vanishing point, the exact places (left, top, width, height) of all big things, where the light comes from, the time of day, what is near and far. Everything in points of the sheet: "wide" is ${FORMATS.wide.w - EDGE} x ${FORMATS.wide.h} (buildings, landscapes), "upright" ${FORMATS.upright.w - EDGE} x ${FORMATS.upright.h} (people, towers), "square" ${FORMATS.square.w - EDGE} x ${FORMATS.square.h}. x to the right, y down.
The palette is all there is: 14 to ${PALETTE} colours, for each important thing a dark, a middle and a light tone.
Parts: 6 to 12, from the back to the front, of about equal work, because the slowest decides how long it takes: cut a big thing into several (left wing, tower, right wing, windows), and sky, far things, ground, plants, people and small things each get their own. Keep the plan under about 1,500 letters.
Afterwards look at the picture that comes back. It has been repaired once already; go on with paint_picture and start "go on" only when something important is still wrong, once at most.`,
      input: z.object({ name: z.string().min(1).max(80).describe('name of the picture and its file'), sheet: z.enum(['wide', 'upright', 'square']), plan: z.string().trim().min(60).max(5000).describe('the common plan that every painter gets'), palette: z.array(z.string().regex(/^#[\da-fA-F]{6}\b.{0,40}$/)).min(6).max(PALETTE).describe('a colour and what it is for, such as "#8A4B2F brick in shade"'), parts: z.array(part).min(2).max(12).describe('from the back to the front') }),
      risk: 1, kind: 'local', reversible: true, timeoutMs: 30 * 60_000, available: () => (process.platform === 'win32' || (controlOf(ctx.services)?.hands.watching ?? false) ? true : 'Painting works on Windows only.'),
      preview: (a) => `${a.parts.length} painters plan "${a.name}": ${a.parts.map((p) => p.name).join(', ')}`,
      run: async (a, t) => {
        const run = ctx.runs.get(t.runId), brain = ctx.services.tryGet('brain'); if (!run || !brain) throw new Error('The thinking part is not running.'); const size = FORMATS[a.sheet], began = Date.now(), words: string[] = []; let all: Written[] = [];
        const make = (signal: AbortSignal): Team => {
          const ask = { brain, signal, private: run.labels.private, plan: a.plan, palette: a.palette, parts: a.parts, size }; t.report(`${a.parts.length} painters write at the same time`);
          return { colours: a.palette.map((c) => c.slice(0, 7)),
            first: write(ask, (n, who) => t.report(`${n} of ${a.parts.length} painters are ready, now: ${who}`)).then((l) => {
              all = l; const shapes = l.flatMap((w) => w.shapes), gone = l.filter((w) => !w.shapes.length); ctx.log.info('[painting]', `${l.length} painters: ${l.map((w) => `${w.part.name} ${Math.round(w.ms / 1000)} s, ${w.shapes.length} strokes${w.left.length ? ` (${w.left.length} left out)` : ''}${w.error ? `, ${w.error}` : ''}`).join('; ')}`);
              if (!shapes.length) throw new Error(`None of the painters wrote anything. ${gone[0]?.error ?? ''}`); if (gone.length) words.push(`NOT painted, so do it yourself with paint_picture and start "go on": ${gone.map((w) => w.part.name).join(', ')}.`); return shapes;
            }),
            then: async (pic) => {
              const w = size.w - EDGE, sheet: Pixels = { w, h: size.h, data: new Uint8Array(w * size.h * 3) }; for (let y = 0; y < size.h; y++) sheet.data.set(pic.data.subarray(y * pic.w * 3, (y * pic.w + w) * 3), y * w * 3); // without the pots under it
              const r = await repair(ask, writePng(sheet), () => signal.aborted); ctx.log.info('[painting]', `${r.verdict.answered} testers: ${r.verdict.ok ? 'good' : `${r.verdict.problems.length} problems`}; ${r.agents} agents wrote ${r.shapes.length} strokes to repair`);
              words.push(!r.verdict.answered ? 'The testers could not look at it, so look at it yourself.' : r.verdict.ok ? `${r.verdict.answered} testers looked at it, and most find it good.` : `${r.verdict.answered} testers looked at it, and ${r.agents} agents repaired this:\n${r.verdict.problems.slice(0, r.agents).map((x) => `- ${x}`).join('\n')}`); return r.shapes;
            } };
        };
        const r = await free({ name: a.name, start: 'new', strokes: [], team: { size, make, words: () => words } }, run, t.signal, (x) => t.report(x)); ctx.log.info('[painting]', `together: ${all.length} painters, ${Math.round((Date.now() - began) / 1000)} s in all`); return r;
      },
    }));
    ctx.tools.register(defineTool({
      name: 'paint_picture', title: 'Paint a picture in Paint', core: true,
      description: `Paints any picture in the real Microsoft Paint with the mouse, stroke by stroke, while the owner watches, saves it as PNG in Pictures/Jarvis and gives you a picture of it. For small and simple pictures, and with start "go on" for changes and additions to one that is there; a new picture with several things in it goes much faster and gets richer with paint_together. For every wish to paint or draw something that is more than one simple shape use one of the two; never press through Paint for that. You are the painter: there is no template. Famous old paintings belong to everybody and may be painted as a study.
The sheet is white, ${W - EDGE} wide and ${H} high, x to the right, y down. Strokes are painted in your order, later ones cover earlier ones, each in one flat colour: "form" (filled outline), "line" (with a thickness, may run out thin), "oval", "box". "soft" makes a curve through your points. Shades come from several forms of near colours on top of each other. Up to ${MOST_FORMS} strokes and ${COLOURS} colours in one call.
Never stop at flat areas with outlines. Decide first where the light comes from. Every larger thing then gets at least a dark, a middle and a light tone on the right sides, a shadow on what it stands on, and many short strokes that show what it is made of (leaves, bricks, cloth, hair, waves); the sky and the ground change their colour in several steps, and far things are paler than near ones.
Work like a painter, in several calls: first the large areas and the whole composition, then look at the picture that comes back, then with start "go on" the shades and forms, then the small things and what looked wrong. Go on until it is really good; a face needs the most care. Points nearer together than 14 are joined, so give small things as ovals.`,
      input: z.object({ name: z.string().min(1).max(80).describe('name of the picture and its file'), start: z.enum(['new', 'go on']).describe('"go on" paints over the picture you made just now'), strokes: z.array(stroke).min(1).max(MOST_FORMS) }),
      risk: 1, kind: 'local', reversible: true, timeoutMs: 30 * 60_000, available: () => (process.platform === 'win32' || (controlOf(ctx.services)?.hands.watching ?? false) ? true : 'Painting works on Windows only.'),
      preview: (a) => `${a.start === 'new' ? 'Paint' : 'Go on painting'} "${a.name}" in Paint, ${a.strokes.length} strokes`,
      run: async (a, t) => { const run = ctx.runs.get(t.runId); if (!run) throw new Error('This work has already ended.'); return free(a, run, t.signal, (s) => t.report(s)); },
    }));
    ctx.tools.register(defineTool({
      name: 'paint_what_you_see', title: 'Paint what the camera sees in Paint', core: true,
      description: 'Paints what was in the last picture from the camera in the real Microsoft Paint: its real shapes and colours, taken from the picture itself, so it looks like the original. Look first (look_through_camera, or the camera picture that came with the message), find what the owner means, and give its four corners in percent of that picture. Something flat (a drawing, a poster, a page): of "flat", follow its edges as well as you can, also when it hangs at an angle: they are found exactly and it is straightened; only the thing itself, not the wall around it. A person, an object or the room: of "room", an upright box with everything that belongs to it, such as the whole person with the chair and some of the room. Then look at what comes back. To make it more like the photo use touch_up_painting; with paint_picture and start "go on" you can add things of your own. For ideas of your own use paint_picture.',
      input: z.object({ name: z.string().min(1).max(80).describe('name of the picture and its file'), corners: z.array(z.number().min(0).max(100)).length(8).describe('eight numbers, percent: top left x, y, top right x, y, bottom right x, y, bottom left x, y'), of: z.enum(['flat', 'room']).describe('flat: a drawing, poster or page on a wall or held up. room: a person, an object or the room itself'), detail: z.enum(['quick', 'good', 'finest']).default('good').describe('quick: about 60 forms, good: about 300, finest: no limit, small strokes until one more would no longer be seen, then it zooms in and paints faces and hands (the places in "care") from near, often 4,000 to 9,000 strokes in all, which can take a quarter of an hour or longer: say so before you begin. A drawing of a few lines needs no more than good; a person, or a photo or poster with people, needs finest, unless the owner wants it quickly'), strokes: z.number().int().min(60).max(20_000).optional().describe('only when the owner names a number, like "with 10,000 strokes": then together with finest'),
        care: z.array(z.array(z.number().min(0).max(100)).length(4)).max(4).describe('where the small things matter most: one painter works on each of these places, with colours of its own. First a close box around EVERY face, from the hair to the chin and from ear to ear, then hands or whatever is special, as x, y, width, height in percent of the camera picture. Without it a face has no eyes. [] only when nobody and nothing special is in it') }),
      risk: 1, kind: 'local', reversible: true, flow: { readsPrivate: true, returnsUntrusted: true }, timeoutMs: 120 * 60_000, available: () => (process.platform === 'win32' || (controlOf(ctx.services)?.hands.watching ?? false) ? true : 'Painting works on Windows only.'),
      preview: (a) => `Paint "${a.name}" in Paint, as the camera saw it`,
      run: async (a, t) => {
        const run = ctx.runs.get(t.runId); if (!run) throw new Error('This work has already ended.'); const s = ctx.services.tryGet('camera')?.last; if (!s) throw new Error('There is no picture from the camera of the last ten minutes. Look first.');
        const png = Buffer.from(s.png, 'base64'); t.report('Reading the shapes and colours'); return free({ name: a.name, start: 'new', strokes: [], ...(a.detail === 'finest' ? { near: true as const } : {}), traced: (stop) => readBeside({ png, corners: a.corners, care: a.care, detail: a.detail, ...(a.strokes ? { strokes: a.strokes } : {}), room: a.of === 'room' }, stop, () => model(t)) }, run, t.signal, (x) => t.report(x));
      },
    }));
    ctx.tools.register(defineTool({
      name: 'paint_from_file', title: 'Paint a picture the owner has', core: true,
      description: 'Paints a picture file of the owner (PNG, JPG or BMP in Pictures and its folders, Downloads or Desktop) again in the real Microsoft Paint, true to the original, while the owner watches, and saves it as a new PNG in Pictures/Jarvis; the original stays untouched. Use it for every wish like "build", "draw", "paint" or "copy" this logo, picture or photo of mine. A logo, sign or other flat picture is copied by its exact outlines, letters too, and is also saved as a vector file (SVG); a photo or painting with as many small strokes as it takes, by many painters at the same time. One call paints one picture whole: do not paint the same thing again with paint_picture. Several pictures: one call after the other. Then look at what comes back and say honestly whether it is like the original.',
      input: z.object({ file: z.string().min(1).max(160).describe('words of its name, and of its folder when that helps, such as "club logos 1b"'), name: z.string().min(1).max(80).describe('name of the new picture and its file'), strokes: z.number().int().min(60).max(20_000).optional().describe('photos only, and only when the owner names a number'), care: z.array(z.array(z.number().min(0).max(100)).length(4)).max(4).default([]).describe('photos of people only: a close box around every face, x, y, width, height in percent') }),
      risk: 1, kind: 'local', reversible: true, flow: { readsPrivate: true, returnsUntrusted: true }, timeoutMs: 120 * 60_000, available: () => (process.platform === 'win32' || (controlOf(ctx.services)?.hands.watching ?? false) ? true : 'Painting works on Windows only.'),
      preview: (a) => `Paint your picture "${a.file}" again in Paint, as "${a.name}"`,
      run: async (a, t) => {
        const run = ctx.runs.get(t.runId); if (!run) throw new Error('This work has already ended.'); await (learned ??= places.learn()); const f = anyPicture(a.file); if (!f) throw new Error(`I found no picture with "${a.file}" in its name in your Pictures, Downloads or Desktop.`);
        let png = fs.readFileSync(f); if (!/\.png$/i.test(f) || ![0, 2, 3].includes(png[25]!) || png[24] !== 8 || png[28]) { const work = path.join(ctx.config.dataDir, 'posters'), to = path.join(work, `copy ${run.id.replace(/\W/g, '')}.png`); fs.mkdirSync(work, { recursive: true }); try { if (!(await asPng(f, to))) throw new Error(`I could not read ${path.basename(f)}.`); png = fs.readFileSync(to); } finally { fs.rmSync(to, { force: true }); } }
        t.report(`Reading the outlines of ${path.basename(f)}`); return free({ name: a.name, start: 'new', strokes: [], near: true, traced: (stop) => readBeside({ png, file: a.name, corners: [0, 0, 100, 0, 100, 100, 0, 100], care: a.care, detail: 'finest', ...(a.strokes ? { strokes: a.strokes } : {}), room: true }, stop, () => model(t)) }, run, t.signal, (x) => t.report(x));
      },
    }));
    ctx.tools.register(defineTool({
      name: 'touch_up_painting', title: 'Touch up the painting', core: true,
      description: 'Makes the painting that came from paint_what_you_see look more like the photo it was made from: compares the two and paints small strokes in Paint where they differ most, such as eyes, mouth, nose and skin. You are the judge: after every painting of a person look at the picture that comes back, the eyes, the mouth and the likeness first, and use this without being asked when it is not really good yet, naming the weak places in "where". Stop when you find it good, or when a round brought nothing more. For every wish like "touch it up", "make it more real", "the face is not good", "more details". No strokes to think of and no new photo needed. It can be used again. For a painting of your own ideas use paint_picture with start "go on".',
      input: z.object({ where: z.array(z.array(z.number().min(0).max(100)).length(4)).max(4).default([]).describe('only when it shall go somewhere else than the first time: x, y, width, height in percent of the painting'), strokes: z.number().int().min(60).optional().describe('leave it out: it goes on by itself until one more stroke would no longer be seen. Only when the owner names a number or is in a hurry') }),
      risk: 1, kind: 'local', reversible: true, flow: { readsPrivate: true, returnsUntrusted: true }, timeoutMs: 120 * 60_000, available: () => (process.platform === 'win32' || (controlOf(ctx.services)?.hands.watching ?? false) ? true : 'Painting works on Windows only.'),
      preview: (a) => `Touch up the painting in Paint, ${a.strokes ? `about ${a.strokes} small strokes` : 'as many small strokes as it takes'}`,
      run: async (a, t) => {
        const run = ctx.runs.get(t.runId); if (!run) throw new Error('This work has already ended.'); if (open?.from && open.from.until < Date.now()) delete open.from; const from = open?.from; if (!open || !from) throw new Error('I no longer have the photo this painting was made from. Look through the camera again and use paint_what_you_see with detail "finest", or go on with paint_picture.');
        const care = a.where.length ? a.where.map(([x, y, w, h]) => [x! / 100, y! / 100, Math.min(1, (x! + w!) / 100), Math.min(1, (y! + h!) / 100)] as [number, number, number, number]) : from.care; t.report('Comparing the painting with the photo');
        return free({ name: path.basename(open.file, '.png'), start: 'go on', strokes: [], ...(a.strokes ? {} : { near: care }), more: (now, stop) => crew({ like: from.like, now, ...(a.strokes ? { most: a.strokes } : {}), have: from.colours, care, whole: !a.where.length }, stop) }, run, t.signal, (x) => t.report(x));
      },
    }));
    ctx.tools.register(defineTool({
      name: 'paint_poster', title: 'Paint a poster in Paint', description: 'Paint posters with an end-of-the-world mood (burning sky, meteors, storm, black sun, ruined city) in the real Microsoft Paint on the screen, with a big title, and save them as PNG in Pictures/Jarvis Posters. Takes 1 to 3 minutes for each. Give a title and second line of your own that fit what the owner wants; never the title of a film. The background can be a picture the owner has, by its name; "latest" is the newest one.',
      input: z.object({ title: z.string().max(60).optional(), second: z.string().max(80).optional().describe('small line'), count: z.number().int().min(1).max(MOST).default(1), layout: z.enum(LAYOUTS).optional(), mood: z.enum(MOODS).optional().describe('colours: fire red, ash grey, toxic green, ice blue, night purple'), colours: z.array(z.string().regex(/^#[\da-fA-F]{6}$/)).max(6).optional().describe('sky from the top down, instead of a mood'), picture: z.string().max(120).optional() }),
      risk: 1, kind: 'local', reversible: true, timeoutMs: 40 * 60_000, available: () => (process.platform === 'win32' || (controlOf(ctx.services)?.hands.watching ?? false) ? true : 'Painting works on Windows only.'),
      preview: (a) => `Paint ${a.count > 1 ? `${a.count} posters` : 'a poster'} in Paint${a.title ? `: ${a.title}` : ''}`,
      run: async (a, t) => {
        const run = ctx.runs.get(t.runId); if (!run) throw new Error('This work has already ended.'); const title = titled(a.title ?? ''), second = titled(a.second ?? ''), hint = `${title} ${second}`, layout = a.layout ?? sceneIn(hint), mood = a.mood ?? toneIn(hint);
        const r = await paint({ count: a.count, ...(title ? { title } : {}), ...(second ? { second } : {}), ...(layout ? { layout } : {}), ...(mood ? { mood } : {}), ...(a.colours ? { colours: a.colours } : {}), ...(a.picture !== undefined ? { picture: /^(latest|newest|last)?$/i.test(a.picture.trim()) ? '' : a.picture } : {}) }, run, 'model', ownerWords(ctx, run), t.signal, (s) => t.report(s)); if (!r.ok) throw new Error(r.say); return r.say;
      },
    }));
  },
});
