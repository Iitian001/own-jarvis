// "npm run doctor": says in plain words what works on this laptop and what does not. It only looks: it opens no page, moves nothing and types nothing.
// Nothing private is printed: no names, no folders, no window titles, no accounts. So the owner can copy the answer and send it to someone.
//   npm run doctor -- --quick     without the 10 seconds of listening and without asking to move the mouse
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { dataFolder } from './versions.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), win = process.platform === 'win32', quick = process.argv.includes('--quick'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const good = (t) => console.log(`  works      ${t}`), no = (t, fix) => { bad++; console.log(`  PROBLEM    ${t}${fix ? `\n             What to do: ${fix}` : ''}`); }, note = (t) => console.log(`  note       ${t}`), head = (t) => console.log(`\n${t}`);
/** Error texts can hold the name of a folder, and that holds the owner's name. */
const plain = (e) => String(e?.message ?? e).split('\n')[0].replaceAll(os.homedir(), '~').replace(/([A-Za-z]:)?[\\/][^\s'"]*[\\/][^\s'"]*/g, '(a folder)').slice(0, 300);
const reg = (key, name) => { const r = spawnSync('reg', ['query', key, '/v', name], { encoding: 'utf8', windowsHide: true, timeout: 5000 }), m = /REG_DWORD\s+0x([0-9a-f]+)|REG_SZ\s+(\S+)/i.exec(r.stdout ?? ''); return m ? (m[1] ? parseInt(m[1], 16) : Number(m[2])) : undefined; };

console.log('Jarvis doctor. This takes about half a minute. It changes nothing.');
head('This computer');
note(`${os.version()} (${os.release()}), ${os.cpus().length} processor cores, ${Math.round(os.totalmem() / 2 ** 30)} GB memory, ${Math.round(os.freemem() / 2 ** 30)} GB free`);
const [major, minor] = process.versions.node.split('.').map(Number); if (major > 22 || (major === 22 && minor >= 13)) good(`Node ${process.versions.node}`); else no(`Node ${process.versions.node} is too old.`, 'Get version 22.13 or newer from https://nodejs.org');
if (!fs.existsSync(path.join(root, 'node_modules', 'tsx'))) { no('The packages are not installed.', 'Run "npm install", then this again.'); process.exit(1); }
let Database; try { Database = (await import('better-sqlite3')).default; new Database(':memory:').close(); good('The packages are installed and the database program loads'); } catch (e) { no(`The database program does not load: ${plain(e)}`, 'Run "npm install" again.'); }

head('Jarvis itself');
const data = dataFolder(), db = path.join(data, 'jarvis.sqlite'), sql = (q) => { let d; try { d = new Database(db, { readonly: true, timeout: 3000 }); return d.prepare(q).all(); } catch { return undefined; } finally { d?.close(); } }; let on = true;
if (!fs.existsSync(db)) note('Jarvis has not been started on this computer yet, or it keeps its data somewhere else.');
else {
  try { const t = path.join(data, `.doctor-${process.pid}`); fs.writeFileSync(t, 'x'); fs.rmSync(t); good('The data folder can be written to'); } catch { no('The data folder cannot be written to.', 'Check that the disk is not full, and that "Controlled folder access" in Windows Security does not block Node.'); }
  const whole = sql('pragma quick_check(1)'); if (whole && Object.values(whole[0] ?? {})[0] === 'ok') good('The database is whole'); else no('The database is damaged or cannot be read.', 'Start Jarvis: it puts back the newest good copy by itself.');
  try { const f = await fs.promises.statfs(data), gb = (f.bavail * f.bsize) / 2 ** 30; if (gb < 2) no(`Only ${gb.toFixed(1)} GB of disk space is left.`, 'Make some room.'); else good(`${Math.round(gb)} GB of disk space is free`); } catch { /* not told */ }
  const ai = sql("select state, enabled from providers"), ready = ai?.filter((x) => x.enabled && x.state === 'ready').length ?? 0; if (ready) good(`${ready} AI account${ready > 1 ? 's' : ''} answered the last time`); else no('No AI account has answered yet.', 'Open Settings, Accounts, and connect one or press Test.');
  try { const s = JSON.parse(sql("select value from settings where section='screen'")?.[0]?.value ?? '{}'); if (s.enabled === false) { on = false; note('Screen control is switched off in Settings. The tests below still run.'); } } catch { /* the normal settings */ }
}
try { const r = JSON.parse(fs.readFileSync(path.join(data, 'run.json'), 'utf8')); await fetch(`http://127.0.0.1:${r.port}/`, { signal: AbortSignal.timeout(3000) }); good('Jarvis is running right now'); } catch { note('Jarvis is not running right now'); }
if (win) { const at = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean), have = [['Edge', 'Microsoft/Edge/Application/msedge.exe'], ['Chrome', 'Google/Chrome/Application/chrome.exe']].filter(([, f]) => at.some((d) => fs.existsSync(path.join(d, f)))).map(([n]) => n); if (have.length) good(`Browser found: ${have.join(' and ')}`); else no('Neither Edge nor Chrome was found.', 'Install one of them for the web versions of apps.'); }

head('Screen control');
if (!win) note('Screen control works on Windows only, so it was not tested.');
else await screen();

async function screen() {
  const { register } = await import('tsx/esm/api'); register(); const { Hands, LOG } = await import('../server/screen/hands.ts'), log = [], h = new Hands({ bin: process.env.JARVIS_HANDS ?? path.join(root, 'native', 'bin'), log: (l) => log.push(l) });
  const smart = reg('HKLM\\SYSTEM\\CurrentControlSet\\Control\\CI\\Policy', 'VerifiedAndReputablePolicyState'); if (smart === 1) note('Smart App Control of Windows is on. It can block the screen helper, because the helper is not signed by a company.');
  const slow = reg('HKCU\\Control Panel\\Desktop', 'LowLevelHooksTimeout'); if (slow !== undefined && slow < 200) note(`Windows is set to wait only ${slow} ms for programs that watch the mouse. That is very short.`);
  const never = new AbortController().signal; let t = performance.now();
  try {
    await h.ensure(); good(`The screen helper and the watcher for your mouse and keyboard started in ${Math.round(performance.now() - t)} ms`);
    const s = await h.ask('status'); if (s.hook) good('The helper can see the mouse and keyboard'); else no('Windows does not let the helper see the mouse and keyboard.', 'Close other programs that take over the mouse or keyboard, then start this again.');
    if (s.desktop_ok) good('The normal desktop is in front'); else no('The screen is locked, or Windows is asking for permission.', 'Unlock it or answer the question, then start this again.');
    if (h.hello.admin) note('This runs as administrator. Jarvis does not need that.');
    note(`${h.hello.monitors.length} screen${h.hello.monitors.length > 1 ? 's' : ''}, scale ${h.hello.monitors.map((m) => `${Math.round(m.scale * 100)}%`).join(', ')}`);
    t = performance.now(); const w = await h.ask('windows', {}, 5000); if (w.err) no('The list of open windows cannot be read.'); else good(`Open windows can be read (${w.windows.length} of them)`);
    const a = await h.ask('apps', { q: '' }, 15_000); if (a.apps?.length) good(`The Start menu can be read (${a.apps.length} programs)`); else no('The Start menu cannot be read.', 'Restart the laptop, then start this again.');
    await h.ask('watch', { on: true }); let l; for (let i = 0; i < 40 && !(l = await h.ask('list')).items?.length && !l.lines?.length; i++) await sleep(100); const n = l?.lines?.length ?? l?.items?.length ?? 0; if (n) good(`The buttons and fields of the window in front can be read (${n} of them)`); else note('The window in front shows no buttons or fields to read'); await h.ask('watch', { on: false });
    if (!quick) {
      const ask = process.stdin.isTTY && process.stdout.isTTY; console.log(ask ? '  ...        Please move your mouse a little and press Shift once. Listening for 10 seconds.' : '  ...        Listening for 10 seconds.'); const was = (await h.ask('status', { fresh: true })).owner; let gap = 0, unheard = 0;
      for (let i = 0; i < 100; i++) { const x = await h.ask('status', {}, 3000); gap = Math.max(gap, x.gap ?? 0); if (!x.watched) unheard++; await sleep(100); }
      const more = (await h.ask('status')).owner - was; if (unheard) no(`The watcher was not heard for up to ${gap} ms. Jarvis holds still in such moments.`, 'Close heavy programs. If it stays, send this text to the maker of Jarvis.'); else good(`The watcher was heard all the time (longest pause ${gap} ms, up to 800 is fine)`);
      if (more > 0) good('Your own mouse or keyboard was seen'); else if (ask) no('Your mouse was not seen. If you did move it, Jarvis could not stop for you.', 'Start this again and move the mouse. If it stays, do not use screen control and send this text to the maker of Jarvis.'); else note('Nobody moved the mouse, so that was not tested');
    }
    t = performance.now(); process.kill(h.watcherPid, 'SIGKILL'); while (h.watching) await sleep(5); await h.steady(never); good(`When the watcher is ended, a new one is there after ${Math.round(performance.now() - t)} ms`); log.pop();
  } catch (e) { no(plain(e), 'Look in Windows Security, Protection history, whether "jarvis-hands.exe" was blocked, and allow it. Then start this again.'); }
  for (const l of log) note(`During this test: ${l}`); h.close();
  let lines = []; for (const f of [`${LOG}.old`, LOG]) try { lines.push(...fs.readFileSync(path.join(data, 'logs', f), 'utf8').split('\n').filter(Boolean)); } catch { /* none yet */ }
  lines = lines.filter((l) => Date.now() - Date.parse(l.slice(0, 24)) < 7 * 864e5 && !/told to stop/.test(l)); if (!lines.length) good('The log shows no unexpected end of the helper or the watcher in the last 7 days'); else { note(`In the last 7 days the helper or the watcher ended ${lines.length} time${lines.length > 1 ? 's' : ''} unexpectedly and was started again. The newest:`); for (const l of lines.slice(-5)) console.log(`               ${l.slice(0, 16).replace('T', ' ')} UTC  ${l.slice(25)}`); }
}
console.log(bad ? `\n${bad} problem${bad > 1 ? 's' : ''} found.` : `\nEverything that was tested works.${on ? '' : ' Screen control is switched off in Settings.'}`); process.exitCode = bad ? 1 : 0; setTimeout(() => process.exit(), 500).unref();
