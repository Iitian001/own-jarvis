import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { answerByKey, type ApprovalDisplay, type ApprovalKeys } from './approval-keys.ts';
import { Artifacts } from './artifacts.ts';
import { Audit } from './audit.ts';
import { Sessions } from './auth-session.ts';
import { Bus } from './bus.ts';
import { loadConfig, VERSION, type Config } from './config.ts';
import { backupDaily, lockFolder, migrate, openOrRestore, type Db } from './db.ts';
import { Gate } from './gate.ts';
import { HealthBoard, startTelemetry } from './health.ts';
import { startHealth } from './look.ts';
import { HttpServer, type ServerDeps } from './http.ts';
import { findModules, ServiceMap, type JarvisModule, type Log, type ModuleContext } from './module.ts';
import { coreRoutes } from './routes.ts';
import { Runs } from './runs.ts';
import { Safety } from './safety.ts';
import { Secrets } from './secrets.ts';
import { SettingsStore } from './settings.ts';
import { ToolRegistry } from './tools.ts';
import { WsHub } from './ws.ts';

export type App = {
  config: Config; db: Db; ctx: ModuleContext; port: number; url: string; launchKey: string;
  /** A sign-in link that works once, for 60 seconds. */
  link(): string;
  stop(): Promise<void>;
  /** Full objects, including owner-only controls. For the core and for tests. */
  core: { gate: Gate; runs: Runs; safety: Safety; audit: Audit; settings: SettingsStore; secrets: Secrets; sessions: Sessions; tools: ToolRegistry; bus: Bus; health: HealthBoard; ws: WsHub };
};

function makeLog(config: Config, redact: (s: string) => string): { log: (part: string) => Log; close: () => void } {
  const file = path.join(config.logsDir, 'jarvis.log'); try { if (fs.statSync(file).size > 5 << 20) fs.renameSync(file, file + '.old'); } catch { /* first run */ }
  const out = fs.createWriteStream(file, { flags: 'a', mode: 0o600 }); out.on('error', () => {});
  const line = (part: string, level: string, a: unknown[]) => { const s = redact(a.map((x) => (x instanceof Error ? (x.stack ?? x.message) : typeof x === 'string' ? x : JSON.stringify(x))).join(' ')); out.write(`${new Date().toISOString()} ${level} [${part}] ${s}\n`); if (level !== 'info' || config.dev) console[level as 'info'](`[${part}] ${s}`); };
  return { log: (part) => ({ info: (...a) => line(part, 'info', a), warn: (...a) => line(part, 'warn', a), error: (...a) => line(part, 'error', a) }), close: () => out.end() };
}

/** Builds and starts everything. `modules: []` gives a bare core for tests; leave it out to load all parts. */
export async function createApp(over: Partial<Config> = {}, o: { modules?: JarvisModule[]; devMiddleware?: ServerDeps['devMiddleware'] } = {}): Promise<App> {
  const config = loadConfig(over), unlock = lockFolder(config.dataDir); let app: App; try { app = await build(config, o, unlock); } catch (e) { unlock(); throw e; } return app;
}
async function build(config: Config, o: Parameters<typeof createApp>[1] & {}, unlock: () => void): Promise<App> {
  const { db, note: lost } = openOrRestore(config.dbFile, config.dataDir);
  const secrets = new Secrets(db, config), redact = (s: string) => secrets.redact(s), logs = makeLog(config, redact), log = logs.log('core');
  const onError = (e: unknown, where: string) => log.error(where, e);
  const bus = new Bus((e) => onError(e, 'bus')), audit = new Audit(db, secrets.derive('audit'), redact), settings = new SettingsStore(db, bus, audit), safety = new Safety(db, bus, audit);
  const gate = new Gate({ db, bus, audit, safety, redact }), tools = new ToolRegistry(), artifacts = new Artifacts(db, config.artifactsDir), health = new HealthBoard(bus);
  gate.few = () => settings.get().asks.few;
  const runs = new Runs({ db, bus, audit, safety, gate, tools, settings, artifacts, redact }), sessions: Sessions = new Sessions(db, secrets.derive('sessions'), () => http.port), launchKey = randomBytes(32).toString('base64url');
  const http = new HttpServer({ config, sessions, launchKey, onError, devMiddleware: o.devMiddleware }), services = new ServiceMap();
  const ws = new WsHub({ bus, http, valid: (key) => sessions.valid(key), onError, hello: (stale, seq) => ({ type: 'hello', version: VERSION, seq, stale, safety: safety.state, settings: settings.get(), health: health.list(), approvals: gate.open() }) });
  coreRoutes({ config, sessions, http, ws, gate, safety, runs, audit, settings, tools, health, secrets, artifacts });

  health.set({ part: 'storage', label: 'Memory and settings', status: lost ? 'broken' : 'ok', detail: lost ?? secrets.note }); if (lost) log.error(lost);
  const check = audit.verify(); health.set({ part: 'log', label: 'Activity log', status: check.ok ? 'ok' : 'broken', detail: check.ok ? 'Checked at the start, all intact.' : `The log was changed: ${check.why} (entry ${check.at}).` });
  health.set(startHealth());

  const stops: (() => void | Promise<void>)[] = [];
  let keys: ApprovalKeys | undefined, display: ApprovalDisplay | undefined;
  const ctxFor = (part: string): ModuleContext => ({ config, db, bus, log: logs.log(part), gate, runs, tools, safety, secrets, settings, audit, artifacts, http, ws, health, services, onStop: (fn) => { stops.unshift(fn); }, bindApprovalKeys: (h) => { keys = h; }, bindApprovalDisplay: (d) => { display = d; } });
  const found = o.modules ? o.modules.map((mod) => ({ folder: mod.id, mod, error: undefined })) : await findModules(log);
  const good: { mod: JarvisModule; ctx: ModuleContext }[] = [];
  const broken = (id: string, e: unknown) => { log.error(`part ${id}`, e); health.set({ part: id, label: id, status: 'broken', detail: e instanceof Error ? e.message : String(e) }); };
  for (const f of found) {
    if (!f.mod) { broken(f.folder, new Error(f.error)); continue; }
    try { if (f.mod.migrations?.some((m) => !m.id.startsWith(f.mod!.id + '-'))) throw new Error(`migration ids must start with "${f.mod.id}-"`); if (f.mod.migrations) migrate(db, f.mod.migrations); const ctx = ctxFor(f.mod.id); await f.mod.register(ctx); good.push({ mod: f.mod, ctx }); } catch (e) { broken(f.mod.id, e); }
  }
  const port = await http.listen(), url = `http://127.0.0.1:${port}`;
  for (const g of good) { if (g.mod.start) void Promise.resolve().then(() => g.mod.start!(g.ctx)).catch((e: unknown) => broken(g.mod.id, e)); }
  // A real key the helper saw. The page cannot claim this: HTTP and the socket only accept click or voice.
  const keysOff = keys || display ? answerByKey(gate, bus, { keys, display }) : undefined;
  stops.push(startTelemetry(bus, config.dataDir, () => ws.pages > 0));
  const backup = () => { backupDaily(db, config.dataDir).catch((e: unknown) => { onError(e, 'backup'); health.set({ part: 'storage', label: 'Memory and settings', status: 'broken', detail: `The daily copy did not work: ${e instanceof Error ? e.message : String(e)}` }); }); };
  const t1 = setTimeout(backup, 60_000), t2 = setInterval(backup, 6 * 3600e3); t1.unref(); t2.unref();

  let stopping: Promise<void> | undefined;
  const stop = () => (stopping ??= (async () => {
    clearTimeout(t1); clearInterval(t2); for (const r of runs.active()) r.stop('Jarvis is closing'); gate.closeAll();
    for (const s of stops) { try { await Promise.race([Promise.resolve(s()), new Promise((r) => setTimeout(r, 3000).unref())]); } catch (e) { onError(e, 'stop'); } }
    // What comes after this comes late: a helper that says it has ended, a socket that closes, a step that finishes. None of it may find a way to the database.
    keysOff?.(); safety.dispose(); ws.close(); bus.close(); await http.close(); await new Promise((r) => setTimeout(r, 20)); db.close(); logs.close(); unlock();
  })());
  return { config, db, ctx: ctxFor('core'), port, url, launchKey, link: () => `${url}/#ticket=${sessions.ticket()}`, stop, core: { gate, runs, safety, audit, settings, secrets, sessions, tools, bus, health, ws } };
}
