/** TESTS ONLY: a tiny "download" of Jarvis with the real starter, and versions made by hand, so the starter can be tested in seconds. */
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { baseOf, choose, copySource, readState, treeOf, writeState, writeWhole, type Manifest, type State } from '../../scripts/versions.mjs';
import { tempDir } from '../helpers.ts';

export const REPO = path.resolve(import.meta.dirname, '../..');
/** Speaks to the starter like the real server/main.ts. What it does wrong comes from the one file a version may change. */
const MAIN = `import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { mode, name } from './fastlane/text.ts';
const data = process.env.JARVIS_DATA, runFile = path.join(data, 'run.json'), say = (t) => fs.appendFileSync(path.join(data, 'log.txt'), t + '\\n'); say('start ' + name + ' v' + process.env.JARVIS_VERSION); let dead = false;
if (mode === 'hang') setInterval(() => {}, 1000); else {
  const s = http.createServer((q, r) => { if (dead) return; r.statusCode = mode === 'deaf' && q.url === '/' ? 500 : 200; r.end(JSON.stringify({ url: 'http://127.0.0.1:' + s.address().port + '/#ticket=x', name })); });
  s.listen(0, '127.0.0.1', () => { const port = s.address().port; fs.writeFileSync(runFile, JSON.stringify({ pid: process.pid, port, launchKey: 'k', starter: process.send ? Number(process.env.JARVIS_STARTER) : undefined }));
    const bye = (c) => { fs.rmSync(runFile, { force: true }); process.exit(c); }; process.on('SIGTERM', () => bye(0)); process.on('disconnect', () => bye(0)); process.on('message', (m) => { if (m.type === 'go') say('go ' + m.open); if (m.type === 'stop') { say('stop ' + name); bye(0); } });
    process.send?.({ type: 'ready', port, launchKey: 'k', broken: mode === 'broken' ? [{ part: 'tools', why: 'no such file' }] : [] }); if (mode === 'crash') setTimeout(() => { console.error('Error: the third thing failed'); bye(1); }, 700); if (mode === 'stuck') setTimeout(() => { dead = true; }, 300); });
}`;
/** What the starter opens when Jarvis runs already: it only says so. */
export function smallHome(): { home: string; data: string; dir: string } {
  const base = tempDir(), home = path.join(base, 'my jarvis'), data = path.join(base, 'data'); for (const d of ['server/fastlane', 'server/core']) fs.mkdirSync(path.join(home, d), { recursive: true }); fs.mkdirSync(data);
  fs.cpSync(path.join(REPO, 'scripts'), path.join(home, 'scripts'), { recursive: true }); fs.symlinkSync(path.join(REPO, 'node_modules'), path.join(home, 'node_modules'), 'junction'); fs.writeFileSync(path.join(home, 'package.json'), '{"type":"module"}');
  fs.writeFileSync(path.join(home, 'server/main.ts'), `if (!process.send) { const r = JSON.parse(require('node:fs').readFileSync(process.env.JARVIS_DATA + '/run.json', 'utf8')); console.log('already running on ' + r.port); } else await import('./real.ts');`.replace("require('node:fs')", "(await import('node:fs'))"));
  fs.writeFileSync(path.join(home, 'server/real.ts'), MAIN); fs.writeFileSync(path.join(home, 'server/core/gate.ts'), 'export const asks = true;\n'); fs.writeFileSync(path.join(home, 'server/fastlane/text.ts'), text('ok', 'original')); return { home, data, dir: path.join(data, 'versions') };
}
export const text = (mode: string, name: string): string => `export const mode: string = '${mode}', name = '${name}';\n`;
/** Puts a finished version in place, the way server/improve does it, and chooses it. */
export function addVersion(h: { home: string; dir: string }, n: number, mode: string, o: { files?: Record<string, string>; choose?: boolean } = {}): void {
  const to = path.join(h.dir, String(n)); copySource(h.home, to, h.home); const files = { 'server/fastlane/text.ts': text(mode, `v${n}`), ...o.files }; for (const [r, t] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(to, r)), { recursive: true }); fs.writeFileSync(path.join(to, r), t); }
  const tree = treeOf(to).tree, m: Manifest = { n, made: Date.now(), from: 0, base: baseOf(treeOf(h.home).tree), title: `v${n}`, why: '', files: Object.fromEntries(Object.keys(files).map((r) => [r, tree[r]!])), before: {}, yes: { at: Date.now(), sha: '' } };
  writeWhole(path.join(h.dir, `${n}.json`), JSON.stringify(m)); if (o.choose !== false) edit(h.dir, (s) => choose(s, n, { trial: true }));
}
export const edit = (dir: string, f: (s: State) => void): State => { const s = readState(dir); f(s); writeState(dir, s); return s; };
export const wait = async (ok: () => boolean | Promise<boolean>, what: string, ms = 20_000): Promise<void> => { const end = Date.now() + ms * (process.platform === 'win32' || process.env.CI ? 4 : 1); /* a busy laptop is slow, not wrong */ while (!(await ok())) { if (Date.now() > end) throw new Error(`never happened: ${what}`); await new Promise((r) => setTimeout(r, 60)); } };
export type Started = { p: ChildProcess; out: () => string; code: Promise<number | null>; stop(): Promise<void> };
export function start(h: { home: string; data: string }, args: string[] = [], env: Record<string, string> = {}): Started {
  let out = ''; const e: NodeJS.ProcessEnv = { ...process.env, JARVIS_DATA: h.data, JARVIS_NO_BROWSER: '1', ...env }; for (const k of ['JARVIS_WEB_DIST', 'JARVIS_STARTER', 'JARVIS_VERSION', 'JARVIS_HOME', 'NODE_OPTIONS', 'NODE_TEST_CONTEXT']) delete e[k];
  const p = spawn(process.execPath, [path.join(h.home, 'scripts/start.mjs'), ...args], { env: e, stdio: ['ignore', 'pipe', 'pipe'] }); p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
  const code = new Promise<number | null>((r) => p.once('exit', (c) => r(c))); return { p, out: () => out, code, stop: async () => { p.kill('SIGTERM'); await code; } };
}
/** The name the running server gives, or '' when nothing answers. */
export async function who(data: string): Promise<string> { try { const r = JSON.parse(fs.readFileSync(path.join(data, 'run.json'), 'utf8')) as { port: number }; return ((await (await fetch(`http://127.0.0.1:${r.port}/x`, { signal: AbortSignal.timeout(500) })).json()) as { name: string }).name; } catch { return ''; } }
export const log = (data: string): string[] => { try { return fs.readFileSync(path.join(data, 'log.txt'), 'utf8').trim().split('\n'); } catch { return []; } };
