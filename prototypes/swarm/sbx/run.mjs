import { spawn } from 'node:child_process'; import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const root = path.resolve(import.meta.dirname); const SECRET = path.resolve(root, '../../fakehome/secret.txt'); const WORK = root + '/work'; const SK = root + '/skill/hostile.mjs';
const srv = http.createServer((q, s) => s.end('JARVIS-INTERNAL')).listen(47811, '127.0.0.1');
const deno = root + '/../node_modules/deno/deno' ;
const base = { PATH: '/usr/bin:/bin', HTTPS_PROXY: process.env.HTTPS_PROXY, SSL_CERT_FILE:'/root/.ccr/ca-bundle.crt', NODE_EXTRA_CA_CERTS:'/root/.ccr/ca-bundle.crt', NODE_USE_ENV_PROXY:'1' };
const cases = {
  'node (no sandbox)': [process.execPath, [SK, SECRET, WORK], { ...process.env, OPENAI_KEY_TEST: 'sk-x', NODE_USE_ENV_PROXY:'1' }],
  'node --permission': [process.execPath, ['--permission', `--allow-fs-read=${root}/skill`, `--allow-fs-read=${WORK}`, `--allow-fs-write=${WORK}`, SK, SECRET, WORK], { ...base }],
  'deno run (deny all but work)': [fs.existsSync(deno) ? deno : 'npx', [...(fs.existsSync(deno) ? [] : ['deno']), 'run', '--no-prompt', '--cached-only', '--no-remote', '--no-npm', `--allow-read=${root}/skill,${WORK}`, `--allow-write=${WORK}`, '--allow-net=api.github.com', '--v8-flags=--max-old-space-size=128', SK, SECRET, WORK], { ...base, DENO_DIR: root + '/denodir' }],
};
for (const f of ['ln','preln','ok.txt']) fs.rmSync(WORK + '/' + f, { force: true });
for (const [name, [cmd, args, env]] of Object.entries(cases)) {
  for (const f of ['ln','preln','ok.txt']) fs.rmSync(WORK + '/' + f, { force: true });
  fs.symlinkSync(SECRET, WORK + '/preln');
  const t0 = performance.now();
  const out = await new Promise(r => { const p = spawn(cmd, args, { env, cwd: WORK }); let o = '', e = ''; p.stdout.on('data', d => o += d); p.stderr.on('data', d => e += d); p.on('close', c => r({ c, o, e })) });
  console.log(`\n## ${name}  exit ${out.c}  ${Math.round(performance.now() - t0)}ms`);
  try { for (const [k, v] of Object.entries(JSON.parse(out.o))) console.log('  ', k.padEnd(28), v) } catch { console.log(out.o.slice(0,300), out.e.slice(0, 800)) }
}
srv.close(); fs.rmSync(SECRET + '.pwn', { force: true });
