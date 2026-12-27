import assert from 'node:assert/strict';
import { test } from 'node:test';
import { decide } from '../../server/core/gate.ts';
import { freely, review } from '../../server/screen/review.ts';
import { nothing, type Step } from '../../server/screen/types.ts';
import { Settings, type ActionKind, type GateAction, type Labels, type SafetyState } from '../../shared/index.ts';

const A = (o: Partial<GateAction> = {}): GateAction => ({ tool: 't', args: {}, risk: 1, kind: 'local', reversible: true, preview: 'x', ...o });
const L = (o: Partial<Labels> = {}): Labels => ({ private: false, untrusted: false, sites: [], urls: [], ...o } as Labels), S = (o: Partial<SafetyState> = {}): SafetyState => ({ mode: 'ask', halted: false, ...o });
const few = { on: true, mine: true }, d = (a: Partial<GateAction>, l = L(), s = S(), f = few): string => decide(A(a), l, s, false, false, f).do;

test('the owner chose fewer questions: on from the start, and only the owner can change it', () => { assert.equal(Settings.parse({}).asks.few, true); });
test('own orders that can be taken back run at once', () => {
  assert.equal(d({ risk: 2, kind: 'write' }), 'run'); assert.equal(d({ risk: 3, kind: 'write', free: true }), 'run'); assert.equal(d({ risk: 3, kind: 'write' }), 'ask', 'not marked'); assert.equal(d({ risk: 2, kind: 'unclear', free: true }), 'run'); assert.equal(d({ risk: 2, kind: 'unclear', free: true }, L({ untrusted: true })), 'run');
});
test('deleting, sending, paying, passwords, commands and unknown things still ask, marked or not', () => {
  for (const kind of ['send', 'buy', 'delete', 'secret', 'shell'] as ActionKind[]) for (const risk of [1, 2, 3] as const) assert.equal(d({ risk, kind, free: true }), 'ask', kind);
  assert.equal(d({ risk: 2, kind: 'unclear' }), 'ask'); assert.equal(d({ risk: 3, kind: 'unclear', free: true }), 'ask'); assert.equal(d({ risk: 2, kind: 'write', reversible: false }), 'ask'); assert.equal(d({ risk: 2, kind: 'external' }), 'ask', 'a switch in the house can start anything');
});
test('not for work the owner did not start, not when text from outside is in use, not when it is switched off, locked or stopped', () => {
  assert.equal(d({ risk: 2, kind: 'write' }, L(), S(), { on: true, mine: false }), 'ask'); assert.equal(d({ risk: 2, kind: 'unclear', free: true }, L(), S(), { on: true, mine: false }), 'ask'); assert.equal(d({ risk: 2, kind: 'unclear', free: true }, L(), S(), { on: false, mine: true }), 'ask');
  assert.equal(d({ risk: 2, kind: 'write' }, L({ untrusted: true })), 'ask'); assert.equal(d({ risk: 3, kind: 'write', free: true }, L({ untrusted: true })), 'ask');
  assert.equal(d({ risk: 2, kind: 'unclear', free: true }, L(), S({ mode: 'locked' })), 'refuse'); assert.equal(d({ risk: 2, kind: 'unclear', free: true }, L(), S({ halted: true })), 'refuse'); assert.equal(d({ risk: 4, kind: 'write' }), 'refuse');
  assert.equal(d({ risk: 2, kind: 'unclear', free: true, flow: { egress: true }, target: { url: 'https://else.example/x' } }, L({ private: true, untrusted: true, sites: ['mail.example'] })), 'ask', 'private data to another site');
});
const F = (name: string, o: object = {}) => ({ ...nothing('desktop', 'some.exe', 'Some Program'), role: 'button', name, labels: name ? [name] : [], opaque: false, ...o }), press: Step = { do: 'press', at: { ref: 'a' } } as Step, P = { ownerText: 'do it', by: 'owner' as const, ownPort: 1 };
const free = (s: Step, f: ReturnType<typeof F>): string => { const v = review(s, f as never, P); return v.level === 'ask' ? (v.kind === 'unclear' && v.free ? 'free' : 'asks') : v.level; };
test('which buttons and keys are marked as free', () => {
  for (const n of ['Dark mode', 'Follow', 'Insert table', 'Add to cart', 'Export']) assert.equal(free(press, F(n)), 'free', n);
  for (const n of ['Delete', 'Empty Recycle Bin', 'Replace all', 'Overwrite', 'Send', 'Reply', 'Buy now', 'Pay', 'Uninstall', 'Restart now', 'Install', 'Run', 'Clear history', 'Sign in', 'OK', 'Yes', 'Löschen', 'Überweisen', '']) assert.equal(free(press, F(n)), 'asks', n || 'no name');
  assert.equal(free(press, F('Submit answers', { submits: 'form' })), 'asks'); assert.equal(free({ do: 'press', at: { x: 5, y: 5 } } as Step, F('Dark mode')), 'asks');
  for (const k of ['ctrl+b', 'ctrl+shift+m', 'ctrl+p']) assert.equal(free({ do: 'keys', chord: k }, F('x')), 'free', k);
  for (const k of ['ctrl+w', 'ctrl+q', 'alt+f4', 'ctrl+d', 'ctrl+n', 'ctrl+enter', 'delete', 'win+r', 'e', '#', 'ctrl+shift+delete']) assert.equal(free({ do: 'keys', chord: k }, F('x')), 'asks', k);
});
const RISKY = ['Destroy', 'Purge', 'Terminate instance', 'Drop table', 'Flush', 'Kill', 'Forget this device', 'Factory defaults', 'Top up', 'Recharge now', 'Add funds', 'Tip creator', 'Redeem', 'Reserve now', 'Complete reservation', 'Rent now', 'Hire', 'Request a ride', 'Liquidate', 'Reorder', 'Notify everyone', 'Broadcast', 'Ping', 'Dial', 'Video chat', 'Answer', 'Make public', 'Push to production', 'Release', 'Reboot', 'Power off', 'Stop server', 'Trust this computer', 'Link device', 'Disarm', 'Open garage', 'Finish exam', 'End meeting for all'];
test('words that pay, delete, reach other people or open something up are never marked as free', () => { for (const n of RISKY) assert.equal(free(press, F(n)), 'asks', n); });
test('starting a new mail only opens an empty one: no question, whoever picked the button', () => { for (const by of ['owner', 'model'] as const) for (const n of ['New email', 'New mail', 'Compose', 'Write a new email']) assert.equal(review(press, F(n) as never, { ...P, by }).level, 'go', n); for (const n of ['Email everyone', 'Send new email', 'Forward email']) assert.equal(free(press, F(n)), 'asks', n); });
test('a button the model picked: free in a program that only edits documents, in any other program only when the owner said its name', () => {
  const by = (name: string, ownerText: string, o: object = {}, s = press, picked = false): boolean => { const f = F(name, { app: 'titan.exe', program: { path: 'C:\\Titan\\Titan.exe' }, ...o }) as never, p = { ownerText, by: 'model' as const, ownPort: 1, picked }; return freely(review(s, f, p), s, f, p); };
  const office = { app: 'winword.exe', program: { path: 'C:\\Office\\WINWORD.EXE' } };
  assert.ok(by('Insert table', 'make it nice', office)); assert.ok(by('Dark mode', 'click dark mode')); assert.ok(!by('Dark mode', 'finish this for me'), 'nobody said it, and no list of words is ever complete');
  for (const n of [...RISKY, 'Zorble all', 'Escalate', 'Hand in']) assert.ok(!by(n, 'finish this for me'), n);
  assert.ok(by('Rotate', 'photo ghumane wala button dabao', {}, press, true), 'the owner ordered this one press'); for (const n of RISKY) assert.ok(!by(n, 'press the big button', {}, press, true), n); assert.ok(!by('Rotate', 'press the big button', { app: 'chrome.exe' }, press, true));
  assert.ok(!by('Dark mode', 'click dark mode', {}, { do: 'press', at: { ref: 'a' }, count: 2 } as Step)); assert.ok(!by('Insert table', 'make it nice', { app: 'chrome.exe', url: 'https://a.example/' }));
});
test('Excel: opening a cell and Enter in it are free for the owner, and only there', () => {
  const X = (o: object = {}) => ({ ...F('B5'), app: 'excel.exe', title: 'a - Excel', ...o }), edit = { role: 'edit', editable: true, automationId: 'CellEdit' };
  assert.equal(free({ do: 'keys', chord: 'f2' }, X() as never), 'free'); assert.equal(free({ do: 'keys', chord: 'enter' }, X(edit) as never), 'free'); assert.equal(free({ do: 'keys', chord: 'enter' }, X({ ...edit, automationId: 'Else' }) as never), 'asks'); assert.equal(free({ do: 'keys', chord: 'f2' }, F('x')), 'asks');
  assert.equal(free({ do: 'type', text: '7', into: { ref: 'a' } } as Step, X({ ...edit, value: '12' }) as never), 'asks', 'over something that stands there');
  const model = review({ do: 'keys', chord: 'enter' }, X(edit) as never, { ...P, by: 'model' }); assert.ok(model.level === 'ask' && !model.free);
});
test('PowerPoint: the next point and the next field of a slide are free for the owner, a comment never is', () => {
  const X = (name: string, o: object = {}) => ({ ...F(name), app: 'powerpnt.exe', title: 'a - PowerPoint', role: 'edit', editable: true, ...o }) as never;
  for (const k of ['enter', 'ctrl+enter']) {
    for (const n of ['Title 1', 'Subtitle 2', 'Content Placeholder 2', 'TextBox 5']) assert.equal(free({ do: 'keys', chord: k }, X(n)), 'free', `${k} ${n}`);
    for (const n of ['Comment', 'Reply', '@mention or reply', 'Slide comment', 'Start a conversation', 'Search', '']) assert.equal(free({ do: 'keys', chord: k }, X(n)), 'asks', `${k} ${n}`);
    assert.equal(free({ do: 'keys', chord: k }, X('Title 1', { automationId: 'CommentBox' })), 'asks'); assert.equal(free({ do: 'keys', chord: k }, X('Title 1', { app: 'other.exe' })), 'asks'); assert.notEqual(free({ do: 'keys', chord: k }, X('Title 1', { editable: false, role: 'none' })), 'free');
    const m = review({ do: 'keys', chord: k }, X('Title 1'), { ...P, by: 'model' }), over = review({ do: 'keys', chord: k }, X('Title 1'), { ...P, marked: true }); for (const v of [m, over]) assert.ok(v.level === 'ask' && !v.free, k);
  }
});
test('PowerPoint: a copy of a slide is free when the owner asked for one', () => {
  const X = { ...F('Slide 2'), app: 'powerpnt.exe', title: 'a - PowerPoint', role: 'item' } as never, v = (ownerText: string, by: 'owner' | 'model' = 'owner', f = X) => { const r = review({ do: 'keys', chord: 'ctrl+shift+d' }, f, { ...P, by, ownerText }); return r.level === 'ask' && !!r.free; };
  assert.ok(v('duplicate this slide')); assert.ok(v('make a copy of the slide')); assert.ok(!v('go to the next slide')); assert.ok(!v('do not copy this slide')); assert.ok(!v('duplicate this slide', 'model')); assert.ok(!v('duplicate this slide', 'owner', { ...(X as object), app: 'other.exe' } as never));
});
