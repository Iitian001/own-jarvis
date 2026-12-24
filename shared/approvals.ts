import type { ActionKind, Flow, Labels, Risk, RunOrigin, Target } from './tools.ts';

/** ask = consequential actions ask. auto = reversible ones run by themselves until it ends. locked = only looking. */
export type Mode = 'ask' | 'auto' | 'locked';
export type SafetyState = { mode: Mode; /** when auto ends, ms */ autoUntil?: number; halted: boolean };

/** Everything the gate looks at. Built by code from the real call. */
export type GateAction = {
  tool: string;
  args: unknown;
  risk: Risk;
  kind: ActionKind;
  reversible: boolean;
  flow?: Flow;
  target?: Target;
  preview: string;
  /** Fingerprint of the thing acted on (a control on a page). Part of the approval hash. */
  binding?: string;
};
export type GateContext = { runId: string; origin: RunOrigin; labels: Labels; signal: AbortSignal; agentId?: string };
export type Decision = { do: 'run' | 'ask' | 'refuse'; reason: string };

export type ApprovalStatus = 'pending' | 'approved' | 'denied' | 'expired' | 'cancelled' | 'used';
/** Built by code. The model never writes any of this. */
export type Approval = {
  id: string;
  runId: string;
  agentId?: string;
  origin: RunOrigin;
  tool: string;
  title: string;
  /** Complete text of what will happen. Show all of it; wrap, never cut. */
  preview: string;
  /** Why it is asking. */
  reason: string;
  kind: ActionKind;
  risk: Risk;
  reversible: boolean;
  /** SHA-256 of the exact tool + arguments + binding. The UI sends it back with the answer. */
  digest: string;
  /** Exact arguments, secrets removed. */
  args: unknown;
  created: number;
  expires: number;
  status: ApprovalStatus;
};
export type AuditRow = { seq: number; ts: number; actor: string; kind: string; runId?: string; tool?: string; body: unknown };
