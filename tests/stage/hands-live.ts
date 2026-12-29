/** Hand signs with the real engine: a film of real hands stands in for the camera, the page finds the hand, and a pretend Windows gets what the signs do. Not part of the test run: it needs the film and loads the engine's 8 MB model.
 *  node --import ./tests/home.mjs --import tsx tests/stage/hands-live.ts hands.mjpeg [seconds] [picture.png] */
import path from 'node:path';
import brain from '../../server/brain/module.ts';
import camera from '../../server/camera/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import providers from '../../server/providers/module.ts';
import { screenModule } from '../../server/screen/module.ts';
import { browser, pairedPage, tempDir, testApp } from '../helpers.ts';
import { FakeDesk } from '../screen/fake-desk.ts';
import { builtPage, GPU, say } from '../ui/drive.ts';

const [film, secs = '16', shot] = process.argv.slice(2), desk = new FakeDesk(); desk.screen = [1920, 1080]; desk.win('POWERPNT.EXE', 'Talk.pptx - PowerPoint');
const app = await testApp([providers, brain, camera, fastlane, screenModule({ hands: () => desk })], tempDir(), { webDist: builtPage() }), own = await pairedPage(app); await own.api('PATCH', '/api/settings', { owner: { name: 'Sam', language: 'en' }, look: { quality: 'low' } });
const chrome = await browser([...GPU, `--use-file-for-fake-video-capture=${path.resolve(film!)}`]), page = await (await chrome.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2 })).newPage(); const outside: string[] = []; page.on('request', (r) => { if (!/^(?:https?|wss?):\/\/(?:127\.0\.0\.1|localhost)[:/]|^(?:blob|data):/.test(r.url())) outside.push(r.url()); }); page.on('console', (m) => { if (m.type() === 'error') console.log('page:', m.text().slice(0, 200)); });
const t0 = Date.now(), at = (): string => `${((Date.now() - t0) / 1000).toFixed(1)} s`; app.core.bus.on('camera.sign', (e) => console.log(at(), 'sign:', e.text, e.ok ? '' : '(not done)')); app.core.bus.on('camera', (e) => console.log(at(), JSON.stringify(e.state)));
try {
  await page.goto(app.link()); await page.locator('.composer').waitFor(); await say(page, 'turn on hand control'); await page.locator('.seeing [aria-pressed=true]').getByText('Hand signs on').waitFor({ timeout: 25_000 }); console.log(at(), 'reading hands');
  let poses = ''; const end = Date.now() + Number(secs) * 1000; let taken = false; while (Date.now() < end) { const p = (await page.locator('.seeing .pose').textContent()) ?? ''; if (p !== poses) { poses = p; console.log(at(), 'pose:', p || '-'); if (shot && !taken && p) { taken = true; await page.waitForTimeout(250); await page.screenshot({ path: shot }); } } await page.waitForTimeout(60); }
  console.log('pictures read, ms each:', await page.locator('.seeing .pose').getAttribute('data-speed')); console.log('done on the desktop:', JSON.stringify(desk.log.filter((l) => !/watch|status|front/.test(l)).slice(0, 80))); console.log('asked anybody outside:', outside.length ? outside : 'no');
} finally { await chrome.close(); await app.close(); process.exit(0); }
