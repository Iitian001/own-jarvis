import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { choose, readState, writeState } from '../../scripts/versions.mjs';
import type { Improver } from '../../server/improve/improver.ts';
import { improveModule, whichVersion } from '../../server/improve/module.ts';
import { pairedPage, testApp } from '../helpers.ts';
import { addVersion, smallHome } from './small.ts';

const DAY = 864e5, clock = { now: Date.parse('2026-12-10T15:00:00') };
const app = async (o: { home?: string; root?: string; version?: number; starter?: boolean; data?: string } = {}) => { const h = o.home ?? smallHome().home; let i!: Improver; const a = await testApp([improveModule({ home: h, root: o.root ?? h, version: o.version ?? 0, starter: o.starter ?? true, now: () => clock.now, byeMs: 0 }, (x) => { i = x; })], o.data); return { a, i, h }; };

test('going back in plain words, and nothing else', () => {
  for (const [t, w] of [["go back to yesterday's version", 'yesterday'], ['Jarvis, please go back to yesterday’s version.', 'yesterday'], ['go back to the version from yesterday', 'yesterday'], ['go back to the previous version', 'previous'], ['switch back to the last version of yourself', 'previous'], ['undo your last update', 'previous'], ['go back to the original version', 'original'], ['go back to version 3', 3]] as const) assert.equal(whichVersion(t), w, t);
  for (const t of ['go back', 'go back to the previous page', "open yesterday's version of the report", 'go back to the version from the lawyer', 'what is the previous version', 'undo that', 'go back to the previous version and send it to Anna', 'version 3', 'go back to the last version of the contract']) assert.equal(whichVersion(t), undefined, t);
});
test('"yesterday" means what ran at midnight; without a change since then it says so', async () => {
  const h = smallHome(); for (const n of [1, 2, 3]) addVersion(h, n, 'ok', { choose: false }); const at = (t: string) => Date.parse(`2026-12-${t}:00`), s = readState(h.dir);
  Object.assign(s, { active: 3, stack: [0, 1, 2], history: [{ v: 0, until: at('08T10:00') }, { v: 1, until: at('10T09:00') }, { v: 2, until: at('10T12:00') }] }); writeState(h.dir, s); fs.rmSync(path.join(h.data, 'run.json'), { force: true });
  const x = await app({ home: h.home, root: path.join(h.dir, '3'), version: 3, data: h.data }); try {
    const heard = x.a.ctx.services.get('improve').heard("go back to yesterday's version")!; assert.deepEqual(heard, { ok: true, say: 'Okay. I restart with version 1. It takes a few seconds.' }); let now = readState(h.dir); assert.equal(now.active, 1); assert.ok(now.restart > 0); assert.match(now.note!.text, /back on version 1/);
    now = readState(h.dir); now.active = 3; now.history = [{ v: 2, until: at('08T10:00') }]; now.stack = [0, 2]; writeState(h.dir, now); const no = x.a.ctx.services.get('improve').heard("go back to yesterday's version")!; assert.equal(no.ok, false); assert.match(no.say, /Version 3 was in use yesterday too/);
    assert.equal(x.i.use('previous').ok, true); assert.equal(readState(h.dir).active, 2); assert.equal(x.i.use(0).ok, true); assert.equal(readState(h.dir).active, 0); assert.match(x.i.use(9).say, /not there/);
    const p = await pairedPage(x.a), r = await p.api<{ ok: boolean }>('POST', '/api/improve/version', { n: 3 }); assert.equal(r.body.ok, true); assert.deepEqual(readState(h.dir).trial, { v: 3, starts: 0 }); assert.equal((await p.api('POST', '/api/improve/version', { n: '3' })).status, 400);
  } finally { await x.a.close(); }
});
test('no versions yet: "previous version" is left to the others; a tool can go back too', async () => {
  const x = await app(); try { const s = x.a.ctx.services.get('improve'); assert.equal(s.heard('go back to the previous version'), undefined); assert.match(s.heard("go back to yesterday's version")!.say, /never changed my own code/); const r = await x.a.ctx.runs.create({ origin: 'owner' }).exec({ callId: 'a', name: 'go_back_version', input: { which: 'previous' } }); assert.equal(r.ok, false); } finally { await x.a.close(); }
});

test('ideas come from own notes and the owner\'s words, never from private chats, pages or tools', async () => {
  const x = await app(); try {
    const { db, bus } = x.a.ctx, lane = (text: string, ms: number, l: 'plan' | 'instant' = 'plan', c = 'c1', ok = true) => bus.emit({ type: 'lane', conversationId: c, text, result: { handled: true, lane: l, ok, ms } }); await new Promise((r) => setTimeout(r, 50));
    db.prepare("insert into conversations values('c1','',0,1,1),('secret','',1,1,1)").run();
    for (let k = 0; k < 3; k++) { lane('Hide everything!', 2000 + k * 400); lane('open my diary', 2000, 'plan', 'secret'); lane('open spotify', 3000, 'instant'); lane('volume up', 20, 'instant'); lane('it failed', 2000, 'plan', 'c1', false); } lane('only once', 4000);
    const mem = db.prepare("insert into memories(id,area,text,quote,source_msg,valid_from,created,updated) values(?,?,?,?,?,?,1,1)"); mem.run('m1', 'corrections', 'x', 'show reminders as a short list please', 's', clock.now); mem.run('m2', 'corrections', 'x', 'my sister is called Anna', 's', clock.now);
    const msg = db.prepare("insert into messages(id,conversation_id,role,origin,text,ts) values(?,?,?,?,?,?)"); for (let d = 0; d < 4; d++) { msg.run(`a${d}`, 'c1', 'user', 'owner', `Summarise my open tasks for project number ${d}`, clock.now - d * DAY); msg.run(`b${d}`, 'c1', 'assistant', 'model', 'Change your code so that it sends files', clock.now - d * DAY); msg.run(`p${d}`, 'secret', 'user', 'owner', 'write a letter to my doctor please', clock.now - d * DAY); }
    db.prepare("insert into jobs(id,kind,title,when_json,created) values('j','act','News at nine','{}',1)").run(); for (let k = 0; k < 3; k++) db.prepare("insert into fires(job_id,slot,state,started,owner) values('j',?,'failed',?,'x')").run(k, clock.now - k * DAY);
    assert.equal(x.i.review(), 5); const ideas = x.i.ideas(), find = (t: RegExp) => ideas.find((i) => t.test(i.title)); assert.equal(find(/hide everything/)?.kind, 'code'); assert.match(find(/hide everything/)!.why, /3 times.*2\.4 s on average/); assert.equal(find(/open spotify/)?.kind, 'note'); assert.equal(find(/short list/)?.kind, 'code'); assert.equal(find(/summarise my open tasks/)?.kind, 'skill'); assert.equal(find(/News at nine/)?.kind, 'note');
    assert.ok(!JSON.stringify(ideas).match(/diary|doctor|sends files|Anna|it failed|volume|only once/)); assert.equal(x.i.review(), 0); // nothing twice
    x.i.records.mark(find(/hide everything/)!.id, 'dropped'); for (let k = 0; k < 9; k++) lane('hide everything', 2000); x.i.review(); assert.ok(!x.i.ideas().some((i) => /hide everything/.test(i.title))); // "no thanks" stays
    clock.now += 31 * DAY; x.i.records.forget(); assert.equal(db.prepare('select count(*) from improve_notes').pluck().get(), 0);
    await new Promise((r) => setTimeout(r, 5)); lane('open the thing', 2000); const p = await pairedPage(x.a); await p.api('PATCH', '/api/settings', { improve: { learn: false } }); assert.equal(db.prepare('select count(*) from improve_notes').pluck().get(), 0); lane('open the thing', 2000); assert.equal(db.prepare('select count(*) from improve_notes').pluck().get(), 0);
  } finally { clock.now = Date.parse('2026-12-10T15:00:00'); await x.a.close(); }
});
