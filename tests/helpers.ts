import './home.mjs'; // first: a home in the temporary folder for this test process, and the guard in front of the owner's real one
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { createApp, type App } from '../server/core/app.ts';
import type { Config } from '../server/core/config.ts';
import type { JarvisModule } from '../server/core/module.ts';
import type { Approval, ClientMessage, ServerEvent, ServerEventType, Wire } from '../shared/index.ts';

process.env.JARVIS_KEYSTORE ??= 'file';
/** The full name of the folder: Windows may give a short one (RUNNER~1), which the app then shows in full. */
export const tempDir = (): string => fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-test-')));

/** A real app on a free port with its own data folder. modules: [] = bare core; undefined = all parts. */
export async function testApp(modules?: JarvisModule[], dataDir = tempDir(), over: Partial<Config> = {}): Promise<App & { close(): Promise<void>; dir: string }> {
  const app = await createApp({ port: 0, fixedPort: true, dataDir, openBrowser: false, ...over }, { modules });
  return Object.assign(app, { dir: dataDir, close: async () => { await app.stop(); await fs.promises.rm(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); /* Windows: a closed browser lets go of its files a moment later */ } });
}
/** Answer every approval the same way, like an owner clicking. Returns the list of questions; call .off() when done. */
export function autoAnswer(app: App, yes: boolean | ((a: Approval) => boolean)): Approval[] & { off(): void } {
  const seen: Approval[] = []; const off = app.core.bus.on('approval.request', (e) => { seen.push(e.approval); setImmediate(() => app.core.gate.answer(e.approval.id, e.approval.digest, typeof yes === 'function' ? yes(e.approval) : yes, 'click', false)); }); return Object.assign(seen, { off });
}
/** A paired page: session key, fetch helper and socket, the same way the browser does it. */
export async function pairedPage(app: App) {
  const ticket = app.link().split('#ticket=')[1]!; const r = await fetch(`${app.url}/pair`, { method: 'POST', headers: { origin: app.url }, body: JSON.stringify({ ticket }) });
  const { key } = (await r.json()) as { key: string }, headers = { 'x-jarvis-key': key, connection: 'close' /* a connection kept open is closed by the server after 5 s; when the whole test process stood still that long, the next call ran into it */ };
  const api = async <T = unknown>(method: string, p: string, body?: unknown): Promise<{ status: number; body: T }> => { const x = await fetch(app.url + p, { method, headers: { ...headers, ...(method === 'GET' ? {} : { origin: app.url }) }, body: body === undefined ? undefined : JSON.stringify(body) }); return { status: x.status, body: (await x.json()) as T }; };
  const open = async () => {
    const ws = new WebSocket(app.url.replace('http', 'ws') + '/ws', { origin: app.url }); const events: Wire[] = []; const waiters = new Set<() => void>();
    ws.on('message', (d, bin) => { if (!bin) { events.push(JSON.parse(d.toString()) as Wire); for (const w of waiters) w(); } }); await new Promise((ok, no) => { ws.once('open', ok); ws.once('error', no); });
    ws.send(JSON.stringify({ type: 'key', key })); await new Promise<void>((ok, no) => { ws.once('pong', () => ok()); ws.once('close', () => no(new Error('signed out'))); ws.ping(); });
    const waitFor = <T extends ServerEventType>(type: T, ok: (e: Extract<ServerEvent, { type: T }>) => boolean = () => true, ms = 5000) => new Promise<Extract<ServerEvent, { type: T }>>((yes, no) => { const look = () => { const e = events.find((x) => x.type === type && ok(x as never)); if (e) { clearTimeout(t); waiters.delete(look); yes(e as never); } }; const t = setTimeout(() => { waiters.delete(look); no(new Error(`no "${type}" event; got ${events.map((x) => x.type).join(', ')}`)); }, ms); waiters.add(look); look(); });
    return { ws, events, waitFor, send: (m: ClientMessage) => ws.send(JSON.stringify(m)), close: () => ws.close() };
  };
  return { key, headers, api, open };
}

/** Builds the page into its own folder, so parallel work never fights over web/dist. Pass it on: testApp(mods, undefined, { webDist: buildPage() }). */
export function buildPage(): string {
  const root = path.resolve(import.meta.dirname, '..'), out = path.join(tempDir(), 'dist');
  execFileSync(process.execPath, [path.join(root, 'node_modules/vite/bin/vite.js'), 'build', '--config', path.join(root, 'web/vite.config.ts'), '--logLevel', 'error', '--bypass-lock'], { cwd: root, stdio: 'inherit', env: { ...process.env, JARVIS_WEB_DIST: out } }); return out;
}
/** Chromium for .e2e.ts tests: this machine's Playwright, or installed Chrome/Edge through playwright-core. */
export async function browser(args: string[] = []): Promise<import('playwright-core').Browser> {
  const need = createRequire(import.meta.url), flags = ['--no-sandbox', '--no-proxy-server', ...args]; type PW = typeof import('playwright-core');
  for (const m of ['playwright', process.env.PLAYWRIGHT_DIR ?? '/opt/node22/lib/node_modules/playwright']) { let pw: PW; try { pw = need(m) as PW; } catch { continue; } return pw.chromium.launch({ args: flags }); }
  return (need('playwright-core') as PW).chromium.launch({ args: flags, channel: process.platform === 'win32' ? 'msedge' : 'chrome' });
}
/** The same app with the owner's setting for fewer questions switched off: for tests about the questions themselves. */
export const carefulApp: typeof testApp = async (...a) => { const app = await testApp(...a); app.core.settings.ownerPatch({ asks: { few: false } }); return app; };
