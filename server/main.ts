import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { createApp } from './core/app.ts';
import { loadConfig, ROOT } from './core/config.ts';
import { AlreadyRunning } from './core/db.ts';

const config = loadConfig(), runFile = path.join(config.dataDir, 'run.json');

function openBrowser(url: string): void {
  const [cmd, args]: [string, string[]] = process.platform === 'win32' ? ['cmd.exe', ['/d', '/s', '/c', 'start', '""', url]] : process.platform === 'darwin' ? ['open', [url]] : ['xdg-open', [url]];
  const p = spawn(cmd, args, { stdio: 'ignore', detached: process.platform !== 'win32', windowsHide: true, windowsVerbatimArguments: true });
  p.on('error', () => console.log('I could not open the browser. Open the link above yourself.')); p.unref();
}

/** Already running? Then just open a new page there. */
async function reuse(): Promise<boolean> {
  try {
    const r = JSON.parse(fs.readFileSync(runFile, 'utf8')) as { port: number; launchKey: string };
    const res = await fetch(`http://127.0.0.1:${r.port}/launch`, { method: 'POST', headers: { 'x-jarvis-launch': r.launchKey }, signal: AbortSignal.timeout(1500) });
    if (!res.ok) return false; const { url } = (await res.json()) as { url: string }; if (!url.startsWith(`http://127.0.0.1:${r.port}/#ticket=`)) return false; // some other program has the port now
    console.log(`Jarvis is already running. Open: ${url}`); if (config.openBrowser) openBrowser(url); return true;
  } catch { return false; }
}

// Let Windows finish closing the launch request before Node exits.
// Started twice at the same moment (a double click): the second one waits for the first and only opens a page there.
if (!(await reuse())) try { await start(); } catch (e) {
  if (!(e instanceof AlreadyRunning)) throw e; let ok = false; for (let i = 0; i < 40 && !ok; i++) { await new Promise((r) => setTimeout(r, 500)); ok = await reuse(); }
  if (ok) setTimeout(() => process.exit(0), 1000);
  else { console.error('Jarvis is already running, but it does not answer. Close it first (Ctrl+C in its window, or end "node" in Task Manager), then start it again.'); process.exit(1); }
}

async function start(): Promise<void> {
  let vite: { middlewares: (q: never, s: never, n: () => void) => void; close(): Promise<void> } | undefined;
  if (config.dev) {
    const { createServer } = await import('vite');
    vite = (await createServer({ configFile: path.join(ROOT, 'web', 'vite.config.ts'), appType: 'spa', server: { middlewareMode: true, hmr: { host: '127.0.0.1', port: config.port + 10 } } })) as unknown as typeof vite;
  }
  const app = await createApp(config, vite ? { devMiddleware: (q, s, n) => vite!.middlewares(q as never, s as never, n) } : {});
  fs.writeFileSync(runFile, JSON.stringify({ pid: process.pid, port: app.port, launchKey: app.launchKey }), { mode: 0o600 });

  let closing = false;
  const close = (code: number) => { if (closing) return; closing = true; fs.rmSync(runFile, { force: true }); setTimeout(() => process.exit(code), 5000).unref(); void Promise.allSettled([app.stop(), vite?.close()]).then(() => process.exit(code)); };
  for (const s of ['SIGINT', 'SIGTERM', 'SIGBREAK', 'SIGHUP'] as const) { try { process.on(s, () => close(0)); } catch { /* not on this system */ } }
  process.on('unhandledRejection', (e) => app.ctx.log.error('unhandled', e));
  process.on('uncaughtException', (e) => { app.ctx.log.error('crash', e); close(1); });

  const url = app.link();
  console.log(`\nJarvis is running.\n\n  ${url}\n\nThe link works once, for one minute. Run "npm start" again to get a new one.\nPress Ctrl+C here to stop Jarvis.\n`);
  if (config.openBrowser) openBrowser(url);
}
