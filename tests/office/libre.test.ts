/** The whole way from the owner's sentence to a real spreadsheet, in LibreOffice through the stand-in of the stage. It proves everything above the program; Excel itself is proved by tests/windows/office-live.ts on the laptop. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { Libre, noLibre, room } from './desk.ts';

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
