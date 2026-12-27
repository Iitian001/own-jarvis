/** Several orders in one breath, and a sentence that changes its mind. Words only, then on the pretend desk. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Ctx } from '../../server/fastlane/grammar.ts';
import { orders, settled } from '../../server/fastlane/orders.ts';
import { autoAnswer } from '../helpers.ts';
import { run } from '../screen/web-rig.ts';

const x = { apps: ['Notepad', 'Calculator', 'Google Chrome'], open: [{ hwnd: '1', app: 'chrome.exe', names: ['Google Chrome'] }], people: () => [], files: [], prefer: () => undefined, own: [] } as unknown as Ctx;
test('one breath is cut into the orders it holds, and only when every piece is one', () => {
  assert.deepEqual(orders('Open iso republic dot com, search for waterfall, open the third picture and download it as blue lake.', x), ['Open iso republic dot com', 'search for waterfall on this site', 'open the third picture', 'download it as blue lake']);
  assert.deepEqual(orders('On the bottom right write call Sam at six, on the bottom left scroll down, and pause the one on the top right.', x), ['On the bottom right write call Sam at six', 'on the bottom left scroll down', 'pause the one on the top right']);
  assert.deepEqual(orders('On the bottom right right dinner at seven. On the bottom left scroll down and on the top right search for waterfall.', x), ['On the bottom right right dinner at seven', 'On the bottom left scroll down', 'on the top right search for waterfall'], 'as the ear writes it');
  assert.equal(orders('open the map of Tokyo on the top left, open bbc.com on the top right and Notepad on the bottom right', x), undefined, 'new windows for several sides are one job (sides.ts)');
  assert.deepEqual(orders('isorepublic.com kholo, waterfall search karo aur teesri photo kholo', x), ['isorepublic.com kholo', 'is site pe waterfall search karo', 'teesri photo kholo']);
  assert.deepEqual(orders('Rename it to old lake, move it to Pictures and open it', x), ['Rename it to old lake', 'move it to Pictures', 'open it']);
});
test('text that is written, questions, and pieces nobody knows stay whole', () => {
  for (const s of ['write buy milk and open the door', 'open notepad and type hello and scroll down', 'on the left write open the map and scroll down', 'open the downloads and tell me a joke', 'click download and send it to Sam', 'should I open notepad and scroll down?', 'remind me to open notepad and scroll down', 'fill the form: name Sam, open the door', 'open notepad']) assert.equal(orders(s, x), undefined, s);
});
test('work for the model stays whole: a letter, something about dogs, a tool of a program', () => {
  for (const s of ['open notepad and write a letter to my boss', 'open notepad and write something about dogs', 'open notepad and type hello and send it', 'open notepad and type hello then save it as notes and send it to Rahul', 'open paint and pick the brush in red', 'open YouTube, search, scroll, play the first, back, play the second, search again, close the tab']) assert.equal(orders(s, x), undefined, s);
});
test('what was taken back in the middle goes, the rest stays word for word', () => {
  const l: [string, string][] = [['Open the third picture and download it as green hills, no wait, call it blue lake.', 'Open the third picture and download it as blue lake.'], ['download it as green hills. No, wait. Call it blue lake.', 'download it as blue lake.'], ['download it as green hills. No weight, call it blue lake.', 'download it as blue lake.'], ['change the city to Pune, no wait, Jaipur', 'change the city to Jaipur'], ['open BBC, sorry, open the map of Paris', 'open the map of Paris'], ['pause the video and open BBC, no no, open CNN', 'pause the video and open CNN'], ['set the timer for five minutes, I mean ten minutes', 'set the timer for ten minutes'], ['download it as green hills no wait call it blue lake', 'download it as blue lake'], ['download it as green hills, nahi ruko, call it blue lake', 'download it as blue lake']];
  for (const [a, b] of l) assert.equal(settled(a), b);
});
test('no change of mind is guessed: in text that is written, at the start, or when it is not clear what was meant', () => {
  for (const s of ['write no wait for me', 'type I am sorry, call it off', 'no wait', 'open the song sorry', 'play I mean it', 'search for wait no more', 'tell Sam, sorry, I am late', 'scroll down, no wait, call it blue lake']) assert.equal(settled(s), s);
});
test('each piece runs like a sentence of its own: in turn, with its own question, and the first that fails ends it', { timeout: 60_000 }, () => run(async (r) => {
  const got: string[] = [], sent: string[] = []; r.b.add('https://practice.example/', 'Practice', (put) => { for (let i = 0; i < 30; i++) put(`t${i}`, 'text', `Line ${i}`, [700, 20 + i * 20, 200, 18]); put('a', 'edit', 'City', [40, 80, 300, 30], { onSet: () => { got.push('city'); } }); put('b', 'button', 'Show more', [40, 130, 100, 30], { on: () => { got.push('more'); } }); put('s', 'button', 'Send order', [40, 180, 100, 30], { on: () => { sent.push('x'); } }); });
  const a = await r.say('write Pune in the city box, and click show more'); assert.equal(a.ok, true, a.say); assert.deepEqual(got, ['city', 'more']);
  const q = autoAnswer(r.app, false), b = await r.say('click show more, click send order and click show more'); q.off(); assert.equal(q.length, 1); assert.equal(b.ok, false); assert.match(b.say!, /^I did the first one of 3\. .*did not do it/); assert.deepEqual(sent, []); assert.equal(got.filter((g) => g === 'more').length, 2, 'nothing after the no');
}));
