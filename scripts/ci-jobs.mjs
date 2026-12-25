// Which Windows checks does a push need? Reads changed file names (one per line), prints the jobs for the workflow. "all" as argument: every job; "full": also those that only run by hand.
// Windows minutes count double on GitHub, so a change to the page does not start the mouse and keyboard tests.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = /^(package(-lock)?\.json|\.npmrc|tsconfig\.json|shared\/|server\/(core\/|main\.ts)|scripts\/|tests\/helpers\.ts|\.github\/workflows\/windows-app\.yml)/, ANY = /^(server|shared|web|native|tests|scripts)\/|^(package(-lock)?\.json|\.npmrc|tsconfig\.json|THIRD_PARTY_NOTICES\.md|\.github\/workflows\/windows-app\.yml)$/;
const JOBS = [
  { name: 'app', run: 'node --import tsx tests/windows/app-live.ts pictures', when: ANY },
  { name: 'app-before', run: 'git fetch --depth 1 origin 5ef66695e07fa5a85f112d3974539261799049c4; git checkout FETCH_HEAD -- native/bin scripts/app.mjs server/main.ts; node --import tsx tests/windows/app-live.ts pictures', when: ANY },
];
/** A job whose script does not exist yet is left out. */
const command = (j, exists) => { if (j.run) return j.run; const f = [j.file, `${j.file}.ts`, `${j.file}.mjs`].find((x) => /\.(ts|mjs)$/.test(x) && exists(x)); return f ? `node --import tsx ${f}` : ''; };
export function jobs(changed, exists = (f) => fs.existsSync(path.join(root, f)), full = false) { return JOBS.filter((j) => (full || !j.byHand) && (!changed || changed.some((f) => j.when.test(f) || (BASE.test(f) && !/^tests\/windows\//.test(f))))).map((j) => ({ name: j.name, run: command(j, exists) })).filter((j) => j.run); }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(JSON.stringify(jobs(['all', 'full'].includes(process.argv[2]) ? null : fs.readFileSync(0, 'utf8').split(/\r?\n/).filter(Boolean), undefined, process.argv[2] === 'full')));
