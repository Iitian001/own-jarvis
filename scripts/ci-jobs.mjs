// Which Windows checks does a push need? Reads changed file names (one per line), prints the jobs for the workflow. "all" as argument: every job; "full": also those that only run by hand.
// Windows minutes count double on GitHub, so a change to the page does not start the mouse and keyboard tests.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const BASE = /^(package(-lock)?\.json|\.npmrc|tsconfig\.json|shared\/|server\/(core\/|main\.ts)|scripts\/|tests\/helpers\.ts|\.github\/workflows\/windows-app\.yml)/, ANY = /^(server|shared|web|native|tests|scripts)\/|^(package(-lock)?\.json|\.npmrc|tsconfig\.json|THIRD_PARTY_NOTICES\.md|\.github\/workflows\/windows-app\.yml)$/;
const JOBS = [
  { name: 'unit', run: 'npm test -- --not=/improve/ --not=/mail/ --not=/attack/', when: ANY },
  { name: 'unit2', run: 'npm test -- /mail/ /attack/', when: ANY },
  { name: 'unit3', run: 'npm test -- /improve/', when: ANY }, // many real copies and restarts: slow, so on its own
  { name: 'browser', run: 'npm run test:e2e -- core/ screen/ attack/ ui/setup', when: /^(server|web|tests\/(core|ui|screen|fake-model|attack))\// },
  // GitHub's Windows has no graphics chip, so pages with the moving picture take minutes there. Only by hand; the same tests run on Linux for every change.
  { name: 'drawing', run: 'npm run test:e2e -- ui/joined ui/page ui/views', byHand: true, when: /^$/ },
  { name: 'start', run: 'node tests/windows/start-smoke.mjs', when: /^(server|web)\/|^tests\/windows\/start-smoke/ },
  { name: 'app', run: 'node --import tsx tests/windows/app-live.ts pictures', when: /^(native|server\/screen)\/|^web\/src\/(App|lib\/(app|link|feel))|^scripts\/(app|start|versions|packages|way)|^tests\/windows\/app-live/ },
  { name: 'tools', run: 'node tests/windows/tools-smoke.mjs', when: /^server\/(tools|schedule|mcp)\/|^tests\/windows\/tools-smoke/ },
  { name: 'hands', file: 'tests/windows/hands-selftest.ts', when: /^(native|server\/screen)\/|^tests\/windows\/hands-/ },
  { name: 'watch', file: 'tests/windows/hands-watch.ts', when: /^(native|server\/screen)\/|^tests\/windows\/hands-/ },
  { name: 'gaps', file: 'tests/windows/watch-gaps.ts', byHand: true, when: /^$/ }, // only measures
  { name: 'media', file: 'tests/windows/media-live.ts', os: 'windows-11-arm', byHand: true, when: /^$/ }, // downloads for real from free services of others, so only when somebody asks for it
  { name: 'attack', file: 'tests/windows/hands-attack', when: /^(native|server\/screen)\/|^tests\/windows\/hands-/ },
  { name: 'screen', file: 'tests/windows/screen-live.ts', when: /^(native|server\/(screen|fastlane|brain|tools))\/|^tests\/windows\/screen-live/ },
  { name: 'uia', file: 'tests/windows/uia-wake-live.ts', when: /^(native|server\/screen)\// },
  { name: 'programs', file: 'tests/windows/programs-live.ts', when: /^(native|server\/(screen|fastlane|tools))\/|^tests\/windows\/programs-live/ },
  { name: 'programs11', run: `Stop-Process -Name WWAHost -Force -ErrorAction SilentlyContinue; $null = Start-Job { while (1) { Stop-Process -Name wsl, WWAHost -Force -ErrorAction SilentlyContinue; Start-Sleep 1 } }; node --import tsx tests/windows/programs-live.ts`, /* the set-up screen of GitHub's machine lies over everything */ os: 'windows-11-arm', when: /^(native|server\/(screen|fastlane|tools))\/|^tests\/windows\/programs-live/ }, // the real Windows 11 with its new Notepad, Paint and Calculator; the others are Windows Server
  { name: 'poster', file: 'tests/windows/poster-live.ts', byHand: true, when: /^$/ }, // the older Paint
  { name: 'poster11', run: `Stop-Process -Name WWAHost -Force -ErrorAction SilentlyContinue; $null = Start-Job { while (1) { Stop-Process -Name wsl, WWAHost -Force -ErrorAction SilentlyContinue; Start-Sleep 1 } }; node --import tsx tests/windows/poster-live.ts`, os: 'windows-11-arm', byHand: true, when: /^$/ }, // the new Paint
];
/** A job whose script does not exist yet is left out. */
const command = (j, exists) => { if (j.run) return j.run; const f = [j.file, `${j.file}.ts`, `${j.file}.mjs`].find((x) => /\.(ts|mjs)$/.test(x) && exists(x)); return f ? `node --import tsx ${f}` : ''; };
export function jobs(changed, exists = (f) => fs.existsSync(path.join(root, f)), full = false) { return JOBS.filter((j) => (full || !j.byHand) && (!changed || changed.some((f) => j.when.test(f) || (BASE.test(f) && !/^tests\/windows\//.test(f))))).map((j) => ({ name: j.name, run: command(j, exists), ...(j.os ? { os: j.os } : {}) })).filter((j) => j.run); }

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) console.log(JSON.stringify(jobs(['all', 'full'].includes(process.argv[2]) ? null : fs.readFileSync(0, 'utf8').split(/\r?\n/).filter(Boolean), undefined, process.argv[2] === 'full')));
