import assert from 'node:assert/strict';
import { test } from 'node:test';
import { figure, spot } from '../../server/office/paper.ts';

const put = (tail: string, fig = '78300'): string => { const s = spot({ tail }, fig), a = tail.length - s.back; assert.equal(tail.slice(a - s.was.length, a), s.was); return tail.slice(0, a) + s.text + tail.slice(a + s.take); };
test('a figure goes where the sentence waits for it', () => {
  for (const [a, b] of [
    ['Dear Ravi the whole trip costs', 'Dear Ravi the whole trip costs 78300'], ['Dear Ravi, the whole trip costs.', 'Dear Ravi, the whole trip costs 78300.'], ['The trip costs. See you soon.', 'The trip costs 78300. See you soon.'], ['The total is for five days.', 'The total is 78300 for five days.'],
    ['It comes to Rs. and that is fine.', 'It comes to Rs. 78300 and that is fine.'], ['It comes to ₹ for all of us', 'It comes to ₹78300 for all of us'], ['We need ____ by Friday.', 'We need 78300 by Friday.'], ['We need .......', 'We need 78300'], ['The bill is [amount], thanks.', 'The bill is 78300, thanks.'], ['Pay XXX now', 'Pay 78300 now'],
    ['Hello Ravi', 'Hello Ravi 78300'], ['See you soon!', 'See you soon 78300!'], ['', '78300'], ['The total is\n\n', 'The total is 78300\n\n'], ['Old total is 5.\nThe new total is.\n', 'Old total is 5.\nThe new total is 78300.\n'], ['The total cost of the trip is high.', 'The total cost of the trip is high 78300.'], ['kul kharcha hai.', 'kul kharcha hai 78300.'], ['It has 5 parts.', 'It has 5 parts 78300.'],
  ] as const) assert.equal(put(a), b, a);
  assert.equal(put('The total is $', '$ 5'), 'The total is $5');
});
test('the figure as the sheet shows it', () => { assert.equal(figure('₹ 78,300.00', 78300), '₹ 78,300.00'); assert.equal(figure('78300', 78300), '78300'); assert.equal(figure('=1+1', 2), '2'); assert.equal(figure('see http://x', 2.005), '2.01'); assert.equal(figure('####', 960), '960'); });
