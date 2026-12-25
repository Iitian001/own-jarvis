// The Developer group: natural sentences lead to the right guide, near ones do not; all ten on the whole way from the chat to the text that the model gets.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { openDb } from '../../server/core/db.ts';
import { Packs } from '../../server/skills/packs.ts';
import { pairedPage, tempDir } from '../helpers.ts';
import { world } from '../swarm/kit.ts';

const SAY: Record<string, string[]> = {
  'code-review': ['Can you look over my diff before I merge?', 'review the changes in my code', 'mera code check karo'],
  'find-the-cause': ['My code does not work and I have no idea why', 'I get this stack trace when I start the shop', 'The test fails since this morning, can you look', 'mera code nahi chal raha', 'please debug this for me'],
  'plan-a-feature': ['I want to add a new feature to my booking app', 'Help me plan the wish list feature, I mean plan a feature', 'What would be a good architecture for my chat app?', 'mujhe ek naya feature banana hai'],
  'tests-that-catch': ['Write some tests for the price part of my shop', 'Are my tests any good?', 'mere code ke liye tests likho', 'The login has missing tests'],
  'check-a-page': ['Test my new website like a customer would', 'Please click through my shop and see if it works', 'Are there broken links on my site?', 'meri website check karo'],
  'ship-and-watch': ['I am ready to ship this', 'Put my new website online please', 'Can you roll it back? roll back to yesterday', 'website live kar do'],
  'speed-check': ['Why is my website so slow?', 'This query is very slow', 'Speed up my shop app please, I mean speed up my app', 'meri website bahut slow hai'],
  'data-and-api-design': ['Help me design a database for a yoga studio', 'I need to add a column to the orders table', 'How should I design the API for my app?', 'mujhe booking ke liye database banana hai'],
  'cloudflare-choice': ['Should I host it on Cloudflare?', 'Which Cloudflare parts do I need for photo uploads?', 'Is Cloudflare D1 enough for my shop?', 'Cloudflare or Vercel for my blog?'],
  'cloudflare-state': ['Review the durable objects in my chat', 'I want to build a Cloudflare agent that remembers customers', 'Do I need WebSockets on Cloudflare for this game?'],
  'cloudflare-deploy': ['Deploy my new worker', 'wrangler says I am not authorized', 'Show me the Cloudflare logs of the shop'],
};
const NOT = ['why is my laptop slow', 'the internet is slow today', 'is the shop open on Sunday', 'open cloudflare.com', 'find my car keys', 'find out why the train is late', 'plan my trip to Goa', 'plan a birthday party', 'what is an API', 'what does deploy mean', 'when does the ship leave', 'test the speakers', 'check my mail', 'check the page in my book', 'how fast is a cheetah', 'design a birthday card for Anna', 'my chair is broken', 'chrome crashes', 'add milk to the list', 'watch a film', 'roll the dice', 'who was the worker of the month', 'open the worker list', 'set the table for two'];

test('each guide of the group is the first one found for its sentences, and none for things near them', () => {
  const p = new Packs(openDb(path.join(tempDir(), 'x.sqlite'))), wrong: string[] = []; for (const [name, l] of Object.entries(SAY)) for (const t of l) { const got = p.match(t).map((g) => g.name); if (got[0] !== name) wrong.push(`${t}: ${got.join(', ') || 'nothing'} instead of ${name}`); }
  for (const t of NOT) if (p.match(t).some((g) => g.pack === 'developer')) wrong.push(`${t}: ${p.match(t).map((g) => g.name).join(', ')}`); assert.deepEqual(wrong, []); assert.deepEqual(p.view()[0]!.skills.map((s) => s.name).sort(), Object.keys(SAY).sort());
  // The agents that plan a change to a folder get the guide for that kind of change. Guides about commands and the browser are not for them.
  assert.match(p.forAgents('Write tests for the price part', 'change'), /# Tests that catch/); assert.match(p.forAgents('Fix this bug: the total is wrong', 'change'), /# Find the cause/); assert.equal(p.forAgents('Deploy my worker', 'change'), ''); assert.equal(p.forAgents('Test my website', 'change'), ''); assert.match(p.forAgents('Should we host on Cloudflare?', 'council'), /# Cloudflare choice/);
  // A guide that sends to another one names one that exists, also in other groups.
  for (const g of p.view()[0]!.skills) for (const m of p.text(g.name)!.body.matchAll(/(?:`use_skill` with|`use_skill`|skills?|are in|work of) "([a-z-]+)"/g)) assert.ok(p.has(m[1]!), `${g.name} sends to ${m[1]}`);
});

test('from the chat to the model: the practice AI loads the guide it was offered, and is offered none for other things', async () => {
  const x = await world({ realBrain: true }), page = await pairedPage(x.app), s = await page.open(); try {
    // It takes the first guide named next to the owner's message, as the text there asks it to.
    const got: string[] = []; x.fake.script((r) => { if (r.toolOutputs.length) { got.push(r.toolOutputs.at(-1)!); return { text: 'I have read it.' }; } const m = /Load one with use_skill first[^:]*:\\n- ([a-z-]+): /.exec(JSON.stringify(r.body)); return m ? { toolCalls: [{ name: 'use_skill', args: { name: m[1]! } }] } : { text: 'Just an answer.' }; });
    let n = 0; const ask = async (text: string): Promise<string> => { const id = `v${++n}`; s.send({ type: 'chat.send', conversationId: id, text }); return (await s.waitFor('turn.end', (e) => e.conversationId === id)).text ?? ''; };
    for (const [name, l] of Object.entries(SAY)) for (const t of name === 'find-the-cause' || name === 'cloudflare-choice' ? l.slice(0, 3) : l.slice(0, 1)) { got.length = 0; assert.equal(await ask(t), 'I have read it.', t); assert.equal(got.length, 1); assert.ok(got[0]!.startsWith(`GUIDE: ${name[0]!.toUpperCase()}`), `${t}: ${got[0]!.slice(0, 80)}`); assert.match(got[0]!, new RegExp(`\\n# ${name.replaceAll('-', ' ')}`, 'i')); assert.match(got[0]!, /## (?:(?:\d\. )?Tell the owner|The page)/, 'the whole text arrives'); }
    got.length = 0; for (const t of ['why is my laptop slow', 'find my car keys', 'open cloudflare.com', 'what is an API']) assert.equal(await ask(t), 'Just an answer.', t); assert.equal(got.length, 0);
  } finally { s.close(); await x.end(); }
});
