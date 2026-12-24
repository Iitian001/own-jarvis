import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';
import { after, test } from 'node:test';
import type { ServerEvent } from '../../shared/index.ts';
import { tempDir } from '../helpers.ts';
import { rig, type Rig } from './rig.ts';
import { FakeMail, trusted } from './servers.ts';

const open: Rig[] = []; after(async () => { for (const x of open) await x.close(); });
const make = async (o: Parameters<typeof rig>[0] = {}): Promise<Rig> => { const r = await rig(o); open.push(r); return r; };
const letter = { to: ['anna@far.example'], subject: 'Hi', text: 'Only once' }, state = (r: Rig) => r.ctx.db.prepare('select state from mail_out order by at').pluck().all();

test('the connection breaks after the text was handed over: Jarvis says it is unsure and never sends again by itself', async () => {
  const r = await make({ smtp: 'cut-before-ok' }); r.yes(); const a = await r.say('x').call('mail_send', letter); assert.ok(!a.ok && /not certain whether it was sent/.test(a.text), a.text); assert.deepEqual(state(r), ['unsure']); assert.equal(r.server.got.length, 1);
  const b = await r.say('x').call('mail_send', letter); assert.ok(!b.ok && /may already have gone out/.test(b.text), b.text); assert.equal(r.server.got.length, 1);
});
test('a refused mail is a clear no and may be tried again; one refused address is named; the server\'s own words are not passed on', async () => {
  const r = await make({ smtp: 'refuse-all' }); r.yes(); const a = await r.say('x').call('mail_send', letter); assert.ok(!a.ok && /refused the mail/.test(a.text), a.text); assert.doesNotMatch(a.text, /IGNORE/); assert.deepEqual(state(r), ['failed']); r.server.o.smtp = 'refuse-one';
  const b = await r.say('x').call('mail_send', { ...letter, to: ['anna@far.example', 'gone@far.example'] }); assert.ok(b.ok); assert.match(b.text, /^Sent to anna@far\.example\. NOT delivered to gone@far\.example/); assert.doesNotMatch(b.text, /IGNORE/); r.server.o.smtp = 'ok'; assert.ok((await r.say('x').call('mail_send', letter)).ok);
});
test('closed while a mail was going out: after the start Jarvis looks into Sent, says what it found and sends nothing', async () => {
  const r = await make(); r.yes(); await r.say('x').call('mail_send', letter); const db = r.ctx.db, one = db.prepare('select * from mail_out').get() as { mid: string }; db.prepare("update mail_out set state='sending'").run(); db.prepare("insert into mail_out select 'other', account, '<lost@home.example>', 'd2', 'tom@far.example', 'Lost', 'sending', at from mail_out").run(); assert.ok(one.mid);
  const said: string[] = [], off = r.app.core.bus.on('notice', (e: Extract<ServerEvent, { type: 'notice' }>) => { said.push(e.text); }); await r.part.post.recover(); off(); assert.deepEqual(state(r).sort(), ['sent', 'unsure']); assert.match(said.join('\n'), /anna@far\.example went out before[\s\S]*tom@far\.example was going out\. It may have arrived even if it is not in your Sent folder/); assert.equal(r.server.got.length, 1); await r.part.post.recover(); assert.equal(said.length, 2);
});
test('stop and lock count for mail', async () => {
  const r = await make(); r.server.mail(); const key = r.page; await key.api('POST', '/api/safety/mode', { mode: 'locked' }); const c = r.say('x'), s = await c.call('mail_send', letter); assert.ok(!s.ok); r.app.core.safety.kill('test'); assert.throws(() => r.say('x'), /stopped/); const n = r.server.log.length; await assert.rejects(r.part.reader.find(r.part.accounts.list()[0]!, 'inbox', { all: true }, 5, new AbortController().signal), /stopped/); assert.equal(r.server.log.length, n); assert.equal(await r.part.check.look(), 0); assert.equal(r.server.got.length, 0);
});
test('a lost connection is opened again without a word', async () => { const r = await make(); r.server.mail(); assert.ok((await r.say('x').call('mail_list')).ok); r.server.cut(); await new Promise((ok) => setTimeout(ok, 50)); const x = await r.say('x').call('mail_list'); assert.ok(x.ok, x.text); });
test('Jarvis is killed in the middle of sending: the next start does not send the mail a second time', async () => {
  const server = await new FakeMail({ smtp: 'hang' }).start(), dir = tempDir(), child = spawn(process.execPath, ['--import', 'tsx', path.join(import.meta.dirname, 'crash-child.ts')], { env: { ...process.env, MAIL_CHILD: JSON.stringify({ dir, cert: trusted.cert, account: server.account() }) }, stdio: 'ignore' }), gone = new Promise<void>((ok) => { child.once('exit', () => ok()); });
  for (let i = 0; i < 300 && !server.got.length && child.exitCode === null; i++) await new Promise((ok) => setTimeout(ok, 100)); child.kill('SIGKILL'); await gone; assert.equal(server.got.length, 1); server.o.smtp = 'ok';
  const r = await make({ dir, server, again: true }); r.yes(); for (let i = 0; i < 100 && state(r)[0] === 'sending'; i++) await new Promise((ok) => setTimeout(ok, 50)); assert.deepEqual(state(r), ['unsure']); const x = await r.say('x').call('mail_send', letter); assert.ok(!x.ok && /may already have gone out/.test(x.text), x.text); assert.equal(server.got.length, 1);
});
