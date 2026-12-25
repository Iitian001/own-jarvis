/** The brain: chat messages, conversation history, how Jarvis talks. */
import * as z from 'zod';
import { defineTool } from '../../shared/index.ts';
import { HttpError } from '../core/http.ts';
import { defineModule } from '../core/module.ts';
import { providers } from '../providers/module.ts';
import { Chat } from './chat.ts';
import { planText } from './finish.ts';
import { MODES } from './persona.ts';

const Mode = z.enum(['calm', 'live', 'watch', 'coach']);

export default defineModule({
  id: 'brain',
  register(ctx) {
    // server/providers registers after this part (they load by name), so it is looked up on first use.
    let made: Chat | undefined; const chat = () => (made ??= new Chat(ctx, providers(ctx.services)));
    ctx.services.provide('brain', { send: (o) => chat().send(o), complete: (o) => chat().complete(o), agent: (o) => chat().agent(o), stream: (o) => chat().stream(o), webSearch: (q, s) => chat().webSearch(q, s), stop: (id) => chat().stop(id), warm: () => chat().warm() });

    ctx.ws.on('chat.send', (m) => chat().send(m).then(() => undefined));
    ctx.ws.on('chat.stop', (m) => chat().stop(m.conversationId));
    ctx.onStop(ctx.bus.on('stopped', () => made?.stopAll())); ctx.onStop(() => made?.stopAll());
    let auto = ctx.safety.state.mode === 'auto'; ctx.onStop(ctx.bus.on('safety', (e) => { const now = e.state.mode === 'auto'; if (now !== auto) { auto = now; ctx.bus.emit({ type: 'brain.mode', mode: chat().mode }); } }));

    ctx.http.route('GET /api/conversations', { query: z.object({ q: z.string().max(200).optional() }) }, (r) => chat().talks.list(r.query.q));
    ctx.http.route('GET /api/conversations/:id/messages', {}, (r) => chat().talks.messages(r.params.id!));
    ctx.http.route('PATCH /api/conversations/:id', { body: z.object({ title: z.string().trim().min(1).max(200) }) }, (r) => { if (!chat().talks.rename(r.params.id!, r.body.title)) throw new HttpError(404, 'That conversation is gone.'); return { ok: true }; });
    ctx.http.route('DELETE /api/conversations/:id', {}, (r) => { chat().stop(r.params.id!); ctx.services.tryGet('journal')?.forget(r.params.id!); const ok = chat().talks.remove(r.params.id!); if (ok) ctx.audit.add('owner', 'conversation deleted', { id: r.params.id }); return { ok }; });
    ctx.http.route('GET /api/brain/mode', {}, () => ({ mode: chat().mode, modes: MODES }));
    ctx.http.route('POST /api/brain/mode', { body: z.object({ mode: Mode }) }, (r) => ({ mode: chat().setMode(r.body.mode) }));

    ctx.tools.register(defineTool({
      name: 'keep_plan', title: 'Keep a short plan', core: true, risk: 0, kind: 'local', reversible: true,
      description: 'Keep a short plan for this job: the goal, the steps, and a finish test. Say Done only after that finish test passed on what a tool or the screen actually showed.',
      input: z.object({ goal: z.string().min(3).max(400), steps: z.string().min(3).max(800), finish: z.string().min(3).max(400).describe('how to tell the job is finished, from what a tool or the screen shows') }),
      preview: (a) => `Plan: ${a.goal}`,
      run: async (a, c) => { chat().plans.set(c.runId, { goal: a.goal, steps: a.steps, finish: a.finish }); return planText({ goal: a.goal, steps: a.steps, finish: a.finish }); },
    }));
    ctx.tools.register(defineTool({
      name: 'set_mode', title: 'Change how I talk', core: true, risk: 1, kind: 'local', reversible: true,
      description: 'Change your own manner when the owner asks for it. calm = everyday; live = short lines while something is happening; watch = security and checks; coach = learning and planning. This never changes what you are allowed to do. Auto mode can only be switched on by the owner on screen.',
      input: z.object({ mode: Mode }), preview: (a) => `Switch to ${MODES.find((m) => m.id === a.mode)!.label} mode.`,
      run: async (a, c) => { const old = chat().mode; const now = chat().setMode(a.mode); c.undoable(old === 'red' ? 'calm' : old); return now === 'red' ? 'Saved. Red stays on until auto mode ends.' : `Now in ${a.mode} mode.`; },
      undo: async (d) => { chat().setMode(Mode.parse(d)); },
    }));
  },
});
