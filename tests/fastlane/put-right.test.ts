/** "No, I meant 1300" puts the last order right; and several orders in one breath know what the piece before them opened. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { instant, type Ctx } from '../../server/fastlane/grammar.ts';
import { corrected, orders } from '../../server/fastlane/orders.ts';
import { unhummed } from '../../server/fastlane/text.ts';

const x: Ctx = { apps: ['Word', 'Excel', 'Notepad', 'Paint'], open: [{ hwnd: '1', app: 'chrome.exe', names: ['chrome'] }], people: () => [], files: [{ names: ['prices', 'prices.xlsx'], path: 'C:\\Users\\Sam\\Documents\\prices.xlsx' }, { names: ['type list', 'type list.docx'], path: 'C:\\Users\\Sam\\Documents\\type list.docx' }] };
test('the value, the cell or the program is put right, and only that', () => {
  const cell = { do: 'office', app: 'excel', act: 'cell', cell: 'B1', text: '1200' } as const;
  for (const [t, want] of [['no, I meant 1300', 'put 1300 in B1 in Excel'], ['No weight make it 54.', 'put 54 in B1 in Excel'], ['nahi, 12.5', 'put 12.5 in B1 in Excel'], ['no wait, change it to Rent', 'put Rent in B1 in Excel'], ['sorry, in C4', 'put 1200 in C4 in Excel']] as const) assert.deepEqual(corrected(t, cell, x), { undo: true, text: want }, t);
  for (const t of ['no thanks', 'no', 'no, delete it', '1300', 'no, open Word', 'sorry about that my friend', 'wait', 'no problem']) assert.equal(corrected(t, cell, x), undefined, t);
  assert.deepEqual(corrected('no, I meant Word', { do: 'app', name: 'Excel' }, x), { undo: false, text: 'open Word' }); assert.equal(corrected('no thanks', { do: 'app', name: 'Excel' }, x), undefined); assert.equal(corrected('no, 5', { do: 'save' }, x), undefined);
});
test('a cell that was heard as two words', () => {
  const e: Ctx = { ...x, open: [{ hwnd: '1', app: 'excel.exe', names: ['excel'] }] }, cell = (t: string): unknown => { const h = instant(t, e), a = h?.kind === 'do' ? h.acts[0] : undefined; return a?.do === 'office' && a.act === 'cell' ? [a.cell, a.text] : a; };
  assert.deepEqual(cell('put 40 in a 1.'), ['A1', '40']); assert.deepEqual(cell('put we need a 2 in B4'), ['B4', 'we need a 2']); assert.deepEqual(cell('A 1 me 40 likho'), ['A1', '40']); assert.deepEqual(orders('Open excel, put 40 in a 1 and put 25 in a 2.', x), ['Open excel', 'put 40 in a 1', 'put 25 in a 2']);
});
test('sounds of thinking are no words', () => { assert.equal(unhummed('Um can you put uh 45 in B2'), 'can you put 45 in B2'); assert.equal(unhummed('open the umbrella list'), 'open the umbrella list'); });
test('the next piece is meant for what the piece before it opened', () => {
  assert.deepEqual(orders('Open excel, put 40 in a1 and put 25 in a2.', x), ['Open excel', 'put 40 in a1', 'put 25 in a2']); assert.equal(instant('open the file prices and go to B4', x)?.kind, 'do'); assert.equal(orders('open Word and put 40 in A1', x), undefined);
  assert.deepEqual(orders('open Word, write Dear Priya we land on Friday and save it as arrival.', x), ['open Word, write Dear Priya we land on Friday', 'save it as arrival']);
  assert.deepEqual(orders('excel kholo, A1 me 40 likho aur A2 me 25 likho', x), ['excel kholo', 'A1 me 40 likho', 'A2 me 25 likho']);
  assert.equal(orders('open Word, write we land on Friday and save the date', x), undefined, 'text that only sounds like an order stays text'); assert.equal(orders('open the file type list', x), undefined);
});
