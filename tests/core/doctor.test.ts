import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { LOG } from '../../server/screen/hands.ts';
import { plain } from '../../scripts/plain.mjs';
import { tempDir, testApp } from '../helpers.ts';

const doctor = (dir: string) => { const r = spawnSync(process.execPath, [path.resolve(import.meta.dirname, '../../scripts/doctor.mjs'), '--quick'], { encoding: 'utf8', timeout: 90_000, env: { ...process.env, JARVIS_DATA: dir } }); return { out: r.stdout + r.stderr, code: r.status }; };
test('npm run doctor: plain words about this laptop, problems with what to do, nothing private', async () => {
  const app = await testApp([]), dir = app.dir; app.db.prepare("insert into providers(id,label,kind,state,created) values('p','My secret account','openai','untested',0)").run(); await app.stop();
  try {
    fs.writeFileSync(path.join(dir, 'logs', LOG), `${new Date().toISOString()} watcher ended after 3 s: another program ended it (code 1). Antivirus or Task Manager can do that [code 1]\n`);
    const { out, code } = doctor(dir); assert.match(out, /works +The database is whole/, out); assert.match(out, /PROBLEM +No AI account has answered yet\.\n +What to do: /); assert.equal(code, 1); assert.match(out, /1 problem found/, out);
    assert.match(out, /Node 24 is recommended|works +Node 24/); assert.match(out, /voice files are not on this computer yet/); assert.match(out, /does not download/); assert.match(out, /does not open the microphone/); assert.match(out, /speech engine program loads/); assert.match(out, /No provider Test has been run yet/); assert.match(out, /never asks for a key/);
    if (process.platform !== 'win32') assert.match(out, /WebView2 and the microphone privacy setting are checked on Windows/);
    for (const x of [dir, os.homedir(), 'My secret account', ...(os.userInfo().username.length > 4 ? [os.userInfo().username] : [])]) assert.ok(!out.includes(x), `it tells ${x}`);
    if (process.platform === 'win32') { assert.match(out, /works +The screen helper and the watcher .* started in \d+ ms/); assert.match(out, /works +When the watcher is ended, a new one is there/); assert.match(out, /ended 1 time unexpectedly[^]*Antivirus/); } else assert.match(out, /works on Windows only/);
  } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});
test('npm run doctor: damaged database, and a computer where Jarvis never ran', () => {
  const dir = tempDir(); try { assert.match(doctor(path.join(dir, 'none')).out, /has not been started/); assert.ok(!fs.existsSync(path.join(dir, 'none')), 'it makes nothing'); fs.writeFileSync(path.join(dir, 'jarvis.sqlite'), 'rubbish'.repeat(1000)); assert.match(doctor(dir).out, /PROBLEM +The database is damaged/); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
test('npm run doctor: last provider Test is reported without names or keys, and a bad voice checksum is a problem', async () => {
  const app = await testApp([]), dir = app.dir; app.db.prepare("insert into providers(id,label,kind,state,created) values('p','My secret account','openai','ready',0)").run();
  try { app.db.prepare("alter table providers add column extra text not null default '{}'").run(); } catch { /* already there */ }
  app.db.prepare("update providers set extra=? where id='p'").run(JSON.stringify({ lastTest: { at: Date.parse('2026-12-25T10:00:00Z'), ok: true, tools: true, vision: false, message: 'fake-smart works for talking. It cannot see pictures.' } })); await app.stop();
  const models = path.join(dir, 'models', 'browser'); fs.mkdirSync(models, { recursive: true }); fs.writeFileSync(path.join(models, 'hey_jarvis.onnx'), 'nope');
  try {
    const { out, code } = doctor(dir); assert.match(out, /Last provider Test 2026-12-25 10:00 UTC: talking passed, tools passed, pictures failed/); assert.match(out, /PROBLEM +A voice file/); assert.equal(code, 1);
    for (const x of [dir, 'My secret account', 'fake-smart', 'test-key']) assert.ok(!out.includes(x), `it tells ${x}`);
  } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});
test('npm run doctor: error texts lose every folder, also with spaces, short names or other capitals', () => {
  const home = 'C:\\Users\\Asha Rao', p = (t: string) => plain(new Error(t), home, 'Asha Rao');
  for (const t of ['The module \\\\?\\C:\\Users\\Asha Rao\\jarvis\\x.node was not found', "EPERM: operation not permitted, open 'c:\\users\\asha rao\\my things\\a.db'", 'spawn C:\\Users\\ASHARA~1\\Asha Rao\\jarvis-hands.exe EPERM', 'spawn D:\\Private work of Asha\\hands.exe UNKNOWN', 'Asha Rao may not do this', 'no such file: /home/asha/my things/x']) assert.ok(!/asha|rao|private|things/i.test(p(t)), p(t));
  assert.match(p("EPERM: operation not permitted, open 'c:\\x\\a.db'"), /^EPERM: operation not permitted, open \(a file\)$/); assert.equal(p('Close it and/or see https://nodejs.org/en'), 'Close it and/or see https://nodejs.org/en');
});
