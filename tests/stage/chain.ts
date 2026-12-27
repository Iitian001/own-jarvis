/**
 * Speaks a chain of instructions to the real Jarvis on the stage, one after the other, each only when the one before is done, and records it.
 *   npx tsx tests/stage/chain.ts short --models=<folder with the voice files> --out=<folder>      (without a name: the list of chains)
 * Linux only; needs Xvfb, openbox, xdotool, wmctrl, ffmpeg, pulseaudio and a Chromium (STAGE_CHROMIUM). It goes to the real internet and never signs in anywhere.
 * Out come film.mp4, log.json, a picture for each step, and for a wrong step what Jarvis could see then (wrong-<n>.json). They are not for the repository.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { builtPage } from '../ui/drive.ts';
import { Film } from './film.ts';
import { missing, nap } from './screen.ts';
import { SPLITS } from './split.ts';
import { Stage, type PageEvent, type Seen } from './stage.ts';

/** `right` gets the real page after and before the step: true, or what is wrong. */
export type Step = { say: string; right: (now: Seen, was: Seen) => true | string; /** ms until the page must be right after the answer */ settle?: number; /** does what Jarvis says fit the real page? */ honest?: (answer: string, now: Seen) => true | string; /** what Jarvis could see before it is kept too, when the step went wrong */ keep?: true; /** written to Jarvis instead of spoken: the speech engine knows English only */ typed?: true };
const yt = (s: Seen): boolean => /^https:\/\/www\.youtube\.com\//.test(s.url), is = (ok: boolean, or: string): true | string => ok || or;
const openYoutube: Step = { say: 'open YouTube', right: (n) => is(yt(n) && /YouTube/.test(n.title), 'YouTube is not on show'), settle: 8000 };
const search = (q: string): Step => ({ say: `search for ${q}`, right: (n) => { const u = new URL(n.url || 'about:blank'); return is(yt(n) && u.pathname === '/results' && (u.searchParams.get('search_query') ?? '').toLowerCase() === q.toLowerCase() && n.title.toLowerCase().includes(q.toLowerCase()), 'the results for these words are not on show'); }, settle: 8000 });
const down: Step = { say: 'scroll down', right: (n, w) => is(n.url === w.url && n.top > w.top + 100, `the page did not move down (${w.top} to ${n.top})`) };
const up: Step = { say: 'scroll up', right: (n, w) => is(n.url === w.url && n.top < w.top - 100, `the page did not move up (${w.top} to ${n.top})`) };
const top: Step = { say: 'go to the top', right: (n, w) => is(n.url === w.url && n.top === 0, `the page is at ${n.top}, not at the top`) };
/** The video a person counts as this one must open, not an advertisement and not a neighbour. When the site refuses to play it (a sign-in wall), the step is right too, but then Jarvis must not say that it plays: it has to say that one must sign in. And when it plays, Jarvis must not say that it does not. */
const runs = (s: Seen): boolean => s.media.some((m) => !m.paused && m.at > 0), told = (a: string, n: Seen): true | string => (runs(n) ? is(!/\b(sign in|cannot see that it plays)\b/i.test(a), 'it plays, but Jarvis says that it does not') : /\bplaying "/i.test(a) ? 'Jarvis says that it plays, but it does not' : is(!n.wall || /sign in/i.test(a), `the site says "${n.wall}", and Jarvis does not tell`)), video = (say: string, nth: number): Step => ({
  say, settle: 8000, keep: true, honest: told,
  right: (n, w) => { const v = new URL(n.url || 'about:blank').searchParams.get('v'), i = w.videos.indexOf(v ?? ''); return is(!!v && i === nth - 1 && (runs(n) || !!n.wall), !v ? 'no video page is on show' : i !== nth - 1 ? `it opened ${i < 0 ? 'a video that is not in the list' : `number ${i + 1}`}, not number ${nth}` : 'the right video is open, but it does not play'); },
});
const wiki = (s: Seen): boolean => /^https:\/\/(www|en)\.wikipedia\.org\//.test(s.url), openWikipedia: Step = { say: 'open Wikipedia', right: (n) => is(wiki(n), 'Wikipedia is not on show'), settle: 8000 };
const back = (say = 'go back'): Step => ({ say, right: (n, w) => is(/\/results\?/.test(n.url) && n.url !== w.url, 'it did not go back to the results'), settle: 5000 });
const newTab: Step = { say: 'open a new tab', right: (n, w) => is(n.tabs.length === w.tabs.length + 1, `there are ${n.tabs.length} tabs, there were ${w.tabs.length}`) }, closeTab: Step = { say: 'close the tab', right: (n, w) => is(n.tabs.length === w.tabs.length - 1 && !(w.url && n.tabs.filter((t) => t.url === w.url).length === w.tabs.filter((t) => t.url === w.url).length), `there are ${n.tabs.length} tabs, there were ${w.tabs.length}`) };
const openNotepad: Step = { say: 'open Notepad', right: (n) => is(n.windows[0] === 'Notepad', 'the editor is not in front'), settle: 5000 }, dinner: Step = { say: 'type dinner with friends at seven', right: (n) => is(/dinner with friends at (7|seven)/i.test(n.editor?.text ?? ''), `the editor holds "${n.editor?.text ?? ''}"`) };

/** The film of the page on show, and judges that read it: its sound, its place, the whole screen. Time is judged while it stands still, so that playing alone can never look like a jump. */
const film = (s: Seen): Seen['media'][number] | undefined => s.media.find((m) => !m.paused) ?? s.media[0], stands = (s: Seen): boolean => s.media.length > 0 && s.media.every((m) => m.paused);
const jump = (say: string, by: number): Step => ({ say, right: (n, w) => { const a = film(n)?.at, b = film(w)?.at; return is(n.url === w.url && a !== undefined && b !== undefined && Math.abs(a - b - by) < 1.5, `the film went from ${b?.toFixed(1)} to ${a?.toFixed(1)} seconds, not ${by > 0 ? '+' : ''}${by}`); } });
const again = (say: string): Step => ({ say, right: (n, w) => { const a = film(n)?.at, b = film(w)?.at; return is(n.url === w.url && a !== undefined && b !== undefined && b > 8 && a < b - 6, `the film went from ${b?.toFixed(1)} to ${a?.toFixed(1)} seconds, not back to its beginning`); } });
const sound = (say: string, muted: boolean): Step => ({ say, right: (n, w) => is(n.url === w.url && film(n)?.muted === muted && !n.mute, muted ? 'the video is not muted' : 'the video is still muted') });
const whole = (say: string, on: boolean): Step => ({ say, right: (n, w) => is(n.url === w.url && n.full === on, on ? 'the video does not fill the screen' : 'the video still fills the screen'), settle: 4000 });
const pause = (say: string): Step => ({ say, right: (n, w) => is(n.url === w.url && stands(n), 'it still plays') }), goOn = (say: string): Step => ({ say, right: (n, w) => is(n.url === w.url && runs(n), 'nothing plays') });
/** YouTube keeps the words of the search in its field, also on the page of a video: was it searched for what was said, or for what was heard wrong? */
const asked = (s: Seen, q: string): boolean => s.query.trim().toLowerCase() === q;
const zoom = (say: string, to: (now: number, was: number) => boolean): Step => ({ say, right: (n, w) => is(n.url === w.url && to(n.zoom, w.zoom), `the zoom went from ${w.zoom} to ${n.zoom} percent`) });
export const CHAINS: Record<string, Step[]> = {
  ...SPLITS,
  short: [openYoutube, search('doomsday trailer'), down, top],
  owner: [openYoutube, search('doomsday trailer'), down, top, video('play the first video', 1), back(), video('open the second one', 2), back(), { ...search('storm sounds'), say: 'search for storm sounds instead' }, closeTab],
  youtube: [openYoutube, search('doomsday trailer'), down, { ...down, say: 'scroll down more' }, up, top, video('play the first video', 1), back(), search('relaxing piano'), closeTab],
  websites: [openWikipedia, { say: 'search for black holes', right: (n) => is(/wikipedia\.org/.test(n.url) && /black.?hole/i.test(decodeURIComponent(n.url) + n.title), 'nothing about black holes is on show'), settle: 8000 }, down, top, { say: 'open GitHub', right: (n) => is(/^https:\/\/github\.com\//.test(n.url), 'GitHub is not on show'), settle: 8000 }, { say: 'go back to Wikipedia', right: (n, w) => is(wiki(n) && n.tabs.length === w.tabs.length, wiki(n) ? 'it opened Wikipedia again instead of going to its tab' : 'Wikipedia is not on show'), settle: 5000 }, newTab, closeTab],
  editor: [openYoutube, openNotepad, dinner, { say: 'save it as chain test', right: (n) => is(Object.entries(n.files).some(([f, t]) => /^chain test\.txt$/i.test(f) && /dinner with friends at (7|seven)/i.test(t)), `the folder holds ${JSON.stringify(n.files)}`), settle: 4000 }, { say: 'go back to YouTube', right: (n, w) => is(yt(n) && n.windows[0] === 'Google Chrome' && n.tabs.length === w.tabs.length, `in front is ${n.windows[0] ?? 'nothing'} with ${n.url}`), settle: 5000 }],
  windows: [openNotepad, dinner, { say: 'maximize Notepad', right: (n) => is(n.windows[0] === 'Notepad' && n.wide >= 1100, `the editor is ${n.wide} wide`) }, openYoutube, { say: 'switch to Notepad', right: (n) => is(n.windows[0] === 'Notepad', 'the editor is not in front') }],
  hinglish: [{ ...openYoutube, say: 'youtube kholo' }, { ...search('doomsday trailer'), say: 'doomsday trailer search karo' }, { ...down, say: 'neeche scroll karo' }, { ...top, say: 'upar jao' }, video('doosra wala chalao', 2), back('wapas jao')].map((x) => ({ ...x, typed: true as const })),
  together: [{ say: 'play storm sounds on YouTube and open Notepad', right: (n) => is(n.windows[0] === 'Notepad' && yt(n) && !!new URL(n.url).searchParams.get('v') && (runs(n) || !!n.wall), `in front is ${n.windows[0] ?? 'nothing'}, the browser shows ${n.url}, ${runs(n) ? 'it plays' : 'nothing plays'}`), honest: told, settle: 8000 }],
  // More of what is said all day. Every judge reads the real page: is the film muted, does it fill the screen, where does it stand, how big is the page, how many tabs are there.
  player: [openYoutube, search('doomsday trailer'), video('play the first video', 1), pause('pause the video'), jump('skip ahead', 10), jump('go back ten seconds', -10), goOn('play the video'), sound('mute the video', true), sound('unmute the video', false), again('restart the video'), whole('full screen', true), whole('exit full screen', false), whole('make it full screen', true), whole('leave full screen', false)],
  tabs: [openWikipedia, newTab, openYoutube, { say: 'next tab', right: (n, w) => is(n.tabs.length === w.tabs.length && wiki(n), `on show is ${n.url}`) }, zoom('zoom in', (a, b) => a > b), zoom('zoom out', (a, b) => a < b && a === 100), zoom('make the text bigger', (a, b) => a > b), zoom('reset the zoom', (a) => a === 100),
    { say: 'refresh the page', right: (n, w) => is(n.url === w.url && n.born > w.born, 'the page was not loaded again'), settle: 8000 }, { say: 'full screen', right: (n, w) => is(n.url === w.url && n.wholeScreen && !n.full, 'the browser does not fill the screen'), settle: 4000 }, { say: 'exit full screen', right: (n, w) => is(n.url === w.url && !n.wholeScreen, 'the browser still fills the screen'), settle: 4000 },
    { say: 'previous tab', right: (n, w) => is(n.tabs.length === w.tabs.length && yt(n), `on show is ${n.url}`) }, closeTab, { say: 'reopen the closed tab', right: (n, w) => is(n.tabs.length === w.tabs.length + 1 && yt(n), `there are ${n.tabs.length} tabs, there were ${w.tabs.length}, on show is ${n.url}`), settle: 8000 }],
  several: [{ say: 'open YouTube, search for relaxing piano and play the second one', right: (n) => is(yt(n) && !!new URL(n.url).searchParams.get('v') && (runs(n) || !!n.wall) && asked(n, 'relaxing piano'), `the browser shows ${n.url} after a search for "${n.query}", ${runs(n) ? 'it plays' : 'nothing plays'}`), honest: told, settle: 12000, keep: true },
    { say: 'play storm sounds on YouTube and make it full screen', right: (n, w) => is(yt(n) && n.url !== w.url && !!new URL(n.url).searchParams.get('v') && ((runs(n) && n.full) || !!n.wall) && asked(n, 'storm sounds'), `the browser shows ${n.url} after a search for "${n.query}", ${runs(n) ? 'it plays' : 'nothing plays'}, ${n.full ? 'on the whole screen' : 'not on the whole screen'}`), honest: told, settle: 12000, keep: true }, whole('exit full screen', false),
    { say: 'mute the video and make it full screen', right: (n, w) => is(n.url === w.url && film(n)?.muted === true && n.full, `muted: ${film(n)?.muted}, whole screen: ${n.full}`), settle: 5000 }, { say: 'exit full screen and unmute it', right: (n, w) => is(n.url === w.url && film(n)?.muted === false && !n.full, `muted: ${film(n)?.muted}, whole screen: ${n.full}`), settle: 5000 },
    { say: 'open Wikipedia and zoom in', right: (n) => is(wiki(n) && n.zoom > 100, `on show is ${n.url} at ${n.zoom} percent`), settle: 10000 },
    { say: 'open Notepad and type hello then save it as notes', right: (n) => is(n.windows[0] === 'Notepad' && Object.entries(n.files).some(([f, t]) => /^notes\.txt$/i.test(f) && /^hello\.?$/i.test(t.trim())), `in front is ${n.windows[0] ?? 'nothing'}, the folder holds ${JSON.stringify(n.files)}`), settle: 8000 }],
  playerhindi: [{ ...openYoutube, say: 'youtube kholo' }, { ...search('doomsday trailer'), say: 'doomsday trailer search karo' }, video('pehla wala chalao', 1), pause('video roko'), jump('thoda aage karo', 10), jump('das second peeche', -10), goOn('video chalao'), sound('video ki awaaz band karo', true), sound('video ki awaaz chalu karo', false), again('video shuru se chalao'), whole('full screen karo', true), whole('full screen band karo', false),
    { say: 'awaaz band karo', right: (n: Seen) => is(n.mute, 'the laptop is not muted') }, { say: 'awaaz chalu karo', right: (n: Seen) => is(!n.mute, 'the laptop is still muted') }].map((x) => ({ ...x, typed: true as const })),
};

type Line = { n: number; asked: string; said: string; heard: string; typed?: true; /** what Jarvis did with it: the way it took and its steps on the screen */ understood: string[]; answer: string; /** aloud */ spoken: string[]; ok: boolean; /** ms from the last word of the owner to Jarvis's result, and to the moment the page was right */ doneMs?: number; rightMs?: number; right: boolean; why?: string; /** the first try, when it was heard wrong and had to be said again */ before?: Line; /** ms of the recording: the owner begins, and has said the last word */ from: number; at: number; page: Omit<Seen, 'files'> };
const arg = (k: string): string | undefined => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);

const same = (a: string, b: string): boolean => { const f = (t: string): string => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); return f(a) === f(b); };
const named = (t: string): string => `Hey Jarvis, ${t}.`, plain = (t: string): string => `${t[0]!.toUpperCase()}${t.slice(1)}.`;
/** Says one line, waits until Jarvis is done and silent, and looks at the page all the while. */
/** The page alone is no proof: a typed sentence once landed in the site instead of in Jarvis, and its letters happened to do there what the judge looked for. */
export const took = (handled: boolean, right: true | string): true | string => (handled ? right : 'Jarvis never took this step, so whatever the page shows is not its work');
async function once(s: Stage, st: Step, n: number, said: string, t0: number): Promise<Line> {
  const was = await s.look(), from = s.events.length, acts = s.hands.log.length, news = (): PageEvent[] => s.events.slice(from); let first = 0, over = false, now = was; const { start, end } = await (st.typed ? s.write(said) : s.sound.say(s.owner.line(said)));
  const so = st.right(was, was) === true, proof = (x: Seen): true | string => (so ? 'it was so before the step already, so this proves nothing' : st.right(x, was));
  const eyes = (async () => { while (!over) { now = await s.look(); if (proof(now) === true) first ||= Date.now(); else first = 0; await nap(120); } })();
  const heard = (): PageEvent | undefined => news().find((e) => e.type === 'voice.turn' && e.do === 'heard' && e.action === 'command'), done = (): PageEvent | undefined => news().find((e) => e.type === 'lane' && e.result?.handled !== false) ?? news().find((e) => e.type === 'turn.end' || e.type === 'error');
  if (!st.typed) for (const to = Date.now() + 6000; !heard() && Date.now() < to; ) await nap(40); if (st.typed || heard()) for (const to = Date.now() + 60_000; !done() && Date.now() < to; ) await nap(30);
  const e = done(); for (const to = Date.now() + (st.settle ?? 2500); !first && Date.now() < to; ) await nap(60); if (e) await s.quiet(); over = true; await eyes; const page0 = proof(now), { files: _, ...page } = now, answer = String(e?.result?.say ?? e?.result?.why ?? e?.error?.message ?? e?.message ?? ''), right = took(!!e, page0 === true ? (st.honest?.(answer, now) ?? true) : page0);
  return {
    n, asked: st.say, said, ...(st.typed ? { typed: true as const } : {}), heard: st.typed ? said : String(heard()?.text ?? ''), answer, spoken: news().filter((x) => x.type === 'voice.speech').map((x) => String(x.item?.text ?? '')), ok: e?.result?.ok === true,
    understood: [...(e?.type === 'lane' ? [`way: ${String(e.result.lane)}`] : e ? ['way: the chat model'] : []), ...news().filter((x) => x.type === 'screen.action').map((x) => String(x.text)), ...s.hands.log.slice(acts).map((x) => `did: ${x.what}`)],
    ...(e ? { doneMs: e.at - end } : {}), ...(first ? { rightMs: first - end } : {}), right: right === true, ...(right === true ? {} : { why: right }), from: Math.round(start - t0), at: Math.round(end - t0), page,
  };
}
const show = (l: Line): string => `${l.right ? 'RIGHT' : 'WRONG'}  ${l.n}. "${l.said}" -> ${l.typed ? 'typed' : `heard "${l.heard}"`} -> ${l.understood.join(' | ')} -> "${l.answer}" ${l.doneMs ?? '-'} ms, page right after ${l.rightMs ?? '-'} ms${l.why ? ` (${l.why})` : ''}  [${l.page.url} at ${l.page.top} of ${l.page.end}, ${l.page.tabs.length} tabs, front: ${l.page.windows[0] ?? 'nothing'}]${l.page.wall ? ` the site says: ${l.page.wall}` : ''}`;
export async function run(s: Stage, steps: Step[], film?: Film, tell: (l: string) => void = console.log, wrong: (n: number, before?: unknown) => Promise<void> = async () => {}): Promise<Line[]> {
  const t0 = film?.t0 ?? Date.now(), out: Line[] = [];
  for (const [i, st] of steps.entries()) {
    // As a person does it: once by name, then just the next wish while Jarvis still listens. What was heard wrong and did nothing is said once more, by name; the log keeps both.
    const seen = st.keep ? await s.view() : undefined; let l = await once(s, st, i + 1, st.typed ? st.say : i === 0 || s.left() < 1500 ? named(st.say) : plain(st.say), t0); tell(show(l)); if (!l.right) await wrong(l.n, seen); if (!l.right && !same(l.heard, st.say)) { await nap(1100); const before = l; l = { ...(await once(s, st, i + 1, named(st.say), t0)), before }; tell(`said again: ${show(l)}`); } out.push(l); await nap(1100);
  } return out;
}

if (import.meta.filename === process.argv[1]) {
  const name = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? '', own = arg('say'), steps = own ? own.split('/').map((t): Step => ({ ...(process.argv.includes('--typed') ? { typed: true as const } : {}), say: t.trim(), right: (n, w) => is(JSON.stringify({ ...n, media: 0 }) !== JSON.stringify({ ...w, media: 0 }), 'nothing changed on the screen') })) : CHAINS[name], models = arg('models') ?? process.env.JARVIS_MODELS ?? path.join(os.homedir(), '.jarvis', 'models');
  if (!steps) { console.log(`Chains: ${Object.entries(CHAINS).map(([k, v]) => `\n  ${k}: ${v.map((s) => s.say).join(' / ')}`).join('')}\nOr your own: --say="open youtube / search for lofi / scroll down", with --typed to write it instead of saying it`); process.exit(name ? 1 : 0); }
  const no = missing(); if (no.length) { console.error(`The stage needs: ${no.join(', ')}`); process.exit(1); } for (const m of ['kokoro', arg('hearing') ?? 'moonshine-base', 'browser']) if (!fs.existsSync(path.join(models, m))) { console.error(`There are no voice files "${m}" in ${models}. Pass --models=<folder>.`); process.exit(1); }
  const out = path.resolve(arg('out') ?? path.join(os.tmpdir(), 'jarvis-stage', name || 'own')); fs.mkdirSync(out, { recursive: true }); console.log(`Building the stage. Results go to ${out}`);
  const page = builtPage(), s = await Stage.open({ models, page, voices: path.join(out, '..', 'voices'), ...(arg('hearing') ? { hearing: arg('hearing')! } : {}), ...(arg('voice') ? { voice: arg('voice')! } : {}) }); let film: Film | undefined, code = 1; const stop = async (): Promise<void> => { await film?.stop().catch(() => {}); await s.close(); }; process.once('SIGINT', () => void stop().then(() => process.exit(130))); process.once('SIGTERM', () => void stop().then(() => process.exit(143)));
  try {
    await s.owner.learn(steps.filter((x) => !x.typed).flatMap((x) => [`Hey Jarvis, ${x.say}.`, `${x.say[0]!.toUpperCase()}${x.say.slice(1)}.`])); if (!process.argv.includes('--no-film')) film = await Film.start(s.screen, path.join(out, 'raw.mkv')); await nap(1500);
    const log = await run(s, steps, film, console.log, async (n, before) => { fs.writeFileSync(path.join(out, `wrong-${n}.json`), JSON.stringify({ after: await s.view(), ...(before ? { before } : {}) })); }); await nap(1500); await film?.stop(); fs.writeFileSync(path.join(out, 'log.json'), JSON.stringify({ chain: name || 'own', date: new Date().toISOString(), hands: 'stand-in for the Windows helper', steps: log }, null, 1));
    if (film) { for (const l of log) film.still(film.t0 + l.at + (l.doneMs ?? 0) + 900, path.join(out, `step-${l.n}.jpg`)); if (film.small(path.join(out, 'film.mp4'))) fs.rmSync(film.file); } console.log(`${log.filter((l) => l.right && !l.before).length} of ${log.length} steps right at once, ${log.filter((l) => l.right).length} in the end. ${out}`); code = log.every((l) => l.right) ? 0 : 1;
  } catch (e) { console.error((e as Error).stack); } finally { await stop(); if (!process.env.JARVIS_TEST_DIST) fs.rmSync(path.dirname(page), { recursive: true, force: true }); } process.exit(code);
}
