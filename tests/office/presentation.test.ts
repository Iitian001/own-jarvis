/** `make_presentation` with a pretend PowerPoint: what the model wrote ends up on the slides, nothing of the owner is replaced, and a part that is missing is said. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { deckInput, paperInput, paperOps, slideOps, tableInput } from '../../server/office/module.ts';
import { freeFile } from '../../server/tools/free-file.ts';
import { tempDir } from '../helpers.ts';

const T = { kind: 'title', x: 40, y: 30, w: 880, h: 60, text: 'Why' }, plan = (items: object[], more: object = {}): object => ({ title: 'Attention', name: 'attention', slides: [{ items, ...more }] });
test('a slide goes to the helper as it was drawn; only what holds for all slides is filled in', () => {
  const a = deckInput.parse({ ...plan([T, { kind: 'round', x: 1, y: 2, w: 3, h: 4, text: 'a', colour: '#111111' }, { kind: 'arrow', x: 1, y: 2, x2: 3, y2: 4, colour: '#222222' }], { notes: 'Say it.' }), base: { back: '#000000', colour: '#FFFFFF', font: 'Aptos', titleFont: 'Georgia' } }), [s, n] = slideOps(a.slides[0]!, a.base, 3) as [{ at: number; back: string; items: Record<string, unknown>[] }, object];
  assert.deepEqual([s.at, s.back, s.items[0]!.font, s.items[0]!.colour, s.items[1]!.font, s.items[1]!.colour], [3, '#000000', 'Georgia', '#FFFFFF', 'Aptos', '#111111']); assert.ok(!('font' in s.items[2]!)); assert.deepEqual(n, { op: 'notes', text: 'Say it.' }); assert.ok(!('back' in slideOps(a.slides[0]!)[0]!), 'without a word about it nothing is chosen');
});
test('what cannot be drawn is refused before PowerPoint opens', () => {
  const bad = (...q: object[]): boolean => !deckInput.safeParse(plan(q)).success; assert.ok(!bad(T));
  for (const q of [{ ...T, w: undefined }, { ...T, text: ' ' }, { ...T, colour: 'red' }, { kind: 'arrow', x: 1, y: 1, colour: '#000000' }, { kind: 'table', x: 1, y: 1, w: 9, h: 9, rows: [['a', 'b'], ['c']] }, { kind: 'picture', x: 1, y: 1, w: 9, h: 9 }, { ...T, x: 5000 }, { kind: 'macro', x: 1, y: 1 }]) assert.ok(bad(q), JSON.stringify(q)); assert.ok(bad(T, T), 'two titles');
});
test('the file gets a free name inside the folder, whatever the name is', () => {
  const dir = tempDir(); assert.equal(freeFile(dir, 'attention.pptx', '.pptx'), path.join(dir, 'attention.pptx')); fs.writeFileSync(path.join(dir, 'attention.pptx'), 'mine'); assert.equal(freeFile(dir, 'attention', '.pptx'), path.join(dir, 'attention (2).pptx'));
  for (const n of ['..\\..\\x', 'C:/a/b', '...', 'con', 'a\u0000b']) assert.equal(path.dirname(freeFile(dir, n, '.pptx')), dir, n); assert.equal(path.basename(freeFile(dir, 'con', '.pptx')), 'My con.pptx');
});
test('a table for Excel: figures and names as they are, and what is no table is refused before Excel opens', () => {
  const rows = [['Item', 'Cost'], ['Train', 1660], ['Food', 2400]], ok = (more: object): boolean => tableInput.safeParse({ name: 'prices', rows, ...more }).success;
  assert.deepEqual(tableInput.parse({ name: 'prices', rows }).rows, rows); assert.ok(ok({ sort: { by: 'Cost', down: true }, total: 'Cost', chart: { of: 'Cost' } }));
  for (const no of [{ name: ' ' }, { rows: [['Item', 'Cost']] }, { rows: [['Item', 'Cost'], ['Train']] }, { rows: [['Item', ''], ['Train', 1]] }, { rows: [[1, 2], [3, 4]] }, { chart: { of: 'Cost', kind: 'cake' } }]) assert.ok(!ok(no), JSON.stringify(no));
});
test('a document for Word: its parts go there in order, a few at a time, tables on their own; what is no document is refused before Word opens', () => {
  const parts = [{ style: 'title', text: 'Plan' }, { text: 'One.' }, { style: 'heading', text: 'Costs', page: true, colour: '#123456' }, { rows: [['Item', 'Cost'], ['Rent', '1']] }, { style: 'bullet', text: 'Last' }], ok = (more: object): boolean => paperInput.safeParse({ name: 'plan', parts, ...more }).success;
  assert.deepEqual(paperOps(paperInput.parse({ name: 'plan', parts }).parts), [{ op: 'write', lines: [{ text: 'Plan', style: 'title' }, { text: 'One.', style: 'plain' }] }, { op: 'write', lines: [{ text: 'Costs', style: 'heading', page: true, colour: '#123456' }] }, { op: 'table', rows: [['Item', 'Cost'], ['Rent', '1']], head: true }, { op: 'write', lines: [{ text: 'Last', style: 'bullet' }] }]);
  for (const no of [{ name: ' ' }, { parts: [] }, { parts: [{ text: ' ' }] }, { parts: [{ text: 'a', rows: [['a'], ['b']] }] }, { parts: [{ rows: [['a', 'b'], ['c']] }] }, { parts: [{ rows: [['a'], ['b']], page: true }] }, { parts: [{ text: 'a', colour: 'red' }] }]) assert.ok(!ok(no), JSON.stringify(no));
});
