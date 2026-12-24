/** Jarvis improves its own code: what the Improve page shows. server/improve does the work, scripts/start.mjs picks the version. */

/**
 * writing: a copy is being changed. checking: type check, rules and a second reader; nothing has run yet. ready: waits for the owner's yes.
 * testing: the owner said yes, now all tests run. waiting: passed, waits for a quiet moment to restart. done: in use (or was).
 * paused: see `paused`. returned: it was in use and did not work, so the version before it came back.
 */
export type ImproveState = 'writing' | 'checking' | 'ready' | 'testing' | 'waiting' | 'done' | 'paused' | 'failed' | 'dropped' | 'returned';
export type ImproveGoal = { kind: 'test'; /** what the new test shows */ text: string } | { kind: 'sentence'; /** these sentences must be understood without a model */ sentences: string[]; text: string } | { kind: 'time'; text: string };
export type ImproveFile = { path: string; what: string; added: number; removed: number; isNew: boolean };
export type ImproveCheck = { name: string; /** null = could not run here, `detail` says why */ ok: boolean | null; detail?: string; ms?: number };
export type ImproveNumbers = { what: string; before: string; after: string };
export type ImproveUpdate = {
  id: string; title: string; /** the owner's own words, or what Jarvis noticed */ words: string; goal: ImproveGoal; state: ImproveState; created: number; updated: number;
  /** nobody asked for it just now */ background: boolean;
  /** what it is doing now, in one line */ doing?: string;
  /** what gets better, in plain words */ summary?: string;
  files: ImproveFile[]; checks: ImproveCheck[]; numbers: ImproveNumbers[];
  /** the question is open now */ asked: boolean;
  paused?: { why: 'limit' | 'tokens' | 'stopped' | 'background' | 'trouble'; text: string };
  error?: string; version?: number; tokens: number;
};
export type ImproveIdea = { id: string; title: string; why: string; kind: 'code' | 'skill' | 'note'; times: number; created: number };
export type ImproveVersion = { n: number; title: string; made?: number; inUse: boolean; /** used earlier */ used?: number; files: number; /** it did not work */ bad?: string; /** made for an older download */ older?: boolean; numbers: ImproveNumbers[] };
export type ImproveStatus = {
  ideas: ImproveIdea[]; updates: ImproveUpdate[]; versions: ImproveVersion[]; /** 0 = the original */ running: number; previous: number;
  /** Started by "npm start", so Jarvis can restart itself. */ starter: boolean;
  /** Changes made for an older download: they can be put on top of the new one. */ redo?: { version: number; titles: string[] };
  note?: { at: number; level: 'info' | 'warn'; text: string }; tokens: { today: number; most: number };
};
export type ImproveQuestion = { update: ImproveUpdate; /** the text of the question */ text: string; changes: { path: string; before: string | null; after: string }[] };
