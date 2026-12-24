import type { Labels } from './tools.ts';

export type Budget = { tokens: number; toolCalls: number; wallMs: number; agents: number; depth: number };
export type Spent = { tokens: number; toolCalls: number; agents: number; startedAt: number };
export type MissionState = 'planning' | 'running' | 'needs-owner' | 'done' | 'failed' | 'stopped';
export type AgentState = 'queued' | 'running' | 'waiting' | 'done' | 'failed' | 'stopped';
export type Agent = {
  id: string; missionId: string; parentId?: string; name: string; task: string; state: AgentState;
  /** Real current step, e.g. "reading bbc.com". */
  doing?: string; tokens: number; labels?: Labels; result?: string; error?: string; started?: number; ended?: number;
};
export type Mission = {
  id: string; goal: string; finishTest?: string; state: MissionState; budget: Budget; spent: Spent; created: number; ended?: number;
  agents: Agent[]; answer?: string; error?: string; conversationId?: string;
};
export type StartMission = { goal: string; finishTest?: string; budget?: Partial<Budget>; width?: number; conversationId?: string };

export type SkillKind = 'guide' | 'macro' | 'code';
export type SkillState = 'draft' | 'waiting' | 'active' | 'off' | 'changed';
export type Skill = {
  name: string; kind: SkillKind; version: number; description: string; source: 'owner' | 'learned' | 'imported';
  state: SkillState; sha: string; tools: string[]; /** made while outside text was in context */ untrusted: boolean;
  body?: string; tests?: { args: unknown; expect: unknown; ok?: boolean; got?: unknown }[]; lastUsed?: number;
};
