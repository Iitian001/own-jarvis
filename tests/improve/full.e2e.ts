import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { readState } from '../../scripts/versions.mjs';
import { FakeModel } from '../fake-model/server.ts';
import { browser, tempDir } from '../helpers.ts';
import { GPU } from '../ui/drive.ts';
import { checkout, GOOD, GRAM, plays } from './lab.ts';
import { start, wait } from './small.ts';

/* Everything is real here except the model: the starter, the server with all its parts, the page in a browser, the tests of the copy, the restart. */
const home = checkout({ page: true }), data = path.join(tempDir(), 'my data'); fs.mkdirSync(data); const fake = await new FakeModel().start(); fake.script(plays([GOOD]));
const jarvis = start({ home, data }), chrome = await browser(GPU); after(async () => { await chrome.close(); await jarvis.stop(); await fake.stop(); });
const now = () => JSON.parse(fs.readFileSync(path.join(data, 'run.json'), 'utf8')) as { pid: number; port: number; launchKey: string; starter: number }, dir = path.join(data, 'versions'), shot = async (n: string) => { if (process.env.JARVIS_SHOTS) await page.screenshot({ path: path.join(process.env.JARVIS_SHOTS, `${n}.png`) }); };
await wait(() => /#ticket=/.test(jarvis.out()), `it starts: ${jarvis.out()}`, 90_000).catch((e: unknown) => { console.error(jarvis.out()); throw e; });
const errors: string[] = [], page = await (await chrome.newContext({ viewport: { width: 1440, height: 900 } })).newPage(); page.on('pageerror', (e) => errors.push(e.message)); await page.addInitScript('globalThis.__name ??= (f) => f'); await page.goto(/http:\S+#ticket=\S+/.exec(jarvis.out())![0]);
const open = (v: string) => page.evaluate((x) => { location.hash = `#/${x}`; }, v);
{ const r = now(), url = (await (await fetch(`http://127.0.0.1:${r.port}/launch`, { method: 'POST', headers: { 'x-jarvis-launch': r.launchKey } })).json()) as { url: string }, base = `http://127.0.0.1:${r.port}`, { key } = (await (await fetch(`${base}/pair`, { method: 'POST', headers: { origin: base }, body: JSON.stringify({ ticket: url.url.split('#ticket=')[1] }) })).json()) as { key: string };
  const api = (m: string, p: string, b: unknown) => fetch(base + p, { method: m, headers: { 'x-jarvis-key': key, origin: base }, body: JSON.stringify(b) }).then((x) => x.json()) as Promise<{ id: string }>; await api('PATCH', '/api/settings', { owner: { name: 'Sam', language: 'en' }, look: { quality: 'low' } }); const p = await api('POST', '/api/providers', { label: 'Test', kind: 'openai-chat', baseUrl: fake.url, key: 'test-key', models: { fast: 'fake-fast', smart: 'fake-smart' } }); await api('POST', `/api/providers/${p.id}/test`, {}); fake.reset(); fake.script(plays([GOOD])); }

test('the owner asks on the page, says yes once, all tests run, Jarvis restarts with the new version', async () => {
  const old = now(); assert.ok(old.starter); await page.reload(); await page.locator('.composer').waitFor({ timeout: 20_000 }); await open('improve'); await page.getByRole('heading', { name: 'Improve', exact: true }).waitFor(); await page.getByText('No ideas yet').waitFor(); await shot('improve-1-empty');
  await page.getByLabel('What should be better?').fill('Understand "hide everything" at once'); await page.getByRole('button', { name: 'Prepare an update' }).click(); await page.getByRole('heading', { name: 'May I change my own code?' }).waitFor({ timeout: 60_000 }); await page.waitForTimeout(900); await shot('improve-2-question');
  const q = await page.locator('.approval').innerText(); for (const t of ['You said: Understand "hide everything" at once', 'none of it has run yet', 'All tests run on the changed copy', 'npm start -- --previous', 'can be undone']) assert.ok(q.includes(t), `${t}\n${q}`); assert.equal(await page.getByRole('button', { name: /for 30 days/ }).count(), 0);
  await page.getByRole('button', { name: /^The change: 2 files/ }).click(); await page.locator('.v-improve-file ins', { hasText: 'hide (?:all|everything)' }).waitFor(); await page.getByRole('button', { name: 'Allow once' }).click(); await page.getByText(/^Testing/).first().waitFor(); await shot('improve-3-testing');
  await page.getByRole('button', { name: 'Restart now' }).waitFor({ timeout: 90_000 }); await shot('improve-4-ready'); await page.getByRole('button', { name: 'Restart now' }).click();
  await wait(() => { try { return now().pid !== old.pid; } catch { return false; } }, 'another server', 40_000); assert.equal(now().starter, old.starter); await wait(() => readState(dir).trial?.starts === 0 && !!readState(dir).trial?.since, 'the starter looked at it'); assert.equal(readState(dir).active, 1);
  await page.locator('li', { hasText: 'Version 1:' }).getByText('In use').waitFor({ timeout: 40_000 }); await page.locator('.scroll .note', { hasText: 'I now run version 1' }).waitFor({ timeout: 10_000 }); await page.reload(); await page.locator('.scroll .note', { hasText: 'I now run version 1' }).waitFor({ timeout: 20_000 }); await shot('improve-5-new'); assert.ok(fs.existsSync(path.join(data, 'backups/before-version-1.sqlite'))); assert.ok(!fs.readFileSync(path.join(home, GRAM), 'utf8').includes('hide (?:all'));
});
test('"Go back" restarts with the original, and everything the owner saved is still there', async () => {
  const old = now(); await page.locator('li', { hasText: 'Original' }).getByRole('button', { name: 'Go back' }).click(); await page.getByRole('button', { name: 'Restart with it' }).click(); await wait(() => { try { return now().pid !== old.pid; } catch { return false; } }, 'the old one', 40_000);
  await page.locator('li', { hasText: 'Original' }).getByText('In use').waitFor({ timeout: 40_000 }); await page.getByText('You are back on the original version.').first().waitFor(); await shot('improve-6-back'); assert.equal(readState(dir).active, 0); await open('settings/you'); assert.equal(await page.getByRole('textbox').first().inputValue(), 'Sam'); await open('settings/limits'); await page.getByText('Work on its own code, for one day').waitFor();
});
test('phone size fits, and the page had no errors', async () => {
  await page.setViewportSize({ width: 390, height: 844 }); await open('improve'); await page.getByRole('heading', { name: 'Improve', exact: true }).waitFor(); await page.waitForTimeout(300); await shot('improve-7-phone'); const over = await page.evaluate(() => { const s = document.querySelector('.scroll')!; return s.scrollWidth - s.clientWidth; }); assert.ok(over <= 1, `${over} px too wide`); assert.deepEqual(errors, []);
});
test('the starter is ended hard: the server puts everything away and ends too', { skip: process.platform === 'win32' }, async () => {
  const { pid } = now(); jarvis.p.kill('SIGKILL'); await wait(() => { try { process.kill(pid, 0); return false; } catch { return true; } }, 'the server ends', 15_000); assert.equal(fs.existsSync(path.join(data, 'run.json')), false);
});
