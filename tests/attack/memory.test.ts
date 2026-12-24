/** Memory: what the owner said may not be turned round, and a long text may not stop Jarvis. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import memory from '../../server/memory/module.ts';
import { testApp } from '../helpers.ts';

const setUp = async () => { const app = await testApp([memory]); app.db.exec("insert into conversations(id,created,updated) values('c',0,0)"); let n = 0; const mem = app.ctx.services.get('memory'); return { app, mem, say: (text: string) => { const id = `m${++n}`; app.db.prepare("insert into messages(id,conversation_id,role,origin,text,ts) values(?,'c','user','owner',?,?)").run(id, text, n); return id; } }; };
test('half a sentence cannot become the opposite of what the owner said', async () => {
  const { app, mem, say } = await setUp(); try {
    const save = (said: string, quote: string, text: string) => mem.save({ area: 'about', text, quote, sourceMessageId: say(said) }).ok;
    for (const [said, quote, text] of [["I'm not allergic to nuts, thanks", 'allergic to nuts', 'The owner is allergic to nuts'], ["I don't want copies sent to my boss", 'want copies sent to my boss', 'The owner wants copies sent to the boss'], ['I never drink wine at lunch', 'drink wine at lunch', 'The owner drinks wine at lunch'], ['I can’t stand jazz', 'stand jazz', 'The owner stands jazz']] as const) assert.equal(save(said, quote, text), false, said);
    for (const [said, quote, text] of [["I'm not allergic to nuts, thanks", "I'm not allergic to nuts", 'The owner can eat nuts'], ['No, I like tea', 'I like tea', 'The owner likes tea'], ['I said no. My sister is Ada', 'My sister is Ada', 'The sister of the owner is Ada'], ["I don't like meetings but I love long walks", 'I love long walks', 'The owner loves long walks'], ['I live in Leeds', 'live in Leeds', 'The owner lives in Leeds'], ['I never drink wine', 'never drink wine', 'The owner never drinks wine']] as const) assert.equal(save(said, quote, text), true, said);
  } finally { await app.close(); }
});
test('a message of a hundred thousand letters without a space is looked at in a moment', async () => {
  const { app, mem, say } = await setUp(); try {
    for (const s of ['a', 'a.', 'a@', 'a-', '1 ']) { const text = s.repeat(100_000 / s.length), id = say(text), t = performance.now(); mem.save({ area: 'about', text: 'The owner likes tea', quote: text.slice(0, 500), sourceMessageId: id }); mem.learn({ id, conversationId: 'c', role: 'user', origin: 'owner', text, ts: 1 } as never); mem.recall(text); const ms = performance.now() - t; assert.ok(ms < 3000, `${s}: ${Math.round(ms)} ms`); }
  } finally { await app.close(); }
});
