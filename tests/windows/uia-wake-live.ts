// Real Windows only. Starts stock Edge or Chrome with no debug port and no accessibility flags,
// then asks the helper to read the window. Linux cannot run this.
//   node --import tsx tests/windows/uia-wake-live.ts
import '../home.mjs'; // first: a home in the temporary folder for this test, and the guard in front of the owner's real one
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hands } from '../../server/screen/hands.ts';
import { announce, codes, hide, lastWords, reason, rest, type Status, Tally } from './lib/laptop.ts';

if (process.platform !== 'win32') {
  console.log('SKIP: waking Chrome, Edge and Electron needs real Windows. This computer is', process.platform);
  process.exit(0);
}

const here = joinBin();
function joinBin() { return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../native/bin'); }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const exe = ['ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA'].flatMap((v) => ['Microsoft/Edge/Application/msedge.exe', 'Google/Chrome/Application/chrome.exe'].map((p) => path.join(process.env[v] ?? 'C:/', p))).find((p) => fs.existsSync(p));
let failed = 0; const tally = new Tally('uia-wake-live.ts'), home = !process.env.CI;
if (!exe) { console.log('SKIP no Edge or Chrome here'); tally.add('the whole run', 'skipped', 'neither Edge nor Chrome is where it usually is on this computer'); tally.print(); process.exit(0); }

// On the owner's own laptop (no CI): a new window takes the keyboard, so it opens only when the hands rest, and only a window that was not there before is fetched and read. tests/windows/lib/laptop.ts holds the rules.
announce('uia-wake-live.ts', { about: 'half a minute', does: 'I open a browser window of my own with an empty profile and a small test page, bring it to the front and read it. No other window is touched, and nothing is typed or clicked.' });
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis-uia-wake-'));
const page = 'data:text/html,<!doctype html><title>Wake test</title><h1>Hello page</h1><button>Press me</button><a href="#x">A link</a>';

const h = new Hands({ bin: here }), status = (): Promise<Status> => h.ask('status'); let browser: ReturnType<typeof spawn> | undefined;
/** Ends the browser this test started and takes its empty profile away, also when the script breaks or is stopped. */
let tidied = false; const tidy = (): void => { if (tidied) return; tidied = true; h.close(); browser?.kill(); try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 400 }); } catch { /* the browser may still hold the folder */ } if (home && fs.existsSync(profile)) tally.left.push(`The empty browser profile of the test could not be removed: ${hide(profile)}. If a browser window named "Wake test" is still open, close it. Then delete the folder.`); }; lastWords(tally, tidy);
const check = (ok: unknown, msg: string) => { tally.add(msg, ok ? 'ok' : 'failed'); if (!ok) { failed++; console.log('FAIL', msg); } else console.log('ok  ', msg); };
type Win = { hwnd: number; app: string; title: string };

try {
  await h.ensure();
  await h.ask('task', { on: true });
  await h.ask('watch', { on: true });
  const first = new Set(((await h.ask('windows')).windows as Win[]).map((w) => w.hwnd)); // open before the test: the owner's
  if (home && (await rest(status, { most: 60_000 })) < 0) { console.log('SKIP: the mouse or keyboard did not rest for a minute, so no window was opened.'); tally.add('the whole run', 'skipped', 'the mouse or keyboard did not rest for a minute, so no window was opened'); }
  else {
    // Stock browser, empty profile, no --remote-debugging-port, no --force-renderer-accessibility.
    browser = spawn(exe, [`--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--new-window', page], { stdio: 'ignore', windowsHide: false });
    let win: Win | undefined;
    for (let i = 0; i < 80 && !win; i++) {
      const r = await h.ask('windows');
      win = (r.windows as Win[]).find((w) => !first.has(w.hwnd) && /^(msedge|chrome)\.exe$/i.test(w.app) && /Wake test/i.test(w.title));
      if (!win) await sleep(250);
    }
    check(win, 'the stock browser window is listed');
    if (win) {
      for (let n = 1; ; n++) { // the helper does nothing while the owner's hands move: then it waits, and the window is fetched once more
        const f = await h.do([{ do: 'front', hwnd: win.hwnd }]); if (f.ok || n >= 3 || !/paused|owner/.test(String(f.fail?.err ?? f.err ?? ''))) { if (!f.ok) console.log('the window did not come to the front:', codes(f)); break; }
        tally.pauses++; console.log('     PAUSE: you used the mouse or keyboard. I wait until they rest and fetch the window again.'); await rest(status, { most: 60_000 }); await h.ask('resume');
      }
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
  }
} catch (e) {
  failed++; // an error of the helper can name the window in front, and that could be one of yours
  console.log('FAIL', reason(e)); tally.add('the script itself', 'failed', reason(e));
} finally { tidy(); }
tally.print();
process.exit(failed ? 1 : 0);
