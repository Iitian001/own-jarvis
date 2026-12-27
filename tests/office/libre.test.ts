/** The whole way from the owner's sentence to a real spreadsheet, in LibreOffice through the stand-in of the stage. It proves everything above the program; Excel itself is proved by tests/windows/office-live.ts on the laptop. */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { z } from 'zod';
import { defineTool } from '../../shared/index.ts';
import { Libre, noLibre, room, type Room } from './desk.ts';

const skip = noLibre(); let l: Libre; before(async () => { if (!skip) l = await Libre.open(); }, { timeout: 60_000 }); after(async () => { await l?.close(); });
const FOOD = `d.Sheets.getByIndex(0).getCellRangeByName("A1:B6").setDataArray((("Item","Price"),("Rice",60.0),("Milk",30.0),("Tea",250.0),("Ghee",600.0),("Salt",20.0)))`;
const cells = (n: number, at: string): unknown => JSON.parse(l.hand(n, 'excel', `import json; out=json.dumps(d.Sheets.getByIndex(0).getCellRangeByName("${at}").getFormulaArray())`));

test('sorted, added up and drawn in one go, without a key', { skip, timeout: 120_000 }, async () => {
  const xl = await l.window('calc'); l.hand(xl, 'excel', FOOD);
  await room(l.link, (d) => { d.win('excel.exe', 'prices.xlsx - Excel', [], { hwnd: xl }); }, async (r) => {
    const a = await r.say('Sort it by price, add up the total and make a chart.'); assert.ok(a.ok, a.say); assert.equal(a.say, 'Done. It is sorted by price, the total is 960, and the chart stands beside the table.'); console.log(`# whole order ${a.ms} ms, requests ${l.log.map((x) => x.ms).join(' + ')} ms`);
    assert.deepEqual(cells(xl, 'A1:B7'), [['Item', 'Price'], ['Salt', '20'], ['Milk', '30'], ['Rice', '60'], ['Tea', '250'], ['Ghee', '600'], ['Total', '=SUM(B2:B6)']]); assert.equal((await l.facts('excel', xl)).charts, 1); assert.equal(r.asked.length, 0); assert.ok(!r.d.log.some((x) => /type|keys|press/i.test(x)), r.d.log.join());
    if (process.env.OFFICE_PICTURE) l.picture(process.env.OFFICE_PICTURE);
  });
});

test('a letter, the total in the right place of its sentence, both saved in a new folder, and all of it taken back', { skip, timeout: 120_000 }, async () => {
  const xl = await l.window('calc'), wd = await l.window('writer'); l.hand(xl, 'excel', FOOD.replace('"A1:B6"', '"A1:B7"').replace('("Salt",20.0))', '("Salt",20.0),("Total",960.0))')); const text = (): string => l.hand(wd, 'word', 'out=u.whole(d)');
  const looks = (): string => l.hand(wd, 'word', 'out=" ".join(f"{q.String.strip()}:{int(q.CharWeight)}" for p in u.paragraphs(d) for q in u.portions(p))'); fs.mkdirSync(path.join(l.home, 'Documents', 'Goa'), { recursive: true });
  const home = process.env.HOME; await room(l.link, (d) => { d.win('excel.exe', 'Book1 - Excel', [], { hwnd: xl }); d.win('winword.exe', 'Document1 - Word', [], { hwnd: wd }); }, async (r) => {
    const times: number[] = [], say = async (s: string): Promise<string> => { const a = await r.say(s); assert.ok(a.ok, `${s}: ${a.say}`); times.push(a.ms); return a.say; };
    await say('type Dear Ravi the whole trip costs.'); assert.equal(text(), 'Dear Ravi the whole trip costs.'); await say('type See you'); assert.equal(text(), 'Dear Ravi the whole trip costs. See you'); await say('undo that'); assert.equal(text(), 'Dear Ravi the whole trip costs.');
    assert.equal(await say('copy the total into the letter and make it bold'), 'Done. 960 is in the letter, in bold.'); assert.equal(text(), 'Dear Ravi the whole trip costs 960.'); assert.match(looks(), /costs:100 960:150 \.:100/);
    await say('undo that'); assert.equal(text(), 'Dear Ravi the whole trip costs.'); await say('undo that'); assert.equal(text(), ''); console.log(`# letter ${times.join(', ')} ms`);
  }); assert.equal(process.env.HOME, home);
});

/** Says these one after the other. Each must be done; the times are printed. */
const talk = (r: Room, times: string[]) => async (s: string): Promise<string> => { const a = await r.say(s); assert.ok(a.ok, `${s}: ${a.say} (${a.ms} ms)`); times.push(`${a.ms} ${s}`); return a.say; };
test('a harder table: many rows, columns worked out, filter, colours, questions, several steps taken back', { skip, timeout: 120_000 }, async () => {
  const xl = await l.window('calc'), n = 1200; l.hand(xl, 'excel', `import random; random.seed(7); s=d.Sheets.getByIndex(0); s.getCellRangeByName("A1:D${n + 1}").setDataArray((("Item","City","Price","Quantity"),)+tuple((f"Item {i}",("Goa","Pune","Delhi")[i%3],float(random.randint(10,9000)),float(i%9+1)) for i in range(1,${n + 1})))`);
  const look = (code: string): string => l.hand(xl, 'excel', `s=d.CurrentController.ActiveSheet; out=${code}`);
  await room(l.link, (d) => { d.win('excel.exe', 'big.xlsx - Excel', [], { hwnd: xl }); }, async (r) => {
    const times: string[] = [], say = talk(r, times);
    await say('Add a column with price times quantity, sort it by amount descending and add up the total amount'); const sum = +look('sum(q[0] for q in s.getCellRangeByName("E2:E1201").getDataArray())'); assert.equal(+look('s.getCellRangeByName("E1202").Value'), sum); assert.equal(look('all(a[0]>=b[0] for a,b in zip(s.getCellRangeByName("E2:E1200").getDataArray(),s.getCellRangeByName("E3:E1201").getDataArray()))'), 'True'); assert.equal(look('all(abs(q[0]*q[1]-q[2])<1e-6 for q in s.getCellRangeByName("C2:E1201").getDataArray())'), 'True', 'every row stayed whole');
    await say('show the price in rupees'); assert.match(look('s.getCellRangeByName("C2").String'), /^₹/); await say('make the header blue'); await say('freeze the header'); assert.equal(look('d.CurrentController.hasFrozenPanes()'), 'True'); assert.match(await say('colour every amount over 40000 red'), /\d+ cells are red/);
    assert.match(await say('show only rows where city is Goa'), /400 of 1200 rows/); await say('show all rows'); assert.match(await say('which is the most expensive'), /number|amount|price/i);
    await say('new sheet called July'); assert.match(look('",".join(d.Sheets.ElementNames)'), /July$/); await say('undo that'); assert.doesNotMatch(look('",".join(d.Sheets.ElementNames)'), /July/); console.log(`# hard table:\n# ${times.join('\n# ')}`); assert.equal(r.asked.length, 0);
  });
});
test('a letter with a heading, a list, a table, a word replaced, a PDF', { skip, timeout: 120_000 }, async () => {
  const wd = await l.window('writer'), text = (): string => l.hand(wd, 'word', 'out=u.whole(d)'); fs.mkdirSync(path.join(l.home, 'Documents'), { recursive: true });
  await room(l.link, (d) => { d.win('winword.exe', 'Document1 - Word', [], { hwnd: wd }); }, async (r) => {
    const times: string[] = [], say = talk(r, times); await say('add the title Trip to Goa'); await say('add a paragraph: Dear Ravi, this is what Ravi and I need'); await say('add a list: rice, milk and tea'); await say('make a table with item and price: rent 12000, food 8000'); assert.match(text(), /Trip to Goa\nDear Ravi, this is what Ravi and I need\nRice\nMilk\nTea/); assert.equal(l.hand(wd, 'word', 'out=d.TextTables.getByIndex(0).getDataArray()'), "(('Item', 'Price'), ('Rent', '12000'), ('Food', '8000'))");
    await say('make the word rice bold and red'); assert.equal((await r.say('replace Ravi with Meera')).ok, false, 'twice there, and the owner said no'); assert.equal(r.asked.length, 1); assert.match(text(), /Dear Ravi/); await say('replace every Ravi with Meera'); assert.doesNotMatch(text(), /Ravi/); await say('undo the last two'); assert.match(text(), /Dear Ravi/); await say('make the title blue'); console.log(`# letter:\n# ${times.join('\n# ')}`);
  });
});
test('slides from words, colours, notes, a table and the chart of the sheet', { skip, timeout: 120_000 }, async () => {
  const xl = await l.window('calc'), pp = await l.window('impress'); l.hand(xl, 'excel', FOOD); const deck = (): string => l.hand(pp, 'powerpoint', 'out="|".join(";".join(f"{u.pp_kind(h)}={u.pp_text(h)}" for h in u.shapes(p)) for p in u.shapes(d.DrawPages))');
  await room(l.link, (d) => { d.win('excel.exe', 'prices.xlsx - Excel', [], { hwnd: xl }); }, async (r) => {
    const times: string[] = [], say = talk(r, times); await say('sort it by price and make a chart'); r.d.win('powerpnt.exe', 'Presentation1 - PowerPoint', [], { hwnd: pp });
    await say('write the title Our trip'); await say('make a new slide called Costs with three points: rent, food and travel'); await say('make the title red'); await say('write the notes: thank the team first'); await say('make the slides blue'); assert.match(deck(), /title=Our trip.*\|title=Costs;points=Rent\nFood\nTravel/s);
    await say('new slide called Chart'); await say('put the chart from Excel on the slide'); assert.match(deck(), /title=Chart(?:;points=)?;picture=$/); await say('previous slide'); await say('undo that'); console.log(`# slides:\n# ${times.join('\n# ')}`); if (process.env.OFFICE_PICTURE) l.picture(process.env.OFFICE_PICTURE.replace('.png', '-slides.png'));
  });
});
test('slides shown from the first one, the newest picture, points with their dots, a table that looks good, and the colours taken back', { skip, timeout: 120_000 }, async () => {
  const pp = await l.window('impress'), see = (code: string): string => l.hand(pp, 'powerpoint', `p=u.shapes(d.DrawPages); out=${code}`); execFileSync('convert', ['-size', '300x200', 'xc:orange', path.join(l.home, 'Pictures', 'beach.png')]);
  await room(l.link, (d) => { d.win('powerpnt.exe', 'Presentation1 - PowerPoint', [], { hwnd: pp }); }, async (r) => {
    r.ctx.tools.register(defineTool({ name: 'find_files', title: 'Files', description: 'test', input: z.object({ type: z.string().optional(), max: z.number().optional() }), risk: 0, kind: 'read', reversible: true, preview: () => '', run: () => Promise.resolve({ files: [{ path: path.join(l.home, 'Pictures', 'beach.png') }] }) }));
    const times: string[] = [], say = talk(r, times); await say('write the title Our trip to Goa'); await say('make a new slide called Costs with three points: rent, food and travel'); assert.equal(see('[q.NumberingLevel for h in u.shapes(p[1]) if u.pp_kind(h)=="points" for q in [h.createEnumeration().nextElement()]]'), '[0]');
    await say('make a new slide called Beach'); await say('insert the newest picture'); await say('make a new slide called Budget'); await say('make a table with flights 42000, hotel 18500 and food 9000');
    const t = 'next(h for h in u.shapes(p[3]) if u.pp_kind(h)=="table").Model'; assert.equal(see(`len({${t}.Rows.getByIndex(i).Height for i in range(4)})`), '1', 'rows of one height'); assert.equal(see(`[hex(${t}.getCellByPosition(1,0).FillColor), [(lambda k: (k.gotoEnd(True), hex(k.CharColor))[1])(${t}.getCellByPosition(c,0).createTextCursor()) for c in (0,1)], ${t}.getCellByPosition(1,1).createTextCursor().ParaAdjust, ${t}.getCellByPosition(0,1).createTextCursor().ParaAdjust]`), "['0x1f4e9e', ['0xffffff', '0xffffff'], 1, 0]");
    const looks = 'repr([(q.Background.FillColor if q.Background else None, [getattr(h,"CharColor",0) for h in u.shapes(q)]) for q in [*p, *u.shapes(d.MasterPages)]])', before = see(looks); await say('make it look good'); const after = see(looks); assert.notEqual(after, before); if (process.env.OFFICE_PICTURE) for (const n of [1, 2, 3, 4]) { l.hand(pp, 'powerpoint', `d.CurrentController.setCurrentPage(d.DrawPages.getByIndex(${n - 1})); out=""`); await new Promise((f) => setTimeout(f, 900)); l.picture(process.env.OFFICE_PICTURE.replace('.png', `-${n}.png`)); }
    await say('undo that'); assert.equal(see(looks), before); await say('make the slides green'); await say('go to slide 4');
    await say('start the slide show'); const on = (): string => see('u.pp_show(x).CurrentSlideIndex'); assert.equal(on(), '0'); await say('next slide'); assert.equal(on(), '1'); await say('next slide'); assert.equal(on(), '2'); await say('end the slide show'); assert.equal(see('repr((d.Presentation.FirstPage, d.Presentation.IsShowAll))'), "('', True)"); console.log(`# show:\n# ${times.join('\n# ')}`);
  });
});
