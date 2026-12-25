// The Security group: natural sentences lead to the right guide, near ones do not; three of them on the whole way from the chat to the text that the model gets; and the lines that keep the group on the side of defence.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { openDb } from '../../server/core/db.ts';
import { Packs } from '../../server/skills/packs.ts';
import { pairedPage, tempDir } from '../helpers.ts';
import { world } from '../swarm/kit.ts';

const packs = () => new Packs(openDb(path.join(tempDir(), 'x.sqlite')));
const SAY: Record<string, string[]> = {
  'secure-code-review': ['Is my code secure?', 'Please do a security review of the login part', 'Are there security holes in Documents/shop?', 'bhai mera code safe hai kya', 'Review my code for security'],
  'threat-model': ['How could someone attack my booking app?', 'Make a threat model for the shop', 'Who could attack my new app?', 'meri app hack ho sakti hai kya', 'What could go wrong with the security of this?'],
  'dependency-check': ['Check the dependencies of my shop', 'Is this npm package safe to use?', 'Do I have vulnerable packages?', 'run npm audit for me'],
  'leaked-secrets': ['I pushed my API key to GitHub', 'Is there an API key in my code?', 'I want to make my repo public', 'I leaked my Stripe API key', 'meri api key leak ho gayi'],
  'web-app-check': ['Is my website secure?', 'Check my shop against the OWASP list', 'Can my website be hacked?', 'meri website safe hai kya'],
  'harden-laptop': ['Is my laptop secure?', 'Make my laptop more secure', 'How do I protect my laptop?', 'mera laptop safe hai kya'],
  'phishing-check': ['Is this email from the bank real?', 'I got a suspicious mail from DHL', 'Is it safe to click on this?', 'yeh link safe hai kya', 'Is this a scam?', 'is this link safe'],
  'incident-first-hour': ['I think I was hacked', 'I clicked on a bad link', 'My Instagram account was hacked', 'I sent money to a scammer', 'My laptop was stolen', 'I think there is a virus on my laptop', 'mera account hack ho gaya'],
  'security-report': ['Write a security report for my customer', 'Somebody wants a bug bounty from me', 'How severe is this vulnerability?', 'Someone reported a vulnerability in my shop'],
  'static-analysis': ['Scan my project with Semgrep', 'Run CodeQL on Documents/shop', 'scan my code', 'What is in this SARIF file?'],
  'insecure-defaults': ['Is my app safe to put online?', 'There is a hardcoded password somewhere', 'Is debug mode still on?', 'Check Documents/my-shop for insecure defaults before I put it online'],
};
const NOT = ['turn on the security camera', 'open Windows Security', 'what is the wifi password', 'send this link to Ravi', 'open the link in the mail', 'read my new mail', 'is my mail open', 'is it safe to eat raw fish', 'write a report about solar power', 'where is my laptop bag', 'my laptop is slow', 'scan the document on the table', 'scan this receipt', 'clean my keyboard', 'the first hour of the film was boring', 'I have a virus, cancel my meeting', 'what does hacked mean', 'update my calendar', 'lock my laptop', 'who is the model on this picture', 'unlock the door', 'check my mail', 'is the bank open today', 'how do I send money to Anna', 'where did I put my keys', 'track my package from DHL', 'play Hacker by Kraftwerk'];

test('each guide of the group is the first one found for its sentences, and none for things near them', () => {
  const p = packs(), wrong: string[] = []; for (const [name, l] of Object.entries(SAY)) for (const t of l) { const got = p.match(t).map((g) => g.name); if (got[0] !== name) wrong.push(`${t}: ${got.join(', ') || 'nothing'} instead of ${name}`); }
  for (const t of NOT) if (p.hint(t)) wrong.push(`${t}: found ${p.match(t).map((g) => g.name).join(', ')}`); assert.deepEqual(wrong, []);
  assert.deepEqual(p.view().find((x) => x.id === 'security')!.skills.map((s) => s.name).sort(), Object.keys(SAY).sort()); assert.match(p.forAgents('Do a security review of the shop and repair it', 'change'), /# Secure code review/); assert.equal(p.forAgents('Is this email from the bank real?', 'missions'), '');
});

test('the group stays on the side of defence, and sends only to guides that exist', () => {
  const p = packs(), body = (n: string): string => p.text(n)!.body; for (const g of p.view().find((x) => x.id === 'security')!.skills) {
    for (const m of body(g.name).matchAll(/`([a-z]+(?:-[a-z]+)+)`/g)) if (!['frame-ancestors', 'your-key-here', 'public-read', 'v-html'].includes(m[1]!)) assert.ok(p.has(m[1]!), `${g.name} names ${m[1]}`);
    if (g.sources.some((s) => s.name.startsWith('Trail of Bits'))) assert.equal(g.licence, 'CC-BY-SA-4.0'); else assert.equal(g.licence, 'Apache-2.0');
  }
  // Who looks at a system asks whose it is; who meets a trick never opens it; a key is never shown.
  for (const n of ['secure-code-review', 'insecure-defaults', 'leaked-secrets', 'static-analysis']) assert.match(body(n), /(?:may|he may) check/, n); assert.match(body('web-app-check'), /written permission[\s\S]*do not touch the site/); assert.match(body('phishing-check'), /Never open the link/); assert.match(body('leaked-secrets'), /Never show a value/); for (const l of body('leaked-secrets').split('\n').filter((x) => x.startsWith('gitleaks'))) assert.match(l, /--redact/); for (const l of body('static-analysis').split('\n').filter((x) => x.startsWith('semgrep scan'))) assert.match(l, /--metrics=off/);
});

test('from the chat to the model: the practice AI loads the guide it was offered, and is offered none for other things', async () => {
  const x = await world({ realBrain: true }), page = await pairedPage(x.app), s = await page.open(); try {
    const got: string[] = []; x.fake.script((r) => { if (r.toolOutputs.length) { got.push(r.toolOutputs.at(-1)!); return { text: 'I have read it.' }; } const m = /Load one with use_skill first[^:]*:\\n- ([a-z-]+): /.exec(JSON.stringify(r.body)); return m ? { toolCalls: [{ name: 'use_skill', args: { name: m[1]! } }] } : { text: 'Just an answer.' }; });
    let n = 0; const ask = async (text: string): Promise<string> => { const id = `s${++n}`; s.send({ type: 'chat.send', conversationId: id, text }); return (await s.waitFor('turn.end', (e) => e.conversationId === id)).text ?? ''; };
    for (const [name, title, end] of [['phishing-check', 'Phishing check', /## 6\. What now/], ['incident-first-hour', 'Incident first hour', /## 5\. The end of the hour/], ['secure-code-review', 'Secure code review', /## 6\. Tell the owner/]] as const) for (const t of SAY[name]!.slice(0, 3)) { got.length = 0; assert.equal(await ask(t), 'I have read it.', t); assert.equal(got.length, 1); assert.ok(got[0]!.startsWith(`GUIDE: ${title}.`), `${t}: ${got[0]!.slice(0, 80)}`); assert.match(got[0]!, end, 'the whole text arrives'); }
    got.length = 0; for (const t of ['is it safe to eat raw fish', 'write a report about solar power', 'where is my laptop bag']) assert.equal(await ask(t), 'Just an answer.', t); assert.equal(got.length, 0);
  } finally { s.close(); await x.end(); }
});
