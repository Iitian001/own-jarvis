import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { builtPage, drive, say } from './drive.ts';

const d = await drive({ dist: builtPage() }); after(() => d.close()); d.fake.script(() => ({ text: 'Hello **there**.' }));
test('a computer without 3D graphics gets the whole app, in words', async () => {
  const { page, errors } = await d.open({ width: 1280, height: 800 }, () => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, k: string, ...a: unknown[]) { return /webgl/.test(k) ? null : (g as (...x: unknown[]) => unknown).call(this, k, ...a); } as typeof g; });
  await page.locator('.composer').waitFor({ timeout: 15000 }); await page.waitForFunction(() => 'nogl' in document.documentElement.dataset); /* the picture starts a moment after the page */ await say(page, 'Hi'); await page.locator('.jarvis strong', { hasText: 'there' }).waitFor(); assert.deepEqual(errors.filter((e) => !/WebGL/.test(e)), []); await page.close();
});
test('less motion: the page follows the Windows setting and nothing animates', async () => {
  const { page } = await d.open({ width: 1280, height: 800 }, undefined, { reducedMotion: 'reduce' }); await page.locator('.composer').waitFor({ timeout: 15000 });
  assert.equal(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length), 0); await page.close();
});
test('with two pages open, an answer given on one closes the question on the other', async () => {
  const a = (await d.open()).page, b = (await d.open()).page; for (const p of [a, b]) await p.locator('.composer').waitFor({ timeout: 15000 }); d.fake.script((r) => (r.toolOutputs.length ? { text: 'Fine.' } : { toolCalls: [{ name: 'probe_send', args: { to: 'anna@example.com', text: 'Hi' } }] }));
  await say(a, 'Mail her'); for (const p of [a, b]) await p.locator('.approval').waitFor(); await b.getByRole('button', { name: 'Do not allow' }).click(); await a.locator('.approval').waitFor({ state: 'detached' }); assert.deepEqual(d.done, []);
});
