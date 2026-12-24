import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { drive } from '../ui/drive.ts';
import { FakeMail, trust } from './servers.ts';

trust(); const m = await new FakeMail().start(), d = await drive({ provider: false }); after(async () => { await d.close(); await m.stop(); });
const pic = process.env.JARVIS_TEST_PICTURES;
for (const size of [{ width: 390, height: 844 }, { width: 1280, height: 860 }]) test(`mail settings at ${size.width} pixels: add, test, remove, and say plainly what does not work`, async () => {
  const { page, errors } = await d.open(size); await page.locator('.composer').waitFor({ timeout: 15_000 }); await page.evaluate(() => { location.hash = '#/settings/mail'; }); await page.getByText('No account yet').waitFor();
  const fits = async (what: string) => { const over = await page.evaluate(() => { const s = document.querySelector('.scroll')!; return Math.max(document.documentElement.scrollWidth - innerWidth, s.scrollWidth - s.clientWidth); }); assert.ok(over <= 1, `${what}: ${over}px too wide`); if (pic) await page.screenshot({ path: `${pic}/mail-${size.width}-${what}.png` }); };
  const add = page.getByRole('button', { name: 'Add', exact: true }), mail = page.getByLabel('Mail address'); await fits('empty');
  await mail.fill('someone@outlook.com'); await page.locator('form').getByText('Microsoft has switched off').waitFor(); assert.equal(await add.count(), 0, 'no password is asked for something that cannot work'); await fits('outlook');
  await mail.fill('someone@gmail.com'); assert.equal(await page.getByRole('link', { name: 'Make an app password' }).getAttribute('href'), 'https://myaccount.google.com/apppasswords'); await page.getByText('imap.gmail.com, smtp.gmail.com').waitFor(); await fits('gmail');
  await mail.fill(m.user); const srv = page.locator('form .edit-line'); for (const [i, port] of [[0, m.imapPort], [1, m.smtpPort]] as const) { await srv.nth(i).getByLabel(/server/).fill('localhost'); await srv.nth(i).getByLabel('Port').fill(String(port)); }
  await page.getByLabel('App password').fill('not the right one'); await add.click(); await page.getByRole('alert').getByText('did not accept').waitFor(); await fits('typed');
  await page.getByLabel('App password').fill('abcd efgh ijkl mnop'); await add.click(); const row = page.locator('.list li', { hasText: m.user }); await row.getByText('Connected').waitFor(); assert.equal(await page.getByLabel('App password').inputValue().catch(() => ''), ''); assert.ok(!(await page.content()).includes('abcd'), 'the password is gone from the page');
  await row.getByRole('button', { name: 'Test' }).click(); await page.getByText('Reading and sending both work').waitFor(); const check = page.getByRole('switch', { name: 'Tell me about new mail' }); assert.equal(await check.getAttribute('aria-checked'), 'false'); await check.click(); await page.getByLabel('Look every').waitFor(); await page.getByText('It waits until').waitFor(); await page.getByRole('switch', { name: 'New important mail in the briefing' }).click(); await page.waitForTimeout(200); assert.deepEqual(d.app.core.settings.get().mail, { briefing: true, check: true, everyMinutes: 15 }); await fits('connected');
  await check.click(); await page.getByRole('switch', { name: 'New important mail in the briefing' }).click(); await row.getByRole('button', { name: 'Remove' }).click(); await row.getByRole('button', { name: 'Remove it' }).click(); await page.getByText('No account yet').waitFor(); assert.deepEqual(errors.filter((e) => !/ERR_CONNECTION|WebSocket|400/.test(e)), []); await page.context().close();
});
