/** Shapes of the HTTP answers the core gives. Parts add their own routes and export their own types from shared/. */
import type { Approval, AuditRow, SafetyState } from './approvals.ts';
import type { ToolInfo } from './tools.ts';
import type { Health } from './telemetry.ts';
import type { Settings } from './settings.ts';

export type HttpApi = {
  'GET /api/state': { version: string; safety: SafetyState; settings: Settings; health: Health[]; approvals: Approval[]; platform: string; dataDir: string; secrets: { backend: string; note: string } };
  'POST /api/ticket': { ticket: string };
  'GET /api/health': Health[];
  'GET /api/tools': ToolInfo[];
  'POST /api/tools/recheck': ToolInfo[];
  'GET /api/approvals': Approval[];
  'POST /api/approvals/:id': { ok: boolean };
  'GET /api/activity': AuditRow[];
  'GET /api/audit/verify': { ok: boolean; rows: number; at?: number; why?: string };
  'GET /api/settings': Settings;
  'PATCH /api/settings': Settings;
  'POST /api/safety/mode': SafetyState;
  'POST /api/safety/stop': { ok: true };
  'POST /api/safety/kill': SafetyState;
  'POST /api/safety/release': SafetyState;
  'POST /api/undo/:callId': { ok: boolean; why?: string };
  'GET /api/grants': { id: string; tool: string; exact: boolean; expires: number }[];
  'POST /api/grants': { id: string };
  'DELETE /api/grants/:id': { ok: boolean };
};
export type ApiError = { error: string };
