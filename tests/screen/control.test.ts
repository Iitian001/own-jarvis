import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ScreenControl, controlOf } from '../../server/screen/control.ts';
import type { ModuleContext } from '../../server/core/module.ts';
import { screenModule } from '../../server/screen/module.ts';
import { sleep, Stopped, type Step } from '../../server/screen/types.ts';
import type { Approval } from '../../shared/index.ts';
import { autoAnswer, pairedPage, testApp } from '../helpers.ts';
import { FakeDesk } from './fake-desk.ts';

async function rig(ownerText = 'do it') {
  const d = new FakeDesk(); let x!: ModuleContext; const app = await testApp([screenModule({ hands: (ctx) => { x = ctx; return d; } })]); const c = controlOf(x.services)!; assert.ok(c instanceof ScreenControl); await c.start();
  const run = app.core.runs.create({ origin: 'owner', ownerText }); const signal = run.signal;
  const act = (s: Step, by: 'owner' | 'model' = 'model') => c.use(run, 'test', signal, (sg) => c.act(s, 'desktop', { run, by, ownerText, signal: sg }));
  const look = (o = {}) => c.use(run, 'test', signal, (sg) => c.look('desktop', { signal: sg, run, ...o })); return { d, app, c, run, act, look, core: app.core };
}
const at = (id: number): Step => ({ do: 'press', at: { ref: `d${id}` } });

test('harmless goes at once; Send asks, no = nothing happens, yes = exactly once', async () => {
  const r = await rig(); try {
    const w = r.d.win('mail.exe', 'Mail', []); w.ctl.push(r.d.edit('Message'), r.d.btn('Close', (d) => d.log.push('closed')), r.d.btn('Send')); const [box, close, send] = w.ctl.map((x) => x.id) as [number, number, number];
    let q = autoAnswer(r.app, false); await r.act({ do: 'type', into: { ref: `d${box}` }, text: 'hello' }); await r.act(at(close)); assert.equal(q.length, 0); assert.ok(r.d.log.includes('closed')); assert.equal(w.ctl[0]!.value, 'hello');
    await assert.rejects(r.act(at(send)), { name: 'GateRefused' }); assert.deepEqual(r.d.effects, []); assert.equal(q.length, 1); assert.match(q[0]!.preview, /hello/, 'the question shows what is filled in'); q.off();
    q = autoAnswer(r.app, true); await r.act(at(send)); assert.deepEqual(r.d.effects, ['Send']); assert.equal(q.length, 1); await r.act(at(send)); assert.equal(q.length, 2, 'a second press needs a second yes'); q.off();
  } finally { await r.app.close(); }
});
test('content or target changed after the yes: refused', async () => {
  const r = await rig(); try {
    const w = r.d.win('mail.exe', 'Mail', []); w.ctl.push(r.d.edit('Message', 'v1'), r.d.btn('Send')); const id = w.ctl[1]!.id;
    const q = autoAnswer(r.app, () => { w.ctl[0]!.value = 'all my money'; return true; }); await assert.rejects(r.act(at(id)), { name: 'GateRefused' }); assert.deepEqual(r.d.effects, []); q.off();
    const q2 = autoAnswer(r.app, () => { w.ctl[1]!.name = 'Send to all'; return true; }); await assert.rejects(r.act(at(id))); assert.deepEqual(r.d.effects, []); q2.off();
  } finally { await r.app.close(); }
});
test('while a question is open nothing else moves', async () => {
  const r = await rig(); try {
    const w = r.d.win('mail.exe', 'Mail', []); w.ctl.push(r.d.btn('Send'), r.d.btn('Close', (d) => d.log.push('closed')));
    const asked: Approval[] = []; r.core.bus.on('approval.request', (e) => { asked.push(e.approval); });
    const first = r.act(at(w.ctl[0]!.id)).catch((e: Error) => e); while (!r.core.gate.pending) await sleep(5); const second = r.act({ do: 'scroll', dy: 100 }); await sleep(120); assert.ok(!r.d.log.includes('wheel')); assert.equal(r.c.status().state, 'waiting-for-ok');
    const a = asked[0]!; r.core.gate.answer(a.id, a.digest, false, 'click', false); await first; await second; assert.ok(r.d.log.includes('wheel')); assert.deepEqual(r.d.effects, []);
  } finally { await r.app.close(); }
});
test('owner touches the mouse: holds still, then goes on; Esc twice ends the run for good', async () => {
  const r = await rig(); try {
    r.d.win('mail.exe', 'Mail', [r.d.btn('Close', (d) => d.log.push('closed'))]); r.d.touch(); const t = performance.now();
    await assert.rejects(r.c.use(r.run, 'x', r.run.signal, async (sg) => { r.d.touch(); await r.c.act(at(r.d.front!.ctl[0]!.id), 'desktop', { run: r.run, by: 'model', ownerText: '', signal: sg }); }), { name: 'Replan' }); assert.ok(performance.now() - t > 1100, 'waited until the owner was quiet'); assert.ok(!r.d.log.includes('closed'));
    await r.act(at(r.d.front!.ctl[0]!.id)); assert.ok(r.d.log.includes('closed')); r.d.log.length = 0;
    await assert.rejects(r.c.use(r.run, 'x', r.run.signal, async (sg) => { setTimeout(() => r.d.escEsc(), 20); await sleep(500, sg); }), (e) => e instanceof Stopped); assert.equal(r.c.status().state, 'stopped'); assert.ok(r.run.signal.aborted);
    await assert.rejects(r.act({ do: 'scroll', dy: 1 })); assert.deepEqual(r.d.log, []);
  } finally { await r.app.close(); }
});
test('owner input between two steps counts too', async () => {
  const r = await rig(); try {
    r.d.win('mail.exe', 'Mail', [r.d.btn('Close', (d) => d.log.push('closed'))]); const id = r.d.front!.ctl[0]!.id;
    await r.c.use(r.run, 'x', r.run.signal, async (sg) => { const go = (s: Step) => r.c.act(s, 'desktop', { run: r.run, by: 'model', ownerText: '', signal: sg }); await go({ do: 'scroll', dy: 1 }); r.d.owner++; await assert.rejects(go(at(id)), { name: 'Replan' }); assert.ok(!r.d.log.includes('closed')); await go(at(id)); assert.ok(r.d.log.includes('closed')); });
  } finally { await r.app.close(); }
});
test('no watcher = no control; switched off = no control; kill switch stops', async () => {
  const r = await rig(); try {
    r.d.win('mail.exe', 'Mail'); r.d.watched = false; await assert.rejects(r.act({ do: 'scroll', dy: 1 }), /cannot watch/); r.d.watched = true; r.d.watching = false; assert.equal(r.c.status().state, 'unavailable'); r.d.watching = true;
    r.core.settings.ownerPatch({ screen: { enabled: false } }); await assert.rejects(r.act({ do: 'scroll', dy: 1 }), /switched off/); assert.deepEqual(r.d.log, []);
  } finally { await r.app.close(); }
});
test('the watcher is unheard for a moment: holds still, goes on by itself, and tells the reason only when it lasts', async () => {
  const r = await rig(); try {
    r.d.win('mail.exe', 'Mail', [r.d.btn('Close', (d) => d.log.push('closed'))]); const id = r.d.front!.ctl[0]!.id; r.d.patience = 5000;
    await r.c.use(r.run, 'x', r.run.signal, async (sg) => { r.d.watched = false; setTimeout(() => { assert.ok(!r.d.log.length, 'moved while nobody watched'); assert.equal(r.c.status().state, 'owner-has-control'); r.d.watched = true; }, 300); await r.c.act(at(id), 'desktop', { run: r.run, by: 'model', ownerText: '', signal: sg }); assert.equal(r.c.status().state, 'running'); }); assert.ok(r.d.log.includes('closed')); r.d.log.length = 0;
    // The owner did something in that time: look again first, as always.
    await r.c.use(r.run, 'x', r.run.signal, async (sg) => { r.d.watched = false; setTimeout(() => { r.d.owner++; r.d.watched = true; }, 100); await assert.rejects(r.c.act(at(id), 'desktop', { run: r.run, by: 'model', ownerText: '', signal: sg }), { name: 'Replan' }); }); assert.deepEqual(r.d.log, []);
    // Unheard only just before the step reaches the hands.
    const real = r.d.do.bind(r.d); let n = 0; r.d.do = async (s) => { if (!n++) { r.d.watched = false; setTimeout(() => { r.d.watched = true; }, 100); return { err: 'no_watcher', done: 0 }; } return real(s); }; await r.act({ do: 'scroll', dy: 1 }); assert.deepEqual(r.d.log, ['wheel'], 'once'); r.d.do = real; r.d.log.length = 0;
    r.d.do = async (s) => { r.d.log.push('half'); return { fail: { err: 'no_watcher', at: 0, typed: 3 }, s }; }; await assert.rejects(r.act({ do: 'scroll', dy: 1 }), { name: 'OwnerMoved' }); assert.deepEqual(r.d.log, ['half'], 'a step that was half done is not repeated'); r.d.do = real; r.d.log.length = 0;
    r.d.patience = 100; r.d.watched = false; await assert.rejects(r.act({ do: 'scroll', dy: 1 }), /do not touch anything\. The watcher ended: a test did that/); r.d.watched = true; await r.act({ do: 'scroll', dy: 1 }); assert.deepEqual(r.d.log, ['wheel']);
  } finally { await r.app.close(); }
});
test('Stop while it still waits for the watcher ends that work, before any task began', async () => {
  const r = await rig(); try {
    r.d.win('mail.exe', 'Mail'); r.d.ensure = () => Promise.reject(new Error('not now')); r.d.watching = false; r.d.watched = false; r.d.patience = 5000; const p = assert.rejects(r.act({ do: 'scroll', dy: 1 }), { name: 'Stopped' }), t = Date.now(); await new Promise((ok) => setTimeout(ok, 150)); assert.equal(r.d.steadied, 1); r.c.stop('Stopped by you.'); r.d.watched = r.d.watching = true; await p; assert.ok(Date.now() - t < 1500); assert.deepEqual(r.d.log, []);
  } finally { await r.app.close(); }
});
test('the helper goes away while the owner has the mouse: no endless wait', async () => {
  const r = await rig(); try {
    r.d.win('mail.exe', 'Mail'); r.d.patience = 100; const real = r.d.ask.bind(r.d); let gone = false; r.d.ask = (op, m) => (gone ? Promise.resolve({ err: 'helper_gone' }) : real(op, m)); await r.c.use(r.run, 'x', r.run.signal, async (sg) => { r.d.touch(); setTimeout(() => { gone = true; r.d.watched = false; }, 200); await assert.rejects(r.c.act({ do: 'scroll', dy: 1 }, 'desktop', { run: r.run, by: 'model', ownerText: '', signal: AbortSignal.any([sg, AbortSignal.timeout(6000)]) }), /do not touch anything/); });
  } finally { await r.app.close(); }
});
test('nothing touched and nobody watching: opening something is simply done a moment later', async () => {
  const r = await rig(); try {
    r.d.win('mail.exe', 'Mail'); const real = r.d.do.bind(r.d); let n = 0; r.d.do = async (s) => (n++ ? real(s) : { ok: false, done: 0, fail: { err: 'no_watcher', at: 0, clean: true } }); await r.act({ do: 'scroll', dy: 1 }); assert.equal(n, 2); assert.deepEqual(r.d.log, ['wheel']);
  } finally { await r.app.close(); }
});
test('locked screen: waits, goes on after it, and gives up only when that lasts', async () => {
  const r = await rig(); try {
    r.d.win('mail.exe', 'Mail'); r.d.locked = true; setTimeout(() => { assert.deepEqual(r.d.log, []); r.d.locked = false; }, 250); await r.act({ do: 'scroll', dy: 1 }); assert.deepEqual(r.d.log, ['wheel']); r.d.locked = true; r.c.lockWaitMs = 200; await assert.rejects(r.act({ do: 'scroll', dy: 1 }), /screen is locked/); assert.deepEqual(r.d.log, ['wheel']);
  } finally { await r.app.close(); }
});
test('look: passwords have no value, password windows are off limits, and what was seen is marked', async () => {
  const r = await rig(); try {
    r.d.win('mail.exe', 'Mail', [{ id: 7, role: 'edit', name: 'Password', value: 'hunter2', flags: 4 | 64 }]); const l = await r.look(); assert.ok(!JSON.stringify(l).includes('hunter2')); assert.ok(r.run.labels.private && r.run.labels.untrusted);
    await assert.rejects(r.act({ do: 'type', into: { ref: 'd7' }, text: 'x' }), /Only you type/); r.d.win('KeePass.exe', 'Vault', [r.d.btn('Close')]); await assert.rejects(r.look(), /off limits/); await assert.rejects(r.act(at(r.d.front!.ctl[0]!.id)), /off limits/);
    r.d.win('mail.exe', 'Mail 2'); await assert.rejects(r.look({ picture: true }), /no picture/);
  } finally { await r.app.close(); }
});
test('our own page: work goes to the window behind it, never to the page', async () => {
  const r = await rig(); try {
    const w = r.d.win('notepad.exe', 'a.txt - Notepad', [r.d.btn('Close', (d) => d.log.push('closed'))]); r.d.win('chrome.exe', 'Jarvis - Google Chrome', [r.d.btn('Allow')]); const l = await r.look(); assert.equal(l.app, 'notepad.exe'); await r.act(at(w.ctl[0]!.id)); assert.ok(r.d.log.includes('closed'));
    const own = r.d.win('jarvis.exe', 'Jarvis - Needs your OK (1)', [r.d.btn('Allow', (d) => d.log.push('allowed'))]); assert.equal((await r.look()).app, 'notepad.exe', 'our own window steps aside'); r.d.win('jarvis.exe', 'Jarvis', [r.d.btn('Allow', (d) => d.log.push('allowed'))]); await r.act(at(own.ctl[0]!.id)).catch(() => {}); await r.act(at(r.d.front!.ctl[0]!.id)).catch(() => {}); assert.ok(!r.d.log.includes('allowed'));
  } finally { await r.app.close(); }
});
test('a press with nothing to see after it: not again while nothing has changed, again with a new yes once something has; a send says "went"', async () => {
  const r = await rig(); try {
    let n = 0; const w = r.d.win('msedge.exe', 'Logo - Canva', [{ ...r.d.btn('Add a text box', () => { n++; }), still: true }, { ...r.d.btn('Send', () => { n++; }), still: true }, r.d.btn('Close')], { url: 'https://www.canva.com/design/x/edit' }), [box, send, close] = w.ctl.map((x) => x.id) as [number, number, number];
    const real = r.d.ask.bind(r.d); r.d.ask = async (what: string, m: any = {}, ...more: any[]) => { const x: any = await (real as any)(what, m, ...more); return what === 'list' && m.since !== undefined ? { ...x, lines: x.gen > m.since ? ['changed'] : [] } : x; }; // as the real helper answers "what is new since"
    const q = autoAnswer(r.app, true); await assert.rejects(r.act(at(box)), /I pressed "Add a text box", but cannot see whether it worked; please check/); assert.equal(n, 1); assert.equal(q.length, 1);
    await assert.rejects(r.act(at(box)), /already and nothing has changed since/); assert.equal(n, 1, 'not pressed again'); assert.equal(q.length, 1, 'and the owner is not asked for nothing');
    await r.act(at(close)); await assert.rejects(r.act(at(box)), /cannot see whether it worked/); assert.equal(n, 2); assert.ok(q.length >= 2, 'a new yes');
    await assert.rejects(r.act(at(send)), /I pressed "Send", but cannot see whether it went; please check/); q.off();
  } finally { await r.app.close(); }
});
test('trusting a button: only one Jarvis asked about, only unclear ones, and it can be taken back', async () => {
  const r = await rig(); r.app.core.settings.ownerPatch({ asks: { few: false } }); try {
    const w = r.d.win('calc.exe', 'Calc', [r.d.btn('Seven'), r.d.btn('Send')]); let q = autoAnswer(r.app, true); await r.act(at(w.ctl[0]!.id)); await r.act(at(w.ctl[1]!.id)); assert.equal(q.length, 2);
    const list = r.c.trustable(); assert.deepEqual(list.map((x) => x.label), ['"Seven" in calc.exe']); assert.equal(r.c.trust('made up'), false); assert.ok(r.c.trust(list[0]!.key)); await r.act(at(w.ctl[0]!.id)); assert.equal(q.length, 2); await r.act(at(w.ctl[1]!.id)); assert.equal(q.length, 3, 'Send still asks');
    assert.ok(r.c.distrust(list[0]!.key)); await r.act(at(w.ctl[0]!.id)); assert.equal(q.length, 4); q.off();
    const p = await pairedPage(r.app); assert.equal((await p.api<{ state: string }>('GET', '/api/screen')).body.state, 'ready'); assert.equal((await p.api('GET', '/api/screen/controls')).status, 200);
  } finally { await r.app.close(); }
});
test('finish: one question with the exact text; sent only when the screen shows exactly that', async () => {
  for (const [shown, sent] of [['see you at 5', 1], ['see you at 6', 0]] as const) {
    const r = await rig(); r.c.pageWaitMs = 600; try {
      r.d.win('chrome.exe', 'WhatsApp - Google Chrome', [r.d.edit('Type a message', shown), r.d.btn('Send')], { url: 'https://web.whatsapp.com/' }); const q = autoAnswer(r.app, true); const who = { run: r.run, by: 'owner' as const, ownerText: 'x', signal: r.run.signal };
      const p = r.c.use(r.run, 'x', r.run.signal, (signal) => r.c.finish({ title: 'Send this message?', preview: 'To Amma\nsee you at 5', want: ['see you at 5'], buttons: ['Send'], args: { text: 'see you at 5' }, page: /whatsapp/i }, 'desktop', { ...who, signal }));
      if (sent) await p; else await assert.rejects(p, /did not send/); assert.equal(r.d.effects.length, sent); assert.equal(q.length, 1); assert.match(q[0]!.preview, /see you at 5/); q.off();
    } finally { await r.app.close(); }
  }
});
test('the front window is known even when it gets its title a moment after it opens', async () => {
  const r = await rig(); try {
    const w = r.d.win('CalculatorApp.exe', 'Calculator', []), all = r.d.wins; r.d.wins = []; const ask = r.d.ask.bind(r.d); r.d.ask = async (op, m) => { const x = await ask(op, m); return op === 'windows' && !r.d.wins.length ? { ...x, front: w.hwnd } : x; }; // Windows does not list a window without a title
    r.d.emit('front', {}); await sleep(120); r.d.wins = all; await sleep(400); assert.deepEqual(r.c.front(), { app: 'CalculatorApp', title: 'Calculator' });
  } finally { await r.app.close(); }
});
test('Stop between two steps of the same work ends that work', async () => {
  const r = await rig(); try {
    r.d.win('mail.exe', 'Mail', [r.d.btn('Close', (d) => d.log.push('closed'))]); await r.act({ do: 'scroll', dy: 1 }); assert.equal(r.c.busy, false); r.d.escEsc(); assert.ok(r.run.signal.aborted, 'the run that used the screen a moment ago is stopped');
    r.d.log.length = 0; await assert.rejects(r.act(at(r.d.front!.ctl[0]!.id))); assert.deepEqual(r.d.log, []);
  } finally { await r.app.close(); }
});
test('other work used the screen in between: look again before touching anything', async () => {
  const r = await rig(); try {
    const form = r.d.win('chrome.exe', 'Form', [r.d.edit('Name')]); form.focus = form.ctl[0]!.id; await r.act({ do: 'type', text: 'one' });
    const two = r.app.core.runs.create({ origin: 'owner', ownerText: 'open notepad' }); await r.c.use(two, 'other', two.signal, (sg) => r.c.act({ do: 'app', name: 'Notepad' }, 'desktop', { run: two, by: 'owner', ownerText: 'open notepad', signal: sg }));
    const pad = r.d.front!; pad.ctl.push(r.d.edit('Text editor')); pad.focus = pad.ctl[0]!.id; await assert.rejects(r.act({ do: 'type', text: 'two' }), { name: 'Replan' }); assert.equal(pad.ctl[0]!.value, '', 'nothing lands in the other window');
    await r.look(); await r.act({ do: 'type', text: 'two' }); assert.equal(pad.ctl[0]!.value, 'two', 'after a look it knows where it is');
  } finally { await r.app.close(); }
});
test('after the yes it waits until the owner stops typing before it takes the window', async () => {
  const r = await rig(); try {
    const w = r.d.win('mail.exe', 'Mail', [r.d.btn('Send')]); let typing: NodeJS.Timeout | undefined, last = 0; const q = autoAnswer(r.app, () => { r.d.win('winword.exe', 'Letter - Word'); last = performance.now(); r.d.owner++; typing = setInterval(() => { r.d.owner++; last = performance.now(); }, 50); setTimeout(() => clearInterval(typing), 700); return true; });
    let front = 0; const act = r.d.do.bind(r.d); r.d.do = async (s) => { if (s[0]!.do === 'front') front ||= performance.now(); return act(s); };
    await r.act(at(w.ctl[0]!.id)).catch(() => {}); assert.ok(front === 0 || front - last > 250, `took the window ${Math.round(front - last)} ms after the last key`); q.off();
  } finally { await r.app.close(); }
});
test('finish: a page that only looks like WhatsApp gets nothing', async () => {
  const r = await rig(); r.c.pageWaitMs = 400; try {
    r.d.win('chrome.exe', 'WhatsApp - Google Chrome', [r.d.edit('Type a message', 'see you at 5'), r.d.btn('Send')], { url: 'https://web.whatsapp.com.evil.example/' }); const q = autoAnswer(r.app, true);
    await assert.rejects(r.c.use(r.run, 'x', r.run.signal, (signal) => r.c.finish({ title: 'Send this message?', preview: 'To Amma\nsee you at 5', want: ['see you at 5'], buttons: ['Send'], args: {}, page: /whatsapp/i, site: 'web.whatsapp.com' }, 'desktop', { run: r.run, by: 'owner', ownerText: 'x', signal })), /did not send/); assert.deepEqual(r.d.effects, []); assert.match(q[0]!.preview, /web\.whatsapp\.com/, 'the question names the site'); q.off();
  } finally { await r.app.close(); }
});
test('opening a program that is in front already does not wait for another window', async () => {
  const r = await rig(); try { const pad = r.d.win('notepad.exe', 'Untitled - Notepad', [r.d.edit('Text editor')]); pad.focus = pad.ctl[0]!.id; r.d.do = ((act) => async (s: Parameters<FakeDesk['do']>[0]) => (s[0]!.do === 'open' ? { ok: true } : act(s)))(r.d.do.bind(r.d)); await r.act({ do: 'app', name: 'Notepad' }); await r.act({ do: 'type', text: 'hi' }); assert.equal(pad.ctl[0]!.value, 'hi'); } finally { await r.app.close(); }
});
test('a program that starts slowly is started once, however often it is asked for; closed by the owner it opens again', async () => {
  const r = await rig(); r.c.openWaitMs = 200; try {
    const old = r.d.win('claude.exe', 'Chat', [r.d.edit('Prompt')]); old.focus = old.ctl[0]!.id; const act = r.d.do.bind(r.d); let started = 0, slow = true; r.d.do = async (s) => { if (s[0]!.do !== 'open') return act(s); started++; if (!slow) r.d.win('notepad.exe', 'Untitled - Notepad', [r.d.edit('Text editor')]); return { ok: true }; };
    const open = () => r.act({ do: 'app', name: 'Notepad' }); await open(); await assert.rejects(r.act({ do: 'type', text: 'one' })); await open(); await open(); assert.equal(started, 1, 'its window has not come yet: no second one');
    const pad = r.d.win('notepad.exe', 'Untitled - Notepad', [r.d.edit('Text editor')]); r.d.wins = [old, pad]; await open(); assert.equal(started, 1); assert.equal(r.d.front, pad, 'the one that came is taken');
    r.d.wins = [old]; slow = false; await open(); assert.equal(started, 2, 'it is gone: a new one');
    const own = (since: number) => r.c.use(r.run, 'x', r.run.signal, (signal) => r.c.act({ do: 'app', name: 'Notepad' }, 'desktop', { run: r.run, by: 'owner', ownerText: 'open notepad', signal, since })), t = Date.now() + 1; await sleep(5); await own(t); assert.equal(started, 3, 'who needs a window of its own gets one, also seconds later'); await own(t); assert.equal(started, 3, 'and only one');
  } finally { await r.app.close(); }
});
test('a program that needs a moment to open: nothing is typed into the window that is still in front', async () => {
  for (const comes of [true, false]) { const r = await rig(); r.c.openWaitMs = 900; try {
    const old = r.d.win('claude.exe', 'Chat', [r.d.edit('Prompt')]); old.focus = old.ctl[0]!.id; const act = r.d.do.bind(r.d); let pad: ReturnType<FakeDesk['win']> | undefined;
    r.d.do = async (s) => { if (s[0]!.do !== 'open') return act(s); if (comes) setTimeout(() => { pad = r.d.win('notepad.exe', 'Untitled - Notepad', [r.d.edit('Text editor')]); pad.focus = pad.ctl[0]!.id; }, 300); return { ok: true }; };
    const both = r.c.use(r.run, 'x', r.run.signal, async (signal) => { const who = { run: r.run, by: 'owner' as const, ownerText: 'open notepad and type 12+30', signal }; await r.c.act({ do: 'app', name: 'Notepad' }, 'desktop', who); await r.c.act({ do: 'type', text: '12+30' }, 'desktop', who); });
    if (comes) { await both; assert.equal(pad!.ctl[0]!.value, '12+30'); } else await assert.rejects(both, { name: 'Replan' }); assert.equal(old.ctl[0]!.value, '', 'the old window stays untouched');
  } finally { await r.app.close(); } }
});
