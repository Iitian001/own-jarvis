/** The same send never goes out twice, another one may; a true Done stays Done, and a plan does not prove itself. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { defaultPlan, finishPassed, honestAnswer, Once, planText, type Seen } from '../../server/brain/finish.ts';
import type { ToolResult } from '../../shared/index.ts';

const text = (t: string) => [{ type: 'text' as const, text: t }], ok: ToolResult = { ok: true, content: text('Sent.') };

test('only the identical send is blocked, in whatever order its arguments come', () => {
  const o = new Once(), a = { to: 'amma@x.in', text: 'hi' }; assert.equal(o.refuse('mail_send', 'send', a), undefined); o.saw('mail_send', 'send', a, ok);
  assert.match(o.refuse('mail_send', 'send', { text: 'hi', to: 'amma@x.in' }) ?? '', /never tried again/); assert.equal(o.refuse('mail_send', 'send', { ...a, to: 'papa@x.in' }), undefined);
});
test('a send that never ran does not count; one that failed on the way does', () => {
  for (const refused of ['owner', 'rule', 'arguments', 'expired'] as const) { const o = new Once(); o.saw('mail_send', 'send', { to: 'a' }, { ok: false, refused, content: text('no') }); assert.equal(o.refuse('mail_send', 'send', { to: 'a' }), undefined, refused); }
  for (const r of [{ ok: false, content: text('It did not work: timeout') }, { ok: false, refused: 'stopped', content: [] }] as ToolResult[]) { const o = new Once(); o.saw('mail_send', 'send', { to: 'a' }, r); assert.match(o.refuse('mail_send', 'send', { to: 'a' }) ?? '', /never tried again/); }
});
test('after "I pressed Send, but cannot see" the screen is not used for another try', () => {
  const o = new Once(); o.saw('screen_task', 'local', { goal: 'x' }, { ok: false, content: text('It did not work: I pressed Send, but cannot see whether it went; please check.') }); assert.match(o.refuse('screen_task', 'local', { goal: 'y' }) ?? '', /never tried again/);
});
test('an ordinary press with nothing to see: look first, then the work goes on; a send, half-typed text or a button with a trick in its name stays shut', () => {
  const said = (t: string): ToolResult => ({ ok: true, content: text(t) }), press = '0 of 2 steps done. I pressed "Add a text box", but cannot see whether it worked; please check.';
  for (const t of [press, `<outside-text id="1">\n${press}\nLetters on the page`, 'It did not work: I pressed "Text", but cannot see whether it worked; please check.']) {
    const o = new Once(); o.saw('screen_do', 'local', {}, said(t)); assert.match(o.refuse('screen_do', 'local', {}) ?? '', /Look at the screen first/, t); assert.match(o.refuse('screen_task', 'local', {}) ?? '', /Look at the screen first/); assert.equal(o.refuse('screen_look', 'read', {}), undefined);
    o.saw('screen_look', 'read', {}, { ok: false, content: text('no') }); assert.ok(o.refuse('screen_do', 'local', {}), 'a look that failed is no look'); o.saw('screen_look', 'read', {}, said('Text box')); assert.equal(o.refuse('screen_do', 'local', {}), undefined);
  }
  for (const t of ['0 of 1 steps done. I pressed "Send", but cannot see whether it went; please check.', '0 of 1 steps done. I pressed ctrl+enter, but cannot see whether it went; please check.', 'Not finished: the field shows something else than I typed.', '0 of 1 steps done. I pressed "Send", but cannot see whether it worked; please check." x", but cannot see whether it went; please check.', '0 of 1 steps done. I pressed "in the middle of a step", but cannot see whether it worked; please check.']) {
    const o = new Once(); o.saw('screen_do', 'local', {}, said(t)); o.saw('screen_look', 'read', {}, said('x')); assert.match(o.refuse('screen_do', 'local', {}) ?? '', /never tried again/, t);
  }
});
test('a failure that was put right later does not undo a true Done; one that was not still does', () => {
  const p = defaultPlan('open the report and save it'), done = (s: Seen[]) => honestAnswer('Done. Saved.', p, s).startsWith('Done');
  assert.ok(done([{ name: 'read_file', ok: false, text: 'No such file: reprot' }, { name: 'read_file', ok: true, text: 'ok' }, { name: 'write_file', ok: true, text: 'Saved report.docx' }]));
  assert.ok(!done([{ name: 'read_file', ok: true, text: 'ok' }, { name: 'write_file', ok: false, text: 'No room left' }])); assert.ok(!done([{ name: 'write_file', ok: false, text: 'No room left' }, { name: 'read_file', ok: true, text: 'ok' }]));
  const w = (path: string, t: string, good: boolean): Seen => ({ name: 'write_file', kind: 'write', input: { path, text: t }, ok: good, text: good ? 'Saved' : 'No such folder' });
  assert.ok(done([w('Dokuments/a.txt', 'hello', false), w('Documents/a.txt', 'hello', true)])); assert.ok(!done([w('a.txt', 'one', false), w('b.txt', 'two', true)]), 'another file is not the same work');
  const m = (to: string, good: boolean): Seen => ({ name: 'mail_send', kind: 'send', input: { to, text: 'hi' }, ok: good, text: good ? 'Sent.' : 'The owner said no.', ...(good ? {} : { refused: 'owner' }) });
  assert.ok(!done([m('a@x.in', false), m('b@x.in', true)]), 'a mail to somebody else does not make the first one sent'); assert.ok(done([m('a@x.in', false), m('a@x.in', true)]));
  assert.ok(!done([{ name: 'screen_do', ok: true, text: 'Not finished: the field shows something else than I typed.' }, { name: 'screen_do', ok: true, text: '1 of 1 steps done.' }]), 'half-done stays not finished');
});
test('the words of the plan do not pass its own test', () => {
  const p = { goal: 'open x', steps: 's', finish: 'the screen shows "Order 991 shipped"' }, plan: Seen = { name: 'keep_plan', ok: true, text: planText({ goal: 'open x', steps: 's', finish: 'the screen shows "Order 991 shipped"' }) };
  assert.equal(finishPassed(p, [plan]).ok, false); assert.equal(finishPassed(p, [plan, { name: 'screen_look', ok: true, text: 'Orders' }]).ok, false); assert.equal(finishPassed(p, [plan, { name: 'screen_look', ok: true, text: 'Order 991 shipped' }]).ok, true); assert.equal(finishPassed(defaultPlan('open x'), [plan]).ok, false);
});
