import assert from 'node:assert/strict';
import { test } from 'node:test';
import { asText, factsIn, LONGEST, MOST } from '../../web/src/lib/facts.ts';

test('a text about somebody becomes single facts in the right place, and nothing is made up', () => {
  const r = factsIn('\uFEFFI study architecture\r\n\r\n# My family\n- My sister is called Maya\n* My sister is called Maya\n2) Dad cooks on Sundays\n---\n**Projects**\n- [ ] A treehouse\nHow to answer:\nKeep it **short**\nok');
  assert.equal(r.more, 0); assert.deepEqual(r.facts, [{ text: 'I study architecture', area: 'about' }, { text: 'My sister is called Maya', area: 'people' }, { text: 'Dad cooks on Sundays', area: 'people' }, { text: 'A treehouse', area: 'projects' }, { text: 'Keep it short', area: 'corrections' }]);
  assert.deepEqual(factsIn('  \n---\n# Only a heading'), { facts: [], more: 0 }); assert.equal(factsIn('My flat: second floor').facts[0]!.text, 'My flat: second floor');
});
test('long texts are cut between sentences, and what does not fit is counted, never silently dropped', () => {
  const long = factsIn('I like walking by the sea in the evening. '.repeat(40)); assert.ok(long.facts.every((f) => f.text.length <= LONGEST)); assert.ok(factsIn('x'.repeat(2000)).facts.every((f) => f.text.length <= LONGEST));
  const many = factsIn(Array.from({ length: MOST + 7 }, (_, i) => `Fact number ${i}`).join('\n')); assert.equal(many.facts.length, MOST); assert.equal(many.more, 7);
});
test('what is copied out can be put in again', () => { const f = factsIn('I live by the sea\n# People\nMaya is my sister\n# Routines\nI run every morning\n# What you like\nTea\n# Projects\nA boat\n# Things you corrected\nSay it shorter').facts; assert.equal(f.length, 6); assert.equal(new Set(f.map((x) => x.area)).size, 6); assert.deepEqual(new Set(factsIn(asText(f)).facts.map((x) => JSON.stringify(x))), new Set(f.map((x) => JSON.stringify(x)))); });
