/** The files anybody can read: nothing private in them, and what a newcomer opens first is there and leads somewhere. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

const TEXT = /\.(ts|tsx|mjs|js|md|json|html|css|yml|yaml|rs|toml|ps1|py|cs|txt|npmrc)$|^[^.]+$/;
const files = (): string[] => { try { return execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8', maxBuffer: 2e7, stdio: ['ignore', 'pipe', 'ignore'] }).split('\0').filter((f) => f && fs.existsSync(f)); } catch { return []; } };
const KEYS = /\b(?:sk-(?:proj-|live-|ant-)?|gh[pousr]_|github_pat_|xox[bp]-|glpat-)[A-Za-z0-9_-]{24,}|\bAKIA[0-9A-Z]{16}\b|\bAIza[0-9A-Za-z_-]{35}\b|-----BEGIN [A-Z ]*PRIVATE KEY-----\s*(?:\\n|\n)[A-Za-z0-9+/=\s\\]{200,}/g;
/** A key in a test is made up, and looks like it. */
const PRETEND = /abcdef|0123456|000000|xxxx|test|fake|wrong|example/i;
const HOME = /\/home\/(?!runner\b|asha\b|ravi\b|user\b|sam\b|x\b|me\b|owner\b)[a-z][a-z0-9_-]+\/|\/tmp\/claude|[A-Z]:\\{1,2}Users\\{1,2}(?!Sam|you\b|Priya|Ravi|x\b|Public|Default|me\b|name\b|runner|owner)[A-Za-z0-9._-]{3,}\\/;
const MAIL = /[A-Za-z0-9._%+-]+@(?:gmail|googlemail|outlook|hotmail|yahoo|icloud|proton|protonmail)\.(?:com|me|in|co\.in)\b/g;

test('no key, no home folder and no private mail address of a real person is in the repository', (t) => {
  const all = files(); if (!all.length) return t.skip('not a git folder'); const found: string[] = [];
  for (const f of all) {
    if (f === 'tests/tools/open.test.ts' || !TEXT.test(path.basename(f)) || fs.statSync(f).size > 3e6) continue; const s = fs.readFileSync(f, 'utf8');
    for (const m of s.match(KEYS) ?? []) if (!PRETEND.test(m)) found.push(`${f}: looks like a real key (${m.slice(0, 8)}...)`);
    if (HOME.test(s)) found.push(`${f}: the home folder of somebody (${HOME.exec(s)![0]})`);
    for (const m of s.match(MAIL) ?? []) if (!/^(?:you|name|someone|somebody|me|sam|owner|priya|rahul|amma|a|b|x|anna|tom|user|test|eve|mallory|jarvis|first|second)[a-z0-9.+_-]*@/i.test(m)) found.push(`${f}: a mail address (${m.slice(0, 3)}...)`);
  }
  assert.deepEqual(found, [], 'Take it out, or write a pretend one: "Sam", sam@harbour.example, sk-test-0123456789');
  const never = all.filter((f) => /(^|\/)(\.env(\.(?!example)[^/]*)?|notes\/.*|.*\.(sqlite.*|db|pem|pfx|p12|key|mp4|webm|mkv))$/i.test(f)); assert.deepEqual(never, [], 'files that never belong here');
});
test('what a newcomer opens first is there, and every link inside the project leads to a file', () => {
  for (const f of ['README.md', 'LICENSE', 'CONTRIBUTING.md', 'SECURITY.md', 'CODE_OF_CONDUCT.md', 'SUPPORT.md', 'GOVERNANCE.md', 'CHANGELOG.md', 'AGENTS.md', 'THIRD_PARTY_NOTICES.md', 'docs/ARCHITECTURE.md', 'docs/RULES.md', 'docs/ROADMAP.md', 'docs/TESTED.md', '.github/pull_request_template.md']) assert.ok(fs.statSync(f).size > 200, f);
  assert.equal((JSON.parse(fs.readFileSync('package.json', 'utf8')) as { license: string }).license, 'PolyForm-Noncommercial-1.0.0'); assert.match(fs.readFileSync('LICENSE', 'utf8'), /^Required Notice: Copyright[^\n]+\n\n# PolyForm Noncommercial License 1\.0\.0/, 'free to use, not to sell: the owner of the project decided that');
  const pages = [...fs.readdirSync('.').filter((f) => f.endsWith('.md')), ...fs.readdirSync('docs', { recursive: true }).map((f) => path.join('docs', String(f))).filter((f) => f.endsWith('.md'))], dead: string[] = [];
  for (const p of pages) { const s = fs.readFileSync(p, 'utf8').replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, ''); for (const [, to] of s.matchAll(/\]\((?!https?:|mailto:|#)([^)\s#]+)(?:#[^)]*)?\)/g)) if (!fs.existsSync(path.join(path.dirname(p), decodeURIComponent(to!)))) dead.push(`${p} -> ${to}`); }
  assert.deepEqual(dead, []);
  const scripts = (JSON.parse(fs.readFileSync('package.json', 'utf8')) as { scripts: Record<string, string> }).scripts; for (const p of ['README.md', 'CONTRIBUTING.md', 'AGENTS.md']) for (const [, n] of fs.readFileSync(p, 'utf8').matchAll(/npm run ([a-z0-9:-]+)/g)) assert.ok(scripts[n!], `${p}: npm run ${n} does not exist`);
});
