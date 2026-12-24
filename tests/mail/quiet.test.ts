import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { Settings } from '../../shared/index.ts';
import { rig, type Rig } from './rig.ts';

const open: Rig[] = []; after(async () => { for (const x of open) await x.close(); });
const make = async (): Promise<Rig> => { const r = await rig(); open.push(r); return r; };
const clock = (h: number): string => { const d = new Date(Date.now() + h * 3600e3); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

test('both are off until the owner turns them on', () => { assert.deepEqual(Settings.parse({}).mail, { briefing: false, check: false, everyMinutes: 15 }); });
test('briefing: number and one line each, only important mail, no codes', async () => {
  const r = await make(), s = r.server; s.mail({ subject: 'Contract to sign' }); s.mail({ from: 'Bank <help@bank.example>', subject: 'Your login code is 482913' }); s.mail({ from: 'news@shop.example', subject: 'Sale', extra: 'List-Id: <x>' }); s.mail({ subject: 'Seen one', flags: ['\\Seen'] }); s.mail({ subject: 'Old one', at: new Date(Date.now() - 5 * 864e5) });
  const c = r.say('briefing'), off = await c.call('morning_briefing'); assert.doesNotMatch(off.text, /\nMail\n|Contract/); await r.page.api('PATCH', '/api/settings', { mail: { briefing: true } }); const on = await c.call('morning_briefing'); assert.match(on.text, /Mail\n2 new important mails\n/); assert.match(on.text, /- Anna Berg: Contract to sign/); assert.match(on.text, /- Bank: Your login code is \[code hidden\]/); assert.doesNotMatch(on.text, /482913|Sale|Seen one|Old one/); assert.ok(c.run.labels.private && c.run.labels.untrusted);
});
test('new mail notice: only with both switches, once for each mail, who and not what, silent in quiet hours', async () => {
  const r = await make(), s = r.server, said: string[] = []; r.app.core.bus.on('notice', (e) => { said.push(e.text); }); s.mail({ subject: 'Before' }); let t = Date.now(); const look = () => r.part.check.look((t += 3600e3)); const set = (x: object) => r.page.api('PATCH', '/api/settings', x);
  await set({ mail: { check: true } }); assert.equal(await look(), 0); assert.equal(s.log.filter((x) => /SEARCH/.test(x)).length, 0, 'background hints are off'); await set({ background: { enabled: true, proactive: true, quietFrom: clock(3), quietTo: clock(4) }, owner: { timezone: Intl.DateTimeFormat().resolvedOptions().timeZone } });
  assert.equal(await look(), 0, 'the first look only remembers'); s.mail({ subject: 'Secret plan 482913' }); s.mail({ from: 'news@shop.example', extra: 'List-Id: <x>' }); assert.equal(await look(), 1); assert.deepEqual(said, ['New mail from Anna Berg.']); assert.equal(await look(), 0, 'not twice');
  s.mail({ from: 'Tom <tom@far.example>' }); s.mail(); await set({ background: { quietFrom: clock(-1), quietTo: clock(1) } }); assert.equal(await look(), 0); assert.equal(said.length, 1); await set({ background: { quietFrom: clock(3), quietTo: clock(4) } }); assert.equal(await look(), 2); assert.match(said[1]!, /^2 new mails from .*Tom/); assert.equal(await r.part.check.look(t + 60_000), 0, 'waits for the interval'); assert.doesNotMatch(r.saved(), /Secret plan/);
});
