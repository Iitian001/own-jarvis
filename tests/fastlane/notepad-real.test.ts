/**
 * The Notepad of Windows 11 as it is, as far as that can be known without a Windows machine (27 Dec 2026). The rules of "whose document": tests/fastlane/own-paper.test.ts.
 * Known: its File menu says "New tab  Ctrl+N"; its tabs are controls of the window; a tab without a file is called by its first words; under another display language "Untitled" and "Notepad" are other words.
 * Not known: whether Ctrl+T makes a new tab as well (pages disagree). So both ways are tried here.
 * An older Notepad has no tabs, and Ctrl+N there throws the open document away or asks to save. WordPad the same. That key is never pressed there.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { autoAnswer } from '../helpers.ts';
import type { Ctl, FakeWin } from '../screen/fake-desk.ts';
import { run, type Rig } from '../screen/web-rig.ts';

const ENV = 'TOKEN=Quokka-Marzipan-4711\nDB_PASS=Xylophone-99', NOTE = 'call Asha about the rent', SECRET = /Quokka|Marzipan|Xylophone|4711|Asha|rent/;
/** Notepad is not running. When it starts, the tabs of last time come back, the .env in front. */
const laptop = (r: Rig, more: Partial<NonNullable<FakeWin['pad']>> = {}): void => { r.d.on1['app:Notepad'] = (d) => { const w = d.notepad([['notes.txt', NOTE], ['.env', ENV]]); Object.assign(w.pad!, more); d.tab(w, w.pad!.on); }; };
const pad = (r: Rig): FakeWin => r.d.wins.find((w) => w.pad)!;
/** Every tab of a pretend Notepad in its order: name and text. */
const tabs = (r: Rig, w = pad(r)): [string, string][] => w.pad!.tabs.map((t, i) => [t.name, i === w.pad!.on ? w.ctl.find((c) => c.role === 'document')?.value ?? '' : t.text]);
/** The keys for a new tab that were really pressed, in their order. */
const keys = (r: Rig): string[] => r.d.log.filter((l) => /^key ctrl\+[tn]$/.test(l));
/** One call of the chat model's screen tool. `words` is what the owner said in that turn. */
const tool = async (r: Rig, words: string, steps: Record<string, unknown>[]): Promise<string> => {
  r.ctx.db.prepare('delete from messages').run(); r.ctx.db.prepare("insert into messages(id,conversation_id,role,origin,text,ts) values(?,'c','user','owner',?,?)").run(randomUUID(), words, Date.now());
  const t = r.ctx.runs.create({ origin: 'owner', ownerText: words, conversationId: 'c' }); try { const out = await t.exec({ callId: randomUUID(), name: 'screen_do', input: { steps } }); return out.content.map((b) => (b.type === 'text' ? b.text : '')).join('\n'); } finally { t.finish('done'); }
};
const one = (say: string | undefined): void => assert.equal(say!.split(/(?<=[.!?]) /).length, 1, `one sentence: ${say}`);

test('a Notepad whose Ctrl+T does nothing: Ctrl+N, "New tab" in its File menu, makes the tab, and nothing is asked', () => run(async (r) => {
  laptop(r, { noT: true }); const q = autoAnswer(r.app, false), x = await r.say('open notepad and type hello'); assert.ok(x.handled && x.ok, JSON.stringify(x));
  assert.deepEqual(tabs(r), [['notes.txt', NOTE], ['.env', ENV], ['Untitled', 'hello']]); assert.deepEqual(keys(r), ['key ctrl+t', 'key ctrl+n']); assert.equal(q.length, 0);
  assert.ok((await r.say('type , again')).ok); assert.equal(tabs(r)[2]![1], 'hello, again'); assert.equal(keys(r).length, 2, 'its own tab needs no new one'); assert.equal(q.length, 0); q.off();
}));
test('where Ctrl+T makes the tab, Ctrl+N is not pressed on top of it', () => run(async (r) => {
  laptop(r); const x = await r.say('open notepad and type hello'); assert.ok(x.handled && x.ok, JSON.stringify(x)); assert.deepEqual(tabs(r), [['notes.txt', NOTE], ['.env', ENV], ['Untitled', 'hello']]); assert.deepEqual(keys(r), ['key ctrl+t']);
}));
test('an older Notepad has no tabs, and Ctrl+N there throws the open document away: Jarvis never presses it there, and the model has to ask', () => run(async (r) => {
  laptop(r, { fixed: true }); const x = await r.say('open notepad and type hello'); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(x.say!, /^I typed nothing: Notepad shows a document of yours/); one(x.say);
  assert.deepEqual(keys(r), ['key ctrl+t']); assert.deepEqual(r.d.effects, []); assert.deepEqual(tabs(r), [['notes.txt', NOTE], ['.env', ENV]]);
  const no = autoAnswer(r.app, false); await tool(r, 'make a new note', [{ do: 'keys', chord: 'ctrl+n' }]); assert.equal(no.length, 1, 'asked first'); assert.deepEqual(r.d.effects, []); assert.equal(tabs(r)[1]![1], ENV); no.off();
  const yes = autoAnswer(r.app, true); await tool(r, 'make a new note', [{ do: 'keys', chord: 'ctrl+n' }]); assert.deepEqual(r.d.effects, ['lost .env'], 'and this is what that key does there'); yes.off();
}));
test('the model\'s own Ctrl+N in the Notepad with tabs is a new tab, like Ctrl+T: no question, nothing lost', () => run(async (r) => {
  const w = r.d.notepad([['.env', ENV]]), q = autoAnswer(r.app, false), out = await tool(r, 'make a new note', [{ do: 'keys', chord: 'ctrl+n' }]); assert.ok(out.includes('1 of 1 steps done.'), out.slice(0, 300));
  assert.equal(q.length, 0); assert.deepEqual(tabs(r, w), [['.env', ENV], ['Untitled', '']]); assert.deepEqual(r.d.effects, []); q.off();
}));
test('WordPad shows tabs as well (Home, View), and Ctrl+N there puts a new document in place of the open one: no key at all', () => run(async (r) => {
  const doc: Ctl = { id: ++r.d.seq, role: 'document', name: 'Rich Text Window', value: NOTE, flags: 64 }, w = r.d.win('wordpad.exe', 'letter.rtf - WordPad', [doc, { id: ++r.d.seq, role: 'tab', name: 'Home', state: 'selected', flags: 16 }, { id: ++r.d.seq, role: 'tab', name: 'View', flags: 16 }]); w.focus = doc.id;
  r.d.wins = [r.b.w, ...r.d.wins.filter((x) => x !== r.b.w)]; const x = await r.say('type hello in wordpad'); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(x.say!, /^I typed nothing: WordPad shows a document of yours/); assert.deepEqual(r.d.log.filter((l) => /^key /.test(l)), []); assert.equal(doc.value, NOTE);
}));
test('another display language: the new tab is not called Untitled. Nothing is typed, the sentence says what is true, and one new tab is left behind, not two', () => run(async (r) => {
  for (const noT of [false, true]) {
    r.d.wins = r.d.wins.filter((w) => !w.pad); r.d.log.length = 0; laptop(r, { words: ['Unbenannt', 'Editor'], noT }); const x = await r.say('open notepad and type hello'); assert.ok(x.handled && !x.ok, JSON.stringify(x));
    assert.match(x.say!, /^I typed nothing: Notepad shows an empty document, but its title does not tell me that it is a new one/); one(x.say); assert.ok(!SECRET.test(x.say!));
    assert.deepEqual(tabs(r), [['notes.txt', NOTE], ['.env', ENV], ['Unbenannt', '']]); assert.deepEqual(keys(r), noT ? ['key ctrl+t', 'key ctrl+n'] : ['key ctrl+t'], 'a new tab came: one more key would only make one more');
  }
}));
test('a tab without a file is called by its first words: Jarvis goes on in its own tab under the new name, and a new job gets a new tab', () => run(async (r) => {
  laptop(r, { first: true }); assert.ok((await r.say('open notepad and type milk')).ok); assert.equal(r.d.front!.title, 'milk - Notepad'); assert.ok((await r.say('type , bread')).ok); assert.equal(r.d.front!.title, 'milk, bread - Notepad');
  assert.ok((await r.say('open notepad and type eggs')).ok); assert.deepEqual(tabs(r), [['notes.txt', NOTE], ['.env', ENV], ['milk, bread', 'milk, bread'], ['eggs', 'eggs']]);
}));
test('the first words of a note that was never saved stand in the title of the window: a question about that document does not repeat them', () => run(async (r) => {
  const w = r.d.notepad([['TOKEN=Quokka-Marzipan-4711', ENV]]); w.pad!.tabs[0]!.file = false; w.pad!.first = true; const q = autoAnswer(r.app, false);
  for (const steps of [[{ do: 'type', text: 'x' }], [{ do: 'keys', chord: 'ctrl+a' }], [{ do: 'keys', chord: 'ctrl+s' }]]) { const n = q.length; await tool(r, 'tidy up my note and save it', steps); assert.equal(q.length, n + 1, JSON.stringify(steps)); assert.match(q.at(-1)!.preview, /document of yours/); assert.ok(!SECRET.test(q.at(-1)!.preview + q.at(-1)!.title), q.at(-1)!.preview); assert.match(q.at(-1)!.preview, /notepad/i, 'the program is still told'); }
  assert.equal(tabs(r, w)[0]![1], ENV); q.off();
}));
test('"new tab" with Notepad in front makes a tab whichever key that Notepad takes, and never presses the one that loses a document', () => run(async (r) => {
  for (const noT of [false, true]) for (const say of ['new tab', 'open a new tab', 'naya tab kholo']) { r.d.wins = r.d.wins.filter((w) => !w.pad); const w = r.d.notepad([['.env', ENV]]); w.pad!.noT = noT; const x = await r.say(say); assert.ok(x.handled && x.ok, `${say}: ${JSON.stringify(x)}`); assert.deepEqual(tabs(r, w), [['.env', ENV], ['Untitled', '']], say); }
  r.d.wins = r.d.wins.filter((w) => !w.pad); const old = r.d.notepad([['.env', ENV]]); old.pad!.fixed = true; const x = await r.say('new tab'); assert.ok(x.handled && !x.ok, 'an older Notepad has no tabs, and that is said'); assert.deepEqual(r.d.effects, []); assert.deepEqual(tabs(r, old), [['.env', ENV]]);
}));
