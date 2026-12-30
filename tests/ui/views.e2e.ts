import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { agent, builtPage, drive, mission, say } from './drive.ts';

const dist = builtPage(), d = await drive({ dist }); after(() => d.close());
d.fake.script((r) => r.toolOutputs.length ? { text: 'Noted.' } : /note/.test(r.text) ? { toolCalls: [{ name: 'probe_note', args: { text: 'Buy oat milk' } }] } : { text: 'Hello.' });
const { page, errors } = await d.open(); await page.locator('.composer').waitFor({ timeout: 15000 });
const wait = async (f: () => boolean | Promise<boolean>, what: string) => { for (let i = 0; i < 120; i++) { if (await f()) return; await page.waitForTimeout(50); } throw new Error('never happened: ' + what); };
await say(page, 'Write a note'); await page.locator('.tool', { hasText: 'Buy oat milk' }).waitFor();

test('every view and settings page opens without an error', async () => {
  for (const v of ['swarm', 'briefing', 'missions', 'memory', 'reminders', 'activity', 'journal', 'improve', ...['accounts', 'mail', 'you', 'voice', 'screen', 'safety', 'background', 'limits', 'look', 'connections', 'skills', 'tools', 'status'].map((x) => 'settings/' + x)]) { await page.evaluate((x) => { location.hash = '#/' + x; }, v); await page.waitForTimeout(150); assert.equal(await page.getByText('could not be shown').count(), 0, v); assert.ok((await page.locator('.page h2').first().textContent())!.length > 2, v); }
  await page.evaluate(() => { location.hash = '#/activity'; }); await page.locator('.log', { hasText: 'Write a note' }).waitFor();
});
test('settings are saved on the server; the theme changes at once; auto mode turns the page red and shows its end', async () => {
  await page.evaluate(() => { location.hash = '#/settings/look'; }); for (const [name, id] of [['Galaxy', 'galaxy'], ['Cosmos', 'cosmos'], ['Jellyfish', 'jellyfish'], ['Brain', 'brain']] as const) { await page.getByRole('radio', { name: new RegExp(`^${name}`) }).click(); await wait(() => page.evaluate((f) => (window as unknown as { jarvisCore: { figure: string } }).jarvisCore.figure === f, id), name); assert.equal(d.app.core.settings.get().look.shape, id); }
  await page.getByRole('radio', { name: /Vigil/ }).click(); await wait(() => page.evaluate(() => document.documentElement.dataset.theme === 'vigil'), 'theme'); assert.equal(d.app.core.settings.get().look.theme, 'vigil');
  await page.evaluate(() => { location.hash = '#/settings/safety'; }); await page.getByRole('radio', { name: /^Auto/ }).click(); await page.locator('.limits', { hasText: 'Auto until' }).waitFor(); assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'crimson'); await page.getByRole('radio', { name: /^Careful/ }).click(); await wait(() => page.evaluate(() => document.documentElement.dataset.theme === 'vigil'), 'back');
});
test('agents: one body per running agent, named, each with its own Stop', async () => {
  const list = [agent('a1', 'Researcher', 'reading a.com'), agent('a2', 'Prices', 'comparing shops')]; d.app.core.bus.emit({ type: 'mission', mission: mission(list) }); await page.evaluate(() => { location.hash = '#/swarm'; }); await page.getByRole('button', { name: 'Stop Prices' }).waitFor(); await wait(async () => (await page.locator('.alabel').count()) === 2, 'labels'); await wait(async () => (await page.evaluate(() => (window as unknown as { jarvisCore: { state: string } }).jarvisCore.state)) === 'working', 'working');
  d.app.core.bus.emit({ type: 'agent', agent: { ...list[1]!, state: 'done' } }); await wait(async () => (await page.locator('.alabel').count()) === 1, 'one left'); d.app.core.bus.emit({ type: 'mission', mission: mission([], { state: 'done' }) });
});
test('commands: Ctrl+K opens, words that match nothing are sent to Jarvis', async () => {
  await page.keyboard.press('Control+k'); await page.keyboard.type('memory'); await page.keyboard.press('Enter'); await page.getByRole('heading', { name: 'Memory' }).waitFor(); await page.keyboard.press('Control+k'); await page.keyboard.type('zqx what is this'); await page.keyboard.press('Enter'); await page.locator('.you', { hasText: 'zqx what is this' }).waitFor();
});
test('Memory: the box to write in stays wide enough, also on a laptop at 125 or 150 percent', async () => {
  for (const width of [1440, 1229, 1024, 800, 390]) { await page.setViewportSize({ width, height: 700 }); await page.evaluate(() => { location.hash = '#/memory'; }); const box = page.getByLabel('New memory'); await box.waitFor(); await page.waitForTimeout(400); const w = (await box.boundingBox())!.width; assert.ok(w >= 230, `${width}: ${Math.round(w)}px`); }
});
test('phone size: nothing is wider than the screen on any view', async () => {
  await page.setViewportSize({ width: 390, height: 844 }); for (const v of ['talk', 'swarm', 'briefing', 'missions', 'memory', 'reminders', 'activity', 'journal', 'improve', 'settings/accounts', 'settings/mail', 'settings/safety', 'settings/connections']) { await page.evaluate((x) => { location.hash = '#/' + x; }, v); await page.waitForTimeout(120); const over = await page.evaluate(() => { const s = document.querySelector('.scroll')!; return Math.max(document.documentElement.scrollWidth - innerWidth, s.scrollWidth - s.clientWidth); }); assert.ok(over <= 1, `${v} is ${over}px too wide`); }
  await page.setViewportSize({ width: 1440, height: 900 }); assert.deepEqual(errors.filter((e) => !/ERR_CONNECTION|WebSocket/.test(e)), []);
});
