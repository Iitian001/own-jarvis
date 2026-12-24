import type { Fact, Lane, Look, RunHandle, ScreenTarget } from '../../shared/index.ts';
import type { Msg } from './hands.ts';

/** A place on screen: from the newest look, by pixel, or by its name (bound when it appears). */
export type At = ScreenTarget | { name: string; role?: string };
export type Step =
  | { do: 'press'; at: At; button?: 'left' | 'right'; count?: 1 | 2 }
  | { do: 'type'; into?: At; text: string; replace?: boolean }
  | { do: 'keys'; chord: string }
  | { do: 'scroll'; dy: number }
  /** built: the address comes from our own recipe code. No tool input or plan line can set it, and control.ts drops it once the run holds private or outside data. */
  | { do: 'open'; url: string; built?: boolean }
  | { do: 'app'; name: string }
  | { do: 'path'; path: string }
  | { do: 'focus'; windowId: string }
  | { do: 'window'; what: 'min' | 'max' | 'restore' | 'close' | 'desktop'; windowId?: string };
/** Who wrote the step. Decided by code: grammar rules = owner, plan lines = model, saved lines = macro. */
export type By = 'owner' | 'model' | 'macro';
export type Who = { run: RunHandle; by: By; ownerText: string; signal: AbortSignal };

/** A fact plus what the driver needs to act on exactly that thing. */
export type Found = Fact & { ticket: { step?: Msg; fp?: unknown; x?: number; y?: number; box?: [number, number, number, number]; windowId?: string; target?: string } };
export interface Driver {
  readonly lane: Lane;
  look(o: { picture?: boolean; signal: AbortSignal }): Promise<Look>;
  /** What this step would touch, read now. Touches nothing. `fresh`: for a question to the owner, so what is filled in is read again from the window itself. */
  fact(s: Step, signal: AbortSignal, fresh?: boolean): Promise<Found>;
  /** Does it. Only control.ts may call this, from inside the gate. */
  emit(s: Step, f: Found, o: { approved: boolean; signal: AbortSignal }): Promise<void>;
}
/** Refused by a rule. `level`: block = never, handoff = the owner does it, now = not possible at the moment. */
export class Refused extends Error { readonly level: 'block' | 'handoff' | 'now'; constructor(level: Refused['level'], why: string) { super(why); this.name = 'Refused'; this.level = level; } }
/** The screen is not as expected. Look again and plan again. */
export class Replan extends Error { constructor(why: string) { super(why); this.name = 'Replan'; } }
/** The owner used the mouse or keyboard before this step began. Nothing was touched, so looking again and repeating the step is safe. */
export class Moved extends Replan { constructor() { super('You used the mouse or keyboard, so I look again first.'); } }
/** The owner took the mouse or keyboard in the middle of a step. */
export class OwnerMoved extends Error { constructor() { super('You took over, so I paused.'); this.name = 'OwnerMoved'; } }
export class Stopped extends Error { constructor(why = 'Stopped.') { super(why); this.name = 'Stopped'; } }
export const nothing = (lane: Lane, app = '', title = ''): Found => ({ lane, app, title, role: 'none', name: '', labels: [], editable: false, multiline: false, secret: false, disabled: false, opaque: true, id: '', ticket: {} });
export const sleep = (ms: number, s?: AbortSignal): Promise<void> => new Promise((ok, no) => { if (s?.aborted) return no(new Stopped()); const t = setTimeout(() => { s?.removeEventListener('abort', ab); ok(); }, ms); const ab = () => { clearTimeout(t); no(new Stopped()); }; s?.addEventListener('abort', ab, { once: true }); });
