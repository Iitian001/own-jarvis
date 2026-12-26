/** The one place where a real approval key (Ctrl+Alt+Y, Ctrl+Alt+N) answers a question. The programs on Windows only say which key they saw and for which question; the rules are kept here.
 *  Two programs can see the keys: the hands helper, and the glass display when no helper is armed. Only one of them counts at a time. */
import type { Bus } from './bus.ts';
import type { Gate } from './gate.ts';

export type KeyQuestion = { id: string; digest: string };
export type KeyAnswer = KeyQuestion & { yes: boolean };
/** The hands helper. */
export type ApprovalKeys = { /** the question on show, or none */ arm(q: KeyQuestion | undefined): void; /** the helper says which question it is armed with now */ ready(fn: (q: KeyQuestion | undefined) => void): void; listen(fn: (a: KeyAnswer) => void): void };
/** unread: there is more below. read: the owner saw all of it. failed: it could not be drawn, the page has to show it. */
export type DisplayState = KeyQuestion & { state: 'read' | 'unread' | 'failed' } | 'nothing';
/** The glass display on top of Windows. */
export type ApprovalDisplay = {
  /** what it last said it shows; undefined: there is none, or it is switched off */ showing(): DisplayState | undefined; changed(fn: () => void): void;
  /** its own keys may answer this one, or none */ allow(q: KeyQuestion | undefined): void; listen(fn: (a: KeyAnswer) => void): void;
  /** a yes came before the end was read: scroll on */ more(q: KeyQuestion): void;
};
/** As long as the page keeps its own Allow button shut: a key already on its way must not count for a question nobody has seen yet. The programs keep the same time (native/windows-hands/src/keys.rs). */
export const LOOK_MS = 700;
const same = (a: KeyQuestion | undefined, b: KeyQuestion | undefined): boolean => a?.id === b?.id && a?.digest === b?.digest;

/** `now`: a clock that never jumps. Returns the switch for the end: after it no key and no word of a helper does anything here. A helper says that it has ended only after Jarvis has closed. */
export function answerByKey(gate: Pick<Gate, 'open' | 'answer'>, bus: Bus, { keys, display }: { keys?: ApprovalKeys; display?: ApprovalDisplay }, now: () => number = () => performance.now()): () => void {
  let off = false;
  let shown: (KeyQuestion & { at: number; /** what the display said of it, also when the display has gone since */ read?: boolean }) | undefined, armed: KeyQuestion | undefined, allowed: KeyQuestion | undefined;
  const plain = (): KeyQuestion | undefined => shown && { id: shown.id, digest: shown.digest }, byHelper = (): boolean => !!shown && same(armed, shown);
  // The page and the glass display show the oldest open question; the time counts from when it got there, not from when it was asked.
  const look = () => {
    if (off) return; const q = gate.open()[0]; if (!same(q, shown)) { shown = q && { id: q.id, digest: q.digest, at: now() }; armed = undefined; keys?.arm(plain()); }
    const d = display?.showing(); if (shown && d && d !== 'nothing' && same(d, shown)) { if (d.state !== 'failed') shown.read = d.state === 'read'; else shown.read ??= true; }
    const may = d && !byHelper() ? plain() : undefined; if (!same(may, allowed)) { allowed = may; display!.allow(may); }
  };
  const answer = (a: KeyAnswer, helper: boolean) => {
    if (off) return; look(); const s = shown; if (!s || !same(a, s) || helper !== byHelper() || now() - s.at < LOOK_MS) return;
    // Where the display shows the question, a yes needs its word that all of it was seen. No word is no.
    if (a.yes && !(s.read ?? !display?.showing())) { display?.more({ id: s.id, digest: s.digest }); bus.emit({ type: 'notice', level: 'warn', text: 'A yes with the keys counts only when the whole question was seen. Scroll to its end on the glass display first, or answer with the buttons in the window of Jarvis.' }); return; }
    gate.answer(s.id, s.digest, a.yes, 'key', false);
  };
  keys?.ready((q) => { armed = q; look(); }); keys?.listen((a) => answer(a, true));
  display?.changed(look); display?.listen((a) => answer(a, false));
  const stops = [bus.on('approval.request', look), bus.on('approval.resolved', look)]; look();
  return () => { off = true; for (const s of stops) s(); };
}
