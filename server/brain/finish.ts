/** A short plan with a finish test. Done is allowed only when that test passed on what a tool or the screen showed. */
import type { ToolResult } from '../../shared/index.ts';

export type Plan = { goal: string; steps: string; finish: string };
export type Seen = { name: string; ok: boolean; text: string; refused?: ToolResult['refused']; /** the tool in words, for the owner */ title?: string; /** its text comes from a mail, a page or another program */ outside?: boolean };

const ACTION = /\b(open|type|click|fill|send|write|play|save|press|close|delete|buy|mail|message)\b/i;
const FAILED = /not finished|did not (?:load|open)|something else than I typed|middle of a step|it did not work/i;
const HALF = /not finished: the field shows something else|middle of a step|value_differs|half[- ]done/i;
const SEND_NAMES = new Set(['mail_send', 'mail_reply', 'mail_forward', 'screen_send']);
const SEND_PRESS = /^(send|submit|pay|buy|purchase)$/i;

export const textOf = (r: ToolResult): string => r.content.map((b) => (b.type === 'text' ? b.text : '')).join('\n');
export const day = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

export function defaultPlan(goal: string): Plan {
  return { goal: goal.trim().slice(0, 400), steps: 'Look, then do the smallest safe step, then look again.', finish: 'A tool or the screen showed the asked-for result. If nothing was shown, the job is not done.' };
}

export function askedAction(goal: string): boolean { return ACTION.test(goal); }

export function claimsDone(text: string): boolean {
  const t = text.trim();
  return /^(done\b|finished\b)/i.test(t) || /\bDone\./.test(t) || /\bDone!/.test(t);
}

export function halfDone(text: string): boolean { return HALF.test(text); }

export function isSend(name: string, kind: string | undefined, input: unknown): boolean {
  if (kind === 'send' || SEND_NAMES.has(name)) return true;
  if (name !== 'screen_do' || !input || typeof input !== 'object') return false;
  const steps = (input as { steps?: { do?: string; name?: string }[] }).steps ?? [];
  return steps.some((s) => s.do === 'press' && SEND_PRESS.test(s.name ?? ''));
}

const SCREEN = new Set(['screen_do', 'screen_task']);
/** The screen tools put their own verdict in the first line, under the line that marks all of it as text from outside. What follows was read from the screen and says nothing about the job. */
const verdict = (name: string, text: string): string => (SCREEN.has(name) ? text.replace(/^<outside-text [^>\n]*>\n/, '').split('\n', 1)[0]! : text);
/** Did this call itself say that it failed? Words like "did not open" inside a mail or a page are somebody else's. */
const failed = (s: Seen): boolean => (!s.ok && s.refused !== 'arguments') || (SCREEN.has(s.name) ? FAILED.test(verdict(s.name, s.text)) : !s.outside && /^\s*(not finished|it did not work)\b/i.test(s.text));

export function finishPassed(plan: Plan, seen: Seen[]): { ok: boolean; why: string } {
  const shown = seen.map((s) => s.text).join('\n');
  // Put right later: the same tool worked afterwards. The sentence is ours and never the tool's text, which can hold a stranger's words.
  const bad = seen.find((s, i) => failed(s) && !seen.slice(i + 1).some((o) => o.name === s.name && o.ok && !failed(o)));
  if (bad) return { ok: false, why: bad.refused === 'rule' ? `One step was refused by a rule${bad.title ? `: "${bad.title}"` : ''}. Please check what was done before you ask again.` : `"${bad.title ?? bad.name}" did not show the asked-for result.` };
  const quoted = [...plan.finish.matchAll(/"([^"]{2,80})"/g)].map((m) => m[1]!);
  if (quoted.length && !quoted.every((q) => shown.toLowerCase().includes(q.toLowerCase()))) {
    return { ok: false, why: `The finish test asked for ${quoted.map((q) => JSON.stringify(q)).join(', ')}, and that was not in what the tool or screen showed.` };
  }
  if (askedAction(plan.goal) && !seen.length) return { ok: false, why: 'No tool or screen look showed the result.' };
  return { ok: true, why: shown.slice(0, 240) };
}

/** If the model said Done and the finish test did not pass on what was shown, say Not finished instead. */
export function honestAnswer(answer: string, plan: Plan, seen: Seen[]): string {
  if (!claimsDone(answer)) return answer;
  const t = finishPassed(plan, seen);
  return t.ok ? answer : `Not finished: ${t.why}`;
}

export function planText(p: Plan): string {
  return `Plan: ${p.goal}\nSteps: ${p.steps}\nFinish test: ${p.finish}\nSay Done only when that finish test passed on what a tool or the screen actually showed.`;
}

/** One send, and one half-done screen step, per turn. A later call is refused in code. */
export class Once {
  private sent = new Set<string>();
  private half = false;
  refuse(name: string, kind: string | undefined, input: unknown): string | undefined {
    if (isSend(name, kind, input) && this.sent.has(name)) return 'A send is never tried again. Tell the owner what happened.';
    if ((name === 'screen_do' || name === 'screen_task') && this.half) return 'A half-done screen step is never tried again.';
    return undefined;
  }
  saw(name: string, kind: string | undefined, input: unknown, result: ToolResult): void {
    if (result.refused === 'arguments') return;
    if (isSend(name, kind, input)) this.sent.add(name);
    if ((name === 'screen_do' || name === 'screen_task') && halfDone(verdict(name, textOf(result)))) this.half = true;
  }
}
