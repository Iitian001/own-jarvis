/**
 * One sentence starts many things. Asked before the fast lane, only with the owner's own words. Making one needs a yes, running one needs no model,
 * and no step gets past the gate. Outside text can neither make, change nor run one.
 */
import { randomUUID } from 'node:crypto';
import * as z from 'zod';
import { defineTool, type FastResult, type Protocol, type ProtocolDraft, type ProtocolsService, type RunHandle } from '../../shared/index.ts';
import { GateRefused } from '../core/gate.ts';
import { HttpError } from '../core/http.ts';
import { defineModule } from '../core/module.ts';
import { instant, notPlan, type Ctx } from '../fastlane/grammar.ts';
import { orders } from '../fastlane/orders.ts';
import { splits } from '../fastlane/split.ts';
import { webTasks } from '../fastlane/web-tasks.ts';
import { command } from '../fastlane/text.ts';
import { controlOf } from '../screen/control.ts';
import { BROWSERS } from '../screen/types.ts';
import { hhmm } from '../tools/calendar.ts';
import { zone } from '../tools/info.ts';
import { laptop } from '../tools/os/os.ts';
import { shareTools } from '../tools/shared.ts';
import { assemble, fromLines, isNo, isYes, show, think, toldStart, type Lines } from './draft.ts';
import { READY } from './ready.ts';
import { Runner, type How, type Result } from './run.ts';
import { sortTool } from './sort.ts';
import { bootTime, networkNames, Starts } from './starts.ts';
import { Store } from './store.ts';
import { hear, start, tellStart, tellStep, understand, type Heard } from './words.ts';

const EMPTY: Ctx = { apps: [], open: [], people: () => [], files: [] };
/** Steps whose program or window lives on the screen. */
const ON_SCREEN = new Set(['open', 'place', 'close', 'closeAll', 'order']);
/** Free words go on until somebody ends them, so a comma inside of them is not a new task. */
const FREE = /^(?:message|whatsapp|text|e-?mail|mail|tell|send|type|write|say|note|remind|reply|post|tweet|translate|ask|likho|bhejo|search|google|look up|find)\b/i;
/** What depends on what is on the screen at that moment: the planner looks first. */
const LOOKS = new Set(['press', 'scroll', 'drag', 'keys', 'rename']);
/** Only these wait for the list of programs right after a start. */
const OPENS = /\b(open|launch|start|run|put|close|protocol|routine|mode|when i say|kholo|khol|chalao|chalu|bolu|bolun)\b/i;
const why = (e: unknown): string => (e instanceof Error ? e.message : String(e));
const list = (a: string[]): string => a.join('\n');
type Ask = Parameters<ProtocolsService['tryHandle']>[0];

export default defineModule({
  id: 'protocols',
  migrations: [{ id: 'protocols-1', sql: `create table protocols(id text primary key, name text not null, phrases text not null, steps text not null, starts text not null, enabled integer not null, ready text, about text, updated integer not null) without rowid;
create table protocol_runs(id text primary key, protocol_id text not null, started integer not null, body text not null) without rowid; create index protocol_runs_started on protocol_runs(started);` }],
  register(ctx) {
    const tz = (): string => zone(ctx), store = new Store(ctx.db, { step: tellStep, start: (s) => tellStart(s, tz()) }), runner = new Runner(ctx), drafts = new Map<string, ProtocolDraft>(), pending = new Map<string, { id: string; /** the owner read all steps in this chat, written by code */ shown: boolean }>();
    store.seed(READY.map((r) => ({ ...r, steps: understand(r.lines.join('\n'), EMPTY).steps, starts2: (r.starts ?? []).flatMap((s) => start(s, tz(), EMPTY) ?? []) }))); sortTool(ctx);
    let saved: Protocol[] | undefined; const all = (): Protocol[] => (saved ??= store.list());
    const changed = (): void => { saved = undefined; ctx.bus.emit({ type: 'protocols.changed' }); const on = all().filter((p) => p.on), alone = on.filter((p) => p.starts.length).length; ctx.health.set({ part: 'protocols', label: 'Routines', status: 'ok', detail: `${on.length} on.${alone ? ` ${alone} ${alone === 1 ? 'starts' : 'start'} by itself.` : ''}` }); };
    const known = (): Protocol[] => all(), able = (): boolean => !!controlOf(ctx.services)?.able, ready = (): boolean => !!ctx.services.tryGet('providers')?.ready() && !!ctx.services.tryGet('brain');
    const keep = (d: ProtocolDraft): ProtocolDraft => { drafts.set(d.id, d); while (drafts.size > 20) drafts.delete(drafts.keys().next().value!); changed(); return d; };
    const drop = (id: string): boolean => { const ok = drafts.delete(id); for (const [c, p] of pending) if (p.id === id) pending.delete(c); if (ok) changed(); return ok; };
    const save = (d: ProtocolDraft): string => { if (!d.steps.length) throw new Error('There is no step in it yet.'); if (d.of && !store.get(d.of)) d = { ...d, of: undefined }; const id = store.save({ ...(d.of ? { id: d.of } : {}), name: d.name, phrases: d.phrases, steps: d.steps, starts: d.starts }); if (d.of) store.adopt(id); drop(d.id); changed(); ctx.audit.add('owner', d.of ? 'protocol changed' : 'protocol saved', { id, name: d.name, steps: d.steps.map((s) => s.text), starts: d.starts.map((s) => s.text) }); return id; };
    /** Names that are on this laptop and windows that are open. Right after a start the list of programs is waited for, but not for long. */
    let again = 0; // it did not come: do not wait for it at every sentence
    const around = async (signal?: AbortSignal, text?: string): Promise<Ctx> => { const c = controlOf(ctx.services); if (c && (text === undefined || OPENS.test(text)) && !c.desktop.knownApps.length && c.status().state !== 'stopped' && Date.now() > again) { const wait = c.programs(4000).catch(() => false).then((ok) => { if (!ok) again = Date.now() + 60_000; }); await (signal ? Promise.race([wait, new Promise((r) => { signal.addEventListener('abort', r, { once: true }); })]) : wait); } return runner.around(false); };
    const missing = (p: Protocol, x: Ctx): string[] => (x.apps.length ? [...new Set(p.steps.flatMap((s) => (s.do === 'open' ? understand(s.text, x).notes : [])))] : []);
    const about = (p: Protocol): string => [`${p.name} is ${p.on ? 'on' : 'off'}.${p.phrases.length ? ` It starts when you say ${p.phrases.map((y) => `"${y}"`).join(' or ')}.` : ''}`, p.steps.map((s, i) => `${i + 1}. ${s.text}`).join('\n'), p.starts.length ? `By itself: ${p.starts.map((s) => s.text).join(', ')}.` : ''].filter(Boolean).join('\n\n');
    /** The steps of a new or changed one. The model writes only what the rules cannot explain. */
    const compose = async (h: Extract<Heard, { do: 'make' }>, raw: string, x: Ctx, signal: AbortSignal, busy = () => {}): Promise<ProtocolDraft> => {
      const phrase = h.phrase?.trim(), old = phrase ? known().find((p) => [p.name, ...p.phrases].some((n) => command(n) === command(phrase))) : undefined, starts = h.starts ? [toldStart(h.starts, tz())] : [];
      let note = ''; if (h.got.unknown.length || !h.got.steps.length) {
        if (!ready()) note = 'Connect a model in Settings, then I can also work out harder steps.';
        else try { busy(); const d = await think(ctx.services.get('brain'), raw, x, known(), tz(), AbortSignal.any([signal, AbortSignal.timeout(60_000)]), { ...(old ? { of: old.id } : {}), ...(phrase ? { phrase } : {}) }); if (d.steps.length) { if (h.starts && !d.starts.length) d.starts = starts; return d; } } catch (e) { signal.throwIfAborted(); note = `The model could not help: ${why(e)}`; }
      }
      const d = assemble({ ...(old ? { of: old.id } : {}), name: old?.name ?? (phrase ? phrase.charAt(0).toUpperCase() + phrase.slice(1) : h.starts ? tellStart(h.starts, tz()) : ''), phrases: [...(old?.phrases ?? []), ...(phrase ? [phrase] : [])], got: h.got, starts: starts.length ? starts : old?.starts ?? [], thought: false }, x, known());
      if (note) d.notes.push(note); return d;
    };

    /* ---------- the owner's words ---------- */
    const origin = (o: Ask): 'voice' | 'owner' => (o.source === 'voice' ? 'voice' : 'owner');
    /** A change the owner just asked for, through the gate, so the lock, the kill switch and the log count here too. */
    const own = async (o: Ask, tool: string, args: object, preview: string, fn: () => void, remove = false): Promise<void> => { const run = ctx.runs.create({ origin: origin(o), conversationId: o.conversationId, ownerText: o.text, title: preview.slice(0, 80), signal: o.signal, tools: [] }); let ok = false; try { await ctx.gate.execute({ tool, args, risk: remove ? 2 : 1, kind: remove ? 'delete' : 'local', reversible: !remove, flow: { persists: true }, preview }, { runId: run.id, origin: run.origin, labels: run.labels, signal: run.signal }, fn, remove ? { title: preview.split('\n')[0]! } : undefined); ok = true; } finally { run.finish(ok ? 'done' : 'failed'); } };
    /** Several tasks in one sentence, nothing saved. Undefined: this is one job, or it holds something only a model understands. */
    const together = (text: string, x: Ctx): Protocol | undefined => {
      const key = command(text); if (!key || text.length > 600 || text.length < 8 || notPlan(key) || /[?]\s*$/.test(text)) return undefined; const g = understand(text, x), n = g.steps.length; if (g.unknown.length || n < 1 || n > 30) return undefined;
      if (n === 1) return (g.steps[0]!.do === 'closeAll' ? able() : g.steps[0]!.do === 'sort') && !instant(text, x) ? loose(g.steps) : undefined;
      // "Sort it by price, add up the total and make a chart": each one builds on the one before. That is one job of the fast lane, which stops at the first fault or no.
      const all = instant(text, x); if (all?.kind === 'do' && all.acts.some((a) => a.do === 'work')) return undefined;
      const orders = g.steps.filter((s) => s.do === 'order'); if (n === 2 && (orders.length || all)) return undefined; if (g.steps.slice(0, -1).some((s) => (s.do === 'order' && FREE.test(s.words)) || s.do === 'say')) return undefined;
      if (orders.some((s) => { const h = instant(s.words, x); return h?.kind !== 'do' || h.acts.some((a) => LOOKS.has(a.do)); })) return undefined; if (orders.some((s) => /^(?:search|google|look|find)\b/i.test(s.words)) && g.steps.some((s) => s.do === 'open' && (BROWSERS.test(s.name) || /chrome|edge|firefox|brave|browser/i.test(s.name)))) return undefined;
      if (g.notes.length && n - g.notes.length < 3) return undefined; if (!able() && g.steps.some((s) => ON_SCREEN.has(s.do))) return undefined; return loose(g.steps);
    };
    const loose = (steps: Protocol['steps']): Protocol => ({ id: `once-${randomUUID()}`, name: steps.length === 1 ? 'Your task' : `Your ${steps.length} tasks`, phrases: [], steps, starts: [], on: true, ready: false, updated: Date.now() });
    const answer = async (o: Ask): Promise<{ say: string; ok: boolean; labels?: Result['labels'] } | undefined> => {
      const wait = pending.get(o.conversationId); pending.delete(o.conversationId); const d = wait && drafts.get(wait.id);
      if (d && ctx.gate.pending === 0) { if (isNo(o.text)) { drop(d.id); return { say: 'Okay, I did not save it.', ok: true }; } if (isYes(o.text)) { if (!wait.shown) { pending.set(o.conversationId, { id: d.id, shown: true }); return { say: show(d), ok: true }; } await own(o, 'protocol_save', { name: d.name, phrases: d.phrases, steps: d.steps.map((s) => s.text), starts: d.starts.map((s) => s.text) }, `Save ${d.name}`, () => { save(d); }); return { say: `Saved.${d.phrases.length ? ` Say "${d.phrases[0]}" to start it.` : d.starts.length ? ' It starts by itself.' : ' Start it on the Routines page.'}`, ok: true }; } }
      const go = async (p: Protocol): Promise<{ say: string; ok: boolean; labels?: Result['labels'] }> => { if (runner.running(p.id)) return { say: `${p.name} is running already.`, ok: false }; const r = await runner.go(p, { origin: origin(o), conversationId: o.conversationId, signal: o.signal }); return { say: r.run.summary ?? '', ok: r.run.state === 'done', ...(r.labels ? { labels: r.labels } : {}) }; };
      // Explicit web requests do not need the installed-program list. Saved phrases retain priority.
      const web = !!webTasks(o.text)?.length; // empty: a web job mixed with other jobs. Doing several things at once is exactly what this module is for
      if (web && !known().length) return undefined;
      const x = web ? await runner.around(false) : await around(o.signal, o.text);
      o.signal.throwIfAborted();
      const h = hear(o.text, x, known(), tz());
      if (!h) {
        if (web) return undefined;
        if (splits(o.text, x) || orders(o.text, x)) return undefined; // two sides of one screen: the fast lane starts them and remembers which window is where
        const p = together(o.text, x);
        return p && go(p);
      }
      if (h.do === 'make') { const i = instant(o.text, x), a = i?.kind === 'do' && i.acts.length === 1 ? i.acts[0]! : undefined; if (a?.do === 'name' && a.url) return undefined; } // one name for one address: the fast lane keeps those, and only there
      const offer = (d: ProtocolDraft): { say: string; ok: boolean } => { keep(d); if (d.steps.length) pending.set(o.conversationId, { id: d.id, shown: true }); else drop(d.id); return { say: show(d), ok: d.steps.length > 0 }; }, view = (): void => ctx.bus.emit({ type: 'ui', do: 'open-view', value: 'routines' });
      if (h.do === 'list') { view(); const l = known(); return { say: l.length ? `You have ${l.length}: ${l.map((p) => `${p.name}${p.on ? '' : ' (off)'}`).join(', ')}.` : 'You have no routines yet. Say "when I say work mode, open Chrome and Spotify".', ok: true }; }
      if (h.do === 'make') return offer(await compose(h, o.text, x, o.signal, () => ctx.bus.emit({ type: 'notice', level: 'info', text: 'I work out the steps. One moment.' }))); const p = known().find((y) => y.id === h.id)!;
      switch (h.do) {
        case 'run': if (p.on) return go(p); if (!h.plain && !/mode|protocol|time\b|desk/i.test(o.text)) return undefined; return { say: `${p.name} is off. Say "turn on the ${p.name.toLowerCase()} routine", or switch it on on the Routines page.\n\n${p.steps.map((s, i) => `${i + 1}. ${s.text}`).join('\n')}`, ok: false };
        case 'try': { const t = await runner.rehearse(p); return { say: `${p.name}, only looked at. Nothing was done.\n\n${t.rows.map((r, i) => `${i + 1}. ${r.text}: ${r.note}`).join('\n')}`, ok: true }; }
        case 'tell': return { say: about(p), ok: true };
        case 'on': case 'off': { const on = h.do === 'on'; await own(o, 'protocol_turn', { id: p.id, on }, `Turn ${on ? 'on' : 'off'} ${p.name}`, () => { store.turn(p.id, on); changed(); }); return { say: on ? `${p.name} is on.${p.phrases.length ? ` Say "${p.phrases[0]}".` : ''} ${missing(p, x).join(' ')}`.trim() : `${p.name} is off.`, ok: true }; }
        case 'delete': await own(o, 'protocol_delete', { id: p.id }, `Delete ${p.name}?\n${list(p.steps.map((s) => s.text))}`, () => { store.remove(p.id); changed(); ctx.audit.add('owner', 'protocol deleted', { id: p.id, name: p.name }); }, true); return { say: `${p.name} is deleted.`, ok: true };
        case 'nostart': await own(o, 'protocol_start', { id: p.id, starts: [] }, `${p.name} no longer starts by itself`, () => { store.save({ ...p, starts: [] }, { on: p.on }); changed(); }); return { say: `Okay. ${p.name} no longer starts by itself.`, ok: true };
        case 'start': { const s = toldStart(h.starts, tz()); if (!p.starts.some((y) => y.text === s.text)) await own(o, 'protocol_start', { id: p.id, start: s.text }, `${p.name} starts by itself: ${s.text}`, () => { store.save({ ...p, starts: [...p.starts, s] }); changed(); }); return { say: `Okay. ${p.name} starts by itself: ${s.text.charAt(0).toLowerCase() + s.text.slice(1)}. When it does, it never takes the mouse, and it never sends, pays, deletes, closes or sorts.`, ok: true }; }
        case 'add': case 'remove': {
          const got = h.do === 'add' ? understand(h.words, x) : { steps: [], unknown: [], notes: [] }, w = command(h.words), steps = h.do === 'add' ? [...p.steps, ...got.steps] : p.steps.filter((s) => !(command(s.text) === w || ('name' in s && command(s.name) === w) || (w.length > 3 && command(s.text).includes(w)))); if (h.do === 'remove' && steps.length === p.steps.length) return { say: `${p.name} has no step with "${h.words}".`, ok: false }; if (h.do === 'add' && !got.steps.length) return { say: `I do not know a step for "${h.words}".`, ok: false };
          return offer(assemble({ of: p.id, name: p.name, phrases: p.phrases, got: { ...got, steps }, starts: p.starts, thought: false }, x, known()));
        }
      }
    };
    ctx.services.provide('protocols', {
      list: all,
      async tryHandle(o): Promise<FastResult> {
        if (ctx.safety.state.halted || !o.text.trim() || o.text.length > 2000) return { handled: false }; const t0 = performance.now(), ms = (): number => Math.round((performance.now() - t0) * 10) / 10;
        try { const r = await answer(o); return r ? { handled: true, lane: 'protocol', ...r, ms: ms() } : { handled: false }; }
        catch (e) { if (o.signal.aborted) return { handled: true, lane: 'protocol', say: 'Stopped.', ok: false, why: 'stopped', ms: ms() }; if (e instanceof GateRefused) return { handled: true, lane: 'protocol', say: e.code === 'owner' ? 'Okay, I did not do it.' : e.message, ok: false, ...(e.code === 'owner' ? { why: 'no' as const } : {}), ms: ms() }; ctx.log.error('[protocols]', e); return { handled: true, lane: 'protocol', say: `That did not work: ${why(e)}`, ok: false, ms: ms() }; }
      },
    });

    /* ---------- for the chat model ---------- */
    /** The run that asks. Words from outside may have steered the model, so then the owner must say it himself. */
    const asked = (id: string): RunHandle => { const run = ctx.runs.get(id); if (!run) throw new Error('This work has already ended.'); if (run.origin !== 'owner' && run.origin !== 'voice') throw new Error('Only the owner can start this.'); if (run.labels.untrusted) throw new Error('This chat has seen text from outside, so I do not do this by myself. Tell the owner to say or type it himself.'); return run; };
    const told = (r: Result, c: { runId: string; mark(l: NonNullable<Result['labels']>): void }): string => { if (r.run.state === 'stopped') ctx.runs.get(c.runId)?.stop('You said stop.'); /* the answer that started it must not go on by another way */ if (r.labels) c.mark(r.labels); return `${r.run.summary}\n${r.run.rows.map((y) => `${y.state}: ${y.text}${y.note ? ` (${y.note})` : ''}`).join('\n')}`; };
    ctx.tools.register(defineTool({
      name: 'do_together', title: 'Do several things at once', core: true, risk: 1, kind: 'local', reversible: false, timeoutMs: 15 * 60_000, description: 'Fastest way for several independent things on the laptop in one go. One short English line per task, such as "Open Notepad", "Open Spotify on the left", "Open the storage settings", "Set the volume to 30", "Close Chrome", "Pause the music", "Tell me the weather". Programs start at the same time. It says what it could not do; use other tools for that.',
      input: z.object({ tasks: z.array(z.string().min(2).max(300)).min(1).max(20) }), preview: (a) => list(a.tasks), available: () => (able() ? true : 'Screen control is not running.'),
      run: async (a, c) => { const parent = asked(c.runId), x = await around(c.signal), g = a.tasks.map((t) => ({ t, u: understand(t, x) })), steps = g.flatMap((y) => (y.u.unknown.length ? [] : y.u.steps)), no = g.filter((y) => y.u.unknown.length || !y.u.steps.length).map((y) => y.t); if (!steps.length) throw new Error('None of these is a line I know. Use other tools.'); if (steps.length > 30) throw new Error('At most 30 tasks at once.'); const r = await runner.go(loose(steps), { origin: parent.origin as How['origin'], conversationId: parent.conversationId, signal: c.signal, parent }); return `${told(r, c)}${no.length ? `\nNot tried, use other tools: ${no.join('; ')}` : ''}`; },
    }));
    ctx.tools.register(defineTool({
      name: 'protocol_list', title: 'Look at your protocols', parallel: true, risk: 0, kind: 'read', reversible: true, description: 'The owner\'s protocols: one phrase that starts several things ("work mode"). With their steps, phrases and when they start by themselves.', input: z.object({}), preview: () => 'Look at your protocols',
      run: async () => all().map(about).join('\n\n') || 'There are none.',
    }));
    ctx.tools.register(defineTool({
      name: 'protocol_run', title: 'Start a protocol', core: true, risk: 1, kind: 'local', reversible: false, timeoutMs: 15 * 60_000, description: 'Start one of the owner\'s saved protocols by its name or phrase, when the owner asks for it. protocol_list shows them.', input: z.object({ name: z.string().min(1).max(80) }), preview: (a) => `Start ${a.name}`,
      run: async (a, c) => { const run = asked(c.runId), h = hear(`start ${a.name}`, EMPTY, known(), tz()), p = h?.do === 'run' ? known().find((y) => y.id === h.id) : undefined; if (!p) throw new Error(`There is no protocol called "${a.name}". There are: ${known().map((y) => y.name).join(', ')}.`); if (!p.on) throw new Error(`${p.name} is off. The owner can turn it on on the Routines page.`); return told(await runner.go(p, { origin: run.origin as How['origin'], conversationId: run.conversationId, signal: c.signal }), c); },
    }));
    ctx.tools.register(defineTool({
      name: 'protocol_draft', title: 'Prepare a protocol', risk: 1, kind: 'local', reversible: true, description: 'Prepare a new protocol, or a change of one, when the owner asks for it: one phrase that starts several things. Nothing is saved: the owner sees the steps on the Routines page and says yes there or in the chat. Steps are short English lines like those of do_together. starts: moments to start by itself, only when the owner asked, such as "Every weekday at 9:00", "When the laptop starts", "When Zoom opens", "When the battery is below 20 percent".',
      input: z.object({ change: z.string().max(80).optional().describe('name of an existing one to change; steps, phrases and starts then replace the old ones'), name: z.string().min(1).max(60), phrases: z.array(z.string().max(60)).max(6), steps: z.array(z.string().min(2).max(400)).min(1).max(30), starts: z.array(z.string().max(100)).max(6).default([]) }), preview: (a) => `${a.name}\n${list(a.steps)}${a.starts.length ? `\nBy itself: ${a.starts.join(', ')}` : ''}`,
      run: async (a, c) => { const run = asked(c.runId), old = a.change ? known().find((p) => command(p.name) === command(a.change!)) : undefined; if (a.change && !old) throw new Error(`There is no protocol called "${a.change}".`); const d = keep(fromLines({ ...(old ? { of: old.id } : {}), name: a.name, phrases: a.phrases, steps: a.steps, starts: a.starts }, await around(c.signal), known(), tz(), true)); if (run.conversationId && d.steps.length) pending.set(run.conversationId, { id: d.id, shown: false }); ctx.bus.emit({ type: 'ui', do: 'open-view', value: 'routines' }); return `Not saved yet. The owner sees it on the Routines page and must say yes. This is what it does:\n${show(d)}`; },
    }));

    /* ---------- the page ---------- */
    const user = <T>(f: () => T): T => { try { return f(); } catch (e) { throw new HttpError(400, why(e)); } }, the = (id: string): Protocol => { const p = store.get(id); if (!p) throw new HttpError(404, 'That protocol is gone.'); return p; };
    const Line = z.string().max(500), LinesIn = z.object({ of: z.string().max(100).optional(), name: z.string().max(60), phrases: z.array(z.string().max(400)).max(200), steps: z.array(Line).max(60), starts: z.array(Line).max(12) });
    ctx.http.route('GET /api/protocols', {}, () => ({ protocols: all(), drafts: [...drafts.values()].reverse(), runs: store.runs() }));
    ctx.http.route('POST /api/protocols/draft', { body: z.union([z.object({ words: z.string().min(3).max(2000) }), LinesIn]) }, async (r) => {
      const x = await around(); if (!('words' in r.body)) return { draft: keep(fromLines(r.body as Lines, x, known(), tz(), false, [...drafts.values()])) }; const { words } = r.body, signal = AbortSignal.any([ctx.safety.signal, AbortSignal.timeout(70_000)]); let h = hear(words, x, known(), tz());
      if (h && h.do !== 'make') return { why: 'Say it here like this: when I say work mode, open Chrome and Spotify.' };
      h ??= { do: 'make', words, got: understand(words, x) }; const d = await compose(h, words, x, signal); if (!d.steps.length) return { why: [`I know no step for ${d.unknown.map((u) => `"${u}"`).join(', ') || 'that'}.`, ...d.notes].join(' ') }; return { draft: keep(d) };
    });
    ctx.http.route('POST /api/protocols/draft/:id', { body: z.object({ save: z.boolean() }) }, (r) => { const d = drafts.get(r.params.id!); if (!d) throw new HttpError(404, 'That draft is gone. Make it again.'); if (!r.body.save) return { ok: drop(d.id) }; return { ok: true, id: user(() => save(d)) }; });
    ctx.http.route('PATCH /api/protocols/:id', { body: z.object({ on: z.boolean() }) }, async (r) => { const p = the(r.params.id!), ok = store.turn(p.id, r.body.on); changed(); ctx.audit.add('owner', 'protocol turned', { id: p.id, name: p.name, on: r.body.on }); return { ok, notes: r.body.on ? missing(p, await around()) : [] }; });
    ctx.http.route('DELETE /api/protocols/:id', {}, (r) => { const p = the(r.params.id!), ok = store.remove(p.id); changed(); ctx.audit.add('owner', 'protocol deleted', { id: p.id, name: p.name }); return { ok }; });
    ctx.http.route('POST /api/protocols/stop', {}, () => ({ ok: runner.stop() }));
    ctx.http.route('POST /api/protocols/:id/run', {}, (r) => { const p = the(r.params.id!); if (ctx.safety.state.halted) return { ok: false, why: 'Everything is off. Turn Jarvis back on first.' }; if (runner.running(p.id)) return { ok: false, why: `${p.name} is running already.` }; void runner.go(p, { origin: 'owner' }).then((y) => { if (y.said) ctx.services.tryGet('voice')?.say(y.said.slice(0, 1200)); }).catch((e: unknown) => { ctx.log.error('[protocols]', e); ctx.bus.emit({ type: 'notice', level: 'error', text: `${p.name}: ${why(e)}` }); }); return { ok: true }; });
    ctx.http.route('POST /api/protocols/:id/try', {}, (r) => { const d = drafts.get(r.params.id!); return runner.rehearse(d ? { ...d, on: true, ready: false, updated: 0 } : the(r.params.id!)); });

    /* ---------- by itself ---------- */
    const quiet = (): boolean => { const b = ctx.settings.get().background, t = hhmm(Date.now(), tz()); return b.quietFrom <= b.quietTo ? t >= b.quietFrom && t < b.quietTo : t >= b.quietFrom || t < b.quietTo; };
    const alone = async (p: Protocol, because: string): Promise<void> => {
      if (ctx.safety.state.halted || runner.running(p.id)) return; const r = await runner.go(p, { origin: 'schedule', because }); if (r.run.state === 'stopped') return; const bad = r.run.state !== 'done', text = r.run.summary ?? '';
      ctx.bus.emit({ type: 'notice', level: bad ? 'warn' : 'info', text }); if (r.said && !quiet()) try { ctx.services.tryGet('voice')?.say(r.said.slice(0, 1200)); } catch (e) { ctx.log.warn('say', e); }
      if ((bad || r.said) && laptop().can('notify') === true) await laptop().notify(p.name, text.slice(0, 300), { silent: quiet() || !bad }).catch((e: unknown) => ctx.log.warn('notification', e));
    };
    const starts = new Starts(ctx.db, all, (p, s, late) => { const text = p.starts.find((y) => y === s)?.text ?? ''; void alone(p, `${text}${late ? ', a little late' : ''}`).catch((e: unknown) => ctx.log.error('[protocols]', e)); }, {
      now: () => Date.now(), booted: bootTime, networks: networkNames(), battery: () => laptop().battery(), downloads: () => { try { return shareTools.get(ctx).places.allow('Downloads'); } catch { return undefined; } },
      windows: async () => { const c = controlOf(ctx.services); return c?.able ? (await c.desktop.windows()).windows.map((w) => ({ app: w.app, title: w.title })) : undefined; },
    }, () => runner.stirring);
    held.set(ctx.db, starts); changed();
  },
  start(ctx) { const s = held.get(ctx.db)!; s.start(); ctx.onStop(() => s.close()); },
});
const held = new WeakMap<object, Starts>();
