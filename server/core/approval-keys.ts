/** Which question a real approval key (Ctrl+Alt+Y, Ctrl+Alt+N) answers. The helper is told the question on show, says which one its key was for, and only that one can be answered. */
import type { Bus } from './bus.ts';
import type { Gate } from './gate.ts';

export type KeyQuestion = { id: string; digest: string };
export type KeyAnswer = KeyQuestion & { yes: boolean };
export type ApprovalKeys = { /** the question on show, or none */ arm(q: KeyQuestion | undefined): void; listen(fn: (a: KeyAnswer) => void): void };
/** As long as the page keeps its own Allow button shut: a key already on its way must not count for a question nobody has seen yet. The helper keeps the same time (approve.rs). */
export const LOOK_MS = 700;

/** `now`: a clock that never jumps. */
export function answerByKey(gate: Pick<Gate, 'open' | 'answer'>, bus: Bus, keys: ApprovalKeys, now: () => number = () => performance.now()): void {
  let shown: (KeyQuestion & { at: number }) | undefined;
  // The page and the glass display show the oldest open question; the time counts from when it got there, not from when it was asked.
  const look = () => {
    const q = gate.open()[0]; if (q?.id === shown?.id && q?.digest === shown?.digest) return;
    shown = q && { id: q.id, digest: q.digest, at: now() }; keys.arm(q && { id: q.id, digest: q.digest });
  };
  keys.listen((a) => {
    look(); const s = shown; if (!s || a.id !== s.id || a.digest !== s.digest || now() - s.at < LOOK_MS) return;
    gate.answer(s.id, s.digest, a.yes, 'key', false);
  });
  bus.on('approval.request', look); bus.on('approval.resolved', look); look();
}
