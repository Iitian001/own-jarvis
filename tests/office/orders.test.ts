/** What can be said to Excel, Word and PowerPoint, in English and Hinglish, and what of it is an order for the direct way. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { instant, type Act, type Ctx } from '../../server/fastlane/grammar.ts';
import { named } from '../../server/office/sheet.ts';
import type { TableFacts } from '../../server/office/ops.ts';

const ctx = (...apps: string[]): Ctx => ({ apps: ['Excel', 'Word', 'PowerPoint', 'Notepad'], open: apps.map((app, i) => ({ hwnd: String(i + 1), app: `${app}.exe`, names: [app] })), people: () => [], files: [] });
const order = (said: string, ...apps: string[]): unknown => { const h = instant(said, ctx(...apps)); if (h?.kind !== 'do') return h?.kind ?? null; const l = h.acts.map((a: Act) => (a.do === 'work' && a.what === 'office' ? a.order : a)); return l.length === 1 ? l[0] : l; };
const all = (app: string[], l: [string, unknown][]): void => { for (const [s, want] of l) assert.deepEqual(order(s, ...app), want, s); };

test('a good look by name or just "good", in both languages', () => { for (const s of ['make it look good', 'make the slides look nice', 'give the presentation a professional look', 'use a nice design', 'slides ko accha banao']) assert.deepEqual(order(s, 'powerpnt'), { what: 'theme', look: 'blue' }, s); for (const s of ['make it look good', 'give it a nice look']) assert.equal(order(s, 'chrome'), null, s); });
test('Excel: columns worked out from others', () => {
  all(['excel'], [
    ['Add a column with 18 percent tax', { what: 'column', make: 'percent', by: 18, name: 'Tax 18%' }], ['add a column with 18% GST on the price', { what: 'column', make: 'percent', by: 18, of: 'price', name: 'GST 18%' }], ['18 percent GST ka column banao', { what: 'column', make: 'percent', by: 18, name: 'GST 18%' }],
    ['add a column with the price including 18 percent tax', { what: 'column', make: 'with', by: 18, of: 'price', name: 'With tax' }], ['add a column with 18 percent tax added', { what: 'column', make: 'with', by: 18, name: 'With tax' }], ['18 percent tax jodkar naya column banao', { what: 'column', make: 'with', by: 18, name: 'With tax' }],
    ['add a column with price times quantity', { what: 'column', make: 'multiply', of: 'price', with: 'quantity', name: 'Amount' }], ['Add a column with Price times 2 called Double', { what: 'column', make: 'multiply', of: 'Price', by: 2, name: 'Double' }], ['price aur quantity ka guna karke column banao', { what: 'column', make: 'multiply', of: 'price', with: 'quantity', name: 'Amount' }],
    ['add a column with price after 10 percent discount', { what: 'column', make: 'less', by: 10, of: 'price', name: 'After 10%' }], ['add a column with the share of the total', { what: 'column', make: 'share', name: 'Share' }],
  ]);
});
test('Excel: looks, filter, header, colours, sheets', () => {
  all(['excel'], [
    ['show the prices in rupees', { what: 'format', of: 'prices', format: 'rupees' }], ['price ko rupees mein dikhao', { what: 'format', of: 'price', format: 'rupees' }], ['show all the numbers as dollars', { what: 'format', format: 'dollars' }], ['make the columns wider', { what: 'fit' }], ['fit the column widths', { what: 'fit' }], ['columns chaude karo', { what: 'fit' }],
    ['make the header bold', { what: 'cells', part: 'head', bold: true }], ['make the total bold and red', { what: 'cells', part: 'total', bold: true, colour: '#C00000' }], ['make the header blue', { do: 'work', what: 'crown', colour: 'blue' }],
    ['show only prices over 100', { what: 'filter', of: 'prices', test: 'over', value: 100 }], ['filter price above 5,000', { what: 'filter', of: 'price', test: 'over', value: 5000 }], ['show only rows where city is Goa', { what: 'filter', of: 'city', test: 'is', value: 'Goa' }], ['sirf 5000 se zyada wale dikhao', { what: 'filter', test: 'over', value: 5000 }], ['sirf price 2 lakh se kam dikhao', { what: 'filter', of: 'price', test: 'under', value: 200000 }],
    ['show all rows again', { what: 'showall' }], ['filter hatao', { what: 'showall' }], ['freeze the header', { what: 'freeze', on: true }], ['keep the top row in place', { what: 'freeze', on: true }], ['header freeze karo', { what: 'freeze', on: true }], ['unfreeze', { what: 'freeze', on: false }],
    ['colour everything over 5000 red', { what: 'rule', test: 'over', value: 5000, colour: 'red' }], ['highlight prices under 50 in green', { what: 'rule', of: 'prices', test: 'under', value: 50, colour: 'green' }], ['5000 se zyada wale laal karo', { what: 'rule', test: 'over', value: 5000, colour: 'red' }], ['mark all the numbers above 1 lakh yellow', { what: 'rule', test: 'over', value: 100000, colour: 'yellow' }],
    ['new sheet', { what: 'page' }], ['add a new sheet called July costs', { what: 'page', name: 'July costs' }], ['nayi sheet banao', { what: 'page' }], ['save it as pdf', { what: 'pdf' }], ['export this as a PDF called trip in Documents', { what: 'pdf', name: 'trip', folder: 'Documents' }], ['pdf banao', { what: 'pdf' }], ['undo the last three things', { what: 'back', n: 3 }],
  ]);
  assert.deepEqual(order('sort it by price and colour everything over 5000 red', 'excel'), [{ do: 'work', what: 'order', by: 'price' }, { what: 'rule', test: 'over', value: 5000, colour: 'red' }]);
});
test('Excel: a question is answered from the table; with another program in front it is no such question', () => {
  all(['excel'], [['what is the average price', { what: 'tell', fn: 'average', of: 'price' }], ["what's the total", { what: 'tell', fn: 'sum' }], ['which is the most expensive', { what: 'tell', fn: 'max', hint: 'price' }], ['which is the largest', { what: 'tell', fn: 'max' }], ['sabse sasta kaun sa hai', { what: 'tell', fn: 'min', hint: 'price' }], ['price ka average kya hai', { what: 'tell', fn: 'average', of: 'price' }], ['how many rows are there', { what: 'tell', fn: 'count' }]]);
  for (const s of ['what is the average price', 'which is the most expensive', 'how many rows are there']) assert.equal(order(s, 'chrome'), null, s); assert.equal(order('what is the average price of a house in Goa and why', 'excel'), null); assert.equal(order('why is the total wrong', 'excel'), null);
});
test('Word', () => {
  all(['winword'], [
    ['make the word Ravi bold', { what: 'phrase', phrase: 'Ravi', bold: true }], ['make the words See you soon red', { what: 'phrase', phrase: 'See you soon', colour: '#C00000' }], ['Ravi ko bold karo', { what: 'phrase', phrase: 'Ravi', bold: true }], ['make the title blue', { what: 'part', part: 'title', colour: '#1F4E9E' }], ['make the title bold', { do: 'work', what: 'look', part: 'title', bold: true }],
    ['replace Ravi with Meera', { what: 'swap', find: 'Ravi', put: 'Meera', all: false }], ['replace every Ravi with Meera', { what: 'swap', find: 'Ravi', put: 'Meera', all: true }], ['Ravi ki jagah Meera likho', { what: 'swap', find: 'Ravi', put: 'Meera', all: false }],
    ['add a list: milk, eggs and bread', { what: 'lines', lines: ['Milk', 'Eggs', 'Bread'].map((text) => ({ text, style: 'bullet' })) }], ['write a numbered list with tea, coffee', { what: 'lines', lines: ['Tea', 'Coffee'].map((text) => ({ text, style: 'number' })) }], ['add the heading Costs', { what: 'lines', lines: [{ text: 'Costs', style: 'heading' }] }],
    ['make a table with item and price: rent 12000, food 8000', { what: 'table', rows: [['Item', 'Price'], ['Rent', '12000'], ['Food', '8000']] }], ['save it as a pdf', { what: 'pdf' }],
  ]);
  assert.deepEqual(order('put the table into the letter', 'winword', 'excel'), { what: 'table2paper' }); assert.equal(order('put the table into the letter', 'winword'), null);
});
test('PowerPoint', () => {
  all(['powerpnt'], [['write the notes: thank the team first', { what: 'notes', text: 'Thank the team first' }], ['notes mein team ko thank you likho', { what: 'notes', text: 'Team ko thank you' }], ['make the slides blue', { what: 'theme', look: 'blue' }], ['use a dark theme', { what: 'theme', look: 'dark' }], ['make the title red', { what: 'slidelook', where: 'title', colour: '#C00000' }], ['new presentation', { what: 'new' }]]);
  assert.deepEqual(order('put the chart from Excel on the slide', 'powerpnt', 'excel'), { what: 'chart2slide' }); assert.equal(order('put the chart from Excel on the slide', 'powerpnt'), null);
});
test('Not one of these: another program in front, a second order hidden in it, words that belong to somebody else', () => {
  for (const [s, app] of [['make the slides blue', 'chrome'], ['freeze the header', 'winword'], ['replace Ravi with Meera', 'chrome'], ['add a list: milk, eggs', 'excel']] as const) { const o = order(s, app) as { what?: string } | null; assert.ok(!['theme', 'freeze', 'swap', 'lines'].includes(o?.what ?? ''), `${s} in ${app}`); }
});
test('several orders in one sentence: no name swallows the next one, and none is dropped without a word', () => {
  const col = { what: 'column', make: 'percent', by: 18, name: 'GST' }, by = (n: string): object => ({ do: 'work', what: 'order', by: n }), red = { what: 'slidelook', where: 'title', colour: '#C00000' };
  all(['excel'], [['add a column with 18 percent tax called GST and sort it by price and make a chart', [col, by('price'), { do: 'work', what: 'graph' }]], ['Add a column with price times quantity, sort it by amount and add up the total amount', [{ what: 'column', make: 'multiply', of: 'price', with: 'quantity', name: 'Amount' }, by('amount'), { do: 'work', what: 'sum', of: 'total amount' }]], ['new sheet called July costs, freeze the header and colour everything over 100 red', [{ what: 'page', name: 'July costs' }, { what: 'freeze', on: true }, { what: 'rule', test: 'over', value: 100, colour: 'red' }]], ['add a new sheet called Food and rent', { what: 'page', name: 'Food and rent' }]]);
  all(['powerpnt'], [['make a new slide called Costs with three points: rent, food and travel and make the title red', [{ do: 'work', what: 'leaf', title: 'Costs', points: ['Rent', 'Food', 'Travel'] }, red]], ['new slide called Food and drink and make the title red', [{ do: 'work', what: 'leaf', title: 'Food and drink' }, red]], ['make a new slide called Costs, make the title red and write the notes: thank the team', [{ do: 'work', what: 'leaf', title: 'Costs' }, red, { what: 'notes', text: 'Thank the team' }]]]);
  all(['winword'], [['write a heading Costs and add a list: rice, milk and tea and save it as trip in Documents', [{ what: 'lines', lines: [{ text: 'Costs', style: 'heading' }] }, { what: 'lines', lines: ['Rice', 'Milk', 'Tea'].map((text) => ({ text, style: 'bullet' })) }, { do: 'saveAs', name: 'trip', folder: 'Documents' }]], ['add the title How to make a cake', { what: 'lines', lines: [{ text: 'How to make a cake', style: 'title' }] }]]);
  // One part that nobody understands: nothing of the sentence is done here, the whole of it goes to the chat model.
  assert.equal(order('add a new sheet called July and make the header dance', 'excel'), null); assert.equal(order('new slide called Costs and make the picture jump', 'powerpnt'), null); assert.equal(order('add the title Trip to Goa and make the letter sing', 'winword'), null); assert.equal(order('add a column with 18 percent tax called GST and sort it by magic and make the header dance', 'excel'), null);
  // The words of a letter stay whole.
  assert.equal(order('type Dear Ravi and make the best of it', 'winword') && JSON.stringify(order('type Dear Ravi and make the best of it', 'winword')).includes('Dear Ravi and make the best of it'), true);
});

test('"by price" means the column with the figures, not one with words that has "price" in its name', () => {
  const t = (...cols: [string, 'number' | 'text'][]): TableFacts => ({ head: true, top: 1, left: 1, right: cols.length, from: 2, to: 6, end: 6, feet: [], cols: cols.map(([name, kind], i) => ({ c: i + 1, name, kind })) } as unknown as TableFacts), is = (x: TableFacts, name: string) => named(x, name).name;
  const trip = t(['Goa trip expense', 'text'], ['Price basis', 'text'], ['Estimated cost (₹)', 'number']); assert.equal(is(trip, 'price'), 'Estimated cost (₹)'); assert.equal(is(trip, 'cost'), 'Estimated cost (₹)'); assert.equal(is(trip, 'price basis'), 'Price basis', 'the whole name still finds it');
  assert.equal(is(t(['Item', 'text'], ['Price note', 'text'], ['Price per day', 'number']), 'price'), 'Price per day'); assert.equal(is(t(['Item', 'text'], ['Price group', 'text']), 'price'), 'Price group', 'no figures at all: as before'); assert.throws(() => named(t(['Item', 'text'], ['Price basis', 'text'], ['Cost', 'number'], ['Fare', 'number']), 'price'), /More than one|no column/);
});
