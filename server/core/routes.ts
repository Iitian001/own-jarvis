/** The core's own routes and messages, including every OWNER-ONLY control. Nothing here is reachable by a model. */
import * as z from 'zod';
import type { SafetyState, SettingsPatch } from '../../shared/index.ts';
import type { Artifacts } from './artifacts.ts';
import type { Audit } from './audit.ts';
import type { Sessions } from './auth-session.ts';
import { VERSION, type Config } from './config.ts';
import type { Gate } from './gate.ts';
import type { HealthBoard } from './health.ts';
import { HANDLED, HttpError, type HttpServer } from './http.ts';
import type { Runs } from './runs.ts';
import type { Safety } from './safety.ts';
import type { Secrets } from './secrets.ts';
import type { SettingsStore } from './settings.ts';
import type { ToolRegistry } from './tools.ts';
import type { WsHub } from './ws.ts';

type Deps = { config: Config; sessions: Sessions; http: HttpServer; ws: WsHub; gate: Gate; safety: Safety; runs: Runs; audit: Audit; settings: SettingsStore; tools: ToolRegistry; health: HealthBoard; secrets: Secrets; artifacts: Artifacts };

export function coreRoutes(d: Deps): void {
  const { http, ws, gate, safety, runs, audit, settings, tools, health } = d;
  const mode = (m: SafetyState['mode'], minutes?: number) => safety.setMode(m, minutes);
  const Answer = z.object({ digest: z.string().length(64), yes: z.boolean(), via: z.enum(['click', 'voice']).default('click') });
  const answer = (id: string, a: z.output<typeof Answer>) => gate.answer(id, a.digest, a.yes, a.via, settings.get().voice.approveByVoice);

  http.route('GET /api/state', {}, () => ({ version: VERSION, safety: safety.state, settings: settings.get(), health: health.list(), approvals: gate.open(), platform: d.config.platform, dataDir: d.config.dataDir, secrets: { backend: d.secrets.backend, note: d.secrets.note } }));
  // Another tab of this page asks an open one for a ticket (web/src/lib/link.ts).
  http.route('POST /api/ticket', {}, () => ({ ticket: d.sessions.ticket() }));
  http.route('GET /api/health', {}, () => health.list());
  http.route('GET /api/tools', {}, () => tools.info());
  http.route('POST /api/tools/recheck', {}, async () => { await tools.recheck(); return tools.info(); });
  http.route('GET /api/approvals', {}, () => gate.open());
  http.route('POST /api/approvals/:id', { body: Answer }, (r) => { const a = answer(r.params.id!, r.body); if (!a.ok) throw new HttpError(409, a.why ?? 'no'); return { ok: true }; });
  http.route('GET /api/activity', { query: z.object({ limit: z.coerce.number().int().min(1).max(1000).optional(), before: z.coerce.number().int().optional(), runId: z.string().optional() }) }, (r) => audit.list(r.query));
  http.route('GET /api/audit/verify', {}, () => audit.verify());
  http.route('GET /api/settings', {}, () => settings.get());
  http.route('PATCH /api/settings', { body: z.record(z.string(), z.record(z.string(), z.unknown())) }, (r) => { try { return settings.ownerPatch(r.body as SettingsPatch); } catch (e) { if (e instanceof z.ZodError) throw new HttpError(400, e.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')); throw e; } });
  http.route('POST /api/safety/mode', { body: z.object({ mode: z.enum(['ask', 'auto', 'locked']), minutes: z.number().int().min(5).max(480).optional() }) }, (r) => mode(r.body.mode, r.body.minutes));
  http.route('POST /api/safety/stop', {}, () => { runs.stopAll(); return { ok: true }; });
  http.route('POST /api/safety/kill', {}, () => safety.kill('owner'));
  http.route('POST /api/safety/release', {}, () => safety.release());
  http.route('POST /api/undo/:callId', {}, (r) => runs.undo(r.params.callId!));
  http.route('GET /api/grants', {}, () => gate.grants());
  http.route('POST /api/grants', { body: z.object({ tool: z.string().max(100), days: z.number().int().min(1).max(90).default(30) }) }, (r) => { if (!tools.get(r.body.tool)) throw new HttpError(404, 'There is no such tool.'); return { id: gate.grant(r.body.tool, null, r.body.days) }; });
  http.route('DELETE /api/grants/:id', {}, (r) => ({ ok: gate.revoke(r.params.id!) }));
  http.route('GET /api/artifacts/:id', {}, (r) => {
    const a = d.artifacts.info(r.params.id!), data = a && d.artifacts.read(a.id); if (!a || !data) throw new HttpError(404, 'That file is gone.');
    const safe = /^(image\/(png|jpeg|webp|gif)|audio\/wav|text\/plain)$/.test(a.mime); // never let made-up HTML or SVG run on our own address
    r.res.setHeader('content-type', safe ? a.mime : 'application/octet-stream'); r.res.setHeader('content-disposition', `${safe ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(a.name)}`); r.res.end(data); return HANDLED;
  });

  ws.on('approval.answer', (m, c) => { const a = answer(m.id, m); if (!a.ok) c.send({ type: 'error', message: a.why ?? 'That did not work.', replyTo: 'approval.answer' }); });
  ws.on('stop.all', () => runs.stopAll());
  ws.on('kill', () => safety.kill('owner'));
  ws.on('kill.release', () => safety.release());
  ws.on('mode.set', (m) => mode(m.mode, m.minutes));
}
