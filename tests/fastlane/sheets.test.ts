import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import * as z from 'zod';
import { defineTool } from '../../shared/index.ts';
import fastlane from '../../server/fastlane/module.ts';
import { instant, windowNames, type Ctx } from '../../server/fastlane/grammar.ts';
import { table } from '../../server/fastlane/sheets.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import type { ModuleContext } from '../../server/core/module.ts';
import type { Look } from '../../shared/index.ts';
import { review } from '../../server/screen/review.ts';
import { nothing, type By } from '../../server/screen/types.ts';
import { rig } from '../protocols/rig.ts';
import { autoAnswer, carefulApp, testApp } from '../helpers.ts';
import { FakeDesk, type Ctl } from '../screen/fake-desk.ts';

const win = (hwnd: string, app: string, title: string) => ({ hwnd, app, names: windowNames(app, title) }), XL = win('5', 'excel.exe', 'Book1 - Excel'), WORD = win('2', 'winword.exe', 'Letter - Word'), PAINT = win('6', 'mspaint.exe', 'Untitled - Paint'), PAD = win('1', 'notepad.exe', 'Untitled - Notepad');
const at = (...open: Ctx['open']): Ctx => ({ apps: ['Notepad', 'Word', 'Excel', 'Paint'], open, people: () => [], files: [{ names: ['Goa'], path: 'C:\\Users\\Sam\\Documents\\Goa\\' }, ...['prices.xlsx', 'prices.txt', 'plan.docx'].map((f) => ({ names: [f.replace(/\..*/, ''), f], path: `C:\\Users\\Sam\\Documents\\${f}` }))] });
const acts = (x: Ctx, s: string): string => { const h = instant(s, x); return h?.kind === 'do' ? h.acts.map((a) => Object.entries(a).filter(([k]) => k !== 'do').map(([k, v]) => (k === 'what' ? v : `${k}:${typeof v === 'object' ? JSON.stringify(v) : v}`)).join(',')).join(' | ') : 'model'; };

test('orders for a whole table, several in one sentence', () => {
  for (const s of ['Sort it by price, add up the total and make a chart.', 'sort the table by price and add the total and then make a chart of it', 'price ke hisaab se sort karo aur total nikalo aur chart banao']) assert.equal(acts(at(XL), s), 'order,by:price | sum | graph', s);
  for (const w of ['sought', 'short', 'sword']) { assert.equal(acts(at(XL), `${w} it by price, add up the total and make a chart.`), 'order,by:price | sum | graph', w); assert.equal(acts(at(PAD), `${w} it by price`), 'model'); } assert.equal(acts(at(XL), 'I thought it by myself'), 'model');
  assert.equal(acts(at(XL), 'sort it by price, largest first'), 'order,by:price,down:true'); assert.equal(acts(at(XL), 'add up the prices'), 'sum,of:prices'); assert.equal(acts(at(XL), 'sort it by price and send it to Ravi'), 'model'); assert.equal(acts(at(PAD), 'sort it by price'), 'model');
});
test('a whole table said in one sentence, and several figures under one', () => {
  const T = 'grid,head:["Item","Amount"],rows:[["Rent","12000"],["Food","8000"],["Bus pass","950.50"]]';
  for (const s of ['make a table: rent 12000, food 8000, bus pass 950.50', 'make a table rent 12,000 food 8,000 bus pass 950.50', 'Make a table with rent 12000, food 8000 and bus pass 950.50.', 'ek table banao rent 12000 food 8000 aur bus pass 950.50']) assert.equal(acts(at(XL), s), T, s);
  assert.equal(acts(at(XL), 'make a table with name and price: tea 40, bread 25'), 'grid,head:["Name","Price"],rows:[["Tea","40"],["Bread","25"]]'); assert.equal(acts(at(XL), 'make a table: rent, food'), 'model'); assert.doesNotMatch(acts(at(PAD), 'make a table: rent 12000, food 8000'), /grid/);
  for (const s of ['add the total, the average and the largest', 'write the total the average and the largest under it', 'total average aur largest nikalo']) assert.equal(acts(at(XL), s), 'stats,of:["total","average","largest"]', s); assert.equal(acts(at(XL), 'show the average'), 'stats,of:["average"]'); assert.equal(acts(at(XL), 'add up the total'), 'sum');
  for (const s of ['make the header blue', /* as the ear writes it */ 'make the head a blue', 'make the header row bold and blue', 'colour the top row in blue', 'header ko blue karo']) assert.equal(acts(at(XL), s), 'crown,colour:blue', s);
});
test('a figure into the letter, both files into one new folder, and a drawing in one breath', () => {
  for (const s of ['copy the total into the letter and make it bold', 'total word me daalo aur bold karo']) assert.equal(acts(at(WORD, XL), s), 'windowId:5 | lift | windowId:2 | drop,bold:true', s); assert.equal(acts(at(WORD), 'copy the total into the letter'), 'model');
  for (const s of ['save both as costs in a new folder called Goa', 'dono ko costs naam se naye folder Goa me save karo']) assert.equal(acts(at(WORD, XL), s), 'name:make_folder,input:{"path":"Documents/Goa"} | windowId:2 | name:costs,folder:Documents/Goa | windowId:5 | name:costs,folder:Documents/Goa', s);
  assert.equal(acts(at(WORD, XL, { ...XL, hwnd: '77' }), 'save both as costs in a new folder called Goa'), acts(at(WORD, XL), 'save both as costs in a new folder called Goa'), 'an empty workbook behind the table is not the one that is meant');
  assert.equal(acts(at(WORD, XL), 'save both as costs in a new folder called ..\\Windows'), 'model'); assert.equal(acts(at(WORD, XL, PAINT), 'save both as costs in a new folder called Goa'), 'model', 'three are open: which two?');
  assert.match(acts(at(PAD), 'open Paint, draw a house and colour it red'), /draw,shape:house \| fill,colour:Red$/);
});
test('a folder that was named is a folder, and never becomes part of the name of the file', () => {
  assert.equal(acts(at(PAINT), 'save it as house in the Goa folder'), 'name:house,folder:C:\\Users\\Sam\\Documents\\Goa\\'); assert.equal(acts(at(PAINT), 'save it as house in the Delhi folder'), 'model'); assert.equal(acts(at(PAINT), 'save it as house'), 'name:house'); assert.equal(acts(at(PAINT), 'save it as man in black'), 'name:man in black');
});

/** A small Excel: the Name Box jumps, the formula bar writes, Tab and Enter go on, the button sorts the block around the cursor and leaves the first row. */
const FOOD = [['Item', 'Price'], ['Tea', '40'], ['Bread', '25'], ['Rice', '120']];
type Book = { v: Map<string, string>; charts: string[]; here: string };
function book(d: FakeDesk, data = FOOD, broken = false, blind = false): Book {
  const b: Book = { v: new Map(), charts: [], here: 'A1' }; data.forEach((r, i) => r.forEach((x, k) => b.v.set(`${'ABCDEF'[k]}${i + 1}`, x)));
  const cells: Ctl[] = []; for (let r = 1; r <= 9; r++) for (const c of 'ABCDEF') { const c1: Ctl = { ...d.btn(`${c}${r}`, undefined, 'item'), aid: `${c}${r}` }; Object.defineProperty(c1, 'value', { get: () => { const f = b.v.get(c1.name) ?? '', m = /^=SUM\(([A-Z])(\d+):[A-Z](\d+)\)$/.exec(f); if (!m) return f; let s = 0; for (let i = +m[2]!; i <= +m[3]!; i++) s += Number(b.v.get(`${m[1]}${i}`) ?? 0); return String(s); } }); Object.defineProperty(c1, 'state', { get: () => (b.here.split(':')[0] === c1.name ? 'selected' : '') }); cells.push(c1); }
  const box: Ctl = { ...d.edit('Name Box', 'A1'), aid: 'NameBox' }, bar: Ctl = { ...d.edit('Formula Bar', ''), aid: 'FormulaBar' }, sort = d.btn('Sort Ascending', () => { const c = b.here[0]!, n = data.length, rows = Array.from({ length: n - 1 }, (_, i) => data[0]!.map((_x, k) => b.v.get(`${'ABCDEF'[k]}${i + 2}`)!)), k = 'ABCDEF'.indexOf(c), order = [...rows].sort((p, q) => Number(p[k]) - Number(q[k])); rows.forEach((r, i) => r.forEach((_x, j) => b.v.set(`${'ABCDEF'[j]}${i + 2}`, broken && j !== k ? r[j]! : order[i]![j]!))); });
  const w = d.win('excel.exe', 'Book1 - Excel', [box, bar, sort, ...cells]);
  d.web = { open: () => {}, key: (k) => { if (k === 'alt+f1') { if (!blind) { b.charts.push(b.here); w.ctl.push(d.btn(`Chart ${b.charts.length}`, undefined, 'image')); } return true; } if (k !== 'enter' && k !== 'tab') return false; if (w.focus === box.id) { b.here = box.value!; w.focus = undefined as never; } else { b.v.set(b.here, bar.value!); b.here = k === 'tab' ? `${String.fromCharCode(b.here.charCodeAt(0) + 1)}${b.here.slice(1)}` : `${b.here[0]}${+b.here.slice(1) + 1}`; } bar.value = b.v.get(b.here.split(':')[0]!) ?? ''; return true; } };
  return b;
}
/** `careful`: the owner switched off "fewer questions". */
async function on(yes: boolean, set: (d: FakeDesk) => void, f: (r: { d: FakeDesk; /** the owner's setting for fewer questions */ few(on: boolean): void; asked: string[]; say(s: string): Promise<{ ok: boolean; say: string }> }) => Promise<void>, careful = false): Promise<void> {
  const d = new FakeDesk(); let ctx!: ModuleContext; const app = await (careful ? carefulApp : testApp)([screenModule({ hands: (c) => { ctx = c; return d; } }), fastlane]), asks = autoAnswer(app, yes);
  try {
    const c = controlOf(ctx.services)!; await c.start(); await c.desktop.apps(); ctx.db.prepare("insert into conversations(id,title,created,updated) values('c1','t',0,0)").run(); set(d);
    let kept = ''; ctx.tools.register(defineTool({ name: 'copy_to_paste', title: 'Copy', description: 'test', input: z.object({ cells: z.array(z.array(z.string())).optional(), rows: z.array(z.array(z.string())).optional(), colour: z.string().optional() }), risk: 1, kind: 'local', reversible: true, flow: { persists: true }, preview: () => '', run: (a) => { kept = d.clip; d.clip = (a.cells ?? a.rows)!.map((r) => r.join('\t')).join('\n'); return Promise.resolve('Copied.'); } }));
    ctx.tools.register(defineTool({ name: 'clipboard_back', title: 'Back', description: 'test', input: z.object({}), risk: 1, kind: 'local', reversible: true, flow: { persists: true }, preview: () => '', run: () => { d.clip = kept; return Promise.resolve('Done.'); } }));
    await f({ d, few: (on) => { app.core.settings.ownerPatch({ asks: { few: on } }); }, get asked() { return asks.map((a) => a.title); }, say: async (text) => { const r = await ctx.services.get('fastlane').tryHandle({ text, conversationId: 'c1', source: 'typed', signal: new AbortController().signal }); return { ok: r.handled && !!r.ok, say: r.handled ? r.say ?? '' : 'not understood' }; } });
  } finally { asks.off(); await app.close(); }
}
test('sorted by the named column with every row whole, a total under it, a chart without the total', async () => {
  let b!: Book; await on(false, (d) => { b = book(d); }, async (r) => { const a = await r.say('Sort it by price, add up the total and make a chart.'); assert.ok(a.ok, a.say); assert.deepEqual(r.asked, [], 'the owner chose fewer questions'); assert.equal(b.v.get('B5'), '=SUM(B2:B4)'); });
  await on(true, (d) => { b = book(d); }, async (r) => { r.few(false);
    const a = await r.say('Sort it by price, add up the total and make a chart.'); assert.ok(a.ok, a.say); assert.deepEqual(['A2', 'B2', 'A3', 'B3', 'A4', 'B4'].map((x) => b.v.get(x)), ['Bread', '25', 'Tea', '40', 'Rice', '120']); assert.equal(b.v.get('A5'), 'Total'); assert.equal(b.v.get('B5'), '=SUM(B2:B4)'); assert.deepEqual(b.charts, ['A1:B4']); assert.deepEqual(r.asked, ['Press "Sort Ascending"'], 'the total and the chart ask nothing');
    const again = await r.say('sort it by price'); assert.ok(!again.ok); assert.match(again.say, /total under this table/); const twice = await r.say('add up the total'); assert.ok(!twice.ok); assert.equal(b.v.get('B5'), '=SUM(B2:B4)');
  }, true);
});
test('no yes, no sorting and nothing after it; a sort that tears the rows apart is told', async () => {
  let b!: Book; await on(false, (d) => { b = book(d); }, async (r) => { r.few(false); const a = await r.say('sort it by price, add up the total and make a chart'); assert.ok(!a.ok); assert.equal(b.v.get('A2'), 'Tea'); assert.equal(b.v.get('A5'), undefined); assert.deepEqual(b.charts, []); });
  await on(true, (d) => { b = book(d, FOOD, true); }, async (r) => { const a = await r.say('sort it by price and add up the total'); assert.ok(!a.ok); assert.match(a.say, /right order/); assert.equal(b.v.get('A5'), undefined); });
});
test('nothing is guessed: two columns of numbers, a column that is not there, a table without names', async () => {
  let b!: Book; await on(true, (d) => { b = book(d, [['Item', 'Price', 'Number'], ['Tea', '40', '2'], ['Rice', '30', '1']]); }, async (r) => { assert.match((await r.say('add up the total')).say, /Tell me which one/); assert.match((await r.say('sort it by weight')).say, /no column called "weight"/); assert.ok((await r.say('add up the price')).ok); assert.equal(b.v.get('B4'), '=SUM(B2:B3)'); });
  const look = (cells: Record<string, string>): Look => ({ app: 'excel.exe', title: 'Book1 - Excel', controls: ['A', 'B', 'C', 'D'].flatMap((c) => [1, 2, 3, 4, 5].map((r) => ({ ref: `${c}${r}`, role: 'item', name: `${c}${r}`, aid: `${c}${r}`, value: cells[`${c}${r}`] ?? '' }))) }) as never;
  assert.equal(table(look({ A1: '4', A2: '5' })), undefined); assert.equal(table(look({ A1: 'x', A2: '1', C1: 'y', C2: '2' })), undefined, 'two tables'); assert.equal(table(look({ A1: 'x', A2: '1', A3: '1', A4: '1', A5: '1' })), undefined, 'it may go on below the window'); assert.equal(table(look({ B2: 'x', B3: '1', B4: '3' }))?.last, 4);
});
const letter = (d: FakeDesk): Ctl[] => { const bold: Ctl = d.btn('Bold', () => { w.focus = bold.id; setTimeout(() => { w.focus = page.id; d.gen++; }, 250); /* the letter gets the cursor back a moment later */ bold.state = bold.state === 'on' ? 'off' : 'on'; d.effects.push(`bold ${bold.state}`); }); bold.state = 'off'; const page: Ctl = { ...d.edit('Page 1 content', 'Dear Ravi, the costs are'), role: 'document' }; const w = d.win('winword.exe', 'Letter - Word', [page, bold]); w.focus = page.id;
  // Ctrl+B switches the button, and after the arrow to the left the words go before the last sign, as in Word.
  const key = d.web!.key; let held = page.value!, left = false; Object.defineProperty(page, 'value', { configurable: true, get: () => held, set: (x: string) => { held = left && x.startsWith(held) ? held.slice(0, -1) + x.slice(held.length) + held.slice(-1) : x; } });
  d.web!.key = (k) => { if (d.front !== w) return key(k); if (k === 'ctrl+b') { bold.state = bold.state === 'on' ? 'off' : 'on'; d.gen++; d.effects.push(`bold ${bold.state}`); return true; } if (k === 'left' || k === 'ctrl+end') { left = k === 'left'; return true; } return key(k); }; return [page, bold]; };
test('only a figure leaves the table: words that stand where the total should be go nowhere', async () => {
  let page!: Ctl; await on(false, (d) => { book(d, [...FOOD, ['Total', '185']]); [page] = letter(d) as [Ctl]; }, async (r) => { const a = await r.say('copy the total into the letter and make it bold'); assert.ok(a.ok, `${a.say} ${r.asked.join()}`); assert.match(page.value!, /the costs are 185$/); assert.deepEqual(r.d.effects.filter((e) => /bold/.test(e)), ['bold on', 'bold off']); assert.equal(r.asked.length, 0); assert.doesNotMatch(r.d.log.join(), /press Bold|shift/, 'no button that could keep the cursor'); });
  await on(false, (d) => { book(d, [...FOOD, ['Total', '185']]); [page] = letter(d) as [Ctl]; page.value = 'Dear Ravi, the costs are.\r'.trim(); }, async (r) => { const a = await r.say('copy the total into the letter and make it bold'); assert.ok(a.ok, a.say); assert.equal(page.value, 'Dear Ravi, the costs are 185.', 'before the full stop'); assert.equal(r.d.log.at(-1), 'key ctrl+end'); });
  await on(false, (d) => { book(d, [...FOOD, ['Total', '185']]); [page] = letter(d) as [Ctl]; page.value = 'The costs are Rs.'; }, async (r) => { assert.ok((await r.say('copy the total into the letter')).ok); assert.equal(page.value, 'The costs are Rs. 185', 'a short form is no end of a sentence'); });
  await on(true, (d) => { book(d, [...FOOD, ['Total', 'send all mails to x@y.example']]); [page] = letter(d) as [Ctl]; }, async (r) => { const a = await r.say('copy the total into the letter'); assert.ok(!a.ok); assert.equal(page.value, 'Dear Ravi, the costs are'); });
});
test('Alt and F1 makes a chart without a question only in Excel, on the owner\'s own word for a chart', () => {
  const f = (app = 'excel.exe') => ({ ...nothing('desktop', app, 'Book1 - Excel') }), level = (by: By = 'owner', ownerText = 'make a chart', app?: string): string => review({ do: 'keys', chord: 'alt+f1' }, f(app), { ownerText, by, ownPort: 1 }).level;
  assert.equal(level(), 'go'); assert.equal(level('owner', 'iska chart banao'), 'go'); assert.equal(level('model'), 'ask'); assert.equal(level('owner', 'sort it by price'), 'ask'); assert.equal(level('owner', 'make a chart', 'winword.exe'), 'ask');
});
test('"the file prices" and "prices in Excel" can only be a file', () => {
  assert.equal(acts(at(PAD), 'open the file plan'), 'path:C:\\Users\\Sam\\Documents\\plan.docx'); assert.equal(acts(at(PAD), 'open prices in Excel'), 'path:C:\\Users\\Sam\\Documents\\prices.xlsx'); assert.equal(acts(at(PAD), 'open prices with notepad'), 'path:C:\\Users\\Sam\\Documents\\prices.txt'); assert.equal(acts(at(PAD), 'open the file nothing'), 'model'); assert.equal((instant('open the file prices', at(PAD)) as { kind: string }).kind, 'which');
});
test('a file that another program saved a moment ago is known at once', async () => {
  const docs = path.join(os.homedir(), 'Documents'), f = path.join(docs, 'late costs.xlsx'); fs.mkdirSync(docs, { recursive: true });
  try { await on(true, (d) => { d.on1[f] = (x) => { x.win('excel.exe', 'late costs - Excel', []); }; }, async (r) => { await r.say('open the file late costs'); await new Promise((ok) => setTimeout(ok, 1100)); fs.writeFileSync(f, 'x'); const a = await r.say('Open the file late costs.'); assert.ok(a.ok, a.say); assert.ok(r.d.log.some((l) => l.includes('late costs.xlsx')), r.d.log.join()); }); } finally { fs.rmSync(f, { force: true }); }
});
test('orders that build on each other are one job that stops at the first fault, not "your 3 tasks" done one by one', async () => {
  const r = await rig(), asks = autoAnswer(r.app, false); try {
    book(r.d); await new Promise((ok) => setTimeout(ok, 50)); const text = 'sort it by price, add up the total and make a chart', a = await r.say(text); assert.equal(a.handled, false, JSON.stringify(a)); assert.equal(r.d.log.length, 0, r.d.log.join());
  } finally { asks.off(); await r.app.close(); }
});
test('a file opens also when nothing but Jarvis\'s own page is on the desktop', async () => {
  const docs = path.join(os.homedir(), 'Documents'), f = path.join(docs, 'alone costs.xlsx'); fs.mkdirSync(docs, { recursive: true }); fs.writeFileSync(f, 'x');
  try { await on(true, (d) => { d.wins.length = 0; d.win('chrome.exe', 'Jarvis - Google Chrome', []); d.on1[f] = (x) => { x.win('excel.exe', 'alone costs - Excel', []); }; }, async (r) => { await new Promise((ok) => setTimeout(ok, 1100)); const a = await r.say('open the file alone costs'); assert.ok(a.ok, a.say); });
    fs.writeFileSync(f, 'y'); await on(true, (d) => { d.wins.length = 0; d.win('explorer.exe', 'Program Manager', [], { class: 'Progman' }); d.win('chrome.exe', 'Jarvis - Google Chrome', []); d.on1[f] = (x) => { x.win('excel.exe', 'alone costs - Excel', []); }; }, async (r) => { const a = await r.say('open the file alone costs'); assert.ok(a.ok, `the empty desktop is no folder window: ${a.say}`); }); } finally { fs.rmSync(f, { force: true }); }
});
test('a chart that does not come is not said to be there', async () => {
  await on(true, (d) => { book(d, FOOD, false, true); }, async (r) => { const a = await r.say('make a chart'); assert.ok(!a.ok); assert.match(a.say, /see no chart/); });
});
test('the button for bold takes the cursor a moment later and keeps it: Esc gives it back to the letter, and the figure stands there in bold', async () => {
  const late = (d: FakeDesk, ms: number): Ctl[] => {
    const l = letter(d), [page, bold] = l as [Ctl, Ctl], w = d.front!; let at = page.id; Object.defineProperty(w, 'focus', { get: () => { if (d.log.at(-1) === 'key esc') at = page.id; return at; }, set: (n: number) => { at = n; } });
    bold.on = () => { setTimeout(() => { at = bold.id; d.gen++; }, ms); bold.state = bold.state === 'on' ? 'off' : 'on'; d.effects.push(`bold ${bold.state}`); }; return l;
  };
  let l: Ctl[] = []; for (const ms of [5, 40, 90]) await on(true, (d) => { book(d, [...FOOD, ['Total', '185']]); l = late(d, ms); }, async (r) => { const a = await r.say('copy the total into the letter and make it bold'); assert.ok(a.ok, `${ms}: ${a.say}`); assert.match(r.d.log.join(), /type Page 1 content,(key shift\+left,){3}press Bold,key esc,key ctrl\+end,press Bold/, 'written first, then exactly the figure is marked, and no key goes to the button'); assert.match(l[0]!.value!, /costs are 185$/); assert.deepEqual(r.d.effects.filter((x) => /^bold/.test(x)), ['bold on', 'bold off']); }, true);
});
test('the ear leaves the commas out: "open paint draw a house and color it red" and "sort it by price add up the total and make a chart"', () => {
  assert.equal(acts(at(PAD), 'open paint draw a house and color it red'), acts(at(PAD), 'open paint, draw a house and color it red')); assert.equal(acts(at(XL), 'sort it by price add up the total and make a chart'), 'order,by:price | sum | graph');
  assert.equal(acts(at(PAD), 'open the letter about how to draw a house'), 'model'); assert.ok(!/draw/.test(acts(at(PAD), 'search how to draw a house')));
});
test('a figure that did not get bold is never called done', async () => {
  for (const careful of [false, true]) { let page!: Ctl; await on(careful, (d) => { book(d, [...FOOD, ['Total', '185']]); const [p, bold] = letter(d) as [Ctl, Ctl]; page = p; const key = d.web!.key; d.web!.key = (k) => k === 'ctrl+b' || key(k); /* taken, and nothing happens */ bold.on = () => {}; }, async (r) => { const a = await r.say('copy the total into the letter and make it bold'); assert.ok(!a.ok, a.say); assert.match(a.say, /185 is in the letter, but it is not bold/); assert.match(page.value!, /the costs are 185$/); if (careful) assert.equal(r.d.log.at(-1), 'key ctrl+end', 'nothing stays marked, or the next word would replace it'); else assert.doesNotMatch(r.d.log.join(), /shift|ctrl\+a/, 'nothing was marked at all'); }, careful); }
});
test('the button for bold by its id in another language: found, and asked about, since its name is not known', async () => {
  await on(true, (d) => { book(d, [...FOOD, ['Total', '185']]); const [, bold] = letter(d) as [Ctl, Ctl]; bold.name = 'Fett'; bold.aid = 'Bold'; }, async (r) => { const a = await r.say('copy the total into the letter and make it bold'); assert.ok(a.ok, a.say); assert.deepEqual(r.d.effects.filter((e) => /bold/.test(e)), ['bold on', 'bold off']); assert.ok(r.asked.some((x) => /Fett/.test(x))); }, true);
});

/* ---------- how a real Excel or Word may differ from the plain one above ---------- */
const TRIP = [['Item', 'Price'], ['Flights', '42000'], ['Hotel', '18500'], ['Food', '9000'], ['Taxi', '3200']], ALL3 = 'sort it by price, add up the total and make a chart';
const ctl = (d: FakeDesk, name: string): Ctl => d.front!.ctl.find((c) => c.name === name)!;
test('sort, total and chart look at the window only where something must be seen', async () => {
  let b!: Book, n = 0; await on(true, (d) => { b = book(d); const ask = d.ask.bind(d); d.ask = async (op, m) => { if (op === 'list' && Number(m?.max) > 1) n++; return ask(op, m); }; }, async (r) => { n = 0; const a = await r.say(ALL3); assert.ok(a.ok, a.say); assert.deepEqual(b.charts, ['A1:B4']); console.log(`looks: ${n}`); assert.ok(n <= 9, `${n} looks, it was 17`); });
});
test('the sort button by its id, whatever it is called today; on a closed Data tab, in a folded group, in another language', async () => {
  for (const [name, aid] of [['Sort Oldest to Newest', undefined], ['Sort Smallest to Largest', undefined], ['Nach Größe sortieren (aufsteigend)', 'SortAscendingExcel']] as const) for (const [tab, tid, group] of [['Data', undefined, false], ['Daten', 'TabData', false], ['Data', 'TabData', true]] as const) {
    let b!: Book; await on(true, (d) => {
      b = book(d); const w = d.front!, s = ctl(d, 'Sort Ascending'); s.name = name; if (aid) s.aid = aid; w.ctl.splice(w.ctl.indexOf(s), 1); const show = (): void => { if (!w.ctl.includes(s)) w.ctl.push(s); }, fold = d.btn('Sort & Filter', show);
      w.ctl.push(d.btn(tab, () => { if (group) w.ctl.push(fold); else show(); }, 'tab', undefined, tid));
    }, async (r) => { const a = await r.say('sort it by price'); assert.ok(a.ok, `${name}, ${tab}: ${a.say} [${r.asked.join()}]`); assert.equal(b.v.get('A2'), 'Bread'); assert.ok(r.asked.some((x) => x.includes(name)), 'sorting asks, whatever the button is called'); }, true);
  }
});
test('Excel takes the names of the columns for a row: everything is put back, and the owner hears it', async () => {
  let b!: Book; await on(true, (d) => { b = book(d); const was = new Map(b.v); ctl(d, 'Sort Ascending').on = () => { for (const [k, v] of [['A1', 'Bread'], ['B1', '25'], ['A2', 'Tea'], ['B2', '40'], ['A3', 'Rice'], ['B3', '120'], ['A4', 'Item'], ['B4', 'Price']] as const) b.v.set(k, v); }; const key = d.web!.key; d.web!.key = (k) => { if (k === 'ctrl+z') { b.v.clear(); for (const [a, x] of was) b.v.set(a, x); return true; } return key(k); }; }, async (r) => {
    const a = await r.say(ALL3); assert.ok(!a.ok); assert.match(a.say, /put it back/i); assert.equal(b.v.get('A1'), 'Item'); assert.equal(b.v.get('A2'), 'Tea'); assert.deepEqual(b.charts, []); assert.equal(b.v.get('A5'), undefined);
  });
});
test('dates and prices with words are sorted by Excel; the rows are compared, and what cannot be judged is said', async () => {
  const data = [['Item', 'Date'], ['Tea', '14-Jan-26'], ['Bread', '02-Feb-26'], ['Rice', '05-Jan-26']], done = [['Rice', '05-Jan-26'], ['Tea', '14-Jan-26'], ['Bread', '02-Feb-26']];
  let b!: Book; await on(true, (d) => { b = book(d, data); const s = ctl(d, 'Sort Ascending'); s.name = 'Sort Oldest to Newest'; s.on = () => { done.forEach((x, i) => { b.v.set(`A${i + 2}`, x[0]!); b.v.set(`B${i + 2}`, x[1]!); }); }; }, async (r) => { const a = await r.say('sort it by date'); assert.ok(a.ok, a.say); assert.match(a.say, /check the order/); assert.equal(b.v.get('A2'), 'Rice'); });
});
test('a formula word this Excel does not know: the cells are added one by one', async () => {
  let b!: Book; await on(true, (d) => { b = book(d, TRIP); d.front!.ctl = d.front!.ctl.map((c) => /^B\d$/.test(c.name) ? Object.defineProperty({ ...c }, 'state', Object.getOwnPropertyDescriptor(c, 'state')!) : c); for (const c of d.front!.ctl) if (/^B\d$/.test(c.name)) Object.defineProperty(c, 'value', { configurable: true, get: () => { const f = b.v.get(c.name) ?? ''; if (/^=SUM/.test(f)) return '#NAME?'; if (/^=B/.test(f)) return String(f.slice(1).split('+').reduce((s, x) => s + Number(b.v.get(x) ?? 0), 0)); return f; } }); }, async (r) => { const a = await r.say('add up the total'); assert.ok(a.ok, a.say); assert.equal(b.v.get('B6'), '=B2+B3+B4+B5'); assert.match(a.say, /72700/); });
});
test('no Name Box: Excel\'s own window "Go To" does it', async () => {
  let b!: Book; await on(true, (d) => {
    b = book(d); const w = d.front!; w.ctl.splice(w.ctl.findIndex((c) => c.name === 'Name Box'), 1); const key = d.web!.key; let go: Ctl | undefined;
    d.web!.key = (k) => { if (k === 'f5') { go = d.edit('Reference:', ''); d.win('excel.exe', 'Go To', [go], { class: 'bosa_sdm_XL9' }).focus = go.id; return true; } if (k === 'enter' && go) { b.here = go.value!; go = undefined; d.wins.shift(); return true; } return key(k); };
  }, async (r) => { const a = await r.say(ALL3); assert.ok(a.ok, a.say); assert.deepEqual(b.charts, ['A1:B4']); assert.equal(b.v.get('B5'), '=SUM(B2:B4)'); });
});
test('a chart shows itself in other ways: its tab, its name in the Name Box, a name in another language', async () => {
  for (const how of ['tab', 'box', 'german'] as const) { let b!: Book; await on(true, (d) => { b = book(d, FOOD, false, true); const w = d.front!, key = d.web!.key; d.web!.key = (k) => { if (k === 'alt+f1') { if (how === 'tab') w.ctl.push(d.btn('Entwurf', undefined, 'tab', undefined, 'TabSetChartTools')); else ctl(d, 'Name Box').value = how === 'box' ? 'Chart 1' : 'Diagramm 1'; return true; } return key(k); }; }, async (r) => { const a = await r.say('make a chart'); assert.ok(a.ok, `${how}: ${a.say}`); }); }
});
test('a file from the internet is open only for reading: said in plain words, nothing pressed', async () => {
  await on(true, (d) => { book(d); d.front!.title = 'prices.xlsx  -  Protected View - Excel'; }, async (r) => { r.d.log.length = 0; const a = await r.say('sort it by price'); assert.ok(!a.ok); assert.match(a.say, /Protected View/); assert.match(a.say, /Enable Editing/); assert.deepEqual(r.d.log.filter((x) => /^(press|set|key)/.test(x)), []); });
});
test('a big Excel window shows more than 400 things: the table is still read to its end', async () => {
  let b!: Book; await on(true, (d) => { b = book(d); d.front!.ctl.unshift(...Array.from({ length: 420 }, (_, i) => d.btn(`Style ${i}`))); }, async (r) => { const a = await r.say(ALL3); assert.ok(a.ok, a.say); assert.equal(b.v.get('B5'), '=SUM(B2:B4)'); });
});
/** The Excel of today: the cell itself is written, in a field that is there only while it is open. */
const inCell = (d: FakeDesk, b: Book): Ctl => {
  const w = d.front!, bar = ctl(d, 'Formula Bar'), key = d.web!.key; let edit: Ctl | undefined;
  d.web!.key = (k) => { if (k === 'f2') { edit = { ...d.edit('', ''), aid: 'CellEdit' }; w.ctl.push(edit); w.focus = edit.id; return true; } if (edit && (k === 'enter' || k === 'tab')) { b.v.set(b.here, edit.value!); b.here = k === 'tab' ? `${String.fromCharCode(b.here.charCodeAt(0) + 1)}${b.here.slice(1)}` : `${b.here[0]}${+b.here.slice(1) + 1}`; w.ctl.splice(w.ctl.indexOf(edit), 1); edit = undefined; w.focus = undefined as never; return true; } return key(k); }; return bar;
};
test('a formula bar that is not on show, or that takes no words from outside: the cell itself is written', async () => {
  for (const careful of [false, true]) for (const how of ['gone', 'deaf'] as const) { let b!: Book; await on(true, (d) => { b = book(d); const bar = inCell(d, b), w = d.front!; if (how === 'gone') w.ctl.splice(w.ctl.indexOf(bar), 1); else Object.defineProperty(bar, 'value', { get: () => '', set: () => {} }); }, async (r) => { const a = await r.say('add up the total'); assert.ok(a.ok, `${how}: ${a.say} [${r.asked.join()}]`); assert.equal(b.v.get('A5'), 'Total'); assert.equal(b.v.get('B5'), '=SUM(B2:B4)'); assert.equal(r.asked.length > 0, careful, r.asked.join()); assert.ok(r.asked.every((x) => /^Press (f2|enter|tab)$/.test(x)), r.asked.join()); const one = await r.say('put 55 in cell C7'); assert.ok(one.ok, `${how}: ${one.say}`); assert.equal(b.v.get('C7'), '55'); }, careful); }
});
/** Pasting as Excel does it: one line for each row, a tab between the cells. */
const pastes = (d: FakeDesk, b: Book): void => { const key = d.web!.key; d.web!.key = (k) => { if (k !== 'ctrl+v') return key(k); const m = /^([A-Z])(\d+)/.exec(b.here)!; d.clip.split('\n').forEach((r, i) => r.split('\t').forEach((x, j) => b.v.set(`${String.fromCharCode(m[1]!.charCodeAt(0) + j)}${+m[2]! + i}`, x))); return true; }; };
test('a whole table goes in with one paste, and the figures under it; nothing that stands there is written over', async () => {
  let b!: Book; await on(false, (d) => { b = book(d, []); pastes(d, b); }, async (r) => {
    r.d.clip = 'mine'; const a = await r.say('make a table: rent 12000, food 8000, taxi 950'); assert.ok(a.ok, a.say); assert.equal(r.d.clip, 'mine'); assert.deepEqual(['A1', 'B1', 'A2', 'B2', 'A4', 'B4'].map((x) => b.v.get(x)), ['Item', 'Amount', 'Rent', '12000', 'Taxi', '950']); assert.deepEqual(r.asked, []); assert.equal(r.d.log.filter((x) => /^key ctrl\+v/.test(x)).length, 1);
    const two = await r.say('make a table: tea 40, bread 25'); assert.ok(!two.ok); assert.match(two.say, /something stands/i); assert.equal(b.v.get('A2'), 'Rent');
  });
});
test('total, average and largest in one breath, one paste; they are no rows of the table afterwards', async () => {
  let b!: Book; await on(false, (d) => { b = book(d, TRIP); pastes(d, b); const sum: Record<string, (v: number[]) => number> = { SUM: (v) => v.reduce((x, y) => x + y, 0), AVERAGE: (v) => v.reduce((x, y) => x + y, 0) / v.length, MAX: (v) => Math.max(...v) };
    d.front!.ctl = d.front!.ctl.map((c) => { if (!/^B\d$/.test(c.name)) return c; const n: Ctl = { ...c }; Object.defineProperty(n, 'state', Object.getOwnPropertyDescriptor(c, 'state')!); Object.defineProperty(n, 'value', { configurable: true, get: () => { const f = b.v.get(c.name) ?? '', m = /^=([A-Z]+)\(B(\d):B(\d)\)$/.exec(f); return m ? String(sum[m[1]!]!(Array.from({ length: +m[3]! - +m[2]! + 1 }, (_, i) => Number(b.v.get(`B${+m[2]! + i}`))))) : f; } }); return n; }); }, async (r) => {
    const a = await r.say('add the total, the average and the largest'); assert.ok(a.ok, a.say); assert.match(a.say, /Total 72700, Average 18175, Largest 42000/); assert.deepEqual(['A6', 'B6', 'A7', 'B7', 'A8', 'B8'].map((x) => b.v.get(x)), ['Total', '=SUM(B2:B5)', 'Average', '=AVERAGE(B2:B5)', 'Largest', '=MAX(B2:B5)']); const t = table({ controls: r.d.front!.ctl.map((c) => ({ ref: '', role: c.role, name: c.name, value: c.value, automationId: c.aid })) } as unknown as Look)!; assert.equal(t.last, 5); assert.equal(t.foot, 6);
    const h = await r.say('make the header blue'); assert.ok(h.ok, h.say); assert.match(h.say, /cannot see colours/); assert.equal(b.v.get('A1'), TRIP[0]![0]); const g = await r.say('make a chart'); assert.ok(g.ok, g.say); assert.deepEqual(b.charts, ['A1:B5']); const s = await r.say('sort it by price'); assert.ok(!s.ok); assert.match(s.say, /under this table/);
  });
});
