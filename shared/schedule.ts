/** `remind` only tells the owner something (may repeat after a crash). `act` runs a model with tools (never repeats by itself). */
export type JobKind = 'remind' | 'act' | 'watch';
export type JobWhen =
  | { type: 'once'; at: number }
  | { type: 'cron'; cron: string; tz: string }
  | { type: 'every'; minutes: number };
export type Job = {
  id: string; kind: JobKind; title: string; when: JobWhen;
  /** remind: words to say. act: the task. watch: what to compare. */
  text: string; watch?: { source: string; selector?: string; condition: string; last?: string };
  tools?: string[]; graceMs: number; nextAt: number | null; enabled: boolean; fails: number; created: number;
};
export type NewJob = Pick<Job, 'kind' | 'title' | 'when' | 'text'> & Partial<Pick<Job, 'watch' | 'tools' | 'graceMs'>>;
export type JobRun = { jobId: string; slot: number; state: 'started' | 'done' | 'failed' | 'missed' | 'interrupted' | 'retry'; started: number; ended?: number; /** result or reason, short */ note?: string };
