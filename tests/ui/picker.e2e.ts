import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { builtPage, drive } from './drive.ts';

const d = await drive({ dist: builtPage() }); after(() => d.close());
const { page } = await d.open(); await page.locator('.composer').waitFor({ timeout: 15000 });
const wait = async (f: () => boolean | Promise<boolean>, what: string) => { for (let i = 0; i < 120; i++) { if (await f()) return; await page.waitForTimeout(50); } throw new Error('never happened: ' + what); }, pick = () => d.app.core.settings.get().pick;

test('who picks when no rule knows a sentence: word matching at first, buttons off; a model that does not run is said plainly; all of it is saved', async () => {
  await page.evaluate(() => { location.hash = '#/settings/screen'; }); const box = page.getByLabel('When no rule knows a sentence'); await box.waitFor(); assert.equal(pick().way, 'words'); assert.equal(pick().buttons, false);
  await box.scrollIntoViewIfNeeded(); if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-words.png` });
  const also = page.getByLabel('Also for buttons'); await also.click(); await wait(() => pick().buttons, 'buttons on');
  await box.selectOption('jev'); await wait(() => pick().way === 'jev', 'jev'); await page.getByText('Nothing answers at port 9931').waitFor(); if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}-jev.png` });
  await box.selectOption('off'); await wait(() => pick().way === 'off', 'off'); await wait(async () => (await also.count()) === 0, 'no switch when it is off');
});
