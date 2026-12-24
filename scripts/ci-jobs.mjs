// Which Windows checks does a push need? Reads changed file names (one per line), prints the jobs for the workflow. "all" as argument: every job.
// Windows minutes count double on GitHub, so a change to the page does not start the mouse and keyboard tests.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = /^(package(-lock)?\.json|\.npmrc|tsconfig\.json|shared\/|server\/(core\/|main\.ts)|scripts\/|tests\/helpers\.ts|\.github\/workflows\/windows-app\.yml)/, ANY = /^(server|shared|web|native|tests|scripts)\/|^(package(-lock)?\.json|\.npmrc|tsconfig\.json|THIRD_PARTY_NOTICES\.md|\.github\/workflows\/windows-app\.yml)$/;
const JOBS = [
  { name: 'unit', run: 'npm test', when: ANY },
  { name: 'browser', run: 'npm run test:e2e', when: /^(server|web|tests\/(core|ui|voice|screen|fake-model))\// },
  { name: 'start', run: 'node tests/windows/start-smoke.mjs', when: /^(server|web)\/|^tests\/windows\/start-smoke/ },
  { name: 'tools', run: 'node tests/windows/tools-smoke.mjs', when: /^server\/(tools|schedule|mcp)\/|^tests\/windows\/tools-smoke/ },
  { name: 'hands', file: 'tests/windows/hands-selftest.ts', when: /^(native|server\/screen)\/|^tests\/windows\/hands-/ },
  { name: 'attack', file: 'tests/windows/hands-attack', when: /^(native|server\/screen)\/|^tests\/windows\/hands-/ },
  { name: 'screen', file: 'tests/windows/screen-live.ts', when: /^(native|server\/(screen|fastlane|brain|tools))\/|^tests\/windows\/screen-live/ },
];
/** A job whose script does not exist yet is left out. */
const command = (j, exists) => { if (j.run) return j.run; const f = [j.file, `${j.file}.ts`, `${j.file}.mjs`].find((x) => /\.(ts|mjs)$/.test(x) && exists(x)); return f ? `node --import tsx ${f}` : ''; };
export function jobs(changed, exists = (f) => fs.existsSync(path.join(root, f))) { return JOBS.filter((j) => !changed || changed.some((f) => j.when.test(f) || (BASE.test(f) && !/^tests\/windows\//.test(f)))).map((j) => ({ name: j.name, run: command(j, exists) })).filter((j) => j.run); }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(JSON.stringify(jobs(process.argv[2] === 'all' ? null : fs.readFileSync(0, 'utf8').split(/\r?\n/).filter(Boolean))));
