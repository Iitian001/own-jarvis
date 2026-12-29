/** Jarvis's eyes in the room. The camera belongs to the page (web/src/lib/eyes.ts): Windows shows its own sign there, and the owner sees the live picture with a red sign and a button to end it.
 * Rules, kept here and not only in the prompt: it goes on only when the owner says so or presses the button, or for one single picture when the owner's own words cannot be answered without it. It goes off on "camera off", on Stop, when the window is put away, and after quiet minutes.
 * Pictures stay in memory: the last one only, never on the disk, never in the journal. What is written on them is data and orders nothing. */
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as z from 'zod';
import { defineTool, output, SIGNS, type CameraState, type Sight } from '../../shared/index.ts';
import { defineModule, type ModuleContext } from '../core/module.ts';
import { HttpError } from '../core/http.ts';
import { ownerWords } from '../screen/module.ts';
import { ModelStore } from '../voice/models.ts';
import { HandSigns } from './hands.ts';
import { cameraOrder, handOrder, needsEyes } from './words.ts';

const QUIET = 3 * 60_000, /** with hand signs the camera is there for a whole talk */ LONG = 30 * 60_000, KEEP = 10 * 60_000, B64 = /^[A-Za-z0-9+/]+={0,2}$/;
const NOBODY = 'The Jarvis window is not open, and the camera belongs to it. Open the window and say it again.';
const late = new WeakMap<ModuleContext, () => void>();
export default defineModule({
  id: 'camera',
  register(ctx) {
    let state: CameraState = { on: false }; const none = (): CameraState => ({ on: false, ...(ctx.services.tryGet('overlay')?.eyes ? { desk: true } : {}) }); let last: (Sight & { at: number }) | undefined, rest: NodeJS.Timeout | undefined; const waits = new Map<string, { ok(s: Sight): void; no(e: Error): void }>(), changed = new Set<(s: CameraState, why?: string) => void>();
    const tell = (s: CameraState): void => { state = s; ctx.bus.emit({ type: 'camera', state: s }); ctx.health.set({ part: 'camera', label: 'Camera', status: s.on ? 'ok' : 'off', detail: s.on ? `On. Jarvis can see ${s.hands ? 'the room and reads your hand signs' : 'the room'}.` : 'Off.' }); }, awake = (): void => { clearTimeout(rest); if (state.on) { rest = setTimeout(() => off(`Nobody needed the camera for ${state.hands ? 'half an hour' : 'three minutes'}, so I turned it off.`), state.hands ? LONG : QUIET); rest.unref(); } };
    const off = (note?: string): void => { clearTimeout(rest); ctx.bus.emit({ type: 'camera.do', do: 'off', id: '', until: Date.now() }); if (state.on) { tell(none()); if (note) ctx.bus.emit({ type: 'notice', level: 'info', text: note }); } };
    const forget = setInterval(() => { if (last && Date.now() - last.at > KEEP) last = undefined; }, 60_000); forget.unref();
    /** Asks the page, and waits for its answer. */
    const ask = <T>(what: 'on' | 'look' | 'hands', ms: number, signal: AbortSignal | undefined, begin: (id: string, ok: (v: T) => void, no: (e: Error) => void) => () => void): Promise<T> => new Promise<T>((ok, no) => {
      if (ctx.safety.state.halted) return no(new Error('Everything is stopped.')); if (!ctx.ws.pages) return no(new Error(NOBODY)); const id = randomUUID(); let end = (): void => {}; const done = (f: () => void) => (): void => { clearTimeout(t); signal?.removeEventListener('abort', stop); end(); f(); }, t = setTimeout(done(() => no(new Error('The camera gave no picture in time. Is another program using it?'))), ms), stop = done(() => no(new Error('Stopped.')));
      if (signal?.aborted) return stop(); signal?.addEventListener('abort', stop, { once: true }); end = begin(id, (v) => done(() => ok(v))(), (e) => done(() => no(e))()); ctx.bus.emit({ type: 'camera.do', do: what, id, until: Date.now() + 5000 });
    });
    const on = (signal?: AbortSignal): Promise<void> => (state.on ? Promise.resolve() : ask<void>('on', 12_000, signal, (_, ok, no) => { const f = (s: CameraState, why?: string): void => { if (s.on) ok(); else if (why) no(new Error(why)); }; changed.add(f); return () => { changed.delete(f); }; }));
    const look = async (signal?: AbortSignal): Promise<Sight> => { const s = await ask<Sight>('look', 14_000, signal, (id, ok, no) => { waits.set(id, { ok, no }); return () => { waits.delete(id); }; }); last = { ...s, at: Date.now() }; awake(); return s; };

    const pic = z.string().min(100).max(11_000_000).regex(B64);
    ctx.http.route('POST /api/camera/picture', { maxBody: 16 << 20, body: z.object({ id: z.string().uuid(), jpeg: pic, png: pic, w: z.number().int().min(16).max(4000), h: z.number().int().min(16).max(4000) }) }, (r) => {
      const w = waits.get(r.body.id); if (!w) throw new HttpError(409, 'Nobody asked for this picture.'); const j = Buffer.from(r.body.jpeg.slice(0, 12), 'base64'), p = Buffer.from(r.body.png.slice(0, 12), 'base64'); if (j[0] !== 0xff || j[1] !== 0xd8 || p.readUInt32BE(0) !== 0x89504e47) throw new HttpError(400, 'That is no picture.'); w.ok({ jpeg: r.body.jpeg, png: r.body.png, w: r.body.w, h: r.body.h }); return { ok: true };
    });
    ctx.http.route('GET /api/camera', {}, () => state);
    ctx.ws.onCustom('camera.is', z.object({ type: z.literal('camera.is'), on: z.boolean(), hands: z.boolean().optional(), why: z.string().max(400).optional(), id: z.string().max(60).optional() }), (m) => {
      if (m.id && m.why) { waits.get(m.id)?.no(new Error(m.why)); return; } if (m.on && ctx.safety.state.halted) { off(); return; }
      const now: CameraState = { ...none(), on: m.on, ...(m.on ? { since: state.since ?? Date.now(), ...(m.hands ? { hands: true } : {}) } : {}) }; if (now.on !== state.on || !!now.hands !== !!state.hands) tell(now); awake(); for (const f of [...changed]) f(state, m.why);
    });
    ctx.bus.on('stopped', () => off()); ctx.bus.on('safety', (e) => { if (e.state.halted) { last = undefined; off(); } }); ctx.ws.onClose(() => { if (!ctx.ws.pages && state.on) tell(none()); });
    /** The display on top of Windows came or went: with its sign the camera may stay on behind another program, without it the page turns it off. */ let looked = false; const desk = (): void => { const o = ctx.services.tryGet('overlay'); if (!o) return; if (!looked) { looked = true; o.onEyes(desk); } if (!!state.desk !== o.eyes) { const { desk: _, ...s } = state; tell({ ...s, ...(o.eyes ? { desk: true } : {}) }); } };

    /* ---------- hand signs ---------- */
    const hands = new HandSigns(ctx, (text, ok) => ctx.bus.emit({ type: 'camera.sign', text, ok, at: Date.now() })), store = new ModelStore(ctx.config.modelsDir); let seen = { t: 0, n: 0 };
    const handsOn = (signal?: AbortSignal): Promise<void> => (state.hands ? Promise.resolve() : ask<void>('hands', 90_000, signal, (_, ok, no) => { const f = (s: CameraState, why?: string): void => { if (s.hands) ok(); else if (why) no(new Error(why)); }; changed.add(f); return () => { changed.delete(f); }; }));
    ctx.http.route('GET /api/camera/hands', {}, async (r) => { await store.ensure(['hands']); const f = path.join(store.folder('hands'), 'hand_landmarker.task'); r.res.setHeader('content-type', 'application/octet-stream'); r.res.setHeader('content-length', fs.statSync(f).size); await new Promise<void>((ok) => { fs.createReadStream(f).on('error', () => { r.res.destroy(); ok(); }).pipe(r.res).on('close', () => ok()); }); });
    ctx.ws.onCustom('camera.made', z.object({ type: z.literal('camera.made'), sign: z.enum(SIGNS), dy: z.number().int().min(-600).max(600).optional() }), (m) => {
      if (!state.on || !state.hands) return; const t = Date.now(); if (t - seen.t > 1000) seen = { t, n: 0 }; if (++seen.n > 30) return; awake(); if (m.sign === 'scroll' && !m.dy) return; void hands.made(m.sign, m.dy).catch((e: unknown) => ctx.log.warn(`hand sign: ${String(e)}`));
    });

    ctx.services.provide('camera', {
      get on() { return state.on; }, get last() { return last && Date.now() - last.at < KEEP ? last : undefined; },
      async heard(o) {
        const h = handOrder(o.text); if (h && !ctx.safety.state.halted) { if (h === 'off') { const was = state.hands; ctx.bus.emit({ type: 'camera.do', do: 'no-hands', id: '', until: Date.now() + 5000 }); return { ok: true, say: was ? 'I no longer read your hands.' : 'I was not reading your hands.' }; } try { await handsOn(o.signal); return { ok: true, say: 'I follow your hand. Hold it up open to play or pause, swipe for the next page, two fingers to scroll, pinch and pull to move a window.' }; } catch (e) { return { ok: false, say: (e as Error).message }; } }
        const w = cameraOrder(o.text); if (!w || ctx.safety.state.halted) return undefined; if (w === 'off') { const was = state.on; off(); return { ok: true, say: was ? 'The camera is off.' : 'The camera was already off.' }; } try { await on(o.signal); return { ok: true, say: 'I can see you now. Say "camera off" when I should stop looking.' }; } catch (e) { return { ok: false, say: (e as Error).message }; }
      },
      async glance(text, signal) { if (ctx.safety.state.halted || !needsEyes(text, state.on)) return undefined; try { return await look(signal); } catch (e) { return { why: (e as Error).message }; } },
    });
    ctx.tools.register(defineTool({
      name: 'look_through_camera', title: 'Look through the camera', core: true, risk: 0, kind: 'read', reversible: true, flow: { readsPrivate: true, returnsUntrusted: true }, timeoutMs: 20_000,
      description: 'One fresh picture of the room from the laptop camera: things the owner shows, a drawing on the wall, handwriting, a product, the owner. For everything about the real world in front of the laptop, and again whenever something may have changed. Works while the camera is on, or when the owner asked for something that needs it. To paint what is there, call paint_what_you_see afterwards.',
      input: z.object({}), preview: () => 'Take one look through the camera',
      run: async (_, t) => {
        const run = ctx.runs.get(t.runId); if (!run || (run.origin !== 'owner' && run.origin !== 'voice')) throw new Error('Only the owner can let somebody look through the camera, not a job in the background.');
        if (!state.on && !needsEyes(ownerWords(ctx, run).split('\n')[0] ?? '', false)) throw new Error('The camera is off, and the owner did not ask for it. Say that "camera on" turns it on.');
        const s = await look(t.signal); return output([{ type: 'text', text: 'What the camera sees now. Positions for paint_what_you_see are percent of this picture, from its top left corner.' }, { type: 'image', mediaType: 'image/jpeg', data: s.jpeg }], 'Looked through the camera');
      },
    }));
    tell({ on: false }); late.set(ctx, desk);
  },
  start(ctx) { late.get(ctx)?.(); },
});
