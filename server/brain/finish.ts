/** A short plan with a finish test. Done is allowed only when that test passed on what a tool or the screen showed. */
import { canon, type ToolResult } from '../../shared/index.ts';

export type Plan = { goal: string; steps: string; finish: string };
export type Seen = { name: string; ok: boolean; text: string; refused?: ToolResult['refused']; /** the tool in words, for the owner */ title?: string; /** its text comes from a mail, a page or another program */ outside?: boolean; /** what kind of action it was, and with which arguments */ kind?: string; input?: unknown };

const ACTION = /\b(open|type|click|fill|send|write|play|save|press|close|delete|buy|mail|message)\b/i;
const FAILED = /not finished|did not (?:load|open)|something else than I typed|middle of a step|it did not work|cannot see whether it (?:went|worked)|cannot read the Word document/i;
const HALF = /not finished: the field shows something else|middle of a step|value_differs|half[- ]done|cannot see whether it (?:went|worked)|cannot read the Word document/i;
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

/** An ordinary press the owner said yes to, with nothing to be seen after it. It is no send (those say "it went") and no half-typed text: a slow page is the usual reason. One such press in Canva shut the screen for the rest of the job (laptop, 30 Dec 2026). Now a fresh look opens it again; control.ts does not press the same thing twice on an unchanged screen. */
const UNSEEN = /I pressed "[^"\n]{0,80}", but cannot see whether it worked; please check\.$/, OTHER = /not finished|field shows|middle of a step|value_differs|half[- ]done|whether it went/i;
export const unseen = (text: string): boolean => { const t = text.trim(); return UNSEEN.test(t) && !OTHER.test(t); };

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
const good = (s: Seen): boolean => s.ok && !failed(s);
const values = (x: unknown): string[] => (x && typeof x === 'object' ? Object.values(x) : []).filter((v) => (typeof v === 'string' ? v.trim().length > 1 : v && typeof v === 'object')).map(canon);
/** This failure was put right. A send only by the very same send. Something that changes things, by a later try that shares what it was about. A half-done step never. */
function mended(s: Seen, i: number, all: Seen[]): boolean {
  if (isSend(s.name, s.kind, s.input)) return all.some((o) => o.name === s.name && good(o) && canon(o.input ?? {}) === canon(s.input ?? {}));
  const said = verdict(s.name, s.text); if (SCREEN.has(s.name) && halfDone(said) && !unseen(said)) return false;
  const loose = !s.kind || s.kind === 'read' || s.name.startsWith('screen_'), had = values(s.input);
  return all.slice(i + 1).some((o) => o.name === s.name && good(o) && (loose || canon(o.input) === canon(s.input) || values(o.input).some((v) => had.includes(v))));
}

/** The plan itself is not proof of anything: its words are the test, not the result. The sentence is ours and never the tool's text, which can hold a stranger's words. */
export function finishPassed(plan: Plan, all: Seen[]): { ok: boolean; why: string } {
  const seen = all.filter((s) => s.name !== 'keep_plan'), shown = seen.map((s) => s.text).join('\n');
  // A photo looked up only to paint or build from it is a help, not the job. Nothing found is no reason to call a finished painting "not finished" (laptop, 30 Dec 2026).
  const help = (s: Seen): boolean => s.name === 'download_media' && !/\b(download|photos?|pictures?|images?|videos?|wallpapers?)\b/i.test(plan.goal);
  const bad = seen.find((s, i) => failed(s) && !help(s) && !mended(s, i, seen));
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

/** The same send, and a half-done screen step, never twice per turn. A later call is refused in code. Another person or another text is another send, and the owner is asked for it like for the first. */
export class Once {
  private sent = new Set<string>();
  private half = false;
  private look = false;
  private key(name: string, input: unknown): string { return `${name} ${canon(input ?? {})}`; }
  refuse(name: string, kind: string | undefined, input: unknown): string | undefined {
    if (isSend(name, kind, input) && this.sent.has(this.key(name, input))) return 'A send is never tried again. Tell the owner what happened.';
    if (SCREEN.has(name) && this.half) return 'A half-done screen step is never tried again.';
    if (SCREEN.has(name) && this.look) return 'Look at the screen first (screen_look): the last press may have worked. Then go on from what is there, and do not press the same thing again if it worked.';
    return undefined;
  }
  saw(name: string, kind: string | undefined, input: unknown, result: ToolResult): void {
    if (result.refused && result.refused !== 'stopped') return; // nothing ran: a no, a rule, wrong arguments or no answer. A stop can come in the middle
    if (isSend(name, kind, input)) this.sent.add(this.key(name, input));
    if (name === 'screen_look' && result.ok) this.look = false;
    if (!SCREEN.has(name)) return; const said = verdict(name, textOf(result)); if (unseen(said)) this.look = true; else if (halfDone(said)) this.half = true;
  }
}
