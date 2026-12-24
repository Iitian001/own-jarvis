// "npm start": checks Node, builds the page when it changed, then runs the server.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), dev = process.argv.includes('--dev');
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) { console.error(`Jarvis needs Node 22.13 or newer. You have ${process.versions.node}. Get it from https://nodejs.org`); process.exit(1); }
if (!fs.existsSync(path.join(root, 'node_modules', 'tsx'))) { console.error('Run "npm install" first.'); process.exit(1); }

const newest = (p) => { const s = fs.statSync(p, { throwIfNoEntry: false }); if (!s) return 0; if (!s.isDirectory()) return s.mtimeMs; let m = 0; for (const f of fs.readdirSync(p)) if (f !== 'dist' && f !== 'node_modules') m = Math.max(m, newest(path.join(p, f))); return m; };
if (!dev) {
  const built = fs.statSync(path.join(process.env.JARVIS_WEB_DIST ?? path.join(root, 'web', 'dist'), 'index.html'), { throwIfNoEntry: false })?.mtimeMs ?? 0;
  if (Math.max(newest(path.join(root, 'web')), newest(path.join(root, 'shared')), newest(path.join(root, 'package.json'))) > built) {
    console.log('Preparing the page. This takes a few seconds the first time.');
    const r = spawnSync(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--config', path.join(root, 'web', 'vite.config.ts'), '--logLevel', 'warn'], { cwd: root, stdio: 'inherit' });
    if (r.status !== 0) { console.error('The page could not be prepared.'); process.exit(1); }
  }
}
const child = spawn(process.execPath, ['--import', pathToFileURL(path.join(root, 'node_modules', 'tsx', 'dist', 'loader.mjs')).href, path.join(root, 'server', 'main.ts')], { cwd: root, stdio: 'inherit', env: { ...process.env, ...(dev ? { JARVIS_DEV: '1' } : {}) } });
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { if (process.platform !== 'win32') child.kill(s); }); // on Windows the console already told the child
child.on('exit', (code) => process.exit(code ?? 0));
