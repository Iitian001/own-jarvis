// "npm run doctor": says in plain words what works on this laptop and what does not. It only looks: it opens no page, moves nothing and types nothing.
// Nothing private is printed: no names, no folders, no window titles, no accounts. So the owner can copy the answer and send it to someone.
//   npm run doctor -- --quick     without the 10 seconds of listening and without asking to move the mouse
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { plain } from './plain.mjs';
import { dataFolder } from './versions.mjs';
import { reach, systemProxy } from './way.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), win = process.platform === 'win32', quick = process.argv.includes('--quick'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let bad = 0; const good = (t) => console.log(`  works      ${t}`), no = (t, fix) => { bad++; console.log(`  PROBLEM    ${t}${fix ? `\n             What to do: ${fix}` : ''}`); }, note = (t) => console.log(`  note       ${t}`), head = (t) => console.log(`\n${t}`);
const reg = (key, name) => { const r = spawnSync('reg', ['query', key, '/v', name], { encoding: 'utf8', windowsHide: true, timeout: 5000 }), m = /REG_DWORD\s+0x([0-9a-f]+)|REG_SZ\s+(\S+)/i.exec(r.stdout ?? ''); return m ? (m[1] ? parseInt(m[1], 16) : Number(m[2])) : undefined; };

console.log('Jarvis doctor. This takes about half a minute. It changes nothing.');
head('This computer');
note(`${os.version()} (${os.release()}), ${os.cpus().length} processor cores, ${Math.round(os.totalmem() / 2 ** 30)} GB memory, ${Math.round(os.freemem() / 2 ** 30)} GB free`);
const [major, minor] = process.versions.node.split('.').map(Number); if (major > 22 || (major === 22 && minor >= 13)) good(`Node ${process.versions.node}`); else no(`Node ${process.versions.node} is too old.`, 'Get version 22.13 or newer from https://nodejs.org');
if (major < 24) note(`Node ${process.versions.node} works. Node 24 is recommended.`);
if (!fs.existsSync(path.join(root, 'node_modules', 'tsx'))) { no('The packages are not installed.', 'Connect to the internet and run "npm run app", then this again.'); process.exit(1); }
let Database; try { Database = (await import('better-sqlite3')).default; new Database(':memory:').close(); good('The packages are installed and the database program loads'); } catch (e) { no(`The database program does not load: ${plain(e)}`, 'Run "npm run app" with a working internet connection.'); }
const { register } = await import('tsx/esm/api'); register();
const look = await import('../server/core/look.ts');

head('Jarvis itself');
const data = dataFolder(), db = path.join(data, 'jarvis.sqlite'), sql = (q) => { let d; try { d = new Database(db, { readonly: true, timeout: 3000 }); return d.prepare(q).all(); } catch { return undefined; } finally { d?.close(); } }; let on = true;
if (!fs.existsSync(db)) note('Jarvis has not been started on this computer yet, or it keeps its data somewhere else.');
else {
  try { const t = path.join(data, `.doctor-${process.pid}`); fs.writeFileSync(t, 'x'); fs.rmSync(t); good('The data folder can be written to'); } catch { no('The data folder cannot be written to.', 'Check that the disk is not full, and that "Controlled folder access" in Windows Security does not block Node.'); }
  const whole = sql('pragma quick_check(1)'); if (whole && Object.values(whole[0] ?? {})[0] === 'ok') good('The database is whole'); else no('The database is damaged or cannot be read.', 'Start Jarvis: it puts back the newest good copy by itself.');
  try { const f = await fs.promises.statfs(data), gb = (f.bavail * f.bsize) / 2 ** 30; if (gb < 2) no(`Only ${gb.toFixed(1)} GB of disk space is left.`, 'Make some room.'); else good(`${Math.round(gb)} GB of disk space is free`); } catch { /* not told */ }
  const ai = sql('select state, enabled, extra from providers') ?? sql('select state, enabled from providers'), ready = ai?.filter((x) => x.enabled && x.state === 'ready').length ?? 0; if (ready) good(`${ready} AI account${ready > 1 ? 's' : ''} answered the last time`); else no('No AI account has answered yet.', 'Open Settings, Accounts, and connect one or press Test.');
  const tests = (ai ?? []).filter((x) => x.enabled).map((x) => look.readLastTest(x.extra)).filter(Boolean).sort((a, b) => b.at - a.at), last = tests[0];
  if (!last) note('No provider Test has been run yet. Open Settings, Accounts, and press Test. That uses the connected plan or key. Doctor does not run it, and never asks for a key.');
  else { const when = new Date(last.at).toISOString().slice(0, 16).replace('T', ' '), bits = [last.ok ? 'talking passed' : 'talking failed', last.tools === true ? 'tools passed' : last.tools === false ? 'tools failed' : '', last.vision === true ? 'pictures passed' : last.vision === false ? 'pictures failed' : ''].filter(Boolean); if (last.ok) good(`Last provider Test ${when} UTC: ${bits.join(', ')}`); else no(`Last provider Test ${when} UTC: ${bits.join(', ')}.`, 'Open Settings, Accounts, and press Test. Doctor does not ask for a key.'); }
  try { const s = JSON.parse(sql("select value from settings where section='screen'")?.[0]?.value ?? '{}'); if (s.enabled === false) { on = false; note('Screen control is switched off in Settings. The tests below still run.'); } } catch { /* the normal settings */ }
}
try { const r = JSON.parse(fs.readFileSync(path.join(data, 'run.json'), 'utf8')); await fetch(`http://127.0.0.1:${r.port}/`, { signal: AbortSignal.timeout(3000) }); good('Jarvis is running right now'); } catch { note('Jarvis is not running right now'); }
if (win) { const at = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean), have = [['Edge', 'Microsoft/Edge/Application/msedge.exe'], ['Chrome', 'Google/Chrome/Application/chrome.exe']].filter(([, f]) => at.some((d) => fs.existsSync(path.join(d, f)))).map(([n]) => n); if (have.length) good(`Browser found: ${have.join(' and ')}`); else no('Neither Edge nor Chrome was found.', 'Install one of them for the web versions of apps.'); }

head('Internet');
{
  const proxy = systemProxy(); if (proxy) note('This network uses a proxy, and Jarvis uses it too (the one Windows has under Settings, Network, Proxy). Only mail does not go through it.');
  if (win && reg('HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings', 'AutoConfigURL')) note('Windows gets its proxy from a script here. Jarvis cannot read such a script. If ChatGPT cannot be reached below, use another network.');
  const all = await Promise.all([['ChatGPT', 'https://api.openai.com/v1/models'], ['GitHub, for updates', 'https://github.com'], ['The packages, for updates', 'https://registry.npmjs.org/tsx']].map(async ([name, url]) => [name, await reach(url, proxy)]));
  if (all.every(([, why]) => why) && new Set(all.map(([, why]) => why)).size === 1) no('Nothing on the internet can be reached.', all[0][1]); else for (const [name, why] of all) if (why) no(`${name}: cannot be reached.`, why); else good(`${name}: can be reached`);
}

head('Start');
if (win) {
  const w = look.webview2Look(); if (!w.skip && w.ok) good(`WebView2 ${w.version} is on this computer`); else if (!w.skip) no('WebView2 is missing. The Jarvis window needs it.', 'Get WebView2 from Microsoft (choose Evergreen Bootstrapper), then start this again.');
  const m = look.micLook(); if (!m.skip && m.allowed) good(m.hint); else if (!m.skip) no('Windows is blocking the microphone.', m.hint);
} else note('WebView2 and the microphone privacy setting are checked on Windows. Doctor does not open the microphone.');

head('Voice');
await voice();

head('Screen control');
if (!win) note('Screen control works on Windows only, so it was not tested.');
else await screen();

async function voice() {
  const models = path.resolve(process.env.JARVIS_MODELS ?? path.join(dataFolder(), 'models'));
  try {
    const v = await look.voiceFilesLook(models);
    if (!v.any) note('The voice files are not on this computer yet. Doctor does not download them. Press the microphone in Jarvis to get them.');
    else if (v.bad) no('A voice file is missing, the wrong size, or does not match its checksum.', 'Press the microphone in Jarvis to get the files again. Doctor does not download them.');
    else if (v.lightOk) good(`The light voice files are present and the checksums match (${v.light.reduce((n, x) => n + x.hashed, 0)} files)`);
    else note('Some light voice files are not here yet. Doctor does not download them.');
    for (const x of v.optional) { if (x.state === 'ok') good(`Optional voice files "${x.id}" are present and the checksums match`); else if (x.state === 'bad' || x.state === 'partial') no(`Optional voice files "${x.id}" do not match their checksums.`, 'Get them again from Settings, Voice. Doctor does not download them.'); }
    try { (await import('node:module')).createRequire(path.join(root, 'package.json'))('sherpa-onnx-node'); good('The speech engine program loads'); } catch (e) { no(`The speech engine program does not load: ${plain(e)}`, 'Run "npm run app" with a working internet connection.'); }
    if (v.lightOk) {
      const { EngineHost } = await import('../server/voice/engine-host.ts');
      const h = new EngineHost('moonshine-tiny', 'piper-cori', (id) => path.join(models, id));
      try { const t = Date.now(); await h.load(); good(`The light speech engines loaded in ${Date.now() - t} ms`); }
      catch (e) { no(`The speech engines did not load: ${plain(e)}`, 'Press the microphone in Jarvis, or run "npm run app" with a working internet connection.'); }
      finally { h.close(); }
    } else note('The speech engines were not loaded, because the light voice files are not here. Doctor does not download them.');
  } catch (e) { no(`Voice files could not be checked: ${plain(e)}`); }
  note('Doctor does not open the microphone.');
}

async function screen() {
  const { Hands, LOG } = await import('../server/screen/hands.ts'), log = [], h = new Hands({ bin: process.env.JARVIS_HANDS ?? path.join(root, 'native', 'bin'), log: (l) => log.push(l) });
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
    await h.steady(never); t = performance.now(); process.kill(h.watcherPid, 'SIGKILL'); while (h.watching) await sleep(5); await h.steady(never); good(`When the watcher is ended, a new one is there after ${Math.round(performance.now() - t)} ms`); log.pop();
  } catch (e) { no(plain(e), 'Look in Windows Security, Protection history, whether "jarvis-hands.exe" was blocked, and allow it. Then start this again.'); }
  for (const l of log) note(`During this test: ${l}`); h.close();
  let lines = []; for (const f of [`${LOG}.old`, LOG]) try { lines.push(...fs.readFileSync(path.join(data, 'logs', f), 'utf8').split('\n').filter(Boolean)); } catch { /* none yet */ }
  lines = lines.filter((l) => Date.now() - Date.parse(l.slice(0, 24)) < 7 * 864e5 && !/told to stop/.test(l)); if (!lines.length) good('The log shows no unexpected end of the helper or the watcher in the last 7 days'); else { note(`In the last 7 days the helper or the watcher ended ${lines.length} time${lines.length > 1 ? 's' : ''} unexpectedly and was started again. The newest:`); for (const l of lines.slice(-5)) console.log(`               ${l.slice(0, 16).replace('T', ' ')} UTC  ${l.slice(25)}`); }
}
console.log(bad ? `\n${bad} problem${bad > 1 ? 's' : ''} found.` : `\nEverything that was tested works.${on ? '' : ' Screen control is switched off in Settings.'}`); process.exitCode = bad ? 1 : 0; setTimeout(() => process.exit(), 500).unref();
