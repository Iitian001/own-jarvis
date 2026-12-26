/** A screen job is Done only when a fresh look shows the asked-for result. A half-done step is never typed again. Approvals stay. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { BrainEvent, BrainService } from '../../shared/index.ts';
import type { ModuleContext } from '../../server/core/module.ts';
import { defineModule } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { broken, fieldHolds } from '../../server/fastlane/pages.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import { sleep } from '../../server/screen/types.ts';
import { autoAnswer, testApp } from '../helpers.ts';
import { FakeDesk } from '../screen/fake-desk.ts';
import type { Look } from '../../shared/index.ts';

type Reply = (input: string, n: number) => string[];
async function rig(reply: Reply = () => ['pass']) {
  const d = new FakeDesk(), asks: string[] = []; let ctx!: ModuleContext;
  const brain = { warm() {}, async *stream(o: { input: string; signal: AbortSignal }): AsyncGenerator<BrainEvent> { asks.push(o.input); for (const l of reply(o.input, asks.length - 1)) { yield { type: 'text', delta: l + '\n' }; } yield { type: 'end', reason: 'done' }; } } as unknown as BrainService;
  const app = await testApp([screenModule({ hands: (c) => { ctx = c; return d; } }), defineModule({ id: 'fakes', register(c) { c.services.provide('brain', brain); } }), fastlane]);
  const c = controlOf(ctx.services)!; await c.start(); await c.desktop.apps(); c.pageWaitMs = 400; c.openWaitMs = 400; const fast = ctx.services.get('fastlane'), conv = 'c1'; ctx.db.prepare("insert into conversations(id,title,created,updated) values('c1','t',0,0)").run();
  const say = (text: string) => fast.tryHandle({ text, conversationId: conv, source: 'typed', signal: new AbortController().signal }); return { d, app, c, say, asks, ctx };
}

const look = (more: Partial<Look> & { controls?: Look['controls'] }): Look => ({ epoch: 1, at: 0, lane: 'desktop', app: 'chrome.exe', title: 'Page', controls: [], ...more });

test('a loaded page may say Done; a page that did not open may not', async () => {
  const ok = await rig(() => ['open https://x.example/', 'done']); try {
    const x = await ok.say('open that shop page and look for shoes in it'); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.match(ok.d.opened.at(-1)!, /x\.example/);
  } finally { await ok.app.close(); }
  const miss = await rig(() => ['open https://x.example/', 'done']); try {
    miss.d.on1['https://x.example/'] = (d) => { d.win('chrome.exe', 'New Tab', []); };
    const x = await miss.say('open that shop page and look for shoes in it'); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(x.say ?? '', /Not finished/); assert.doesNotMatch(x.say ?? '', /^Done/);
  } finally { await miss.app.close(); }
});

test('an error page is not finished, even when the browser came to the front', async () => {
  const r = await rig(() => ['open https://x.example/', 'done']); try {
    r.d.on1['https://x.example/'] = (d) => { d.win('chrome.exe', "This site can't be reached", [{ id: 9, role: 'text', name: 'ERR_NAME_NOT_RESOLVED' }], { url: 'chrome-error://chromewebdata/' }); };
    const x = await r.say('open that shop page and look for shoes in it'); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(x.say ?? '', /Not finished/); assert.match(x.say ?? '', /did not open|did not load/);
  } finally { await r.app.close(); }
});

test('typed text that is not in the field is not finished, and is not typed again', async () => {
  const r = await rig(); try {
    r.d.win('notepad.exe', 'a - Notepad', [r.d.edit('Text editor')]); r.d.front!.focus = r.d.front!.ctl[0]!.id;
    const orig = r.d.do.bind(r.d); let typed = 0;
    r.d.do = async (steps) => { const out = await orig(steps); if (steps.some((s) => s.do === 'set' || s.do === 'type')) { typed++; r.d.front!.ctl[0]!.value = 'wrong'; } return out; };
    const x = await r.say('type Hello World'); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(x.say ?? '', /Not finished/); assert.equal(typed, 1, 'the half-done field is not typed again');
  } finally { await r.app.close(); }
});

test('typed text that matches the field may say Done', async () => {
  const r = await rig(); try {
    r.d.win('notepad.exe', 'a - Notepad', [r.d.edit('Text editor')]); r.d.front!.focus = r.d.front!.ctl[0]!.id;
    const x = await r.say('type Hello World'); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.equal(r.d.front!.ctl[0]!.value, 'Hello World');
  } finally { await r.app.close(); }
});

test('a half-typed field is refused and never typed again', async () => {
  const r = await rig(); try {
    r.d.win('notepad.exe', 'a - Notepad', [r.d.edit('Text editor')]); r.d.front!.focus = r.d.front!.ctl[0]!.id;
    const orig = r.d.do.bind(r.d); let typed = 0;
    r.d.do = async (steps) => { if (steps.some((s) => s.do === 'set' || s.do === 'type')) { typed++; return { fail: { err: 'value_differs' } }; } return orig(steps); };
    const x = await r.say('type Hello World'); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(x.say ?? '', /Not finished|something else/); assert.equal(typed, 1);
  } finally { await r.app.close(); }
});

test('a plan that types then finds the field wrong does not type again', async () => {
  const r = await rig((_, n) => (n === 0 ? ['fill Text editor = shopping list', 'done'] : ['fill Text editor = shopping list', 'done'])); try {
    r.d.win('notepad.exe', 'a - Notepad', [r.d.edit('Text editor')]); r.d.front!.focus = r.d.front!.ctl[0]!.id;
    const orig = r.d.do.bind(r.d); let typed = 0;
    r.d.do = async (steps) => { const out = await orig(steps); if (steps.some((s) => s.do === 'set' || s.do === 'type')) { typed++; r.d.front!.ctl[0]!.value = 'shop'; } return out; };
    const x = await r.say('fill the shopping list in this notepad'); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(x.say ?? '', /Not finished/); assert.equal(typed, 1); assert.equal(r.asks.length, 1, 'a half-done type is not planned again');
  } finally { await r.app.close(); }
});

test('a spoken "click Send" still asks; no means no', async () => {
  const r = await rig(); try { r.d.win('mail.exe', 'Mail', [r.d.btn('Send'), r.d.btn('Close')]); const q = autoAnswer(r.app, false); const x = await r.say('click Send'); assert.ok(x.handled && !x.ok); assert.equal(q.length, 1); assert.deepEqual(r.d.effects, []); q.off(); } finally { await r.app.close(); }
});

test('the browser error page is known, and a field is judged by what it shows', () => {
  assert.equal(broken(look({ title: "This site can't be reached", controls: [{ ref: 'd1', role: 'text', name: 'ERR_NAME_NOT_RESOLVED', box: [0, 0, 1, 1] }] })), 'the browser found no site at this address');
  assert.equal(broken(look({ title: 'Shop', url: 'https://x.example/', controls: [{ ref: 'd1', role: 'text', name: "This site can't be reached", box: [0, 0, 1, 1] }] })), undefined, 'a page of the web that only writes about such errors is not one');
  assert.ok(fieldHolds(look({ app: 'notepad.exe', controls: [{ ref: 'd1', role: 'edit', name: 'Text editor', value: 'Hello World', focused: true, box: [0, 0, 1, 1] }] }), { text: 'Hello World', replace: true }));
  assert.ok(!fieldHolds(look({ app: 'notepad.exe', controls: [{ ref: 'd1', role: 'edit', name: 'Text editor', value: 'Hello', focused: true, box: [0, 0, 1, 1] }] }), { text: 'Hello World', replace: true }));
});

test('a lost watcher in the middle of a step is not finished, and the step is not done again', async () => {
  const r = await rig((_, n) => (n === 0 ? ['fill Text editor = hello', 'done'] : ['fill Text editor = hello', 'done'])); try {
    r.d.win('notepad.exe', 'a - Notepad', [r.d.edit('Text editor')]); r.d.front!.focus = r.d.front!.ctl[0]!.id;
    const orig = r.d.do.bind(r.d); let typed = 0;
    r.d.do = async (steps) => { if (steps.some((s) => s.do === 'set' || s.do === 'type')) { typed++; r.d.front!.ctl[0]!.value = 'hel'; return { fail: { err: 'hook_lost' } }; } return orig(steps); };
    const x = await r.say('fill hello in this notepad'); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(x.say ?? '', /Not finished|middle of a step/); assert.equal(typed, 1); await sleep(20);
  } finally { await r.app.close(); }
});

test('text longer than the list shows is read whole: right is done, a wrong end is not', async () => {
  const long = 'word '.repeat(60).trim(), clip = (s: string) => s.slice(0, 200) + '…', l = (value: string): Look => ({ epoch: 1, at: 0, lane: 'desktop', app: 'notepad.exe', title: 'a - Notepad', controls: [{ ref: 'd1', role: 'edit', name: 'Text editor', value, focused: true }] });
  assert.equal(fieldHolds(l(clip(long)), { text: long, replace: true }), true); assert.equal(fieldHolds(l(clip('x' + long)), { text: long, replace: true }), false); assert.equal(fieldHolds(l('word word…'), { text: long, replace: true }), false);
  for (const [spoil, before] of [[false, ''], [true, ''], [false, 'y'.repeat(230)]] as const) {
    const r = await rig(() => [`fill * = ${long}`, 'done']); try {
      const w = r.d.win('notepad.exe', 'a - Notepad', [r.d.edit('Text editor', before)]), e = w.ctl[0]!; w.focus = e.id;
      if (spoil) { const real = r.d.do.bind(r.d); r.d.do = async (s, m) => { const x = await real(s, m); if (s.some((y) => y.do === 'type')) e.value = e.value!.slice(0, -4) + 'oops'; return x; }; }
      const yes = autoAnswer(r.app, true); // words of the model for a document of the owner that has text in it: asked first, once, and the question does not repeat that text
      const x = await r.say('fill this window with the story I like'); assert.ok(x.handled, JSON.stringify(x)); assert.equal(x.ok, !spoil, JSON.stringify([x, before.length])); if (spoil) assert.match(x.say ?? '', /Not finished/);
      assert.equal(yes.length, before ? 1 : 0, JSON.stringify(yes.map((a) => a.preview))); for (const a of yes) { assert.match(a.preview, /a document of yours/); assert.ok(!a.preview.includes('yyyy'), a.preview); }
    } finally { await r.app.close(); }
  }
});
