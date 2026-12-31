/** TESTS ONLY. Every test process gets a home of its own in the temporary folder, so nothing a test does lands in the owner's real Pictures, Documents,
 *  Downloads or data folder. And a guard: a write into the real home is refused, said loudly, and the test run ends red.
 *  Loaded by tests/helpers.ts, and by "npm test" for every test file (scripts/test.mjs), also for one that never loads the helpers.
 *  What it cannot see: other programs (Paint, PowerShell, the screen helper). For those the pretend home is the protection: with JARVIS_PLAIN_FOLDERS Jarvis takes "Pictures" and the others from this home and does not ask Windows (server/tools/os/os.ts). */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire, syncBuiltinESMExports } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const win = process.platform === 'win32', low = (s) => (win || process.platform === 'darwin' ? s.toLowerCase() : s);
/** The real functions, from before the guard stood in front of them. */
const F = { ...fs }, P = { ...fs.promises };
/** The real place of a path, links followed, also when its end does not exist yet. */
const place = (p) => { let at = path.resolve(p); const rest = []; for (;;) { try { return low(path.join(F.realpathSync.native(at), ...rest)); } catch { const up = path.dirname(at); if (up === at) return low(path.resolve(p)); rest.unshift(path.basename(at)); at = up; } } };
const inside = (p, dir) => p === dir || p.startsWith(dir.endsWith(path.sep) ? dir : dir + path.sep);
const FOLDERS = ['Desktop', 'Documents', 'Downloads', 'Music', 'Pictures', 'Videos'];

/** Windows keeps Pictures, Documents and the others where the owner put them, also on another drive or in OneDrive. */
function shellFolders(env) {
  if (!win) return [];
  try {
    const out = spawnSync('reg', ['query', 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\User Shell Folders'], { encoding: 'utf8', windowsHide: true, timeout: 10_000 }).stdout ?? '';
    return [...out.matchAll(/^\s+(Desktop|Personal|My Pictures|My Music|My Video|\{374DE290-123F-4565-9164-39C4925E467B\})\s+REG_(?:EXPAND_)?SZ\s+(.+?)\s*$/gim)].map((m) => m[2].replace(/%([^%]+)%/g, (_, v) => env[v] ?? '')).filter((p) => path.isAbsolute(p));
  } catch { return []; }
}
/** Everything that belongs to the owner: the home, OneDrive, the folders Windows names, and where programs keep their data. Found once per run and handed on, because a test process already has the pretend home in its environment. */
function findReal(env = process.env) {
  let user = ''; try { user = os.userInfo().homedir; } catch { /* no entry for this user */ }
  const shell = shellFolders(env), all = [user, env.USERPROFILE, env.HOME, env.OneDrive, env.OneDriveConsumer, env.OneDriveCommercial, env.APPDATA, env.LOCALAPPDATA, env.XDG_DATA_HOME, env.XDG_CONFIG_HOME, ...shell].filter(Boolean).map((p) => path.resolve(p));
  const home = user || env.USERPROFILE || env.HOME || os.homedir(), drive = (p) => path.parse(p).root === p;
  return { home, roots: [...new Set(all)].filter((p) => !drive(p)), shell, tmp: os.tmpdir(), APPDATA: env.APPDATA ?? '', LOCALAPPDATA: env.LOCALAPPDATA ?? '' };
}
const G = Symbol.for('jarvis.tests.home'), root = path.resolve(import.meta.dirname, '..');
const state = (globalThis[G] ??= { real: process.env.JARVIS_TEST_REAL ? JSON.parse(process.env.JARVIS_TEST_REAL) : findReal(), home: '', problems: [] });
/** The owner's real places, as they were before the pretend home. Tests look at this; they never write there. */
export const real = state.real;
// The variable can be left behind in a shell with the values of another day, or made up. It may name more places, never fewer: the home the system itself names for this user is always one of them.
{ let user = ''; try { user = path.resolve(os.userInfo().homedir); } catch { /* no entry for this user */ } if (user && path.parse(user).root !== user && !real.roots.includes(user)) real.roots.push(user); }
process.env.JARVIS_TEST_REAL ??= JSON.stringify(real);
/** No test fetches a model by itself; one that is there already is used. */
process.env.JARVIS_DOWNLOADS ??= 'off';
/** What went wrong in this process: a write into the real home, a database used after it was closed. Not empty = the run ends red. */
export const problems = state.problems;
const said = (text) => { try { F.writeSync(2, `\n[tests/home.mjs] ${text}\n`); } catch { /* no place to say it */ } const f = process.env.JARVIS_TEST_PROBLEMS; if (f) try { F.appendFileSync(f, `${text.replaceAll('\n', '\n    ')}\n`); } catch { /* the run folder is gone */ } };
/** Remember it, say it at once, and end this process red even when all its tests pass. */
export function problem(text) { if (problems.includes(text)) return; problems.push(text); said(text); }

let mine, allowed;
/** Which real place a write to this path would change, or nothing. The temporary folder and this copy of the code are fine, also when they lie inside the home (on Windows both usually do). */
export function owners(p) {
  const at = place(p); mine ??= real.roots.map(place); allowed ??= [...new Set([os.tmpdir(), real.tmp, root])].map(place).filter((d) => !mine.some((r) => inside(r, d))); // a folder that holds the home is not free as a whole
  if (allowed.some((d) => inside(at, d))) return undefined; const i = mine.findIndex((d) => inside(at, d)); return i < 0 ? undefined : real.roots[i];
}
const asPath = (x) => (typeof x === 'string' ? x : x instanceof URL ? (x.protocol === 'file:' ? fileUrl(x) : undefined) : Buffer.isBuffer(x) ? x.toString() : undefined), fileUrl = (u) => { try { return decodeURIComponent(win ? u.pathname.replace(/^\/(?=[A-Za-z]:)/, '') : u.pathname); } catch { return undefined; } };
const writes = (flags) => (typeof flags === 'number' ? (flags & (fs.constants.O_WRONLY | fs.constants.O_RDWR | fs.constants.O_CREAT | fs.constants.O_TRUNC | fs.constants.O_APPEND)) !== 0 : typeof flags === 'string' && /[wa+]/.test(flags));
function check(what, x) {
  const p = asPath(x); if (p === undefined) return; const whose = owners(p); if (!whose) return;
  const text = `A test tried to change the owner's real folders: ${what} "${path.resolve(p)}" (inside ${whose}). It was refused. Tests write only in their own temporary folders.`;
  problem(`${text}\n${(new Error().stack ?? '').split('\n').slice(5, 10).join('\n')}`); throw Object.assign(new Error(text), { code: 'EREALHOME' });
}
/** [name, which arguments are places that get changed]. open: only when it is opened for writing. */
const CHANGES = [['writeFile', 0], ['appendFile', 0], ['mkdir', 0], ['mkdtemp', 0], ['rm', 0], ['rmdir', 0], ['unlink', 0], ['truncate', 0], ['utimes', 0], ['lutimes', 0], ['chmod', 0], ['lchmod', 0], ['chown', 0], ['lchown', 0], ['rename', 0, 1], ['copyFile', 1], ['cp', 1], ['symlink', 1], ['link', 1], ['open', 0], ['createWriteStream', 0]];
function stand(obj, name, at, wrap) {
  const was = obj[name]; if (typeof was !== 'function') return;
  const now = function (...a) { if (name !== 'open' && name !== 'openSync' ? true : writes(a[1])) for (const i of at) { const e = wrap(() => check(name, a[i])); if (e) return e; } return was.apply(this, a); };
  Object.defineProperties(now, Object.getOwnPropertyDescriptors(was)); obj[name] = now;
}
function guard() {
  for (const [name, ...at] of CHANGES) {
    stand(fs, name, at, (f) => { f(); }); stand(fs, `${name}Sync`, at, (f) => { f(); });
    stand(fs.promises, name, at, (f) => { try { f(); } catch (e) { return Promise.reject(e); } });
  }
  syncBuiltinESMExports();
}

/** After a database is closed nothing may use it. On the laptop a helper that ended late did, and the test program crashed at its very end.
 *  Here every such use is seen, also one that the code around it catches, and the test run ends red. */
function watchDatabases() {
  let Database; try { Database = createRequire(import.meta.url)('better-sqlite3'); } catch { return; } // not installed here: nothing to watch
  const closed = new WeakSet(), late = (what) => problem(`A database was used after it was closed (${what}). When Jarvis has stopped, nothing may reach for its memory any more.\n${(new Error().stack ?? '').split('\n').slice(3, 11).join('\n')}`);
  const D = Database.prototype, close = D.close; D.close = function (...a) { closed.add(this); return close.apply(this, a); };
  for (const name of ['prepare', 'exec', 'pragma', 'transaction', 'backup', 'serialize']) { const was = D[name]; if (typeof was === 'function') D[name] = function (...a) { if (closed.has(this)) late(name); return was.apply(this, a); }; }
  // Statements that were made while it was open.
  const probe = new Database(':memory:'), S = Object.getPrototypeOf(probe.prepare('select 1')); close.call(probe);
  for (const name of ['run', 'get', 'all', 'iterate']) { const was = S[name]; if (typeof was === 'function') S[name] = function (...a) { if (closed.has(this.database)) late(`a statement, ${name}`); return was.apply(this, a); }; }
}

/** Makes the pretend home of this process and puts the guard in place. Once per process; the runner that only starts the test files gets neither. */
export function activate() {
  if (state.home) return state.home;
  const home = (state.home = F.realpathSync.native(F.mkdtempSync(path.join(os.tmpdir(), 'jarvis-test-home-')))), e = process.env, at = (...d) => { const p = path.join(home, ...d); F.mkdirSync(p, { recursive: true }); return p; };
  for (const f of FOLDERS) at(f);
  // Browsers of the test tool live in the real home. Reading them there is fine.
  if (!e.PLAYWRIGHT_BROWSERS_PATH) { const d = win ? path.join(real.LOCALAPPDATA || path.join(real.home, 'AppData', 'Local'), 'ms-playwright') : process.platform === 'darwin' ? path.join(real.home, 'Library', 'Caches', 'ms-playwright') : path.join(e.XDG_CACHE_HOME ?? path.join(real.home, '.cache'), 'ms-playwright'); if (F.existsSync(d)) e.PLAYWRIGHT_BROWSERS_PATH = d; }
  // Other programs a test starts keep what they only read in the real home: git its settings, wine its Windows.
  const keep = (k, ...d) => { if (!e[k]) { const p = path.join(real.home, ...d); if (F.existsSync(p)) e[k] = p; } }; keep('GIT_CONFIG_GLOBAL', '.gitconfig'); if (!win) e.WINEPREFIX ||= path.join(real.home, '.wine');
  Object.assign(e, { JARVIS_PLAIN_FOLDERS: '1', HOME: home, XDG_DATA_HOME: at('.local', 'share') });
  // The names Windows uses. Elsewhere they stay away: wine hands them on to the Windows programs it runs.
  if (win) Object.assign(e, { USERPROFILE: home, APPDATA: at('AppData', 'Roaming'), LOCALAPPDATA: at('AppData', 'Local'), HOMEDRIVE: home.slice(0, 2), HOMEPATH: home.slice(2) });
  for (const k of ['OneDrive', 'OneDriveConsumer', 'OneDriveCommercial']) delete e[k];
  e.JARVIS_KEYSTORE ??= 'file'; // never the real key store of Windows
  guard(); watchDatabases();
  process.on('exit', (code) => {
    if (problems.length) { said(`${problems.length === 1 ? 'One thing' : `${problems.length} things`} went wrong in this test process (see above), so it ends red.`); if (!code) process.exitCode = 1; }
    try { F.rmSync(home, { recursive: true, force: true }); } catch { /* Windows still holds a file: it stays in the temporary folder */ }
  });
  return home;
}
/** "node --test" starts one process per file; the one that only starts them needs no home. scripts/test.mjs only looks things up here. */
const looksOnly = process.execArgv.includes('--test') || globalThis[Symbol.for('jarvis.tests.look')] === true;
/** The pretend home of this process: Desktop, Documents, Downloads, Music, Pictures and Videos are in it. */
export const home = looksOnly ? '' : activate();

/** The surroundings of the owner, for the screen helper in a test on the real laptop: in a pretend home Windows lists no Word, Excel or PowerPoint, and nothing could be opened (28 Dec 2026). Jarvis itself stays in the pretend home. */
export const ownerEnv = () => (win ? { ...process.env, USERPROFILE: real.home, HOMEDRIVE: real.home.slice(0, 2), HOMEPATH: real.home.slice(2), APPDATA: real.APPDATA, LOCALAPPDATA: real.LOCALAPPDATA } : process.env);

/** The places Jarvis makes by itself in the real home. "npm test" lists them before and after a run: what the guard cannot see (another program wrote it) shows up here. */
export function ownPlaces() {
  const dirs = new Set(); const pick = (name, i) => [real.shell[i], ...[real.home, ...real.roots.filter((r) => /onedrive/i.test(path.basename(r)))].map((h) => path.join(h, name))].filter(Boolean);
  for (const d of pick('Pictures', 2)) { dirs.add(path.join(d, 'Jarvis')); dirs.add(path.join(d, 'Jarvis Posters')); } for (const d of pick('Videos', 4)) dirs.add(path.join(d, 'Jarvis')); for (const d of pick('Documents', 1)) dirs.add(path.join(d, 'Jarvis'));
  return [...dirs];
}
/** One line per file in those places: name, size and time. */
export function listing() {
  const out = new Map(); const walk = (d, deep) => { let l; try { l = F.readdirSync(d, { withFileTypes: true }); } catch { return; } for (const x of l) { const p = path.join(d, x.name); if (x.isDirectory()) { if (deep < 3) walk(p, deep + 1); continue; } try { const s = F.statSync(p); out.set(p, `${s.size} ${Math.round(s.mtimeMs)}`); } catch { /* gone again */ } } };
  for (const d of ownPlaces()) walk(d, 0); return out;
}
