import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Services } from '../../shared/index.ts';
import type { ApprovalDisplay, ApprovalKeys } from './approval-keys.ts';
import type { Artifacts } from './artifacts.ts';
import type { Audit } from './audit.ts';
import type { Bus } from './bus.ts';
import { ROOT, type Config } from './config.ts';
import type { Db } from './db.ts';
import type { GateApi } from './gate.ts';
import type { HealthBoard } from './health.ts';
import type { HttpApiServer } from './http.ts';
import type { RunsApi } from './runs.ts';
import type { Safety } from './safety.ts';
import type { Migration } from './schema.ts';
import type { Secrets } from './secrets.ts';
import type { SettingsApi } from './settings.ts';
import type { ToolRegistry } from './tools.ts';
import type { WsApi } from './ws.ts';

export type Log = { info(...a: unknown[]): void; warn(...a: unknown[]): void; error(...a: unknown[]): void };

export class ServiceMap {
  private m: Partial<Services> = {};
  provide<K extends keyof Services>(name: K, impl: Services[K]): void { if (this.m[name]) throw new Error(`Service "${name}" is provided twice`); this.m[name] = impl; }
  get<K extends keyof Services>(name: K): Services[K] { const s = this.m[name]; if (!s) throw new Error(`The "${name}" part of Jarvis is not running.`); return s as Services[K]; }
  tryGet<K extends keyof Services>(name: K): Services[K] | undefined { return this.m[name] as Services[K] | undefined; }
}

/** What each part receives. Owner-only controls (answering approvals, modes, releasing the kill switch) are not in here on purpose. */
export type ModuleContext = {
  config: Config; db: Db; bus: Bus; log: Log;
  gate: GateApi; runs: RunsApi; tools: ToolRegistry; safety: Pick<Safety, 'state' | 'signal' | 'check' | 'track'>;
  secrets: Pick<Secrets, 'set' | 'get' | 'has' | 'delete' | 'names' | 'redact' | 'derive'>;
  settings: SettingsApi; audit: Pick<Audit, 'add'>; artifacts: Artifacts;
  http: HttpApiServer; ws: WsApi; health: HealthBoard; services: ServiceMap;
  /** Runs on shutdown, newest first. */
  onStop(fn: () => void | Promise<void>): void;
  /** Screen helper: real approval keys. Core answers; this part only passes on which question is on show, and which one the helper saw a key for. */
  bindApprovalKeys?(h: ApprovalKeys): void;
  /** Glass display: what it shows of the question, and the keys it saw. Core answers. */
  bindApprovalDisplay?(d: ApprovalDisplay): void;
};

export type JarvisModule = {
  id: string;
  /** Tables only this part needs beyond core/schema.ts. Ids must start with the part's id. */
  migrations?: Migration[];
  /** Register tools, routes, messages and services here. Do not call other services yet. Keep it quick. */
  register(ctx: ModuleContext): void | Promise<void>;
  /** All parts are registered and the server is listening. Slow work belongs here, not awaited by the owner. */
  start?(ctx: ModuleContext): void | Promise<void>;
};
export const defineModule = (m: JarvisModule): JarvisModule => m;

/** Every server/<folder>/module.ts is a part. One broken part shows as "broken" and never stops the others. */
export async function findModules(log: Log, dir = path.join(ROOT, 'server')): Promise<{ folder: string; mod?: JarvisModule; error?: string }[]> {
  const out: { folder: string; mod?: JarvisModule; error?: string }[] = [];
  for (const d of fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && d.name !== 'core').map((d) => d.name).sort()) {
    const file = path.join(dir, d, 'module.ts'); if (!fs.existsSync(file)) continue;
    try { const m = ((await import(pathToFileURL(file).href)) as { default?: JarvisModule }).default; if (!m?.id || !m.register) throw new Error('module.ts must default-export defineModule({ id, register })'); out.push({ folder: d, mod: m }); }
    catch (e) { log.error(`[${d}]`, e); out.push({ folder: d, error: e instanceof Error ? e.message : String(e) }); }
  }
  return out;
}
