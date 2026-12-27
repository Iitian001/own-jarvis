/** One yes for several steps, buttons that are always allowed, and programs that are known to be harmless. Every test tries to get more out of a yes than the owner gave. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ModuleContext } from '../../server/core/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import { harmlessProgram } from '../../server/screen/programs.ts';
import { sleep, type Step } from '../../server/screen/types.ts';
import type { Approval, RunHandle } from '../../shared/index.ts';
import { autoAnswer, testApp } from '../helpers.ts';
import { FakeDesk, type FakeWin } from './fake-desk.ts';

async function rig(app = 'viewer.exe', names = ['One', 'Two', 'Three']) {
  const d = new FakeDesk(); let x!: ModuleContext; const a = await testApp([screenModule({ hands: (c) => { x = c; return d; } })]), c = controlOf(x.services)!; await c.start();
  const w = d.win(app, 'My window', [...names.map((n) => d.btn(n)), d.edit('Note'), d.btn('Send')]), id = (n: string) => ({ ref: 'd' + w.ctl.find((k) => k.name === n)!.id }), press = (n: string): Step => ({ do: 'press', at: id(n) }), run = a.core.runs.create({ origin: 'owner', ownerText: 'x' });
  /** Runs `real`, while telling Jarvis that `planned` comes. Normally the same. */
  const go = (real: Step[], o: { planned?: Step[]; between?: (i: number) => void | Promise<void>; run?: RunHandle } = {}) => c.use(o.run ?? run, 't', (o.run ?? run).signal, async (signal) => { for (const [i, s] of real.entries()) { await o.between?.(i); await c.act(s, 'desktop', { run: o.run ?? run, by: 'model', ownerText: 'x', signal, ahead: () => Promise.resolve((o.planned ?? real).slice(i + 1)) }); } });
  return { d, app: a, c, w, id, press, run, go, q: autoAnswer(a, true) };
}
type Rig = Awaited<ReturnType<typeof rig>>; const with_ = async (f: (r: Rig) => Promise<void>, ...a: Parameters<typeof rig>) => { const r = await rig(...a); try { await f(r); } finally { r.q.off(); await r.app.close(); } };

test('one question lists every step in plain words; one yes does exactly those', () => with_(async (r) => {
  await r.go([r.press('One'), { do: 'type', into: r.id('Note'), text: 'hello there' }, r.press('Two'), r.press('Three')]); assert.equal(r.q.length, 1); assert.deepEqual(r.d.effects, ['One', 'Two', 'Three']);
  assert.equal(r.q[0]!.title, 'Do these 4 steps in My window?'); assert.match(r.q[0]!.preview, /1\. Press "One"\n2\. Type into "Note": hello there\n3\. Press "Two"\n4\. Press "Three"\n/); assert.equal(r.q[0]!.kind, 'unclear');
  await r.go([r.press('One')]); assert.equal(r.q.length, 2, 'the yes is used up');
}));
test('no means none of the steps', async () => { const r = await rig(); try { r.q.off(); const q = autoAnswer(r.app, false); await assert.rejects(r.go([r.press('One'), r.press('Two')]), { name: 'GateRefused' }); assert.deepEqual(r.d.effects, []); assert.equal(q.length, 1); await assert.rejects(r.go([r.press('Two')]), { name: 'GateRefused' }); assert.equal(q.length, 2); } finally { await r.app.close(); } });
test('another order, another button, or a step that was not listed asks again', () => with_(async (r) => {
  await r.go([r.press('One'), r.press('Three')], { planned: [r.press('One'), r.press('Two'), r.press('Three')] }); assert.equal(r.q.length, 2, 'skipping one ends the yes'); await r.go([r.press('Three'), r.press('Two')], { planned: [r.press('Three'), r.press('Two')] }); assert.equal(r.q.length, 3);
  const n = r.q.length; await r.go([r.press('One'), { do: 'type', into: r.id('Note'), text: 'pay 90000' }, r.press('Two')], { planned: [r.press('One'), { do: 'type', into: r.id('Note'), text: 'pay 100' }, r.press('Two')] }); assert.equal(r.q.length, n + 2, 'other text than listed');
}));
test('the window, the button or what is filled in changed in the meantime: asks again', async () => {
  const cases: Record<string, (r: Rig) => void> = {
    'another name on the button': (r) => { r.w.ctl[1]!.name = 'Two for all'; }, 'a field was changed by somebody else': (r) => { r.w.ctl.find((k) => k.name === 'Note')!.value = 'eve'; }, 'another page in the window': (r) => { r.w.title = 'Something else'; },
    'a window of another program with the same button': (r) => { const t = r.d.win('other.exe', 'My window', [{ ...r.w.ctl[1]! }]); void t; },
  };
  for (const [name, change] of Object.entries(cases)) await with_(async (r) => { const s = [r.press('One'), r.press('Two')]; await r.go(s, { between: (i) => { if (i) change(r); } }).catch(() => {}); assert.equal(r.q.length, 2, name); });
});
test('taking the mouse, stopping, other work or two minutes end the yes', async () => {
  await with_(async (r) => { const s = [r.press('One'), r.press('Two')]; await assert.rejects(r.go(s, { between: (i) => { if (i) r.d.touch(); } }), { name: 'Replan' }); assert.deepEqual(r.d.effects, ['One']); await r.go([r.press('Two')]); assert.equal(r.q.length, 2); });
  await with_(async (r) => { r.c.askMs = 60; await r.go([r.press('One'), r.press('Two')], { between: async (i) => { if (i) await sleep(90); } }).catch(() => {}); assert.equal(r.q.length, 2, 'a yes gets old'); });
  await with_(async (r) => { const three = [r.press('One'), r.press('Two'), r.press('Three')]; await r.go([three[0]!], { planned: three }); const other = r.app.core.runs.create({ origin: 'owner', ownerText: 'x' }); await r.go([three[1]!], { run: other }); assert.equal(r.q.length, 2, 'another task cannot use it'); });
  await with_(async (r) => { const three = [r.press('One'), r.press('Two'), r.press('Three')]; await r.go([three[0]!], { planned: three }); r.d.escEsc(); await assert.rejects(r.go([three[1]!])); assert.deepEqual(r.d.effects, ['One']); });
});
test('sending, paying, deleting and changing the computer are never part of it', async () => {
  for (const bad of ['Send', 'Pay now', 'Delete all', 'Install', 'Restart now', 'Post']) await with_(async (r) => { await r.go([r.press('One'), r.press('Two'), r.press(bad), r.press('Three')]); assert.equal(r.q.length, 3, bad); assert.ok(!r.q[0]!.preview.includes(`"${bad}"`), bad); assert.match(r.q[1]!.preview, new RegExp(`Press "${bad}"`)); }, 'viewer.exe', ['One', 'Two', 'Three', bad].filter((x) => x !== 'Send'));
  for (const app of ['explorer.exe', 'SystemSettings.exe', 'setup.exe', 'Code.exe']) await with_(async (r) => { await r.go([r.press('One'), r.press('Two')]); assert.equal(r.q.length, 2, `${app}: every button by itself`); }, app);
});
test('while the question is open the owner sees the newest content, and a change before the yes refuses', () => with_(async (r) => { r.q.off(); const q = autoAnswer(r.app, () => { r.w.ctl[1]!.name = 'Two and pay'; return true; }); await assert.rejects(r.go([r.press('One'), r.press('Two')]), { name: 'GateRefused' }); assert.deepEqual(r.d.effects, []); q.off(); }));

test('Calculator needs no question, and only the real one', async () => {
  const run = async (w: (d: FakeDesk) => FakeWin, names: string[]) => { const d = new FakeDesk(); let x!: ModuleContext; const a = await testApp([screenModule({ hands: (c) => { x = c; return d; } })]), c = controlOf(x.services)!; await c.start(); const q = autoAnswer(a, false), win = w(d), r = a.core.runs.create({ origin: 'owner', ownerText: 'x' }); for (const n of names) await c.use(r, 't', r.signal, (signal) => c.act({ do: 'press', at: { ref: 'd' + win.ctl.find((k) => k.name === n)!.id } }, 'desktop', { run: r, by: 'model', ownerText: 'x', signal })).catch(() => {}); await a.close(); return q.length; };
  assert.equal(await run((d) => d.calculator(), ['One', 'Plus', 'Two', 'Equals', 'Clear']), 0); assert.equal(await run((d) => d.calculator(), ['Send feedback']), 1, 'sending asks even here');
  assert.equal(await run((d) => d.calculator(false), ['One']), 1, 'not known for sure'); assert.equal(await run((d) => Object.assign(d.calculator(), { pkg: 'Evil.WindowsCalculator_abcdefgh12345' }), ['One']), 1, 'another maker'); assert.equal(await run((d) => d.win('calculatorapp.exe', 'Calculator', [d.btn('One')]), ['One']), 1, 'only named like it');
  const yes = (path?: string, pkg?: string) => !!harmlessProgram({ path, pkg }); assert.ok(yes('C:\\Windows\\System32\\charmap.exe')); for (const p of ['C:\\Users\\me\\Downloads\\charmap.exe', 'D:\\Windows\\System32\\charmap.exe', 'C:\\Windows\\System32\\cmd.exe', 'C:\\Windows\\System32\\..\\Temp\\charmap.exe', '']) assert.ok(!yes(p), p); assert.ok(!yes('C:\\Windows\\System32\\charmap.exe', 'Some.App_123')); assert.ok(!harmlessProgram(undefined));
});
test('Calculator that the helper cannot identify, with fewer questions switched off: one question for the sum, not one per key', async () => {
  const d = new FakeDesk(); let x!: ModuleContext; const { default: fastlane } = await import('../../server/fastlane/module.ts'); const a = await testApp([screenModule({ hands: (c) => { x = c; return d; } }), fastlane]);
  a.core.settings.ownerPatch({ asks: { few: false } }); try { const c = controlOf(x.services)!; await c.start(); await c.desktop.apps(); d.on1['app:Calculator'] = () => { d.calculator(false); }; const q = autoAnswer(a, true), r = await x.services.get('fastlane').tryHandle({ text: 'open calculator and work out 12 plus 30', conversationId: 'c', source: 'typed', signal: new AbortController().signal }); assert.ok(r.handled && r.ok, JSON.stringify(r)); assert.equal(r.say, '12 + 30 = 42'); assert.equal(q.length, 1); assert.match(q[0]!.title, /^Do these 6 steps in Calculator/); } finally { await a.close(); }
});

test('"always allow" is offered for unclear buttons only', async () => {
  const offered = async (app: string, name: string) => { const r = await rig(app, [name]); try { await r.go([r.press(name)]); return !!(r.q[0]?.args as { always?: unknown } | undefined)?.always; } finally { r.q.off(); await r.app.close(); } };
  for (const n of ['Rotate left', 'Bold text', 'Seven']) assert.ok(await offered('viewer.exe', n), n);
  for (const n of ['Send', 'Pay now', 'Delete', 'Install', 'Restart', 'Turn off firewall', 'Sign in', 'Unlock', 'Run', 'OK', 'Yes', 'Continue', 'Next', 'Save', '✓', '7', 'Upgrade', 'भेज दो', 'Zapłać', 'Reply all', 'Clear list', 'Start']) assert.ok(!(await offered('viewer.exe', n)), n);
  for (const a of ['Code.exe', 'devenv.exe', 'pycharm64.exe', 'explorer.exe', 'SystemSettings.exe', 'msiexec.exe', 'FooSetup.exe']) assert.ok(!(await offered(a, 'Rotate left')), a);
});
test('"always allow" together with the yes works, holds for that program only, and does not cover a double click', () => with_(async (r) => {
  r.q.off(); const q = autoAnswer(r.app, (a: Approval) => { const k = (a.args as { always?: { key: string; label: string } }).always; if (k) { assert.equal(k.label, 'Always allow "One" in viewer.exe'); assert.ok(r.c.trust(k.key)); } return true; });
  await r.go([r.press('One')]); assert.deepEqual(r.d.effects, ['One']); await r.go([r.press('One')]); assert.equal(q.length, 1); await r.go([{ ...r.press('One'), count: 2 } as Step]); assert.equal(q.length, 2, 'double click');
  const n = q.length; r.d.win('viewer.exe', 'My window', [r.d.btn('One')], { path: 'C:\\Users\\me\\Downloads\\viewer.exe' }); await r.go([{ do: 'press', at: { ref: 'd' + r.d.front!.ctl[0]!.id } }]); assert.equal(q.length, n + 1, 'another program with the same file name'); q.off();
}));
test('a box that a listed step ticks itself does not end the yes; one that something else ticks does', async () => {
  const tick = (r: Rig, n: string) => { const c = r.w.ctl.find((k) => k.name === n)!; c.on = (d) => { d.effects.push(n); c.state = 'ticked'; }; }; await with_(async (r) => { tick(r, 'One'); await r.go([r.press('One'), r.press('Two')]); assert.equal(r.q.length, 1); assert.deepEqual(r.d.effects, ['One', 'Two']); });
  await with_(async (r) => { await r.go([r.press('One'), r.press('Two')], { between: (i) => { if (i) r.w.ctl.find((k) => k.name === 'Three')!.state = 'ticked'; } }); assert.equal(r.q.length, 2); });
});
test('when the helper insists on a yes, it is asked: also for a harmless looking button, a trusted one and one in a plan', async () => {
  const must = (r: Rig, n: string, why: string) => { r.w.ctl.find((k) => k.name === n)!.must = why; };
  await with_(async (r) => { must(r, 'Close', 'deletes something'); await r.go([r.press('Close')]); assert.equal(r.q.length, 1); assert.equal(r.q[0]!.kind, 'delete'); assert.equal((r.q[0]!.args as { always?: unknown }).always, undefined); }, 'viewer.exe', ['Close']);
  await with_(async (r) => { r.q.off(); const q = autoAnswer(r.app, (a: Approval) => { const k = (a.args as { always?: { key: string } }).always; if (k) r.c.trust(k.key); return true; }); await r.go([r.press('One')]); must(r, 'One', 'pays for something'); await r.go([r.press('One')]); assert.equal(q.length, 2); assert.equal(q[1]!.kind, 'buy'); must(r, 'Three', 'deletes something'); await r.go([r.press('Two'), r.press('Three')]); assert.equal(q.length, 4); assert.equal(q[3]!.kind, 'delete'); q.off(); });
});
test('the full reading of the form for the question may show more than the quick one: the yes still holds, and a change in it is noticed', async () => {
  await with_(async (r) => { r.w.deep = [['Zoom', '100']]; await r.go([r.press('One'), r.press('Two'), r.press('Three')]); assert.equal(r.q.length, 1); assert.match(r.q[0]!.preview, /Zoom: 100/); assert.deepEqual(r.d.effects, ['One', 'Two', 'Three']); });
  await with_(async (r) => { r.q.off(); r.w.deep = [['Amount', '100']]; const q = autoAnswer(r.app, () => { r.w.deep = [['Amount', '90000']]; return true; }); await assert.rejects(r.go([r.press('One'), r.press('Two')]), { name: 'GateRefused' }); assert.deepEqual(r.d.effects, []); q.off(); });
});
