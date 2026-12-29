/** The live camera in the page: never on without its sign, off by the button, by words, by Stop and when the window is put away. Uses Chromium's fake camera. */
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { builtPage, drive, say } from './drive.ts';

const dist = builtPage(), d = await drive({ dist }); after(() => d.close());
const watch = () => { const w = window as unknown as { live: () => number; streams: MediaStream[] }; w.streams = []; const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = (c) => g(c).then((s) => { w.streams.push(s); return s; }); w.live = () => w.streams.flatMap((s) => s.getTracks()).filter((t) => t.readyState === 'live').length; };
const { page, errors } = await d.open({ width: 1440, height: 900 }, watch); await page.locator('.composer').waitFor({ timeout: 15_000 });
const live = () => page.evaluate(() => (window as unknown as { live: () => number }).live()), sign = page.locator('.seeing'), eyes = () => d.app.ctx.services.get('camera'), gone = async () => { await sign.waitFor({ state: 'detached', timeout: 8000 }); assert.equal(await live(), 0); for (let i = 0; eyes().on && i < 40; i++) await page.waitForTimeout(50); assert.equal(eyes().on, false); };

test('off at the start; the button turns it on with the live picture and the sign, and off again', async () => {
  assert.equal(await sign.count(), 0); assert.equal(await live(), 0); await page.getByRole('button', { name: 'Let Jarvis see through the camera' }).click(); await sign.waitFor({ timeout: 10_000 }); await sign.getByText('Camera on').waitFor(); assert.ok((await live()) > 0);
  await page.waitForFunction(() => (document.querySelector('.seeing video') as HTMLVideoElement).videoWidth > 0); for (let i = 0; !eyes().on && i < 40; i++) await page.waitForTimeout(50); assert.equal(eyes().on, true); await sign.getByRole('button', { name: 'Turn off' }).click(); await gone();
});
test('by words, and the question takes a real picture along', async () => {
  let got = 0; d.fake.script((r) => { const m = /data:image\/jpeg;base64,([A-Za-z0-9+/]{400,})/.exec(JSON.stringify(r.body)); got = m ? m[1]!.length : 0; return { text: 'A test picture.' }; });
  await say(page, 'turn on the camera'); await sign.waitFor({ timeout: 10_000 }); await page.getByText('I can see you now.').waitFor(); await say(page, 'what is this'); await page.getByText('A test picture.').first().waitFor({ timeout: 15_000 }); assert.ok(got > 2000, `${got}`); assert.ok(eyes().last!.w > 300); await say(page, 'camera off'); await gone();
});
test('one single look without turning it on: the camera closes again', async () => { d.fake.script(() => ({ text: 'One look was enough.' })); await say(page, 'what am I holding'); await page.getByText('One look was enough.').waitFor({ timeout: 20_000 }); assert.ok(eyes().last); assert.equal(eyes().on, false); await page.waitForTimeout(200); assert.equal(await live(), 0); assert.equal(await sign.count(), 0); });
test('Stop everything, and putting the window away, turn it off', async () => {
  await say(page, 'turn on the camera'); await sign.waitFor({ timeout: 10_000 }); d.app.core.safety.kill('test'); await gone(); d.app.core.safety.release(); await page.waitForTimeout(300);
  await page.getByRole('button', { name: 'Let Jarvis see through the camera' }).click(); await sign.waitFor({ timeout: 10_000 }); await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await gone(); await page.evaluate(() => { delete (document as unknown as { hidden?: boolean }).hidden; });
});
test('a phone sees the sign too, and nothing went wrong', async () => { await page.setViewportSize({ width: 390, height: 844 }); await page.getByRole('button', { name: 'Let Jarvis see through the camera' }).click(); await sign.waitFor({ timeout: 10_000 }); const b = (await sign.boundingBox())!; assert.ok(b.x >= 0 && b.x + b.width <= 390 && b.y >= 0); d.app.core.bus.emit({ type: 'notice', level: 'info', text: 'A message that comes while the camera is on.' }); const n = page.locator('.toasts > *').first(); await n.waitFor(); const m = (await n.boundingBox())!; assert.ok(m.y >= b.y + b.height, 'a message lies over the camera sign'); await sign.getByRole('button', { name: 'Turn off' }).click(); await gone(); assert.deepEqual(errors.filter((e) => !/409|400/.test(e)), []); });
test('with its sign on top of Windows the camera stays on behind another program, and goes off with that sign', async () => {
  await page.setViewportSize({ width: 1440, height: 900 }); const { pairedPage } = await import('../helpers.ts'), top = await (await pairedPage(d.app)).open(); top.ws.send(JSON.stringify({ type: 'overlay.here' })); top.ws.send(JSON.stringify({ type: 'overlay.status', keys: '', why: '', bar: true, glass: true, eyes: true })); await page.waitForTimeout(200);
  await page.getByRole('button', { name: 'Let Jarvis see through the camera' }).click(); await sign.waitFor({ timeout: 10_000 }); await page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); }); await page.waitForTimeout(500); assert.ok((await live()) > 0, 'it stays on'); assert.equal(eyes().on, true); top.ws.close(); await gone(); await page.evaluate(() => { delete (document as unknown as { hidden?: boolean }).hidden; });
});
