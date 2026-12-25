/** Own names and honest answers on the pretend desk: real app, real gate. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import { testApp } from '../helpers.ts';
import { FakeDesk } from '../screen/fake-desk.ts';

async function rig() {
  const d = new FakeDesk(); let ctx!: ModuleContext; const app = await testApp([screenModule({ hands: (c) => { ctx = c; return d; } }), fastlane]), c = controlOf(ctx.services)!; await c.start(); await c.desktop.apps(); c.pageWaitMs = 1500;
  const fast = ctx.services.get('fastlane'); ctx.db.prepare("insert into conversations(id,title,created,updated) values('c1','t',0,0)").run();
  return { d, app, c, say: (text: string) => fast.tryHandle({ text, conversationId: 'c1', source: 'typed', signal: new AbortController().signal }) };
}
const text = (x: unknown): string => (x as { say?: string }).say ?? '';
test('a page that does not open is never "done"', async () => {
  const r = await rig(); try {
    r.d.on1['nosuch.example.com'] = (d) => { d.win('chrome.exe', 'nosuch.example.com - Google Chrome', [d.btn('This site can’t be reached', undefined, 'heading', 0), d.btn('ERR_NAME_NOT_RESOLVED', undefined, 'text', 0)], { url: 'chrome-error://chromewebdata/' }); };
    const x = await r.say('open nosuch.example.com'); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(text(x), /nosuch\.example\.com did not open: the browser found no site/);
    r.d.on1['fine.example.com'] = (d) => { d.win('chrome.exe', 'Fine - Google Chrome', [d.btn('Home', undefined, 'link')], { url: 'https://fine.example.com/' }); }; const y = await r.say('open fine.example.com'); assert.ok(y.handled && y.ok, JSON.stringify(y)); assert.equal(text(y), '');
  } finally { await r.app.close(); }
});
test('a name of the owner opens the page and its Play button starts the first song', async () => {
  const r = await rig(); try {
    r.d.on1['music.example.in'] = (d) => { const w = d.win('chrome.exe', 'Music - Google Chrome', [d.btn('Play Kesariya', (d) => { d.effects.push('song'); w.ctl.push(d.btn('Pause')); }), d.btn('Buy Premium')], { url: 'https://music.example.in/' }); };
    assert.match(text(await r.say('call music.example.in my music app')), /is https:\/\/music\.example\.in\/ from now on/); const x = await r.say('open my music app and play the top song'); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.deepEqual(r.d.effects, ['song']); assert.match(text(x), /Playing "Kesariya" on my music app/);
    assert.match(text(await r.say('forget my music app')), /forgotten/); assert.match(text(await r.say('show my names')), /no own names/);
  } finally { await r.app.close(); }
});
test('Task Manager: says why it cannot be closed. The old Calculator gets keys', async () => {
  const r = await rig(); try {
    const ask = r.d.ask.bind(r.d); r.d.ask = async (op, m) => { const a = await ask(op, m); if (op === 'windows') for (const w of a.windows) if (w.app === 'Taskmgr.exe') w.admin = true; return a; }; r.d.win('Taskmgr.exe', 'Task Manager'); const x = await r.say('close task manager'); assert.ok(x.handled && !x.ok); assert.match(text(x), /higher rights/); r.d.wins = [];
    r.d.win('win32calc.exe', 'Calculator', [r.d.btn('5,750', undefined, 'text', 0)], { path: 'C:\\Windows\\System32\\win32calc.exe' }); const y = await r.say('open calculator and work out 4500 plus 1250'); assert.ok(y.handled && y.ok, JSON.stringify(y)); assert.equal(text(y), '4500 + 1250 = 5750'); assert.ok(r.d.log.includes('key numplus') && r.d.log.includes('key numenter'));
  } finally { await r.app.close(); }
});
