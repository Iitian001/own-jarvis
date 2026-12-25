import type { Labels } from './tools.ts';

export type Budget = { tokens: number; toolCalls: number; wallMs: number; agents: number; depth: number };
export type Spent = { tokens: number; toolCalls: number; agents: number; startedAt: number; /** working time so far; time while Jarvis is closed does not count */ activeMs?: number };
export type MissionState = 'planning' | 'running' | 'needs-owner' | 'done' | 'failed' | 'stopped';
export type AgentState = 'queued' | 'running' | 'waiting' | 'done' | 'failed' | 'stopped';
export type Agent = {
  id: string; missionId: string; parentId?: string; name: string; task: string; state: AgentState;
  /** Real current step, e.g. "reading bbc.com". */
  doing?: string; tokens: number; /** who does the thinking, e.g. "ChatGPT plan" */ model?: string; labels?: Labels; result?: string; error?: string; started?: number; ended?: number;
};
export type Mission = {
  id: string; goal: string; /** 'council' or 'workshop'; left out = research */ kind?: string; finishTest?: string; state: MissionState; budget: Budget; spent: Spent; created: number; ended?: number;
  agents: Agent[]; answer?: string; error?: string; conversationId?: string;
  /** Saved report (GET /api/artifacts/:id). `answer` holds the same text. */
  reportId?: string;
  /** Everything its agents have read. */
  labels?: Labels;
  /** 'needs-owner' only: the action that may already have happened when Jarvis was closed. "Continue" must say skip or again. */
  unsure?: string;
};
export type StartMission = { goal: string; finishTest?: string; budget?: Partial<Budget>; width?: number; conversationId?: string };

export type SkillKind = 'guide' | 'macro' | 'code';
export type SkillState = 'draft' | 'waiting' | 'active' | 'off' | 'changed';
/** Kinds of agents that can get a ready-made guide: a new project, a change to one, a mission, the council. */
export type GuidePlace = 'build' | 'change' | 'missions' | 'council';
/** A guide that ships with Jarvis (skills/packs). Read-only: the owner can only switch it on and off. */
export type PackSkill = {
  name: string; title: string; pack: string; description: string; /** what the owner has at the end */ gives: string; /** a sentence that starts it */ example: string; on: boolean; /** a skill of the owner with this name is used instead */ own?: boolean;
  tools: string[]; parts: { name: string; about: string; size: number }[]; size: number;
  /** empty when the whole text was written for Jarvis */ sources: { name: string; url: string; commit: string; by: string; licence: string; files: string[] }[]; licence: string; /** what was changed from the sources */ changed: string;
};
export type SkillPack = { id: string; title: string; about: string; on: boolean; skills: PackSkill[] };
export type Skill = {
  name: string; kind: SkillKind; version: number; description: string; source: 'owner' | 'learned' | 'imported';
  state: SkillState; sha: string; tools: string[]; /** made while outside text was in context */ untrusted: boolean;
  body?: string; tests?: { args: unknown; expect: unknown; /** recorded tool answers used while testing */ given?: { tool: string; result: unknown }[]; ok?: boolean; got?: unknown }[]; lastUsed?: number;
  /** Things worth a look before approving, found by code. */
  warnings?: string[]; created?: number;
};
