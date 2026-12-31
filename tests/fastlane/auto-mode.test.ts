import assert from 'node:assert/strict';
import test from 'node:test';
import { autoWish } from '../../server/fastlane/auto-mode.ts';
import fastlane from '../../server/fastlane/module.ts';
import { pairedPage, testApp } from '../helpers.ts';

test('auto mode is understood in both languages, and nothing else is taken for it', () => {
  for (const s of ['Turn on auto mode', 'Jarvis, switch to auto mode please', 'turn auto mode on.', 'auto mode', 'automatic mode chalu karo', 'enable auto-mode', 'open automode', 'where is auto mode?']) assert.equal(autoWish(s), 'on', s);
  for (const s of ['turn off auto mode', 'switch the auto mode off', 'stop auto mode', 'auto mode band karo']) assert.equal(autoWish(s), 'off', s);
  for (const s of ['open auto', 'turn on dark mode', 'turn on auto mode and delete everything', 'write turn on auto mode in notepad', 'search for auto mode', 'turn on the mode', 'automate this', 'turn on auto save']) assert.equal(autoWish(s), undefined, s);
});
test('words never change the mode: they open the setting, and the owner clicks', async (t) => {
  const app = await testApp([fastlane]), page = await pairedPage(app), s = await page.open(); t.after(async () => { s.close(); await app.close(); });
  const fast = app.ctx.services.get('fastlane'), say = async (text: string): Promise<string> => ((await fast.tryHandle({ text, conversationId: 'c', source: 'voice', labels: { private: false, untrusted: false, urls: [], sites: [] } } as never)) as { say: string }).say;
  const mode = (m: string) => page.api('POST', '/api/safety/mode', { mode: m }), now = () => app.ctx.safety.state.mode;
  assert.match(await say('turn on auto mode'), /Click Auto/); assert.equal(now(), 'ask'); await s.waitFor('ui', (e) => e.do === 'open-view' && e.value === 'settings/safety'); assert.match(await say('turn off auto mode'), /already off/);
  assert.equal((await mode('auto')).status, 200); assert.match(await say('turn on auto mode'), /already on/); assert.match(await say('turn off auto mode'), /Click Careful/); assert.equal(now(), 'auto');
  await mode('locked'); await say('turn on auto mode'); await say('turn off auto mode'); assert.equal(now(), 'locked');
});
