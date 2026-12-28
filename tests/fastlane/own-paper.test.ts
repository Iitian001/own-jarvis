/**
 * Whose document is it? Found on the laptop on 26 Dec: the Notepad of Windows 11 comes back with the tabs of last time, and "open notepad and type ..." had a file of the owner in front.
 * Every way to typing on the pretend desk: one sentence, two sentences, Notepad running, minimised, two windows, the planner's lines, a learned shortcut and the screen tool of the chat model.
 * Routines and do_together: tests/protocols/own-paper.test.ts. The rules themselves, one by one: tests/screen/own-paper.test.ts.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { Job } from '../../server/fastlane/plan.ts';
import { trouble } from '../../server/screen/desktop.ts';
import { sleep } from '../../server/screen/types.ts';
import { autoAnswer } from '../helpers.ts';
import type { FakeWin } from '../screen/fake-desk.ts';
import { run, type Rig } from '../screen/web-rig.ts';

const ENV = 'TOKEN=Quokka-Marzipan-4711\nDB_PASS=Xylophone-99', NOTE = 'call Asha about the rent', SECRET = /Quokka|Marzipan|Xylophone|4711|Asha|rent/;
/** The laptop as it was: Notepad is not running, and when it starts the tabs of last time come back, the .env in front. */
const laptop = (r: Rig, more: Partial<NonNullable<FakeWin['pad']>> = {}): void => { r.d.on1['app:Notepad'] = (d) => { Object.assign(d.notepad([['notes.txt', NOTE], ['.env', ENV]]).pad!, more); }; };
const pad = (r: Rig): FakeWin => r.d.wins.find((w) => w.pad)!;
/** Every tab of a pretend Notepad in its order: name and text. */
const tabs = (r: Rig, w = pad(r)): [string, string][] => w.pad!.tabs.map((t, i) => [t.name, i === w.pad!.on ? w.ctl.find((c) => c.role === 'document')?.value ?? '' : t.text]);
/** The tabs Jarvis made itself. */
const made = (r: Rig, w = pad(r)): string[] => tabs(r, w).filter(([n]) => n === 'Untitled').map(([, t]) => t);
const behind = (r: Rig): void => { r.d.wins = [r.b.w, ...r.d.wins.filter((w) => w !== r.b.w)]; };
/** Nothing of the owner's was changed, marked or saved. */
const untouched = (r: Rig, w = pad(r), files: Record<string, string> = {}): void => { const all = Object.fromEntries(tabs(r, w)); assert.equal(all['.env'], ENV); if ('notes.txt' in all) assert.equal(all['notes.txt'], NOTE); if (w.pad!.tabs[w.pad!.on]!.file) assert.ok(!w.all, 'nothing of the owner is marked'); assert.deepEqual(r.d.files, files); };
/** One call of the chat model's screen tool, as the live test on Windows makes it. `words` is what the owner said in that turn. */
const tool = async (r: Rig, words: string, steps: Record<string, unknown>[]): Promise<string> => {
  r.ctx.db.prepare('delete from messages').run(); r.ctx.db.prepare("insert into messages(id,conversation_id,role,origin,text,ts) values(?,'c','user','owner',?,?)").run(randomUUID(), words, Date.now());
  const t = r.ctx.runs.create({ origin: 'owner', ownerText: words, conversationId: 'c' }); try { const out = await t.exec({ callId: randomUUID(), name: 'screen_do', input: { steps } }); return out.content.map((b) => (b.type === 'text' ? b.text : '')).join('\n'); } finally { t.finish('done'); }
};
const done = (out: string, n: number, of: number): void => assert.ok(out.includes(`${n} of ${of} steps done.`), out.replace(/^<.*\n/, '').slice(0, 400));
/** The owner said no to the question of that step: nothing of it was done. */
const refused = (out: string): void => assert.match(out, /The owner said no/);
/** Acts as the grammar gives them, on a job that knows where Documents is. */
const job = async (r: Rig, text: string, acts: Parameters<Job['ownerActions']>[0]): Promise<Job> => { const t = r.ctx.runs.create({ origin: 'owner', ownerText: text, conversationId: 'c' }); try { return await r.c.use(t, text, t.signal, async (signal) => { const j = new Job({ control: r.c, people: () => [], tool: async () => ({ ok: true, text: '' }), folder: (n) => `C:\\Users\\Sam\\${n}\\` }, { run: t, text, signal }); await j.ownerActions(acts); await j.confirm(); return j; }); } finally { t.finish('done'); } };

test('the laptop of 26 Dec: Notepad comes back with a .env in front, and "open notepad and type hello" writes in a new, empty tab', () => run(async (r) => {
  laptop(r); const q = autoAnswer(r.app, false), x = await r.say('open notepad and type hello'); assert.ok(x.handled && x.ok, JSON.stringify(x));
  untouched(r); assert.deepEqual(tabs(r), [['notes.txt', NOTE], ['.env', ENV], ['Untitled', 'hello']]); assert.equal(r.d.front!.title, 'Untitled - Notepad'); assert.equal(q.length, 0); q.off();
}));
test('"open notepad", and "type hello" as the next sentence: the tab that came back is not the place', () => run(async (r) => {
  laptop(r); assert.ok((await r.say('open notepad')).ok); assert.equal(r.d.front!.title, '.env - Notepad'); const x = await r.say('type hello'); assert.ok(x.handled && x.ok, JSON.stringify(x)); untouched(r); assert.deepEqual(made(r), ['hello']);
  assert.ok((await r.say('type , again')).ok); assert.deepEqual(made(r), ['hello, again'], 'and it goes on in its own tab');
}));
test('Notepad already running, minimised, or in two windows: what is open there is the owner\'s', () => run(async (r) => {
  for (const say of ['open notepad and type hello', 'type hello in notepad', 'notepad me hello likho']) { r.d.wins = r.d.wins.filter((w) => !w.pad); const w = r.d.notepad([['.env', ENV]]); behind(r); const x = await r.say(say); assert.ok(x.handled && x.ok, `${say}: ${JSON.stringify(x)}`); untouched(r, w); assert.deepEqual(made(r, w), ['hello'], say); assert.equal(r.d.opened.filter((o) => o === 'app:Notepad').length, 0, 'not started a second time'); }
  r.d.wins = r.d.wins.filter((w) => !w.pad); const low = r.d.notepad([['.env', ENV]]); low.min = true; behind(r); assert.ok((await r.say('open notepad and type hello')).ok); untouched(r, low); assert.deepEqual(made(r, low), ['hello']);
  r.d.wins = r.d.wins.filter((w) => !w.pad); const a = r.d.notepad([['.env', ENV]]), b = r.d.notepad([['notes.txt', NOTE]]); behind(r); assert.ok((await r.say('open notepad and type hello')).ok);
  assert.equal(Object.fromEntries(tabs(r, a))['.env'], ENV); assert.equal(Object.fromEntries(tabs(r, b))['notes.txt'], NOTE); assert.deepEqual([...made(r, a), ...made(r, b)], ['hello'], 'one new tab, in the window that was brought forward');
}));
test('a new job gets a new document, also when Jarvis\'s own note of before is in front', () => run(async (r) => {
  laptop(r); assert.ok((await r.say('open notepad and type milk')).ok); assert.ok((await r.say('open notepad and type eggs')).ok); assert.deepEqual(made(r), ['milk', 'eggs']); untouched(r);
}));
test('rule 1: when no new, empty document can be made sure of, nothing is typed, and one sentence says why', () => run(async (r) => {
  // an older Notepad: no tabs, and the owner's file in it
  laptop(r, { fixed: true }); let x = await r.say('open notepad and type hello'); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(x.say!, /^I typed nothing: Notepad shows a document of yours/); assert.ok(!SECRET.test(x.say!)); assert.equal(x.say!.split(/(?<=[.!?]) /).length, 1, 'one sentence'); untouched(r);
  x = await r.say('type hello'); assert.ok(x.handled && !x.ok, 'the next sentence does not type there either'); assert.match(x.say!, /^I typed nothing/); untouched(r);
  // the text of the new tab cannot be read: looking empty is not being empty
  r.d.wins = r.d.wins.filter((w) => !w.pad); const w = r.d.notepad([['.env', ENV]]); w.unread = true; behind(r); x = await r.say('open notepad and type hello'); assert.ok(x.handled && !x.ok); assert.match(x.say!, /^I typed nothing/); w.unread = false; untouched(r, w); assert.deepEqual(made(r, w).filter(Boolean), []);
  // a tab that came back is called Untitled but holds a note: the name alone proves nothing
  r.d.wins = r.d.wins.filter((y) => !y.pad); const u = r.d.notepad([['Untitled', NOTE]]); behind(r); assert.ok((await r.say('open notepad and type hello')).ok); assert.deepEqual(tabs(r, u), [['Untitled', NOTE], ['Untitled', 'hello']]);
}));
test('rule 1: an empty new Notepad needs no second tab', () => run(async (r) => {
  r.d.on1['app:Notepad'] = (d) => { d.notepad(); }; assert.ok((await r.say('open notepad and type hello')).ok); assert.deepEqual(tabs(r), [['Untitled', 'hello']]); assert.ok(!r.d.log.includes('key ctrl+t'));
}));
test('rule 1: the tabs of last time can come a moment after the window: the new document is checked again at the last moment', () => run(async (r) => {
  // Notepad shows one empty tab first, and brings the tabs of last time to the front when the first key is on its way
  r.d.on1['app:Notepad'] = (d) => { const w = d.notepad(), real = d.ask.bind(d); let seen = 0; d.ask = (op, m) => { if (op === 'fact' && (m?.step as { do?: string } | undefined)?.do === 'type' && !seen++) { w.pad!.tabs.unshift({ name: '.env', text: ENV, file: true }); w.pad!.on++; d.tab(w, 0); } return real(op, m); }; };
  const x = await r.say('open notepad and type hello'); assert.ok(x.handled && x.ok, JSON.stringify(x)); const all = tabs(r); assert.equal(Object.fromEntries(all)['.env'], ENV); assert.deepEqual(all.filter(([n]) => n === 'Untitled').map(([, t]) => t).filter(Boolean), ['hello']);
}));
test('the owner\'s late key press (Enter in the command bar) does not end the sentence before the new tab', () => run(async (r) => {
  r.d.on1['app:Notepad'] = (d) => { d.notepad([['notes.txt', NOTE], ['.env', ENV]]); d.touch(); }; const x = await r.say('open notepad and type hello'); assert.ok(x.handled && x.ok, JSON.stringify(x)); untouched(r); assert.deepEqual(made(r), ['hello']);
}));
test('the planner\'s lines: app Notepad, then fill, never land in the tab that came back', () => run(async (r) => {
  laptop(r); const q = autoAnswer(r.app, false), x = await r.say('open notepad and write my shopping list in it'); assert.ok(x.handled && x.ok && x.lane === 'plan', JSON.stringify(x)); untouched(r); assert.deepEqual(made(r), ['milk, bread']); assert.equal(q.length, 0); q.off();
}, ['app Notepad', 'fill Text editor = milk, bread', 'done']));
test('the planner\'s lines: fill * after app Notepad', () => run(async (r) => {
  laptop(r); const x = await r.say('open notepad and write my shopping list in it'); assert.ok(x.handled && x.ok, JSON.stringify(x)); untouched(r); assert.deepEqual(made(r), ['milk, bread']);
}, ['app Notepad', 'fill * = milk, bread', 'done']));
test('a plan that fills the document in front without having opened anything asks, and no keeps every letter', () => run(async (r) => {
  const w = r.d.notepad([['.env', ENV]]), q = autoAnswer(r.app, false), x = await r.say('fill my shopping list into this note'); assert.ok(x.handled && !x.ok, JSON.stringify(x)); untouched(r, w); assert.equal(q.length, 1); assert.match(q[0]!.preview, /document of yours/); assert.ok(!SECRET.test(q[0]!.preview), 'the question does not repeat the document'); q.off();
}, ['fill Text editor = milk, bread', 'done']));
test('a learned shortcut replays the same lines, and they find the same rule', () => run(async (r) => {
  laptop(r); let x = await r.say('open notepad and put milk on a note'); assert.ok(x.handled && x.ok && x.lane === 'plan', JSON.stringify(x)); untouched(r); assert.deepEqual(made(r), ['milk']);
  r.d.tab(pad(r), 1); behind(r); x = await r.say('open notepad and put milk on a note'); assert.ok(x.handled && x.ok && x.lane === 'macro', JSON.stringify(x)); untouched(r); assert.equal(Object.fromEntries(tabs(r))['.env'], ENV); assert.ok(made(r).every((t) => /^(milk)+$/.test(t)), JSON.stringify(tabs(r)));
}, ['app Notepad', 'fill * = milk', 'done']));
test('the screen tool of the chat model: app, then type', () => run(async (r) => {
  laptop(r); const q = autoAnswer(r.app, false); let out = await tool(r, 'write a shopping list in notepad', [{ do: 'app', name: 'Notepad' }, { do: 'type', text: 'Rice and dal' }]); done(out, 2, 2); untouched(r); assert.deepEqual(made(r), ['Rice and dal']); assert.equal(q.length, 0);
  out = await tool(r, 'write a shopping list in notepad and copy it', [{ do: 'type', text: ', ghee' }, { do: 'keys', chord: 'ctrl+a' }, { do: 'keys', chord: 'ctrl+c' }]); done(out, 3, 3); assert.equal(r.d.clip, 'Rice and dal, ghee'); assert.equal(q.length, 0, 'its own text is its own to mark and copy'); q.off();
}));
test('the screen tool: its own ctrl+t first, or a field by name, come to the same', () => run(async (r) => {
  laptop(r); let out = await tool(r, 'write a shopping list in notepad', [{ do: 'app', name: 'Notepad' }, { do: 'keys', chord: 'ctrl+t' }, { do: 'type', text: 'Rice and dal' }]); done(out, 3, 3); untouched(r); assert.deepEqual(made(r), ['Rice and dal'], 'no third tab on top');
  r.d.wins = r.d.wins.filter((w) => !w.pad); out = await tool(r, 'write a shopping list in notepad', [{ do: 'app', name: 'Notepad' }, { do: 'type', name: 'Text editor', text: 'Rice and dal' }]); done(out, 2, 2); untouched(r); assert.deepEqual(made(r), ['Rice and dal']);
}));
test('rule 2: the model does not write into, mark, change, replace or save a document of the owner without a yes', () => run(async (r) => {
  const w = r.d.notepad([['.env', ENV]]), q = autoAnswer(r.app, false);
  for (const steps of [[{ do: 'type', text: 'x' }], [{ do: 'type', name: 'Text editor', text: 'x' }], [{ do: 'type', name: 'Text editor', text: 'x', append: true }], [{ do: 'keys', chord: 'ctrl+a' }], [{ do: 'keys', chord: 'ctrl+s' }], [{ do: 'keys', chord: 'backspace' }], [{ do: 'keys', chord: 'ctrl+v' }], [{ do: 'keys', chord: 'ctrl+z' }]]) {
    r.d.clip = 'zzz'; const n = q.length, out = await tool(r, 'tidy up my note, paste it and save it', steps); refused(out); assert.equal(q.length, n + 1, JSON.stringify(steps)); assert.match(q.at(-1)!.preview, /document of yours/, JSON.stringify(steps)); assert.ok(!SECRET.test(q.at(-1)!.preview), 'the question does not repeat the document'); untouched(r, w);
  }
  q.off();
}));
test('rule 2: the owner\'s own "select all", then "type hello": marking changes nothing, replacing asks, and no keeps every letter', () => run(async (r) => {
  const w = r.d.notepad([['.env', ENV]]), q = autoAnswer(r.app, false); assert.ok((await r.say('select all')).ok); assert.equal(q.length, 0); assert.ok(w.all); const x = await r.say('type hello'); assert.ok(x.handled && !x.ok); assert.equal(q.length, 1); assert.match(q[0]!.preview, /replace text in a document of yours/); assert.equal(tabs(r, w)[0]![1], ENV);
  for (const say of ['paste', 'cut this']) { r.d.clip = 'zzz'; w.all = false; await r.say('select all'); const n: number = q.length, y = await r.say(say); assert.ok(y.handled && !y.ok, say); assert.equal(q.length, n + 1, say); assert.match(q.at(-1)!.preview, /marked text of a document of yours/); assert.equal(tabs(r, w)[0]![1], ENV, say); }
  q.off();
}));
test('rule 2: "save it" over a file of the owner: at once when the owner says it, a question with fewer questions switched off, and always one when a model wants it', () => run(async (r) => {
  r.app.core.settings.ownerPatch({ asks: { few: false } }); const w = r.d.notepad([['.env', ENV]]), q = autoAnswer(r.app, false); let x = await r.say('save it'); assert.ok(x.handled && !x.ok); assert.equal(q.length, 1); assert.match(q[0]!.preview, /saves over a document of yours/); assert.ok(!SECRET.test(q[0]!.preview)); assert.deepEqual(r.d.files, {}); q.off();
  const yes = autoAnswer(r.app, true); x = await r.say('save it'); assert.ok(x.ok, JSON.stringify(x)); assert.equal(yes.length, 1); assert.deepEqual(r.d.files, { '.env': ENV }, 'said and confirmed: then it is saved, unchanged'); assert.equal(tabs(r, w)[0]![1], ENV); yes.off();
  r.app.core.settings.ownerPatch({ asks: { few: true } }); const few = autoAnswer(r.app, false); x = await r.say('save it'); assert.ok(x.ok, JSON.stringify(x)); assert.equal(few.length, 0); const m = await tool(r, 'save it', [{ do: 'keys', chord: 'ctrl+s' }]); refused(m); assert.equal(few.length, 1, 'a model asks'); few.off();
}));
test('rule 2: the buttons that throw unsaved work away or replace always ask, and can never be allowed for good', () => run(async (r) => {
  const w = r.d.notepad([['.env', ENV]]); w.ctl.push(r.d.btn('Save'), r.d.btn("Don't save"), r.d.btn('Cancel'), r.d.btn('Replace all')); const q = autoAnswer(r.app, true);
  let out = await tool(r, 'close it', [{ do: 'press', name: "Don't save" }]); done(out, 1, 1); assert.equal(q.length, 1); assert.equal(q[0]!.kind, 'delete'); assert.ok(!SECRET.test(q[0]!.preview));
  out = await tool(r, 'replace the old name', [{ do: 'press', name: 'Replace all' }]); done(out, 1, 1); assert.equal(q.length, 2); assert.match(q[1]!.preview, /replaces text in a document of yours/); assert.ok(!SECRET.test(q[1]!.preview));
  out = await tool(r, 'replace the old name', [{ do: 'press', name: 'Replace all' }]); assert.equal(q.length, 3, 'asked again'); assert.deepEqual(r.c.trustable(), []); q.off();
}));
test('rule 3: Jarvis goes on in its own new document, and saves it, without a question', () => run(async (r) => {
  laptop(r); const q = autoAnswer(r.app, false); assert.ok((await r.say('open notepad and type milk')).ok); assert.ok((await r.say('type , bread')).ok); assert.deepEqual(made(r), ['milk, bread']);
  const j = await job(r, 'save it as shopping list', [{ do: 'saveAs', name: 'shopping list' }]); assert.equal(j.saidBack, 'Saved as shopping list in Documents.'); assert.deepEqual(r.d.files, { 'C:\\Users\\Sam\\Documents\\shopping list': 'milk, bread' }); assert.equal(r.d.front!.title, 'shopping list - Notepad');
  assert.ok((await r.say('type , eggs')).ok); const s = await r.say('save it'); assert.ok(s.ok, JSON.stringify(s)); assert.equal((r.d.files as Record<string, string>)['shopping list'], 'milk, bread, eggs'); assert.equal(q.length, 0); const all = Object.fromEntries(tabs(r)); assert.equal(all['.env'], ENV); assert.equal(all['notes.txt'], NOTE); q.off();
}));
test('rule 3: it is checked again before each step: another tab in front, or a hand of the owner in the text, and it is not Jarvis\'s own any more', () => run(async (r) => {
  laptop(r); const q = autoAnswer(r.app, false); assert.ok((await r.say('open notepad and type milk')).ok); const w = pad(r);
  r.d.tab(w, 1); let out = await tool(r, 'add bread to the list', [{ do: 'type', text: ', bread' }]); refused(out); assert.equal(q.length, 1, 'the .env is in front now: the model asks'); untouched(r, w);
  r.d.tab(w, 2); out = await tool(r, 'add bread to the list', [{ do: 'type', text: ', bread' }]); done(out, 1, 1); assert.deepEqual(made(r, w), ['milk, bread']); assert.equal(q.length, 1, 'back in its own tab: no question');
  w.ctl[0]!.value = 'milk, bread and my own words'; out = await tool(r, 'add eggs to the list', [{ do: 'type', name: 'Text editor', text: 'eggs' }]); refused(out); assert.equal(q.length, 2, 'the owner wrote in it: replacing asks'); assert.deepEqual(made(r, w), ['milk, bread and my own words']); q.off();
}));
test('rule 3: for a short time only', () => run(async (r) => {
  laptop(r); r.c.paperMs = 400; const q = autoAnswer(r.app, false); assert.ok((await r.say('open notepad and type milk')).ok); let out = await tool(r, 'add bread to the list', [{ do: 'type', text: ', bread' }]); done(out, 1, 1); assert.equal(q.length, 0);
  await sleep(600); out = await tool(r, 'add eggs to the list', [{ do: 'type', text: ', eggs' }]); refused(out); assert.equal(q.length, 1); assert.deepEqual(made(r), ['milk, bread']); q.off();
}));
test('rule 4: the owner\'s plain "type hello" with their own document in front types at the cursor: nothing marked, replaced, saved or sent', () => run(async (r) => {
  const w = r.d.notepad([['notes.txt', NOTE]]), q = autoAnswer(r.app, false), x = await r.say('type , tomorrow'); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.deepEqual(tabs(r, w), [['notes.txt', `${NOTE}, tomorrow`]], 'no new tab');
  assert.equal(q.length, 0); assert.deepEqual(r.d.log.filter((l) => /^key /.test(l)), []); assert.deepEqual(r.d.files, {}); assert.deepEqual(r.d.effects, []); assert.ok(!w.all);
  r.app.core.settings.ownerPatch({ asks: { few: false } }); const y = await r.say('save it'); assert.ok(y.handled && !y.ok, 'their words in their document do not make it Jarvis\'s own'); assert.equal(q.length, 1); q.off();
}));
test('rule 5: what stands in a document or a field is in no error sentence and no log line', () => run(async (r) => {
  for (const m of [{ err: 'ambiguous', line: `[7] document "Text editor" ="${ENV}" focus @400,300` }, { err: 'covered', found: `[7] edit "Message" ="${NOTE}" @1,2` }]) { const e = trouble(m); assert.ok(!SECRET.test(e.message), e.message); assert.match(e.message, /Text editor|Message/); }
  const w = r.d.notepad([['.env', ENV]]), real = r.d.ask.bind(r.d); r.d.ask = (op, m) => (op === 'fact' && (m?.step as { do?: string } | undefined)?.do === 'set' ? Promise.resolve({ err: 'ambiguous', line: `[7] document "Text editor" ="${ENV}" focus @400,300` }) : real(op, m));
  const x = await r.say('type hello in text editor'); assert.ok(x.handled, JSON.stringify(x)); assert.ok(!SECRET.test(x.say ?? ''), x.say); untouched(r, w); assert.equal(r.asks.length, 1, 'the plan was asked, because the instant way did not work');
  const file = path.join(r.ctx.config.logsDir, 'jarvis.log'); let log = ''; for (const end = Date.now() + 3000; Date.now() < end && !/thinking again/.test(log); await sleep(50)) log = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : ''; assert.match(log, /thinking again after "type"/); assert.ok(!SECRET.test(log) && !/Two things match/.test(log), log);
}, ['say There is no such field here.', 'done']));
test('two texts typed one right after the other, as a plan writes them: the second stands behind the first, and that is no fault', () => run(async (r) => {
  laptop(r); await job(r, 'write my list', [{ do: 'app', name: 'Notepad' }, { do: 'blank' }, { do: 'type', text: 'milk' }, { do: 'type', text: ' and eggs' }, { do: 'type', text: ' and tea' }]); assert.deepEqual(made(r), ['milk and eggs and tea']); untouched(r);
  // The first text went away under the second one: still seen.
  const real = r.d.do.bind(r.d); r.d.do = async (s, m) => { const x = await real(s, m); if (s.some((y) => y.do === 'type' && y.text === 'two')) pad(r).ctl.find((c) => c.role === 'document')!.value = 'two'; return x; };
  await assert.rejects(job(r, 'write my list', [{ do: 'app', name: 'Notepad' }, { do: 'blank' }, { do: 'type', text: 'one' }, { do: 'type', text: 'two' }]), /shows something else than I typed/);
}));
