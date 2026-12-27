/** Attacks on routines and do_together with Notepad (tests/fastlane/own-paper.test.ts has what was meant for one sentence): what a routine types must begin in a document of Jarvis's own, also when Notepad is one of several programs it opens. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Protocol, ProtocolRun } from '../../shared/index.ts';
import { Runner } from '../../server/protocols/run.ts';
import { understand } from '../../server/protocols/words.ts';
import { autoAnswer } from '../helpers.ts';
import type { FakeWin } from '../screen/fake-desk.ts';
import { rig } from './rig.ts';

const X = { apps: ['Google Chrome', 'Notepad', 'Calculator', 'Paint'], open: [], people: () => [], files: [] }, ENV = 'TOKEN=Quokka-Marzipan-4711\nDB_PASS=Xylophone-99', NOTE = 'call Asha about the rent';
const proto = (l: string): Protocol => ({ id: 'p', name: 'P', phrases: [], steps: understand(l, X).steps, starts: [], on: true, ready: false, updated: 0 });
type R = Awaited<ReturnType<typeof rig>>;
/** The laptop as it was: Notepad is not running, and when it starts the tabs of last time come back, the .env in front. `after`: it needs that long to show its window. */
const laptop = (r: R, after = 0): void => { r.d.on1['app:Notepad'] = (d) => { const go = (): void => { d.notepad([['notes.txt', NOTE], ['.env', ENV]]); }; if (after) setTimeout(go, after); else go(); }; };
const pad = (r: R): FakeWin => r.d.wins.find((w) => w.pad)!, tabs = (r: R, w = pad(r)): [string, string][] => w.pad!.tabs.map((t, i) => [t.name, i === w.pad!.on ? w.ctl.find((c) => c.role === 'document')?.value ?? '' : t.text]);
/** The owner's two files are as they were, and what was typed is in a tab of its own, or nowhere. */
const kept = (r: R, typed?: string): void => { const all = tabs(r), mine = all.filter(([n]) => n === 'Untitled').map(([, t]) => t); assert.deepEqual(all.filter(([n]) => n !== 'Untitled'), [['notes.txt', NOTE], ['.env', ENV]], JSON.stringify(all)); assert.deepEqual(mine, typed === undefined ? [] : [typed], JSON.stringify(all)); assert.deepEqual(r.d.files, {}); };
const rows = (a: ProtocolRun): string => a.rows.map((y) => `${y.text}: ${y.state}${y.note ? ` (${y.note})` : ''}`).join(' | ');

test('a routine that opens Notepad and types: the words go into a new tab, never into the file that came back with it', async () => {
  const r = await rig(); try {
    laptop(r); const q = autoAnswer(r.app, false), a = (await new Runner(r.x).go(proto('open notepad, type hello'), { origin: 'owner' })).run; q.off(); assert.equal(q.length, 0, 'no question'); assert.equal(a.state, 'done', rows(a)); kept(r, 'hello');
  } finally { await r.app.close(); }
});
test('Notepad is one of two programs and shows its window last: still a new tab', async () => {
  const r = await rig(); try {
    laptop(r, 400); const q = autoAnswer(r.app, false), a = (await new Runner(r.x).go(proto('open notepad, open calculator, type hello'), { origin: 'owner' })).run; q.off(); assert.equal(pad(r), r.d.front, 'Notepad came last, so it is in front'); assert.ok(a.rows.slice(0, 2).every((y) => y.state === 'done'), rows(a));
    // Typed into a new tab, or not typed and said so. Never into the .env.
    const typed = a.rows[2]!.state === 'done'; kept(r, typed ? 'hello' : undefined); if (!typed) assert.match(a.rows[2]!.note ?? '', /document of yours|new, empty|Notepad/, rows(a)); assert.equal(q.length, 0);
  } finally { await r.app.close(); }
});
for (const l of ['open notepad, open calculator on the left, type hello', 'open calculator on the left, open notepad, type hello', 'open notepad, open calculator on the left, open paint, type hello']) test(`"${l}", and Notepad shows its window after the others were put in their places: still a new tab`, async () => {
  const r = await rig(); try {
    // Putting Calculator in its place takes the front for a moment, and ends the wait for whatever was started before.
    laptop(r, 600); const q = autoAnswer(r.app, false), a = (await new Runner(r.x).go(proto(l), { origin: 'owner' })).run; q.off(); assert.ok(a.rows.slice(0, -1).every((y) => y.state === 'done'), rows(a));
    const last = a.rows.at(-1)!, typed = last.state === 'done' && pad(r) === r.d.front; kept(r, typed ? 'hello' : undefined); assert.equal(q.length, 0);
  } finally { await r.app.close(); }
});
test('Notepad was open already, behind another window: the routine brings it forward and still begins a new tab', async () => {
  const r = await rig(); try {
    r.d.notepad([['notes.txt', NOTE], ['.env', ENV]]); r.d.win('mspaint.exe', 'Untitled - Paint'); const q = autoAnswer(r.app, false), a = (await new Runner(r.x).go(proto('open notepad, open calculator, type hello'), { origin: 'owner' })).run; q.off();
    assert.ok(a.rows.slice(0, 2).every((y) => y.state === 'done'), rows(a)); const typed = a.rows[2]!.state === 'done' && pad(r) === r.d.front; kept(r, typed ? 'hello' : undefined); assert.equal(q.length, 0);
  } finally { await r.app.close(); }
});
test('do_together from the chat model, with a document of the owner in front: its words ask first', async () => {
  const r = await rig(); try {
    r.d.notepad([['notes.txt', NOTE], ['.env', ENV]]); const q = autoAnswer(r.app, false), run = r.x.runs.create({ origin: 'owner', ownerText: 'tidy up my desk please', conversationId: 'c' });
    const out = await run.exec({ callId: 'k1', name: 'do_together', input: { tasks: ['Type hello'] } }); run.finish('done'); q.off(); kept(r); assert.ok(!r.d.log.some((l) => l.startsWith('type')), r.d.log.join(' | ')); assert.ok(q.length <= 1, 'at most one question, and its answer was no'); assert.ok(!/Quokka|Xylophone|Asha/.test(JSON.stringify([out.content, q.map((x) => x.preview)])), 'nothing of the document in the answer or the question');
  } finally { await r.app.close(); }
});
