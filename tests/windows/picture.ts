/** Photographs Jarvis on a real Windows desktop. Usage: node --import tsx tests/windows/picture.ts <folder>. Touches only its own windows. */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Hands, type Msg } from '../../server/screen/hands.ts';
import { announce, codes, rest, Tally } from './lib/laptop.ts';

const out = path.resolve(process.argv[2] ?? 'pictures'); fs.mkdirSync(out, { recursive: true });
announce('picture.ts', { about: 'one minute', does: 'I start a Jarvis of my own, show it in a browser window of its own, type one line into a practice window of my own, and take three pictures of the WHOLE screen into the folder you named. Your other windows can be in those pictures: look at them before you hand them on. Git leaves the folder "pictures" out.' });
const tally = new Tally('picture.ts');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis picture ')), sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)), bin = path.resolve('native/bin');
const ps = (s: string) => execFileSync('powershell', ['-NoProfile', '-Command', s], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
const snap = (n: string) => ps(`Add-Type -A System.Windows.Forms,System.Drawing; $b=[Windows.Forms.SystemInformation]::VirtualScreen; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location,[Drawing.Point]::Empty,$b.Size); $i.Save('${path.join(out, n + '.png')}')`);
if (process.env.CI) try { ps('Set-DisplayResolution -Width 1920 -Height 1080 -Force'); } catch { console.log('screen size not changed'); } // GitHub's machines start with a small screen. On a laptop the size of the screen is the owner's and stays.
const env: NodeJS.ProcessEnv = { ...process.env, JARVIS_DATA: tmp, JARVIS_PORT: '47809', JARVIS_NO_BROWSER: '1' };
const srv = spawn(process.execPath, ['scripts/start.mjs'], { env, stdio: ['ignore', 'pipe', 'inherit'] }); let log = ''; srv.stdout.on('data', (d) => { log += d; });
const t0 = Date.now(); while (!/#ticket=/.test(log)) { if (srv.exitCode !== null || Date.now() - t0 > 90_000) { tally.add('my own Jarvis starts', 'failed', 'no sign-in link after 90 s'); tally.print(); try { execFileSync('taskkill', ['/pid', String(srv.pid), '/t', '/f'], { stdio: 'ignore' }); } catch { /* already closed */ } throw new Error('did not start: ' + log); } await sleep(200); } tally.add('my own Jarvis starts', 'ok');
const url = /http:\/\/[^\s]*#ticket=[\w-]+/.exec(log)![0], edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((f) => fs.existsSync(f))!;
const web = spawn(edge, [`--app=${url}`, `--user-data-dir=${path.join(tmp, 'edge')}`, '--no-first-run', '--start-maximized', '--enable-unsafe-swiftshader', '--disable-features=msEdgeFirstRunExperience'], { stdio: 'ignore' });
await sleep(8000); snap('jarvis-after-8-seconds'); // the chat box must be there already, also without a graphics chip
await sleep(12_000); snap('jarvis-on-windows');
const app = spawn(path.join(bin, 'testapp.exe'), [], { stdio: ['pipe', 'pipe', 'ignore'] }); await sleep(1500);
const h = new Hands({ bin, allowed: () => true }); await h.ensure(); await h.ask('task', { on: true, task: 1 }); await h.ask('watch', { on: true }); await sleep(400);
// The line goes into the field "Your name" of the window in front. On a laptop that must be the practice window and nothing else, and the hands must rest.
const mine = async (): Promise<boolean> => { const w = await h.ask('windows'); return /^testapp\.exe$/i.test(String((w.windows as Msg[]).find((x) => x.hwnd === w.front)?.app)); }; if (!process.env.CI) await rest(() => h.ask('status'), { most: 30_000 });
const r: Msg = process.env.CI || (await mine()) ? await h.do([{ do: 'set', name: 'Your name', role: 'edit', text: 'Typed by Jarvis' }], { task: 1 }) : { err: 'not in front' }; console.log('fill the box:', codes(r, 300)); await sleep(300); snap('hands-on-windows');
tally.add('a line typed into the practice window', r.ok ? 'ok' : 'failed', r.ok ? '' : r.err === 'not in front' ? 'the practice window was not in front, so nothing was typed' : codes(r)); tally.print();
for (const p of [app, web, srv]) try { execFileSync('taskkill', ['/pid', String(p.pid), '/t', '/f'], { stdio: 'ignore' }); } catch { /* already closed */ }
process.exit(r.ok ? 0 : 1);
