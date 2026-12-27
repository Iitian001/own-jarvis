// Gets the newest Jarvis and its packages so that a bad network can never break the Jarvis that is here. Plain Node, no packages.
// Everything that needs the internet comes first and lies beside: the running Jarvis is not touched. Only when all of it has arrived, both change places, without internet.
//   node_modules.new   the packages while they arrive (npm keeps every whole file, so the next try goes on from there)
//   node_modules.old   the packages from before, until the change is done
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { again } from './versions.mjs';
import { netWords, wayEnv } from './way.mjs';

const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return undefined; } }, there = (f) => !!fs.lstatSync(f, { throwIfNoEntry: false }), nap = (ms) => new Promise((r) => setTimeout(r, ms));
/** Trying again at once does not help with these. */
const STOP = /disk is full|no internet|safely|wants a name/;
const beside = (dir) => { const n = `.${path.basename(dir)}-`; return fs.readdirSync(path.dirname(dir)).some((x) => x.startsWith(n) && x.length === n.length + 8); };
const fits = (list, me) => !list?.length || (!list.includes(`!${me}`) && (list.every((x) => x.startsWith('!')) || list.includes(me)));
/** The packages this computer needs, from a package-lock.json. */
const needed = (lock) => Object.entries(lock?.packages ?? {}).filter(([k, v]) => k && !v.link && fits(v.os, process.platform) && fits(v.cpu, process.arch) && !v.libc);
/**
 * The first package that is not there as package-lock.json wants it, or '' when all are complete. npm cannot be asked: when a program for Windows (an "optional" package) does not arrive, npm says that all is well,
 * and when it was ended in the middle it leaves half a package. It writes its own list last, and while it exchanges a package the old one lies beside it as ".name-1a2b3c4d". Both together mean: cut off. A newer folder alone means nothing, any tool may have written there, and a needless download is the last thing a weak line needs.
 */
export function lacking(root, lock = read(path.join(root, 'package-lock.json'))) {
  const file = path.join(root, 'node_modules', '.package-lock.json'), have = read(file)?.packages; if (!lock?.packages) return ''; if (!have) return 'node_modules'; const at = fs.statSync(file).mtimeMs;
  for (const [k, v] of needed(lock)) { const dir = path.join(root, k), st = fs.statSync(dir, { throwIfNoEntry: false }); if (!st || (st.mtimeMs > at + 1 && beside(dir)) || have[k]?.version !== v.version || read(path.join(dir, 'package.json'))?.version !== v.version) return k.replace(/^.*node_modules\//, ''); } return '';
}
/** The window was closed, or the power went, between the two renames. */
export function heal(root) { const now = path.join(root, 'node_modules'); if (!there(now) && there(`${now}.old`)) again(() => fs.renameSync(`${now}.old`, now)); }

const npm = (args, cwd, env, onLine) => new Promise((done) => {
  const js = process.env.npm_execpath, own = js && /\.[cm]?js$/.test(js), clean = Object.fromEntries(Object.entries({ ...process.env, ...env }).filter(([k]) => !/^npm_config_local_prefix$/i.test(k))); let said = '';
  const p = own ? spawn(process.execPath, [js, ...args], { cwd, env: clean, stdio: ['ignore', 'ignore', 'pipe'], windowsHide: true }) : spawn('npm', args, { cwd, env: clean, stdio: ['ignore', 'ignore', 'pipe'], shell: process.platform === 'win32', windowsHide: true });
  p.stderr.on('data', (d) => { said = (said + d).slice(-8000); }); const t = setInterval(onLine, 5000); p.on('error', (e) => { said += e.message; }); p.on('close', (code) => { clearInterval(t); done({ ok: code === 0, said }); });
});
/** Brings the packages for this package-lock.json and leaves them in node_modules.new. Returns '' or one sentence for the owner. */
export async function bring(root, files, { say = console.log, tries = 4, wait = 2000, idle = 60_000 } = {}) {
  const dir = path.join(root, 'node_modules.new'), lock = JSON.parse(files['package-lock.json']), all = needed(lock).map(([k]) => k); if (!lacking(dir, lock)) return '';
  let best = -1; const count = () => all.filter((k) => fs.existsSync(path.join(dir, k, 'package.json'))).length; say(`Getting the packages (${all.length}). Jarvis stays as it is until all of them are here.`);
  for (let i = 1; ; i++) {
    again(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })); fs.mkdirSync(dir); for (const [f, t] of Object.entries(files)) if (t !== undefined) fs.writeFileSync(path.join(dir, f), t);
    // idle: this long without a single byte counts as broken. A slow download that goes on is never ended.
    const r = await npm(['install', '--no-audit', '--no-fund', '--no-progress', '--prefer-offline', '--fetch-retries=1', '--fetch-retry-mintimeout=1000', '--fetch-retry-maxtimeout=5000', `--fetch-timeout=${idle}`, '--loglevel=error'], dir, wayEnv(), () => { const n = count(); if (n > best) { best = n; say(`  ${n} of ${all.length}`); } });
    const miss = r.ok ? lacking(dir, lock) : ''; if (r.ok && !miss) return ''; const net = r.ok ? `"${miss}" did not arrive.` : netWords(r.said); if (!net) return `npm could not install them: ${r.said.split('\n').map((l) => l.replace(/^npm (?:error|ERR!)\s*/, '').trim()).filter(Boolean).slice(0, 2).join(' ').slice(0, 200) || 'it did not say why.'}`;
    if (i >= tries || STOP.test(net)) return net; say(`The connection broke off. I go on in a moment (try ${i + 1} of ${tries}).`); await nap(wait * i);
  }
}
/** The new packages take the place of the old ones: two renames, no internet. The function it returns puts the old ones back. */
export function swap(root) {
  const now = path.join(root, 'node_modules'), old = `${now}.old`, next = path.join(root, 'node_modules.new', 'node_modules'); fs.rmSync(old, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  const had = there(now); if (had) again(() => fs.renameSync(now, old)); try { again(() => fs.renameSync(next, now)); } catch (e) { if (had) again(() => fs.renameSync(old, now)); throw e; }
  return () => { fs.renameSync(now, next); if (had) fs.renameSync(old, now); };
}
/** What is no longer needed. Never a reason to fail: the next update removes it. */
export const tidy = (root) => { for (const x of ['old', 'new']) try { fs.rmSync(path.join(root, `node_modules.${x}`), { recursive: true, force: true, maxRetries: 3, retryDelay: 200 }); } catch { /* next time */ } };
const own = (root) => Object.fromEntries(['package.json', 'package-lock.json', '.npmrc'].map((f) => [f, fs.existsSync(path.join(root, f)) ? fs.readFileSync(path.join(root, f), 'utf8') : undefined]));
/** Completes the packages of the code that is here. Returns '' or one sentence. */
export async function complete(root, o = {}) { heal(root); if (!lacking(root)) return ''; const no = await bring(root, own(root), o); if (no) return no; await o.close?.(); swap(root); tidy(root); return ''; }

/**
 * The newest Jarvis. Returns { changed, no }: `no` is one sentence for the owner, and then nothing was changed.
 * close() is called when everything has arrived, just before the files change.
 */
export async function renew(root, { close = () => {}, say = console.log, tries = 3, wait = 2000, idle = 60_000, show = (d) => process.stderr.write(d) } = {}) {
  const git = (...a) => { const r = spawnSync('git', a, { cwd: root, encoding: 'utf8', windowsHide: true, maxBuffer: 1 << 26 }); return { ok: r.status === 0, out: r.stdout ?? '', err: `${r.stderr ?? ''}${r.error?.message ?? ''}` }; }, one = (...a) => git(...a).out.trim();
  heal(root); if (!git('--version').ok) return { changed: false, no: 'The program "git" is missing. Get it from https://git-scm.com' };
  const branch = one('rev-parse', '--abbrev-ref', 'HEAD'), from = one('config', `branch.${branch}.remote`), what = one('config', `branch.${branch}.merge`); if (!from || !what) return { changed: false, no: 'This folder does not know where new versions come from. Run "git checkout main", then try again.' };
  say('Looking for a newer Jarvis.'); // only this branch, and it ends itself when nothing comes any more
  for (let i = 1; ; i++) {
    const r = await new Promise((done) => { let said = ''; const p = spawn('git', ['-c', 'http.lowSpeedLimit=100', '-c', `http.lowSpeedTime=${Math.ceil(idle / 1000)}`, 'fetch', '--no-tags', '--progress', from, what], { cwd: root, env: { ...process.env, ...wayEnv() }, stdio: ['inherit', 'inherit', 'pipe'] }); p.stderr.on('data', (d) => { said = (said + d).slice(-8000); show(d); }); p.on('error', (e) => { said += e.message; }); p.on('close', (c) => done({ ok: c === 0, said })); });
    if (r.ok) break; const why = netWords(r.said), stop = !why || i >= tries || STOP.test(why); if (stop) return { changed: false, no: why ?? 'GitHub did not give me the new version. The message above says why.' }; say(`The connection broke off. I try again in a moment (${i + 1} of ${tries}).`); await nap(wait * i);
  }
  const to = one('rev-parse', 'FETCH_HEAD'), newer = !git('merge-base', '--is-ancestor', to, 'HEAD').ok, text = (f) => { const r = git('show', `${newer ? to : 'HEAD'}:${f}`); return r.ok ? r.out : undefined; };
  if (newer && !git('merge-base', '--is-ancestor', 'HEAD', to).ok) return { changed: false, no: 'This folder holds changes of its own, so I did not put the new version on top.' };
  const files = { 'package.json': text('package.json'), 'package-lock.json': text('package-lock.json'), '.npmrc': text('.npmrc') }, need = !!lacking(root, JSON.parse(files['package-lock.json']));
  if (!newer && !need) { say('You already have the newest Jarvis.'); return { changed: false, no: '' }; }
  if (need) { const no = await bring(root, files, { say, wait, idle }); if (no) return { changed: false, no }; }
  await close(); let back; try { back = need ? swap(root) : undefined; } catch (e) { return { changed: false, no: `Another program still uses the files of Jarvis (${e.code ?? e.message}). Close your editor and other windows of Jarvis, then try again.` }; }
  if (newer) { git('checkout', '--', 'package-lock.json'); /* an older "npm install" can have rewritten this one file, and then git refuses. It is made by the computer, never by the owner. */ const r = git('merge', '--ff-only', to); if (!r.ok) { back?.(); console.error(r.err.trim()); return { changed: false, no: 'Git could not put the new files in place. The message above says why.' }; } }
  return { changed: true, no: '' };
}
