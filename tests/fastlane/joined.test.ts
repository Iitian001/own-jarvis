/** What the join of two lines of work must keep: long texts are not called unfinished, and the page from before is not taken for the new one. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Look } from '../../shared/index.ts';
import { fieldHolds, loaded } from '../../server/fastlane/pages.ts';
import type { ScreenControl } from '../../server/screen/control.ts';
import { autoAnswer } from '../helpers.ts';
import { chats, run } from '../screen/web-rig.ts';

const field = (value: string): Look => ({ epoch: 1, at: 0, lane: 'desktop', app: 'notepad.exe', title: 'a', controls: [{ ref: 'd1', role: 'edit', name: 'Text editor', value, focused: true, box: [0, 0, 1, 1] }] });
test('a look shows 200 letters of a field: a long text that was typed right is not "not finished"', () => {
  const long = 'Milk and bread, rice and dal. '.repeat(12), cut = long.slice(0, 200) + '…', want = { name: 'Text editor', text: long, replace: true };
  assert.ok(fieldHolds(field(cut), want)); assert.ok(!fieldHolds(field('x' + cut.slice(1)), want), 'other words at the start'); assert.ok(!fieldHolds(field(long.slice(0, 150)), want), 'the end is missing');
  assert.ok(!fieldHolds(field('Milk and…'), want), 'a … that was typed is no cut'); assert.ok(fieldHolds(field(cut), { text: 'one more line', replace: false }), 'added below what a look shows');
  assert.ok(fieldHolds(field('Say “hi” – now'), { text: 'Say "hi" - now', replace: true }), 'quotes and dashes a program makes round');
});

const at = (url: string, names: string[] = ['Home']): Look => ({ epoch: 1, at: 0, lane: 'desktop', app: 'chrome.exe', title: 'Page', url, controls: names.map((name, i) => ({ ref: `d${i}`, role: 'link', name, box: [0, 100 + i * 30, 80, 20] })) });
const control = (look: () => Look, ms = 2500): ScreenControl => ({ pageWaitMs: ms, look: async () => look() }) as unknown as ScreenControl;
test('the page from before is not the new page; a site may send the browser on', async () => {
  const signal = new AbortController().signal, old = 'https://old.example/';
  await assert.rejects(loaded(control(() => at(old)), 'https://new.example/', signal, 'desktop', old), /Not finished: .*did not load/);
  assert.equal(await loaded(control(() => at('https://login.example.org/')), 'https://new.example/', signal, 'desktop', old), undefined);
  assert.match(await loaded(control(() => at('https://new.example/', []), 400), 'https://new.example/', signal, 'desktop', old) ?? '', /cannot see yet/); assert.equal(await loaded(control(() => at('https://new.example/', [])), 'https://new.example/', signal, 'desktop', old, true), undefined, 'in the middle of a job the address is enough');
});

test('in a real Edge an emptied search box first reads as something else: the message to a second person still goes, once, after one question', () => run(async (r) => {
  const a = chats(r, 'whatsapp'), first = autoAnswer(r.app, false), no = await r.say('message Rahul on whatsapp saying hello'); assert.ok(!no.ok); first.off();
  const orig = r.d.do.bind(r.d); let emptied = 0; r.d.do = async (steps, m) => { const x = await orig(steps, m); return steps[0]!.do === 'set' && !steps[0]!.add && steps[0]!.text === '' && !emptied++ ? { ok: false, done: 0, fail: { err: 'value_differs', at: 0 } } : x; };
  const q = autoAnswer(r.app, true), x = await r.say('message Rohan on whatsapp saying See you at 6'); q.off(); assert.ok(x.ok, JSON.stringify(x)); assert.equal(emptied >= 1, true, 'the box was not emptied'); assert.equal(q.length, 1); assert.equal(a.sent.length, 1, JSON.stringify(a.sent));
}));
