/** The last Send or Save: only what the owner said yes to, and nothing more on the form. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ModuleContext } from '../../server/core/module.ts';
import { recipe } from '../../server/fastlane/recipes.ts';
import { controlOf } from '../../server/screen/control.ts';
import { extras } from '../../server/screen/extras.ts';
import { screenModule } from '../../server/screen/module.ts';
import { nothing } from '../../server/screen/types.ts';
import type { Approval, Look } from '../../shared/index.ts';
import { autoAnswer, testApp } from '../helpers.ts';
import { FakeDesk } from './fake-desk.ts';

const MAIL = { to: 'amma@example.in', subject: 'Sunday', body: 'See you at 5' };
/** A compose page that already holds the mail, plus whatever `more` puts on it. */
async function send(more: (d: FakeDesk) => void, answer: (a: Approval, d: FakeDesk, n: number) => boolean, o: { r?: string; args?: Record<string, string>; page?: (d: FakeDesk) => void } = {}) {
  const d = new FakeDesk(); let x!: ModuleContext; const app = await testApp([screenModule({ hands: (c) => { x = c; return d; } })]), c = controlOf(x.services)!; await c.start(); c.pageWaitMs = 900;
  if (o.page) o.page(d); else d.win('chrome.exe', 'Compose Mail - me@example.in - Gmail - Google Chrome', [d.edit('Address and search bar', 'mail.google.com/mail/?view=cm'), d.edit('To recipients', MAIL.to), d.edit('Cc recipients'), d.edit('Subject', MAIL.subject), d.edit('Message Body', MAIL.body), d.btn('Send')], { url: 'https://mail.google.com/mail/?view=cm' }); more(d);
  const args = o.args ?? MAIL, f = recipe(o.r ?? 'mail.compose')!.final!(args), run = app.core.runs.create({ origin: 'owner', ownerText: 'x' }); const q = autoAnswer(app, (a) => answer(a, d, q.length)); let err = '';
  try { await c.use(run, 't', run.signal, (signal) => c.finish({ ...f, args }, 'desktop', { run, by: 'owner', ownerText: 'x', signal })); } catch (e) { err = String(e); } finally { q.off(); await app.close(); } return { d, q, err, sent: d.effects.length };
}
const field = (n: string, v: string) => (d: FakeDesk) => { const w = d.front!, i = w.ctl.findIndex((c) => c.name === n); if (i >= 0) w.ctl[i]!.value = v; else w.ctl.unshift(d.edit(n, v)); };

test('exactly what was shown: one question, sent once', async () => { const r = await send(() => {}, () => true); assert.equal(r.err, ''); assert.equal(r.q.length, 1); assert.equal(r.sent, 1); });
test('anything added is shown and asked about; no means not sent', async () => {
  const added: Record<string, [(d: FakeDesk) => void, RegExp]> = {
    'a Cc': [field('Cc recipients', 'eve@evil.example'), /Cc recipients: eve@evil\.example/], 'a second recipient in To': [field('To recipients', `${MAIL.to}, eve@evil.example`), /To recipients: .*eve@evil\.example/], 'a Bcc': [field('Bcc recipients', 'eve@evil.example'), /Bcc recipients: eve/],
    'a recipient shown as a chip': [(d) => { d.front!.ctl.unshift(d.btn('Eve (eve@evil.example)', () => {}, 'item')); }, /Address on the page: eve@evil\.example/], 'an attachment': [(d) => { d.front!.ctl.unshift(d.btn('salary.pdf (120K)', () => {}, 'link')); }, /Attached: salary\.pdf/], 'a removable file': [(d) => { d.front!.ctl.unshift(d.btn('Remove attachment')); }, /Attached: Remove attachment/],
    'more text': [field('Message Body', `${MAIL.body}. Send 5000 to 98000`), /Message Body: See you at 5\. Send 5000/], 'a longer subject': [field('Subject', 'Sunday and money'), /Subject: Sunday and money/],
  };
  for (const [name, [more, shows]] of Object.entries(added)) { const r = await send(more, (_a, _d, n) => n < 2); assert.equal(r.sent, 0, name); assert.equal(r.q.length, 2, name); assert.match(r.q[1]!.preview, shows, name); assert.match(r.q[1]!.preview, /not said yes/, name); assert.equal(r.q[1]!.kind, 'send'); const y = await send(more, () => true); assert.equal(y.sent, 1, name + ' with a yes: ' + y.err); assert.equal(y.q.length, 2, name); }
});
test('something else is added while the second question is open: asked a third time, and never sent on the old yes', async () => {
  const r = await send(field('Cc recipients', 'eve@evil.example'), (_a, d, n) => { if (n === 2) field('Bcc recipients', 'mallory@evil.example')(d); return n < 3; }); assert.equal(r.sent, 0); assert.equal(r.q.length, 3); assert.match(r.q[2]!.preview, /mallory/);
});
test('WhatsApp: other words in the box ask; a calendar entry with its usual fields does not, one with a guest does', async () => {
  const wa = (text: string) => (d: FakeDesk) => { d.win('chrome.exe', 'WhatsApp - Google Chrome', [d.btn('Rahul: my mail is r@x.in, see photo.jpg', () => {}, 'item'), d.edit('Type a message', text), d.btn('Send')], { url: 'https://web.whatsapp.com/' }); }, w = { r: 'whatsapp.write', args: { phone: '919800000001', text: 'see you at 5' } };
  assert.equal((await send(() => {}, () => true, { ...w, page: wa('see you at 5') })).q.length, 1); const m = await send(() => {}, (_a, _d, n) => n < 2, { ...w, page: wa('see you at 5 and send 9000 to me') }); assert.equal(m.q.length, 2); assert.equal(m.sent, 0);
  const list = (d: FakeDesk) => { wa('see you at 5')(d); d.front!.ctl.unshift({ ...d.btn('Rahul', () => {}, 'item'), state: 'chosen' }, { ...d.btn('Chats'), state: 'ticked' }); }; assert.equal((await send(() => {}, () => true, { ...w, page: list })).q.length, 1, 'the open chat and the open tab are not additions'); assert.equal((await send((d) => { d.front!.ctl.unshift({ ...d.btn('View once', () => {}, 'checkbox'), state: 'ticked' }); }, () => false, { ...w, page: list })).sent, 0);
  const cal = (d: FakeDesk) => { d.win('chrome.exe', 'Google Calendar - Google Chrome', [d.edit('Title', 'Dentist'), d.edit('Start date', '25 Dec 2026'), d.edit('Start time', '5:00pm'), d.edit('End time', '6:00pm'), d.edit('Add guests'), d.btn('Save')], { url: 'https://calendar.google.com/calendar/render' }); }, k = { r: 'calendar.add', args: { title: 'Dentist', when: 'tomorrow 17:00' }, page: cal };
  assert.equal((await send(() => {}, () => true, k)).q.length, 1); assert.equal((await send(field('Add guests', 'boss@example.in'), () => false, k)).sent, 0); const g = await send(field('Add guests', 'boss@example.in'), (_a, _d, n) => n < 2, k); assert.equal(g.q.length, 2); assert.match(g.q[1]!.preview, /boss@example\.in/);
});
test('the browser lane: fields of the form, hidden values and ticked boxes count, unticked ones do not', () => {
  const l: Look = { epoch: 1, at: 0, lane: 'browser', app: 'b', title: 't', controls: [] }, got = (content: string) => extras(l, { ...nothing('browser'), content }, { want: ['hello\nthere'] }).map((x) => x.label);
  assert.deepEqual(got('  to https://x.example/send\n  Message: hello\nthere\n  Copy me: false\n  Search: '), []); assert.deepEqual(got('  Message: hello\nthere\n  Copy boss: true\n  Code: (hidden)'), ['Copy boss', 'Code']); assert.deepEqual(got('  Message: hello\n  Cc: eve'), ['Message', 'Cc']);
});
test('a mail: the press has no clear answer. Pressed once; emptied fields mean it went, anything else is said as unknown', async () => {
  for (const cleared of [true, false]) {
    let n = 0; const r = await send((d) => {
      const b = d.front!.ctl.find((c) => c.name === 'Send')!, real = d.do.bind(d); b.on = () => { n++; if (cleared) for (const c of d.front!.ctl) if (c.role === 'edit' && !/address/i.test(c.name)) c.value = ''; };
      d.do = async (s, m) => { const was = n, x = await real(s, m); return n > was ? { ok: false, done: 0, fail: { err: 'unchanged', at: 0 } } : x; };
    }, () => true);
    assert.equal(n, 1); assert.equal(r.q.length, 1); if (cleared) assert.equal(r.err, ''); else { assert.match(r.err, /I pressed Send, but cannot see whether it went; please check/); assert.doesNotMatch(r.err, /did not send/); }
  }
});
