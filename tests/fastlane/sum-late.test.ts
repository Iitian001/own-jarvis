/** A Calculator key that lands, while the helper sees the new figure too late. Found on the owner's laptop on 26 Dec 2026: "open calculator and work out 12 plus 30" ended with "The screen did not change." */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { screenModule } from '../../server/screen/module.ts';
import { autoAnswer, testApp } from '../helpers.ts';
import { FakeDesk } from '../screen/fake-desk.ts';

/** `late`: how long after a press the pretend helper notices that the screen changed. The real one waits 80 ms after a press and then says "unchanged". `dead`: a key that does nothing at all. */
async function desk(late: number, dead = '') {
  const d = new FakeDesk(); d.appsAfter = 0; let x!: ModuleContext;
  d.on1['app:Calculator'] = () => {
    const w = d.calculator(), line = d.btn('Expression is', () => {}, 'text', 0); w.ctl.push(line); // like the real Calculator, which shows what was pressed so far above the figure: after "Plus" the figure itself stays
    for (const c of w.ctl.filter((c) => c.role === 'button')) { const on = c.on!; c.still = true; c.on = (y) => { if (c.name === dead) return; on(y); line.name += ` ${c.name}`; setTimeout(() => { y.gen++; }, late); }; }
  };
  const app = await testApp([screenModule({ hands: (c) => { x = c; return d; } }), fastlane]), q = autoAnswer(app, false);
  return { d, app, q, say: (text: string) => x.services.get('fastlane').tryHandle({ text, conversationId: 'c', source: 'typed', signal: new AbortController().signal }), presses: () => d.log.filter((l) => l.startsWith('press ')) };
}

test('the figure comes a moment after the helper gave up waiting: the sum goes on, and every key is pressed once', async () => {
  const r = await desk(40); try {
    const x = await r.say('open calculator and work out 12 plus 30'); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.equal(x.say, '12 + 30 = 42');
    assert.deepEqual(r.presses(), ['press One', 'press Two', 'press Plus', 'press Three', 'press Zero', 'press Equals']); assert.equal(r.q.length, 0);
  } finally { r.q.off(); await r.app.close(); }
});
test('a key after which nothing changes at all still stops the sum, and is not pressed a second time', async () => {
  const r = await desk(40, 'Two'); try {
    const x = await r.say('open calculator and work out 12 plus 30'); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(x.say!, /The screen did not change/);
    assert.deepEqual(r.presses(), ['press One', 'press Two']);
  } finally { r.q.off(); await r.app.close(); }
});
test('a sum that came out wrong is never reported as right', async () => {
  // "Three" lands twice inside the pretend Calculator: whatever the reason, Jarvis reads what the Calculator shows and says that.
  const r = await desk(40); try {
    r.d.on1['app:Calculator'] = () => { const w = r.d.calculator(), three = w.ctl.find((c) => c.name === 'Three')!, on = three.on!; three.on = (y) => { on(y); on(y); }; };
    const x = await r.say('open calculator and work out 12 plus 30'); assert.ok(x.handled, JSON.stringify(x)); assert.doesNotMatch(x.say!, /= 42/); assert.match(x.say!, /The calculator shows 342 for 12 \+ 30/);
  } finally { r.q.off(); await r.app.close(); }
});
