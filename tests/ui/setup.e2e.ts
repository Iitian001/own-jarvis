import assert from 'node:assert/strict';
import { test } from 'node:test';
import { builtPage, drive, say } from './drive.ts';

const dist = builtPage();
test('first run: name, key, and the first answer, in a fresh copy', async () => {
  const n = await drive({ dist, ready: false, provider: false }); try { const { page: p } = await n.open(); n.fake.script(() => ({ text: 'Nice to meet you.' })); await p.getByLabel('Your name').fill('Sam'); await p.keyboard.press('Enter');
    await p.getByRole('radio', { name: 'Lotus' }).click(); await p.waitForFunction(() => document.querySelector('.looks [aria-checked=true]')?.textContent === 'Lotus'); assert.equal(n.app.core.settings.get().look.shape, 'lotus'); if (process.env.SETUP_OUT) await p.screenshot({ path: process.env.SETUP_OUT.replace('.png', '-look.png') }); await p.getByRole('button', { name: 'Next' }).click();
    await p.getByRole('button', { name: /another provider instead/ }).click(); await p.getByLabel('Service').selectOption('other'); await p.getByLabel('Name').fill('Mine'); await p.getByLabel('Address').fill(n.fake.url); await p.getByLabel(/^Key/).fill('k'); await p.getByRole('button', { name: 'Save and test' }).click();
    await p.locator('.provider', { hasText: 'Mine' }).getByText('In use').waitFor({ timeout: 10000 }); await p.getByText('it can only talk').waitFor(); // the models were chosen by the test, and its result stays readable
    await p.getByRole('button', { name: 'Next' }).click();
    // What Jarvis should know: a list to look at first, only the ticked lines are kept, and a password never.
    const kept = () => n.app.db.prepare("select area, text from memories where status='active' order by text").all(); await p.getByLabel('About you', { exact: true }).fill('I study architecture\nPeople:\n- Maya is my sister\n- Tom is my neighbour\nmy password is correct horse battery'); await p.getByRole('button', { name: 'Show me the list' }).click();
    await p.getByText('Nothing is saved yet').waitFor(); assert.deepEqual(kept(), []); await p.getByLabel('Keep: Tom is my neighbour').uncheck(); await p.getByRole('button', { name: 'Keep 3' }).click(); await p.getByText('looks like a password').waitFor();
    assert.deepEqual(kept(), [{ area: 'about', text: 'I study architecture' }, { area: 'people', text: 'Maya is my sister' }]); if (process.env.SETUP_OUT) await p.screenshot({ path: process.env.SETUP_OUT }); await p.getByRole('button', { name: 'Next' }).click(); const voice = p.getByRole('button', { name: /Only type|Go on|Next/ }); if (await p.getByText('talk out loud').isVisible()) await voice.first().click(); await p.getByRole('button', { name: 'Start talking' }).click(); await p.getByText(/Good (morning|afternoon|evening)|Still up/).first().waitFor(); await say(p, 'Hello'); await p.locator('.jarvis', { hasText: 'Nice to meet you' }).waitFor(); assert.equal(n.app.core.settings.get().owner.name, 'Sam');
  } finally { await n.close(); }
});
