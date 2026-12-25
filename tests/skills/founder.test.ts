// The founder guides: found by the owner's words, not by others, and loaded through the real chat, a mission and the council.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { openDb } from '../../server/core/db.ts';
import { PACKS_DIR, Packs, readPacks } from '../../server/skills/packs.ts';
import skills from '../../server/skills/module.ts';
import type { Skills } from '../../server/skills/store.ts';
import { strict } from '../brain/plan.ts';
import { rig } from '../brain/rig.ts';
import { tempDir } from '../helpers.ts';
import { ended, j, roleOf, story, world } from '../swarm/kit.ts';

const FOUND: Record<string, string[]> = {
  'pricing-check': ['How much should I charge for my yoga classes?', 'Do we break even with 40 orders a month?', 'bhai tiffin ka price kitna rakhu'],
  'competitor-research': ['Who are my biggest competitors in Pune?', 'Do some market research on home bakeries', 'mere competitors kaun hai'],
  'plan-review': ['Find the holes in my plan please', 'Can you review my business plan?', 'mera plan check karo'],
  'customer-talks': ['What should I ask customers next week?', 'Write interview questions for my customers', 'customers se kya puchu'],
  'pitch-and-investors': ['Write a mail to investors about my startup', 'I need a pitch deck', 'mujhe funding chahiye'],
  'launch-planner': ['How do I get my first customers?', 'I want to launch my product in March', 'product launch kaise karu'],
  'weekly-review': ['Let us do the weekly review', 'How was my week?', 'hafte ka hisaab karte hain'],
  'first-hires': ['Should I hire a designer?', 'Write a job ad for a cook', 'mujhe kisi ko hire karna hai'],
};
const QUICK = ['what is the price of petrol', 'price of an iPhone', 'compare the weather in Pune and Delhi', 'how much battery is left', 'open the shop website', 'remind me to go to the market at 6', 'when is the next Apple product launch', 'launch chrome', 'launch my music app', 'what is my plan for today', 'which plan am I on', 'call the customer back at 5', 'remind me to talk to the customer tomorrow', 'open the customer file', 'who invested in Tesla', 'show the pitch of the cricket ground', 'what week is it', 'what is on this week', 'news of the week', 'is Google hiring', 'interview with the president', 'open my job folder', 'hire car in Goa', 'charge my phone', 'how much is 700 divided by 600'];

test('each founder guide is found first by three natural sentences, and none by quick questions', () => {
  const p = new Packs(openDb(path.join(tempDir(), 'x.sqlite'))); for (const [name, l] of Object.entries(FOUND)) for (const s of l) assert.equal(p.match(s)[0]?.name, name, s);
  for (const g of readPacks().guides.filter((x) => x.pack === 'founder')) assert.equal((p.named(g.example)?.guide ?? p.match(g.example)[0])?.name, g.name, g.example);
  const mine = new Set(readPacks().guides.filter((g) => g.pack === 'founder').map((g) => g.name)); for (const q of QUICK) assert.deepEqual(p.match(q).filter((g) => mine.has(g.name)).map((g) => g.name), [], q);
});

test('own text needs no source, but must say so; other guides named in a founder guide exist', () => {
  const dir = path.join(tempDir(), 'packs'); fs.cpSync(PACKS_DIR, dir, { recursive: true }); const file = path.join(dir, 'founder', 'pricing-check.md'), good = fs.readFileSync(file, 'utf8'), put = (from: string, to: string): string => { assert.ok(good.includes(from)); fs.writeFileSync(file, good.replace(from, to)); return readPacks(dir).problems.filter((x) => x.includes('pricing-check')).join('\n'); };
  assert.deepEqual(readPacks(dir).guides.find((g) => g.name === 'pricing-check')?.sources, []); assert.match(put('licence: own text', 'licence: MIT'), /must be "own text"/); assert.match(put('source: own text\n', ''), /"source" is missing/); assert.match(put('source: own text', 'source: my own'), /source/); assert.match(put('source: own text', 'source: own text\nsource: gstack | retro/SKILL.md'), /must be "MIT"/);
  const all = readPacks().guides, names = new Set(all.map((g) => g.name)); for (const g of all.filter((x) => x.pack === 'founder')) for (const m of g.body.matchAll(/`([a-z]+(?:-[a-z]+)+)`/g)) assert.ok(names.has(m[1]!), `${g.name} names "${m[1]}"`);
});

test('real chat with a practice model: the fitting guide is offered, loaded and read; a quick question gets nothing', async () => {
  const r = await rig({ extra: [skills] }); try {
    for (const name of ['pricing-check', 'competitor-research']) {
      const title = readPacks().guides.find((g) => g.name === name)!.body.split('\n')[0]!;
      for (const say of FOUND[name]!) {
        r.plan.reset(); r.plan.script(strict([{ toolCalls: [{ name: 'use_skill', args: { name } }] }, { text: 'First question.' }])); const a = await r.ask(say); assert.equal(a.end.text, 'First question.', JSON.stringify(a.end.error)); assert.deepEqual(r.plan.problems, []);
        const [first, second] = r.plan.requests; assert.match(JSON.stringify(first!.body), new RegExp(`Ready-made guides that may fit[^"]*?- ${name}: `), say); assert.ok(first!.toolNames.includes('use_skill')); assert.ok(second!.toolOutputs[0]!.includes(title), say);
      }
    }
    for (const q of ['what is the price of petrol', 'compare the weather in Pune and Delhi', 'launch my music app']) { r.plan.reset(); r.plan.script(strict([{ text: 'Ok.' }])); await r.ask(q); assert.ok(!/Ready-made guides that may fit/.test(JSON.stringify(r.plan.requests[0]!.body)), q); }
  } finally { await r.end(); }
});

test('a mission about rivals is planned with its guide; the council gets the pricing guide', async () => {
  const x = await world(), swarm = x.app.ctx.services.get('swarm') as import('../../server/swarm/engine.ts').Swarm; try {
    x.fake.script(story()); const id = (await swarm.launch({ goal: 'Do competitor research for heat pumps', by: 'owner' })).id, m = await ended(() => swarm.get(id)); assert.equal(m.state, 'done', m.error); const lead = x.fake.requests.find((r) => roleOf(r) === 'lead')!; assert.match(JSON.stringify(lead.body), /A GUIDE FOR THIS KIND OF WORK \(\\"Competitor research/);
    x.fake.requests.length = 0; x.fake.script(() => j({ title: 't', question: 'q', sides: [] })); const c = (await swarm.launch({ goal: 'Should I raise my prices by 10 percent?', by: 'owner', kind: 'council' })).id; await ended(() => swarm.get(c)); assert.match(JSON.stringify(x.fake.requests[0]!.body), /A GUIDE FOR THIS KIND OF WORK \(\\"Pricing check/);
    const s = x.app.ctx.services.get('skills') as Skills; assert.equal(s.guide('Compare heat pumps', 'missions'), ''); assert.equal(s.guide('Let us do the weekly review', 'missions'), '', 'needs the owner, so never for agents');
  } finally { await x.end(); }
});
