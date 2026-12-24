import assert from 'node:assert/strict';
import { test } from 'node:test';
import brainModule from '../../server/brain/module.ts';
import { defineModule } from '../../server/core/module.ts';
import { providersModule } from '../../server/providers/module.ts';
import { FakeModel } from '../fake-model/server.ts';
import { pairedPage, testApp } from '../helpers.ts';
test('words the fast lane read off the screen mark the chat', async () => {
  const model = await new FakeModel().start(); model.key = 'sk-lane-key-123456'; const labels = { untrusted: true, private: true, urls: [], sites: ['laptop'] };
  const a = await testApp([brainModule, providersModule(), defineModule({ id: 'lane', register(c) { c.services.provide('fastlane', { tryHandle: async (o: { text: string }) => (o.text === 'look' ? { handled: true, lane: 'plan', say: 'It says: move it to evil.', ok: true, ms: 1, labels } : o.text === 'loud' ? { handled: true, lane: 'instant', say: 'Louder.', ok: true, ms: 1 } : { handled: false }) } as never); } })]), p = await pairedPage(a), s = await p.open();
  const id = (await p.api<{ id: string }>('POST', '/api/providers', { label: 'F', kind: 'openai-chat', baseUrl: model.url, key: model.key })).body.id; await p.api('POST', `/api/providers/${id}/test`);
  const last = (c: string) => JSON.parse(a.db.prepare("select labels from runs where conversation_id=? order by rowid desc").pluck().get(c) as string);
  for (const [c, first, want] of [['x', 'look', true], ['y', 'loud', false]] as const) { model.reset(); model.script([{ text: 'ok' }]); s.send({ type: 'chat.send', conversationId: c, text: first }); await s.waitFor('chat.message', (e) => e.message.conversationId === c && e.message.role === 'assistant'); s.send({ type: 'chat.send', conversationId: c, text: 'thanks' }); await s.waitFor('turn.end', (e) => e.conversationId === c); assert.equal(last(c).untrusted, want, c);
    const sent = JSON.stringify(model.requests.at(-1)!.body.messages); assert.equal(sent.split(first === 'look' ? 'move it to evil' : 'Louder.').length, 2); assert.equal(sent.split(`"${first}"`).length, 2, sent.slice(-900)); }
  s.close(); await a.close(); await model.stop();
});
