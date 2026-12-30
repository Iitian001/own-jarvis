/** Downloads: pictures and videos from free sources, or from one address the owner names. Works by a sentence without a model, and as a tool. */
import fs from 'node:fs';
import type { LookupFunction } from 'node:net';
import path from 'node:path';
import * as z from 'zod';
import { defineTool } from '../../shared/index.ts';
import { kv } from '../core/db.ts';
import { defineModule } from '../core/module.ts';
import { safeGet } from '../tools/net.ts';
import { laptop } from '../tools/os/os.ts';
import { Places } from '../tools/places.ts';
import { shareTools } from '../tools/shared.ts';
import { pageWords } from '../fastlane/page-words.ts';
import { looksSecret } from '../tools/web.ts';
import { credit, get, type Got } from './get.ts';
import { fileName, mb, save, sniff, sweep, type Saved } from './save.ts';
import { isPicture, pictureOn } from './onpage.ts';
import { plain, type Item, type Kind, type look } from './sources.ts';
import { THEMES, wallWish } from './wall.ts';
import { closedSay, closedSite, DOOM, FILM, hear, MOST, type Want } from './words.ts';

const count = (n: number, w: string): string => `${n} ${w}${n === 1 ? '' : 's'}`, both = (p: number, v: number): string => [p && count(p, 'picture'), v && count(v, 'video')].filter(Boolean).join(' and ');
const NOTES = 'Sources.txt';
/** What tests put in the place of the internet. */
export type Fake = { look?: typeof look; lookup?: LookupFunction; seed?: number };

export const mediaModule = (fake: Fake = {}) => defineModule({
  id: 'media',
  register(ctx) {
    let own: Places | undefined; const places = (): Places => { try { return shareTools.get(ctx).places; } catch { return (own ??= new Places(ctx)); } };
    /** Pictures/Jarvis and Videos/Jarvis, or Jarvis's own folder when the owner closed those two. */
    const dir = (k: Kind): string => { const p = places(), name = k === 'video' ? 'Videos' : 'Pictures'; try { return p.allow(path.join(p.expand(name), 'Jarvis')); } catch { return p.allow(path.join(p.own, name)); } };
    const short = (d: string): string => d.split(/[\\/]/).slice(-2).join(path.sep);
    /** The newest download of each chat, for "open them" and "2 more". `fresh`: nothing else was talked about since. */
    const last = new Map<string, { files: string[]; want?: Want; at: number; fresh: boolean; /** how many messages of the owner had come by then */ turn: number }>(), turns = new Map<string, number>(), recent = (id: string) => { const l = last.get(id); return l && Date.now() - l.at < 3_600_000 ? l : undefined; };
    // Another part may answer a sentence before the downloads hear it, so the owner's messages are counted where they come in.
    ctx.onStop(ctx.bus.on('chat.message', (e) => { const m = e.message; if (m.role !== 'user' || m.origin !== 'owner') return; if (turns.size > 200 && !turns.has(m.conversationId)) turns.delete(turns.keys().next().value!); turns.set(m.conversationId, (turns.get(m.conversationId) ?? 0) + 1); }));
    const partly = new Map<string, string[]>(); // run -> what was finished before a stop
    const write = (g: Saved & { item?: Item }): void => { try { fs.appendFileSync(path.join(path.dirname(g.path), NOTES), credit(g)); } catch (e) { ctx.log.warn('sources', e); } };
    const had = (): Set<string> => { const s = new Set<string>(); for (const k of ['picture', 'video'] as const) try { for (const m of fs.readFileSync(path.join(dir(k), NOTES), 'utf8').matchAll(/^ {2}From: .*?(https:\/\/\S+)\s*$/gm)) s.add(m[1]!); } catch { /* none yet */ } return s; };
    const keepChat = (id: string | undefined, files: string[], want?: Want): void => { if (!id || !files.length) return; if (last.size > 200) last.delete(last.keys().next().value!); last.set(id, { files, want, at: Date.now(), fresh: true, turn: turns.get(id) ?? 0 }); };
    const say = (l: Saved[]): string => (['picture', 'video'] as const).flatMap((k) => { const f = l.filter((x) => x.kind === k); return f.length ? [`${short(path.dirname(f[0]!.path))}: ${f.map((x) => path.basename(x.path)).join(', ')}.`] : []; }).join('\n');

    /** Undo: only what is still as it was saved goes to the bin. */
    const bin = async (f: { path: string; bytes: number }[]): Promise<void> => {
      const l = f.filter((x) => { try { return fs.statSync(places().allow(x.path)).size === x.bytes; } catch { return false; } }).map((x) => x.path); if (!l.length) throw new Error('The files are not there any more, or they were changed.');
      const { default: trash } = await import('trash'); await trash(l, { glob: false });
    };
    ctx.tools.register(defineTool({
      name: 'download_media', title: 'Download pictures and videos', core: true, risk: 1, kind: 'write', reversible: true, timeoutMs: 12 * 60_000,
      // persists: files stay on the laptop. So once outside text is in a chat, the owner is asked first.
      flow: { egress: true, persists: true }, target: (a) => (a.url ? { url: a.url } : {}),
      description: `Download free pictures and videos from the internet into Pictures/Jarvis and Videos/Jarvis. Give "about" (2 to 4 plain English words for what is to be seen, such as "burning sky"; "doomsday" is a mood it knows) and how many: at most ${MOST.pictures} pictures and ${MOST.videos} videos. It takes openly licensed ones and writes author and licence into ${NOTES}. Or give "url", the direct address of one picture or video. Nothing from films, YouTube or streaming sites. Afterwards open_file opens them.`,
      input: z.object({ about: z.string().trim().min(2).max(120).optional(), pictures: z.number().int().min(0).max(MOST.pictures).default(0), videos: z.number().int().min(0).max(MOST.videos).default(0), shape: z.enum(['wide', 'tall']).optional(), url: z.string().max(3000).optional(), without: z.array(z.enum(['NASA', 'Wikimedia Commons'])).max(2).optional().describe('libraries the owner does not want') }).refine((a) => !!a.url !== !!a.about, 'Give either "about" or "url".').refine((a) => a.url || a.pictures + a.videos > 0, 'Say how many pictures or videos.'),
      preview: (a) => (a.url ? `Download ${a.url}` : `Download ${both(a.pictures, a.videos)}: ${a.about}`),
      run: async (a, c) => {
        const mine: Got[] = [], done: string[] = []; partly.set(c.runId, done); setTimeout(() => partly.delete(c.runId), 3_600_000).unref(); const finish = (l: Saved[], want?: Want): void => { c.undoable({ files: l.map((x) => ({ path: x.path, bytes: x.bytes })) }); keepChat(c.conversationId, l.map((x) => x.path), want); };
        if (a.url) {
          const u = new URL(a.url), no = closedSite(u.hostname); if (no) throw new Error(closedSay(no)); let name = ''; try { name = decodeURIComponent(u.pathname.split('/').filter(Boolean).at(-1) ?? ''); } catch { /* a strange name */ }
          const s = await save(u.href, { name: fileName(name.replace(/\.\w{2,5}$/, '')), dir, signal: c.signal, lookup: fake.lookup, tick: (n, of) => c.report(`${mb(n)}${of ? ` of ${mb(of)}` : ''}`) }); done.push(s.path); write({ ...s, url: looksSecret(u) ? `${u.origin} (the full address holds a key, so it is not written here)` : u.href }); finish([s]);
          return `Saved 1 ${s.kind}, ${mb(s.bytes)}.\n${say([s])}\nI do not know its licence, so keep it for yourself.`;
        }
        const want: Want = { about: a.about!, pictures: a.pictures, videos: a.videos, ...(a.shape ? { shape: a.shape } : {}), ...(a.without?.length ? { without: a.without } : {}) }; for (const k of ['picture', 'video'] as const) if (want[`${k}s`]) await sweep(dir(k));
        const r = await get(want, { signal: c.signal, dir, had: had(), report: (s) => c.report(s), note: (n, why) => ctx.log.warn('media', `${n}: ${why}`), lookup: fake.lookup, look: fake.look, seed: fake.seed, saved: (g) => { mine.push(g); done.push(g.path); write(g); void show(g, c.runId, c.conversationId); } });
        if (!r.got.length) throw new Error(`I found nothing good and free for "${a.about}". Try other words, for example what is to be seen in it.`);
        const p = r.got.filter((x) => x.kind === 'picture').length, v = r.got.length - p, less = p < a.pictures || v < a.videos; finish(r.got, want);
        return `Saved ${both(p, v)}, ${mb(r.got.reduce((n, x) => n + x.bytes, 0))}.${less ? ` You asked for ${both(a.pictures, a.videos)}; ${r.why.length ? 'the others did not arrive. Try again in ten minutes.' : 'I found no more that fit and are free.'}` : ''}${FILM.test(a.about!.toLowerCase()) && DOOM.test(a.about!.toLowerCase()) ? ' Nothing from a film: free pictures with that mood.' : ''}\n${say(r.got)}\nWho made them and the licences: ${NOTES} in the same folder.`;
      },
      undo: async (d) => bin((d as { files: { path: string; bytes: number }[] }).files),
    }));
    ctx.tools.register(defineTool({
      name: 'download_page_picture', title: 'Download a picture from a page', risk: 1, kind: 'write', reversible: true, timeoutMs: 270_000, flow: { egress: true, persists: true }, target: (a) => ({ url: a.page }),
      description: 'Save one picture of a public web page into Pictures/Jarvis. Give the address of the page and the name of the picture as the screen shows it (its text for people who cannot see it).',
      input: z.object({ page: z.string().max(3000), picture: z.string().trim().min(1).max(300), nth: z.number().int().min(0).max(50).default(0), name: z.string().trim().min(1).max(80).optional() }),
      // "Download this picture and call it lake": the whole sentence is about this one picture, with this name.
      said: (a, text) => { const w = pageWords(text), u = new URL(a.page); return w?.act === 'save' && !looksSecret(u) && !closedSite(u.hostname) && (w.as ?? '').toLowerCase() === (a.name ?? '').toLowerCase(); },
      preview: (a) => `Save the picture "${plain(a.picture, 120)}"${a.name ? ` as "${fileName(a.name)}"` : ''}\nfrom ${looksSecret(new URL(a.page)) ? new URL(a.page).origin : a.page}`,
      run: async (a, c) => {
        const u = new URL(a.page), no = closedSite(u.hostname); if (no) throw new Error(closedSay(no)); if (looksSecret(u)) throw new Error('The address of this page holds a key, so I do not open it a second time.');
        const alone = isPicture(u.href); let at: string | undefined = alone ? u.href : undefined, from = u.origin; // the browser shows nothing but the picture itself
        if (!at) { const g = await safeGet(u.href, { signal: c.signal, lookup: fake.lookup, max: 8_000_000 }); if (g.status !== 200) throw new Error('This page does not give its pictures to me. Use its own download button, or right click on the picture.'); at = pictureOn(g.body.toString('utf8'), g.url, a.picture, a.nth); from = g.url; }
        if (!at) throw new Error('I cannot find the file of this picture. Use the download button of the page, or right click on the picture.');
        const s = await save(at, { kind: 'picture', name: fileName(a.name ?? (alone ? path.posix.basename(u.pathname).replace(/\.\w+$/, '') : a.picture)), dir, signal: c.signal, lookup: fake.lookup, headers: { referer: from } }); write({ ...s, url: `${at} (on ${u.href})` }); c.undoable({ files: [{ path: s.path, bytes: s.bytes }] }); keepChat(c.conversationId, [s.path]);
        return `Saved as ${path.basename(s.path)}, ${mb(s.bytes)}.`;
      },
      undo: async (d) => bin((d as { files: { path: string; bytes: number }[] }).files),
    }));
    /** The one before the last change is kept over a restart, for "change it back". */
    const WAS = 'wallpaper.before', wallpaper = async (file: string): Promise<string> => { const f = places().allow(file), head = Buffer.alloc(64); if (!fs.existsSync(f)) throw new Error('The picture is not there any more.'); const h = fs.openSync(f, 'r'); try { fs.readSync(h, head); } finally { fs.closeSync(h); } const t = sniff(head); if (t?.kind !== 'picture' || !/^\.?(?:jpe?g|png)$/i.test(t.ext)) throw new Error('Only a JPG or PNG picture can be the wallpaper.'); const r = await laptop().wallpaper(f); if (path.resolve(r.path).toLowerCase() !== path.resolve(f).toLowerCase()) throw new Error('The desktop did not take this picture.'); kv.set(ctx.db, WAS, r.before); return r.before; };
    ctx.tools.register(defineTool({
      name: 'set_wallpaper', title: 'Change the wallpaper', risk: 1, kind: 'write', reversible: true, timeoutMs: 4 * 60_000, flow: { egress: true, persists: true }, available: () => laptop().can('wallpaper'),
      description: 'Change the picture behind the desktop of the laptop. Give "path" (a JPG or PNG on the laptop), or "about" (2 to 4 plain words, such as "mountain lake") and a free wide picture of it is downloaded and set. "it" takes the picture that was downloaded last in this chat, "back" the wallpaper from before.',
      input: z.object({ path: z.string().min(1).max(1000).optional(), about: z.string().trim().max(120).optional(), it: z.boolean().optional(), back: z.boolean().optional() }),
      preview: (a) => (a.back ? 'Bring back the wallpaper from before' : a.path ? `Make ${a.path} the wallpaper` : a.it ? 'Make the last picture the wallpaper' : `Find a free picture${a.about ? ` of ${a.about}` : ''} and make it the wallpaper`),
      run: async (a, c) => {
        let file = a.path, note = '';
        if (a.back) { file = kv.get(ctx.db, WAS) || undefined; if (!file) throw new Error('I do not know which wallpaper was there before.'); }
        else if (a.it) { file = recent(c.conversationId ?? '')?.files.filter((f) => /\.(?:jpe?g|png)$/i.test(f)).at(-1); if (!file) throw new Error('Which picture? I have not downloaded one in this chat. Say for example "change my wallpaper to a mountain lake".'); }
        else if (!file) {
          const n = Number(kv.get(ctx.db, 'wallpaper.turn') ?? 0), about = a.about || THEMES[n % THEMES.length]!; if (!a.about) kv.set(ctx.db, 'wallpaper.turn', String(n + 1)); await sweep(dir('picture')); const want: Want = { about, pictures: 1, videos: 0, shape: 'wide' };
          const r = await get(want, { signal: c.signal, dir, had: had(), report: (s) => c.report(s), note: (n2, why) => ctx.log.warn('media', `${n2}: ${why}`), lookup: fake.lookup, look: fake.look, seed: fake.seed, saved: (g) => write(g) });
          if (!r.got.length) throw new Error(`I found nothing good and free for "${about}". Try other words, for example what is to be seen in it.`); file = r.got[0]!.path; keepChat(c.conversationId, [file], want); note = ` The picture is ${short(file)}, and who made it is in ${NOTES}.`;
        }
        const before = await wallpaper(file); if (before) c.undoable({ before }); return a.back ? 'Your old wallpaper is back.' : `Your wallpaper is now "${path.basename(file).replace(/\.\w+$/, '')}".${note}`;
      },
      undo: async (d) => { await wallpaper((d as { before: string }).before); },
    }));
    /** A small preview in the chat, from the small picture that the source offers. Nice to have, so nothing waits for it. */
    const show = async (g: Got, runId: string, conversationId?: string): Promise<void> => { if (!g.item.thumb || !conversationId) return; try { const r = await safeGet(g.item.thumb, { signal: AbortSignal.timeout(15_000), max: 600_000, lookup: fake.lookup, headers: { 'user-agent': 'JarvisPersonal/0.1 (personal assistant, one user)' } }), t = sniff(r.body); if (r.status !== 200 || t?.kind !== 'picture') return; const id = ctx.artifacts.save({ name: path.basename(g.path), mime: `image/${t.ext === 'jpg' ? 'jpeg' : t.ext}`, data: r.body, runId, untrusted: true }).id; ctx.bus.emit({ type: 'card', conversationId, card: { id: `media-${id}`, kind: 'image', title: path.basename(g.path), data: { artifactId: id }, source: g.item.from } }); } catch { /* no preview */ } };

    ctx.services.provide('media', {
      async heard(o) {
        if (ctx.safety.state.halted) return undefined; const h = hear(o.text), l = recent(o.conversationId); if (!h) { if (l) l.fresh = false; return undefined; } if (h.do === 'forbidden') return { ok: false, why: 'refused', say: closedSay(h.site) };
        if (h.do === 'open' ? !l || (h.what === 'files' && (!l.fresh || (turns.get(o.conversationId) ?? 0) > l.turn + 1)) : h.do === 'more' && !l?.want) return undefined; // about something else
        const run = ctx.runs.create({ origin: o.source === 'voice' ? 'voice' : 'owner', conversationId: o.conversationId, ownerText: o.text, title: o.text.slice(0, 80), signal: o.signal, maxToolCalls: 20 }); let ok = false;
        const use = async (name: string, input: object): Promise<{ ok: boolean; text: string }> => { const r = await run.exec({ callId: `media-${crypto.randomUUID()}`, name, input }); return { ok: r.ok, text: r.content.map((b) => (b.type === 'text' ? b.text : '')).join('\n').replace(/^It did not work: /, '') }; };
        const open = async (files: string[], folder: boolean): Promise<string> => { const can = laptop().can('open'); if (can !== true) return `I cannot open files here: ${can}`; const there = files.filter((f) => fs.existsSync(f)); if (!there.length) return 'The files are not there any more.'; const what = folder || there.length > 4 ? [...new Set(there.map((f) => path.dirname(f)))] : there; for (const f of what) { const r = await use('open_file', { path: f }); if (!r.ok) return r.text; } return what === there ? `Opened ${there.length === 1 ? 'it' : `all ${there.length}`}.` : `Opened ${what.map(short).join(' and ')}.`; };
        try {
          if (h.do === 'open') { const s = await open(l!.files, h.what === 'folder'); ok = s.startsWith('Opened'); l!.turn = turns.get(o.conversationId) ?? 0; return { ok, say: s }; }
          let input: object, note = ''; if (h.do === 'url') input = { url: h.url }; else { const w: Want = h.do === 'more' ? { ...l!.want!, ...(l!.want!.pictures || !l!.want!.videos ? { pictures: h.count, videos: 0 } : { pictures: 0, videos: h.count }) } : h; if (w.pictures > MOST.pictures || w.videos > MOST.videos) note = `I take at most ${MOST.pictures} pictures and ${MOST.videos} videos at a time.\n`; input = { about: w.about, pictures: Math.min(w.pictures, MOST.pictures), videos: Math.min(w.videos, MOST.videos), ...(w.shape ? { shape: w.shape } : {}), ...(w.without ? { without: w.without } : {}) }; }
          const r = await use('download_media', input); ok = r.ok; if (run.signal.aborted) { const n = partly.get(run.id)?.length ?? 0; return { ok: false, why: 'stopped', say: n ? `Stopped. ${n === 1 ? 'One file was' : `${n} files were`} finished before and stay${n === 1 ? 's' : ''} there.` : 'Stopped. Nothing was saved.' }; }
          if (!r.ok) return { ok, say: r.text }; const files = last.get(o.conversationId)?.files ?? []; return { ok, say: `${note}${r.text}${'open' in h && h.open ? `\n${await open(files, false)}` : files.length === 1 ? '\nSay "open it" to see it.' : '\nSay "open them" to see them.'}` };
        } finally { run.finish(run.signal.aborted ? 'stopped' : ok ? 'done' : 'failed'); }
      },
    });
  },
});
export default mediaModule();
