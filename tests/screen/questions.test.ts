/**
 * How often Jarvis asks in everyday jobs. The numbers are the ones in the report: run with COUNT=1 to print them.
 * The desk is a pretend one and the plans are written by hand, so this counts questions, not how well a model plans.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BrainEvent, BrainService } from '../../shared/index.ts';
import type { ModuleContext } from '../../server/core/module.ts';
import { defineModule } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import { autoAnswer, testApp } from '../helpers.ts';
import { FakeDesk } from './fake-desk.ts';

type Job = { name: string; say: string[]; plan?: string[]; set?: (d: FakeDesk) => void; asks: number; ok?: (d: FakeDesk) => boolean; done?: false };
const B = (d: FakeDesk, ...names: string[]) => names.map((n) => d.btn(n, () => d.log.push('did ' + n)));
const calc = (d: FakeDesk) => { d.on1['app:Calculator'] = () => d.calculator(); }, shows = (n: string) => (d: FakeDesk) => d.front!.ctl.some((c) => c.name === 'Display is ' + n), did = (...n: string[]) => (d: FakeDesk) => n.every((x) => d.log.includes('did ' + x));
export const JOBS: Job[] = [
  { name: 'Open the calculator and work out 12 plus 30', say: ['open calculator and work out 12 plus 30'], plan: ['app Calculator', 'press One', 'press Two', 'press Plus', 'press Three', 'press Zero', 'press Equals', 'done'], set: calc, asks: 0, ok: shows('42') },
  { name: 'A longer sum, planned by the model', say: ['open the calculator app and work out 7 times 8 and then take away 6 in it'], plan: ['app Calculator', 'press Seven', 'press Multiply by', 'press Eight', 'press Minus', 'press Six', 'press Equals', 'done'], set: calc, asks: 0, ok: shows('50') },
  { name: 'Four calculator buttons, said one by one', say: ['click Seven', 'click Plus', 'click Eight', 'click Equals'], set: (d) => { d.calculator(); }, asks: 0, ok: shows('15') },
  { name: 'Open Notepad and write a shopping list', say: ['open notepad and write my shopping list in it'], plan: ['app Notepad', 'fill Text editor = milk, bread', 'done'], set: (d) => { d.on1['app:Notepad'] = () => { const w = d.win('notepad.exe', 'Untitled - Notepad', [d.edit('Text editor')]); w.focus = w.ctl[0]!.id; }; }, asks: 0, ok: (d) => d.front!.ctl[0]!.value === 'milk, bread' },
  { name: 'Volume, music, next song', say: ['volume 30', 'pause the music', 'next song'], asks: 0, ok: (d) => d.volume === 30 },
  { name: 'Search YouTube for a song', say: ['play Kesariya on YouTube'], asks: 0, ok: (d) => d.opened.length === 1 },
  { name: 'Paint: pick a tool, a size and a colour', say: ['open paint and pick the brush in red'], plan: ['app Paint', 'press Brushes', 'press Size 3px', 'press Red', 'done'], set: (d) => { d.on1['app:Paint'] = () => { d.win('mspaint.exe', 'Untitled - Paint', B(d, 'Brushes', 'Size 3px', 'Red')); }; }, asks: 1, ok: did('Brushes', 'Size 3px', 'Red') },
  { name: 'Clock: start a 10 minute timer', say: ['open clock and set a timer in this app for 10 minutes'], plan: ['app Clock', 'press Timer', 'press Add new timer', 'fill Minutes = 10', 'press Ten minute preset', 'done'], set: (d) => { d.apps.push({ name: 'Clock', target: 'app:Clock' }); d.on1['app:Clock'] = () => { d.win('time.exe', 'Clock', [d.btn('Timer', () => {}, 'item'), ...B(d, 'Add new timer', 'Ten minute preset'), d.edit('Minutes')]); }; }, asks: 1, ok: did('Add new timer', 'Ten minute preset') },
  { name: 'Excel: make a heading bold, centred and wide', say: ['make the heading in excel look nice'], plan: ['press Bold', 'press Center', 'press Merge cells', 'press Fill color', 'done'], set: (d) => { d.win('excel.exe', 'Budget - Excel', B(d, 'Bold', 'Center', 'Merge cells', 'Fill color')); }, asks: 1, ok: did('Center', 'Merge cells', 'Fill color') },
  { name: 'Spotify: shuffle a playlist', say: ['open the playlist in this app and shuffle it'], plan: ['press Your Library', 'press Morning songs', 'press Shuffle', 'press Play', 'done'], set: (d) => { d.win('spotify.exe', 'Spotify', [...B(d, 'Your Library', 'Shuffle', 'Play'), d.btn('Morning songs', () => {}, 'item')]); }, asks: 1, ok: did('Your Library', 'Shuffle', 'Play') },
  { name: 'Fill in a form with three fields, check it, send it', say: ['fill in this form with my name and city and send it'], plan: ['fill Name = Asha', 'fill City = Pune', 'press Check address', 'press Use this address', 'press Submit', 'done'], set: (d) => { d.win('form.exe', 'Form', [d.edit('Name'), d.edit('City'), ...B(d, 'Check address', 'Use this address', 'Submit')]); }, asks: 2, ok: did('Submit') },
  { name: 'The same button in the same program, three days in a row (always allowed after the first)', say: ['click Rotate left', 'ALWAYS', 'click Rotate left', 'click Rotate left'], set: (d) => { d.win('viewer.exe', 'Pictures', B(d, 'Rotate left')); }, asks: 1, ok: (d) => d.log.filter((x) => x === 'did Rotate left').length === 3 },
  { name: 'WhatsApp message to a saved person', say: ['message Amma saying Reached home safely'], set: (d) => { d.on1['web.whatsapp.com'] = () => { d.win('chrome.exe', 'WhatsApp - Google Chrome', [d.edit('Type a message', new URL(d.opened.at(-1)!).searchParams.get('text')!), d.btn('Send')], { url: d.opened.at(-1)! }); }; }, asks: 1, ok: (d) => d.effects.join() === 'Send' },
  { name: 'Delete a mail', say: ['open the old mail in this app and delete it'], plan: ['press Old mail', 'press Delete', 'done'], set: (d) => { d.win('mail.exe', 'Mail', [d.btn('Old mail', () => {}, 'item'), ...B(d, 'Delete')]); }, asks: 1, ok: did('Delete') },
  { name: 'Pay a bill that is on the screen', say: ['go to the bill in this app and pay it'], plan: ['press Bill of May', 'press Pay now', 'done'], set: (d) => { d.win('bank.exe', 'Bank', [d.btn('Bill of May', () => {}, 'item'), ...B(d, 'Pay now')]); }, asks: 1, ok: did('Pay now') },
];
export async function count(j: Job, few = false): Promise<{ asks: number; ok: boolean; said: string }> {
  const d = new FakeDesk(); let ctx!: ModuleContext; const brain = { warm() {}, async *stream(): AsyncGenerator<BrainEvent> { for (const l of j.plan ?? ['pass']) yield { type: 'text', delta: l + '\n' }; yield { type: 'end', reason: 'done' }; } } as unknown as BrainService;
  const app = await testApp([screenModule({ hands: (c) => { ctx = c; return d; } }), defineModule({ id: 'fakes', register(c) { c.services.provide('brain', brain); c.services.provide('memory', { recall: () => [{ text: "Amma's WhatsApp number is +91 98000 00001" }] } as never); } }), fastlane]);
  app.core.settings.ownerPatch({ asks: { few } }); try {
    j.set?.(d); const c = controlOf(ctx.services)!; await c.start(); await c.desktop.apps(); c.pageWaitMs = 1500; ctx.db.prepare("insert into conversations(id,title,created,updated) values('c','t',0,0)").run(); const q = autoAnswer(app, true), said: string[] = [];
    for (const text of j.say) { if (text === 'ALWAYS') { for (const t of c.trustable()) c.trust(t.key); continue; } const r = await ctx.services.get('fastlane').tryHandle({ text, conversationId: 'c', source: 'typed', signal: new AbortController().signal }); said.push(JSON.stringify(r)); }
    return { asks: q.length, ok: j.ok?.(d) ?? true, said: said.join(' ') };
  } finally { await app.close(); }
}
for (const j of JOBS) test(`${j.name}: ${j.asks} question${j.asks === 1 ? '' : 's'}`, async () => { const r = await count(j); if (process.env.COUNT) console.log(`COUNT | ${j.name} | ${r.asks} | ${r.ok ? 'done' : 'not done'}`); else { assert.ok(r.ok, r.said); assert.equal(r.asks, j.asks); const f = await count(j, true); console.log(`FEW | ${j.name} | ${r.asks} -> ${f.asks}`); assert.ok(f.ok, f.said); assert.ok(f.asks <= r.asks); } });
