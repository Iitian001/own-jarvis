// The Designer group: natural sentences lead to the right guide, near ones do not; two of them on the whole way from the chat to the text that the model gets.
import assert from 'node:assert/strict';
import path from 'node:path';
import { test } from 'node:test';
import { openDb } from '../../server/core/db.ts';
import { Packs } from '../../server/skills/packs.ts';
import { pairedPage, tempDir } from '../helpers.ts';
import { world } from '../swarm/kit.ts';

const packs = () => new Packs(openDb(path.join(tempDir(), 'x.sqlite')));
const SAY: Record<string, string[]> = {
  'design-review': ['What do you think of my website? Be honest', 'Can you rate the design of my shop page', 'bhai meri website kaisi lag rahi hai', 'Please review the design of Documents/portfolio', 'does the new page look good to you?'],
  'accessibility-check': ['Can people who use a screen reader order on my site?', 'Is my website accessible?', 'check the contrast of the text on my page', 'Does my booking form work with the keyboard only'],
  'posters-and-pictures': ['Make a nice poster for the school play on 12 March', 'I need an Instagram post for my new cakes', 'Diwali sale ke liye ek poster banao', 'design me a flyer for the yoga class', 'create a thumbnail for my cooking video, I mean design a thumbnail'],
  'blender-scenes': ['Build a medieval harbour town at dusk in Blender, with a lot of detail: houses, a market and ships', 'make me a small robot in blender', 'I want a 3D model of my shop', 'blender mein ek ghar banao'],
  'small-design-system': ['There are too many colours in my app, sort them out', 'make a style guide from my website', 'All my pages look different, fix that', 'can you make the look of my site consistent'],
  'interface-texts': ['The error messages in my app are terrible, make them better', 'What is a better button text than Submit?', 'improve the wording of my booking form', 'button par kya likhu?'],
  'design-craft': ['build a website for my ceramics studio', 'make me a landing page for my bakery', 'mere dukaan ke liye ek website banao', 'I want a redesign of the home page', 'Set up a design system for our team', 'my page looks boring'],
};
const NOT = ['open Blender', 'delete the cube in blender', 'what is blender', 'what does this error message mean', 'post this on instagram', 'open the last picture', 'turn up the contrast of my screen', 'my keyboard does not work', 'review my calendar for tomorrow', 'what is a good poster size', 'send the flyer to Asha', 'which colour is this', 'rate this song', 'press the send button', 'what do you think of this song', 'how does the weather look', 'open instagram', 'where can I buy a poster', 'turn on the screen reader', 'translate this text', 'page 3 please'];

test('each guide of the group is the first one found for its sentences, and none for things near them', () => {
  const p = packs(); for (const [name, l] of Object.entries(SAY)) for (const t of l) assert.equal(p.match(t)[0]?.name, name, t); for (const t of NOT) assert.equal(p.hint(t), '', t);
  assert.deepEqual(p.view().find((x) => x.id === 'designer')!.skills.map((s) => s.name).sort(), Object.keys(SAY).sort());
  // A page gets the design guide, a poster the poster guide, a repair of texts the guide for texts.
  assert.match(p.forAgents('Make a poster for my open day', 'build'), /one inline SVG/); assert.match(p.forAgents('Build a website for my open day', 'build'), /One world, not a stack/); assert.match(p.forAgents('Rewrite the error messages in my app', 'change'), /One name for one thing/); assert.equal(p.forAgents('what do you think of my website', 'change'), '');
});

test('from the chat to the model: the practice AI loads the guide it was offered, and is offered none for other things', async () => {
  const x = await world({ realBrain: true }), page = await pairedPage(x.app), s = await page.open(); try {
    // It takes the first guide named next to the owner's message, as the text there asks it to.
    const got: string[] = []; x.fake.script((r) => { if (r.toolOutputs.length) { got.push(r.toolOutputs.at(-1)!); return { text: 'I have read it.' }; } const m = /Load one with use_skill first[^:]*:\\n- ([a-z-]+): /.exec(JSON.stringify(r.body)); return m ? { toolCalls: [{ name: 'use_skill', args: { name: m[1] } }] } : { text: 'Just an answer.' }; });
    let n = 0; const ask = async (text: string): Promise<string> => { const id = `d${++n}`; s.send({ type: 'chat.send', conversationId: id, text }); return (await s.waitFor('turn.end', (e) => e.conversationId === id)).text ?? ''; };
    for (const [name, title] of [['posters-and-pictures', 'Posters and pictures'], ['design-review', 'Design review']] as const) for (const t of SAY[name]!.slice(0, 3)) { got.length = 0; assert.equal(await ask(t), 'I have read it.', t); assert.equal(got.length, 1); assert.ok(got[0]!.startsWith(`GUIDE: ${title}.`), `${t}: ${got[0]!.slice(0, 80)}`); assert.match(got[0]!, /## 7\. (?:Tell him|Repair)/, 'the whole text arrives'); }
    got.length = 0; for (const t of ['what does this error message mean', 'post this on instagram', 'rate this song']) assert.equal(await ask(t), 'Just an answer.', t); assert.equal(got.length, 0);
  } finally { s.close(); await x.end(); }
});
