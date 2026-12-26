/** Photographs Jarvis on a real Windows desktop. Usage: node --import tsx tests/windows/picture.ts <folder>. Touches only its own windows. */
import '../home.mjs'; // first: a home in the temporary folder for this test, and the guard in front of the owner's real one
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Hands, type Msg } from '../../server/screen/hands.ts';

const out = path.resolve(process.argv[2] ?? 'pictures'); fs.mkdirSync(out, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'jarvis picture ')), sleep = (ms: number) => new Promise((r) => setTimeout(r, ms)), bin = path.resolve('native/bin');
const ps = (s: string) => execFileSync('powershell', ['-NoProfile', '-Command', s], { stdio: ['ignore', 'pipe', 'pipe'] }).toString();
const snap = (n: string) => ps(`Add-Type -A System.Windows.Forms,System.Drawing; $b=[Windows.Forms.SystemInformation]::VirtualScreen; $i=New-Object Drawing.Bitmap $b.Width,$b.Height; [Drawing.Graphics]::FromImage($i).CopyFromScreen($b.Location,[Drawing.Point]::Empty,$b.Size); $i.Save('${path.join(out, n + '.png')}')`);
try { ps('Set-DisplayResolution -Width 1920 -Height 1080 -Force'); } catch { console.log('screen size not changed'); }
const env: NodeJS.ProcessEnv = { ...process.env, JARVIS_DATA: tmp, JARVIS_PORT: '47809', JARVIS_NO_BROWSER: '1' };
const srv = spawn(process.execPath, ['scripts/start.mjs'], { env, stdio: ['ignore', 'pipe', 'inherit'] }); let log = ''; srv.stdout.on('data', (d) => { log += d; });
const t0 = Date.now(); while (!/#ticket=/.test(log)) { if (srv.exitCode !== null || Date.now() - t0 > 90_000) throw new Error('did not start: ' + log); await sleep(200); }
const url = /http:\/\/[^\s]*#ticket=[\w-]+/.exec(log)![0], edge = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe'].find((f) => fs.existsSync(f))!;
const web = spawn(edge, [`--app=${url}`, `--user-data-dir=${path.join(tmp, 'edge')}`, '--no-first-run', '--start-maximized', '--enable-unsafe-swiftshader', '--disable-features=msEdgeFirstRunExperience'], { stdio: 'ignore' });
await sleep(8000); snap('jarvis-after-8-seconds'); // the chat box must be there already, also without a graphics chip
await sleep(12_000); snap('jarvis-on-windows');
const app = spawn(path.join(bin, 'testapp.exe'), [], { stdio: ['pipe', 'pipe', 'ignore'] }); await sleep(1500);
const h = new Hands({ bin, allowed: () => true }); await h.ensure(); await h.ask('task', { on: true, task: 1 }); await h.ask('watch', { on: true }); await sleep(400);
const r: Msg = await h.do([{ do: 'set', name: 'Your name', role: 'edit', text: 'Typed by Jarvis' }], { task: 1 }); console.log('fill the box:', JSON.stringify(r).slice(0, 300)); await sleep(300); snap('hands-on-windows');
for (const p of [app, web, srv]) try { execFileSync('taskkill', ['/pid', String(p.pid), '/t', '/f'], { stdio: 'ignore' }); } catch { /* already closed */ }
process.exit(r.ok ? 0 : 1);
