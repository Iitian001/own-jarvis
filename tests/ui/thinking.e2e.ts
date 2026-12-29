/** The mind in the real page: what he thinks is written beside it, a step that failed is struck through, a question changes its shape, and the menu has four words. */
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { drive, say } from './drive.ts';

const d = await drive({ quality: 'low' }); after(() => d.close());
d.fake.script((r) => r.toolOutputs.length ? { text: 'It is written down.' } : /note/.test(r.text) ? { reasoning: '**Finding the right words**\n\nMilk it is.\n\n', gapMs: 60, toolCalls: [{ name: 'probe_note', args: { text: 'Buy oat milk' } }] } : /mail/.test(r.text) ? { toolCalls: [{ name: 'probe_send', args: { to: 'Alex', text: 'Six.' } }] } : { text: 'Hello.' });
const { page, errors } = await d.open({ width: 1366, height: 768 }); await page.locator('.composer textarea').waitFor({ timeout: 40_000 }); await page.waitForFunction(() => !!(window as { jarvisCore?: unknown }).jarvisCore, null, { timeout: 40_000 });
const box = (s: string) => page.locator(s).first().boundingBox();

test('nothing said yet: the mind has the whole window, the welcome stands under it and covers none of it', async () => {
  const s = (await box('.stage'))!, m = (await box('main'))!; assert.equal(Math.round(s.width), 1366); assert.ok(m.y > 768 * .5 && m.y + m.height <= 768, JSON.stringify(m));
  const low = await page.evaluate(() => { const c = (window as unknown as { jarvisCore: { center: { y: number; scale: number } } }).jarvisCore.center; return c.y + c.scale * .7; }); assert.ok(low <= m.y + 4, `${low} / ${m.y}`);
});
test('his thoughts and steps stand beside the mind, only while he works, and not for screen readers a second time', async () => {
  await say(page, 'write a note'); const step = page.locator('.thought[data-at=move], .thought[data-at=speak], .thought[data-at=recall], .thought[data-at=see], .thought[data-at=choose]'); await step.first().waitFor({ timeout: 10_000 });
  assert.equal(await page.locator('.inmind').getAttribute('aria-hidden'), 'true'); assert.equal((await page.locator('.inmind').innerText()).trim(), ''); assert.ok((await page.locator('.inmind path').first().getAttribute('d'))!.startsWith('M'));
  await page.locator('.jarvis', { hasText: 'It is written down.' }).waitFor(); await page.locator('.thought').first().waitFor({ state: 'detached', timeout: 10_000 });
});
test('a question: the mind takes another shape and the card is there', async () => {
  await say(page, 'send a mail'); await page.locator('.approval').waitFor(); await page.waitForFunction(() => { const c = (window as unknown as { jarvisCore: { state: string; loaded: string } }).jarvisCore; return c.state === 'alert' && c.loaded === 'question'; }, null, { timeout: 20_000 }); await page.getByRole('button', { name: 'Do not allow' }).click(); await page.locator('.approval').waitFor({ state: 'detached' });
});
test('four words in the menu lead to every page, and a word opens the page used last', async () => {
  const menu = page.getByRole('navigation', { name: 'Main' }); assert.deepEqual(await menu.getByRole('button').allInnerTexts(), ['Talk', 'Work', 'Memory', 'Settings']);
  let pages = 1; for (const g of ['Work', 'Memory', 'Settings']) { await menu.getByRole('button', { name: g }).click(); const line = page.getByRole('navigation', { name: `Pages: ${g}` }); await line.waitFor(); for (const b of await line.getByRole('button').all()) { await b.click(); assert.equal(await b.getAttribute('aria-current'), 'page'); assert.equal(await menu.getByRole('button', { name: g }).getAttribute('aria-current'), 'page'); pages++; } }
  assert.ok(pages >= 14, String(pages)); await menu.getByRole('button', { name: 'Memory' }).click(); await page.getByRole('navigation', { name: 'Pages: Memory' }).getByRole('button', { name: 'Contacts' }).click(); await menu.getByRole('button', { name: 'Talk' }).click(); await menu.getByRole('button', { name: 'Memory' }).click(); assert.match(page.url(), /contacts/); assert.deepEqual(errors, []);
});
