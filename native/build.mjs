// Rebuilds the Windows helper from source: "node native/build.mjs". Needs Rust; on Linux also mingw-w64. Only for developers:
// the owner gets the finished file in native/bin, checked against SHA256SUMS before every start.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os'; // the home folder's name is kept out of the finished files
import path from 'node:path';
const here = import.meta.dirname, win = process.platform === 'win32', target = win ? 'x86_64-pc-windows-msvc' : 'x86_64-pc-windows-gnu', out = path.join(here, 'bin');
const dir = process.env.CARGO_TARGET_DIR ?? path.join(here, 'windows-hands', 'target');
execFileSync('cargo', ['build', '--release', '--locked', '--target', target], { cwd: path.join(here, 'windows-hands'), stdio: 'inherit', env: { ...process.env, CARGO_TARGET_DIR: dir, ...(win ? { RUSTFLAGS: `-C target-feature=+crt-static --remap-path-prefix=${os.homedir()}=~` } : {}) } });
fs.mkdirSync(out, { recursive: true });
const sums = ['jarvis-hands.exe', 'testapp.exe'].map((n) => { const b = fs.readFileSync(path.join(dir, target, 'release', n)); fs.writeFileSync(path.join(out, n), b); return `${createHash('sha256').update(b).digest('hex')}  ${n}`; });
fs.writeFileSync(path.join(out, 'SHA256SUMS'), sums.join('\n') + '\n'); console.log(sums.join('\n'));
