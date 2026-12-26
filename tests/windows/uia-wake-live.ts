// Real Windows only. Starts stock Edge or Chrome with no debug port and no accessibility flags,
// then asks the helper to read the window. Linux cannot run this.
//   node --import tsx tests/windows/uia-wake-live.ts
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hands } from '../../server/screen/hands.ts';
import { announce, reason, Tally } from './lib/laptop.ts';

if (process.platform !== 'win32') {
  console.log('SKIP: waking Chrome, Edge and Electron needs real Windows. This computer is', process.platform);
  process.exit(0);
}

const here = joinBin();
function joinBin() { return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../native/bin'); }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const exe = ['ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA'].flatMap((v) => ['Microsoft/Edge/Application/msedge.exe', 'Google/Chrome/Application/chrome.exe'].map((p) => path.join(process.env[v] ?? 'C:/', p))).find((p) => fs.existsSync(p));
if (!exe) { console.log('SKIP no Edge or Chrome here'); process.exit(0); }

announce('uia-wake-live.ts', { about: 'half a minute', does: 'I open a browser window of my own with an empty profile and a small test page, bring it to the front and read it. No other window is touched, and nothing is typed or clicked.' });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-uia-wake-'));
const page = 'data:text/html,<!doctype html><title>Wake test</title><h1>Hello page</h1><button>Press me</button><a href="#x">A link</a>';
// Stock browser, empty profile, no --remote-debugging-port, no --force-renderer-accessibility.
const browser = spawn(exe, [`--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--new-window', page], { stdio: 'ignore', windowsHide: false });

const h = new Hands({ bin: here });
let failed = 0; const tally = new Tally('uia-wake-live.ts');
const check = (ok: unknown, msg: string) => { tally.add(msg, ok ? 'ok' : 'failed'); if (!ok) { failed++; console.log('FAIL', msg); } else console.log('ok  ', msg); };

try {
  await h.ensure();
  await h.ask('task', { on: true });
  await h.ask('watch', { on: true });
  let win: { hwnd: number; app: string; title: string } | undefined;
  for (let i = 0; i < 80 && !win; i++) {
    const r = await h.ask('windows');
    win = (r.windows as { hwnd: number; app: string; title: string }[]).find((w) => /^(msedge|chrome)\.exe$/i.test(w.app) && /Wake test/i.test(w.title));
    if (!win) await sleep(250);
  }
  check(win, 'the stock browser window is listed');
  if (win) {
    await h.do([{ do: 'front', hwnd: win.hwnd }]);
    await sleep(400);
    const r = await h.ask('read', { hwnd: win.hwnd });
    const lines: string[] = r.lines ?? [];
    const text = lines.join('\n');
    console.log(`controls: ${lines.length}`);
    check(lines.length >= 7, `expected a woken tree, got ${lines.length} controls`);
    check(/document "/i.test(text), 'a Document exists after the wake');
    check(/Press me/i.test(text), 'the page button is in the control list');
    check(/Hello page/i.test(text), 'the page heading is in the control list');
  }
} catch (e) {
  failed++; // an error of the helper can name the window in front, and that could be one of yours
  console.log('FAIL', reason(e)); tally.add('the script itself', 'failed', reason(e));
} finally {
  h.close();
  browser.kill();
  try { fs.rmSync(profile, { recursive: true, force: true }); } catch { /* the browser may still hold the folder */ }
}
tally.print();
process.exit(failed ? 1 : 0);
