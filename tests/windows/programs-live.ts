// From the repo root on Windows: node --import tsx tests/windows/programs-live.ts
// Jarvis works in the programs that come with Windows: Notepad, File Explorer, Settings, Paint, Calculator, Control Panel, Task Manager. The real server, gate, helper, watcher and fast lane.
// Every job is tried twice: by the sentence an owner says ("said"), and by the steps a chat model sends through screen_do ("steps"). No model is asked here; the steps are written in this file.
// It answers Jarvis's questions by itself and counts them, works in files with a name of its own, removes them, and closes what it opened. Keep your hands off the mouse for about three minutes. Ends with exit code 1 if anything fails.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import type { Win } from '../../server/screen/desktop.ts';
import { Hands } from '../../server/screen/hands.ts';
import { lookText, screenModule } from '../../server/screen/module.ts';
import { sleep } from '../../server/screen/types.ts';
import tools from '../../server/tools/module.ts';
import { Places } from '../../server/tools/places.ts';
import { autoAnswer, testApp } from '../helpers.ts';

if (process.platform !== 'win32') { console.error('This needs Windows.'); process.exit(1); }
const bin = path.join(import.meta.dirname, '../../native/bin'); let ctx!: ModuleContext; const app = await testApp([screenModule({ hands: (x) => { ctx = x; return new Hands({ bin, track: (p) => x.safety.track(p) }); } }), tools, fastlane]);
ctx.db.prepare("insert into conversations(id,title,created,updated) values('live','t',0,0)").run(); const c = controlOf(ctx.services)!, fast = ctx.services.get('fastlane'), places = new Places(ctx); await places.learn();
const docs = places.expand('Documents'), id = `jarvis${Date.now().toString(36).slice(-5)}`, dir = path.join(docs, `${id} practice`); fs.mkdirSync(dir, { recursive: true });

type Row = { program: string; job: string; how: 'said' | 'steps'; result: string; ms: number; asked: number }; const rows: Row[] = []; let bad = 0, spent = 0, q = autoAnswer(app, true);
/** One job. The time is what Jarvis itself needed, without the checking afterwards. */
const check = async (program: string, job: string, how: 'said' | 'steps', f: () => Promise<string | void>): Promise<void> => {
  spent = 0; q.length = 0; let result = 'works'; try { const n = await f(); if (n) result = n; } catch (e) { bad++; result = `FAILS: ${(e instanceof Error ? e.message : String(e)).replace(/\s+/g, ' ').slice(0, 700)}`; }
  rows.push({ program, job, how, result, ms: Math.round(spent), asked: q.length }); console.log(result.startsWith('FAILS') ? 'FAIL' : result.startsWith('SKIP') ? 'SKIP' : 'ok  ', `${program}: ${job} (${how}) ${Math.round(spent)} ms, ${q.length} questions`, result === 'works' ? '' : result);
  if (result.startsWith('FAILS')) { for (const a of q) console.log('     asked:', a.title, '/', a.preview.replace(/\s+/g, ' ').slice(0, 300)); console.log((await see().catch((e: unknown) => `cannot look: ${String(e)}`)).split('\n').slice(0, 45).map((l) => `     | ${l}`).join('\n')); }
};
const windows = async (): Promise<{ front?: Win; all: Win[] }> => { const w = await c.desktop.windows(); return { front: w.windows.find((x) => x.hwnd === w.front), all: w.windows }; };
const until = async <T>(what: string, ok: () => Promise<T | undefined | false> | T | undefined | false, ms = 8000): Promise<T> => { for (const end = Date.now() + ms; ; await sleep(80)) { const v = await ok(); if (v) return v; if (Date.now() > end) throw new Error(what); } };
const say = async (text: string): Promise<{ ok: boolean; say: string; handled: boolean }> => { const t = performance.now(), r = await fast.tryHandle({ text, conversationId: 'live', source: 'typed', signal: AbortSignal.timeout(60_000) }); spent += performance.now() - t; return r.handled ? { ok: r.ok, say: r.say ?? '', handled: true } : { ok: false, say: 'not understood without a model', handled: false }; };
const did = async (text: string): Promise<string> => { const r = await say(text); assert.ok(r.ok, `"${text}": ${r.say || 'failed'}`); return r.say; };
/** What a chat model gets back from one of its tools. `words` is what the owner said in that turn. */
const tool = async (name: string, input: unknown, words: string): Promise<string> => { const run = ctx.runs.create({ origin: 'owner', ownerText: words, conversationId: 'live' }), t = performance.now(); try { const r = await run.exec({ callId: crypto.randomUUID(), name, input }); return r.content.map((b) => (b.type === 'text' ? b.text : '')).join('\n'); } finally { spent += performance.now() - t; run.finish('done'); } };
const steps = async (words: string, ...list: Record<string, unknown>[]): Promise<string> => { const r = await tool('screen_do', { steps: list }, words); assert.ok(r.startsWith(`${list.length} of ${list.length} steps done.`), r.slice(0, 500)); return r; };
const look = async (): Promise<string> => tool('screen_look', {}, 'what is on my screen');
async function see(): Promise<string> { const run = ctx.runs.create({ origin: 'owner', ownerText: 'x' }); try { return await c.use(run, 'look', run.signal, async (s) => lookText(await c.look('desktop', { signal: s, run }))); } finally { run.finish('done'); } }
const front = (exe: RegExp, title = /./): Promise<Win> => until(`${exe} ${title} is not in front`, async () => { const w = (await windows()).front; return w && exe.test(w.app) && title.test(w.title) && w; });
const gone = (hwnd: number): Promise<boolean> => until('the window is still there', async () => !(await windows()).all.some((w) => w.hwnd === hwnd));
const none = (): void => assert.equal(q.length, 0, `asked ${q.length} questions: ${q.map((a) => a.title).join('; ')}`);
const PAD = /^notepad\.exe$/i, DIR = /^explorer\.exe$/i, SET = /^(applicationframehost|systemsettings)\.exe$/i;

console.log(os.version(), os.release(), os.arch(), process.arch); const first = new Set<number>();
await check('Jarvis', 'helper and watcher start', 'said', async () => { assert.ok(await c.start(), JSON.stringify(c.status())); await c.programs(20_000); for (const w of (await windows()).all) first.add(w.hwnd); console.log('open before:', (await windows()).all.map((w) => `${w.app} "${w.title}"`).join(', ')); });

/* ---------- Notepad ---------- */
await check('Notepad', 'open and write', 'said', async () => { await did('open notepad and type Milk and bread'); none(); await front(PAD); assert.match(await see(), /Milk and bread/); });
await check('Notepad', 'save under a name in Documents, file on disk', 'said', async () => { const s = await did(`save it as ${id} one in documents`); none(); assert.match(fs.readFileSync(await until('no file', () => [`${id} one.txt`, `${id} one`].map((n) => path.join(docs, n)).find((p) => fs.existsSync(p))), 'utf8'), /Milk and bread/); return s; });
await check('Notepad', 'write more, save again', 'said', async () => { await did('type , eggs'); await did('save it'); none(); await until('not in the file', () => /eggs/.test(fs.readFileSync(path.join(docs, `${id} one.txt`), 'utf8'))); });
await check('Notepad', 'close, then open the file again by its name', 'said', async () => { const w = await front(PAD); await did('close notepad'); await gone(w.hwnd); await did(`open ${id} one`); none(); await front(PAD, new RegExp(id)); assert.match(await see(), /eggs/); await did('close this window'); });
await check('Notepad', 'open and write', 'steps', async () => { const r = await steps('write a shopping list in notepad and save it', { do: 'app', name: 'Notepad' }, { do: 'type', text: 'Rice and dal' }); none(); assert.match(r, /Rice and dal/); });
await check('Notepad', 'save under a full path, file on disk', 'steps', async () => { const r = await steps('write a shopping list in notepad and save it', { do: 'keys', chord: 'ctrl+s' }); assert.match(r, /Save As/i, 'the answer does not show the window for saving'); await steps('write a shopping list in notepad and save it', { do: 'type', name: 'File name:', text: path.join(dir, 'two.txt') }, { do: 'press', name: 'Save' }); none(); await until('no file', () => fs.existsSync(path.join(dir, 'two.txt'))); assert.match(fs.readFileSync(path.join(dir, 'two.txt'), 'utf8'), /Rice and dal/); });
await check('Notepad', 'an existing file is never replaced without a question', 'said', async () => { const r = await say(`save it as ${id} one in documents`); assert.ok(!r.ok && /already/.test(r.say), r.say); assert.match(fs.readFileSync(path.join(docs, `${id} one.txt`), 'utf8'), /Milk/); await steps('no', { do: 'keys', chord: 'esc' }); await sleep(400); if (/^window: (confirm )?save as/i.test(await see())) await steps('no', { do: 'keys', chord: 'esc' }); await front(PAD, /two/); });
await check('Notepad', 'close and open the file again', 'steps', async () => { const w = await front(PAD); await steps('close it and open it again', { do: 'window', what: 'close' }); await gone(w.hwnd); await tool('open_file', { path: path.join(dir, 'two.txt') }, 'open it again'); await front(PAD, /two/); assert.match(await look(), /Rice and dal/); await did('close this window'); });
await check('Notepad', 'closing with unsaved text says so; "Don\'t save" is asked first', 'said', async () => {
  await did('open notepad and type this may go'); const w = await front(PAD), r = await say('close notepad'); if (r.ok) { await gone(w.hwnd); return 'closes; this Notepad keeps unsaved text by itself'; } assert.match(r.say, /still open/); q.length = 0; const names = /button "(Don.t save)"/i.exec(await see())?.[1]; assert.ok(names, 'no such button'); await steps('close it and throw it away', { do: 'press', name: names }); assert.equal(q.length, 1); await gone(w.hwnd);
});

/* ---------- File Explorer ---------- */
await check('File Explorer', 'open Documents', 'said', async () => { await did('open my documents folder'); none(); await front(DIR, /documents/i); await until('empty list', async () => new RegExp(`${id} practice`).test(await see()) && true, 6000); });
await check('File Explorer', 'make a folder here and rename it', 'said', async () => { await did(`make a new folder called ${id} bills`); await until('no folder', () => fs.existsSync(path.join(docs, `${id} bills`)), 4000); await did(`rename it to ${id} old bills`); await until('not renamed', () => fs.existsSync(path.join(docs, `${id} old bills`)), 4000); none(); });
await check('File Explorer', 'open a folder by its name', 'said', async () => { await sleep(300); await did(`open the ${id} practice folder`); none(); await front(DIR, /practice/); await until('empty list', async () => /two/.test(await see()) && true, 6000); });
await check('File Explorer', 'make a folder here and rename it', 'steps', async () => { await steps('make a folder for my letters', { do: 'keys', chord: 'ctrl+shift+n' }, { do: 'type', text: 'Letters' }, { do: 'keys', chord: 'enter' }); await until('no folder', () => fs.existsSync(path.join(dir, 'Letters')), 4000); const r = await steps('rename it', { do: 'keys', chord: 'f2' }, { do: 'type', text: 'Old letters' }, { do: 'keys', chord: 'enter' }); await until('not renamed', () => fs.existsSync(path.join(dir, 'Old letters')), 4000); none(); assert.match(r, /Old letters/); });
await check('File Explorer', 'open a folder, then close it', 'steps', async () => { await steps('open the folder with the letters', { do: 'press', name: 'Old letters', count: 2 }); await front(DIR, /Old letters/); const n = q.length, w = await front(DIR); await steps('close it', { do: 'window', what: 'close' }); await gone(w.hwnd); return `works, ${n} question for the double click`; });
await check('Files', 'make a folder and rename it, no window needed', 'said', async () => { await did(`make a folder called ${id} tax in documents`); assert.ok(fs.existsSync(path.join(docs, `${id} tax`))); await sleep(300); await did(`rename the ${id} tax folder to ${id} tax 2026`); assert.ok(fs.existsSync(path.join(docs, `${id} tax 2026`))); none(); });
for (let i = 0; i < 4; i++) { const w = (await windows()).all.find((w) => DIR.test(w.app) && !first.has(w.hwnd) && w.class === 'CabinetWClass'); if (!w) break; await steps('close the folders', { do: 'window', what: 'close', windowId: String(w.hwnd) }).catch(() => {}); await sleep(300); }

/* ---------- Settings ---------- */
const page = async (text: RegExp): Promise<string> => { await front(SET, /settings/i); const l = await until(`the page does not show ${text}`, async () => { const s = await see(); return text.test(s) && s; }, 8000); const n = l.split('\n').filter((x) => x.startsWith('[')).length; return `works, ${n} things read`; };
await check('Settings', 'open the display page and read it', 'said', async () => { await did('open display settings'); none(); return page(/scale|resolution|brightness/i); });
await check('Settings', 'open the storage page', 'said', async () => { await did('storage settings kholo'); return page(/storage/i); });
await check('Settings', 'open "about this pc" and read the Windows version', 'said', async () => { await did('open about this pc'); return page(/windows 11|windows server|processor|device name/i); });
await check('Settings', 'open a page and read it', 'steps', async () => { const r = await steps('which apps are installed', { do: 'open', url: 'ms-settings:appsfeatures' }); none(); assert.match(r, /settings/i); return page(/installed apps|apps & features|app list/i); });
await check('Settings', 'go to another page inside the window', 'steps', async () => { await steps('show me the time settings', { do: 'press', name: 'Time & language' }); none(); return page(/language & region|date & time/i); });
await check('Settings', 'close', 'said', async () => { const w = await front(SET); await did('close settings'); await gone(w.hwnd); });

/* ---------- Paint ---------- */
const canvas = async (): Promise<{ x: number; y: number }> => { const w = await front(/^mspaint\.exe$/i), [x, y, cx, cy] = w.rect as unknown as number[]; return { x: x! + Math.round(cx! * 0.3), y: y! + Math.round(cy! * 0.5) }; };
await check('Paint', 'open', 'said', async () => { await did('open paint'); none(); await front(/^mspaint\.exe$/i); await until('nothing to read', async () => /pencil|brush/i.test(await see()) && true, 8000); });
await check('Paint', 'draw two lines', 'steps', async () => { const p = await canvas(); await steps('draw a cross in paint', { do: 'drag', from: { x: p.x, y: p.y }, to: { x: p.x + 90, y: p.y + 60 } }, { do: 'drag', from: { x: p.x + 90, y: p.y }, to: { x: p.x, y: p.y + 60 } }); none(); });
await check('Paint', 'save the picture, file on disk', 'said', async () => { await did(`save it as ${id} cross in pictures`); none(); const f = await until('no file', () => { const d = places.expand('Pictures'), n = fs.readdirSync(d).find((n) => n.startsWith(`${id} cross`)); return n && path.join(d, n); }); const size = fs.statSync(f).size; return `works, ${path.extname(f)}, ${size} bytes`; });
await check('Paint', 'close', 'said', async () => { const w = await front(/^mspaint\.exe$/i); await did('close paint'); await gone(w.hwnd); });

/* ---------- windows ---------- */
const rect = async (exe: RegExp): Promise<number[]> => { await sleep(350); const w = (await windows()).all.find((w) => exe.test(w.app) && !first.has(w.hwnd) && w.title); assert.ok(w, 'not open'); return w.rect as unknown as number[]; }; const CALC = /^(calculatorapp|applicationframehost|win32calc|calc)\.exe$/i; let wide = 0;
await check('Windows', 'two programs side by side', 'said', async () => { await did('open notepad'); await did('open calculator'); await front(CALC); await did('put notepad and calculator side by side'); none(); const a = await rect(PAD), b = await rect(CALC); wide = a[2]!; assert.ok(a[0]! < 30 && b[0]! > a[0]! + 100, `${a} / ${b}`); return `works, ${a} and ${b}`; });
await check('Windows', 'minimise and bring back by name', 'said', async () => { await did('minimise notepad'); await until('not minimised', async () => (await windows()).all.find((w) => PAD.test(w.app))?.min); await did('switch to notepad'); await front(PAD); });
await check('Windows', 'maximise, restore, move by name', 'said', async () => { await did('notepad ko bada karo'); const a = await rect(PAD); assert.ok(a[2]! > wide * 1.5, `${a}`); await did('restore notepad'); await did('move notepad to the right'); const b = await rect(PAD); assert.ok(b[0]! > 200 && b[2]! < a[2]!, `${b}`); await did('move notepad to the top left corner'); const d = await rect(PAD); assert.ok(d[0]! < 30 && d[3]! < a[3]! * 0.7, `${d}`); none(); });
await check('Windows', 'switch to the window used before', 'said', async () => { await did('switch to calculator'); await front(CALC); await did('switch windows'); await front(PAD); });
await check('Windows', 'show the desktop, and back', 'said', async () => { await did('minimise everything'); await sleep(500); await did('switch to notepad'); await front(PAD); });
await check('Windows', 'find, switch, move, minimise and maximise', 'steps', async () => { const l = await look(), n = /\[(\d+)\] "Calculator"/.exec(l)?.[1]; assert.ok(n, 'the look does not name the other window'); await steps('show me the calculator', { do: 'focus', windowId: n }, { do: 'window', what: 'right' }); await front(CALC); assert.ok((await rect(CALC))[0]! > 200); await steps('show me the calculator', { do: 'window', what: 'min', windowId: n }); await until('not minimised', async () => (await windows()).all.find((w) => String(w.hwnd) === n)?.min); await steps('show me the calculator', { do: 'focus', windowId: n }); await front(CALC); none(); });

/* ---------- two programs ---------- */
await check('Clipboard', 'select all, copy, paste in Notepad', 'said', async () => { await did('switch to notepad'); await did('type twice '); await did('select all and copy'); await did('paste'); await did('paste'); none(); assert.match(await see(), /twice twice/); });
await check('Clipboard', 'the other tools of Jarvis see the same text', 'steps', async () => { assert.match(await tool('read_clipboard', {}, 'what did I copy'), /twice/); });
await check('Two programs', 'work out in the Calculator, paste the answer into Notepad', 'said', async () => { const old = (await windows()).all.some((w) => /win32calc/i.test(`${w.app} ${(w as { path?: string }).path}`)); if (old) { await did('switch to calculator'); await did('copy'); } else { assert.match(await did('open calculator and work out 12 plus 30'), /= 42/); await did('copy'); } await did('paste it into notepad'); await front(PAD); if (!old) assert.match(await see(), /42/); return old ? 'works, but this Windows has the old Calculator: only copy and paste were tried' : 'works, 42'; });
await check('Two programs', 'copy from Notepad into the practice window', 'said', async () => { const p = spawn(path.join(bin, 'testapp.exe'), ['--uia'], { stdio: ['pipe', 'pipe', 'ignore'] }); try { let out = ''; p.stdout.setEncoding('utf8').on('data', (d: string) => (out += d)); await until('did not open', () => /hwnd/.test(out)); await did('switch to practice window'); await did('click Your name'); await did('switch to notepad'); await did('notepad se sab copy karke practice window me paste karo'); none(); await until('text did not arrive', () => /edit10 .*twice/.test(out)); } finally { p.kill(); } });
await check('Two programs', 'copy from one into the other', 'steps', async () => { const id = async (r: RegExp): Promise<string> => String((await windows()).all.find((w) => r.test(w.app) && !first.has(w.hwnd))!.hwnd); await steps('copy the text into a new note and paste it', { do: 'focus', windowId: await id(PAD) }, { do: 'keys', chord: 'ctrl+a' }, { do: 'keys', chord: 'ctrl+c' }); fs.writeFileSync(path.join(dir, 'three.txt'), ''); await tool('open_file', { path: path.join(dir, 'three.txt') }, 'open it'); await front(PAD, /three/); const r = await steps('copy the text into a new note and paste it', { do: 'keys', chord: 'ctrl+v' }, { do: 'keys', chord: 'ctrl+s' }); assert.match(r, /twice/); none(); await until('not in the file', () => /twice/.test(fs.readFileSync(path.join(dir, 'three.txt'), 'utf8'))); });

/* ---------- others ---------- */
await check('Control Panel', 'open, read, close', 'said', async () => { await did('open control panel'); const w = await front(DIR, /control panel/i); const l = await until('nothing to read', async () => { const s = await see(); return /system and security|network|programs/i.test(s) && s; }); await did('close this window'); await gone(w.hwnd); return `works, ${l.split('\n').filter((x) => x.startsWith('[')).length} things read`; });
await check('Task Manager', 'opens; reading and pressing in it is refused; closes', 'said', async () => { await did('open task manager'); const w = await front(/^taskmgr\.exe$/i); assert.match(await look(), /off limits/); assert.match(await tool('screen_do', { steps: [{ do: 'keys', chord: 'tab' }] }, 'end the task'), /off limits/); await did('close this window'); await gone(w.hwnd); });
await check('Sound', 'volume to 20 percent and back', 'said', async () => { const v = await c.hands.ask('volume'); if (v.err) return 'SKIP this computer has no sound output'; await did('set volume to 20 percent'); assert.equal(Math.round((await c.hands.ask('volume')).level as number), 20); await c.hands.ask('volume', { set: v.level, mute: v.mute }); });

/* ---------- tidy up: only what this test opened and made ---------- */
for (const w of (await windows()).all.filter((w) => !first.has(w.hwnd) && (PAD.test(w.app) || CALC.test(w.app)))) { await steps('close it', { do: 'window', what: 'close', windowId: String(w.hwnd) }).catch(() => {}); await sleep(500); const n = /button "(Don.t save)"/i.exec(await see().catch(() => ''))?.[1]; if (n) await steps('throw it away', { do: 'press', name: n }).catch(() => {}); }
await app.close(); for (const d of [docs, places.expand('Pictures')]) for (const n of fs.readdirSync(d)) if (n.startsWith(id)) fs.rmSync(path.join(d, n), { recursive: true, force: true });
console.log('\n| program | job | how | result | ms | questions |\n|---|---|---|---|---|---|'); for (const r of rows) console.log(`| ${r.program} | ${r.job} | ${r.how} | ${r.result.slice(0, 160)} | ${r.ms} | ${r.asked} |`);
console.log(bad ? `${bad} failed` : 'all fine'); process.exit(bad ? 1 : 0);
