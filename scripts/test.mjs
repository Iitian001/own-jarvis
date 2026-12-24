// "npm test [filter...] [--not=filter]": unit and server tests. "npm run test:e2e": tests that need a browser (files ending .e2e.ts).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), args = process.argv.slice(2), e2e = args.includes('--e2e'), want = args.filter((a) => !a.startsWith('--')), not = args.filter((a) => a.startsWith('--not=')).map((a) => a.slice(6));
const files = fs.readdirSync(path.join(root, 'tests'), { recursive: true }).map(String).filter((f) => (e2e ? /\.e2e\.ts$/ : /\.test\.ts$/).test(f)).map((f) => path.join('tests', f)).filter((f) => !want.length || want.some((w) => f.replaceAll('\\', '/').includes(w))).filter((f) => !not.some((w) => f.replaceAll('\\', '/').includes(w))).sort();
if (!files.length) { console.error('No test files match.'); process.exit(1); }
const r = spawnSync(process.execPath, ['--import', 'tsx', '--test', ...(e2e ? ['--test-reporter=spec', '--test-concurrency=2', '--test-timeout=180000'] : [process.env.CI ? '--test-reporter=spec' : '--test-reporter=dot', `--test-timeout=${process.platform === 'win32' ? 600_000 : 120_000}`]), '--test-reporter-destination=stdout', ...files], { cwd: root, stdio: 'inherit', env: { ...process.env, JARVIS_KEYSTORE: process.env.JARVIS_KEYSTORE ?? 'file', JARVIS_NO_BROWSER: '1' } });
process.exit(r.status ?? 1);
