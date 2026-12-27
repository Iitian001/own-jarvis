/** "type ..." puts words where the cursor is, and that is not always the end of the field: the new Notepad brings back a tab with the cursor at its start. The check after typing must find the words there, and must still see a field that shows something else. Seen on the laptop, 26 Dec 2026: "type twice" answered "the field shows something else than I typed". */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Look } from '../../shared/index.ts';
import type { ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { fieldHolds } from '../../server/fastlane/pages.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import { testApp } from '../helpers.ts';
import { FakeDesk } from '../screen/fake-desk.ts';

/** The real fast lane on the pretend desk, Notepad in front with `before` in its text. `lands`: what the field shows after the typing. The pretend desk itself only knows a cursor at the end. */
async function typed(before: string, lands?: (was: string) => string): Promise<{ ok: boolean; say: string; value: string; times: number }> {
  const d = new FakeDesk(); let ctx!: ModuleContext; const app = await testApp([screenModule({ hands: (c) => { ctx = c; return d; } }), fastlane]);
  try {
    const c = controlOf(ctx.services)!; await c.start(); await c.desktop.apps(); ctx.db.prepare("insert into conversations(id,title,created,updated) values('c1','t',0,0)").run();
    const w = d.win('notepad.exe', 'this may go - Notepad', [d.edit('Text editor', before)]), e = w.ctl[0]!; w.focus = e.id; let times = 0;
    const real = d.do.bind(d); d.do = async (s, m) => { const was = e.value ?? '', x = await real(s, m); if (s.some((y) => y.do === 'type')) { times++; if (lands) e.value = lands(was); } return x; };
    const r = await ctx.services.get('fastlane').tryHandle({ text: 'type twice', conversationId: 'c1', source: 'typed', signal: new AbortController().signal });
    return { ok: r.handled && r.ok, say: r.handled ? r.say ?? '' : 'not understood', value: e.value ?? '', times };
  } finally { await app.close(); }
}
const WAS = 'this may go';

test('the cursor at the end of the text: the words are found there, as before', async () => {
  const r = await typed(WAS); assert.ok(r.ok, r.say); assert.equal(r.value, 'this may gotwice');
});

test('the cursor before or inside text that was already there: the words are found where the cursor stood', async () => {
  for (const [where, lands] of [['at the start', (w: string) => 'twice' + w], ['in the middle', (w: string) => w.slice(0, 5) + 'twice' + w.slice(5)], ['in place of a marked word', () => 'this twice go'], ['in place of everything, marked', () => 'twice']] as const) {
    const r = await typed(WAS, lands); assert.ok(r.ok, `${where}: ${r.say}`); assert.equal(r.times, 1, where);
  }
});

test('a field that changed in any other way is still not finished, and nothing is typed again', async () => {
  for (const [what, lands] of [['a letter lost', (w: string) => 'twce' + w], ['the old text cut', (w: string) => 'twice' + w.slice(0, -3)], ['typed twice', (w: string) => 'twicetwice' + w], ['other words came with it', (w: string) => 'twice' + w + ' and more'], ['nothing arrived', (w: string) => w], ['the old text is gone and other words stand there', () => 'twice or not']] as const) {
    const r = await typed(WAS, lands); assert.ok(!r.ok, what); assert.match(r.say, /Not finished: the field shows something else than I typed\./, what); assert.equal(r.times, 1, what);
  }
});

test('the rule itself: only with the text of just before, never with one that was cut off, and never more old text than there was', () => {
  const l = (value: string): Look => ({ epoch: 1, at: 0, lane: 'desktop', app: 'notepad.exe', title: 'a - Notepad', controls: [{ ref: 'd1', role: 'edit', name: 'Text editor', value, focused: true }] });
  assert.equal(fieldHolds(l('twicethis may go'), { text: 'twice', replace: true }), false, 'without the text of before, only the end counts');
  assert.equal(fieldHolds(l('twicethis may go'), { text: 'twice', replace: true, was: WAS }), true);
  assert.equal(fieldHolds(l('this twice may go'), { text: ' twice', replace: true, was: WAS }), true, 'a space that was typed along');
  assert.equal(fieldHolds(l('aaXaa'), { text: 'X', replace: true, was: 'aa' }), false, 'more old text than there was');
  const long = 'y'.repeat(200) + '…'; assert.equal(fieldHolds(l('twice' + long), { text: 'twice', replace: true, was: long }), false, 'a text of before that the list cut off proves nothing');
  assert.equal(fieldHolds(l('this may go'), { text: 'twice', replace: true, was: WAS }), false); assert.equal(fieldHolds(l('twicethis may go'), { text: 'twice', replace: false }), true, 'words added to a named field: as before');
});
