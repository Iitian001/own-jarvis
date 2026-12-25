/** Camera still: off until a click, one photo, then off. Uses Chromium's fake camera. */
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { builtPage, drive } from './drive.ts';

const dist = builtPage(), d = await drive({ dist }); after(() => d.close());
const watch = () => {
  const w = window as unknown as { camCalls: number; camLive: () => number; camStreams: MediaStream[] };
  w.camCalls = 0; w.camStreams = [];
  const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = (c) => { w.camCalls++; return g(c).then((s) => { w.camStreams.push(s); return s; }); };
  w.camLive = () => w.camStreams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === 'live').length;
};
const { page } = await d.open({ width: 1440, height: 900 }, watch); await page.locator('.composer').waitFor({ timeout: 15000 });
const live = () => page.evaluate(() => (window as unknown as { camLive: () => number }).camLive());
const calls = () => page.evaluate(() => (window as unknown as { camCalls: number }).camCalls);

test('the camera stays off until the owner asks for a photo', async () => {
  assert.equal(await calls(), 0); assert.equal(await live(), 0);
  assert.equal(await page.locator('video').count(), 0);
  await page.waitForTimeout(400); assert.equal(await calls(), 0, 'nothing starts the camera in the background');
});

test('one click takes one still, puts it in the composer like a pasted picture, and turns the camera off', async () => {
  await page.getByRole('button', { name: 'Take a photo' }).click();
  await page.locator('.bits img[alt="Picture 1"]').waitFor({ timeout: 10_000 });
  assert.equal(await calls(), 1); assert.equal(await live(), 0, 'camera tracks must stop after the still');
  assert.equal(await page.locator('video').count(), 0, 'no live camera stays on the page');
  assert.equal(await page.locator('.cam-on').count(), 0);
  const src = await page.locator('.bits img[alt="Picture 1"]').getAttribute('src'); assert.match(src ?? '', /^data:image\/jpeg;base64,/);
  await page.getByRole('button', { name: 'Take a photo' }).click();
  await page.locator('.bits img[alt="Picture 2"]').waitFor({ timeout: 10_000 });
  assert.equal(await calls(), 2); assert.equal(await live(), 0);
});

test('the photo is sent as a picture, the same way as a paste', async () => {
  d.fake.script(() => ({ text: 'I see the photo.' }));
  await page.locator('.composer textarea').fill('What is this?'); await page.keyboard.press('Enter');
  await page.locator('.you .sent-pics img').first().waitFor({ timeout: 10_000 });
  await page.getByText('I see the photo.').waitFor({ timeout: 15_000 });
  const body = JSON.stringify(d.fake.requests.at(-1)?.body ?? {});
  assert.match(body, /input_image|image_url|"type":"image"/);
  assert.equal(await live(), 0);
});
