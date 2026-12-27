/** "No, I meant 1300", taking that back, and a total into a cell of the owner's choice, in a real spreadsheet (LibreOffice through the stand-in of the stage). */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Libre, noLibre, room } from './desk.ts';

const skip = noLibre(); let l: Libre; before(async () => { if (!skip) l = await Libre.open(); }, { timeout: 60_000 }); after(async () => { await l?.close(); });
test('put right, taken back, and the total in the cell that was named', { skip, timeout: 100_000 }, async () => {
  const xl = await l.window('calc'), col = (): string[] => (JSON.parse(l.hand(xl, 'excel', 'import json; out=json.dumps(d.Sheets.getByIndex(0).getCellRangeByName("B1:B4").getFormulaArray())')) as string[][]).map((r) => r[0]!);
  await room(l.link, (d) => { d.win('excel.exe', 'Book1 - Excel', [], { hwnd: xl }); }, async (r) => {
    const say = async (t: string, want: string[]): Promise<void> => { const a = await r.say(t); assert.ok(a.ok, `${t}: ${a.say}`); assert.deepEqual(col(), want, t); };
    await say('put 1200 in B1', ['1200', '', '', '']); await say('no, I meant 1300', ['1300', '', '', '']); await say('undo that', ['1200', '', '', '']); await say('undo that', ['', '', '', '']);
    await say('put 70 in B1', ['70', '', '', '']); await r.say('take the pod bay doors back'); assert.notEqual((await r.say('sorry, 35')).ok, true); assert.deepEqual(col(), ['70', '', '', ''], 'an order came in between, so nothing older is put right'); await say('undo that', ['', '', '', '']);
    await say('B1 me 1200 likho', ['1200', '', '', '']); await say('um can you put like 45 in B2 please', ['1200', '45', '', '']); await say('no wait, make it 54', ['1200', '54', '', '']);
    await say('iska total B3 me likho', ['1200', '54', '=SUM(B1:B2)', '']); await say('undo that', ['1200', '54', '', '']); await say('put the total in B3', ['1200', '54', '=SUM(B1:B2)', '']); await say('write Total in B4', ['1200', '54', '=SUM(B1:B2)', 'Total']);
    r.d.win('chrome.exe', 'Jarvis - Google Chrome', [], { class: 'JarvisApp' }); await say('put 5 in B4 in Excel', ['1200', '54', '=SUM(B1:B2)', 'Total']).then(() => assert.fail('it wrote over a word'), () => undefined); r.d.log.length = 0; await say('put 60 in A1', ['1200', '54', '=SUM(B1:B2)', 'Total']); assert.ok(!r.d.log.some((x) => /type|keys|press/i.test(x)), `typed in Jarvis's own window, and still without keys: ${r.d.log.join()}`); r.asked.length = 0;
    const a = await r.say('put the total in D9'); assert.equal(a.ok, false); assert.match(a.say!, /no numbers right over D9/); assert.equal(r.asked.length, 0);
  });
});
