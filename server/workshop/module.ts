import * as z from 'zod';
import { defineTool, errorText, type RunHandle } from '../../shared/index.ts';
import { HttpError } from '../core/http.ts';
import { defineModule } from '../core/module.ts';
import { wrapOutside } from '../core/runs.ts';
import type { Swarm } from '../swarm/engine.ts';
import { laptop } from '../tools/os/os.ts';
import { build } from './flow.ts';
import { Shop, type Rec } from './shop.ts';
import { hear, near } from './words.ts';

const named = z.string().min(1).max(100).describe('Name or id of the project. When it is not clear which one, look with project_status first.');
const which = z.string().max(100).optional().describe('Name of the project. Leave it out for the one this chat is about, or the newest one.'), words = z.string().trim().min(3).max(6000);
/** One for each running app. */
const mine = new WeakMap<object, { shop: Shop; plugged(): boolean }>();

export default defineModule({
  id: 'workshop',
  migrations: [{ id: 'workshop-1', sql: 'create table projects(id text primary key, updated integer not null, data text not null) without rowid;' }],
  register(ctx) {
    const shop = new Shop(ctx);
    const plugged = () => { const s = ctx.services.tryGet('swarm') as Swarm | undefined; s?.plug('workshop', build(shop)); return !!s; }; mine.set(ctx.db, { shop, plugged }); plugged(); // early, so that work goes on after a restart

    const act = async <T>(f: () => T | Promise<T>): Promise<T> => { try { return await f(); } catch (e) { throw e instanceof HttpError ? e : new HttpError(409, errorText(e)); } }, rec = (id: string): Rec => { const r = shop.recs.get(id); if (!r) throw new HttpError(404, 'That project is not in the list any more.'); return r; };
    /** The owner's click goes the same way as a sentence: through the gate. */
    const click = async (name: string, input: object, title: string): Promise<{ ok: boolean; text: string }> => { const run = ctx.runs.create({ origin: 'owner', title }); try { const r = await run.exec({ callId: `shop-${crypto.randomUUID()}`, name, input }), text = r.content.map((b) => (b.type === 'text' ? b.text : '')).join('\n'); run.finish(r.ok ? 'done' : 'failed'); return { ok: r.ok, text: text.replace(/^It did not work: /, '') }; } catch (e) { run.finish('failed', errorText(e)); throw e; } };

    ctx.http.route('GET /api/workshop', {}, () => shop.list());
    ctx.http.route('GET /api/workshop/:id', {}, (r) => shop.detail(rec(r.params.id!)));
    ctx.http.route('POST /api/workshop', { body: z.union([z.object({ words }).strict(), z.object({ folder: z.string().trim().min(1).max(1000) }).strict()]) }, (r) => act(async () => ({ id: ('words' in r.body ? await shop.build(r.body.words, { by: 'owner' }) : await shop.look(r.body.folder, { by: 'owner' })).id })));
    ctx.http.route('POST /api/workshop/:id/change', { body: z.object({ words }) }, (r) => act(async () => { await shop.change(rec(r.params.id!), r.body.words, { by: 'owner' }); return { ok: true }; }));
    ctx.http.route('POST /api/workshop/:id', { body: z.object({ do: z.enum(['open', 'show', 'stop', 'go', 'forget']) }) }, (r) => act(async () => {
      const x = rec(r.params.id!), what = r.body.do; if (what === 'forget') { shop.forget(x); return { ok: true }; } if (what === 'stop') return shop.stop(x) ? { ok: true } : { ok: false, why: 'Nothing is running there.' }; if (what === 'go') { await shop.goOn(x, { by: 'owner' }); return { ok: true }; }
      const o = await click('open_project', { project: x.id, folder: what === 'show' }, `Open ${x.name}`); return o.ok ? { ok: true } : { ok: false, why: o.text };
    }));
    ctx.http.route('POST /api/workshop/:id/start', { body: z.object({ args: z.string().max(1000), folder: z.string().trim().max(1000).optional() }) }, (r) => act(() => {
      const x = rec(r.params.id!), folder = r.body.folder || undefined; shop.plan(x, r.body.args, folder); // says at once what is wrong
      void click('start_project', { project: x.id, options: r.body.args, folder }, `Start ${x.name}`).then((o) => { if (!o.ok) ctx.bus.emit({ type: 'notice', level: 'warn', text: o.text }); }, (e: unknown) => ctx.bus.emit({ type: 'notice', level: 'warn', text: errorText(e) })); return { ok: true };
    }));
    ctx.http.route('POST /api/workshop/:id/back', { body: z.object({ version: z.number().int().min(0) }) }, (r) => act(async () => {
      const x = rec(r.params.id!); if (x.kind !== 'folder') return { ok: true, say: shop.back(x, r.body.version) };
      const o = await click('undo_project', { project: x.id, version: r.body.version }, `Undo ${x.name}`); return o.ok ? { ok: true, say: o.text } : { ok: false, say: o.text };
    }));
    ctx.http.route('GET /api/workshop/:id/changes/:version', {}, (r) => act(() => ({ changes: shop.changes(rec(r.params.id!), Number(r.params.version)) })));
    ctx.http.route('GET /api/workshop/:id/file', { query: z.object({ path: z.string().max(300) }) }, (r) => act(() => ({ text: shop.text(rec(r.params.id!), r.query.path) })));

    const T = ctx.tools, parent = (id: string) => ctx.runs.get(id), known = (name: string | undefined, id?: string): string => { try { return shop.find(name, id).name; } catch { return name ?? 'the newest project'; } }, chat = (run: string): string | undefined => parent(run)?.conversationId;
    /** A private chat leaves no words behind, but a project keeps its request and its versions. So here it is the owner's choice. */
    const start = async (tool: string, a: { [k: string]: unknown }, c: { runId: string; signal: AbortSignal }, what: string, go: (p?: RunHandle) => Promise<Rec>): Promise<Rec> => { const p = parent(c.runId); return p?.quiet ? ctx.gate.execute({ tool, args: a, risk: 2, kind: 'write', reversible: false, preview: `This is a private chat, but a project is saved on this computer: your words, the files and the report.\n\n${what}` }, { runId: p.id, origin: p.origin, labels: p.labels, signal: c.signal, quiet: true }, () => go(p), { title: 'Save this project?' }) : go(p); };
    const running = (r: Rec, what: string): string => `${what} The project is "${r.name}" in the Workshop. Several agents work at the same time; it takes some minutes, the result is tested, and it opens or appears by itself. Tell the owner that in one or two sentences. Do not wait for it and do not say that it is ready.`;
    T.register(defineTool({
      name: 'build_project', title: 'Build something new', core: true, description: 'Builds a website, a page, a small game, a tool or a program for the owner: several agents plan it, write it side by side in a new folder, test and repair it, and show it. For "build me a website for ...", "make a game", "write a program that ...". Not for a single text file or a few lines of code in the chat, and never for a presentation, document, table, picture or 3D scene: those are made in PowerPoint, Word, Excel, Paint or Blender itself, where the owner can see and change them. request: everything the owner said about it, in his words. Returns at once.',
      input: z.object({ request: words }), risk: 1, kind: 'local', reversible: true, flow: { persists: true }, preview: (a) => `Build: ${a.request}`, run: async (a, c) => running(await start('build_project', a, c, a.request, (p) => shop.build(a.request, { by: 'model', parent: p, conversationId: c.conversationId })), 'The work has started.'),
    }));
    T.register(defineTool({
      name: 'change_project', title: 'Change a project', core: true, description: 'Goes on with a project of the Workshop: "make it blue", "add a contact page", "the button does not work". Also for a folder of the owner that was read with look_at_project: then he sees every changed line and must say yes. To open, start or undo a project, or to read an existing folder, use open_project, start_project, undo_project, look_at_project, project_status (find_tools). request: what to change, in the owner\'s words. Returns at once.',
      input: z.object({ project: which, request: words }), risk: 1, kind: 'local', reversible: true, flow: { persists: true }, preview: (a) => `Change ${known(a.project)}: ${a.request}`, run: async (a, c) => { const r = shop.find(a.project, c.conversationId); return running(await start('change_project', a, c, a.request, (p) => shop.change(r, a.request, { by: 'model', parent: p, conversationId: c.conversationId })), r.kind === 'folder' ? 'The agents prepare the change. A question with every changed line comes before anything is saved.' : 'The change has started.'); },
    }));
    T.register(defineTool({
      name: 'look_at_project', title: 'Read a project folder', description: 'Reads a folder with source code that the owner has on this computer and explains it: what it is, what is where, problems, ideas. Changes nothing and runs nothing. Afterwards change_project proposes changes to it. folder: a path, or for example "Documents/my-shop". Returns at once; the explanation appears by itself.',
      input: z.object({ folder: z.string().min(1).max(1000) }), risk: 1, kind: 'local', reversible: true, flow: { persists: true }, bind: (a) => shop.folder(a.folder), preview: (a) => `Read ${shop.folder(a.folder)}`, run: async (a, c) => { const r = await start('look_at_project', a, c, `Folder: ${a.folder}`, (p) => shop.look(a.folder, { by: 'model', parent: p, conversationId: c.conversationId })); return r.kind === 'folder' ? `I am reading "${r.name}" now. The explanation appears in this chat by itself. Tell the owner so, and do not guess what is in it.` : `That folder is the project "${r.name}" which Jarvis made. Use project_status for it.`; },
    }));
    T.register(defineTool({
      name: 'open_project', title: 'Open a project', description: 'Opens a project of the Workshop: a page in the browser, a program or folder in File Explorer. With folder set to true always the folder.', input: z.object({ project: which, folder: z.boolean().default(false) }), risk: 1, kind: 'local', reversible: true, available: () => laptop().can('open'), preview: (a) => `Open ${known(a.project)}`, run: (a, c) => shop.open(shop.find(a.project, c.conversationId), a.folder),
    }));
    T.register(defineTool({
      name: 'start_project', title: 'Start this program?', description: 'Starts a program that the Workshop made, for real. Asks the owner every time. folder: the folder of the owner it shall work in, for example "Pictures/Holiday"; left out = its own empty folder. options: what comes after the name of the program, as its "how to use it" says; programs that change files only show what they would do until the option --go is given. So first start it without --go and show the owner the list.',
      input: z.object({ project: named, options: z.string().max(1000).default(''), folder: z.string().max(1000).optional() }), risk: 3, kind: 'shell', reversible: false, flow: { readsPrivate: true, returnsUntrusted: true }, timeoutMs: 120_000, bind: (a) => { const r = shop.find(a.project), p = shop.plan(r, a.options, a.folder); return `${r.id} ${p.mark}`; }, preview: (a) => shop.plan(shop.find(a.project), a.options, a.folder).preview,
      run: (a, c) => shop.start(shop.find(a.project), a.options, a.folder, 60_000, c.signal),
    }));
    T.register(defineTool({
      name: 'undo_project', title: 'Undo a change', description: 'Brings a project of the Workshop back to how it was before the last change, or to a version number from project_status. Nothing is lost: later versions stay in the list. A folder of the owner changes only after a yes.', input: z.object({ project: named, version: z.number().int().min(0).optional() }), risk: (a) => { try { return shop.find(a.project).kind === 'folder' ? 3 : 1; } catch { return 1; } }, kind: 'write', reversible: true, bind: (a) => { const r = shop.find(a.project); return `${r.id} ${r.version}`; }, preview: (a) => `Undo ${a.version === undefined ? 'the last change' : `back to version ${a.version}`} of ${known(a.project)}`, run: (a) => Promise.resolve(shop.back(shop.find(a.project), a.version)),
    }));
    T.register(defineTool({
      name: 'project_status', title: 'Look at the projects', description: 'The projects of the Workshop. With a name: what it is, how to use it, where it is, its versions, and what works.', input: z.object({ project: z.string().max(100).optional() }), risk: 0, kind: 'read', reversible: true, parallel: true, preview: (a) => a.project ?? 'all projects',
      run: (a, c) => {
        if (!a.project) return Promise.resolve(shop.list().slice(0, 30).map((p) => `- ${p.name} (${p.kind}${p.busy ? `, ${p.busy.state === 'needs-owner' ? 'waits for the owner' : 'work is going on'}` : ''}), version ${p.version}, id ${p.id}`).join('\n') || 'There is no project yet.');
        const r = shop.find(a.project, c.conversationId), p = shop.view(r), t = [`${p.name} (id ${p.id}): ${p.kind}, version ${p.version}, in ${p.dir || '(no folder yet)'}`, p.summary, p.how && `How to use it: ${p.how}`, p.busy && `Now: ${p.busy.state}, ${p.busy.doing ?? ''}`, 'Rounds, newest first:', ...p.rounds.slice(0, 12).map((x) => `- version ${x.version}: ${x.words.slice(0, 200)} (${x.state}${x.checks.length ? `, ${x.checks.filter((k) => k.ok).length} of ${x.checks.length} checks passed` : ''})${x.note ? ` ${x.note}` : ''}`)].filter(Boolean).join('\n');
        if (r.kind !== 'folder') return Promise.resolve(t); c.mark({ private: true, untrusted: true, sites: ['laptop'] }); return Promise.resolve(wrapOutside(t, 'about a folder of the owner'));
      },
    }));

    ctx.services.provide('workshop', {
      async heard(o) {
        const h = hear(o.text); if (!h || ctx.safety.state.halted || !ctx.services.tryGet('providers')?.ready()) return undefined;
        const run = ctx.runs.create({ origin: 'owner', conversationId: o.conversationId, ownerText: o.text, title: o.text.slice(0, 80) }); try { // a private chat takes the longer way, where he is asked first
          if (run.quiet) return undefined; if (h.do === 'council') { await shop.swarm.launch({ goal: h.question, by: 'owner', conversationId: o.conversationId, kind: 'council' }); ctx.bus.emit({ type: 'ui', do: 'open-view', value: 'swarm' }); return { ok: true, say: 'The council sits. Several agents take different sides, check each other, and I give you one verdict in some minutes.' }; }
          await shop.build(h.words, { by: 'owner', conversationId: o.conversationId }); ctx.bus.emit({ type: 'ui', do: 'open-view', value: 'workshop' }); return { ok: true, say: 'I am building it. Several agents write it at the same time, then it is tested. I show it to you when it is ready.' };
        } catch (e) { return { ok: false, say: errorText(e) }; } finally { run.finish('done'); }
      },
      near: (text, conversationId) => near(text, shop.names(), shop.lately(conversationId)),
    });
  },
  start(ctx) {
    const { shop, plugged } = mine.get(ctx.db)!; if (!plugged()) { ctx.health.set({ part: 'workshop', label: 'Workshop', status: 'broken', detail: 'The agents are not running, so nothing can be built.' }); return; }
    shop.recover(); void shop.places.learn(); ctx.health.set({ part: 'workshop', label: 'Workshop', status: 'ok', detail: 'Ready to build pages and small programs.' });
  },
});
