// "npm start": checks Node, picks the version, builds the page when it changed, runs the server and looks after it.
// On Windows it opens the Jarvis program (scripts/app.mjs), which runs this file again, hidden, with JARVIS_APP=1.
// Always runs from the owner's own download, never from a version Jarvis made. Plain Node, no packages, so it still works when the rest is broken.
//   npm start                    the version in use
//   npm start -- --previous      go back to the version before it (also while Jarvis runs, or when the page is broken)
//   npm start -- --original      go back to the download itself, without Jarvis's own changes
//   npm start -- --browser       without the program: runs in this window and opens a page in the browser
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { heal, lacking } from './packages.mjs';
import { serverWay } from './way.mjs';
import { before, choose, dataFolder, giveUp, inspect, pageHash, pageIsOld, readManifest, readState, treeOf, versionName, writeState } from './versions.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), args = process.argv.slice(2), dev = args.includes('--dev');
/** inApp: the Jarvis program started us and looks after us. app: the owner started us, so the program is what opens. */
const inApp = process.env.JARVIS_APP === '1', app = process.platform === 'win32' && !inApp && !dev && !args.includes('--browser') && process.env.JARVIS_NO_BROWSER !== '1';
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 13)) { console.error(`Jarvis needs Node 22.13 or newer. You have ${process.versions.node}. Get it from https://nodejs.org`); process.exit(1); }
heal(root); const lost = lacking(root), GET = process.platform === 'win32' ? 'npm run app' : 'npm install';
if (lost && !app) { console.error(`The package "${lost}" is not here or not complete. Connect to the internet and run "${GET}".`); if (!fs.existsSync(path.join(root, 'node_modules', 'tsx', 'dist', 'loader.mjs'))) process.exit(1); }

const data = dataFolder(), dir = path.join(data, 'versions'), loader = pathToFileURL(path.join(root, 'node_modules', 'tsx', 'dist', 'loader.mjs')).href;
/** How long a new version is watched: until then any crash brings the old one back. */
const WATCH = 10 * 60_000, START = Number(process.env.JARVIS_START_WAIT_MS) || 90_000, PING = Number(process.env.JARVIS_PING_MS) || 15_000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
/** The choice as it could not be written down: a full or read-only disk must not keep Jarvis from starting. */
let unwritten = null;
const state = () => structuredClone(unwritten ?? readState(dir)), put = (s) => { try { writeState(dir, s); unwritten = null; } catch (e) { if (!unwritten) console.error(`I could not write down which version is used (${e.code ?? e.message}). Is the disk full?`); unwritten = s; } return s; };
const save = (f) => { const s = state(); f(s); return put(s); };

/** Is a Jarvis running with this data folder? */
async function running() {
  try { const r = JSON.parse(fs.readFileSync(path.join(data, 'run.json'), 'utf8')), res = await fetch(`http://127.0.0.1:${r.port}/launch`, { method: 'POST', headers: { 'x-jarvis-launch': r.launchKey }, signal: AbortSignal.timeout(1500) }); return res.ok ? r : null; } catch { return null; }
}
const run = (where, env = {}, stdio = 'inherit') => spawn(process.execPath, ['--import', loader, path.join(where, 'server', 'main.ts')], { cwd: where, stdio, env: { ...process.env, ...serverWay(), ...env } });
let child, stopping = false, opened = false;
for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { stopping = true; if (process.platform !== 'win32') child?.kill(s); if (!child) process.exit(0); }); // on Windows the console already told the child
const open = async () => (app ? (await import('./app.mjs')).open().catch((e) => { console.error(e.message); return 1; }) : (await over(run(root))).code ?? 0);
const over = (p) => new Promise((r) => (p.exitCode !== null || p.signalCode ? r({ code: p.exitCode, signal: p.signalCode }) : p.once('exit', (code, signal) => r({ code, signal }))));
/** Ends one server and what it started. Asks first, so it can put everything away. */
async function end(p) {
  try { if (p.connected) p.send({ type: 'stop' }); } catch { /* gone */ }
  if (await Promise.race([over(p), sleep(12_000)])) return; try { if (process.platform === 'win32') execFileSync('taskkill', ['/PID', String(p.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); else p.kill('SIGKILL'); } catch { /* gone */ } await over(p);
}

// The program closed its end, or is gone: put everything away and leave. So nothing runs on without it.
if (inApp) { const bye = () => { if (stopping) return; stopping = true; if (child) void end(child); else process.exit(0); }; process.stdin.on('end', bye).on('close', bye).on('error', bye).resume(); }

/** Builds the page when it is older than its source. Undefined = fine, else what went wrong. */
function page(where, dist, wanted) {
  if (!(wanted === undefined ? pageIsOld(where, dist) : !wanted || pageHash(dist) !== wanted)) return undefined; if (!fs.existsSync(path.join(where, 'web'))) return undefined;
  console.log('Preparing the page. This takes a few seconds the first time.');
  const r = spawnSync(process.execPath, [path.join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'build', '--config', path.join(where, 'web', 'vite.config.ts'), '--logLevel', 'warn', ...(wanted === undefined ? [] : ['--bypass-lock'])], { cwd: where, stdio: 'inherit', env: { ...process.env, JARVIS_WEB_DIST: dist } });
  return r.status === 0 ? undefined : 'The page could not be prepared.';
}
/** The database as it was before a version ran for the first time. Nothing else has it open now. */
function backup(n) {
  const db = path.join(data, 'jarvis.sqlite'), to = path.join(data, 'backups'), name = `before-version-${n}.sqlite`; if (!fs.existsSync(db) || fs.existsSync(path.join(to, name))) return; fs.mkdirSync(to, { recursive: true, mode: 0o700 });
  for (const x of ['-wal', '']) if (fs.existsSync(db + x)) { const t = path.join(to, `${name}${x}.part`); try { fs.copyFileSync(db + x, t); fs.renameSync(t, path.join(to, name + x)); } finally { fs.rmSync(t, { force: true }); } } // whole or not at all, and the main file last: without it the backup does not count
  for (const old of fs.readdirSync(to).map((f) => Number(/^before-version-(\d+)\.sqlite$/.exec(f)?.[1])).filter(Boolean).sort((a, b) => b - a).slice(3)) for (const x of ['', '-wal']) fs.rmSync(path.join(to, `before-version-${old}.sqlite${x}`), { force: true });
}
/** A real answer: the page and the server's own door, not just an open port. */
async function answers(m) {
  try { const u = `http://127.0.0.1:${m.port}`, a = await fetch(`${u}/`, { signal: AbortSignal.timeout(8000) }), b = await fetch(`${u}/launch`, { method: 'POST', headers: { 'x-jarvis-launch': m.launchKey }, signal: AbortSignal.timeout(8000) }); await a.arrayBuffer(); await b.arrayBuffer(); return a.ok && b.ok; } catch { return false; }
}

/** Runs version `v` until it ends. Returns the exit code, or 'again' when the loop should pick a version anew. */
async function look(v, where, dist, was) {
  const env = { JARVIS_HOME: root, JARVIS_VERSION: String(v), JARVIS_STARTER: String(process.pid), JARVIS_HANDS: process.env.JARVIS_HANDS ?? path.join(root, 'native', 'bin'), ...(v ? { JARVIS_WEB_DIST: dist } : {}) };
  const born = Date.now(), p = (child = run(where, env, [inApp ? 'ignore' : 'inherit', 'inherit', v ? 'pipe' : 'inherit', 'ipc'])); let ready, busy = false, err = '', why = '', asked = false, watch, ping, misses = 0;
  p.stderr?.on('data', (d) => { process.stderr.write(d); err = (err + d).slice(-4000); }); p.on('error', (e) => { why ||= `It could not be started: ${e.message}`; });
  const fail = (text) => { if (why || asked || stopping) return; why = text; void end(p); };
  p.on('message', (m) => { void (async () => {
    if (m?.type === 'busy') { busy = true; save((s) => { if (s.trial?.v === v && s.trial.starts) s.trial.starts--; }); } if (m?.type !== 'ready') return; const broken = Array.isArray(m.broken) ? m.broken : [], known = state().broken, neu = v ? broken.filter((b) => !known.includes(b.part)) : [];
    if (neu.length) return fail(`The part "${neu[0].part}" does not load: ${String(neu[0].why).slice(0, 200)}`);
    if (v && !(await answers(m))) return fail('It started, but its page did not answer.'); ready = m;
    save((s) => { if (!v) s.broken = broken.map((b) => b.part); if (s.trial?.v === v) { s.trial.starts = 0; s.trial.since = Date.now(); } });
    try { p.send({ type: 'go', open: !opened }); } catch { /* gone */ } opened = true;
    if (v && state().trial?.v === v) {
      watch = setTimeout(() => { clearInterval(ping); save((s) => { if (s.trial?.v === v) s.trial = null; }); }, WATCH);
      ping = setInterval(() => { void answers(m).then((ok) => { misses = ok ? 0 : misses + 1; if (misses >= 3) { clearInterval(ping); fail('It stopped answering.'); } }); }, PING);
    }
  })().catch((e) => fail(String(e?.message ?? e))); });
  const slow = v ? setTimeout(() => { if (!ready && !busy) fail('It did not start in time.'); }, START) : undefined;
  // Jarvis, the page or another "npm start -- --previous" wrote a new choice: end this one and start that.
  const poll = setInterval(() => { const r = readState(dir).restart; if (!asked && !why && !busy && r && r !== was) { asked = true; unwritten = null; void end(p); } }, 700); // another moment than when this version was picked, whatever the clock says
  const x = await over(p); child = undefined; for (const t of [slow, watch]) clearTimeout(t); clearInterval(ping); clearInterval(poll);
  if (asked) return 'again'; if (stopping || busy) return x.code ?? 0; if (!why && x.code === 0) return 0;
  if (!v) return x.code ?? 1;
  const s = state(); if (s.active !== v) return 'again'; if (!why && !(s.trial?.v === v || Date.now() - born < 5 * 60_000)) return x.code ?? 1;
  const line = err.split('\n').map((l) => l.trim()).filter((l) => /error|cannot|not |fail/i.test(l) && !/^at /.test(l)).at(-1)?.slice(0, 200);
  why ||= `It ${ready ? 'crashed' : 'did not start'}${line ? `: ${line}` : ready ? ` after ${Math.round((Date.now() - born) / 1000)} seconds.` : '.'}`;
  giveUp(s, dir, why); put(s); console.error(`\n${s.note.text}\n`); return 'again';
}

/** Picks the version, checks every file of it, and falls back one by one. 0 = the download itself, which always may run. */
async function main() {
  const now = dev ? null : await running(), back = args.includes('--original') ? 'original' : args.includes('--previous') ? 'previous' : '';
  if (back && !dev) {
    const s = state(), to = back === 'original' ? 0 : before(s, dir);
    if (to === s.active) console.log(`You already use ${versionName(to)}.`);
    else {
      if (now && !(now.starter && alive(now.starter))) { console.error('Close Jarvis first (Ctrl+C in its window), then run this again.'); return 1; }
      save((x) => { choose(x, to, { why: 'You asked for it.', back: true }); x.note = { at: Date.now(), level: 'info', to, text: `You are back on ${versionName(to)}.` }; if (now) x.restart = Date.now(); }); console.log(`Going back to ${versionName(to)}.`);
      if (now) { for (let i = 0; i < 180; i++) { await sleep(500); const r = await running(); if (r && r.pid !== now.pid) return open(); } console.error('Jarvis did not come back. Close its window and run "npm start".'); return 1; }
    }
  }
  if (now || app) return open(); // when it runs already, this only opens the window or a new page there
  for (;;) {
    let s = state(), v = dev ? 0 : s.active; const was = readState(dir).restart;
    if (v) {
      if (s.trial?.v === v && s.trial.starts >= 2 && !(s.trial.by && s.trial.by !== process.pid && alive(s.trial.by))) { /* a second and third click while the first is still starting says nothing about the version */ giveUp(s, dir, 'It did not finish starting, two times in a row.'); put(s); console.error(s.note.text); continue; }
      let bad; try { bad = inspect(root, dir, v, treeOf(root).tree); } catch (e) { bad = { kind: 'damaged', why: `It could not be read: ${e.message}` }; }
      if (bad?.kind === 'older') { if (s.aside !== v) save((x) => { x.aside = v; x.note = { at: Date.now(), level: 'info', from: v, to: 0, text: `You have a newer download of Jarvis, so it is used now. My own changes (version ${v}) wait on the Improve page: I can put them on top.` }; }); console.log(`Your download is newer than version ${v}, so the download is used.`); v = 0; }
      else if (bad) { giveUp(s, dir, bad.why); put(s); console.error(s.note.text); continue; }
      else if (s.aside) s = save((x) => { x.aside = null; });
    }
    const where = v ? path.join(dir, String(v)) : root, dist = v ? path.join(where, 'web', 'dist') : (process.env.JARVIS_WEB_DIST ?? path.join(root, 'web', 'dist')), wrong = dev ? undefined : page(where, dist, v ? readManifest(dir, v).page ?? '' : undefined);
    if (wrong) { if (!v) { console.error(wrong); return 1; } s = state(); giveUp(s, dir, wrong); put(s); console.error(s.note.text); continue; }
    if (v && s.trial?.v === v) { try { backup(v); } catch (e) { console.error(`The backup did not work: ${e.message}`); s = state(); const to = before(s, dir); choose(s, to, { back: true }); s.note = { at: Date.now(), level: 'warn', from: v, to, text: `I could not make a backup of your data first${e.code === 'ENOSPC' ? ', because the disk is full' : ''}. So I use ${versionName(to)}. Version ${v} waits on the Improve page: make some room and choose it there.` }; put(s); console.error(s.note.text); continue; } save((x) => { if (x.trial?.v === v) { x.trial.starts++; x.trial.by = process.pid; } }); }
    if (stopping) return 0; if (dev) { child = run(root, { JARVIS_DEV: '1', JARVIS_HOME: root }); const x = await over(child); return x.code ?? 0; }
    const r = await look(v, where, dist, was); if (r !== 'again') return r;
  }
}
process.exit(await main());
