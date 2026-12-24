import assert from 'node:assert/strict';
import test from 'node:test';
import fastlane from '../../server/fastlane/module.ts';
import { defineModule, type ModuleContext } from '../../server/core/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import { autoAnswer, testApp } from '../helpers.ts';
import { FakeDesk } from '../screen/fake-desk.ts';

test('with a mail account the mail tools write mails; without one the web page of Gmail does, as before', async () => {
  const d = new FakeDesk(); let ctx!: ModuleContext, accounts: unknown[] = [{ id: 'a' }];
  const app = await testApp([screenModule({ hands: (c) => { ctx = c; return d; } }), defineModule({ id: 'fakes', register(c) { c.services.provide('memory', { recall: () => [{ text: 'Priya email is priya@example.in' }] } as never); c.services.provide('mail', { accounts: () => accounts } as never); } }), fastlane]);
  const c = controlOf(ctx.services)!; await c.start(); await c.desktop.apps(); c.pageWaitMs = 300; ctx.db.prepare("insert into conversations(id,title,created,updated) values('c1','t',0,0)").run();
  const say = (text: string) => ctx.services.get('fastlane').tryHandle({ text, conversationId: 'c1', source: 'typed', signal: new AbortController().signal }), q = autoAnswer(app, false);
  try {
    for (const s of ['email Priya subject Lunch saying see you at one', 'send a mail to priya@example.in saying hello', 'write an email to priya@example.in saying hello']) { assert.equal((await say(s)).handled, false, s); }
    assert.equal(d.opened.length, 0); assert.ok((await say('open gmail')).handled); const n = d.opened.length; assert.ok(n > 0);
    accounts = []; assert.ok((await say('email Priya subject Lunch saying see you at one')).handled, 'no account: as before');
  } finally { q.off(); await app.close(); }
});
