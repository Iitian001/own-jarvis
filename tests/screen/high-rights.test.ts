/**
 * Windows with higher rights than Jarvis has (run as administrator), as Windows 11 treats them, as far as that can be known without a Windows machine (27 Dec 2026).
 * The helper lists such a window and can fetch it. It refuses every press, key and text there before anything is sent (admin_window), and UI Automation gives an ordinary program nothing of what is inside it.
 * Task Manager is one of them on the owner's account, and it is also one of the programs Jarvis never touches. Found on the laptop, 26 Dec 2026: a look said "off limits", a step said something else.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { FakeWin } from './fake-desk.ts';
import { run, type Rig } from './web-rig.ts';

/** One call of a screen tool by the chat model. `words` is what the owner said in that turn. */
const tool = async (r: Rig, words: string, name: 'screen_look' | 'screen_do', input: Record<string, unknown> = {}): Promise<string> => {
  r.ctx.db.prepare('delete from messages').run(); r.ctx.db.prepare("insert into messages(id,conversation_id,role,origin,text,ts) values(?,'c','user','owner',?,?)").run(randomUUID(), words, Date.now());
  const t = r.ctx.runs.create({ origin: 'owner', ownerText: words, conversationId: 'c' }); try { const out = await t.exec({ callId: randomUUID(), name, input }); return out.content.map((b) => (b.type === 'text' ? b.text : '')).join('\n'); } finally { t.finish('done'); }
};
const high = (r: Rig, app: string, title: string, button: string): FakeWin => { const w = r.d.win(app, title, [r.d.btn(button)]); w.admin = true; return w; };
const touched = (r: Rig): string[] => r.d.log.filter((l) => /^(key|press|type|set|win) /.test(l));

test('Task Manager with higher rights, as on the laptop: a look and a step both say that it is off limits', () => run(async (r) => {
  high(r, 'taskmgr.exe', 'Task Manager', 'End task');
  assert.match(await tool(r, 'what is running', 'screen_look'), /off limits/); const x = await tool(r, 'end the task', 'screen_do', { steps: [{ do: 'keys', chord: 'tab' }] }); assert.match(x, /off limits/); assert.doesNotMatch(x, /End task/);
  assert.match(await tool(r, 'end the task', 'screen_do', { steps: [{ do: 'press', name: 'End task' }] }), /off limits|cannot find/); assert.deepEqual(touched(r), []);
}));
test('another window with higher rights: a step says that it runs as administrator, and a look says so too instead of showing an empty window', () => run(async (r) => {
  const w = high(r, 'setup.exe', 'Setup', 'Install'), t0 = Date.now();
  const l = await tool(r, 'what does this window say', 'screen_look'); assert.match(l, /runs as administrator/); assert.doesNotMatch(l, /Install/); assert.ok(Date.now() - t0 < 1500, `${Date.now() - t0} ms`);
  assert.match(await tool(r, 'press enter', 'screen_do', { steps: [{ do: 'keys', chord: 'enter' }] }), /runs as administrator/); assert.deepEqual(touched(r), []); assert.deepEqual(r.d.effects, []);
  const x = await r.say('close this window'); assert.ok(x.handled && !x.ok, JSON.stringify(x)); assert.match(x.say ?? '', /higher rights/); assert.ok(r.d.wins.includes(w)); assert.deepEqual(touched(r), []);
}));
test('a small window with ordinary rights is still read, however little it shows', () => run(async (r) => {
  r.d.win('setup.exe', 'Setup', [r.d.btn('Install')]); assert.match(await tool(r, 'what does this window say', 'screen_look'), /Install/);
}));
