/** Photographs Jarvis on a real Windows desktop. Usage: node --import tsx tests/windows/picture.ts <folder>. Touches only its own windows. */
import '../home.mjs'; // first: a home in the temporary folder for this test, and the guard in front of the owner's real one
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Hands, type Msg } from '../../server/screen/hands.ts';
import { announce, codes, hide, lastWords, rest, type Status, Tally } from './lib/laptop.ts';

const out = path.resolve(process.argv[2] ?? 'pictures'); fs.mkdirSync(out, { recursive: true });
// On the owner's own laptop (no CI): the size of the screen stays, a picture shows only a window of this test and only while it is in front, and the one line is typed only into the practice window. tests/windows/lib/laptop.ts holds the rules.
const home = !process.env.CI, tally = new Tally('picture.ts');
announce('picture.ts', { about: 'one minute', does: `I start a Jarvis of my own, show it in a browser window of its own, type one line into a practice window of my own, and take three pictures into the folder you named. ${home ? 'A picture shows only a window of this test, never the rest of your screen.' : 'They show the whole screen.'}` });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis picture ')), sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)), bin = path.resolve('native/bin');
const ps = (s: string) => execFileSync('powershell', ['-NoProfile', '-Command', s], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
/** What this test started. Only these are ended, by their process id, and only their windows are photographed on a laptop. */
const own: { pid?: number | undefined; exitCode: number | null; signalCode: NodeJS.Signals | null }[] = [], first = new Set<number>(); let h: Hands | undefined, pictures = 0, blocked = 0;
/** Ends the test's own programs and takes its folder away, also when the script breaks in the middle or is stopped. */
const tidy = (): void => { h?.close(); for (const p of own.splice(0)) if (p.pid && p.exitCode === null && p.signalCode === null /* one that ended already is left alone: Windows may have given its number to another program */) try { execFileSync('taskkill', ['/pid', String(p.pid), '/t', '/f'], { stdio: 'ignore' }); } catch { /* already closed */ } try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 400 }); } catch { /* said below */ } if (home && fs.existsSync(tmp)) tally.left.push(`The folder of the test could not be removed: ${hide(tmp)}. Delete it.`); };
lastWords(tally, tidy);
/** A window of this test: of a program it started, or of the Edge it started with its own empty profile (Edge may hand the window to another of its processes, which then carries the folder of the test in its command line). */
const known = new Map<number, boolean>(), mineIs = (x: Msg): boolean => { const pid = x.pid as number; if (own.some((p) => p.pid === pid)) return true; if (first.has(x.hwnd as number) || !/^msedge\.exe$/i.test(String(x.app))) return false; if (!known.has(pid)) { let line = ''; try { line = ps(`(Get-CimInstance Win32_Process -Filter "ProcessId=${pid}").CommandLine`); } catch { /* not ours then */ } known.set(pid, line.includes(tmp)); } return known.get(pid)!; };
const status = (): Promise<Status> => h!.ask('status'), halted = (r: Msg): boolean => /paused|owner/.test(String((r.fail as Msg | undefined)?.err ?? r.err ?? ''));
/** On GitHub's machines a picture of the whole screen. On a laptop the helper cuts out one window of this test, and only while that window is in front, so nothing of the owner's can be in the picture. The window is fetched while the hands rest. */
const snap = async (n: string): Promise<void> => {
  if (process.env.CI) { ps(`Add-Type -A System.Windows.Forms,System.Drawing; $b=[Windows.Forms.SystemInformation]::VirtualScreen; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location,[Drawing.Point]::Empty,$b.Size); $i.Save('${path.join(out, n + '.png')}')`); pictures++; return; }
  for (let turn = 1; ; turn++) {
    const look = async (): Promise<{ front: unknown; l: Msg[] }> => { const w = await h!.ask('windows'); return { front: w.front, l: ((w.windows ?? []) as Msg[]).filter(mineIs) }; };
    let w = await look(), t: Msg | undefined = [...own].reverse().map((p) => w.l.find((x) => x.pid === p.pid)).find(Boolean) ?? w.l[0]; // the window that was started last
    if (!t) { console.log(`no picture "${n}": no window of this test is open`); return; }
    let f: Msg = { ok: true }; if (w.front !== t.hwnd) { if ((await rest(status, { most: 60_000 })) < 0) { blocked++; console.log(`no picture "${n}": the mouse or keyboard did not rest for a minute, so the window of the test was not fetched`); return; } await h!.ask('resume'); f = await h!.do([{ do: 'front', hwnd: t.hwnd }], { task: 1 }); await sleep(500); w = await look(); t = w.l.find((x) => x.hwnd === t!.hwnd); }
    if (t && w.front === t.hwnd) { const s = await h!.ask('shot', { rect: t.rect, q: 80 }); if (typeof s.jpeg === 'string') { fs.writeFileSync(path.join(out, `${n}.jpg`), Buffer.from(s.jpeg, 'base64')); pictures++; } else console.log(`no picture "${n}":`, codes(s)); return; }
    if (!halted(f) || turn >= 3) { if (halted(f)) blocked++; console.log(`no picture "${n}": the window of this test did not come to the front`, codes(f)); return; }
    tally.pauses++; console.log('     PAUSE: you used the mouse or keyboard, so the window of the test was not fetched. I wait until they rest and try again.');
  }
};
if (process.env.CI) try { ps('Set-DisplayResolution -Width 1920 -Height 1080 -Force'); } catch { console.log('screen size not changed'); } // GitHub's machines start with a small screen. On a laptop the size of the screen is the owner's and stays.
const env: NodeJS.ProcessEnv = { ...process.env, JARVIS_DATA: tmp, JARVIS_PORT: '47809', JARVIS_NO_BROWSER: '1' };
const srv = spawn(process.execPath, ['scripts/start.mjs'], { env, stdio: ['ignore', 'pipe', 'inherit'] }); own.push(srv); let log = ''; srv.stdout.on('data', (d) => { log += d; });
const t0 = Date.now(); while (!/#ticket=/.test(log)) { if (srv.exitCode !== null || Date.now() - t0 > 90_000) { tally.add('my own Jarvis starts', 'failed', 'no sign-in link after 90 s'); console.log('did not start. The last lines it wrote:\n' + hide(log.replace(/#ticket=[\w-]+/g, '#ticket=…')).slice(-1500)); tidy(); tally.print(); process.exit(1); } await sleep(200); } tally.add('my own Jarvis starts', 'ok');
const url = /http:\/\/[^\s]*#ticket=[\w-]+/.exec(log)![0], edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((f) => fs.existsSync(f));
if (!edge) { tally.add('the page in a browser window of its own', home ? 'skipped' : 'failed', 'Microsoft Edge is not where it usually is on this computer'); tidy(); tally.print(); process.exit(home ? 0 : 1); }
h = new Hands({ bin, allowed: () => true }); await h.ensure(); await h.ask('task', { on: true, task: 1 }); await h.ask('watch', { on: true }); for (const w of ((await h.ask('windows')).windows ?? []) as Msg[]) first.add(w.hwnd as number); // open before the test: the owner's
if (home && (await rest(status)) < 0) { tally.add('the three pictures', 'skipped', 'the mouse or keyboard did not rest for two minutes, so no window was opened'); tidy(); tally.print(); process.exit(0); } // the window of the test comes to the front and would take what the owner types
const web = spawn(edge, [`--app=${url}`, `--user-data-dir=${path.join(tmp, 'edge')}`, '--no-first-run', '--start-maximized', '--enable-unsafe-swiftshader', '--disable-features=msEdgeFirstRunExperience'], { stdio: 'ignore' }); own.push(web);
await sleep(8000); await snap('jarvis-after-8-seconds'); // the chat box must be there already, also without a graphics chip
await sleep(12_000); await snap('jarvis-on-windows');
const app = spawn(path.join(bin, 'testapp.exe'), [], { stdio: ['pipe', 'pipe', 'ignore'] }); own.push(app); await sleep(1500);
// The line goes into the field "Your name" of the window in front. On a laptop that must be the practice window and nothing else, and the hands must rest. When they came in between, it waits and types once more.
const pad = async (): Promise<Msg | undefined> => { const w = await h!.ask('windows'), f = (w.windows as Msg[]).find((x) => x.hwnd === w.front); return f && f.pid === app.pid ? f : undefined; };
let r: Msg = {}; for (let n = 1; ; n++) {
  if (home && (await rest(status, { most: 60_000 })) < 0) { r = { err: 'the hands did not rest' }; break; }
  if (home && !(await pad())) { const w = ((await h.ask('windows')).windows as Msg[]).find((x) => x.pid === app.pid); if (w) await h.do([{ do: 'front', hwnd: w.hwnd }], { task: 1 }); await sleep(400); if (!(await pad())) { r = { err: 'not in front' }; break; } }
  r = await h.do([{ do: 'set', name: 'Your name', role: 'edit', text: 'Typed by Jarvis' }], { task: 1 }); if (r.ok || !home || n >= 3 || !halted(r)) break;
  tally.pauses++; console.log('     PAUSE: you used the mouse or keyboard, so the line was not typed. I wait until they rest and type it then.'); await h.ask('resume');
}
console.log('fill the box:', codes(r, 300)); await sleep(300); await snap('hands-on-windows');
tally.add('a line typed into the practice window', r.ok ? 'ok' : r.err === 'the hands did not rest' ? 'skipped' : 'failed', r.ok ? '' : r.err === 'not in front' ? 'the practice window did not come to the front, so nothing was typed' : r.err === 'the hands did not rest' ? 'the mouse or keyboard did not rest for a minute, so nothing was typed' : codes(r));
tally.add('three pictures', pictures === 3 ? 'ok' : blocked ? 'skipped' : 'failed', pictures === 3 ? '' : blocked ? `${pictures} of 3 were taken: the mouse or keyboard was in use when the window of the test had to come to the front` : `${pictures} of 3 were taken: for the others no window of this test came to the front`); tally.notes.push(`the pictures are in ${hide(out)}`);
tidy(); tally.print(); process.exit(tally.failed ? 1 : 0);
