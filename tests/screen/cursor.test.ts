/** One question to the program about its cursor instead of a reading of the whole window: as sure as before, and never misled by Jarvis's own page. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FastLaneService } from '../../shared/index.ts';
import type { ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import { testApp } from '../helpers.ts';
import { FakeDesk } from './fake-desk.ts';

async function rig(f: (r: { d: FakeDesk; lane: FastLaneService; ctl: NonNullable<ReturnType<typeof controlOf>>; asked: Record<string, number>; say(t: string): Promise<{ ok?: boolean; say?: string }> }) => Promise<void>): Promise<void> {
  const d = new FakeDesk(), asked: Record<string, number> = {}, real = d.ask.bind(d); d.ask = (op, m) => { asked[op] = (asked[op] ?? 0) + 1; return real(op, m); }; let ctx!: ModuleContext; const app = await testApp([screenModule({ hands: (c) => { ctx = c; return d; } }), fastlane]), ctl = controlOf(ctx.services)!; await ctl.start(); await ctl.desktop.apps(); ctl.pageWaitMs = 800;
  ctx.db.prepare("insert into conversations(id,title,created,updated) values('c1','t',0,0)").run(); const lane = ctx.services.get('fastlane') as never;
  try { await f({ d, lane, ctl, asked, say: (text) => (lane as { tryHandle(o: object): Promise<never> }).tryHandle({ text, conversationId: 'c1', source: 'typed', signal: new AbortController().signal }) }); } finally { await app.close(); }
}
const signal = new AbortController().signal;
test('it tells what has the cursor, and says nothing of Jarvis\'s own page, a closed program or a window with higher rights', () => rig(async ({ d, ctl }) => {
  const w = d.win('winword.exe', 'Letter - Word', [{ ...d.edit('Document', 'Dear Sam'), role: 'document', aid: 'Body' }]); w.focus = w.ctl[0]!.id;
  const c = (await ctl.desktop.cursor(signal))!; assert.deepEqual([c.app, c.hwnd, c.control?.role, c.control?.automationId, c.control?.focused], ['winword.exe', String(w.hwnd), 'document', 'Body', true]);
  delete w.focus; assert.equal((await ctl.desktop.cursor(signal))!.control, undefined); w.focus = w.ctl[0]!.id; w.ctl[0]!.flags = 4; assert.equal((await ctl.desktop.cursor(signal))!.control!.value, undefined, 'a secret stays one');
  const own = d.win('jarvis.exe', 'Jarvis', [d.edit('Message')]); own.focus = own.ctl[0]!.id; assert.equal(await ctl.desktop.cursor(signal), undefined); d.win('taskmgr.exe', 'Task Manager', [], { admin: true }); assert.equal(await ctl.desktop.cursor(signal), undefined);
  d.wins = []; assert.equal(await ctl.desktop.cursor(signal), undefined); await assert.rejects(ctl.desktop.cursor(AbortSignal.abort()));
}));
test('what a rule knows, is complete and can be done again may begin early; the rest never', () => rig(async ({ d, lane }) => {
  d.win('excel.exe', 'Book1 - Excel', [{ ...d.edit('Name Box', 'A1'), aid: 'NameBox' }, { ...d.edit('Formula Bar', ''), aid: 'FormulaBar' }]); await new Promise((r) => setTimeout(r, 450)); await lane.tryHandle({ text: 'open notepad', conversationId: 'c1', source: 'typed', signal });
  lane.preview?.('switch'); await new Promise((r) => setTimeout(r, 200)); for (const t of ['open excel', 'open Word', 'switch to excel', 'open the documents folder']) assert.equal(lane.whole!(t), 'now', t); for (const t of ['put 40 in B2', 'sort it by price', 'go to B2 and make it bold', 'open Word, write dear Priya and save it as arrival']) assert.notEqual(lane.whole!(t), 'now', t); assert.equal(lane.whole!('volume 30'), 'soon');
  for (const t of ['close it', 'close this window', 'close excel', 'press enter', 'press delete', 'press ctrl w', 'delete it', 'delete the file old prices', 'open Word and close excel', 'put 40 in B2 and close excel', 'excel band karo', 'send it']) assert.equal(lane.whole!(t), undefined, `${t}: waits for the normal end of the sentence`);
  d.win('notepad.exe', 'plan.txt - Notepad', [{ ...d.edit('Text editor', 'x'), role: 'document' }]); await new Promise((r) => setTimeout(r, 450)); lane.preview?.('add'); await new Promise((r) => setTimeout(r, 200)); assert.equal(lane.whole!('add bring the tickets at the end'), 'soon'); assert.equal(lane.whole!('type bring the tickets'), undefined);
  for (const t of ['', 'stop', 'no', 'undo that', 'type hello', 'open Word and write dear Priya', 'close excel', 'delete the file old prices', 'send it', 'search for black holes', 'yes', 'what is the time in Goa', 'open the pod bay doors for me please']) assert.notEqual(lane.whole!(t), 'now', t);
}));
