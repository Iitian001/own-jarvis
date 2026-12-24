/**
 * HTTP routes the PAGE calls on each part (UI wrote this list; the owning part implements it with ctx.http.route).
 * If a route is missing, the page hides that feature or says that the part is not there, so nothing breaks.
 * If you already made a route with another shape, keep yours and change the line here: the page follows this file.
 * `body` and `reply` are types only. All routes need the owner's session, like every /api route.
 */
import type { ProviderInfo, ProviderKind, Usage } from './brain.ts';
import type { Conversation, Memory, MemoryArea, StoredMessage } from './memory.ts';
import type { Job, JobRun, NewJob } from './schedule.ts';
import type { ScreenStatus } from './screen.ts';
import type { Mission, Skill, SkillState } from './swarm.ts';
import type { VoiceStatus } from './voice.ts';

export type AuthStatus = { signedIn: boolean; account?: string; plan?: string; note?: string; /** a sign-in window is open and we wait for it */ pending?: boolean };
/** `key` only ever goes from the page to the server. */
export type ProviderDraft = { label: string; kind: ProviderKind; baseUrl?: string; key?: string; models?: { fast?: string; smart?: string }; enabled?: boolean; order?: number };
export type ProviderTest = { ok: boolean; /** plain English */ message: string; ms?: number; models?: string[] };
export type VoiceChoice = { id: string; label: string; ready: boolean };
export type McpServerInfo = { id: string; name: string; url?: string; command?: string; enabled: boolean; state: 'ready' | 'off' | 'error' | 'connecting'; note?: string; tools: number };

export type PartApi = {
  // BRAIN
  'GET /api/auth': { reply: AuthStatus };
  /** Starts the official sign-in. The page opens `url` in a new tab; the `auth` event says when it is done. */
  'POST /api/auth/login': { reply: { url: string } };
  'POST /api/auth/cancel': { reply: { ok: boolean } };
  'POST /api/auth/logout': { reply: { ok: boolean } };
  'GET /api/providers': { reply: ProviderInfo[] };
  'POST /api/providers': { body: ProviderDraft; reply: ProviderInfo };
  'PATCH /api/providers/:id': { body: Partial<ProviderDraft>; reply: ProviderInfo };
  'DELETE /api/providers/:id': { reply: { ok: boolean } };
  /** One small real request to a saved provider: is it reachable, is the key good, which models are there. */
  'POST /api/providers/:id/test': { reply: ProviderTest };
  'GET /api/usage': { reply: { providerId: string; model: string; today: Usage }[] };
  'GET /api/conversations': { /** ?q= full-text search */ reply: Conversation[] };
  'GET /api/conversations/:id/messages': { /** oldest first */ reply: StoredMessage[] };
  'PATCH /api/conversations/:id': { body: { title: string }; reply: { ok: boolean } };
  'DELETE /api/conversations/:id': { reply: { ok: boolean } };
  // TOOLS
  'GET /api/memory': { /** ?q= */ reply: Memory[] };
  'POST /api/memory': { body: { text: string; area: MemoryArea; pinned?: boolean }; reply: { ok: boolean; id?: string; why?: string } };
  'PATCH /api/memory/:id': { body: { text?: string; area?: MemoryArea; pinned?: boolean }; reply: { ok: boolean; why?: string } };
  'DELETE /api/memory/:id': { reply: { ok: boolean } };
  'GET /api/jobs': { reply: { jobs: Job[]; /** newest first */ runs: JobRun[] } };
  'POST /api/jobs': { body: NewJob; reply: Job };
  /** Plain words: "tomorrow at 9", "every weekday 8:30". Nothing is saved. */
  'POST /api/jobs/when': { body: { text: string }; reply: { ok: boolean; when?: Job['when']; nextAt?: number; why?: string } };
  'PATCH /api/jobs/:id': { body: Partial<Pick<Job, 'title' | 'text' | 'when' | 'enabled'>>; reply: { ok: boolean } };
  'DELETE /api/jobs/:id': { reply: { ok: boolean } };
  'GET /api/mcp': { reply: McpServerInfo[] };
  // SWARM
  'GET /api/missions': { /** newest first */ reply: Mission[] };
  'DELETE /api/missions/:id': { reply: { ok: boolean } };
  'GET /api/skills': { reply: Skill[] };
  'PATCH /api/skills/:name': { body: { state: Extract<SkillState, 'active' | 'off'>; /** the version the owner looked at */ sha: string }; reply: { ok: boolean; why?: string } };
  'DELETE /api/skills/:name': { reply: { ok: boolean } };
  // VOICE
  'GET /api/voice': { reply: { status: VoiceStatus; voices: VoiceChoice[] } };
  /** Fetches the voice files. Progress comes as voice.status events. */
  'POST /api/voice/download': { reply: { ok: boolean; why?: string } };
  // SCREEN
  'GET /api/screen': { reply: ScreenStatus };
};
