/** The glass display on its own line to the server: what it says about a question, and the keys it saw. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import overlay from '../../server/overlay/module.ts';
import { pairedPage, testApp } from '../helpers.ts';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
test('the display is told when its keys may answer, says when the question was read, and nobody else can say that', async () => {
  const app = await testApp([overlay]); try {
    const p = await pairedPage(app), glass = await p.open(), page = await p.open(), say = (w: typeof glass, m: object) => w.ws.send(JSON.stringify(m)); say(glass, { type: 'overlay.here' }); await sleep(30);
    let end = ''; void app.core.gate.authorize({ tool: 't', args: {}, risk: 3, kind: 'send', reversible: false, preview: 'long' }, { runId: 'r', origin: 'owner', labels: { untrusted: false, private: false, urls: [], sites: [] }, signal: new AbortController().signal }).then(() => { end = 'ran'; }, () => { end = 'not'; });
    await sleep(20); const [q] = app.core.gate.open(); assert.ok(q); const at = { id: q.id, digest: q.digest }, key = { type: 'overlay.key', ...at, yes: true };
    await glass.waitFor('overlay.keys', (e) => e.id === q.id && e.digest === q.digest); assert.ok(!page.events.some((e) => e.type === 'overlay.keys'), 'only the display hears it');
    const late = await p.open(); say(late, { type: 'overlay.here' }); await late.waitFor('overlay.keys', (e) => e.id === q.id); late.close(); await sleep(800);
    say(glass, key); await sleep(30); assert.equal(end, '', 'it has not said that it shows the question'); say(glass, { type: 'overlay.ask', ...at, state: 'unread' }); say(glass, key); await glass.waitFor('overlay.read', (e) => e.id === q.id); assert.equal(end, '');
    await page.waitFor('notice', (e) => /window of Jarvis/.test(e.text));
    say(page, { type: 'overlay.ask', ...at, state: 'read' }); say(glass, key); await sleep(30); assert.equal(end, '', 'a page is not the display'); say(page, key); await sleep(30); assert.equal(end, '');
    say(glass, { type: 'overlay.ask', ...at, state: 'read' }); say(page, key); await sleep(30); assert.equal(end, '', 'a key from a page does not count'); say(glass, key); await sleep(50); assert.equal(end, 'ran'); await glass.waitFor('overlay.keys', (e) => e.id === '');
    assert.equal(app.db.prepare('select via from approvals where id=?').pluck().get(q.id), 'key');
  } finally { await app.close(); }
});
test('with the glass display switched off the page shows the question, and the display has no say', async () => {
  const app = await testApp([overlay]); try {
    const p = await pairedPage(app), glass = await p.open(); app.core.settings.patch({ overlay: { glass: false } }); glass.ws.send('{"type":"overlay.here"}'); await sleep(30); const ctx = { runId: 'r', origin: 'owner' as const, labels: { untrusted: false, private: false, urls: [], sites: [] }, signal: new AbortController().signal };
    void app.core.gate.authorize({ tool: 't', args: {}, risk: 3, kind: 'send', reversible: false, preview: 'x' }, ctx).catch(() => {}); await sleep(20); assert.ok(!glass.events.some((e) => e.type === 'overlay.keys' && e.id));
  } finally { await app.close(); }
});
