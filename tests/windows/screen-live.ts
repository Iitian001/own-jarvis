// From the repo root on Windows: node --import tsx tests/windows/screen-live.ts
// The whole screen part for real: server, gate, helper, watcher, fast lane and Jarvis's own Edge or Chrome window. Ends with exit code 1 if anything fails.
// It uses its own practice window, the Calculator and a local test page, answers Jarvis's questions by itself, and sends nothing. Keep your hands off the mouse for about 30 seconds.
// On Linux it runs the practice window part under Wine when JARVIS_WINE names the wine program. That is not a test of Windows.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import type { ModuleContext } from '../../server/core/module.ts';
import { defineModule } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { Hands } from '../../server/screen/hands.ts';
import { screenModule } from '../../server/screen/module.ts';
import { sleep, type Step } from '../../server/screen/types.ts';
import { autoAnswer, testApp } from '../helpers.ts';

const win = process.platform === 'win32', wine = process.env.JARVIS_WINE; if (!win && !wine) { console.error('This needs Windows (or JARVIS_WINE for a partial run on Linux).'); process.exit(1); }
const bin = path.join(import.meta.dirname, '../../native/bin'), exe = path.join(bin, 'testapp.exe'); const start = (a: string[]) => (win ? spawn(exe, a, { stdio: ['pipe', 'pipe', 'ignore'] }) : spawn(wine!, [exe, ...a], { stdio: ['pipe', 'pipe', 'ignore'] }));
let bad = 0, skipped = 0; /** The automatic answer of a check that failed half-way must not answer for the next one. */ let last: { off(): void } | undefined; const answer = (yes: boolean) => { last?.off(); const q = autoAnswer(app, yes); last = q; return q; }; const check = async (name: string, f: () => Promise<string | void>, only = true) => { if (!only) { skipped++; console.log('SKIP', name, '(needs real Windows)'); return; } const t = performance.now(); try { const n = await f(); if (n?.startsWith('SKIP')) { skipped++; console.log('SKIP', name, n.slice(5)); return; } console.log('ok  ', name, `${Math.round(performance.now() - t)} ms`, n ?? ''); } catch (e) { bad++; console.log('FAIL', name, e instanceof Error ? e.message.slice(0, 400) : e); } };

let ctx!: ModuleContext; const app = await testApp([screenModule(win ? { hands: (x) => { ctx = x; return new Hands({ bin, track: (p) => x.safety.track(p) }); } } : { hands: (x) => { ctx = x; return new Hands({ bin, wrap: wine }); } }), defineModule({ id: 'c', register() {} }), fastlane]);
ctx.db.prepare("insert into conversations(id,title,created,updated) values('live','t',0,0)").run(); const c = controlOf(ctx.services)!, fast = ctx.services.get('fastlane');
const say = (text: string) => fast.tryHandle({ text, conversationId: 'live', source: 'typed', signal: new AbortController().signal }); const heard: string[] = []; const mine = start(win ? [] : ['--uia']), owner = start(['poke', 'x']);
mine.stdout!.setEncoding('utf8').on('data', (d: string) => heard.push(...d.split(/\r?\n/).filter(Boolean))); const until = async (ok: () => boolean, what: string, ms = 8000) => { for (const end = Date.now() + ms; !ok(); await sleep(15)) if (Date.now() > end) throw new Error(`${what}; the practice window said: ${heard.slice(-4).join(' | ')}`); };
const look = async () => { const run = ctx.runs.create({ origin: 'owner' }); try { return await c.use(run, 'look', run.signal, (signal) => c.look('desktop', { signal, run })); } finally { run.finish('done'); } };
const did = async (text: string): Promise<{ lane: string; ms: number }> => { const r = await say(text); assert.ok(r.handled && r.ok, `"${text}": ${JSON.stringify(r)}`); return r; };

await check('helper and watcher start', async () => { assert.ok(await c.start(), JSON.stringify(c.status())); assert.equal(c.status().state, 'ready'); });
await check('practice window is read', async () => { await until(() => heard.some((h) => h.startsWith('hwnd')), 'did not open', 20_000); await sleep(400); const run = ctx.runs.create({ origin: 'owner' }); await c.use(run, 'front', run.signal, async (signal) => { const w = heard.find((h) => h.startsWith('hwnd'))!.split(' ')[1]!; await c.act({ do: 'focus', windowId: w }, 'desktop', { run, by: 'owner', ownerText: '', signal }); }); run.finish('done'); const l = await look(); assert.ok(l.controls.some((x) => x.name === 'Send'), l.title + JSON.stringify(l.controls.map((x) => x.name))); return `${l.controls.length} controls`; });
await check('"type ... into Your name" writes it', async () => { const r = await did('type Hello Jarvis into Your name'); await until(() => heard.includes('edit10 Hello Jarvis'), 'text missing'); return `${r.ms} ms inside`; });
await check('"click Send" asks; no = not pressed', async () => { const q = answer(false), r = await say('click Send'); assert.ok(r.handled && !r.ok); assert.equal(q.length, 1); if (win) assert.match(q[0]!.preview, /Hello Jarvis/, 'the question must show what is filled in'); await sleep(200); assert.ok(!heard.includes('send')); });
await check('"click Send" with a yes = pressed exactly once', async () => { const q = answer(true); const r = await did('click Send'); q.off(); await until(() => heard.includes('send'), 'not pressed'); await sleep(200); assert.equal(heard.filter((h) => h === 'send').length, 1); return `${r.ms} ms inside, question included`; });
await check('password field: Jarvis refuses to type', async () => { const r = await say('type hunter2 into Password'); assert.ok(r.handled && !r.ok, JSON.stringify(r)); await sleep(100); assert.ok(!heard.some((h) => h.startsWith('edit11'))); });
await check('"scroll down" reaches the window', async () => { const r = await did('scroll down'); await until(() => heard.some((h) => /^wheel -/.test(h)), 'no wheel'); return `${r.ms} ms inside`; });
await check('owner moves the mouse: pauses, then goes on by itself', async () => {
  const run = ctx.runs.create({ origin: 'owner', ownerText: 'x' }), n = heard.length; let saw = false; const off = ctx.bus.on('screen.status', (e) => { if (e.status.state === 'owner-has-control') saw = true; }); const again = async (signal: AbortSignal) => { for (let i = 0; i < 40; i++) { try { await c.act({ do: 'scroll', dy: 100 } satisfies Step, 'desktop', { run, by: 'owner', ownerText: 'x', signal }); } catch (e) { if (!(e instanceof Error) || !/Replan|OwnerMoved/.test(e.name)) throw e; } await sleep(20, signal); } };
  setTimeout(() => owner.stdin!.write('mouse\n'), 300); await c.use(run, 'scroll', run.signal, again); off(); run.finish('done'); assert.ok(saw, 'never paused'); assert.ok(heard.length > n);
});
await check('Esc twice stops the work', async () => { const run = ctx.runs.create({ origin: 'owner', ownerText: 'x' }); setTimeout(() => owner.stdin!.write('esc\n'), 300); await assert.rejects(c.use(run, 'long', run.signal, (s) => sleep(5000, s))); assert.equal(c.status().state, 'stopped'); assert.ok(run.signal.aborted); await c.start(); });
const calc = async () => { const w = await c.hands.ask('windows') as { windows: { title: string; path?: string; pkg?: string }[] }; return w.windows.find((x) => /^calculator$/i.test(x.title)); }; const OLD = 'SKIP this Windows has only the old Calculator, whose buttons have no names'; let old = false; // what "open calculator" starts here is known only once it is open
if (win) { await did('open calculator').catch(() => {}); for (let i = 0; i < 40 && !(await calc()); i++) await sleep(100); old = /win32calc/i.test((await calc())?.path ?? ''); if (old) await did('close this window').catch(() => {}); }
await check('Calculator: "open calculator and work out 12 plus 30" needs no question', async () => {
  if (old) return OLD; const q = answer(false); try { const r = await did('open calculator and work out 12 plus 30') as { say?: string; ms: number }; const w = await calc(); assert.equal(q.length, 0, `${q.length} questions; Windows says it is ${JSON.stringify(w)}`); assert.match(r.say ?? '', /= 42$/, 'is Windows in English?'); return `${r.ms} ms inside, ${r.say}, ${w?.pkg || w?.path}`; } finally { q.off(); }
}, win);
await check('Calculator: 7 + 8 = pressed one by one without a question, then close', async () => {
  if (old) return OLD; const q = answer(false); try { for (const b of ['Clear', 'Seven', 'Plus', 'Eight', 'Equals']) await did(`click ${b}`); let l = await look(); const shows = () => l.controls.some((x) => /\b15\b/.test(`${x.name} ${x.value ?? ''}`)); for (let i = 0; i < 20 && !shows(); i++) { await sleep(100); l = await look(); } assert.ok(shows(), 'no 15 on the display'); await did('close this window'); assert.equal(q.length, 0); } finally { q.off(); }
}, win);
await check('several unclear buttons of the practice window: one question', async () => {
  const run = ctx.runs.create({ origin: 'owner', ownerText: 'x' }), q = answer(true); try { const w = heard.find((h) => h.startsWith('hwnd'))!.split(' ')[1]!, steps: Step[] = ['Save', 'Load later'].map((name) => ({ do: 'press', at: { name } })), n = heard.length;
    await c.use(run, 'plan', run.signal, async (signal) => { const who = { run, by: 'model' as const, ownerText: 'x', signal }; await c.act({ do: 'focus', windowId: w }, 'desktop', who); const l = await c.look('desktop', { signal, run }), real = steps.map((s) => ({ ...s, at: { ref: l.controls.find((x) => x.name === ((s as { at: { name: string } }).at.name))!.ref } }) as Step); for (const [i, s] of real.entries()) await c.act(s, 'desktop', { ...who, ahead: () => Promise.resolve(real.slice(i + 1)) }); });
    assert.equal(q.length, 1, q.map((a) => a.preview).join('\n---\n')); await until(() => heard.slice(n).some((h) => /^save/i.test(h)), 'Save was not pressed'); return q[0]!.title; } finally { q.off(); run.finish('done'); }
});
await check('volume changes and goes back', async () => { const v = await c.hands.ask('volume'); if (v.err) return 'SKIP this computer has no sound output'; await did('set volume to 20 percent'); assert.equal(Math.round((await c.hands.ask('volume')).level as number), 20); await c.hands.ask('volume', { set: v.level, mute: v.mute }); }, win);
await check("Jarvis's own browser window: opens, harmless click goes, Send asks", async () => {
  const srv = http.createServer((_, r) => { r.setHeader('content-type', 'text/html'); r.end(fs.readFileSync(path.join(import.meta.dirname, '../screen/traps.html'))); }); await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r)); const run = ctx.runs.create({ origin: 'owner', ownerText: 'x' }), q = answer(false);
  try { await c.use(run, 'web', run.signal, async (signal) => { const act = (s: Step) => c.act(s, 'browser', { run, by: 'owner', ownerText: 'x', signal }); await act({ do: 'open', url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}/` }); const l = await c.look('browser', { signal, run }), ref = (n: string) => l.controls.find((x) => x.name === n)!.ref; await act({ do: 'press', at: { ref: ref('Search') } }); assert.equal(q.length, 0); await assert.rejects(act({ do: 'press', at: { ref: ref('Senden') } })); assert.equal(q.length, 1); }); } finally { q.off(); run.finish('done'); srv.close(); srv.closeAllConnections(); }
}, win);
await check('step times', async () => c.timings().map((t) => `${t.command}/${t.lane} ${t.p50} ms`).join(', '));
mine.kill(); owner.kill(); await app.close(); console.log(`\n${bad ? bad + ' FAILED' : 'ALL PASSED'}${skipped ? `, ${skipped} skipped` : ''}${win ? '' : ' (Wine, not Windows)'}`); process.exit(bad ? 1 : 0);
