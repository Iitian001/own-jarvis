import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { inspect, linkModules, readState } from '../../scripts/versions.mjs';
import type { Improver } from '../../server/improve/improver.ts';
import { improveModule } from '../../server/improve/module.ts';
import { autoAnswer, tempDir, testApp } from '../helpers.ts';
import { checkout, GOOD, GRAM, IDEA } from './lab.ts';
import { wait } from './small.ts';
import { stubBrain } from './stub.ts';

/** Copying many small files takes long on Windows. */
const SLOW = process.platform === 'win32' ? 300_000 : 60_000;
const apps: { stop(): Promise<void> }[] = []; after(async () => { for (const a of apps) await a.stop(); });
const home = checkout(), started = async (dir: string, version = 0, root = home, from = home) => { let i!: Improver; const app = await testApp([stubBrain(GOOD), improveModule({ home: from, root, version, starter: true, quietMs: 0, tickMs: 50 }, (x) => { i = x; })], dir); apps.push(app); return { app, i, one: (id: string) => i.status().updates.find((u) => u.id === id)! }; };

/** All versions as they are now. The link to the packages is made anew: Node on Windows can copy what is behind it instead. */
const picture = (from: string, to: string): void => { const links: string[] = []; fs.cpSync(from, to, { recursive: true, mode: fs.constants.COPYFILE_FICLONE, filter: (s) => { if (path.basename(s) !== 'node_modules') return true; links.push(path.relative(from, path.dirname(s))); return false; } }); for (const l of links) linkModules(path.join(to, l), home); };

test('the laptop is switched off at every step: it goes on where it was, asks once more only when there was no yes, and ends the same', async () => {
  const dir = tempDir(), a = await started(dir), seen = new Map<string, string>(); autoAnswer(a.app, true); let id = '';
  const off = a.app.core.bus.on('improve.changed', () => { const u = id ? a.one(id) : a.i.status().updates[0]; if (!u) return; const key = `${u.state}: ${u.doing ?? ''}`; if (seen.has(key) || /Changing/.test(key)) return; const to = tempDir(); seen.set(key, to); fs.writeFileSync(path.join(to, 'jarvis.sqlite'), a.app.db.serialize()); if (fs.existsSync(path.join(dir, 'versions'))) picture(path.join(dir, 'versions'), path.join(to, 'versions')); });
  id = a.i.create(IDEA); await wait(() => ['waiting', 'failed'].includes(a.one(id).state), 'installed', SLOW); assert.equal(a.one(id).state, 'waiting', a.one(id).error); await wait(() => readState(a.i.copies.dir).restart > 0, 'restart'); off(); await a.app.close();
  const steps = [...seen.keys()]; for (const s of ['writing: Making a separate copy', 'checking: Checking the change. Nothing runs yet', 'ready: ', 'testing: Trying the new test on the old and the new code', 'testing: Putting the new version in place']) assert.ok(steps.includes(s), `${s} in ${steps.join(' | ')}`); assert.ok(steps.length >= 9, steps.join(' | '));
  const resume = async ([step, to]: [string, string]) => {
    // The power went in the middle of writing: a half copy has no mark and is made again.
    if (step.startsWith('writing') && fs.existsSync(path.join(to, 'versions'))) for (const f of fs.readdirSync(path.join(to, 'versions'))) if (f.endsWith('.ok')) { fs.rmSync(path.join(to, 'versions', f)); fs.rmSync(path.join(to, 'versions', f.slice(0, -3), GRAM), { force: true }); }
    const v = readState(path.join(to, 'versions')).active, b = await started(to, v, v ? path.join(to, 'versions', String(v)) : home), asked = autoAnswer(b.app, true); if (b.one(id).state === 'ready') b.i.act(id, 'ask');
    try { await wait(() => ['waiting', 'done', 'failed'].includes(b.one(id).state), step, SLOW); assert.equal(b.one(id).state, v ? 'done' : 'waiting', `${step}: ${b.one(id).error}`); if (v) assert.match(b.i.status().note?.text ?? '', /^I now run version 1/); /* stays on the page until "Okay" */ assert.equal(asked.length, /^(writing|checking|ready)/.test(step) ? 1 : 0, step); assert.equal(readState(b.i.copies.dir).active, 1); assert.equal(inspect(home, b.i.copies.dir, 1), null, step); assert.equal(b.i.status().versions.length, 2, step); } finally { await b.app.close(); }
  };
  const all = [...seen]; await Promise.all([0, 1, 2].map(async (n) => { for (let k = n; k < all.length; k += 3) await resume(all[k]!); }));
});
