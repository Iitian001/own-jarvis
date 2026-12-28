// Versions of Jarvis in the data folder: used by the starter (plain Node, no packages) and by server/improve. Everything here is file work only.
//   <data>/versions/state.json   which version is used, what came before, a note for the owner
//   <data>/versions/3/           a full copy of the source, with a link to the owner's node_modules
//   <data>/versions/3.json       what is different in it, with the hash of every changed file: exactly what the owner said yes to
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { changeable, pieceProblem } from './changeable.mjs';

export function dataFolder(env = process.env) {
  if (env.JARVIS_DATA) return path.resolve(env.JARVIS_DATA);
  if (process.platform === 'win32') return path.join(env.LOCALAPPDATA ?? path.join(os.homedir(), 'AppData', 'Local'), 'Jarvis');
  if (process.platform === 'darwin') return path.join(os.homedir(), 'Library', 'Application Support', 'Jarvis');
  return path.join(env.XDG_DATA_HOME ?? path.join(os.homedir(), '.local', 'share'), 'jarvis');
}
export const sha = (x) => createHash('sha256').update(x).digest('hex');

/* ---------- files ---------- */
/** Only these are ever loaded, built or run. A note the owner drops into the folder changes nothing. */
const CODE = new Set(['server', 'shared', 'web', 'native', 'scripts', 'skills', 'tests', 'package.json', 'package-lock.json', 'tsconfig.json', '.npmrc']);
export const matters = (rel) => CODE.has(rel.split('/')[0]);
const NOT = new Set(['node_modules', 'node_modules.new', 'node_modules.old', '.git', 'data', 'models', 'prototypes', 'dist', 'web/dist', 'native/windows-hands/target', 'native/windows-app/target', 'docs/images']), JUNK = /(^\.(env|DS_Store)|\.(log|sqlite(-\w+)?|swp|tmp|key|pem)$|~$)/i;
/** All files below `root` as path -> absolute path. Links are never followed: they are reported. */
export function filesOf(root, { strict = false, not = [] } = {}) {
  const out = new Map(), links = [];
  const walk = (dir, rel) => { for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const r = rel ? `${rel}/${e.name}` : e.name, abs = path.join(dir, e.name); if (NOT.has(r) || not.includes(abs)) continue;
    if (e.isSymbolicLink()) { links.push(r); continue; } if (e.isDirectory()) { walk(abs, r); continue; } if (!strict && JUNK.test(e.name)) continue; if (e.isFile()) out.set(r, abs); else links.push(r);
  } };
  walk(root, ''); return { files: out, links };
}
/** path -> hash, for the files that matter. */
export function treeOf(root, o = {}) {
  const { files, links } = filesOf(root, o), out = {}; for (const [r, abs] of files) if (matters(r)) out[r] = sha(fs.readFileSync(abs)); return { tree: out, links: links.filter(matters) };
}
/** One hash for a whole download. A version only fits the download it was made from. */
export const baseOf = (tree) => sha(Object.keys(tree).sort().map((k) => `${k}\0${tree[k]}\n`).join(''));

const nap = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
/** On Windows a virus scanner can hold a new file for a moment. */
export function again(f, tries = 12) { for (let i = 0; ; i++) try { return f(); } catch (e) { if (i >= tries || !/^(EPERM|EACCES|EBUSY|ENOTEMPTY)$/.test(e?.code ?? '')) throw e; nap(50 * (i + 1)); } }
/** Whole or not at all: never a half-written file after the power goes. */
export function writeWhole(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 }); const tmp = `${file}.${process.pid}.tmp`, fd = fs.openSync(tmp, 'w', 0o600); try { fs.writeSync(fd, text); fs.fsyncSync(fd); } finally { fs.closeSync(fd); } again(() => fs.renameSync(tmp, file));
}
/** Removes a copy. The link to node_modules goes first, by itself, so nothing can follow it into the owner's packages. */
export function removeCopy(dir) {
  const link = path.join(dir, 'node_modules'), st = fs.lstatSync(link, { throwIfNoEntry: false });
  if (st) { if (!st.isSymbolicLink()) throw new Error(`${link} is not a link, so I leave this folder alone.`); again(() => { try { fs.unlinkSync(link); } catch (e) { if (process.platform !== 'win32' || e.code === 'EBUSY') throw e; fs.rmdirSync(link); } }); }
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
}
/** node_modules of the owner's download, seen from the copy. A "junction" needs no administrator on Windows. */
export function linkModules(dir, home) {
  const link = path.join(dir, 'node_modules'), to = fs.realpathSync(path.join(home, 'node_modules')); if (linked(dir, home)) return;
  if (fs.lstatSync(link, { throwIfNoEntry: false })?.isSymbolicLink()) fs.unlinkSync(link); fs.symlinkSync(to, link, 'junction');
}
export const linked = (dir, home) => { try { return fs.lstatSync(path.join(dir, 'node_modules')).isSymbolicLink() && fs.realpathSync(path.join(dir, 'node_modules')) === fs.realpathSync(path.join(home, 'node_modules')); } catch { return false; } };
/** A full copy of the source: no packages, no git, no data, no keys. */
export function copySource(from, to, home, not = []) { for (const one of copying(from, to, home, not)) one(); }
/** The same, but the program can do other things in between: in one go it took 2 to 5 seconds on the laptop, without voice and without Stop (28 Dec 2026). */
export async function copyCalmly(from, to, home, not = [], signal) { let t = performance.now(); for (const one of copying(from, to, home, not)) { one(); if (performance.now() - t > 10) { await new Promise((ok) => setImmediate(ok)); signal?.throwIfAborted(); t = performance.now(); } } }
function* copying(from, to, home, not) {
  yield () => { if (fs.existsSync(to)) removeCopy(to); fs.mkdirSync(to, { recursive: true, mode: 0o700 }); }; const { files } = filesOf(from, { not });
  for (const [r, abs] of files) yield () => { const t = path.join(to, r), st = fs.statSync(abs); fs.mkdirSync(path.dirname(t), { recursive: true }); fs.copyFileSync(abs, t); fs.utimesSync(t, st.atime, st.mtime); };
  yield () => linkModules(to, home);
}
/** One hash for a built page, so a page that somebody changed is built again. */
export function pageHash(dist) {
  if (!fs.existsSync(path.join(dist, 'index.html'))) return ''; const list = []; const walk = (d, r) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const x = `${r}/${e.name}`; if (e.isDirectory()) walk(path.join(d, e.name), x); else list.push(`${x}\0${sha(fs.readFileSync(path.join(d, e.name)))}`); } }; walk(dist, ''); return sha(list.sort().join('\n'));
}

/* ---------- which version ---------- */
const EMPTY = () => ({ active: 0, history: [], stack: [], trial: null, bad: {}, broken: [], note: null, aside: null, restart: 0 });
export const stateFile = (dir) => path.join(dir, 'state.json');
/** Nothing there or not readable: the original. That is always safe. */
export function readState(dir) {
  try { const s = JSON.parse(again(() => fs.readFileSync(stateFile(dir), 'utf8'), 4)); /* a virus scanner can hold it for a moment: that must not look like "no versions" */ if (!Number.isInteger(s?.active) || s.active < 0) return EMPTY(); return { ...EMPTY(), ...s, history: Array.isArray(s.history) ? s.history : [], stack: Array.isArray(s.stack) ? s.stack : [], bad: s.bad && typeof s.bad === 'object' ? s.bad : {}, broken: Array.isArray(s.broken) ? s.broken : [] }; } catch { return EMPTY(); }
}
export const writeState = (dir, s) => writeWhole(stateFile(dir), JSON.stringify(s, null, 1));
export const manifestFile = (dir, n) => path.join(dir, `${n}.json`);
export function readManifest(dir, n) { try { const m = JSON.parse(fs.readFileSync(manifestFile(dir, n), 'utf8')); return m?.n === n && typeof m.base === 'string' && m.files && typeof m.files === 'object' ? m : undefined; } catch { return undefined; } }
export const numbers = (dir) => { try { return fs.readdirSync(dir).map((f) => /^([1-9]\d{0,6})\.json$/.exec(f)?.[1]).filter(Boolean).map(Number).filter((n) => fs.existsSync(path.join(dir, String(n)))).sort((a, b) => a - b); } catch { return []; } };
const words = (n) => (n ? `version ${n}` : 'the original version');
export const versionName = words;

/** Use another version from the next start on. `stack` holds what "go back" returns to; going back takes from it, so two times back is two versions back. */
export function choose(s, n, { why = '', trial = false, back = false } = {}) {
  s.history = [...s.history, { v: s.active, until: Date.now() }].slice(-50); if (back) { const i = s.stack.lastIndexOf(n); s.stack = i < 0 ? [] : s.stack.slice(0, i); } else s.stack = [...s.stack.filter((v) => v !== n), s.active].slice(-50); s.active = n; s.trial = n && trial ? { v: n, starts: 0 } : null; if (why) s.last = why; return s;
}
/** The version used before this one that still works, or the one that was used at a moment (`at`). 0 = the original. */
export function before(s, dir, at = Infinity) {
  const ok = (v) => v !== s.active && !s.bad[v] && (v === 0 || (!!readManifest(dir, v) && fs.existsSync(path.join(dir, String(v)))));
  // `until` says when a version was put away, so the first one put away after that moment is what ran then.
  if (at !== Infinity) { const h = s.history.find((x) => x.until > at); if (h && ok(h.v)) return h.v; }
  return s.stack.toReversed().find(ok) ?? 0;
}
/** A version that did not work: never offered again, and the one before it comes back. */
export function giveUp(s, dir, why) {
  const n = s.active; s.bad[n] = why; const to = before(s, dir); choose(s, to, { back: true }); s.note = { at: Date.now(), level: 'warn', from: n, to, text: `Version ${n} did not work, so I went back to ${words(to)}. ${why}` }; return to;
}

/**
 * May this version run? It must fit the download, every protected file must be the same byte for byte, and every changed file must be exactly the one the owner said yes to.
 * null = yes. kind 'older' = made for another download (nothing is wrong with it), 'damaged' = must not run.
 */
export function inspect(home, dir, n, homeTree = treeOf(home).tree) {
  const m = readManifest(dir, n), root = path.join(dir, String(n)), bad = (why) => ({ kind: 'damaged', why }); if (!m || !fs.existsSync(root)) return bad('Its files are gone.');
  if (m.base !== baseOf(homeTree)) return { kind: 'older', why: 'Your download of Jarvis is newer than this version.' };
  if (!linked(root, home)) return bad('Its link to the packages is not right.');
  const { tree, links } = treeOf(root, { strict: true }); if (links.length) return bad(`It holds a link: ${links[0]}.`);
  for (const [r, h] of Object.entries(tree)) {
    if (m.files[r]) { if (m.files[r] !== h) return bad(`${r} is not the file you said yes to.`); if (!changeable(r, r in homeTree) && !(r in homeTree)) return bad(`${r} is not a place I may write to.`); if (r in homeTree && !changeable(r, true)) return bad(`${r} is protected and was changed.`); }
    else if (homeTree[r] !== h) return bad(r in homeTree ? `${r} is protected and was changed.` : `${r} does not belong here.`);
  }
  for (const r of [...Object.keys(homeTree), ...Object.keys(m.files)]) if (!tree[r]) return bad(`${r} is missing.`);
  for (const r of Object.keys(m.files)) if (r in homeTree) { const p = pieceProblem(r, fs.readFileSync(path.join(home, r), 'utf8'), fs.readFileSync(path.join(root, r), 'utf8')); if (p) return bad(p); }
  return null;
}

/** Is the page older than its source? The built folder itself does not count. */
export function newest(p) { const s = fs.statSync(p, { throwIfNoEntry: false }); if (!s) return 0; if (!s.isDirectory()) return s.mtimeMs; let m = 0; for (const f of fs.readdirSync(p)) if (f !== 'dist' && f !== 'node_modules') m = Math.max(m, newest(path.join(p, f))); return m; }
export const pageIsOld = (root, dist) => { const built = fs.statSync(path.join(dist, 'index.html'), { throwIfNoEntry: false })?.mtimeMs ?? 0; return Math.max(newest(path.join(root, 'web')), newest(path.join(root, 'shared')), newest(path.join(root, 'package.json'))) > built; };
