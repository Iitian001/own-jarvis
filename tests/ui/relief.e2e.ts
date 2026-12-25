/** The owner chose a moving picture on a computer that has to draw with its processor: it gives way by itself, says so, and the choice in Settings stays. */
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { drive } from './drive.ts';

const d = await drive({ quality: 'low', provider: false }); after(() => d.close());
type Core = { quality: string; relief: string | null; rest: number; cost: number };
test('drawing never takes the whole computer, also when the quality was chosen by hand', async () => {
  const { page } = await d.open({ width: 1366, height: 768 }); await page.locator('.composer textarea').waitFor({ timeout: 40_000 }); const core = () => page.evaluate(() => { const c = (window as unknown as { jarvisCore?: Core }).jarvisCore; return c ? { quality: c.quality, relief: c.relief, rest: c.rest, cost: c.cost } : null; });
  let c = await core(); for (const end = Date.now() + 30_000; Date.now() < end && !(c && c.rest); c = await core()) await page.waitForTimeout(200); assert.ok(c && c.rest >= c.cost * 2.5, JSON.stringify(c));
  await page.waitForTimeout(6000); c = await core(); if (c!.rest > 400) assert.equal(c!.quality, 'still', JSON.stringify(c)); if (c!.relief) await page.getByText(/Drawing (the moving picture took|takes)/).first().waitFor({ timeout: 5000 });
  assert.equal((await d.owner.api<{ look: { quality: string } }>('GET', '/api/settings')).body.look.quality, 'low');
});
