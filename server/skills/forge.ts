import * as z from 'zod';
import { errorText, type RunHandle } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import { wrapOutside } from '../core/runs.ts';
import { NOT_FOR_AGENTS } from '../swarm/engine.ts';
import { readJson, schemaOf } from '../swarm/research.ts';
import type { FullSkill, Skills } from './store.ts';

/** Free-form values travel as JSON text, because strict answer formats do not allow "anything". */
const Written = z.object({
  name: z.string(), kind: z.enum(['guide', 'macro', 'code']), description: z.string(), body: z.string(), tools: z.array(z.string()),
  params: z.array(z.object({ name: z.string(), what: z.string() })),
  tests: z.array(z.object({ argsJson: z.string(), expectJson: z.string(), given: z.array(z.object({ tool: z.string(), resultJson: z.string() })) })),
});
const HOW = `You write one small skill for Jarvis, a personal assistant. Choose the simplest kind that works:
- "guide": short text steps for the assistant to follow. Best for habits and preferences.
- "macro": a fixed list of tool calls. body is a JSON list: [{"tool":"name","args":{"x":"{{value}}"}}]. {{value}} is replaced by a param.
- "code": one JavaScript module, for calculating, converting or combining. body is exactly: export default async function (args, call) { ... return result; }
  It runs in a closed sandbox: no imports, no fetch, no timers, no files, no console. Only plain JavaScript and "await call('tool_name', { ... })", which gives back the tool's answer (parsed when it is JSON, else text) and throws when it is refused. Return plain JSON data. Use fixed tool names in call().
Rules:
- name: small letters, numbers and "-". description: one sentence that says when to use it.
- tools: exactly the tools it calls, taken from the list. Never invent one. Use as few as possible.
- params: the values it takes.
- tests: for code at least two, with small inputs whose right answer you are sure of. argsJson and expectJson are JSON text. Tests run with the network off, so for each call list the tool's answer in "given" (resultJson is JSON text). For macro: one test with example args. For guide: [].
- Keep it short and readable, with a few plain comments. No hidden tricks, no encoded text.
Answer with JSON only.`;

const json = (s: string): unknown => { try { return JSON.parse(s) as unknown; } catch { return s; } };

/** Jarvis writes a skill, tests it, and mends it up to twice. The result still needs the owner's OK. */
export async function makeSkill(c: ModuleContext, skills: Skills, o: { request: string; notes?: string; run?: RunHandle; signal: AbortSignal; report?(s: string): void }): Promise<{ skill: FullSkill; ok: boolean; problems: string[] }> {
  const brain = c.services.get('brain'), untrusted = !!o.run?.labels.untrusted;
  const tools = c.tools.info().filter((t) => t.available === true && !NOT_FOR_AGENTS.has(t.name)).map((t) => { const d = c.tools.def(t.name); const p = (d?.inputSchema as { properties?: object } | undefined)?.properties; return `${t.name}(${Object.keys(p ?? {}).join(', ')}): ${t.description.slice(0, 140)}`; }).slice(0, 80);
  const base = `WHAT THE OWNER WANTS:\n${o.request}\n${o.notes ? `\nNOTES FROM THE WORK SO FAR:\n${untrusted ? wrapOutside(o.notes, 'notes') : o.notes}\n` : ''}\nTOOLS:\n${tools.join('\n')}`; let input = base, best: Awaited<ReturnType<Skills['propose']>> | undefined, why = 'The model did not give a skill in the right form.', name: string | undefined;
  for (let go = 1; go <= 3; go++) {
    o.report?.(go === 1 ? 'Writing the skill' : `Mending the skill (${go - 1})`);
    const r = await brain.complete({ system: HOW, input, tier: 'smart', schema: schemaOf(Written), maxTokens: 5000, signal: o.signal }), w = readJson(Written, r.text, r.json);
    if (!w) { input = `${base}\n\nYour last answer could not be read. Give one JSON object with: name, kind, description, body, tools, params, tests.`; continue; }
    name ??= w.name; o.report?.('Testing it with the network off');
    try {
      best = await skills.propose({ name, kind: w.kind, description: w.description, body: w.body, tools: w.tools, params: Object.fromEntries(w.params.map((p) => [p.name, p.what])), tests: w.tests.map((t) => ({ args: json(t.argsJson), expect: json(t.expectJson), given: t.given.map((g) => ({ tool: g.tool, result: json(g.resultJson) })) })) }, { source: 'learned', untrusted, signal: o.signal });
      if (best.ok) return best; why = best.problems.join('\n');
    } catch (e) { if (o.signal.aborted) throw e; why = errorText(e); name = undefined; }
    input = `${base}\n\nYOUR LAST VERSION:\n${JSON.stringify(w)}\n\nIt did not pass:\n${why}\nFix the skill. Change a test only when the test itself was wrong.`;
  }
  if (!best) throw new Error(`I could not write this skill. ${why}`); return best;
}
