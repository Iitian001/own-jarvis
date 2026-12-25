import * as z from 'zod';

/** page: opens in the browser. program: runs with Node on this computer. folder: something that was there before; Jarvis only proposes changes. */
export type ProjectKind = 'page' | 'program' | 'folder';
const text = z.string();
/** What a visitor does on a page, and what must then be there. `where` is a CSS selector, '' = the whole page. */
export const PageCheck = z.object({ name: text, steps: z.array(z.object({ do: z.enum(['see', 'gone', 'click', 'type', 'press', 'wait']), where: text, text })) });
/** A program gets small made-up files and arguments, and must do the right thing with them. */
export const ProgramCheck = z.object({ name: text, files: z.array(z.object({ path: text, text, modified: text.nullable() })), args: z.array(text), exit: z.number().int(), prints: z.array(text), after: z.array(z.object({ path: text, has: text })), gone: z.array(text) });
export type PageCheck = z.output<typeof PageCheck>; export type ProgramCheck = z.output<typeof ProgramCheck>;
export type ProjectCheck = PageCheck | ProgramCheck;

export type CheckResult = { name: string; ok: boolean; /** what went wrong, or what it showed */ detail?: string };
export type ProjectChange = { path: string; before: string | null; after: string | null };
export type RoundState = 'working' | 'done' | 'unsure' | 'refused' | 'stopped' | 'failed';
/** One piece of work on a project. `version` is what it left behind; 0 = before Jarvis did anything. */
export type ProjectRound = { version: number; words: string; state: RoundState; made: number; from: number; files: number; checks: CheckResult[]; note?: string; missionId?: string; /** the owner changed files himself */ own?: boolean };
export type Project = {
  id: string; name: string; kind: ProjectKind; dir: string; created: number; updated: number;
  /** the version that is in the folder now */ version: number; summary?: string; /** how to use it, or for a folder: what it is */ how?: string; entry?: string; packages: string[];
  /** the mission that works on it now */ busy?: { missionId: string; state: string; doing?: string }; /** newest first */ rounds: ProjectRound[];
  /** picture of the page, GET /api/artifacts/:id */ picture?: string; /** the owner allowed test runs */ mayRun: boolean;
  /** a program the owner started */ running?: { since: number; out: string }; last?: { at: number; out: string; note?: string; ok: boolean; made: string[] };
  /** address while it is open */ url?: string;
};
export type ProjectDetail = Project & { files: { path: string; size: number }[]; /** what the walls around it stop, in plain words */ walls: string[] };
