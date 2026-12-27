/** "Done" only when it is so: a file is open when its name is on the window, and undo took something back when something changed. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import { testApp } from '../helpers.ts';
import { FakeDesk } from './fake-desk.ts';

async function rig(f: (r: { d: FakeDesk; ctl: NonNullable<ReturnType<typeof controlOf>>; ctx: ModuleContext; say(t: string): Promise<{ handled: boolean; ok?: boolean; say?: string }> }) => Promise<void>): Promise<void> {
  const d = new FakeDesk(); let ctx!: ModuleContext; const app = await testApp([screenModule({ hands: (c) => { ctx = c; return d; } }), fastlane]), ctl = controlOf(ctx.services)!; await ctl.start(); await ctl.desktop.apps(); ctl.openWaitMs = 3500;
  ctx.db.prepare("insert into conversations(id,title,created,updated) values('c1','t',0,0)").run();
  try { await f({ d, ctl, ctx, say: (text) => ctx.services.get('fastlane').tryHandle({ text, conversationId: 'c1', source: 'typed', signal: new AbortController().signal }) as never }); } finally { await app.close(); }
}
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
test('the picture of a program that starts is not the file', () => rig(async ({ d, ctl, ctx }) => {
  const run = ctx.runs.create({ origin: 'owner', conversationId: 'c1', ownerText: 'open the file prices' }), real = d.do.bind(d), signal = new AbortController().signal;
  d.do = async (s, m) => { const r = await real(s, m); if (s[0]?.do === 'open') { d.wins = []; const w = d.win('excel.exe', 'Opening - Excel'); setTimeout(() => { w.title = 'prices.xlsx - Excel'; d.gen++; }, 600); } return r; };
  const t0 = Date.now(); await ctl.act({ do: 'path', path: 'C:\\Users\\Sam\\Documents\\prices.xlsx' }, 'desktop', { run, by: 'owner', ownerText: 'open the file prices', signal } as never); assert.equal(await ctl.landed(signal), undefined); assert.ok(Date.now() - t0 >= 550, `${Date.now() - t0} ms`); assert.equal(d.front!.title, 'prices.xlsx - Excel');
}));
test('a file that is open already comes to the front and is not opened again', () => rig(async ({ d, ctl, ctx }) => {
  const { Job } = await import('../../server/fastlane/plan.ts'), file = 'C:\\Users\\Sam\\Documents\\prices last year.xlsx', x = d.win('excel.exe', 'prices last year.xlsx - Excel'); d.win('excel.exe', 'prices.xlsx - Excel'); d.win('notepad.exe', 'prices last year.txt - Notepad');
  const go = async (twins: boolean): Promise<string[]> => { const run = ctx.runs.create({ origin: 'owner', conversationId: 'c1', ownerText: 'go back to the prices of last year' }), n = d.log.length; await new Job({ control: ctl, twins: () => twins, people: () => [], tool: async () => ({ ok: true, text: '' }) } as never, { run, text: 'go back to the prices of last year', signal: new AbortController().signal }).ownerActions([{ do: 'path', path: file }]).catch(() => undefined); return d.log.slice(n); };
  const l = await go(false); assert.equal(d.front!.hwnd, x.hwnd, l.join()); assert.ok(!l.some((e) => /open/i.test(e)), l.join()); assert.ok((await go(true)).some((e) => /open/i.test(e)), 'two files with that name: the right one is opened');
}));
test('a star that goes says that it is saved', () => rig(async ({ d, say }) => {
  const doc = d.edit('Text editor', 'hello'), w = d.win('notepad.exe', '*plan.txt - Notepad', [{ ...doc, role: 'document' }]); w.focus = doc.id; d.web = { open() {}, key: (k) => { if (!/^ctrl\+s$/i.test(k)) return false; setTimeout(() => { w.title = 'plan.txt - Notepad'; d.gen++; }, 60); return true; } };
  await wait(450); const t0 = Date.now(), a = await say('save it'); assert.equal(a.ok, true, JSON.stringify(a)); assert.ok(Date.now() - t0 < 900, `${Date.now() - t0} ms`);
  const x = d.win('notepad.exe', '*Untitled - Notepad', [{ ...d.edit('Text editor', 'new'), role: 'document' }]); x.focus = x.ctl[0]!.id; d.web = { open() {}, key: (k) => { if (!/^ctrl\+s$/i.test(k)) return false; setTimeout(() => { d.win('notepad.exe', 'Save as', [d.edit('File name:', '')]); }, 60); return true; } };
  await wait(450); const b = await say('save it'); assert.equal(b.ok, false, JSON.stringify(b)); assert.match(b.say!, /no name yet/);
}));
test('undo with nothing to take back is not called done', () => rig(async ({ d, say }) => {
  const doc = d.edit('Text editor', 'hello'), w = d.win('notepad.exe', 'a - Notepad', [{ ...doc, role: 'document' }]); w.focus = doc.id; let undoes = false; d.web = { open() {}, key: (k) => { if (!/^ctrl\+z$/i.test(k)) return false; if (undoes) setTimeout(() => { w.ctl[0]!.value = 'hell'; d.gen++; }, 60); return true; } };
  await wait(450); const a = await say('undo that'); assert.equal(a.ok, false, JSON.stringify(a)); assert.match(a.say!, /nothing that changed/); undoes = true; const b = await say('undo that'); assert.equal(b.ok, true, JSON.stringify(b));
}));
