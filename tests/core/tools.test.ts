import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as z from 'zod';
import { defineTool } from '../../shared/index.ts';
import { ToolRegistry } from '../../server/core/tools.ts';

const empty = z.object({});
const tool = (name: string, title: string, description: string, available?: () => true | string) => defineTool({ name, title, description, input: empty, risk: name === 'mail_send' ? 3 : 0, kind: name === 'mail_send' ? 'send' : 'read', reversible: name !== 'mail_send', preview: () => title, run: async () => 'ok', ...(available ? { available } : {}) });
const MAIL = [['mail_list', 'Look at new mail', 'New mail in the owner\'s inbox'], ['mail_search', 'Search mail', 'Search the owner\'s mail'], ['mail_read', 'Read a mail', 'The text of one mail'], ['mail_send', 'Send this mail?', 'Send a new mail from the owner\'s account'], ['mail_reply', 'Send this answer?', 'Answer a mail'], ['mail_thread', 'Read a conversation', 'All mails of one conversation'], ['mail_draft', 'Save a draft', 'Save a mail in Drafts'], ['mail_archive', 'Archive mail', 'Take mails out of the inbox'], ['mail_trash', 'Move mail to the trash?', 'Move mails to the trash']] as const;
const OTHER = [['weather', 'Weather', 'The weather forecast'], ['web_search', 'Search the web', 'Search the public web'], ['memory_search', 'Search memory', 'Search saved memories'], ['history_search', 'Search chats', 'Search old chats'], ['find_notes', 'Find notes', 'Find a saved note'], ['open_url', 'Open a page', 'Open a web address']] as const;

test('find_tools matches mail, email and inbox, returns at most eight, and keeps mail tools when they are available', async () => {
  const hidden = new ToolRegistry(); for (const [n, t, d] of MAIL) hidden.register(tool(n, t, d, () => 'no mail account is connected yet')); for (const [n, t, d] of OTHER) hidden.register(tool(n, t, d)); await hidden.recheck();
  assert.equal(hidden.search('email').some((x) => x.name.startsWith('mail_')), false, 'without an account, mail tools stay hidden');
  const live = new ToolRegistry(); for (const [n, t, d] of MAIL) live.register(tool(n, t, d)); for (const [n, t, d] of OTHER) live.register(tool(n, t, d));
  for (const q of ['mail', 'email', 'inbox', 'any new mail?', 'check my email', 'look in the inbox']) { const hit = live.search(q); assert.ok(hit.length > 0 && hit.length <= 8, q); assert.ok(hit.some((x) => x.name === 'mail_list' || x.name === 'mail_search'), `${q}: ${hit.map((x) => x.name).join()}`); }
  assert.equal(live.search('weather forecast').some((x) => x.name === 'weather'), true); assert.ok(live.search('mail weather inbox email').length <= 8);
  live.register(tool('read_notifications', 'Read Windows notifications', 'Recent Windows notifications: which app, title, text, time'));
  for (const q of ['notifications', 'what did I miss', 'any toasts']) { const hit = live.search(q); assert.ok(hit.some((x) => x.name === 'read_notifications'), `${q}: ${hit.map((x) => x.name).join()}`); }
  assert.equal(live.get('mail_send')!.kind, 'send'); assert.equal(live.get('mail_send')!.risk, 3);
});
