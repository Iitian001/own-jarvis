/** The Journal page in a real browser: numbers, search, filters, one line opened, deleting, and the report. JARVIS_SHOTS=<folder> also takes pictures. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import type { JournalRow } from '../../shared/index.ts';
import { Book, dayOf } from '../../server/journal/book.ts';
import { drive } from '../ui/drive.ts';

const d = await drive(); after(() => d.close());
const b = new Book(d.app.db), day = 864e5, now = Date.now(); let n = 0;
const put = (o: Partial<JournalRow>): void => { const ts = o.ts ?? now - 60_000 * ++n; b.add({ id: `r${++n}`, ts, day: dayOf(ts), source: 'typed', own: true, text: 'open notepad', way: 'instant', result: 'done', reason: '', fault: '', ms: 240, waited: 0, slow: false, steps: [], apps: [], version: '0.1.0 (bbbbbbb)', ...o }); };
put({ text: 'play Gulmohar by Shreya', source: 'spoken', way: 'recipe', result: 'failed', reason: 'I found no video like that.', ms: 4200, slow: true, speech: { ms: 310, engine: 'whisper', heard: 'play gul mohar by shreya' }, steps: [{ what: 'Open YouTube', ms: 1900, ok: true, on: 'screen' }, { what: 'Press the first song', ms: 2100, ok: false, on: 'screen', why: 'It was not there.' }], apps: ['youtube'], again: 'repeated', againText: 'play Gulmohar song' });
put({ text: 'open the other one', result: 'unclear', reason: 'Which one do you mean?' }); put({ text: 'hide all windows', result: 'stopped', reason: 'Stopped, or you said something new.' }); put({}); for (let i = 1; i < 6; i++) { put({ ts: now - i * day, version: '0.1.0 (aaaaaaa)' }); put({ ts: now - i * day - 1000, text: 'mute', result: i % 2 ? 'failed' : 'done', reason: i % 2 ? 'The sound did not change.' : '', version: '0.1.0 (aaaaaaa)' }); }
const { page, errors } = await d.open(), shot = async (name: string): Promise<void> => { if (process.env.JARVIS_SHOTS) await page.screenshot({ path: path.join(process.env.JARVIS_SHOTS, `${name}.png`), fullPage: false }); };
await page.locator('.composer').waitFor({ timeout: 15000 }); await page.evaluate(() => { location.hash = '#/journal'; }); const list = page.locator('.v-journal-list'), lines = list.locator('li:not(.day)'); await list.waitFor();

test('numbers, the week, and what one line holds', async () => {
  await page.locator('.v-journal-nums', { hasText: 'Asked' }).waitFor(); assert.match(await page.locator('.v-journal-nums').innerText(), /14/); assert.equal(await page.locator('.v-journal-week li').count(), 7); assert.equal(await lines.count(), 14); await shot('journal');
  await lines.filter({ hasText: 'Gulmohar' }).getByRole('button').first().click(); const more = page.locator('.v-journal-more'); await more.waitFor(); const t = await more.innerText(); for (const w of [/Spoken/, /play gul mohar by shreya/, /Press the first song/, /It was not there/, /play Gulmohar song/, /bbbbbbb/]) assert.match(t, w); await more.scrollIntoViewIfNeeded(); await shot('journal-line'); await lines.filter({ hasText: 'Gulmohar' }).getByRole('button').first().click();
});
test('search and filters', async () => {
  const count = async (want: number): Promise<void> => { for (let i = 0; i < 60 && (await lines.count()) !== want; i++) await page.waitForTimeout(50); assert.equal(await lines.count(), want); };
  await page.getByRole('radio', { name: 'Went wrong' }).click(); await count(5); await page.getByRole('radio', { name: 'Slow' }).click(); await count(1); await page.getByRole('radio', { name: 'Spoken' }).click(); await count(1); await page.getByRole('radio', { name: 'All' }).click(); await page.getByLabel('Search the journal').fill('MUTE'); await count(5); await page.getByLabel('Search the journal').fill(''); await count(14);
});
test('the report is shown before it is given to anyone, and masked', async () => {
  await page.getByRole('button', { name: 'Write a report' }).click(); const text = page.locator('.v-journal-report'); await text.waitFor(); const t = await text.innerText(); assert.match(t, /# Jarvis report/); assert.ok(!t.includes('Gulmohar') && !t.includes('Shreya')); await text.scrollIntoViewIfNeeded(); await shot('journal-report'); assert.equal(fs.readdirSync(path.join(d.app.config.dataDir, 'reports')).length, 1);
});
test('delete a day, and the switch', async () => {
  const day0 = list.locator('li.day').first(); await day0.getByRole('button').click(); await day0.getByRole('button', { name: 'Delete this day' }).click(); for (let i = 0; i < 60 && (await lines.count()) !== 10; i++) await page.waitForTimeout(50); assert.equal(await lines.count(), 10); assert.equal(b.size(), 10);
  await page.getByRole('switch', { name: /Keep the journal/ }).click(); await page.getByText('The journal is off.').waitFor(); assert.equal(d.app.core.settings.get().improve.learn, false); assert.deepEqual(errors.filter((e) => !/ERR_CONNECTION|WebSocket/.test(e)), []);
});
test('phone and small laptop: nothing runs over the side; a deleted line takes the open report along; older lines stay open when a new one comes', async () => {
  const t = Date.now() - 2 * day; for (let i = 0; i < 230; i++) put({ id: `s${i}`, ts: t, text: i % 9 ? 'open notepad' : 'please open the program with the very long name that somebody gave to it and then put it on the other screen' });
  await d.owner.api('PATCH', '/api/settings', { improve: { learn: true } });
  for (const [name, size] of [['phone', { width: 390, height: 780 }], ['laptop', { width: 1280, height: 720 }]] as const) {
    const p = await d.open(size); await p.page.locator('.composer').waitFor({ timeout: 15000 }); await p.page.evaluate(() => { location.hash = '#/journal'; }); const l = p.page.locator('.v-journal-list li:not(.day)'); await l.first().waitFor(); const wide = (): Promise<number> => p.page.evaluate(() => document.documentElement.scrollWidth - innerWidth), until = async (want: number): Promise<void> => { for (let i = 0; i < 80 && (await l.count()) !== want; i++) await p.page.waitForTimeout(50); assert.equal(await l.count(), want); };
    await until(100); assert.ok((await wide()) <= 0, `${name}: ${await wide()} too wide`); if (process.env.JARVIS_SHOTS) await p.page.screenshot({ path: path.join(process.env.JARVIS_SHOTS, `journal-${name}.png`) });
    await p.page.getByRole('button', { name: 'Show older' }).click(); await until(200); await p.page.getByRole('button', { name: 'Write a report' }).click(); const rep = p.page.locator('.v-journal-report'); await rep.waitFor(); await rep.scrollIntoViewIfNeeded(); assert.ok((await wide()) <= 0); if (process.env.JARVIS_SHOTS) await p.page.screenshot({ path: path.join(process.env.JARVIS_SHOTS, `journal-${name}-report.png`) });
    await l.nth(150).getByRole('button').first().click(); const more = p.page.locator('.v-journal-more'); await more.getByRole('button', { name: 'Delete' }).click(); await more.getByRole('button', { name: 'Delete it' }).click(); await rep.waitFor({ state: 'detached' }); await p.page.waitForTimeout(500); assert.equal(await l.count(), 200, 'the older lines are still shown'); assert.deepEqual(p.errors.filter((e) => !/ERR_CONNECTION|WebSocket/.test(e)), []); await p.page.close();
  }
});
