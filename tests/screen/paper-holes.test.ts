/** Attacks on the rules for a document of the owner (tests/screen/own-paper.test.ts has the rules as they were meant): keys that write without being letters, and a drag. Without a desk; on a desk: tests/fastlane/paper-holes.test.ts. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { review, type Policy } from '../../server/screen/review.ts';
import { nothing, type Found, type Step } from '../../server/screen/types.ts';

const doc = (o: Partial<Found> = {}): Found => ({ ...nothing('desktop', 'notepad.exe', '.env - Notepad'), role: 'document', name: 'Text editor', labels: ['Text editor'], editable: true, multiline: true, opaque: false, id: '7', value: 'TOKEN=…', ...o });
const letter = (o: Partial<Found> = {}): Found => doc({ app: 'winword.exe', title: 'Letter - Word', name: 'Page 1 content', labels: ['Page 1 content'], value: 'Dear Asha', deep: true, ...o });
type Paper = NonNullable<Policy['paper']>;
const other: Paper = { whose: 'other', here: true }, mine: Paper = { whose: 'mine', here: true }, empty: Paper = { whose: 'empty', here: true, fresh: true };
const P = (by: Policy['by'], paper: Paper | undefined, more: Partial<Policy> = {}): Policy => ({ ownerText: 'tidy this up', by, ownPort: 4747, ...(paper ? { paper } : {}), ...more });
const v = (s: Step, f: Found, p: Policy): string => { const r = review(s, f, p); return r.level === 'ask' ? `ask:${r.kind}:${r.why}` : r.level; };
const key = (chord: string): Step => ({ do: 'keys', chord }), drag: Step = { do: 'drag', from: { x: 120, y: 120 }, to: { x: 300, y: 120 } };

test('F5 puts the time into a Notepad document and Shift+Tab changes its lines: they count as writing', () => {
  for (const k of ['f5', 'shift+tab']) {
    for (const by of ['model', 'macro'] as const) assert.match(v(key(k), doc(), P(by, other)), /^ask:unclear:this changes a document of yours that I did not begin/, `${k} ${by}`);
    for (const by of ['owner', 'model'] as const) assert.match(v(key(k), doc(), P(by, other, { marked: true })), /^ask:unclear:this takes away the marked text of a document of yours/, `${k} ${by} marked`);
    assert.equal(v(key(k), doc(), P('owner', other)), 'go', 'the owner\'s own key at the cursor'); for (const paper of [mine, empty]) assert.equal(v(key(k), doc(), P('model', paper, { marked: true })), 'go', 'Jarvis\'s own document');
    assert.equal(v(key(k), doc({ role: 'textbox', name: 'Find', id: '8' }), P('model', { whose: 'other', here: false }, { marked: true })), 'go', 'another field of that window');
  }
  assert.equal(v(key('f5'), { ...nothing('desktop', 'chrome.exe', 'News - Google Chrome'), url: 'https://news.example/' }, P('model', undefined)), 'go', 'a page is still loaded again without a question');
});
test('a drag inside a text: nobody but the owner drags in a document of theirs, and nobody drags where text is marked, without a yes', () => {
  for (const by of ['model', 'macro'] as const) assert.match(v(drag, doc({ within: true }), P(by, other)), /^ask:unclear:this marks or moves text in a document of yours that I did not begin/, by);
  for (const by of ['owner', 'model'] as const) for (const f of [doc({ within: true }), letter({ within: true })]) assert.match(v(drag, f, P(by, f.app === 'notepad.exe' ? other : undefined, { marked: true })), /^ask:unclear:text is marked here, and this drag can move it/, `${by} ${f.app}`);
  assert.equal(v(drag, doc({ within: true }), P('owner', other)), 'go', 'the owner marks text in their own document'); for (const paper of [mine, empty]) assert.equal(v(drag, doc({ within: true }), P('model', paper)), 'go');
  assert.equal(v(drag, letter({ within: true }), P('model', undefined)), 'go', 'marking in Word stays free: what is typed over the mark asks');
  assert.equal(v(drag, { ...nothing('desktop', 'mspaint.exe', 'Untitled - Paint'), within: true, id: '3' }, P('model', undefined, { marked: true })), 'go', 'drawing');
  assert.match(v(drag, doc(), P('owner', other)), /^ask:unclear:it drags something from one place to another/, 'out of the window: as before');
});
