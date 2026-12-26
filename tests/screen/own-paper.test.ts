/** A document in Notepad or WordPad that Jarvis did not begin is the owner's: the rules one by one, without a desk. The ways to typing: tests/fastlane/own-paper.test.ts. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { edited, wrote } from '../../server/screen/control.ts';
import { gateAction, review, theirs, type Policy } from '../../server/screen/review.ts';
import { nothing, type Found, type Step } from '../../server/screen/types.ts';

const ENV = 'TOKEN=Quokka-Marzipan-4711\nDB_PASS=Xylophone-99';
const doc = (o: Partial<Found> = {}): Found => ({ ...nothing('desktop', 'notepad.exe', '.env - Notepad'), role: 'document', name: 'Text editor', labels: ['Text editor'], editable: true, multiline: true, opaque: false, id: '7', value: 'TOKEN=…', content: `  Text editor: ${ENV}`, ...o });
const button = (name: string): Found => doc({ role: 'button', name, labels: [name], editable: false, id: '9', program: { path: 'C:\\Program Files\\WindowsApps\\Notepad\\Notepad.exe', pkg: 'Microsoft.WindowsNotepad_8wekyb3d8bbwe' } });
type Paper = NonNullable<Policy['paper']>;
const other: Paper = { whose: 'other', here: true }, mine: Paper = { whose: 'mine', here: true }, empty: Paper = { whose: 'empty', here: true, fresh: true };
const P = (by: Policy['by'], paper: Paper | undefined, ownerText = 'write hello and save it, then paste', more: Partial<Policy> = {}): Policy => ({ ownerText, by, ownPort: 4747, ...(paper ? { paper } : {}), ...more });
const v = (s: Step, f: Found, p: Policy): string => { const r = review(s, f, p); return r.level === 'ask' ? `ask:${r.kind}:${r.why}` : r.level; };
const type = (text: string, more: Partial<Extract<Step, { do: 'type' }>> = {}): Step => ({ do: 'type', text, ...more }), key = (chord: string): Step => ({ do: 'keys', chord }), press: Step = { do: 'press', at: { ref: 'd9' } };

test('typing: the owner\'s own words go to the cursor of their document; nobody else writes there, and nothing of theirs is replaced, without a yes', () => {
  assert.equal(v(type('hello'), doc(), P('owner', other)), 'go'); assert.match(v(type('hello'), doc(), P('model', other)), /^ask:unclear:this writes into a document of yours/); assert.match(v(type('hello'), doc(), P('macro', other)), /^ask:unclear:this writes into a document of yours/);
  for (const by of ['owner', 'model', 'macro'] as const) { assert.match(v(type('hello', { into: { ref: 'd7' } }), doc(), P(by, other)), /^ask:unclear:this would replace text in a document of yours/, by); assert.match(v(type('hello'), doc(), P(by, other, undefined, { marked: true })), /^ask:unclear:this would replace text in a document of yours/, by); }
  assert.match(v(type('hello', { into: { ref: 'd7' }, replace: false }), doc(), P('model', other)), /^ask:unclear:this writes into/); assert.equal(v(type('hello', { into: { ref: 'd7' }, replace: false }), doc(), P('owner', other)), 'go', 'added at the end, by the owner\'s word');
  for (const by of ['owner', 'model', 'macro'] as const) for (const paper of [mine, empty]) { assert.equal(v(type('hello'), doc(), P(by, paper)), 'go'); assert.equal(v(type('hello', { into: { ref: 'd7' } }), doc(), P(by, paper)), 'go'); assert.equal(v(type('hello'), doc(), P(by, paper, undefined, { marked: true })), 'go'); }
  assert.equal(v(type('hello'), doc({ name: 'Find', role: 'edit', id: '8' }), P('model', { whose: 'other', here: false })), 'go', 'the search box of the same window is not the document');
});
test('keys: saving over it, taking marked text away, and anybody else marking all of it or changing it', () => {
  for (const by of ['owner', 'model', 'macro'] as const) { assert.match(v(key('ctrl+s'), doc(), P(by, other)), /^ask:unclear:this saves over a document of yours/, by); assert.match(v(key('ctrl+s'), doc(), P(by, { whose: 'other', here: false })), /^ask:unclear:this saves over/, 'also with the cursor in the search box'); assert.equal(v(key('ctrl+s'), doc(), P(by, mine)), 'go'); assert.equal(v(key('ctrl+s'), doc(), P(by, empty)), 'go'); }
  assert.equal(v(key('ctrl+a'), doc(), P('owner', other)), 'go'); assert.match(v(key('ctrl+a'), doc(), P('model', other)), /^ask:unclear:this marks all the text of a document of yours/); assert.equal(v(key('ctrl+a'), doc(), P('model', mine)), 'go');
  for (const k of ['ctrl+v', 'enter', 'shift+enter', 'tab', 'space']) assert.match(v(key(k), doc(), P('owner', other, undefined, { marked: true })), /^ask:unclear:this takes away the marked text/, k);
  for (const k of ['ctrl+x', 'backspace', 'delete', 'ctrl+backspace', 'ctrl+delete']) assert.match(v(key(k), doc(), P('owner', other, undefined, { marked: true })), /^ask:delete:this takes away the marked text/, k);
  for (const k of ['ctrl+v', 'ctrl+x', 'backspace', 'delete', 'ctrl+backspace', 'tab', 'space', 'ctrl+z', 'ctrl+y']) assert.match(v(key(k), doc(), P('model', other)), /^ask:unclear:this changes a document of yours/, k);
  assert.equal(v(key('backspace'), doc(), P('owner', other)), 'go', 'the owner\'s own key at the cursor'); assert.equal(v(key('ctrl+v'), doc(), P('owner', other)), 'go'); assert.equal(v(key('ctrl+v'), doc(), P('model', mine, undefined, { marked: true })), 'go'); assert.equal(v(key('ctrl+t'), doc(), P('model', other)), 'go', 'a new tab changes nothing of theirs');
  assert.equal(v(key('ctrl+c'), doc(), P('model', other)), 'go');
});
test('buttons: throwing unsaved work away and replacing always ask, and offer no "always allow"', () => {
  for (const n of ["Don't save", 'Don’t save', 'Dont save']) { const r = review(press, button(n), P('owner', { whose: 'other', here: false })); assert.ok(r.level === 'ask' && r.kind === 'delete' && !r.trust && !r.group, n); }
  for (const n of ['Replace', 'Replace all']) { const r = review(press, button(n), P('model', { whose: 'other', here: false })); assert.ok(r.level === 'ask' && /replaces text in a document of yours/.test(r.why) && !r.trust && !r.group, n); assert.ok(review(press, button(n), P('model', { whose: 'mine', here: false })).level === 'ask', 'in its own document it asks as any button it does not know'); }
});
test('a question about the owner\'s document never repeats what stands in it; the yes is still tied to it', () => {
  const ask = (p: Policy, f = doc()) => { const r = review(key('ctrl+s'), f, p); assert.equal(r.level, 'ask'); return gateAction(key('ctrl+s'), f, r as Extract<typeof r, { level: 'ask' }>, p); };
  const a = ask(P('owner', other)), b = ask(P('owner', other), doc({ content: '  Text editor: something else' })); assert.ok(!/Quokka|Xylophone|Filled in now/.test(a.preview), a.preview); assert.match(a.preview, /Why I ask: this saves over a document of yours that I did not write/); assert.notEqual(a.binding, b.binding, 'another text, another yes');
  assert.ok(theirs(P('owner', other)) && theirs(P('owner', empty)) && !theirs(P('owner', mine)) && !theirs(P('owner', undefined)));
  const web = { ...doc({ lane: 'browser', app: 'Jarvis browser', url: 'https://shop.example/', role: 'button', name: 'Send', labels: ['Send'], editable: false, content: '  Message: hi' }) }, r = review(press, web, P('model', undefined)); assert.equal(r.level, 'ask'); assert.match(gateAction(press, web, r as Extract<typeof r, { level: 'ask' }>, P('model', undefined)).preview, /Filled in now:\n {2}Message: hi/, 'forms elsewhere are shown as before');
});
test('what Jarvis wrote is read back, and only the old text with exactly that step in it counts as its own', () => {
  assert.ok(wrote('', 'hello', 'hello')); assert.ok(wrote('milk', 'milk, bread', ', bread')); assert.ok(wrote('milk and eggs', 'milk, bread and eggs', ', bread')); assert.ok(wrote('aa', 'aaa', 'a')); assert.ok(wrote('hello world', 'hello word', 'word'), 'over marked text'); assert.ok(wrote('all of it', 'new', 'new')); assert.ok(wrote('\n', 'hello\n', 'hello'), 'an editor that ends every text with a line end');
  assert.ok(!wrote('milk', `${ENV} bread`, ' bread'), 'another text that only ends the same'); assert.ok(!wrote('', `${ENV}hello`, 'hello')); assert.ok(!wrote('milk', 'milk, bread and more', ', bread')); assert.ok(!wrote('milk', 'bread', ', bread')); assert.ok(!wrote('milk', 'mi', 'lk'));
  assert.ok(edited('milk', 'milk 42')); assert.ok(edited('milk and eggs', 'milk eggs')); assert.ok(edited('milk', '')); assert.ok(edited('', 'pasted')); assert.ok(!edited('milk', ENV)); assert.ok(!edited('milk and eggs', 'milk or rice'));
});
