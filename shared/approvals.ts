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
  /** Set by our own code only, never from a model or a page: the owner's own sentence asked for exactly this step, and it does not delete, overwrite, send, pay or run a command. With the setting `asks.few` it needs no question. */
  free?: true;
  /** For the question card, see Approval. The gate shows them; the hash covers args and binding only, so everything in here must also be in one of those. */
  steps?: ApprovalStep[];
  changes?: ApprovalChange[];
};
export type GateContext = { runId: string; origin: RunOrigin; labels: Labels; signal: AbortSignal; agentId?: string; /** digest of the one action the owner's own sentence asked for (see Said). Set by Run after its checks, never by a tool. */ said?: string; /** a private chat: the log says what kind of thing was done, not the words */ quiet?: boolean };
export type Decision = { do: 'run' | 'ask' | 'refuse'; reason: string };

/** One step of a longer plan, in plain words. `detail` holds text it will type or an address it will open: complete, never cut. */
export type ApprovalStep = { text: string; detail?: string };
/** One field that is not what the owner saw before. An empty `before` means new, an empty `after` means removed. */
export type ApprovalChange = { label: string; before: string; after: string };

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
  /** One question for a whole plan: every step a yes covers, in order. The preview says the same in one text. */
  steps?: ApprovalStep[];
  /** What is different since the owner last saw this (a form that was filled in again). */
  changes?: ApprovalChange[];
};
export type AuditRow = { seq: number; ts: number; actor: string; kind: string; runId?: string; tool?: string; body: unknown };
