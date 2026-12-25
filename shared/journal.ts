/** The journal: one row for each thing that was asked, so that Jarvis can get better. It stays on this laptop. server/journal writes it. */
/** self = nobody asked just now: a planned task, a protocol that starts by itself. click = a button on a page. */
export type JournalSource = 'typed' | 'spoken' | 'click' | 'self';
export type JournalWay = 'instant' | 'recipe' | 'plan' | 'protocol' | 'chat' | 'mission';
/** unclear = not understood. refused = my rules do not allow it. no = the owner said no. */
export type JournalResult = 'done' | 'failed' | 'unclear' | 'stopped' | 'refused' | 'no';
export type JournalStep = { what: string; ms: number; ok: boolean; why?: string; /** on the screen, with a tool, waiting for the owner */ on: 'screen' | 'tool' | 'owner' | 'self' };
export type JournalRow = {
  id: string; ts: number; /** local day, 2026-12-25 */ day: string; source: JournalSource; /** the owner's own words. Only these can become a goal. */ own: boolean;
  /** what was asked. Typed text, codes and message texts are left out and shown as […]. */ text: string; way: JournalWay; result: JournalResult; /** in Jarvis's own words */ reason: string;
  /** model = the AI service, not Jarvis. crash = Jarvis ended in the middle. */ fault: '' | 'model' | 'crash'; ms: number; /** of these, waiting for the owner's answer */ waited: number; slow: boolean;
  steps: JournalStep[]; /** programs that took part */ apps: string[]; speech?: { ms?: number; engine?: string; /** the last words heard, when they were joined to earlier ones */ heard?: string };
  /** The owner had to say it again, or corrected it, within a minute. */ again?: 'repeated' | 'corrected'; /** what he said then */ againText?: string;
  version: string; runId?: string; conversationId?: string; missionId?: string;
};
export const JOURNAL_FILTERS = ['all', 'failed', 'slow', 'spoken'] as const;
export type JournalFilter = (typeof JOURNAL_FILTERS)[number];
export type JournalCount = { asked: number; done: number; failed: number; unclear: number; stopped: number; refused: number; no: number; slow: number; spoken: number; again: number; /** the middle time of what was done, without waiting for the owner */ typical?: number };
export type JournalVersion = JournalCount & { version: string; from: number; to: number };
/** Before and after the last update of Jarvis. broke / mended: sentences used in both. */
export type JournalCompare = { before: JournalVersion; after: JournalVersion; broke: string[]; mended: string[] };
export type JournalNumbers = { on: boolean; week: JournalCount; days: { day: string; asked: number; bad: number }[]; compare?: JournalCompare; rows: number; /** rows are kept this many days, then only their numbers */ keep: number };
export type JournalReport = { name: string; path: string; text: string; made: number; masked: boolean };
