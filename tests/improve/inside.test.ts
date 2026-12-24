import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { copySource } from '../../scripts/versions.mjs';
import { tempDir } from '../helpers.ts';
import { REPO } from './small.ts';

/* A version has only a link to the packages. The closed sandbox for skills must be allowed to read them at their real place. */
const waits = !fs.readFileSync(path.join(REPO, 'server/skills/sandbox.ts'), 'utf8').includes('realpathSync') && 'waits for the change in server/skills/sandbox.ts (realpathSync of node_modules)';
test('self-made skills also run inside a version', { skip: waits }, () => {
  const v = path.join(tempDir(), 'version 1'); copySource(REPO, v, REPO); fs.writeFileSync(path.join(v, 'try.ts'), "import { runSandboxed } from './server/skills/sandbox.ts'; const go = async () => console.log(await runSandboxed({ track: (p) => p }, { code: 'export default (a) => a.x * 2', args: { x: 21 }, signal: AbortSignal.timeout(20000) })); void go();");
  assert.equal(execFileSync(process.execPath, ['--import', 'tsx', 'try.ts'], { cwd: v, encoding: 'utf8' }).trim(), '42');
});
