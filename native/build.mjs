// Rebuilds the Windows programs from source: "node native/build.mjs", or only one of them: "node native/build.mjs box" (jarvis-box.exe, for programs that Jarvis wrote) or "hands" (the screen helper).
// Needs Rust; on Linux also mingw-w64. Only for developers: the owner gets the finished files in native/bin, checked against SHA256SUMS before every start.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os'; // the home folder's name is kept out of the finished files
import path from 'node:path';
const here = import.meta.dirname, win = process.platform === 'win32', target = win ? 'x86_64-pc-windows-msvc' : 'x86_64-pc-windows-gnu', out = path.join(here, 'bin');
const FILES = { hands: ['jarvis-hands.exe', 'testapp.exe'], box: ['jarvis-box.exe'] }, want = process.argv[2] ? [process.argv[2]] : Object.keys(FILES); if (!want.every((w) => FILES[w])) throw new Error('Say "box", "hands" or nothing.');
fs.mkdirSync(out, { recursive: true });
for (const w of want) {
  const crate = path.join(here, `windows-${w}`), dir = process.env.CARGO_TARGET_DIR ?? path.join(crate, 'target'), rel = path.join(dir, target, 'release');
  execFileSync('cargo', ['build', '--release', '--locked', '--target', target], { cwd: crate, stdio: 'inherit', env: { ...process.env, CARGO_TARGET_DIR: dir, ...(win ? { RUSTFLAGS: `-C target-feature=+crt-static --remap-path-prefix=${os.homedir()}=~` } : {}) } });
  for (const n of FILES[w]) fs.copyFileSync(path.join(rel, n), path.join(out, n));
}
const sums = Object.values(FILES).flat().filter((n) => fs.existsSync(path.join(out, n))).map((n) => `${createHash('sha256').update(fs.readFileSync(path.join(out, n))).digest('hex')}  ${n}`);
fs.writeFileSync(path.join(out, 'SHA256SUMS'), sums.join('\n') + '\n'); console.log(sums.join('\n'));
