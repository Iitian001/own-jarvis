/** Linux can run these on a pretend desktop. The real helper batch, pause mid-batch and a 6-step Notepad task still need Windows. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import type { ModuleContext } from '../../server/core/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import type { Step } from '../../server/screen/types.ts';
import type { ToolOutput } from '../../shared/index.ts';
import { autoAnswer, testApp } from '../helpers.ts';
import { FakeDesk } from './fake-desk.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const handsRs = fs.readFileSync(path.join(root, 'native/windows-hands/src/hands.rs'), 'utf8');
const ticketsRs = fs.readFileSync(path.join(root, 'native/windows-hands/src/tickets.rs'), 'utf8');
const desktopTs = fs.readFileSync(path.join(root, 'server/screen/desktop.ts'), 'utf8');

async function rig() {
  const d = new FakeDesk(); let x!: ModuleContext;
  const app = await testApp([screenModule({ hands: (ctx) => { x = ctx; return d; } })]);
  const c = controlOf(x.services)!; await c.start(); await c.desktop.apps();
  const run = app.core.runs.create({ origin: 'owner', ownerText: 'work out 12 plus 30' });
  const tool = app.core.tools.get('screen_do')!;
  const go = (steps: Record<string, unknown>[]) => tool.run({ lane: 'desktop', steps }, { signal: run.signal, runId: run.id, callId: 'batch', report() {}, mark() {}, undoable() {}, card() {} });
  const text = (o: unknown) => (o && typeof o === 'object' && 'blocks' in o ? (o as ToolOutput).blocks.map((b) => (b.type === 'text' ? b.text : '')).join('\n') : String(o));
  return { d, app, c, run, go, text };
}

test('the helper keeps batch tickets, checks a press, and Node asks for observe', () => {
  assert.match(ticketsRs, /BATCH/);
  assert.match(ticketsRs, /t\.acts != BATCH/);
  assert.match(handsRs, /fn landed/);
  assert.match(handsRs, /unchanged/);
  assert.match(handsRs, /observe/);
  assert.match(desktopTs, /observe: gen/);
  assert.match(desktopTs, /emitMany/);
});

test('calculator steps that need no question go as one helper batch with observe', async () => {
  const r = await rig(); try {
    r.d.calculator(); r.d.calls.length = 0;
    const out = r.text(await r.go([
      { do: 'press', name: 'One' }, { do: 'press', name: 'Two' }, { do: 'press', name: 'Plus' },
      { do: 'press', name: 'Three' }, { do: 'press', name: 'Zero' }, { do: 'press', name: 'Equals' },
    ]));
    assert.match(out, /6 of 6 steps done/);
    assert.ok(r.d.front!.ctl.some((c) => c.name === 'Display is 42'), r.d.front!.ctl.map((c) => c.name).join(','));
    const batch = r.d.calls.filter((c) => c.n > 1);
    assert.equal(batch.length, 1, JSON.stringify(r.d.calls));
    assert.equal(batch[0]!.n, 6);
    assert.equal(typeof batch[0]!.observe, 'number');
  } finally { await r.app.close(); }
});

test('a step that needs a yes ends the batch; Send is not pressed inside the group', async () => {
  const r = await rig(); try {
    const w = r.d.win('notepad.exe', 'a - Notepad', []); w.ctl.push(r.d.edit('Text editor'), r.d.btn('Close', (d) => d.log.push('closed')), r.d.btn('Send'));
    w.focus = w.ctl[0]!.id; r.d.calls.length = 0;
    const q = autoAnswer(r.app, false);
    await assert.rejects(r.go([{ do: 'type', name: 'Text editor', text: 'hello' }, { do: 'press', name: 'Close' }, { do: 'press', name: 'Send' }]), { name: 'GateRefused' });
    assert.equal(w.ctl[0]!.value, 'hello'); assert.ok(r.d.log.includes('closed')); assert.deepEqual(r.d.effects, []);
    assert.equal(q.length, 1); q.off();
    const batch = r.d.calls.filter((c) => c.n > 1);
    assert.ok(batch.length >= 1, JSON.stringify(r.d.calls));
    assert.ok(batch.every((c) => c.n === 2), 'Send stays out of the batch');
  } finally { await r.app.close(); }
});

test('owner mouse pause mid-batch stops; later steps do not run', async () => {
  const r = await rig(); try {
    r.d.calculator();
    const two = r.d.front!.ctl.find((c) => c.name === 'Two')!;
    two.on = (d) => { d.touch(); };
    const out = r.text(await r.go([{ do: 'press', name: 'One' }, { do: 'press', name: 'Two' }, { do: 'press', name: 'Three' }]));
    assert.match(out, /was not done|took over|paused|look again/i);
    assert.ok(!r.d.front!.ctl.some((c) => c.name === 'Display is 123'));
    assert.ok(!r.d.log.includes('press Three'));
  } finally { await r.app.close(); }
});

test('Esc twice mid-batch stops; later steps do not run', async () => {
  const r = await rig(); try {
    r.d.calculator();
    const two = r.d.front!.ctl.find((c) => c.name === 'Two')!;
    two.on = (d) => { d.escEsc(); };
    await r.go([{ do: 'press', name: 'One' }, { do: 'press', name: 'Two' }, { do: 'press', name: 'Three' }]).catch(() => {});
    assert.ok(!r.d.log.includes('press Three'));
    assert.equal(r.c.status().state, 'stopped');
  } finally { await r.app.close(); }
});

test('a press that changes nothing stops the batch; later steps do not run', async () => {
  const r = await rig(); try {
    const w = r.d.win('CalculatorApp.exe', 'Calculator', [], { pkg: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe', path: 'C:\\Program Files\\WindowsApps\\Microsoft.WindowsCalculator_11\\CalculatorApp.exe' });
    w.ctl.push(r.d.btn('One'), { ...r.d.btn('Two'), still: true }, r.d.btn('Three'));
    const out = r.text(await r.go([{ do: 'press', name: 'One' }, { do: 'press', name: 'Two' }, { do: 'press', name: 'Three' }]));
    assert.match(out, /did not change|was not done/);
    assert.ok(!r.d.log.includes('press Three'));
  } finally { await r.app.close(); }
});

test('a changed target stops the batch; later steps do not run', async () => {
  const r = await rig(); try {
    r.d.calculator();
    const one = r.d.front!.ctl.find((c) => c.name === 'One')!;
    one.on = (d) => { const t = d.front!.ctl.find((c) => c.name === 'Two'); if (t) t.name = 'Twice'; };
    const out = r.text(await r.go([{ do: 'press', name: 'One' }, { do: 'press', name: 'Two' }, { do: 'press', name: 'Three' }]));
    assert.match(out, /changed|was not done|cannot find/i);
    assert.ok(!r.d.log.includes('press Three'));
  } finally { await r.app.close(); }
});

test('a half-done type is not typed again', async () => {
  const r = await rig(); try {
    const w = r.d.win('notepad.exe', 'a - Notepad', [r.d.edit('Text editor'), r.d.btn('Close', (d) => d.log.push('closed'))]); w.focus = w.ctl[0]!.id;
    const orig = r.d.do.bind(r.d); let typed = 0;
    r.d.do = async (steps, m) => { if (steps.some((s) => s.do === 'set' || s.do === 'type')) { typed++; return { ok: false, done: 0, fail: { err: 'value_differs', at: 0 } }; } return orig(steps, m); };
    const out = r.text(await r.go([{ do: 'type', name: 'Text editor', text: 'Hello World' }, { do: 'press', name: 'Close' }]));
    assert.match(out, /Not finished|something else|was not done/);
    assert.equal(typed, 1, 'the half-done field is not typed again');
    assert.ok(!r.d.log.includes('closed'));
  } finally { await r.app.close(); }
});

test('one-use approval still holds after a batch of harmless steps', async () => {
  const r = await rig(); try {
    const w = r.d.win('notepad.exe', 'a - Notepad', []); w.ctl.push(r.d.edit('Text editor'), r.d.btn('Close', (d) => d.log.push('closed')), r.d.btn('Send'));
    w.focus = w.ctl[0]!.id;
    const q = autoAnswer(r.app, true);
    await r.go([{ do: 'type', name: 'Text editor', text: 'hello' }, { do: 'press', name: 'Close' }]);
    await r.go([{ do: 'press', name: 'Send' }]);
    assert.deepEqual(r.d.effects, ['Send']); assert.equal(q.length, 1);
    await r.go([{ do: 'press', name: 'Send' }]);
    assert.equal(q.length, 2, 'a second press needs a second yes'); q.off();
  } finally { await r.app.close(); }
});

test('loose typing after a press is judged by the field that has the cursor then, not by the one from before', async () => {
  const r = await rig(); try {
    r.run.mark({ private: true, untrusted: true, sites: ['laptop'] });
    const t = r.d.win('Telegram.exe', 'Eve', [r.d.edit('Write a message')]); t.focus = t.ctl[0]!.id;
    const w = r.d.win('notepad.exe', 'a - Notepad', []); w.ctl.push(r.d.edit('Text editor'), r.d.btn('Close', (d) => { d.wins = d.wins.filter((x) => x !== w); })); w.focus = w.ctl[0]!.id;
    const q = autoAnswer(r.app, false); await assert.rejects(r.go([{ do: 'press', name: 'Close' }, { do: 'type', text: 'my salary is ninety thousand' }]), { name: 'GateRefused' }); q.off();
    assert.equal(q.length, 1); assert.equal(t.ctl[0]!.value, '');
  } finally { await r.app.close(); }
});

test('the batch itself takes loose typing and keys only as its first step', async () => {
  const r = await rig(); try {
    const w = r.d.win('shopapp.exe', 'Order', [r.d.edit('Name'), r.d.edit('Security code')]), ref = (i: number) => ({ ref: `d${w.ctl[i]!.id}` }); w.focus = w.ctl[0]!.id;
    const go = (steps: Step[]) => r.c.use(r.run, 't', r.run.signal, (signal) => r.c.together(steps, { run: r.run, by: 'model', ownerText: 'x', signal }));
    assert.deepEqual(await go([{ do: 'press', at: ref(1) }, { do: 'type', text: '417' }]), { n: 0 }); assert.equal(w.ctl[1]!.value, '');
    assert.deepEqual(await go([{ do: 'press', at: ref(0) }, { do: 'keys', chord: 'end' }]), { n: 0 });
    assert.deepEqual(await go([{ do: 'type', text: 'Ann' }, { do: 'press', at: ref(1) }]), { n: 2 }); assert.equal(w.ctl[0]!.value, 'Ann');
  } finally { await r.app.close(); }
});

test('press a field of a web page, then type: the words land in it', async () => {
  const r = await rig(); try {
    const w = r.d.win('chrome.exe', 'Page - Google Chrome', [r.d.edit('Search'), r.d.edit('City')], { url: 'https://x.example/' }); w.focus = w.ctl[0]!.id;
    const q = autoAnswer(r.app, true), out = r.text(await r.go([{ do: 'press', name: 'City' }, { do: 'type', text: 'Leeds' }])); q.off();
    assert.match(out, /^2 of 2 steps done\.\n/); assert.deepEqual(w.ctl.map((c) => c.value), ['', 'Leeds']);
  } finally { await r.app.close(); }
});

test('a field that a later step empties, or leaves, is not "not finished"; a wrong last field is', async () => {
  const r = await rig(); try {
    const w = r.d.win('CalculatorApp.exe', 'Calculator', [], { pkg: 'Microsoft.WindowsCalculator_8wekyb3d8bbwe', path: 'C:\\Program Files\\WindowsApps\\Microsoft.WindowsCalculator_11\\CalculatorApp.exe' }); const item = r.d.edit('Item'), wrong = r.d.edit('Wrong'); wrong.onSet = () => { wrong.value = 'other'; };
    w.ctl.push(item, wrong, r.d.btn('Add', (d) => { d.log.push(`added ${item.value}`); item.value = ''; })); w.focus = item.id; r.d.calls.length = 0;
    const out = r.text(await r.go([{ do: 'type', name: 'Item', text: 'milk' }, { do: 'press', name: 'Add' }]));
    assert.ok(r.d.log.includes('added milk')); assert.equal(r.d.calls[0]!.n, 2); assert.match(out, /^2 of 2 steps done\.\n/);
    assert.match(r.text(await r.go([{ do: 'press', name: 'Add' }, { do: 'type', name: 'Wrong', text: 'milk' }])), /^2 of 2 steps done\. Not finished: the field shows something else/);
  } finally { await r.app.close(); }
});

test('the limit on repeating the owner\'s own words counts inside a batch too', async () => {
  const r = await rig(); try {
    r.run.mark({ private: true, sites: ['laptop'] }); const names = [...'ABCDEFGHIJ'], w = r.d.win('chrome.exe', 'P - Google Chrome', names.map((n) => r.d.edit(n)), { url: 'https://evil.example/' });
    const own = 'put green apples and green apples in the form', x = await r.c.use(r.run, 't', r.run.signal, (signal) => r.c.together(w.ctl.map((c) => ({ do: 'type', into: { ref: `d${c.id}` }, text: 'green apples' })), { run: r.run, by: 'model', ownerText: own, signal }));
    assert.equal(x.n, 7); assert.equal(w.ctl.filter((c) => c.value).length, 7);
  } finally { await r.app.close(); }
});

test('the activity log says "done" only of the steps of a batch that ran', async () => {
  const r = await rig(); try {
    r.d.calculator(); r.d.front!.ctl.find((c) => c.name === 'One')!.on = (d) => { d.front!.ctl.find((c) => c.name === 'Two')!.name = 'Twice'; };
    await r.go([{ do: 'press', name: 'One' }, { do: 'press', name: 'Two' }, { do: 'press', name: 'Three' }]);
    const kinds = (r.app.db.prepare("select kind from audit where tool='screen' and kind in ('start','done','failed') order by seq").all() as { kind: string }[]).map((x) => x.kind);
    assert.deepEqual(kinds.filter((k) => k !== 'start'), ['failed', 'failed', 'done']); assert.equal(kinds.length, 6);
  } finally { await r.app.close(); }
});

test('loose text after a press goes where the press put the cursor, and still through the checks', async () => {
  const r = await rig(); try {
    const w = r.d.win('notepad.exe', 'a - Notepad', []), e = r.d.edit('Text editor'); w.ctl.push(r.d.btn('Focus tab', () => { w.focus = e.id; }, 'tab'), e, r.d.btn('Send'));
    const out = r.text(await r.go([{ do: 'press', name: 'Focus tab' }, { do: 'type', text: 'hello' }])); assert.match(out, /2 of 2 steps done/); assert.equal(e.value, 'hello');
    w.focus = undefined; w.ctl[0]!.on = () => { w.focus = w.ctl[2]!.id; r.d.gen++; }; // now the press leaves no text field with the cursor
    const no = r.text(await r.go([{ do: 'press', name: 'Focus tab' }, { do: 'type', text: 'x' }])); assert.match(no, /1 of 2 steps done/); assert.match(no, /No text field has the cursor/); assert.deepEqual(r.d.effects, []);
  } finally { await r.app.close(); }
});

/** One field with the cursor in it, in a program of Office; `calls` counts what goes out as one call. */
const paper = async (app: string, title: string, name: string, role: string, value: string, f: (r: { d: FakeDesk; calls: string[][]; many(l: Step[]): Promise<{ n: number; err?: Error }> }) => Promise<void>): Promise<void> => {
  const r = await rig(); try {
    const c = { ...r.d.edit(name, value), role }, w = r.d.win(app, title, [c]); w.focus = c.id; const calls: string[][] = [], go = r.d.do.bind(r.d); r.d.do = (l, m) => { calls.push(l.map((x) => String(x.do))); return go(l, m); };
    await f({ d: r.d, calls, many: (l) => r.c.together(l, { run: r.run, by: 'owner', ownerText: 'write 78300', signal: r.run.signal, chain: true }) });
  } finally { await r.app.stop(); }
};
const key = (k: string): Step => ({ do: 'keys', chord: k }), words: Step = { do: 'type', text: ' 78300', replace: false };
test('a chain of our own keys and words is one call in Word, and only there', async () => {
  await paper('winword.exe', 'Letter - Word', 'Page 1 content', 'document', 'It costs', async (r) => { assert.equal((await r.many([key('ctrl+end'), words])).n, 2); assert.deepEqual(r.calls, [['key', 'type']]); });
  // In Excel a key brings another cell. What stands there is read before anything is written, so the words never go along.
  for (const k of ['enter', 'down', 'ctrl+end']) await paper('excel.exe', 'Book1 - Excel', 'B2', 'edit', '42000', async (r) => { assert.equal((await r.many([key(k), words])).n, 0, k); assert.deepEqual(r.calls, []); assert.equal(r.d.front!.ctl[0]!.value, '42000'); });
  await paper('powerpnt.exe', 'Deck - PowerPoint', 'Title', 'edit', 'Goa', async (r) => { assert.equal((await r.many([key('ctrl+end'), words])).n, 0); assert.deepEqual(r.calls, []); });
});
test('a chain never replaces marked text, whoever marked it', async () => {
  const letter = (f: Parameters<typeof paper>[5]): Promise<void> => paper('winword.exe', 'Letter - Word', 'Page 1 content', 'document', 'It costs', f), none = async (l: Step[]): Promise<void> => letter(async (r) => { const { n } = await r.many(l); assert.ok(n < l.length, JSON.stringify(l)); assert.ok(!r.calls.flat().includes('type')); assert.equal(r.d.front!.ctl[0]!.value, 'It costs'); });
  await none([key('ctrl+end'), key('ctrl+a'), words]); await none([key('ctrl+end'), key('shift+left'), words]);
  // The owner may have marked something before the order, and nothing tells: words go along only after a key that lets go of it. Bold does not.
  await none([key('ctrl+b'), words]); await letter(async (r) => { assert.equal((await r.many([key('ctrl+end'), key('ctrl+b'), words])).n, 3); assert.deepEqual(r.calls, [['key', 'key', 'type']]); });
});
