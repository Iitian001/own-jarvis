import * as z from 'zod';
import { canon, defineTool, errorText, visible, type Mission } from '../../shared/index.ts';
import { HttpError } from '../core/http.ts';
import { defineModule } from '../core/module.ts';
import { wrapOutside } from '../core/runs.ts';
import { council } from './council.ts';
import { Swarm } from './engine.ts';

const brief = (m: Mission): string => [`Mission ${m.id}`, `Goal: ${m.goal}`, `State: ${m.state}${m.error ? ` (${m.error})` : ''}`, ...m.agents.map((a) => `- ${a.name}: ${a.state}${a.doing ? `, ${a.doing}` : ''}${a.error ? `, ${a.error}` : ''}`), `Used ${m.spent.tokens} of ${m.budget.tokens} tokens.`].join('\n');

export default defineModule({
  id: 'swarm',
  migrations: [{ id: 'swarm-2', sql: 'alter table agents add column model text' }],
  register(ctx) {
    const swarm = new Swarm(ctx); swarm.plug('council', council); ctx.services.provide('swarm', swarm);
    const asHttp = <T>(f: () => T): T => { try { return f(); } catch (e) { throw e instanceof HttpError ? e : new HttpError(409, errorText(e)); } };

    // The owner's own click or words.
    ctx.ws.on('mission.start', async (m) => { await swarm.launch({ goal: m.goal, finishTest: m.finishTest, conversationId: m.conversationId, by: 'owner' }); });
    ctx.ws.on('mission.stop', (m, c) => { if (!swarm.stop(m.missionId, m.agentId)) c.send({ type: 'error', message: 'That is not running any more.', replyTo: 'mission.stop' }); });
    ctx.http.route('GET /api/missions', {}, () => swarm.list());
    ctx.http.route('GET /api/missions/:id', {}, (r) => { const m = swarm.get(r.params.id!); if (!m) throw new HttpError(404, 'That mission is gone.'); return m; });
    ctx.http.route('POST /api/council', { body: z.object({ question: z.string().trim().min(5).max(4000) }) }, async (r) => { try { return await swarm.launch({ goal: r.body.question, by: 'owner', kind: 'council' }); } catch (e) { throw new HttpError(409, errorText(e)); } });
    ctx.http.route('POST /api/missions/:id/resume', { body: z.object({ unsure: z.enum(['skip', 'again']).optional() }) }, (r) => asHttp(() => swarm.resume(r.params.id!, r.body.unsure)));
    ctx.http.route('DELETE /api/missions/:id', {}, (r) => ({ ok: swarm.remove(r.params.id!) }));

    ctx.tools.register(defineTool({
      name: 'start_mission', title: 'Start a mission', core: true,
      description: 'Start bigger work in the background: a lead plans it, 3 to 8 helpers research side by side, quotes are checked, and a report is saved. Use it for research, comparisons or questions with several parts, not for quick questions. Returns at once; the report appears by itself. Give the full goal in the owner\'s words, with names, places and dates.',
      input: z.object({ goal: z.string().min(3).max(8000), finish_test: z.string().max(2000).optional().describe('How to tell it is finished'), helpers: z.number().int().min(3).max(8).optional() }),
      risk: 1, kind: 'local', reversible: true, flow: { persists: true },
      preview: (a) => `${a.goal}${a.finish_test ? `\nFinished when: ${a.finish_test}` : ''}`,
      run: async (a, c) => {
        const parent = ctx.runs.get(c.runId), go = () => swarm.launch({ goal: a.goal, finishTest: a.finish_test, width: a.helpers, conversationId: c.conversationId, by: 'model', parent });
        // A private chat leaves no words behind, but a mission keeps its goal, its steps and its report. So here it is his choice.
        const m = parent?.quiet ? await ctx.gate.execute({ tool: 'start_mission', args: a, risk: 2, kind: 'write', reversible: false, preview: `This is a private chat, but a mission is saved on this computer: the goal, the steps and the report. You can delete it on the Missions page.\n\n${a.goal}` }, { runId: parent.id, origin: parent.origin, labels: parent.labels, signal: c.signal, quiet: true }, go, { title: 'Save this mission?' }) : await go();
        return `Mission started. Id: ${m.id}. Tell the owner it is running and that the report will appear when it is ready. Do not wait for it.`; },
    }));
    ctx.tools.register(defineTool({
      name: 'ask_council', title: 'Ask the council', core: true,
      description: 'For a decision ("should I ...", "ask the council whether ..."): several agents take different sides at the same time, check each other\'s facts against sources, and one short verdict comes back with the strongest argument against it and what nobody could check. Takes some minutes and tokens, so only when the owner asks for the council or for a thorough decision. Returns at once. question: the owner\'s question with the facts that matter for it.',
      input: z.object({ question: z.string().min(5).max(4000) }), risk: 1, kind: 'local', reversible: true, flow: { persists: true }, preview: (a) => a.question,
      run: async (a, c) => {
        const parent = ctx.runs.get(c.runId), go = () => swarm.launch({ goal: a.question, conversationId: c.conversationId, by: 'model', parent, kind: 'council' });
        const m = parent?.quiet ? await ctx.gate.execute({ tool: 'ask_council', args: a, risk: 2, kind: 'write', reversible: false, preview: `This is a private chat, but the question and the verdict are saved on this computer. You can delete them on the Missions page.\n\n${a.question}` }, { runId: parent.id, origin: parent.origin, labels: parent.labels, signal: c.signal, quiet: true }, go, { title: 'Save this council?' }) : await go();
        return `The council sits. Id: ${m.id}. Tell the owner that the sides are at work, that Swarm shows them live, and that the verdict appears by itself. Do not wait for it and do not give a verdict of your own.`; },
    }));
    ctx.tools.register(defineTool({
      name: 'mission_report', title: 'Read a mission', description: 'State and report of a mission. Without an id: the newest one.',
      input: z.object({ id: z.string().max(100).optional() }), risk: 0, kind: 'read', reversible: true, parallel: true, preview: (a) => a.id ?? 'the newest mission',
      run: (a, c) => {
        const m = a.id ? swarm.get(a.id) : swarm.list()[0]; if (!m) return Promise.resolve('There is no mission.');
        // The report was made from what the agents read, so whoever reads it takes on the same labels.
        c.mark({ untrusted: !!m.labels?.untrusted, private: !!m.labels?.private, sites: m.labels?.sites ?? [] });
        const t = `${brief(m)}${m.answer ? `\n\n${m.answer}` : ''}`; return Promise.resolve(m.labels?.untrusted ? wrapOutside(t, 'mission report') : t);
      },
    }));
    ctx.tools.register(defineTool({
      name: 'stop_mission', title: 'Stop a mission', description: 'Stop a mission, or one of its helpers.', input: z.object({ id: z.string().max(100), agent: z.string().max(140).optional() }),
      risk: 1, kind: 'local', reversible: false, preview: (a) => visible(swarm.get(a.id)?.goal ?? a.id), run: (a) => Promise.resolve(swarm.stop(a.id, a.agent) ? 'Stopped.' : 'That is not running.'),
    }));
    ctx.tools.register(defineTool({
      name: 'continue_mission', title: 'Continue a mission', description: 'Go on with a mission that is waiting for the owner. Only when the owner asked for it.', input: z.object({ id: z.string().max(100) }),
      risk: 1, kind: 'local', reversible: true, flow: { persists: true }, preview: (a) => visible(swarm.get(a.id)?.goal ?? a.id), bind: (a) => canon(swarm.get(a.id)?.state ?? ''),
      run: (a) => Promise.resolve(brief(swarm.resume(a.id))),
    }));
  },
  start(ctx) {
    const swarm = ctx.services.get('swarm') as Swarm; swarm.recover();
    const report = () => {
      const web = swarm.readers('web').length, brain = !!ctx.services.tryGet('brain');
      ctx.health.set({ part: 'swarm', label: 'Missions', status: brain && web ? 'ok' : 'needs-setup', detail: !brain ? 'The thinking part is not running.' : web ? `Ready. Helpers have ${web} look-only web tools.` : 'No web tools are working, so missions cannot search the web.' });
    };
    report(); const t = setTimeout(report, 3000); t.unref(); ctx.onStop(() => clearTimeout(t)); // some tools need a moment to check themselves
  },
});
