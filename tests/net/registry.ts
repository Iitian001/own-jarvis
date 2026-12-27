/** A tiny npm registry and a tiny Jarvis folder with git, for tests of the update on a bad network. Nothing here leaves this computer. */
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { tempDir } from '../helpers.ts';

/** What the registry does: ok | portal | cut:<package> | silent:<package> | slow:<package> ; "cut:big:2" = two times, then it works. A process of its own, because the tests wait for git and npm without looking up. */
if (process.argv[2] === 'serve') serve(process.argv[3]!);
export async function registry(): Promise<{ url: string; mode: { now: string }; asked(): string[]; forget(): void; close(): void }> {
  const dir = tempDir(), mode = path.join(dir, 'mode'), log = path.join(dir, 'log'); fs.writeFileSync(mode, 'ok'); fs.writeFileSync(log, ''); const p = spawn(process.execPath, ['--import', 'tsx', import.meta.filename, 'serve', dir], { stdio: ['ignore', 'pipe', 'inherit'] }), url = await new Promise<string>((ok) => p.stdout.once('data', (d) => ok(String(d).trim())));
  return { url, mode: { get now() { return fs.readFileSync(mode, 'utf8'); }, set now(x) { fs.writeFileSync(mode, x); } }, asked: () => fs.readFileSync(log, 'utf8').split('\n').filter(Boolean), forget: () => fs.writeFileSync(log, ''), close: () => { p.kill(); } };
}
function serve(dir: string): void {
  const packs: Record<string, Record<string, { more: object; body: Buffer; hash: string }>> = {}, set = (m: string) => fs.writeFileSync(path.join(dir, 'mode'), m);
  const pack = (name: string, more: object, size: number) => { for (const v of ['1.0.0', '2.0.0']) {
    const d = path.join(dir, `${name}-${v}`), p = path.join(d, 'package'); fs.mkdirSync(p, { recursive: true }); fs.writeFileSync(path.join(p, 'package.json'), JSON.stringify({ name, version: v, main: 'index.js', ...more })); fs.writeFileSync(path.join(p, 'index.js'), `module.exports = '${v}'`); for (let i = 0; i < 20; i++) fs.writeFileSync(path.join(p, `f${i}.bin`), randomBytes(size));
    execFileSync('tar', ['czf', 'x.tgz', 'package'], { cwd: d }); const body = fs.readFileSync(path.join(d, 'x.tgz')); (packs[name] ??= {})[v] = { more, body, hash: 'sha512-' + createHash('sha512').update(body).digest('base64') };
  } };
  pack('small', {}, 500); pack('big', {}, 60_000); pack('native', { os: [process.platform] }, 500); pack('foreign', { os: ['aix'] }, 500);
  let url = ''; const server = http.createServer((q, s) => {
    const mode = fs.readFileSync(path.join(dir, 'mode'), 'utf8'); fs.appendFileSync(path.join(dir, 'log'), `${q.url}\n`); if (mode === 'portal') { if (q.url === '/login') s.writeHead(200, { 'content-type': 'text/html' }).end('<html>Welcome. Sign in.</html>'); else s.writeHead(302, { location: `${url}login` }).end(); return; }
    const t = /^\/(\w+)\/-\/\w+-(.+)\.tgz$/.exec(q.url!); if (t) {
      const b = packs[t[1]!]![t[2]!]!.body, [what, who, n] = mode.split(':'), hit = who === t[1]; s.writeHead(200, { 'content-length': b.length }); if (!hit) return void s.end(b);
      if (n) set(Number(n) > 1 ? `${what}:${who}:${Number(n) - 1}` : 'ok'); if (what === 'cut') return void s.write(b.subarray(0, b.length >> 1), () => s.destroy()); if (what === 'silent') return void s.write(b.subarray(0, b.length >> 1));
      let i = 0; const step = Math.ceil(b.length / 10), h = setInterval(() => { s.write(b.subarray(i, (i += step))); if (i >= b.length) { clearInterval(h); s.end(); } }, 300); return;
    }
    const n = q.url!.slice(1), p = packs[n]; if (!p) return void s.writeHead(404).end('{}'); s.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ name: n, 'dist-tags': { latest: '2.0.0' }, versions: Object.fromEntries(Object.entries(p).map(([v, x]) => [v, { name: n, version: v, ...x.more, dist: { tarball: `${url}${n}/-/${n}-${v}.tgz`, integrity: x.hash } }])) }));
  });
  server.listen(0, '127.0.0.1', () => { url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`; console.log(url); });
}

/** `git` and `npm` as this test needs them: an own home, an own cache, no settings of this computer. */
export function apart(url: string): void {
  const home = tempDir(); for (const k of Object.keys(process.env)) if (/^npm_|proxy/i.test(k)) delete process.env[k];
  Object.assign(process.env, { HOME: home, USERPROFILE: home, npm_config_cache: path.join(home, 'cache'), npm_config_registry: url, npm_config_update_notifier: 'false', GIT_CONFIG_GLOBAL: path.join(home, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1', GIT_TERMINAL_PROMPT: '0' }); fs.writeFileSync(path.join(home, 'gitconfig'), '[user]\nname = Test\nemail = test@example.com\n[init]\ndefaultBranch = main\n');
}
export const clearCache = (): void => fs.rmSync(process.env.npm_config_cache!, { recursive: true, force: true });
const run = (cwd: string, cmd: string, ...a: string[]): string => execFileSync(cmd, a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' && cmd === 'npm' });
/** The place where new versions come from, and the owner's folder with version 1 and its packages. `next()` puts version 2 there. */
export function folders(): { home: string; next(o?: { samePackages?: boolean }): void; code(): string; use(name: string): string } {
  const top = fs.realpathSync(tempDir()), far = path.join(top, 'far'), home = path.join(top, 'jarvis'); fs.mkdirSync(far);
  const write = (v: number, deps: number) => { const d = `${deps}.0.0`; fs.writeFileSync(path.join(far, 'package.json'), JSON.stringify({ name: 'tiny', version: '1.0.0', dependencies: { small: d, big: d }, optionalDependencies: { native: d, foreign: d } })); fs.writeFileSync(path.join(far, 'code.txt'), `version ${v}`); fs.writeFileSync(path.join(far, '.npmrc'), 'ignore-scripts=true\nsave-exact=true\n'); fs.writeFileSync(path.join(far, '.gitignore'), 'node_modules/\nnode_modules.new/\nnode_modules.old/\n'); fs.rmSync(path.join(far, 'package-lock.json'), { force: true }); run(far, 'npm', 'install', '--package-lock-only', '--no-audit', '--no-fund'); run(far, 'git', 'add', '-A'); run(far, 'git', 'commit', '-qm', `version ${v}`); };
  run(far, 'git', 'init', '-q'); write(1, 1); run(top, 'git', 'clone', '-q', far, home); run(home, 'npm', 'install', '--no-audit', '--no-fund'); clearCache();
  return { home, next: (o = {}) => write(2, o.samePackages ? 1 : 2), code: () => fs.readFileSync(path.join(home, 'code.txt'), 'utf8'), use: (n) => run(home, process.execPath, '-p', `require('${n}')`).trim() };
}
