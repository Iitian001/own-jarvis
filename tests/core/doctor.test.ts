import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { LOG } from '../../server/screen/hands.ts';
import { tempDir, testApp } from '../helpers.ts';

const doctor = (dir: string) => { const r = spawnSync(process.execPath, [path.resolve(import.meta.dirname, '../../scripts/doctor.mjs'), '--quick'], { encoding: 'utf8', timeout: 90_000, env: { ...process.env, JARVIS_DATA: dir } }); return { out: r.stdout + r.stderr, code: r.status }; };
test('npm run doctor: plain words about this laptop, problems with what to do, nothing private', async () => {
  const app = await testApp([]), dir = app.dir; app.db.prepare("insert into providers(id,label,kind,state,created) values('p','My secret account','openai','untested',0)").run(); await app.stop();
  try {
    fs.writeFileSync(path.join(dir, 'logs', LOG), `${new Date().toISOString()} watcher ended after 3 s: another program ended it (code 1). Antivirus or Task Manager can do that [code 1]\n`);
    const { out, code } = doctor(dir); assert.match(out, /works +The database is whole/, out); assert.match(out, /PROBLEM +No AI account has answered yet\.\n +What to do: /); assert.equal(code, 1); assert.match(out, /1 problem found/, out);
    for (const x of [dir, os.homedir(), 'My secret account', ...(os.userInfo().username.length > 4 ? [os.userInfo().username] : [])]) assert.ok(!out.includes(x), `it tells ${x}`);
    if (process.platform === 'win32') { assert.match(out, /works +The screen helper and the watcher .* started in \d+ ms/); assert.match(out, /works +When the watcher is ended, a new one is there/); assert.match(out, /ended 1 time unexpectedly[^]*Antivirus/); } else assert.match(out, /works on Windows only/);
  } finally { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); }
});
test('npm run doctor: damaged database, and a computer where Jarvis never ran', () => {
  const dir = tempDir(); try { assert.match(doctor(path.join(dir, 'none')).out, /has not been started/); assert.ok(!fs.existsSync(path.join(dir, 'none')), 'it makes nothing'); fs.writeFileSync(path.join(dir, 'jarvis.sqlite'), 'rubbish'.repeat(1000)); assert.match(doctor(dir).out, /PROBLEM +The database is damaged/); } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
