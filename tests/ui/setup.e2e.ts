import assert from 'node:assert/strict';
import { test } from 'node:test';
import { builtPage, drive, say } from './drive.ts';

const dist = builtPage();
test('first run: name, key, and the first answer, in a fresh copy', async () => {
  const n = await drive({ dist, ready: false, provider: false }); try { const { page: p } = await n.open(); n.fake.script(() => ({ text: 'Nice to meet you.' })); await p.getByLabel('Your name').fill('Sam'); await p.keyboard.press('Enter');
    await p.getByRole('button', { name: /another provider instead/ }).click(); await p.getByLabel('Service').selectOption('other'); await p.getByLabel('Name').fill('Mine'); await p.getByLabel('Address').fill(n.fake.url); await p.getByLabel(/^Key/).fill('k'); await p.getByRole('button', { name: 'Save and test' }).click();
    await p.locator('.provider', { hasText: 'Mine' }).getByText('In use').waitFor({ timeout: 10000 }); await p.getByText('it can only talk').waitFor(); // the models were chosen by the test, and its result stays readable
    await p.getByRole('button', { name: 'Next' }).click(); const voice = p.getByRole('button', { name: /Only type|Go on|Next/ }); if (await p.getByText('talk out loud').isVisible()) await voice.first().click(); await p.getByRole('button', { name: 'Start talking' }).click(); await p.getByText(/Good (morning|afternoon|evening)|Still up/).first().waitFor(); await say(p, 'Hello'); await p.locator('.jarvis', { hasText: 'Nice to meet you' }).waitFor(); assert.equal(n.app.core.settings.get().owner.name, 'Sam');
  } finally { await n.close(); }
});
