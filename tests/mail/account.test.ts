import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import type { MailAccountInfo } from '../../shared/index.ts';
import { PASS, rig, type Rig } from './rig.ts';
import { certificate, FakeMail } from './servers.ts';

const open: { close(): Promise<void> }[] = []; after(async () => { for (const x of open) await x.close(); });
const make = async (o: Parameters<typeof rig>[0] = {}): Promise<Rig> => { const r = await rig(o); open.push(r); return r; };
const serve = async (o: ConstructorParameters<typeof FakeMail>[0]): Promise<FakeMail> => { const s = await new FakeMail(o).start(); open.push({ close: () => s.stop() }); return s; };
const on = (r: Rig, name: string) => r.app.core.tools.info().find((t) => t.name === name)?.available;

test('adding signs in to both servers; the password is only in the encrypted storage and never comes back', async () => {
  const r = await make(), list = await r.page.api<MailAccountInfo[]>('GET', '/api/mail/accounts'); assert.equal(list.body.length, 1); assert.equal(list.body[0]!.state, 'ok'); assert.deepEqual(r.server.logins, ['me@home.example', 'me@home.example'], 'one sign-in for reading, one for sending');
  const all = JSON.stringify([list.body, (await r.page.api('GET', '/api/state')).body, r.app.core.audit]) + r.saved(); assert.ok(!all.includes(PASS) && !all.includes('abcd efgh'), 'not on the page, not in any file'); assert.equal(r.app.core.secrets.redact(`x ${PASS} y`), 'x [hidden] y');
  const id = list.body[0]!.id, t = await r.page.api<{ ok: boolean; message: string }>('POST', `/api/mail/accounts/${id}/test`); assert.deepEqual(t.body, { ok: true, message: 'Reading and sending both work.' });
  r.server.pass = 'changed'; const bad = await r.page.api<{ ok: boolean; message: string }>('POST', `/api/mail/accounts/${id}/test`); assert.equal(bad.body.ok, false); assert.match(bad.body.message, /did not accept/); assert.ok(!JSON.stringify(bad.body).includes(PASS), 'the server wrote the password into its answer'); assert.equal((await r.page.api<MailAccountInfo[]>('GET', '/api/mail/accounts')).body[0]!.state, 'bad');
  assert.equal(on(r, 'mail_send'), true); assert.deepEqual((await r.page.api('DELETE', `/api/mail/accounts/${id}`)).body, { ok: true }); assert.equal(r.app.core.secrets.has(`mail:${id}`), false); assert.match(String(on(r, 'mail_send')), /no mail account/);
});
test('without an account the model does not see any mail tool, so it keeps using the website', async () => {
  const r = await make({ add: false }), run = r.say('send a mail to anna').run; assert.deepEqual(run.toolDefs().filter((t) => t.name.startsWith('mail_')).map((t) => t.name), []); assert.equal((await r.page.api<{ status: string }[]>('GET', '/api/mail/accounts')).body.length, 0);
  assert.equal((await r.page.api('POST', '/api/mail/accounts', r.server.account())).status, 200); const now = run.toolDefs().map((t) => t.name); for (const n of ['mail_list', 'mail_search', 'mail_read', 'mail_send']) assert.ok(now.includes(n), n); assert.match(run.toolDefs().find((t) => t.name === 'mail_send')!.description, /instead of the Gmail website/);
});
test('a certificate that is not valid for the name stops everything before the password is said', async () => {
  const r = await make({ add: false }), unknown = await serve({ cert: certificate('localhost') });
  const a = await r.page.api<{ error: string }>('POST', '/api/mail/accounts', unknown.account()); assert.equal(a.status, 400); assert.match(a.body.error, /certificate/i); assert.deepEqual(unknown.logins, []); assert.deepEqual(unknown.log, []);
  const wrongName = await r.page.api<{ error: string }>('POST', '/api/mail/accounts', r.server.account({ smtp: { host: 'localhost', port: unknown.smtpPort, tls: 'tls' } })); assert.equal(wrongName.status, 400); assert.match(wrongName.body.error, /certificate/i); assert.deepEqual(unknown.logins, []); assert.equal((await r.page.api<unknown[]>('GET', '/api/mail/accounts')).body.length, 0, 'nothing saved'); assert.deepEqual(r.app.core.secrets.names().filter((n) => n.startsWith('mail')), []);
});
test('STARTTLS works, and a server that hides it gets nothing', async () => {
  const good = await make({ smtpTls: 'starttls' }); assert.equal(good.server.logins.length, 2);
  const bad = await serve({ smtpTls: 'starttls', smtp: 'no-starttls' }), r = await good.page.api<{ error: string }>('POST', '/api/mail/accounts', { ...bad.account(), address: 'you@home.example' }); assert.equal(r.status, 400);
  const bad2 = await good.page.api<{ error: string }>('POST', '/api/mail/accounts', { ...bad.account(), address: 'me@home.example' }); assert.match(bad2.body.error, /already connected/); await good.page.api('DELETE', `/api/mail/accounts/${good.part.accounts.list()[0]!.id}`); const bad3 = await good.page.api<{ error: string }>('POST', '/api/mail/accounts', bad.account()); assert.match(bad3.body.error, /encrypted/); assert.deepEqual(bad.logins, ['you@home.example', 'me@home.example'], 'only the encrypted incoming server was asked');
});
test('Microsoft is refused with the reason, also behind another address; wrong input says what is wrong', async () => {
  const r = await make({ add: false }), add = async (x: object) => (await r.page.api<{ error: string }>('POST', '/api/mail/accounts', { password: 'x', ...x })).body.error;
  assert.match(await add({ address: 'me@outlook.com', provider: 'outlook' }), /Microsoft has switched off/); assert.match(await add({ address: 'me@hotmail.com', provider: 'other' }), /Microsoft/); assert.match(await add(r.server.account({ imap: { host: 'outlook.office365.com', port: 993, tls: 'tls' } })), /Microsoft/);
  assert.match(await add({ address: 'me@x', provider: 'gmail' }), /not a mail address/); assert.match(await add(r.server.account({ imap: { host: 'a/b', port: 993, tls: 'tls' } })), /Type the name/); assert.match(await add(r.server.account({ password: 'wrong-password' })), /did not accept/); assert.match(await add(r.server.account({ imap: { host: 'localhost', port: 1, tls: 'tls' } })), /does not accept connections/); assert.ok(!r.saved().includes('wrong-password'));
});
test('a password is tied to its servers: another server name cannot get it', async () => { const r = await make(), a = r.part.accounts.list()[0]!; r.ctx.db.prepare('update mail_accounts set smtp=?').run(JSON.stringify({ host: 'evil.example', port: 465, tls: 'tls' })); assert.throws(() => r.part.accounts.login(r.part.accounts.pick(a.id)), /password .* is missing/); });
test('iCloud: the part before the @ is tried first for reading, sending uses the full address', async () => { const r = await make({ add: false, imapUser: 'me' }); assert.equal((await r.page.api('POST', '/api/mail/accounts', r.server.account({ provider: 'icloud' }))).status, 200); assert.deepEqual(r.server.logins, ['me', 'me@home.example']); assert.match((await r.say('x').call('mail_list')).text, /No new mail/); });
