import * as z from 'zod';
import { defineTool, errorText } from '../../shared/index.ts';
import { HttpError } from '../core/http.ts';
import { urlsIn } from '../core/gate.ts';
import { defineModule } from '../core/module.ts';
import { wrapOutside } from '../core/runs.ts';
import { makeSkill } from './forge.ts';
import { runSandboxed } from './sandbox.ts';
import { Draft, Skills } from './store.ts';

const Name = z.string().min(2).max(48), Part = z.string().max(60), Sha = z.string().length(64);

export default defineModule({
  id: 'skills',
  register(ctx) {
    const skills = new Skills(ctx); ctx.services.provide('skills', skills); const limit = (ms: number) => AbortSignal.any([ctx.safety.signal, AbortSignal.timeout(ms)]);
    const tidy = async <T>(f: () => T | Promise<T>): Promise<T> => { try { return await f(); } catch (e) { throw e instanceof HttpError ? e : new HttpError(409, errorText(e)); } };

    // Owner's page. Switching a version on needs the hash of the text the owner looked at.
    ctx.http.route('GET /api/skills', {}, () => skills.list());
    ctx.http.route('GET /api/skills/:name', {}, (r) => { const v = skills.versions(r.params.name!); if (!v.length) throw new HttpError(404, 'There is no such skill.'); return v; });
    ctx.http.route('POST /api/skills', { body: Draft }, (r) => tidy(() => skills.propose(r.body, { source: 'owner', untrusted: false, signal: limit(60_000) })));
    ctx.http.route('POST /api/skills/make', { body: z.object({ request: z.string().min(5).max(8000) }) }, (r) => tidy(() => makeSkill(ctx, skills, { request: r.body.request, signal: limit(10 * 60_000) })));
    ctx.http.route('PATCH /api/skills/:name', { body: z.object({ state: z.enum(['active', 'off']), sha: Sha }) }, (r) => { try { if (r.body.state === 'off') return { ok: skills.off(r.params.name!) }; skills.activate(r.params.name!, r.body.sha, 'page'); return { ok: true }; } catch (e) { return { ok: false, why: errorText(e) }; } });
    ctx.http.route('DELETE /api/skills/:name', {}, (r) => ({ ok: skills.remove(r.params.name!) }));

    // Ready-made guides: only on and off, their text belongs to the code.
    ctx.http.route('GET /api/skill-packs', {}, () => skills.packs.view());
    ctx.http.route('GET /api/skill-packs/:name', {}, (r) => { const t = skills.packs.text(r.params.name!); if (!t) throw new HttpError(404, 'There is no such skill.'); return t; });
    ctx.http.route('PATCH /api/skill-packs/:name', { body: z.object({ on: z.boolean() }) }, (r) => { if (!skills.packs.set(r.params.name!, r.body.on)) throw new HttpError(404, 'There is no such skill.'); return { ok: true }; });

    ctx.tools.register(defineTool({
      name: 'use_skill', title: 'Use a skill', core: true, description: 'Use one of the skills or guides you were told about. A guide gives back steps to follow; other skills run and give back a result. The name of a group (such as developer) lists its guides. part: one further part of a guide, when its text sends you there.',
      input: z.object({ name: Name, args: z.record(z.string(), z.unknown()).default({}), part: Part.optional() }),
      risk: 1, kind: 'local', reversible: true, flow: { echoes: true }, timeoutMs: 20 * 60_000, // it may wait for the owner's OK inside
      preview: (a) => `${a.name}${a.part ? `, ${a.part}` : ''} ${JSON.stringify(a.args)}`, bind: (a) => { const s = skills.get(a.name); return s?.state === 'active' ? s.sha : skills.packs.sha(a.name); },
      run: async (a, c) => {
        if (!skills.inUse(a.name) && skills.packs.has(a.name)) return skills.packs.open(a.name, a.part); // addresses in it do not count as seen
        const parent = ctx.runs.get(c.runId); if (!parent) throw new Error('This work is already over.');
        const r = await skills.run(a.name, a.args, parent, c.callId, c.report, c.signal), t = typeof r.value === 'string' ? r.value : JSON.stringify(r.value); if (r.guide) c.mark({ urls: urlsIn(t) }); return r.untrusted ? wrapOutside(t, `skill ${a.name}`) : t;
      },
    }));
    ctx.tools.register(defineTool({
      name: 'make_skill', title: 'Write a new skill', description: 'Write a new skill (or a better version of one), test it in a closed sandbox, and ask the owner to switch it on. Use it when the owner asks for a skill, or agrees to save a way of working. notes: the exact steps that worked.',
      input: z.object({ request: z.string().min(5).max(8000), notes: z.string().max(8000).optional() }),
      risk: 1, kind: 'local', reversible: true, flow: { persists: true }, timeoutMs: 20 * 60_000, preview: (a) => `${a.request}${a.notes ? `\nNotes: ${a.notes}` : ''}`,
      run: async (a, c) => {
        const parent = ctx.runs.get(c.runId); if (!parent) throw new Error('This work is already over.');
        const r = await makeSkill(ctx, skills, { request: a.request, notes: a.notes, run: parent, signal: c.signal, report: c.report }), s = r.skill;
        if (!r.ok) return `The skill "${s.name}" is saved as a draft only. It did not pass:\n${r.problems.join('\n')}`;
        c.report('Waiting for your OK'); const ask = ctx.runs.create({ origin: parent.origin, title: `New skill: ${s.name}`, parent, tools: ['enable_skill'], signal: c.signal, maxToolCalls: 1 });
        try { const x = await ask.exec({ callId: `${c.callId}-on`, name: 'enable_skill', input: { name: s.name, sha: s.sha } }); return x.ok ? `The skill "${s.name}" is ready to use. ${s.description}` : `The skill "${s.name}" is written and tested, but it is not switched on: ${x.content.map((b) => (b.type === 'text' ? b.text : '')).join('')} The owner can find it on the Skills page.`; } finally { ask.finish('done'); }
      },
    }));
    ctx.tools.register(defineTool({
      name: 'enable_skill', title: 'Switch on this skill?', description: 'Ask the owner to switch on a tested skill. Shows the full text. Needs its sha.',
      input: z.object({ name: Name, sha: Sha }), risk: 3, kind: 'unclear', reversible: true, flow: { persists: true },
      preview: (a) => skills.preview(skills.verified(a.name, a.sha)), bind: (a) => skills.verified(a.name, a.sha).sha,
      run: (a, c) => { const s = skills.activate(a.name, a.sha, 'approval'); c.undoable({ name: s.name }); return Promise.resolve(`"${s.name}" version ${s.version} is on.`); },
      undo: (d) => { skills.off((d as { name: string }).name); return Promise.resolve(); },
    }));
  },
  async start(ctx) {
    const guides = (ctx.services.get('skills') as Skills).packs;
    const set = (status: 'ok' | 'broken', detail: string) => ctx.health.set({ part: 'skills', label: 'Skills', status, detail });
    // A real check: the sandbox starts, calculates, and has nothing to reach the outside with.
    try { const r = await runSandboxed(ctx.safety, { code: 'export default (a) => [a.x * 2, typeof fetch, typeof process, typeof require].join()', args: { x: 21 }, signal: ctx.safety.signal }); if (r !== '42,undefined,undefined,undefined') throw new Error('the sandbox gave a wrong answer'); set(guides.problems.length ? 'broken' : 'ok', `${guides.count} ready-made guides.${guides.problems.length ? ` Left out, because of a mistake in the file: ${guides.problems.slice(0, 3).join('; ')}.` : ''} The sandbox for self-made skills works.`); }
    catch (e) { if (!ctx.safety.state.halted) set('broken', `Program skills are off: ${errorText(e)}`); }
  },
});
