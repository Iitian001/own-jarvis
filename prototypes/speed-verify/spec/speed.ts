import type { AskKind, HandsQuery, Id, Look, Ms, StepOutcome, TaskLane } from '../../../research/contracts.ts';

/** Changes to the helper messages in contracts.ts. `approved` (HandsApproval) goes away. */
export interface HandsGuard {
  ticket?: string;                    // one use, 120 s, dies on stop or new task
  expect?: Record<string, string>;    // field name -> exact full text that must be on screen when the button is pressed
  app?: string; win?: string;         // needed to ask early for a button that is not on screen yet
}
export type HandsStep2 = { do: 'click' | 'press' | 'set' | 'type' | 'key' | 'wait' | 'open' | 'front' | 'wheel'; text?: string; keys?: string; target?: string; ms?: number } & HandsQuery & HandsGuard;
export type HandsRequest2 = { id: number } & (
  | { op: 'task'; on: true; task: number }                                   // number must rise; a stopped number never works again
  | { op: 'task'; on: false }
  | { op: 'do'; task: number; steps: HandsStep2[]; dry?: boolean; observe?: number });
export interface NeedsApproval {
  err: 'needs_approval'; ticket: string; early: boolean;
  blind: boolean;                     // a field could not be read: show a picture on the card, never ask early
  target: { act: string; name: string; role: string; app: string; win: string; what: string };
  form: Record<string, string>;       // what the card must show; read by the helper, never by the model
}
/** To build: the yes is given by a real key press the helper sees itself. */
export type HandsAnswer = { op: 'arm'; tickets: string[]; via: 'owner-page' } | { ev: 'answer'; tickets: string[]; yes: boolean; via: 'hardware-key' };

export interface PlanLine { do: string; args: Record<string, string>; source: 'owner' | 'model' | 'macro' }
export interface Router { route(text: string, look: Look | null): { lane: TaskLane; lines: PlanLine[] } | { which: string[] } | null } // null = ask the model
export interface Recipe {
  id: string; build(a: Record<string, string>): string;                       // address
  origin: string;                                                             // checked again at the final button
  final?: { find: HandsQuery; kind: AskKind; expect(a: Record<string, string>): Record<string, string> };
}
export interface WarmPool {                                                    // Jarvis's own Chrome only
  keep(origins: string[], max: number): Promise<void>;                        // hidden tabs of sites the owner chose
  take(address: string): Promise<{ tab: string; wasWarm: boolean }>;
}
export interface Job {                                                         // one owner of the hands
  readonly no: number; readonly dead: boolean;                                // dead for good after stop or a newer command
  ahead(lines: PlanLine[]): Promise<NeedsApproval[]>;                         // dry run: every question, before anything moves
  run(line: PlanLine): Promise<StepOutcome>;
}
export interface Timing {                                                      // log every command; the only source for speed claims
  id: Id; said: string; lane: TaskLane | 'look'; system: 'windows' | 'test';
  speechEnd?: Ms; finalText?: Ms; firstModelLine?: Ms; firstAction?: Ms; appReacted?: Ms; cardShown?: Ms; ownerYes?: Ms; done?: Ms; modelCalls: number; tokensOut: number;
}
