// From the repo root on Windows, with Excel, Word and PowerPoint closed: node --import tsx tests/windows/office-live.ts
// The direct way into the REAL Excel, Word and PowerPoint (server/office, the office part of server/tools/os/host.ps1). Until this has run on the laptop, that way was only ever tried with a pretend Office and with LibreOffice.
// Every named operation: done in a workbook, a letter and a deck of the test's own, read back, taken back, with its time. Then the owner's sentences through the real Jarvis, and how long the very first order needs when Office was opened by it.
// A program that is open before the test is the owner's: its part is skipped. In the end the test closes only its own files, without saving, and a program only when nothing else is open in it. Ends with exit code 1 if anything fails.
import { ownerEnv } from '../home.mjs'; // first: a home in the temporary folder for this test, and the guard in front of the owner's real one
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { closeOfficeLink, officeLink } from '../../server/office/link.ts';
import type { Answer, OfficeApp, Op } from '../../server/office/ops.ts';
import { controlOf } from '../../server/screen/control.ts';
import type { Win } from '../../server/screen/desktop.ts';
import { Hands } from '../../server/screen/hands.ts';
import { screenModule } from '../../server/screen/module.ts';
import { sleep } from '../../server/screen/types.ts';
import tools from '../../server/tools/module.ts';
import { autoAnswer, testApp } from '../helpers.ts';
import { announce, lastWords, Mine, MOVED, reason, rest, said, sig, Skip, type Status, Tally } from './lib/laptop.ts';

if (process.platform !== 'win32') { console.error('This needs Windows.'); process.exit(1); }
announce('office-live.ts', { about: 'three minutes', does: 'Jarvis opens Excel, Word and PowerPoint, works in new files of its own, and closes them again without saving. Please close Excel, Word and PowerPoint first: one that is open is yours, and its part is skipped.' });
const EXE: Record<OfficeApp, string> = { excel: 'excel.exe', word: 'winword.exe', powerpoint: 'powerpnt.exe' }, APPS = Object.keys(EXE) as OfficeApp[], NAME = { excel: 'Excel', word: 'Word', powerpoint: 'PowerPoint' } as const;
const dir = fs.mkdtempSync(path.join(fs.realpathSync.native(os.tmpdir()), 'jarvis-office-live-')), bin = path.join(import.meta.dirname, '../../native/bin'), tally = new Tally('office-live.ts', 'worked');
type Row = { part: string; what: string; ms: string; result: string }; const rows: Row[] = []; let ending = false, spent: number[] = [];
let ctx!: ModuleContext; const app = await testApp([screenModule({ hands: (x) => { ctx = x; return new Hands({ bin, track: (p) => x.safety.track(p), env: ownerEnv() }); } }), tools, fastlane]);
ctx.db.prepare("insert into conversations(id,title,created,updated) values('live','t',0,0)").run(); const c = controlOf(ctx.services)!, fast = ctx.services.get('fastlane'), link = officeLink()!, asked = autoAnswer(app, true);
const windows = async (): Promise<{ front?: Win; all: Win[] }> => { const w = await c.desktop.windows(); return { front: w.windows.find((x) => x.hwnd === w.front), all: w.windows }; };
const until = async <T>(what: string, ok: () => Promise<T | undefined | false>, ms = 20_000): Promise<T> => { for (const end = Date.now() + ms; ; await sleep(60)) { const v = await ok(); if (v) return v; if (Date.now() > end) throw new Mine(what); } };
const hands = async (still = 300): Promise<void> => { if (process.env.CI) return; if ((await rest(() => c.hands.ask('status') as Promise<Status>, { still })) < 0) throw new Skip('the mouse or keyboard did not rest for two minutes'); };
const check = async (part: string, what: string, f: () => Promise<string | void>): Promise<boolean> => {
  if (ending) return false; spent = []; asked.length = 0; let state: 'ok' | 'failed' | 'skipped' = 'ok', result = 'works'; try { const n = await f(); if (n) result = n; } catch (e) { state = e instanceof Skip ? 'skipped' : 'failed'; result = reason(e); }
  const ms = spent.map(Math.round).join(' + '); rows.push({ part, what, ms, result: state === 'ok' ? result : `${state.toUpperCase()}: ${result}` }); tally.add(`${part}: ${what}`, state, state === 'ok' ? '' : result); console.log(state === 'ok' ? 'ok  ' : state === 'skipped' ? 'SKIP' : 'FAIL', `${part}: ${what}${ms ? ` (${ms} ms)` : ''}${result === 'works' ? '' : `: ${result}`}`); return state === 'ok';
};

/* ---------- which programs are free ---------- */
const running = (exe: string): boolean => execFileSync('tasklist', ['/fi', `imagename eq ${exe}`, '/fo', 'csv', '/nh'], { encoding: 'utf8', windowsHide: true }).toLowerCase().includes(`"${exe}"`);
/** Programs this test may use, and the windows of its own files in them. */
const free = new Set<OfficeApp>(APPS.filter((a) => !running(EXE[a]))), own: Partial<Record<OfficeApp, number>> = {}, opened = new Set<OfficeApp>();
const id = (a: OfficeApp): number => { const h = own[a]; if (!h) throw new Skip(free.has(a) ? `${NAME[a]} did not open a new file for the test` : `${NAME[a]} was open before the test, so it is yours, and I leave it alone`); return h; };
/** Closes the test's own files, found by the number of their window, without saving; then the program, only when nothing is open in it. A fixed script: numbers are its only values. */
const CLOSE = `$ErrorActionPreference = 'Stop'; $which = $env:J_APP; $ids = @($env:J_IDS -split ',' | Where-Object { $_ } | ForEach-Object { [int64]$_ }); try { $app = [Runtime.InteropServices.Marshal]::GetActiveObject($which + '.Application') } catch { 'closed'; exit 0 }
if ($which -eq 'Excel') { foreach ($b in @($app.Workbooks)) { if ($ids -contains [int64]$b.Windows.Item(1).Hwnd) { $b.Close($false) } }; if ($app.Workbooks.Count -eq 0) { $app.Quit(); 'closed' } else { 'open' } }
if ($which -eq 'Word') { foreach ($d in @($app.Documents)) { if ($ids -contains [int64]$d.ActiveWindow.Hwnd) { $d.Close(0) } }; if ($app.Documents.Count -eq 0) { $app.Quit(0); 'closed' } else { 'open' } }
if ($which -eq 'PowerPoint') { foreach ($p in @($app.Presentations)) { $h = $null; try { $h = $p.Windows.Item(1).HWND } catch { }; if ($null -eq $h) { $h = $app.HWND }; if ($ids -contains [int64]$h) { $p.Saved = -1; $p.Close() } }; if ($app.Presentations.Count -eq 0) { $app.Quit(); 'closed' } else { 'open' } }`;
const mine: Record<OfficeApp, Set<number>> = { excel: new Set(), word: new Set(), powerpoint: new Set() };
const tidy = async (): Promise<void> => {
  ending = true; closeOfficeLink(); // lets go of the programs
  for (const a of opened) { try { const r = execFileSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', CLOSE], { env: { ...process.env, J_APP: NAME[a], J_IDS: [...mine[a]].join(',') }, encoding: 'utf8', windowsHide: true, timeout: 20_000 }).trim(); if (!/closed$/.test(r)) tally.left.push(`${NAME[a]} is still open, because something is open in it that this test did not make`); } catch (e) { tally.left.push(`${NAME[a]} could not be closed, please close it without saving: ${reason(e)}`); } }
  opened.clear(); try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { tally.left.push(`the folder of this test could not be removed: ${reason(e)}`); }
};
lastWords(tally, tidy, 70_000);

/** Steps in the window in front, as a chat model sends them; only when that is the test's own. */
const press = async (a: OfficeApp, ...list: Record<string, unknown>[]): Promise<void> => {
  const h = id(a), text = 'press the keys'; await hands(); ctx.db.prepare("insert into messages(id,conversation_id,role,origin,text,ts) values(?,'live','user','owner',?,?)").run(crypto.randomUUID(), text, Date.now()); const run = ctx.runs.create({ origin: 'owner', ownerText: text, conversationId: 'live' });
  try { const go = async (steps: Record<string, unknown>[]): Promise<string> => (await run.exec({ callId: crypto.randomUUID(), name: 'screen_do', input: { steps } })).content.map((b) => (b.type === 'text' ? b.text : '')).join('\n'); await go([{ do: 'focus', windowId: String(h) }]); if ((await windows()).front?.hwnd !== h) throw new Skip('the file of the test did not come to the front'); if (!list.length) return; const r = await go(list); if (!r.includes(`${list.length} of ${list.length} steps done.`)) throw new Skip(`the keys were not pressed: ${sig(r)}`); } finally { run.finish('done'); }
};

/* ---------- one operation: done, read back, taken back ---------- */
const ask = async (a: OfficeApp, ops: Op[], ms = 20_000): Promise<Answer> => { const t = performance.now(); try { return await link.ask(a, id(a), ops, ms); } finally { spent.push(performance.now() - t); } };
const does = async (a: OfficeApp, ...ops: Op[]): Promise<Record<string, unknown>[]> => { const r = await ask(a, ops); if (r.stop) throw new Mine(`stopped at "${ops[r.stop.at]?.op}", ${r.stop.code}${r.stop.left ? ', something half done is left' : ''}: ${r.stop.raw ? `the program's own words ${sig(r.stop.say)}` : r.stop.say}`); return r.did; };
/** Asks without the clock. */
const see = async (a: OfficeApp, op: Op = { op: 'facts' }): Promise<Record<string, unknown>> => { const n = spent.length, r = (await does(a, op))[0]!; spent.length = n; return r; };
const refused = async (a: OfficeApp, code: string, op: Op): Promise<void> => { const r = await ask(a, [op]); if (r.stop?.code !== code) throw new Mine(`it should have refused with "${code}" and said ${r.stop ? `"${r.stop.code}"` : 'nothing'}`); };
/** Changes, looks, takes back, looks again. `shot`: what must differ afterwards and be the same again in the end. */
const there = async (a: OfficeApp, shot: () => Promise<unknown>, ops: Op[], right: (did: Record<string, unknown>[]) => Promise<void> | void, stay = false): Promise<string> => {
  const was = JSON.stringify(await shot()), did = await does(a, ...ops); await right(did); if (stay) return 'works'; const ids = did.flatMap((d) => (typeof d.undo === 'number' ? [d.undo] : [])).reverse(); assert.equal(ids.length, did.length, 'an operation without an undo');
  await does(a, ...ids.map((i): Op => ({ op: 'undo', id: i }))); const now = JSON.stringify(await shot()); if (now !== was) throw new Mine(`after the undo it is not as it was (${sig(was)} and now ${sig(now)})`); return 'works, and is taken back';
};
const grid = async (r = 9, k = 6): Promise<string[][]> => (await see('excel', { op: 'grid', area: [1, 1, r, k] })).rows as string[][], column = async (k: number, r = 9): Promise<string[]> => (await grid(r)).map((x) => x[k - 1]!);

/* ---------- opening ---------- */
const say = async (text: string): Promise<{ ok: boolean; say: string }> => { for (let n = 0; ; n++) { await hands(); const t = performance.now(), r = await fast.tryHandle({ text, conversationId: 'live', source: 'typed', signal: AbortSignal.timeout(90_000) }); spent.push(performance.now() - t); const out = r.handled ? { ok: r.ok, say: r.say ?? '' } : { ok: false, say: 'not understood without a model' }; if (out.ok || !MOVED.test(out.say) || n >= 2) return out; spent.pop(); tally.pauses++; } };
let keys = 0, direct = 0; ctx.bus.on('screen.action', (e) => { if (e.ok) { if (/^(?:Excel|Word|PowerPoint): /.test(String(e.text))) direct++; else if (/^(?:press|type|click)/i.test(String(e.text))) keys++; } });
/** The owner's sentence through the real Jarvis; says whether the direct way or the keys did it. */
const did = async (text: string): Promise<string> => { keys = direct = 0; const r = await say(text); if (!r.ok) throw new Mine(`"${text}": ${said(r.say) || 'failed'}`); return r.say; }, way = (): string => (direct ? `the direct way${keys ? ` and ${keys} steps by keys` : ''}` : 'BY KEYS, not the direct way');
await check('Jarvis', 'helper and Office script start', async () => { if (!(await c.start())) throw new Mine(`the helper did not start: ${said(String(c.status().state))}`); await c.programs(20_000); const t = performance.now(); if (!(await link.within(20_000))) throw new Mine('the Office script did not start'); spent.push(performance.now() - t); });
const START: Record<OfficeApp, string> = { excel: 'open excel and make a new workbook', word: 'open word and type Dear Ravi the whole trip costs', powerpoint: 'open powerpoint and make a new presentation' };
for (const a of APPS) await check(NAME[a], 'opened by the first order, and how long until it answers', async () => {
  if (!free.has(a)) throw new Skip(`${NAME[a]} was open before the test, so it is yours, and I leave it alone`); const before = new Set((await windows()).all.map((w) => w.hwnd)), t = performance.now(); opened.add(a); const first = await say(START[a]).catch((e: unknown) => ({ ok: false, say: String(e) }));
  const w = await until(`${NAME[a]} opened no window${first.ok ? '' : `: ${said(first.say)}`}`, async () => (await windows()).all.find((x) => x.app.toLowerCase() === EXE[a] && !before.has(x.hwnd) && x.title)); const whole = performance.now() - t; let tries = 0, code = '', f: Answer | undefined;
  await until(`${NAME[a]} never answered the script (last: ${code})`, async () => { tries++; f = await link.ask(a, w.hwnd, [{ op: 'facts' }], 15_000); code = f.stop?.code ?? ''; return !f.stop; }, 25_000).catch((e: unknown) => { throw new Mine(`${reason(e)}: ${code}. If this is "closed", ${NAME[a]} shows itself to scripts only after its window lost the front once (known of older Office)`); });
  const at = performance.now() - t; if ((f!.did[0] as { open?: boolean }).open) { own[a] = w.hwnd; mine[a].add(w.hwnd); } else { const n = await link.ask(a, w.hwnd, [{ op: 'new' }], 15_000), h = Number(n.did[0]?.hwnd); if (n.stop || !h) throw new Mine(`no new file: ${n.stop?.code ?? 'no window'}`); own[a] = h; mine[a].add(h); }
  return `${first.ok ? 'the order was done' : `the order was NOT done (${said(first.say)})`} in ${Math.round(whole)} ms; the script had its first answer after ${Math.round(at)} ms, ${tries} tries`;
});
// A clean file for the operations: the first order may have left words in it, and its own undo is not what is tried here.
for (const a of APPS) if (own[a]) await check(NAME[a], 'a new, empty file', async () => { const h = Number((await does(a, { op: 'new' }))[0]!.hwnd); assert.ok(h > 0); own[a] = h; mine[a].add(h); assert.equal((await see(a)).open, true); });

/* ---------- Excel ---------- */
const FOOD: Op = { op: 'put', r: 1, c: 1, rows: [['Item', 'Price', 'Quantity'], ['Rice', 60, 2], ['Milk', 30, 4], ['Tea', 250, 1], ['Ghee', 600, 1], ['Salt', 20, 3]], head: true };
const xl = (what: string, f: () => Promise<string | void>): Promise<boolean> => check('Excel', what, async () => { id('excel'); return f(); });
await xl('a table is written', async () => there('excel', grid, [FOOD], async () => { assert.deepEqual((await grid(6, 3))[1], ['Rice', '60', '2']); })); await xl('the table again, to work with', async () => there('excel', grid, [FOOD], () => {}, true));
await xl('facts of the table', async () => { const f = (await does('excel', { op: 'facts' }))[0] as { tables: { from: number; to: number; cols: { name: string; kind: string }[] }[] }; assert.deepEqual(f.tables[0]!.cols.map((k) => `${k.name}:${k.kind}`), ['Item:text', 'Price:number', 'Quantity:number']); assert.deepEqual([f.tables[0]!.from, f.tables[0]!.to], [2, 6]); });
await xl('sort, total and chart in ONE request', async () => there('excel', async () => [await grid(), (await see('excel')).charts], [{ op: 'sort', area: [2, 1, 6, 3], by: 2, down: false }, { op: 'sum', fn: 'sum', col: 2, from: 2, to: 6, row: 7, label: 'Total', labelCol: 1, strong: true }, { op: 'chart', kind: 'column', labels: 1, values: [2], head: 1, from: 2, to: 6, right: 3, top: 1, title: 'Price by item' }], async () => { assert.deepEqual(await column(2), ['Price', '20', '30', '60', '250', '600', '960', '', '']); assert.equal((await see('excel')).charts, 1); }));
for (const kind of ['bar', 'line', 'pie'] as const) await xl(`a ${kind} chart`, async () => there('excel', async () => (await see('excel')).charts, [{ op: 'chart', kind, labels: 1, values: [2], head: 1, from: 2, to: 6, right: 3, top: 1, title: 'Prices' }], async () => { assert.equal((await see('excel')).charts, 1); }));
for (const [fn, is] of [['average', '192'], ['max', '600'], ['min', '20'], ['count', '5']] as const) await xl(`${fn} below the column`, async () => there('excel', grid, [{ op: 'sum', fn, col: 2, from: 2, to: 6, row: 7 }], async () => { assert.equal((await column(2))[6], is); }));
await xl('a column with 18 percent, and price times quantity', async () => there('excel', grid, [{ op: 'column', make: 'percent', of: 2, by: 18, col: 4, from: 2, to: 6, name: 'Tax' }, { op: 'column', make: 'multiply', of: 2, with: 3, col: 5, from: 2, to: 6, name: 'Amount' }], async () => { const g = await grid(); assert.equal(Number(g[1]![3]!.replace(',', '.')), 10.8); assert.equal(g[1]![4], '120'); }));
await xl('looks: bold, colour, rupees, widths', async () => there('excel', grid, [{ op: 'dress', area: [1, 1, 1, 3], bold: true, colour: '#ffffff', fill: '#1f4e79' }, { op: 'dress', area: [2, 2, 6, 2], format: 'rupees' }, { op: 'dress', area: [1, 1, 6, 3], fit: true }], async () => { assert.match((await grid())[1]![1]!, /60/); }));
await xl('filter, and all rows again', async () => { await does('excel', { op: 'filter', area: [1, 1, 6, 3], by: 2, test: 'over', value: 50 }); assert.equal((await see('excel')).filtered, true); await does('excel', { op: 'showall' }); assert.equal((await see('excel')).filtered, false); });
await xl('header frozen', async () => there('excel', async () => 1, [{ op: 'freeze', row: 1 }], () => {})); await xl('red over 100', async () => there('excel', grid, [{ op: 'rule', area: [2, 2, 6, 2], test: 'over', value: 100, fill: '#ffc7ce', colour: '#9c0006' }], () => {}));
await xl('a new sheet with a name', async () => there('excel', async () => (await see('excel')).pages, [{ op: 'page', name: 'July' }], async () => { assert.ok(((await see('excel')).pages as string[]).includes('July')); }));
await xl('questions: the largest, one cell', async () => { const [m, r] = await does('excel', { op: 'tell', fn: 'max', col: 2, from: 2, to: 6, labels: 1 }, { op: 'read', r: 2, c: 1 }); assert.match(JSON.stringify(m), /600/); assert.equal(r!.text, 'Rice'); });
await xl('text that looks like a formula stays text', async () => { const bad = ['=1+1', '+5', '-7+2', '@SUM(1)', '=WEBSERVICE("http://127.0.0.1/")', '1/2', '007']; await there('excel', grid, [{ op: 'put', r: 1, c: 6, rows: bad.map((x) => [x]) }], async () => { assert.deepEqual((await column(6)).slice(0, 7), bad); }); });
await xl('a full cell, a bad name, a bad place: refused', async () => { await refused('excel', 'full', { op: 'put', r: 2, c: 1, rows: [['x']] }); for (const p of [path.join(dir, 'a.xlsm'), `${dir}\\..\\a.xlsx`, 'C:\\nowhere at all\\a.xlsx']) await refused('excel', 'cannot', { op: 'save', path: p }); await refused('excel', 'cannot', { op: 'page', name: "a'b[c]:d" }); });
await xl('undo refuses when the cells were changed since', async () => { const [a] = await does('excel', { op: 'put', r: 12, c: 1, rows: [['one']] }); await does('excel', { op: 'put', r: 12, c: 1, rows: [['two']], over: true }); await refused('excel', 'changed', { op: 'undo', id: a!.undo as number }); });
await xl('while a cell is being written in: it says busy, and the cell is as it was', async () => { const h = id('excel'); await press('excel', { do: 'keys', chord: 'f2' }); const r = await link.ask('excel', h, [{ op: 'facts' }], 5000).catch((e: unknown) => reason(e)); await press('excel', { do: 'keys', chord: 'escape' }); if (typeof r === 'string') throw new Mine(`no answer at all while a cell is open: ${r}`); return r.stop ? `says "${r.stop.code}"` : 'answers although a cell is open (a sort would then be refused by Excel itself)'; });

/* ---------- Word ---------- */
const wd = (what: string, f: () => Promise<string | void>): Promise<boolean> => check('Word', what, async () => { id('word'); return f(); }), text = async (): Promise<string> => String((await see('word')).tail);
const LETTER: Op = { op: 'write', lines: [{ text: 'Trip to Goa', style: 'title' }, { text: 'Dear Ravi, the whole trip costs.', style: 'plain' }] };
await wd('a title and a paragraph', async () => there('word', text, [LETTER], async () => { assert.equal((await text()).trim(), 'Trip to Goa\nDear Ravi, the whole trip costs.'); })); await wd('the letter again, to work with', async () => there('word', text, [LETTER], () => {}, true));
await wd('a figure into the right place of the sentence, in bold', async () => there('word', text, [{ op: 'slip', text: ' 960', back: 1, take: 0, was: 'the whole trip costs', bold: true }], async () => { assert.match(await text(), /the whole trip costs 960\.$/); }));
await wd('a list', async () => there('word', text, [{ op: 'write', lines: ['Rice', 'Milk', 'Tea'].map((t) => ({ text: t, style: 'bullet' as const })) }], async () => { assert.match(await text(), /Rice\nMilk\nTea$/); }));
// Without the script: the helper asks the page itself. For months it answered with the text of some other field, and nothing on a pretend desk could show it (29 Dec 2026).
await wd('the page as the helper reads it', async () => { const run = app.core.runs.create({ origin: 'owner', ownerText: 'read the page' }), want = 'Dear Ravi, the whole trip costs'; await c.use(run, 'live', run.signal, async (signal) => {
  await c.act({ do: 'focus', windowId: String(id('word')) }, 'desktop', { run, by: 'owner', ownerText: 'read the page', signal }); const l = await until('the page of Word is not on the list', async () => { const x = await c.look('desktop', { signal, run, bare: true }); return x.controls.some((k) => k.automationId === 'Body') && x; });
  const got = await c.desktop.words(l.controls.find((k) => k.automationId === 'Body')!.ref); assert.ok(got?.includes(want), `the helper read ${sig(got ?? '')}`); }); });
await wd('a table', async () => there('word', async () => [await text(), (await see('word')).tables], [{ op: 'table', rows: [['Item', 'Price'], ['Rent', '12000']], head: true }], async () => { assert.equal((await see('word')).tables, 1); }));
await wd('looks of a phrase and of the title', async () => there('word', text, [{ op: 'dress', what: 'phrase', phrase: 'whole trip', bold: true, colour: '#c00000' }, { op: 'dress', what: 'title', size: 30, align: 'centre' }], () => {}));
await wd('a word found and replaced', async () => { assert.equal((await does('word', { op: 'seek', phrase: 'Ravi' }))[0]!.n, 1); return there('word', text, [{ op: 'swap', find: 'Ravi', put: 'Meera', n: 1 }], async () => { assert.match(await text(), /Dear Meera/); }); });
await wd('one Ctrl+Z is enough for a whole order', async () => { const was = await text(); await does('word', { op: 'write', lines: ['a', 'b', 'c'].map((t) => ({ text: t, style: 'bullet' as const })) }); await press('word', { do: 'keys', chord: 'ctrl+z' }); await sleep(200); if ((await text()) !== was) throw new Mine('the letter is not as it was after one Ctrl+Z'); });

/* ---------- PowerPoint ---------- */
const pp = (what: string, f: () => Promise<string | void>): Promise<boolean> => check('PowerPoint', what, async () => { id('powerpoint'); return f(); }), deck = async (): Promise<unknown> => { const f = await see('powerpoint'); return [f.slides, f.at, f.shapes]; };
await pp('title and subtitle of the first slide', async () => { await does('powerpoint', { op: 'words', where: 'title', lines: ['Our trip'] }, { op: 'words', where: 'subtitle', lines: ['Goa 2026'] }); assert.match(JSON.stringify(await deck()), /"title","text":"Our trip".*Goa 2026/); });
const COSTS: Op = { op: 'page', title: 'Costs', lines: ['Rent', 'Food', 'Travel'] }; await pp('a slide with points', async () => there('powerpoint', deck, [COSTS], async () => { assert.match(JSON.stringify(await deck()), /Costs.*Rent.*Food.*Travel/); })); await pp('that slide again, to work with', async () => there('powerpoint', deck, [COSTS], () => {}, true));
await pp('looks of the title, notes, colours of all slides', async () => there('powerpoint', deck, [{ op: 'dress', where: 'title', bold: true, colour: '#c00000' }, { op: 'notes', text: 'Thank the team first' }, { op: 'theme', look: 'blue' }], () => {}));
await pp('a slide twice', async () => there('powerpoint', deck, [{ op: 'twin' }], async () => { assert.equal((await see('powerpoint')).slides, 3); })); await pp('a table', async () => there('powerpoint', deck, [{ op: 'page', title: 'Table' }, { op: 'table', rows: [['Item', 'Price'], ['Rent', '12000']], head: true }], async () => { assert.match(JSON.stringify(await deck()), /"table"/); }));
await pp('the chart of the sheet as a picture on a slide', async () => { await does('excel', { op: 'chart', kind: 'column', labels: 1, values: [2], head: 1, from: 2, to: 6, right: 3, top: 1, title: 'Prices' }); const p = String((await does('excel', { op: 'picture' }))[0]!.path); try { return await there('powerpoint', deck, [{ op: 'page', title: 'Chart' }, { op: 'picture', path: p, about: 'Prices' }], async () => { assert.match(JSON.stringify(await deck()), /"picture"/); }); } finally { fs.rmSync(p, { force: true }); } });
await pp('the show: start, next, back, end', async () => { await does('powerpoint', { op: 'show', how: 'start' }); assert.equal((await see('powerpoint')).at, 1, 'the show begins at the first slide'); await does('powerpoint', { op: 'show', how: 'next' }, { op: 'show', how: 'back' }, { op: 'show', how: 'end' }); assert.equal((await see('powerpoint')).showing, false); });

/* ---------- files, in the test's own folder ---------- */
for (const [a, end] of [['excel', 'xlsx'], ['word', 'docx'], ['powerpoint', 'pptx']] as const) await check(NAME[a], 'saved under a name, never over a file, and as PDF', async () => { const p = path.join(dir, `test ${a}.${end}`), q = path.join(dir, `test ${a}.pdf`); await does(a, { op: 'save', path: p }); assert.ok(fs.statSync(p).size > 1000); await refused(a, 'exists', { op: 'save', path: p }); await does(a, { op: 'save', path: q, pdf: true }); assert.equal(fs.readFileSync(q).subarray(0, 4).toString(), '%PDF'); });

/* ---------- the owner's sentences, through the real Jarvis ---------- */
const fresh = async (a: OfficeApp): Promise<void> => { const h = Number((await does(a, { op: 'new' }))[0]!.hwnd); own[a] = h; mine[a].add(h); await press(a); spent = []; };
const talk = (a: OfficeApp, name: string, f: () => Promise<string | void>): Promise<boolean> => check('Said', name, async () => { id(a); await fresh(a); return f(); });
await talk('excel', 'sort it by price, add up the total and make a chart; undo that', async () => { await does('excel', FOOD); spent = []; const was = await grid(); await did('sort it by price, add up the total and make a chart'); const w = way(); assert.equal(asked.length, 0, 'it asked'); assert.equal((await column(2))[6], '960'); assert.equal((await see('excel')).charts, 1); await did('undo that'); assert.deepEqual(await grid(), was); return w; });
await talk('excel', 'add a column with 18 percent tax, header blue, freeze it', async () => { await does('excel', FOOD); spent = []; await did('add a column with 18 percent tax'); const w = way(); await did('make the header blue'); await did('freeze the header'); assert.match((await grid())[0]!.join(), /tax/i); return w; });
await talk('word', 'a letter, more of it, undo that', async () => { await did('type Dear Ravi the whole trip costs'); const w = way(); await did('type See you soon'); assert.match(await text(), /costs[ .]*See you soon/); await did('undo that'); assert.doesNotMatch(await text(), /See you/); return w; });
await talk('powerpoint', 'a slide with three points, title red', async () => { await did('make a new slide called Costs with three points: rent, food and travel'); const w = way(); await did('make the title red'); assert.match(JSON.stringify(await deck()), /Costs.*Rent/); return w; });

await tidy(); asked.off(); await app.close();
console.log('\n| program | what | ms | result |\n|---|---|---|---|'); for (const r of rows) console.log(`| ${r.part} | ${r.what} | ${r.ms} | ${r.result.slice(0, 200)} |`);
tally.notes.push(...rows.filter((r) => /first order|Said/.test(`${r.part} ${r.what}`) || /ONE request/.test(r.what)).map((r) => `${r.part}, ${r.what}: ${r.ms} ms, ${r.result}`));
console.log(tally.failed ? `${tally.failed} failed` : 'all fine'); tally.print(); process.exit(tally.failed ? 1 : 0);
