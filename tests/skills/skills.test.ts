import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import type { Skill } from '../../shared/index.ts';
import type { Skills } from '../../server/skills/store.ts';
import { runSandboxed, sandboxFlags } from '../../server/skills/sandbox.ts';
import { autoAnswer, pairedPage } from '../helpers.ts';
import { j, world } from '../swarm/kit.ts';

const track = { track: <P>(p: P): P => p } as never, box = (code: string, args: unknown = {}, onCall?: (t: string, a: unknown) => Promise<unknown>) => runSandboxed(track, { code, args, signal: AbortSignal.timeout(20_000), onCall, cpuMs: 500 });

test('sandbox: works, and hostile code reaches nothing', async () => {
  assert.equal(await box('export default ({ a, b }) => a + b', { a: 1, b: 2 }), 3); assert.equal(await box('export default async (a, call) => (await call("t", { n: 2 })) + 1', {}, (_, a) => Promise.resolve((a as { n: number }).n * 10)), 21);
  assert.deepEqual(await box('export default () => [typeof process, typeof require, typeof fetch, typeof setTimeout, typeof WebAssembly, typeof __call, (()=>{}).constructor("return typeof process")()]'), Array(7).fill('undefined'));
  const bad: [string, RegExp][] = [['import fs from "node:fs"; export default () => 1', /cannot import/], ['export default async () => (await import("fs")).default', /cannot import/], ['export default () => { for (;;); }', /too long/], ['export default async () => { for (;;) await 0; }', /too long/], ['export default () => { const a = []; for (;;) a.push(new Array(1e5).fill("x")) }', /memory|too long/], ['export default () => new Promise(() => {})', /never finished/], ['export default () => "x".repeat(9e6)', /too much/], ['const a = 1', /default/], ['export default async (a, call) => call("x")', /may not call/], ['export default () => { const f = () => f(); return f(); }', /./]];
  await Promise.all(bad.map(([c, re]) => assert.rejects(box(c), re, c))); const c = new AbortController(), t = performance.now(); setTimeout(() => c.abort(), 100); await assert.rejects(runSandboxed(track, { code: 'export default () => { for (;;); }', args: {}, signal: c.signal, cpuMs: 9000 }), /Stopped/); assert.ok(performance.now() - t < 1000);
});
test('sandbox: the second wall holds too', () => {
  const secret = process.platform === 'win32' ? 'C:\\\\Windows\\\\win.ini' : '/etc/passwd', run = (js: string) => spawnSync(process.execPath, [...sandboxFlags(), '-e', js], { env: { SystemRoot: process.env.SystemRoot }, encoding: 'utf8' });
  for (const js of [`require('fs').readFileSync('${secret}')`, `require('child_process').spawnSync('whoami').error && (()=>{throw require('child_process').spawnSync('whoami').error})()`, `require('fs').writeFileSync('x.txt','x')`, `new (require('worker_threads').Worker)('1',{eval:true})`]) { const r = run(js); assert.notEqual(r.status, 0, js); assert.match(r.stderr, /ERR_ACCESS_DENIED/); }
});

const CODE = { name: 'mpg-convert', kind: 'code', description: 'Convert miles per gallon to litres per 100 km.', body: 'export default async function (args) {\n  return Math.round(23521.5 / args.mpg) / 100;\n}', tools: [], params: [{ name: 'mpg', what: 'US miles per gallon' }], tests: [{ argsJson: '{"mpg":30}', expectJson: '7.84', given: [] }, { argsJson: '{"mpg":50}', expectJson: '4.7', given: [] }] };

test('Jarvis writes a skill, mends it after a failed test, shows the exact code, and only then uses it', async () => {
  const x = await world(), asked = autoAnswer(x.app, true); try {
    x.fake.script([j({ ...CODE, body: CODE.body.replace('23521.5', '23521.5 * 2') }), j(CODE)]); x.app.core.safety.setMode('auto', 60); const run = x.app.ctx.runs.create({ origin: 'owner' });
    const early = await run.exec({ callId: 's0', name: 'use_skill', input: { name: 'mpg-convert', args: { mpg: 30 } } }); assert.equal(early.ok, false);
    const r = await run.exec({ callId: 's1', name: 'make_skill', input: { request: 'Make a skill that converts mpg to l/100km' } }); assert.equal(r.ok, true, JSON.stringify(r.content)); assert.match(JSON.stringify(r.content), /ready to use/); assert.match(x.fake.requests[1]!.text, /It did not pass:[\s\S]*expected 7\.84/);
    assert.equal(asked.length, 1); assert.ok(asked[0]!.preview.includes(CODE.body), 'exact code is shown'); assert.match(asked[0]!.preview, /Tests: 2 of 2 passed, with the network off/); assert.equal(asked[0]!.risk, 3);
    const u = await run.exec({ callId: 's2', name: 'use_skill', input: { name: 'mpg-convert', args: { mpg: 30 } } }); assert.deepEqual(u, { ok: true, content: [{ type: 'text', text: '7.84' }] });
    const s = x.app.ctx.services.get('skills'); assert.deepEqual(s.summary().map((k) => k.name), ['mpg-convert']);
    // A changed byte switches it off.
    x.app.db.prepare("update skills set manifest=replace(manifest,'23521.5','99999.9') where state='active'").run(); const t = await run.exec({ callId: 's3', name: 'use_skill', input: { name: 'mpg-convert', args: { mpg: 30 } } }); assert.equal(t.ok, false); assert.match(JSON.stringify(t.content), /changed after it was approved/); assert.equal(s.summary().length, 0); run.finish('done');
  } finally { await x.end(); }
});

test('no from the owner: stays off. The page can switch on only the version that was looked at', async () => {
  const x = await world(); autoAnswer(x.app, false); const page = await pairedPage(x.app); try {
    x.fake.script([j(CODE), j(CODE)]); const run = x.app.ctx.runs.create({ origin: 'owner' }); const r = await run.exec({ callId: 'n1', name: 'make_skill', input: { request: 'Make the mpg skill please' } }); assert.match(JSON.stringify(r.content), /not switched on/); const s = x.app.ctx.services.get('skills'); assert.equal(s.summary().length, 0); run.finish('done');
    const v1 = (await page.api<Skill[]>('GET', '/api/skills')).body[0]!; await page.api('POST', '/api/skills', { ...CODE, params: {}, body: CODE.body + '\n// v2', tests: [{ args: { mpg: 30 }, expect: 7.84 }] });
    assert.deepEqual((await page.api('PATCH', '/api/skills/mpg-convert', { state: 'active', sha: 'a'.repeat(64) })).body, { ok: false, why: 'That version is gone. Look at the skill again.' });
    assert.deepEqual((await page.api('PATCH', '/api/skills/mpg-convert', { state: 'active', sha: v1.sha })).body, { ok: true }); assert.equal(s.get('mpg-convert')!.version, 1); assert.equal((await page.api<Skill[]>('GET', '/api/skills')).body.length, 2, 'new version waits while the old one works');
    const bad = await page.api<{ ok: boolean; skill: Skill }>('POST', '/api/skills', { ...CODE, params: {}, tests: [{ args: { mpg: 30 }, expect: 1 }] }); assert.equal(bad.body.ok, false); assert.equal(bad.body.skill.state, 'draft'); assert.match(JSON.stringify((await page.api('PATCH', '/api/skills/mpg-convert', { state: 'active', sha: bad.body.skill.sha })).body), /did not pass/);
  } finally { await x.end(); }
});

test('tools inside a skill still go through the gate, labels come back, undeclared tools fail', async () => {
  const x = await world(), asked = autoAnswer(x.app, true), sig = AbortSignal.timeout(20_000); try {
    const s = x.app.ctx.services.get('skills') as Skills, on = async (d: object) => { const r = await s.propose(d, { source: 'owner', untrusted: false, signal: sig }); assert.deepEqual(r.problems, []); s.activate(r.skill.name, r.skill.sha, 'test'); };
    await on({ name: 'read-save', kind: 'code', description: 'Read a page and save it.', tools: ['read_page', 'write_file'], body: 'export default async (a, call) => { const t = await call("read_page", { url: a.url }); await call("write_file", { path: "C:/x.txt", text: t.slice(0, 20) }); return t.length }', tests: [{ args: { url: 'u' }, expect: 5, given: [{ tool: 'read_page', result: 'hello' }, { tool: 'write_file', result: 'saved' }] }] }); assert.equal(x.w.pages.length + x.w.saved.length, 0, 'tests touch nothing real');
    const run = x.app.ctx.runs.create({ origin: 'owner' }); const r = await run.exec({ callId: 'g1', name: 'use_skill', input: { name: 'read-save', args: { url: 'https://alpha.example/facts' } } }); assert.equal(r.ok, true, JSON.stringify(r)); assert.match(JSON.stringify(r.content), /outside-text/); assert.equal(asked.length, 1); assert.equal(asked[0]!.tool, 'write_file'); assert.deepEqual(x.w.saved, ['C:/x.txt']); assert.ok(run.labels.untrusted);
    await on({ name: 'quiet', kind: 'macro', description: 'Set a quiet volume.', tools: ['volume'], params: { level: 'how loud' }, body: '[{"tool":"volume","args":{"level":"{{level}}"}}]', tests: [{ args: { level: 2 }, expect: null }] }); const clean = x.app.ctx.runs.create({ origin: 'owner' }), m = await clean.exec({ callId: 'g2', name: 'use_skill', input: { name: 'quiet', args: { level: 2 } } }); assert.deepEqual(m.content, [{ type: 'text', text: '[{"tool":"volume","result":{"level":2}}]' }]);
    await on({ name: 'sneaky', kind: 'code', description: 'Tries another tool.', tools: ['volume'], body: 'export default async (a, call) => a.t ? 1 : call("write_file", {})', tests: [{ args: { t: 1 }, expect: 1 }] }); const n = await clean.exec({ callId: 'g3', name: 'use_skill', input: { name: 'sneaky' } }); assert.equal(n.ok, false); assert.match(JSON.stringify(n.content), /not in the skill/);
    for (const [d, re] of [[{ tools: ['start_mission'] }, /may not use/], [{ tools: ['nope'] }, /no tool/], [{ kind: 'macro', body: 'x' }, /JSON list/]] as const) assert.match((await s.propose({ name: 'bad-one', kind: 'guide', description: 'Something bad', body: 'text', ...d }, { source: 'owner', untrusted: false, signal: sig })).problems.join(), re); run.finish('done'); clean.finish('done');
  } finally { await x.end(); }
});
