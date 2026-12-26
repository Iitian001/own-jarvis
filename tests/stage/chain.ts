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
import { Stage, type PageEvent, type Seen } from './stage.ts';

/** `right` gets the real page after and before the step: true, or what is wrong. */
export type Step = { say: string; right: (now: Seen, was: Seen) => true | string; /** ms until the page must be right after the answer */ settle?: number; /** does what Jarvis says fit the real page? */ honest?: (answer: string, now: Seen) => true | string };
const yt = (s: Seen): boolean => /^https:\/\/www\.youtube\.com\//.test(s.url), is = (ok: boolean, or: string): true | string => ok || or;
const openYoutube: Step = { say: 'open YouTube', right: (n) => is(yt(n) && /YouTube/.test(n.title), 'YouTube is not on show'), settle: 8000 };
const search = (q: string): Step => ({ say: `search for ${q}`, right: (n) => { const u = new URL(n.url || 'about:blank'); return is(yt(n) && u.pathname === '/results' && (u.searchParams.get('search_query') ?? '').toLowerCase() === q.toLowerCase() && n.title.toLowerCase().includes(q.toLowerCase()), 'the results for these words are not on show'); }, settle: 8000 });
const down: Step = { say: 'scroll down', right: (n, w) => is(n.url === w.url && n.top > w.top + 100, `the page did not move down (${w.top} to ${n.top})`) };
const up: Step = { say: 'scroll up', right: (n, w) => is(n.url === w.url && n.top < w.top - 100, `the page did not move up (${w.top} to ${n.top})`) };
const top: Step = { say: 'go to the top', right: (n, w) => is(n.url === w.url && n.top === 0, `the page is at ${n.top}, not at the top`) };
/** The first video a person counts must open, not an advertisement and not the second one. When the site refuses to play it (a sign-in wall), the step is right too, but then Jarvis must not say that it plays. */
const runs = (s: Seen): boolean => s.media.some((m) => !m.paused && m.at > 0), first: Step = {
  say: 'play the first video', settle: 8000, honest: (a, n) => is(!/\bplaying "/i.test(a) || runs(n), 'Jarvis says that it plays, but it does not'),
  right: (n, w) => { const v = new URL(n.url || 'about:blank').searchParams.get('v'), i = w.videos.indexOf(v ?? ''); return is(!!v && i === 0 && (runs(n) || !!n.wall), !v ? 'no video page is on show' : i ? `it opened ${i < 0 ? 'a video that is not in the list' : `number ${i + 1}`}, not the first one` : 'the first video is open, but it does not play'); },
};

export const CHAINS: Record<string, Step[]> = {
  short: [openYoutube, search('doomsday trailer'), down, top],
  youtube: [openYoutube, search('doomsday trailer'), down, { ...down, say: 'scroll down more' }, up, top, first, { say: 'go back', right: (n, w) => is(/\/results\?/.test(n.url) && n.url !== w.url, 'it did not go back to the results'), settle: 5000 }, search('relaxing piano'), { say: 'close the tab', right: (n, w) => is(n.tabs.length === w.tabs.length - 1 || !n.windows.includes('Google Chrome'), `there are still ${n.tabs.length} tabs`) }],
  websites: [{ say: 'open Wikipedia', right: (n) => is(/^https:\/\/(www|en)\.wikipedia\.org\//.test(n.url), 'Wikipedia is not on show'), settle: 8000 }, { say: 'search Wikipedia for black holes', right: (n) => is(/wikipedia\.org/.test(n.url) && /black.?hole/i.test(decodeURIComponent(n.url) + n.title), 'nothing about black holes is on show'), settle: 8000 }, down, { say: 'go to the bottom', right: (n) => is(n.end - n.top < 40, `the page is at ${n.top} of ${n.end}`) }, top, openYoutube, { say: 'open a new tab', right: (n, w) => is(n.tabs.length === w.tabs.length + 1, `there are ${n.tabs.length} tabs, there were ${w.tabs.length}`) }],
  editor: [{ say: 'open Notepad', right: (n) => is(n.windows[0] === 'Notepad', 'the editor is not in front'), settle: 5000 }, { say: 'type dinner with friends at seven', right: (n) => is(/dinner with friends at (7|seven)/i.test(n.editor?.text ?? ''), `the editor holds "${n.editor?.text ?? ''}"`) }, { say: 'maximize Notepad', right: (n) => is(n.windows[0] === 'Notepad' && n.wide >= 1100, `the editor is ${n.wide} wide`) }, openYoutube, { say: 'switch to Notepad', right: (n) => is(n.windows[0] === 'Notepad', 'the editor is not in front') }],
};

type Line = { n: number; asked: string; said: string; heard: string; /** what Jarvis did with it: the way it took and its steps on the screen */ understood: string[]; answer: string; /** aloud */ spoken: string[]; ok: boolean; /** ms from the last word of the owner to Jarvis's result, and to the moment the page was right */ doneMs?: number; rightMs?: number; right: boolean; why?: string; /** the first try, when it was heard wrong and had to be said again */ before?: Line; at: number; page: Omit<Seen, 'files'> };
const arg = (k: string): string | undefined => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);

const same = (a: string, b: string): boolean => { const f = (t: string): string => t.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ''); return f(a) === f(b); };
const named = (t: string): string => `Hey Jarvis, ${t}.`, plain = (t: string): string => `${t[0]!.toUpperCase()}${t.slice(1)}.`;
/** Says one line, waits until Jarvis is done and silent, and looks at the page all the while. */
async function once(s: Stage, st: Step, n: number, said: string, t0: number): Promise<Line> {
  const was = await s.look(), from = s.events.length, acts = s.hands.log.length, news = (): PageEvent[] => s.events.slice(from); let first = 0, over = false, now = was; const { end } = await s.sound.say(s.owner.line(said));
  const so = st.right(was, was) === true, proof = (x: Seen): true | string => (so ? 'it was so before the step already, so this proves nothing' : st.right(x, was));
  const eyes = (async () => { while (!over) { now = await s.look(); if (proof(now) === true) first ||= Date.now(); else first = 0; await nap(120); } })();
  const heard = (): PageEvent | undefined => news().find((e) => e.type === 'voice.turn' && e.do === 'heard' && e.action === 'command'), done = (): PageEvent | undefined => news().find((e) => e.type === 'lane' && e.result?.handled !== false) ?? news().find((e) => e.type === 'turn.end' || e.type === 'error');
  for (const to = Date.now() + 6000; !heard() && Date.now() < to; ) await nap(40); if (heard()) for (const to = Date.now() + 60_000; !done() && Date.now() < to; ) await nap(30);
  const e = done(); for (const to = Date.now() + (st.settle ?? 2500); !first && Date.now() < to; ) await nap(60); if (e) await s.quiet(); over = true; await eyes; const page0 = proof(now), { files: _, ...page } = now, answer = String(e?.result?.say ?? e?.result?.why ?? e?.error?.message ?? e?.message ?? ''), right = page0 === true ? (st.honest?.(answer, now) ?? true) : page0;
  return {
    n, asked: st.say, said, heard: String(heard()?.text ?? ''), answer, spoken: news().filter((x) => x.type === 'voice.speech').map((x) => String(x.item?.text ?? '')), ok: e?.result?.ok === true,
    understood: [...(e?.type === 'lane' ? [`way: ${String(e.result.lane)}`] : e ? ['way: the chat model'] : []), ...news().filter((x) => x.type === 'screen.action').map((x) => String(x.text)), ...s.hands.log.slice(acts).map((x) => `did: ${x.what}`)],
    ...(e ? { doneMs: e.at - end } : {}), ...(first ? { rightMs: first - end } : {}), right: right === true, ...(right === true ? {} : { why: right }), at: Math.round(end - t0), page,
  };
}
const show = (l: Line): string => `${l.right ? 'RIGHT' : 'WRONG'}  ${l.n}. "${l.said}" -> heard "${l.heard}" -> ${l.understood.join(' | ')} -> "${l.answer}" ${l.doneMs ?? '-'} ms, page right after ${l.rightMs ?? '-'} ms${l.why ? ` (${l.why})` : ''}  [${l.page.url} at ${l.page.top} of ${l.page.end}, ${l.page.tabs.length} tabs, front: ${l.page.windows[0] ?? 'nothing'}]${l.page.wall ? ` the site says: ${l.page.wall}` : ''}`;
export async function run(s: Stage, steps: Step[], film?: Film, tell: (l: string) => void = console.log, wrong: (n: number) => Promise<void> = async () => {}): Promise<Line[]> {
  const t0 = film?.t0 ?? Date.now(), out: Line[] = [];
  for (const [i, st] of steps.entries()) {
    // As a person does it: once by name, then just the next wish while Jarvis still listens. What was heard wrong and did nothing is said once more, by name; the log keeps both.
    let l = await once(s, st, i + 1, i === 0 || s.left() < 1500 ? named(st.say) : plain(st.say), t0); tell(show(l)); if (!l.right) await wrong(l.n); if (!l.right && !same(l.heard, st.say)) { await nap(1100); const before = l; l = { ...(await once(s, st, i + 1, named(st.say), t0)), before }; tell(`said again: ${show(l)}`); } out.push(l); await nap(1100);
  } return out;
}

if (import.meta.filename === process.argv[1]) {
  const name = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? '', own = arg('say'), steps = own ? own.split('/').map((t): Step => ({ say: t.trim(), right: (n, w) => is(JSON.stringify({ ...n, media: 0 }) !== JSON.stringify({ ...w, media: 0 }), 'nothing changed on the screen') })) : CHAINS[name], models = arg('models') ?? process.env.JARVIS_MODELS ?? path.join(os.homedir(), '.jarvis', 'models');
  if (!steps) { console.log(`Chains: ${Object.entries(CHAINS).map(([k, v]) => `\n  ${k}: ${v.map((s) => s.say).join(' / ')}`).join('')}\nOr your own: --say="open youtube / search for lofi / scroll down"`); process.exit(name ? 1 : 0); }
  const no = missing(); if (no.length) { console.error(`The stage needs: ${no.join(', ')}`); process.exit(1); } for (const m of ['kokoro', arg('hearing') ?? 'moonshine-base', 'browser']) if (!fs.existsSync(path.join(models, m))) { console.error(`There are no voice files "${m}" in ${models}. Pass --models=<folder>.`); process.exit(1); }
  const out = path.resolve(arg('out') ?? path.join(os.tmpdir(), 'jarvis-stage', name || 'own')); fs.mkdirSync(out, { recursive: true }); console.log(`Building the stage. Results go to ${out}`);
  const page = builtPage(), s = await Stage.open({ models, page, voices: path.join(out, '..', 'voices'), ...(arg('hearing') ? { hearing: arg('hearing')! } : {}) }); let film: Film | undefined, code = 1; const stop = async (): Promise<void> => { await film?.stop().catch(() => {}); await s.close(); }; process.once('SIGINT', () => void stop().then(() => process.exit(130))); process.once('SIGTERM', () => void stop().then(() => process.exit(143)));
  try {
    await s.owner.learn(steps.flatMap((x) => [`Hey Jarvis, ${x.say}.`, `${x.say[0]!.toUpperCase()}${x.say.slice(1)}.`])); if (!process.argv.includes('--no-film')) film = await Film.start(s.screen, path.join(out, 'raw.mkv')); await nap(1500);
    const log = await run(s, steps, film, console.log, async (n) => { fs.writeFileSync(path.join(out, `wrong-${n}.json`), JSON.stringify(await s.view())); }); await nap(1500); await film?.stop(); fs.writeFileSync(path.join(out, 'log.json'), JSON.stringify({ chain: name || 'own', date: new Date().toISOString(), hands: 'stand-in for the Windows helper', steps: log }, null, 1));
    if (film) { for (const l of log) film.still(film.t0 + l.at + (l.doneMs ?? 0) + 900, path.join(out, `step-${l.n}.jpg`)); if (film.small(path.join(out, 'film.mp4'))) fs.rmSync(film.file); } console.log(`${log.filter((l) => l.right && !l.before).length} of ${log.length} steps right at once, ${log.filter((l) => l.right).length} in the end. ${out}`); code = log.every((l) => l.right) ? 0 : 1;
  } catch (e) { console.error((e as Error).stack); } finally { await stop(); if (!process.env.JARVIS_TEST_DIST) fs.rmSync(path.dirname(page), { recursive: true, force: true }); } process.exit(code);
}
