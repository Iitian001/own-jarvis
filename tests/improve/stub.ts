/** TESTS ONLY: a brain that does fixed steps, for tests about what happens around it. */
import { defineModule } from '../../server/core/module.ts';
import type { BrainService, ProvidersService } from '../../shared/index.ts';
import type { Step } from '../fake-model/server.ts';

const usage = { input: 100, output: 20 };
/** The coder does `steps` (never twice what is done already), the second reader says yes. */
export const stubBrain = (steps: Step[]) => defineModule({ id: 'brain', register(ctx) {
  const brain = { agent: async ({ run }: Parameters<BrainService['agent']>[0]) => {
    let n = 0, text = ''; for (const s of steps) { if (run.signal.aborted) return { status: 'stopped', text: '', usage }; for (const t of s.toolCalls ?? []) await run.exec({ callId: `${run.id}-${n++}`, name: t.name, input: t.args }); text = s.text ?? text; } return { status: 'done', text, usage };
  }, complete: () => Promise.resolve({ text: '', json: { ok: true, does: 'It is better now.', problems: [] }, usage, providerId: 'x', model: 'x' }) };
  ctx.services.provide('brain', brain as unknown as BrainService); ctx.services.provide('providers', { list: () => [], ready: () => true, together: () => 1, tryAgain() {} } as ProvidersService);
} });
