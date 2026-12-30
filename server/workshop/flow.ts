/** How a project is made: one agent plans, several write at the same time, code checks, one repairs, and every state is saved. Runs on the agents' engine, so limits, Stop and Continue are the same as for every mission. */
import { errorText, type CheckResult, type ProgramCheck, type ProjectCheck, type ProjectRound } from '../../shared/index.ts';
import { GateRefused } from '../core/gate.ts';
import { jury } from '../brain/jury.ts';
import { wrapOutside } from '../core/runs.ts';
import { diff } from '../../web/src/lib/diff.ts';
import { BudgetError } from '../swarm/budget.ts';
import { waits, type Crew } from '../swarm/engine.ts';
import { faults, tryPage, tryProgram, type Tried } from './check.ts';
import { apply, readAll, readAnswer, safePath, type Answer, type Files, put } from './files.ts';
import { KIT, kit, wantsKit } from './three.ts';
import * as say from './prompts.ts';
import { EMPTY, type Job, type Rec, type Shop } from './shop.ts';
import { folderName } from './words.ts';

/** Fewer moving things than this on a long page: it is a sheet of paper, not a website. */
const STILL = 8, PLAIN = /\b(?:plain|simple|minimal|no (?:animations?|motion|effects?)|without (?:animations?|motion|effects?)|text only)\b/i;
const ROUNDS = 3, READ = 130_000, LONG = 10 * 60_000, cut = (s: string, n: number): string => (s.length > n ? s.slice(0, n - 1) + '…' : s), list = (l: string[]): string => l.filter((x) => x.trim()).map((x) => `- ${x.replace(/\s+/g, ' ').trim()}`).join('\n');
const show = (files: Files, only = Object.keys(files)): string => only.filter((p) => files[p] !== undefined).map((p) => `===== ${p} =====\n${files[p]}`).join('\n'), size = (files: Files): number => Object.values(files).reduce((n, t) => n + t.length, 0);
const safe = (p: string, folder = false): string | undefined => { try { return safePath(p, folder); } catch { return undefined; } };
type Part = { name: string; task: string; files: string[] };
/** Each file belongs to one agent, and only names that may be written. */
export function share(parts: Part[], most: number, folder = false): Part[] {
  const taken = new Set<string>(), out: Part[] = []; for (const p of parts) { const files = p.files.flatMap((f) => { const s = safe(f, folder); if (!s || taken.has(s.toLowerCase())) return []; taken.add(s.toLowerCase()); return [s]; }); if (files.length) out.push({ name: cut(p.name.trim() || `Part ${out.length + 1}`, 40), task: p.task, files }); }
  // More parts than agents: the last one takes the rest.
  while (out.length > most) { const x = out.pop()!, l = out.at(-1)!; l.files.push(...x.files); l.task += `\nAlso: ${x.task}`; } return out;
}
/** Made-up files for a test stay in the test folder. */
const plain = (p: string): boolean => /^(?!.*(?:^|\/)\.\.?(?:\/|$))[\p{L}\p{M}\p{N}_()+@ .\-/]{1,120}$/u.test(p) && !p.startsWith('/') && !p.endsWith('/');
export const goodChecks = (l: ProgramCheck[]): ProgramCheck[] => l.filter((k) => k.name.trim() && k.files.every((f) => plain(f.path)) && [...k.after.map((a) => a.path), ...k.gone].every(plain)).slice(0, 8);
/** Every line that changes, with a little around it. Nothing is left out. */
export function lines(p: string, before: string | null, after: string | null): string {
  const head = `${p}${before === null ? ' (new file)' : after === null ? ' (goes away)' : ''}`, bits = diff(before ?? '', after ?? '');
  return `${head}\n${bits.map((b, i) => { const l = b.text.replace(/\n$/, '').split('\n'); if (b.is !== 'same') return l.map((x) => `${b.is === 'old' ? '-' : '+'} ${x}`).join('\n'); const top = i ? 2 : 0, end = i < bits.length - 1 ? 2 : 0; return (l.length > top + end + 1 ? [...l.slice(0, top), `  … ${l.length - top - end} lines as before …`, ...(end ? l.slice(-end) : [])] : l).map((x) => (x.startsWith('  …') ? x : `  ${x}`)).join('\n'); }).join('\n')}`;
}

export const build = (shop: Shop) => async (crew: Crew): Promise<void> => {
  // The page of the project shows what the lead does, so it hears of every change.
  const c: Crew = { ...crew, set: (id, x) => { crew.set(id, x); if (id.endsWith(':lead')) shop.told((crew.data as Job).project); } }, job = c.data as Job, r = shop.need(job.project), folder = r.kind === 'folder', most = Math.min(12, c.most); r.busy = { missionId: c.id };
  let x = r.rounds.find((y) => y.missionId === c.id); if (!x) { x = { version: r.version, words: job.words, state: 'working', made: Date.now(), from: r.version, files: 0, checks: [], missionId: c.id }; r.rounds.unshift(x); } x.state = 'working'; shop.save(r); c.running(job.words);
  if (folder) c.root.mark({ untrusted: true, private: true, sites: ['laptop'] }); // whoever wrote these files, it was not the owner speaking now
  const lead = c.agent('lead', folder ? 'Reader' : 'Planner', job.words); c.set(lead, { state: 'running', doing: job.mode === 'look' ? 'reading the folder' : 'making a plan', started: Date.now() });
  /** Shows how far a long answer is, a few times a second. */
  const pace = (id: string, what: string) => { let n = 0, at = 0; return (d: string) => { n += d.length; if (Date.now() - at < 700) return; at = Date.now(); c.set(id, { doing: `${what}, about ${Math.round(n / 40)} lines` }); }; };
  /** All files, or the ones that matter when there are too many. */
  const choose = async (files: Files, left: string[]): Promise<{ text: string; keys: string[] }> => {
    const all = Object.keys(files); if (!all.length) return { text: '(no files)', keys: [] }; const names = (l: string[]) => l.map((p) => `${p} (${files[p]!.length} letters)`).join('\n'), rest = left.length ? `\nOther things there, not shown: ${cut(left.join(', '), 3000)}` : ''; let keys = all;
    if (size(files) > READ) { const p = await c.once('pick', lead, () => c.ask(lead, { system: say.picker, input: `THE OWNER WANTS:\n${job.words}\n\n${wrapOutside(cut(names(all), 60_000), 'list of files')}`, schema: say.Pick, tier: 'fast', max: 1500 })), want = p.files.filter((f) => files[f] !== undefined); let n = 0; keys = []; for (const f of [...new Set([...want, ...all.filter((f) => /^(readme[^/]*|package\.json|index\.[a-z]+|main\.[a-z]+)$/i.test(f))])]) { if ((n += files[f]!.length) > READ) { n -= files[f]!.length; continue; } keys.push(f); } }
    return { keys, text: wrapOutside(`${show(files, keys)}${keys.length < all.length ? `\n===== Not shown =====\n${cut(names(all.filter((f) => !keys.includes(f))), 20_000)}` : ''}${rest}`, 'files of the project') };
  };
  /** The writers, side by side. Each answer is kept as soon as it is there. */
  const write = async (parts: Part[], contract: string, files: Files, put: (a: Answer, p: Part) => void, system: string): Promise<void> => {
    const ends = await Promise.allSettled(parts.map(async (p, i) => {
      const id = c.agent(`part-${i + 1}`, p.name, `${p.task}\nFiles: ${p.files.join(', ')}`, lead), mine = p.files.filter((f) => files[f] !== undefined), rest = Object.keys(files).filter((f) => !mine.includes(f)), room = Math.max(0, READ - size(Object.fromEntries(mine.map((f) => [f, files[f]!])))); let n = 0; const near = rest.filter((f) => (n += files[f]!.length) < room);
      const input = `WHAT THE OWNER WANTS:\n${job.words}\n\nCONTRACT FOR ALL:\n${contract || '(none)'}\n\nYOUR TASK (${p.name}):\n${p.task}\n\nYOUR FILES, and no others: ${p.files.join(', ')}\nTHE OTHERS WRITE: ${parts.filter((q) => q !== p).flatMap((q) => q.files).join(', ') || '(nothing)'}${mine.length || near.length ? `\n\nTHE FILES AS THEY ARE NOW:\n${wrapOutside(show(files, [...mine, ...near]), 'files of the project')}` : ''}`;
      c.set(id, { state: 'running', doing: 'starting', started: Date.now() });
      try {
        const ask = (key: string, more = '') => c.once(key, id, () => c.write(id, { system, input: input + more, tier: 'build', max: 32_000, ms: LONG, onText: pace(id, 'writing') })); let a = readAnswer(await ask(`part-${i + 1}`)); const got = new Set([...a.files, ...a.edits].map((f) => safe(f.path, folder)?.toLowerCase())); put(a, p);
        const miss = p.files.filter((f) => !got.has(f.toLowerCase())); if (miss.length && (a.cut || mine.length < p.files.length)) { a = readAnswer(await ask(`part-${i + 1}-b`, `\n\n${[...got].length ? `You already wrote: ${[...got].join(', ')}. ` : 'Your last answer could not be used. '}Still missing: ${miss.join(', ')}. Write only these now, complete, and shorter when they are very long.`)); put(a, p); }
        c.set(id, { state: 'done', doing: undefined, ended: Date.now(), result: p.files.join(', ') });
      } catch (e) { if (waits(e, c.signal)) { c.set(id, { state: 'queued', doing: 'waits' }); throw e; } if (c.signal.aborted) throw e; c.set(id, { state: 'failed', doing: undefined, ended: Date.now(), error: cut(errorText(e), 300) }); throw e; }
    }));
    c.signal.throwIfAborted(); const bad = ends.flatMap((e) => (e.status === 'rejected' ? [e.reason as unknown] : [])), hold = bad.find((e) => waits(e, c.signal)) ?? bad.find((e) => e instanceof BudgetError); if (hold) throw hold; if (bad.length === parts.length) throw bad[0];
  };
  const finish = (state: ProjectRound['state'], o: { md: string; note?: string; title?: string; result?: string }) => { x.state = state; x.note = o.note; r.busy = undefined; shop.save(r); c.done({ title: o.title ?? r.name, md: o.md, source: 'Workshop', result: o.result }); };
  if (folder) return job.mode === 'look' ? look() : change();
  return make();

  /* ---------- a folder that was there before ---------- */
  async function look(): Promise<void> {
    const { files, left } = readAll(r.dir, { folder: true, no: (n) => shop.places.hidden(n) }); if (!Object.keys(files).length) throw new Error('I found no source files in that folder that I can read.');
    const f = await choose(files, left), v = await c.once('look', lead, () => c.ask(lead, { system: say.reader, input: `THE FOLDER: ${r.dir}\n${f.text}`, schema: say.Look, tier: 'build', max: 3000 }));
    r.name = folderName(v.name || r.name); shop.track(r, []); const now = shop.now(r); Object.assign(r.versions.find((y) => y.n === now.n)!, { summary: v.what, how: v.start });
    finish('done', { result: `${f.keys.length} files read`, note: `I read ${f.keys.length} of ${Object.keys(files).length} source files. Nothing was run or changed.`, md: [`# ${r.name}`, v.what, `**How to start it:** ${v.start}`, `## What is where\n\n${list(v.parts.slice(0, 10).map((p) => `**${p.path}**: ${p.what}`))}`, ...(v.watch_out.length ? [`## Worth a look\n\n${list(v.watch_out.slice(0, 6))}`] : []), ...(v.ideas.length ? [`## What I could change\n\n${list(v.ideas.slice(0, 4))}\n\nSay which one, and I show you every changed line before anything is saved.`] : []), `*I read ${f.keys.length} of ${Object.keys(files).length} source files in ${r.dir}. I ran nothing and changed nothing.*`].join('\n\n') });
  }
  async function change(): Promise<void> {
    const { files, left } = readAll(r.dir, { folder: true, no: (n) => shop.places.hidden(n) }), f = await choose(files, left), plan = await c.once('plan', lead, () => c.ask(lead, { system: say.folderPlanner + c.guide('change'), input: `THE OWNER WANTS:\n${job.words}\n\nTHE FOLDER: ${r.dir}\n${f.text}`, schema: say.FolderPlan, tier: 'build', max: 3000 }));
    const parts = share(plan.parts, 4, true); if (plan.cannot?.trim() || !parts.length) return finish('failed', { note: plan.cannot?.trim() || 'I found nothing to change for that.', md: `# ${r.name}\n\nI changed nothing. ${plan.cannot?.trim() || 'I found nothing to change for that.'}` });
    c.running(plan.title || job.words); c.set(lead, { doing: `${parts.length} ${parts.length === 1 ? 'agent writes' : 'agents write'} the change` }); let next: Files = { ...files }, problems: string[] = []; const was = new Set(await faults(files, { kind: 'folder' })), use = (a: Answer, only?: string[]) => { const o = apply(next, a, { only, folder: true }); next = o.files; problems.push(...o.problems); };
    await write(parts, plan.contract, files, (a, p) => use(a, p.files), say.folderWriter);
    for (let go = 1; go <= 2; go++) {
      const bad = [...problems, ...(await faults(next, { kind: 'folder' })).filter((y) => !was.has(y))]; if (!bad.length) break; if (go === 2) { problems = bad; break; } problems = []; const fixer = c.agent('fixer', 'Repairer', 'Repair what could not be put into the files.', lead); c.set(fixer, { state: 'running', doing: 'repairing', started: Date.now() }); const own = [...new Set(parts.flatMap((p) => p.files))];
      const t = await c.once('mend', fixer, () => c.write(fixer, { system: say.mender, input: `THE OWNER WANTS:\n${job.words}\n\nPLAN:\n${plan.summary}\n${parts.map((p) => `- ${p.task} (${p.files.join(', ')})`).join('\n')}\n\nWHAT IS WRONG:\n${wrapOutside(list(bad), 'checks')}\n\nTHE FILES NOW:\n${wrapOutside(show(next, own), 'files of the project')}`, tier: 'build', max: 16_000, ms: LONG, onText: pace(fixer, 'repairing') })); use(readAnswer(t), own); c.set(fixer, { state: 'done', doing: undefined, ended: Date.now() });
    }
    const paths = Object.keys(next).filter((p) => next[p] !== files[p]).sort(); if (!paths.length) return finish('failed', { note: 'The agents changed nothing.', md: `# ${r.name}\n\nNothing was changed. ${problems[0] ?? ''}` });
    const text = paths.map((p) => lines(p, files[p] ?? null, next[p]!)).join('\n\n'); if (text.length > 120_000) throw new Error('The change became too big to read through. Ask for a smaller step.');
    // The yes is for exactly these texts, on top of exactly these files.
    const state = () => JSON.stringify(paths.map((p) => shop.texts.now(r.dir, p))), act = () => ({ tool: 'change_folder', args: { folder: r.dir, files: paths.map((p) => ({ path: p, text: next[p]! })) }, risk: 3 as const, kind: 'write' as const, reversible: true, binding: state(), preview: `${plan.summary}\n\nFolder: ${r.dir}\n${paths.length} ${paths.length === 1 ? 'file' : 'files'}. A line with - goes, a line with + comes.\nI did not run any of it.${problems.length ? `\n\nNot solved:\n${list(problems)}` : ''}${plan.open.length ? `\n\nGood to know:\n${list(plan.open)}` : ''}\n\n${text}` });
    c.set(lead, { doing: 'waiting for your yes' }); const a = act(); if (a.binding !== JSON.stringify(paths.map((p) => files[p] ?? null))) throw new Error('The files changed while I was working. Ask again, so I start from the new ones.');
    try { await shop.c.gate.execute(a, { runId: c.root.id, origin: c.root.origin, labels: c.root.labels, signal: c.signal, agentId: lead }, () => { shop.track(r, paths); shop.put(r, x!, Object.fromEntries(paths.map((p) => [p, next[p]!])), {}); }, { title: `Change ${paths.length === 1 ? 'this file' : `these ${paths.length} files`}?`, recheck: act, ttlMs: 30 * 60_000 }); }
    catch (e) { if (!(e instanceof GateRefused) || c.signal.aborted) throw e; return finish('refused', { note: e.code === 'owner' ? 'You said no, so nothing was changed.' : `Nothing was changed. ${e.message}`, md: `# ${r.name}\n\nNothing was changed. ${e.code === 'owner' ? 'You said no.' : e.message}` }); }
    finish('done', { note: 'I did not run it. Undo brings the old files back.', result: `${paths.length} files changed`, md: [`# ${r.name}`, plan.summary, `Changed: ${paths.join(', ')}`, ...(problems.length ? [`## Not solved\n\n${list(problems)}`] : []), ...(plan.open.length ? [`## Good to know\n\n${list(plan.open)}`] : []), '*I did not run any of it, so please try it. You can undo it in Workshop.*'].join('\n\n') });
  }

  /* ---------- something Jarvis makes ---------- */
  async function make(): Promise<void> {
    const from = r.versions.find((v) => v.n === x!.from) ?? { n: 0, ...EMPTY }, old = shop.texts.files(from.files), also = shop.others(r), fresh = !from.n, f = fresh ? undefined : await choose(old, also);
    const plan = await c.once('plan', lead, async () => {
      const p = await c.ask(lead, { system: (fresh ? say.planner(most) : say.changer(most)) + c.guide(fresh ? 'build' : 'change'), input: fresh ? `THE OWNER WANTS:\n${job.words}` : `THE OWNER WANTS:\n${job.words}\n\nPROJECT: ${r.name} (${r.kind}), entry ${from.entry}\nWHAT IT IS: ${from.summary}\nHOW TO USE IT: ${from.how}\nOLD CONTRACT:\n${from.contract}\n\nOLD CHECKS:\n${JSON.stringify(from.checks)}\n\n${f!.text}`, schema: say.Plan, tier: 'build', max: 14_000, ms: LONG });
      const kind = fresh ? p.kind : r.kind as 'page' | 'program', entry = fresh ? safe(p.entry) ?? (kind === 'page' ? 'index.html' : 'main.mjs') : from.entry, parts = share(p.parts, most); if (parts.length && fresh && !parts.some((q) => q.files.some((y) => y.toLowerCase() === entry.toLowerCase()))) parts[0]!.files.unshift(entry);
      return { ...p, kind, entry, parts };
    });
    // "Go on" can mean that only the test is missing.
    const only = !plan.parts.length && !fresh && job.words.startsWith('This was begun'); if (plan.cannot?.trim() || (!plan.parts.length && !only)) { const why = plan.cannot?.trim() || 'I could not make a plan for that.'; return finish('failed', { note: why, md: `# ${r.name}\n\n${why}` }); }
    if (fresh && !r.dir) { r.name = folderName(plan.title); r.kind = plan.kind; r.dir = shop.newDir(r.name); shop.save(r); } else if (plan.title.trim() && fresh) r.kind = plan.kind;
    c.running(fresh ? r.name : `${r.name}: ${job.words}`); if (!only) c.set(lead, { doing: `${plan.parts.length} ${plan.parts.length === 1 ? 'agent writes' : 'agents write'}` });
    const page = r.kind === 'page', dropped: string[] = []; let checks: ProjectCheck[] = [...from.checks.filter((k) => !plan.drop_checks.includes(k.name)), ...(page ? plan.page_checks.filter((k) => k.name.trim() && k.steps.length).slice(0, 8) : goodChecks(plan.program_checks))].filter((k, i, l) => l.findIndex((y) => y.name === k.name) === i).slice(-14);
    const meta = () => ({ contract: plan.contract || from.contract, checks, summary: fresh ? plan.summary : from.summary, how: plan.how || from.how, entry: plan.entry, open: plan.open }); let files: Files = { ...old }, problems: string[] = [];
    const use = (a: Answer, only?: string[]) => { const o = apply(files, a, { only }); files = o.files; problems.push(...o.problems); if (o.touched.length) shop.put(r, x!, files, meta()); };
    if (!only) await write(plan.parts, meta().contract, old, (a, p) => use(a, p.files), say.writer); if (!Object.keys(files).length) throw new Error('The agents wrote no files.');

    // Now it has to prove itself. A program is new code on this computer, so the first run asks.
    const test = c.agent('tester', 'Tester', page ? 'Open the page in a hidden browser without internet, use it, and look at it.' : 'Run the program with made-up files.', lead); c.set(lead, { doing: 'waiting for the tester' }); let blind = '';
    const allowed = async (): Promise<boolean> => {
      if (page || r.mayRun) return true; if (!checks.length) { blind = 'There was no check I could use.'; return false; }
      try { await shop.c.gate.execute({ tool: 'test_project', args: { project: r.id, name: r.name, folder: r.dir }, risk: 3, kind: 'shell', reversible: false, preview: `May I try the program "${r.name}" that I just wrote?\n\nI run it with made-up files in an empty folder, never with yours. This yes counts for all tests of this project, also after changes. Starting it for real asks you again.\n\nWhat it could do on this computer during a test:\n${list(shop.box.walls('closed'))}\n- It ends after 30 seconds, and may use 512 MB of memory at most.` }, { runId: c.root.id, origin: c.root.origin, labels: c.root.labels, signal: c.signal, agentId: test }, () => { r.mayRun = true; shop.save(r); }, { title: 'Try the new program?', ttlMs: 30 * 60_000 }); return true; }
      catch (e) { if (!(e instanceof GateRefused) || c.signal.aborted) throw e; blind = e.code === 'owner' ? 'You did not want a test run, so nobody has tried it yet.' : 'Nobody answered the question about a test run, so nobody has tried it yet.'; return false; }
    };
    type Seen = { results: CheckResult[]; picture?: string; more?: string[]; moves?: number; blind?: string };
    const look = async (key: string): Promise<Seen> => { const slip = problems.splice(0), s = await c.once(key, test, () => trial(slip)); /* taken out also when this step was done before a break */ blind = s.blind ?? ''; return s; }, trial = async (slip: string[]): Promise<Seen> => {
      delete files[KIT]; if (page && wantsKit(files)) { put(r.dir, KIT, await kit()); if (!also.includes(KIT)) also.push(KIT); } // our own three.js, never one that an agent wrote
      c.set(test, { state: 'running', doing: 'reading the code', started: Date.now() }); const slips = [...slip, ...(await faults(files, { kind: page ? 'page' : 'program', entry: plan.entry, also }))]; const first: CheckResult = { name: 'The code is complete and can be read', ok: !slips.length, ...(slips.length ? { detail: slips.join('\n') } : {}) };
      if (slips.length && !page) return { results: [first, ...checks.map((k) => ({ name: k.name, ok: false, detail: 'Not tried, because the code has mistakes.' }))] }; if (!(await allowed())) return { results: [first], blind }; const note = (s: string) => c.set(test, { state: 'running', doing: `trying: ${s}` }); let t: Tried;
      try { t = page ? await tryPage({ files, dir: r.dir, also, entry: plan.entry, checks: checks as never, signal: c.signal, note }) : await tryProgram(shop.box, { files, entry: plan.entry, checks: checks as ProgramCheck[], signal: c.signal, note }); } catch (e) { c.signal.throwIfAborted(); t = { results: [], blind: errorText(e) }; } 
      const picture = t.picture && shop.c.artifacts.save({ name: `${r.name}.jpg`, mime: 'image/jpeg', data: Buffer.from(t.picture, 'base64') }).id, more = (t.more ?? []).map((m, i) => shop.c.artifacts.save({ name: `${r.name} ${i + 2}.jpg`, mime: 'image/jpeg', data: Buffer.from(m, 'base64') }).id); return { results: [first, ...t.results], ...(picture ? { picture } : {}), ...(more.length ? { more } : {}), ...(t.moves === undefined ? {} : { moves: t.moves }), ...(t.blind ? { blind: t.blind } : {}) };
    };
    const line = (k: CheckResult): string => `${k.name}: ${k.detail ?? 'failed'}`, bad = (s: Seen) => s.results.filter((k) => !k.ok), keep = (s: Seen) => { x!.checks = s.results; shop.put(r, x!, files, { ...meta(), ...(s.picture ? { picture: s.picture } : {}) }); };
    /** Several things are wrong: each gets an agent of its own, all at the same time, and everybody knows what the others do. They change only what belongs to their own thing, and those changes are put into the files one after the other. */
    const mend = async (key: string, found: string[], before = ''): Promise<void> => {
      const n = Math.min(4, found.length, most), groups = Array.from({ length: n }, (_, i) => found.filter((_, k) => k % n === i)); c.set(lead, { doing: n > 1 ? `waiting for ${n} repairs` : 'waiting for the repair' }); const now = { ...files }; if (n < 2) return fix(key, 'fixer', before + list(found), now);
      const ends = await Promise.allSettled(groups.map((g, i) => fix(`${key}-p${i + 1}`, `fixer-${i + 1}`, `${before}${list(g)}\n\nOther agents repair these at this moment, so leave them alone:\n${list(groups.filter((_, k) => k !== i).flat())}\nUse EDIT with short OLD pieces, never a whole FILE that is there already, or the work of the others is lost.`, now))); c.signal.throwIfAborted();
      const bad = ends.flatMap((e) => (e.status === 'rejected' ? [e.reason as unknown] : [])), hold = bad.find((e) => waits(e, c.signal)) ?? bad.find((e) => e instanceof BudgetError); if (hold) throw hold; if (bad.length === n) throw bad[0];
    };
    const fix = async (key: string, who: string, what: string, files: Files): Promise<void> => {
      const id = c.agent(who, 'Repairer', 'Repair what the tester found.', lead); c.set(id, { state: 'running', doing: 'repairing', started: Date.now() });
      const t = await c.once(key, id, () => c.write(id, { system: say.mender, input: `WHAT THE OWNER WANTS:\n${job.words}\n\nCONTRACT:\n${meta().contract}\n\nTHE CHECKS:\n${JSON.stringify(checks)}\n\nWHAT WAS FOUND:\n${wrapOutside(what, 'tester')}\n\nTHE FILES:\n${wrapOutside(size(files) > READ * 1.5 ? `${show(files, Object.keys(files).filter((p, i, l) => l.slice(0, i + 1).reduce((n, q) => n + files[q]!.length, 0) < READ * 1.5))}\nNot shown: ${Object.keys(files).join(', ')}` : show(files), 'files of the project')}`, tier: 'build', max: 20_000, ms: LONG, onText: pace(id, 'repairing') })), a = readAnswer(t);
      // An agent may say that a check is wrong. It is then left out, and the owner reads that. Never more than half of them.
      for (const w of a.wrong) { if (dropped.length + 1 > Math.max(1, Math.floor((checks.length + dropped.length) / 2))) break; const k = checks.find((y) => y.name.trim() === w.name.trim()); if (k) { checks = checks.filter((y) => y !== k); dropped.push(`${k.name}: ${w.why.replace(/\s+/g, ' ')}`); } } use(a); c.set(id, { state: 'done', doing: undefined, ended: Date.now() });
    };
    let seen = await look('check-0'), best = { files, checks, seen, n: dropped.length }; keep(seen);
    for (let go = 1; go <= ROUNDS && bad(seen).length; go++) { await mend(`fix-${go}`, bad(seen).map(line)); seen = await look(`check-${go}`); keep(seen); if (bad(seen).length <= bad(best.seen).length) best = { files, checks, seen, n: dropped.length }; }
    if (best.seen !== seen) back(); function back(): void { ({ files, checks, seen } = best); dropped.length = best.n; keep(seen); }
    // Code cannot see whether it looks right, so an agent looks at the picture. Two rounds at most, and only when they do no harm.
    for (let go = 1; page && go <= 2 && seen.picture && !bad(seen).length; go++) { let better = false; const again = go > 1 ? `-${go}` : '';
      const pic = shop.c.artifacts.read(seen.picture)?.toString('base64'), pics = pic ? [pic, ...(seen.more ?? []).flatMap((m) => shop.c.artifacts.read(m)?.toString('base64') ?? [])] : [], still = seen.moves !== undefined && seen.moves < STILL && !PLAIN.test(job.words), judged = pic && await c.once(`eyes${again}`, test, async () => {
        c.set(test, { state: 'running', doing: 'three testers look at the page' }); const input = `The owner wanted: ${job.words}\nThe idea: ${plan.contract.slice(0, 5000)}${seen.moves === undefined ? '' : `\nMeasured while scrolling through it: ${seen.moves} things on the page moved.`}`;
        return jury(async (k) => {
          const id = c.agent(`eyes-${k.tier}`, k.name, 'Look at the picture of the page as a strict tester.', test); c.set(id, { state: 'running', doing: 'looking at the page', started: Date.now() });
          try { const y = await c.ask(id, { system: say.eyes, input, images: pics.map((data) => ({ type: 'image' as const, mediaType: 'image/jpeg', data })), schema: say.Eyes, tier: k.tier, own: true, max: 700 }); c.set(id, { state: 'done', doing: undefined, ended: Date.now(), result: y.ok ? 'Looks right.' : cut(y.problems.join('; '), 300) }); return y; }
          catch (e) { c.set(id, { state: 'failed', doing: undefined, ended: Date.now(), error: cut(errorText(e), 200) }); throw e; }
        }, (e) => waits(e, c.signal) || e instanceof BudgetError || c.signal.aborted);
      }).catch((e: unknown) => { if (e instanceof BudgetError) return undefined; throw e; });
      const v = still ? { ok: false, problems: [`Hardly anything moves: only ${seen.moves} things while somebody scrolled from top to bottom. Build the motion the contract describes: a first scene that lives by itself, every section coming into view in its own way, layers that follow the scroll, and an answer to the pointer.`, ...(judged && !judged.ok ? judged.problems : [])] } : judged;
      if (v && !v.ok && v.problems.length) { try { await mend(`fix-look${again}`, v.problems.slice(0, 6), 'The checks passed, but in the picture somebody sees:\n'); seen = await look(`check-look${again}`); if (bad(seen).length) back(); else { better = true; best = { files, checks, seen, n: dropped.length }; keep(seen); } } catch (e) { if (!(e instanceof BudgetError)) throw e; back(); } }
      if (!better) break;
    }
    const wrong = bad(seen), good = seen.results.length - wrong.length, sure = !wrong.length && !blind; c.set(test, { state: 'done', doing: undefined, ended: Date.now(), result: blind || `${good} of ${seen.results.length} checks passed.` });
    const v = shop.now(r), note = blind || (wrong.length ? `${wrong.length} of ${seen.results.length} checks still fail. Press Go on to let me try again, or say what you see.` : undefined);
    const md = [`# ${r.name}`, fresh ? v.summary : plan.summary, `**How to use it:** ${v.how}`, sure ? `I tried it myself: all ${seen.results.length} checks passed.` : `**Not proven:** ${blind || `${wrong.length} of ${seen.results.length} checks still fail.`}`, ...(wrong.length ? [list(wrong.map((k) => `${k.name}: ${cut(k.detail ?? '', 300)}`))] : []), ...(plan.open.length ? [`## You should know\n\n${list(plan.open.slice(0, 10))}`] : []), ...(dropped.length ? [`## Checks I left out\n\n${list(dropped)}`] : []), `*It is in ${r.dir}. Say what should be different, or undo it in Workshop.*`].join('\n\n');
    finish(sure ? 'done' : 'unsure', { md, note, result: sure ? 'It works.' : 'It is there, but not proven.' }); shop.c.bus.emit({ type: 'notice', level: sure ? 'info' : 'warn', text: `${r.name} is ${sure ? 'ready' : 'there, but not everything is proven'}.` });
    // Show it, unless Jarvis or the owner is in the middle of something on the screen.
    if (page && shop.c.services.tryGet('screen')?.status().state !== 'running') try { await shop.c.gate.execute({ tool: 'open_project', args: { project: r.id }, risk: 1, kind: 'local', reversible: true, preview: `Open ${r.name}` }, { runId: c.root.id, origin: c.root.origin, labels: c.root.labels, signal: c.signal }, () => shop.open(r)); } catch (e) { shop.c.log.info('project not opened', errorText(e)); }
  }
};
export type { Rec };
