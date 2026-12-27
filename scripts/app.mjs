// Jarvis as a Windows program with its own window. Plain Node, no packages.
//   npm run app            sets it up (also after an update), makes the Start menu entry and opens it
//   npm run app:remove     closes it and takes all of that away again; chats and settings stay
//   npm run update         gets the newest Jarvis and its packages, then closes it for a moment and opens the new one. Without internet nothing changes (packages.mjs)
// The program is copied out of the download, so "git pull" can replace the file in native/bin while Jarvis runs.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { complete, lacking, renew, tidy } from './packages.mjs';
import { again, dataFolder, newest, sha } from './versions.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), from = path.join(root, 'native', 'bin'), to = path.join(dataFolder(), 'app'), exe = path.join(to, 'jarvis.exe'), FILES = ['jarvis.exe', 'WebView2Loader.dll'];
class Plain extends Error {}
/** Runs the program once and waits. Windows says "UNKNOWN" or "EACCES" when something blocks a file. */
const call = (arg) => { const r = spawnSync(exe, [arg], { stdio: 'ignore' }); if (r.error) throw new Plain(`Windows did not let me start ${exe} (${r.error.code ?? r.error.message}). Check Windows Security, "Smart App Control" and your antivirus history.`); return r.status; };
const quit = () => { if (fs.existsSync(exe) && call('--quit') !== 0) throw new Plain('Jarvis is still open and does not close. End "Jarvis" in Task Manager, then try again.'); };
const same = () => FILES.every((f) => { try { return sha(fs.readFileSync(path.join(from, f))) === sha(fs.readFileSync(path.join(to, f))); } catch { return false; } });
/** Exactly the files that were built and committed. */
function check() { let sums = ''; try { sums = fs.readFileSync(path.join(from, 'SHA256SUMS'), 'utf8'); for (const f of FILES) if (!sums.includes(`${sha(fs.readFileSync(path.join(from, f)))}  ${f}`)) throw new Plain(`native/bin/${f} was changed, so it is not used. Download Jarvis again.`); } catch (e) { if (e instanceof Plain) throw e; throw new Plain('The Jarvis program file is missing in native/bin. Antivirus may have removed it.'); } }
const note = () => { const env = Object.fromEntries(['JARVIS_DATA', 'JARVIS_PORT', 'JARVIS_MODELS', 'JARVIS_KEYSTORE'].filter((k) => process.env[k]).map((k) => [k, k === 'JARVIS_DATA' ? dataFolder() : process.env[k]])); return JSON.stringify({ root, node: process.execPath, env }, null, 1); };
const show = () => { const p = spawn(exe, [], { detached: true, stdio: 'ignore', cwd: to }); p.unref(); return new Promise((ok, no) => { p.once('spawn', () => ok()); p.once('error', (e) => no(new Plain(`Windows did not let me start ${exe} (${e.code ?? e.message}). Check Windows Security, "Smart App Control" and your antivirus history.`))); }); };

/** A Jarvis from "npm start -- --browser", or from before the program existed, in some terminal. It does not belong to the program and is not ended by it. */
async function inTerminal() { try { const { port } = JSON.parse(fs.readFileSync(path.join(dataFolder(), 'run.json'), 'utf8')); return (await fetch(`http://127.0.0.1:${port}/`, { method: 'HEAD', signal: AbortSignal.timeout(2000) })).ok; } catch { return false; } }

const NOT_ALL = (why) => `${why}\nSo Jarvis may not work completely. Run "npm run app" again when the internet is better: it goes on where it stopped.`;
/** Puts the program in its place and opens it. Always with the code that is in the download now. */
export async function install({ get = true } = {}) {
  check(); const lost = get ? await complete(root, { close: quit }) : lacking(root) && 'Some packages are missing.'; if (lost) console.error(NOT_ALL(lost)); quit(); fs.mkdirSync(to, { recursive: true, mode: 0o700 }); if (!same()) for (const f of FILES) again(() => fs.copyFileSync(path.join(from, f), path.join(to, f)));
  fs.writeFileSync(path.join(to, 'app.json'), note()); if (call('--setup') !== 0) console.log('The Start menu entry could not be made. Everything else works.'); const first = !fs.existsSync(path.join(to, 'settings.json')), old = await inTerminal(); await show();
  console.log(`Jarvis is open in its own window. You also find it in the Start menu, next to the clock (maybe behind the small arrow), and with Ctrl+Alt+J.${first ? '\nIt starts by itself when you sign in to Windows. Right-click its icon next to the clock to turn that off.\nWhile the laptop sleeps, nothing runs.' : ''}${old ? '\nAnother Jarvis still runs in a terminal, and the window shows that one. Press Ctrl+C there: then the program takes over by itself.' : ''}`); return 0;
}
/** "npm start": opens the window. Sets the program up when it is not there yet, or when the download is newer than what runs. */
export async function open(o = {}) {
  const written = (f) => fs.statSync(f, { throwIfNoEntry: false })?.mtimeMs ?? 0, ready = same() && fs.existsSync(path.join(to, 'app.json')) && fs.readFileSync(path.join(to, 'app.json'), 'utf8') === note();
  const since = written(path.join(dataFolder(), 'run.json')), old = since && Math.max(...['server', 'shared', 'scripts', 'package-lock.json'].map((d) => newest(path.join(root, d)))) > since;
  if (!ready || old || (o.get !== false && lacking(root))) return install(o); await show(); console.log('Jarvis is open in its own window.'); return 0;
}
export function remove() {
  if (!fs.existsSync(exe) && !fs.existsSync(to)) { console.log('The Jarvis program is not set up.'); return 0; }
  if (fs.existsSync(exe)) { quit(); call('--remove'); } else { // an antivirus took the program away: its entries would stay for ever
    spawnSync('reg', ['delete', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run', '/v', 'Jarvis', '/f'], { stdio: 'ignore', windowsHide: true }); if (process.env.APPDATA) fs.rmSync(path.join(process.env.APPDATA, 'Microsoft/Windows/Start Menu/Programs/Jarvis.lnk'), { force: true });
  } again(() => fs.rmSync(to, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }), 6);
  console.log(`Removed: the program, its window data, the Start menu entry and "start with Windows".\nYour chats, memory and settings are still in ${dataFolder()}. "npm run app" sets the program up again.`); return 0;
}
async function update() { // everything is fetched while Jarvis still runs. It is closed only for the moment in which the files change places: Windows cannot replace packages that are in use
  const { changed, no } = await renew(root, { close: async () => { quit(); if (await inTerminal()) throw new Plain('Jarvis still runs in a terminal. Press Ctrl+C there first, then run this again: nothing has to be fetched a second time.'); } });
  if (no) { console.error(`\n${no}\nNothing was changed: you still have the Jarvis from before, and I open it now. Run "npm run update" again later: it goes on where it stopped.`); await open({ get: false }); return 1; }
  if (!changed) return open(); const r = spawnSync(process.execPath, [fileURLToPath(import.meta.url)], { cwd: root, stdio: 'inherit' }).status ?? 1; tidy(root); return r; // the new version of this file
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.platform !== 'win32') { console.error('The Jarvis program is for Windows. Here, use "npm start".'); process.exit(1); }
  try { process.exitCode = process.argv[2] === 'remove' ? remove() : process.argv[2] === 'update' ? await update() : await install(); } catch (e) { if (!(e instanceof Plain)) throw e; console.error(e.message); process.exitCode = 1; }
}
