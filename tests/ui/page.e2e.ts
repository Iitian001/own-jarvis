import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { builtPage, drive, say } from './drive.ts';

const dist = builtPage(), d = await drive({ dist }); after(() => d.close());
d.fake.script((r) => r.toolOutputs.length ? { text: `Result was: ${r.toolOutputs.at(-1)!.slice(0, 60)}` } : /note/.test(r.text) ? { toolCalls: [{ name: 'probe_note', args: { text: 'Buy oat milk' } }] } : /mail/.test(r.text) ? { toolCalls: [{ name: 'probe_send', args: { to: 'anna@example.com', text: 'x'.repeat(30) + '\n' + 'line\n'.repeat(60) + 'LAST LINE' } }] } : /slow/.test(r.text) ? { chunks: Array.from({ length: 200 }, (_, i) => `word${i} `), gapMs: 60 } : /evil/.test(r.text) ? { text: '<img src=x onerror="window.pwned=1"><script>window.pwned=1</script> [x](javascript:window.pwned=1) ![pic](https://evil.example/a.png) [www.**mybank**.com](https://evil.example/login)' } : { text: 'Hello **there**.\n\n- one\n- two' });
const { page } = await d.open(); await page.locator('.composer').waitFor({ timeout: 15000 });
const wait = async (f: () => boolean | Promise<boolean>, what: string) => { for (let i = 0; i < 120; i++) { if (await f()) return; await page.waitForTimeout(50); } throw new Error('never happened: ' + what); };

test('talking: streaming answer with real markdown, and it is still there after a reload', async () => {
  await say(page, 'Hi'); await page.locator('.jarvis strong', { hasText: 'there' }).waitFor(); assert.equal(await page.locator('.jarvis .md li').count(), 2);
  await wait(async () => (await page.locator('.jarvis footer').count()) === 1, 'answer ended'); assert.equal(await page.locator('.jarvis').count(), 1, 'the answer shows once');
  await page.reload(); await page.locator('.jarvis strong', { hasText: 'there' }).waitFor(); assert.equal(await page.locator('.you').count(), 1);
});
test('a reply cannot run code, load outside pictures or make a script link', async () => {
  const asked: string[] = []; page.on('request', (r) => { if (!r.url().startsWith(d.app.url) && /^https?:/.test(r.url())) asked.push(r.url()); });
  await say(page, 'evil please'); await page.locator('.jarvis a', { hasText: 'Picture: pic' }).waitFor(); assert.equal(await page.evaluate(() => (window as { pwned?: number }).pwned), undefined); assert.equal(await page.locator('.md img, .md script, a[href^="javascript"]').count(), 0); assert.deepEqual(asked, []); await page.locator('.jarvis a', { hasText: 'www.mybank.com (goes to evil.example)' }).waitFor();
});
test('a tool shows what it did, and Undo really undoes it', async () => {
  await say(page, 'Write a note'); const row = page.locator('.tool', { hasText: 'Buy oat milk' }); await row.waitFor(); await row.getByRole('button', { name: 'Undo' }).click(); await row.getByText('Undone').waitFor(); assert.deepEqual(d.done, ['Buy oat milk', 'undo Buy oat milk']);
});
test('approval: the whole action is on the card, a fast double click does nothing, no means no, yes works once', async () => {
  await say(page, 'Send a mail'); const card = page.locator('.approval'); await card.waitFor(); assert.equal(await card.getByRole('button', { name: 'Allow once' }).isDisabled(), true, 'not clickable the moment it appears');
  assert.match((await card.textContent())!, /Ctrl\+Alt\+Y allows and Ctrl\+Alt\+N refuses/); assert.match((await card.textContent())!, /Allow with the mouse still works/);
  const pre = card.locator('#ap-d'); assert.match((await pre.textContent())!, /To: anna@example\.com[\s\S]*LAST LINE$/); await card.getByText('There is more').waitFor(); await pre.evaluate((e) => { e.scrollTop = e.scrollHeight; }); await card.getByText('There is more').waitFor({ state: 'detached' });
  assert.match(await page.title(), /Needs your OK/); assert.match((await page.locator('header [role=status]').textContent())!, /Needs your OK/); await card.getByRole('button', { name: 'Do not allow' }).click(); await card.waitFor({ state: 'detached' }); assert.ok(!d.done.includes('anna@example.com')); await page.locator('.tool.bad', { hasText: 'You said no' }).waitFor();
  await say(page, 'Send that mail again'); await card.waitFor(); const yes = card.getByRole('button', { name: 'Allow once' }); await wait(() => yes.isEnabled(), 'enabled'); await yes.click(); await wait(() => d.done.filter((x) => x === 'anna@example.com').length === 1, 'sent once'); await card.waitFor({ state: 'detached' });
});
test('Stop ends a running answer; pressed again it turns everything off, and the page says so', async () => {
  await say(page, 'slow one'); await page.getByText('word3').waitFor(); await page.locator('header .stop').click(); await page.getByText('Stopped.', { exact: true }).waitFor(); await page.getByRole('button', { name: 'Turn all off' }).click();
  await page.getByText('Everything is off. No action').waitFor(); assert.equal(d.app.core.safety.state.halted, true); await page.locator('header .stop').click(); await wait(() => !d.app.core.safety.state.halted, 'back on');
});
test('after a lost connection the page says so, comes back by itself, keeps what was typed, and still works', async () => {
  const ws = (d.app.core.ws as unknown as { wss: { clients: Set<{ terminate(): void }> } }).wss, old = [...ws.clients]; await page.fill('.composer textarea', 'keep me');
  await page.evaluate(() => { const seen: string[] = []; (window as unknown as { seen: string[] }).seen = seen; new MutationObserver(() => seen.push(document.querySelector('header [role=status]')?.textContent ?? '')).observe(document.querySelector('header')!, { subtree: true, childList: true, characterData: true }); });
  for (const c of old) c.terminate(); await wait(() => ws.clients.size > 0 && ![...ws.clients].some((c) => old.includes(c)), 'a new connection'); await wait(async () => /Ready/.test((await page.locator('header [role=status]').textContent()) ?? ''), 'ready again');
  assert.ok((await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).some((x) => !/Ready/.test(x)), 'the loss was shown'); assert.equal(await page.inputValue('.composer textarea'), 'keep me');
  const n = await page.locator('.jarvis').count(); await page.locator('.composer textarea').press('Enter'); await wait(async () => (await page.locator('.jarvis').count()) > n, 'an answer');
});
