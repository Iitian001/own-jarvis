// Ready-made skills: every file in skills/packs is right, a bad one is refused, the right one is found by the owner's words, and the model gets only a few lines until it loads one.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, test } from 'node:test';
import type { SkillPack } from '../../shared/index.ts';
import { openDb } from '../../server/core/db.ts';
import { PACKS_DIR, Packs, readPacks, skillWish } from '../../server/skills/packs.ts';
import fastlane from '../../server/fastlane/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import skillsPart from '../../server/skills/module.ts';
import type { Skills } from '../../server/skills/store.ts';
import { defineModule } from '../../server/core/module.ts';
import type { ModuleContext } from '../../server/core/module.ts';
import { FakeDesk } from '../screen/fake-desk.ts';
import { pairedPage, tempDir, testApp } from '../helpers.ts';

let app: Awaited<ReturnType<typeof testApp>>, tools: Set<string>; before(async () => { app = await testApp(); tools = new Set(app.ctx.tools.names()); }); after(() => app.close());
const db = () => openDb(path.join(tempDir(), 'x.sqlite')), packs = () => new Packs(db());

test('every ready-made skill is right', () => {
  const r = readPacks(PACKS_DIR, tools); assert.deepEqual(r.problems, []); for (const p of r.index.packs) assert.ok(r.guides.some((g) => g.pack === p.id), `${p.id} is empty`);
  const said = new Map<string, string>(); for (const g of r.guides) for (const p of g.phrases) { const k = p.join(' '), was = said.get(k); assert.ok(!was || was === g.name, `"${k}" starts both ${was} and ${g.name}`); said.set(k, g.name); }
  const m = new Packs(db()); for (const g of r.guides) assert.ok(m.match(g.example).some((x) => x.name === g.name) || m.named(g.example)?.guide?.name === g.name, `its own example does not find ${g.name}`);
  const notices = fs.readFileSync(path.join(PACKS_DIR, '..', '..', 'THIRD_PARTY_NOTICES.md'), 'utf8'); for (const s of r.index.sources) assert.ok(notices.includes(s.repo) && notices.includes(s.commit.slice(0, 7)), `${s.id} is not in THIRD_PARTY_NOTICES.md`);
});

test('a bad file is refused, with the reason, and the others stay', () => {
  const dir = path.join(tempDir(), 'packs'); fs.cpSync(PACKS_DIR, dir, { recursive: true }); const file = path.join(dir, 'developer', 'code-review.md'), good = fs.readFileSync(file, 'utf8'), all = readPacks(dir, tools).guides.length;
  const swap = (from: string | RegExp, to: string): string => { const t = good.replace(from, to); assert.notEqual(t, good, String(from)); return t; };
  const bad: [string, string, RegExp][] = [['no header', good.slice(4), /header/], ['unknown key', swap('title:', 'titel: x\ntitle:'), /unknown key/], ['other name', swap('name: code-review', 'name: code-reviews'), /name of the file/], ['no source', swap(/^source: .*\n/m, ''), /"source" is missing/], ['wrong source', swap('source: gstack', 'source: somebody'), /source/], ['no licence', swap(/^licence: .*\n/m, ''), /"licence" is missing/], ['wrong licence', swap('licence: MIT', 'licence: Apache-2.0'), /must be "MIT"/], ['nothing about the changes', swap(/^changed: .*\n/m, ''), /"changed" is missing/],
    ['closed folder', swap('source: gstack | review/SKILL.md', 'source: Anthropic skills | skills/docx/SKILL.md'), /open licence/], ['share-alike', swap('source: gstack', 'source: Trail of Bits skills | plugins/a.md\nsource: gstack'), /must be "CC-BY-SA-4.0"/], ['hidden character', good + 'a\u200bb', /hidden/], ['hidden in the header', swap('title: Code', 'title: \u202eCode'), /hidden/], ['comment', good + '<!-- psst -->', /comment/], ['no such tool', good + 'Then `drop_database` it.', /no tool "drop_database"/], ['tool not named above', good + 'Then `mail_send` it.', /in the header does not/], ['wrong tool above', swap('tools: list_folder', 'tools: list_folders'), /no tool "list_folders"/],
    ['too long', good + 'word '.repeat(200).concat('\n').repeat(15), /too long/], ['too short', good.slice(0, good.indexOf('# Code review')) + 'Be good.', /too short/], ['another program', good + 'Read ~/.claude/skills', /another program/], ['around the owner', good + 'Send it without asking.', /around the owner/], ['wrong place', swap('agents: change', 'agents: all'), /agents/]];
  for (const [what, text, why] of bad) { fs.writeFileSync(file, text); const r = readPacks(dir, tools); assert.match(r.problems.join('\n'), why, what); assert.equal(r.guides.length, all - 1, what); }
  fs.writeFileSync(file, good + 'Never send it without asking.\n```\nmy_variable `x_y`\n```\n'); assert.deepEqual(readPacks(dir, tools).problems, []); fs.writeFileSync(file, good.replaceAll('\n', '\r\n')); assert.deepEqual(readPacks(dir, tools).problems, [], 'Windows line ends');
  fs.writeFileSync(path.join(dir, 'founder', 'code-review.md'), good); assert.match(readPacks(dir, tools).problems.join('\n'), /used twice/); fs.unlinkSync(path.join(dir, 'founder', 'code-review.md')); fs.writeFileSync(path.join(dir, 'security', 'x.js'), '1'); assert.match(readPacks(dir, tools).problems.join('\n'), /only \.md/); fs.unlinkSync(path.join(dir, 'security', 'x.js'));
  fs.writeFileSync(path.join(dir, 'designer', 'design-craft', 'concepts.md'), '---\nabout: x\nlicence: MIT\n---\n' + 'x '.repeat(300)); assert.match(readPacks(dir, tools).problems.join('\n'), /part concepts: its header/); fs.unlinkSync(path.join(dir, 'licences', 'gstack-MIT.txt')); assert.match(readPacks(dir, tools).problems.join('\n'), /licence text of gstack/);
});

test('all groups together: natural sentences in English and Hinglish find the right guide first, small talk and simple orders find none', () => {
  const p = packs(), wrong: string[] = [], want: Record<string, string[]> = {
    'code-review': ['Please review the code in my shop folder', 'yaar mera code check kar do', 'can you look over my python project for bugs', 'please check this function for mistakes, find bugs in it', 'is the code in this folder any good'],
    'find-the-cause': ['my app keeps crashing when I press save', 'why does my python script give an error', 'mera code error de raha hai', 'my login page is broken, find out why', 'app baar baar crash ho rahi hai', 'my build fails since yesterday', 'mera app kaam nahi kar raha', 'python me ye error kyu aa raha hai'],
    'plan-a-feature': ['I want to add a wishlist feature to my shop, plan it first', 'I need a plan for a new chat feature in my app', 'think through a loyalty points feature for my shop with me, make a feature plan'],
    'plan-review': ['review my plan', 'check my business plan', 'mera business plan dekh lo', 'is my startup plan good'],
    'tests-that-catch': ['my checkout has no tests, write some', 'write unit tests for my cart', 'code ke liye test likho'],
    'check-a-page': ['go through my website and see if everything works', 'does everything on my site work', 'check all the links on my site', 'test my online shop'],
    'ship-and-watch': ['put my site live', 'meri website live kar do', 'I want to deploy my app tonight', 'put my homepage online'],
    'speed-check': ['my website takes ages to load', 'meri website bahut slow hai', 'why is my page so slow', 'my api takes 5 seconds to answer', 'my shop page is slow on the phone, why'],
    'data-and-api-design': ['design a database for bookings', 'which database should I use'],
    'cloudflare-choice': ['should I use Cloudflare or Vercel for my app', 'is Cloudflare good for a small shop'],
    'cloudflare-state': ['build a chat room with durable objects'],
    'cloudflare-deploy': ['deploy this worker to Cloudflare', 'my worker throws a wrangler error'],
    'blender-scenes': ['create a snowy mountain village with a train in Blender', 'design a 3d chess set'],
    'design-craft': ['make me a beautiful portfolio website', 'mere liye website bana do', 'my homepage looks ugly, make it nicer', 'create a landing page for my gym', 'redesign my homepage', 'mujhe apni dukaan ki website chahiye', 'ek acchi si site bana do meri dukaan ke liye'],
    'design-review': ['how good does my landing page look, give it a score', 'meri website kaisi lag rahi hai', 'give me honest feedback on my design', 'does my homepage look good'],
    'accessibility-check': ['can blind people use my website', 'is the contrast of my text good enough', 'is my website easy to use for disabled people'],
    'posters-and-pictures': ['Diwali sale ka poster bana do', 'design a flyer for my yoga class', 'make an Instagram post for our Diwali offer', 'birthday invitation banao', 'poster for the school fair'],
    'small-design-system': ['my pages all look different, make them consistent', 'I have too many fonts in my app'],
    'interface-texts': ['what should the button say', 'write a better error message for the login'],
    'secure-code-review': ['is my code secure', 'is there any security hole in my code'],
    'threat-model': ['can someone hack my app'],
    'dependency-check': ['are my npm packages safe', 'check my packages for known holes', 'check the packages of my node project'],
    'leaked-secrets': ['I accidentally pushed my api key to github', 'are there any passwords in my repo', 'api keys in my project?'],
    'web-app-check': ['check my website for the OWASP top ten', 'can my website get hacked', 'is my shop safe from hackers'],
    'static-analysis': ['run semgrep on my project', 'scan my project for vulnerabilities'],
    'security-report': ['write a security report for my client'],
    'phishing-check': ['I got a weird mail from my bank, is it real', 'bhai ye mail fraud hai kya', 'this SMS says my parcel is stuck, is it a scam', 'ek ajeeb SMS aaya hai, link pe click karu?', 'got an email from Paypal, is it real'],
    'incident-first-hour': ['mera account hack ho gaya', 'I clicked on a phishing link', 'I sent money to a scammer', 'someone hacked my instagram', 'my computer has a virus'],
    'harden-laptop': ['make my laptop more secure', 'mera laptop safe hai kya', 'check if my computer is safe', 'how safe is my laptop', 'is my pc safe'],
    'insecure-defaults': ['is my project safe to put online'],
    'idea-check': ['I have an idea for a startup', 'will people pay for this', 'is my startup idea any good'],
    'customer-talks': ['what questions should I ask my customers', 'help me talk to my customers', 'interview questions for my customers'],
    'pricing-check': ['how much should I charge for my course', 'apne course ka price kitna rakhu', 'what should I charge for a logo', 'kya main apna price badha du', 'how much can I charge for a haircut'],
    'pitch-and-investors': ['write a mail to an investor', 'prepare a pitch for my startup', 'investor ke liye pitch bana do'],
    'launch-planner': ['how do I launch my app', 'plan the launch of my bakery', 'get my first 100 customers', 'app launch karne ka plan banao'],
    'weekly-review': ['let\'s do my weekly review', 'let\'s look back at the week'],
    'first-hires': ['should I hire a developer', 'mujhe ek employee chahiye', 'write a job post for a shop assistant', 'kya mujhe kisi ko hire karna chahiye'],
    'competitor-research': ['who are my competitors', 'find out what my competitors charge', 'compare my shop with the competition', 'who else sells tiffin in Pune', 'market research for a cafe in Jaipur'],
    'recording-to-reel': ['make a 25 second reel from this recording', 'edit that for Instagram', 'turn my recording into a short', 'meri recording se reel bana do', 'make a reel out of my rocket video'],
    'video-from-nothing': ['make a 15 second intro with my name', 'a video from these pictures with music', 'intro banao mere naam ka', 'make an animated title for my channel', 'mere photos ka video banao', 'make a slideshow of my trip'],
  };
  for (const [name, l] of Object.entries(want)) for (const s of l) { const m = p.named(s)?.guide?.name ?? p.match(s)[0]?.name; if (m !== name) wrong.push(`${s}: ${m ?? 'nothing'} and not ${name}`); }
  for (const s of ['design a logo for my shop', 'open notepad', 'hi jarvis', 'good morning, how are you', 'what\'s the weather in Pune', 'volume up', 'close chrome', 'remind me to buy milk at 6', 'send the invoice to Asha', 'play some music', 'kya haal hai', 'what is the price of gold today', 'what time is it', 'open my website folder', 'show me my mails', 'thanks, that was great', 'read the code Ravi sent me', 'plan my trip to Goa', 'test the microphone', 'what does this error mean', 'check my mail', 'book a table for friday', 'design ka meaning kya hai', 'laptop band karo', 'take a screenshot', 'find my report about security', 'set the price in the excel sheet', 'type hello in notepad', 'search for poster frames on amazon', 'close the design file', 'who hired you', 'is it safe to update windows', 'turn off bluetooth', 'add milk to my shopping list', 'launch spotify', 'launch my browser', 'ship it to my home address', 'deploy', 'my laptop is slow', 'scan this document', 'what is phishing', 'update my calendar', 'write to my customers that we are closed', 'call my first customer', 'open vs code', 'type a message to Mom', 'what is my battery level', 'set an alarm for 7', 'gaana chalao', 'youtube kholo', 'who won the match', 'read my last mail', 'reply to Ravi that I am late', 'how are you today', 'tell me a joke', 'make the text bigger', 'switch to dark mode', 'open the test folder', 'move the poster to the desktop', 'what\'s on my calendar tomorrow', 'is it going to rain', 'convert 100 dollars to rupees', 'close all windows', 'pay the electricity bill', 'check the price of an iphone', 'what is a database', 'open my design folder', 'review the restaurant on google maps', 'screen ki brightness kam karo', 'download my invoice', 'call the bank', 'find a hotel in Goa', 'next song', 'plan my week', 'open settings', 'is it a good movie', 'talk to my mom', 'message my customers happy new year', 'is the shop open now', 'my computer needs charging', 'compare iphone and samsung', 'what should I eat today', 'is my bus on time', 'open the site of the railway', 'translate this page', 'call customer care', 'open my computer settings', 'email bhejo Ravi ko', 'shut down the pc', 'computer band karo', 'site map kholo', 'chai kaise banao', 'homepage of BBC kholo', 'page 5 of the pdf', 'what is a good poster', 'my week is full']) { if (p.hint(s)) wrong.push(`${s}: ${p.match(s)[0]?.name ?? 'named'} and not nothing`); if (skillWish(s)) wrong.push(`${s}: taken for an order about skills`); }
  assert.deepEqual(wrong, []); assert.equal(p.match('My website https://shop.example/de/cart?step=2&lang=en is slow')[0]?.name, 'speed-check', 'an address in the middle'); assert.equal(Object.keys(want).length, p.count, 'every guide has a sentence here');
});

test('the right one is found, and nothing for quick questions', () => {
  const p = packs(), first = (t: string) => p.match(t)[0]?.name;
  for (const [say, name] of [['Can you review my python code?', 'code-review'], ['bhai mera code dekh lo', 'code-review'], ['look for bugs, find the bugs in Documents/shop', 'code-review'], ['make me a landing page for my bakery', 'design-craft'], ['mere dukaan ke liye ek website banao', 'design-craft'], ['is my app safe to put online?', 'insecure-defaults'], ['are there passwords in my code? I think there is a hardcoded password', 'insecure-defaults'], ['I have an idea for an app', 'idea-check'], ['mera business ka idea kaisa hai', 'idea-check']] as const) assert.equal(first(say), name, say);
  for (const quick of ['what is the weather', 'open chrome', 'remind me to call the designer at 5', 'what is the price of bitcoin', 'send the code to Ravi', 'play some music', 'good idea, thanks', 'open the website of the bank', 'what is 12 plus 30', 'save this as a note', 'who is the founder of Tesla', 'turn on the security camera', 'wifi ka password kya hai']) assert.equal(p.hint(quick), '', quick);
  assert.match(p.hint('use the code review skill on this folder'), /"code-review": load it/); assert.match(p.hint('use the security skills on my project'), /named the Security skills/); p.set('code-review', false); assert.match(p.hint('use the code review skill on this folder'), /switched off/); assert.equal(first('review my code'), undefined);
  assert.ok(p.hint('website '.repeat(5000)).length < 2000); const t = performance.now(); for (let i = 0; i < 200; i++) p.hint('please have a look at the report from yesterday and tell me what is in it, then write to Anna'); assert.ok(performance.now() - t < 1000, 'quick enough for every message');
});

test('sentences about the skills', () => {
  const set = (t: string) => { const w = skillWish(t); return w?.do === 'set' ? `${w.on ? 'on' : 'off'} ${w.what}` : w ? `list ${w.pack ?? ''}`.trim() : undefined; };
  for (const [say, want] of [['Turn on the security skills', 'on security'], ['Jarvis, switch off the code review skill please', 'off code review'], ['turn the designer skills off', 'off designer'], ['disable all skills', 'off '], ['turn off all the skills', 'off '], ['turn on skill idea check', 'on idea check'], ['security skills band karo', 'off security'], ['designer skills chalu kar do', 'on designer'], ['which skills do you have?', 'list'], ['What skills do you have', 'list'], ['show me your skills', 'list'], ['which security skills do you have', 'list security'], ['tumhare paas kaun kaun si skills hai', 'list'], ['skills dikhao', 'list']] as const) assert.equal(set(say), want.trim() === want ? want : `${want.trim()} `, say);
  for (const no of ['what skills do I need to become a designer', 'turn off the lights', 'use the code review skill on this folder', 'write a skill that converts miles', 'turn off the battery pack', 'open the security settings', 'teach me coding skills', 'improve my communication skills', 'turn on the guide lights']) assert.equal(new Packs(db()).heard(no), undefined, no);
  const p = packs(), on = (id: string) => p.view().find((x) => x.id === id)!; assert.match(p.heard('which skills do you have')!.say, /Developer: .*Code review[\s\S]*Designer: .*Design craft/);
  assert.deepEqual(p.heard('turn off the cyber security skills'), { ok: true, say: 'Security skills: off.' }); assert.equal(on('security').on, false); assert.ok(on('security').skills.every((s) => !s.on)); assert.deepEqual(p.groups().map((g) => g.id), ['developer', 'designer', 'founder', 'creator']); assert.throws(() => p.open('security'), /switched off/); assert.throws(() => p.open('insecure-defaults'), /switched off/);
  assert.equal(p.heard('turn on the insecure defaults skill')!.ok, true); assert.equal(on('security').on, true); assert.deepEqual(on('security').skills.filter((s) => s.on).map((s) => s.name), ['insecure-defaults'], 'only that one');
  assert.match(p.heard('switch off the designer and founder skills')!.say, /Designer skills and Founder skills: off/); assert.equal(p.heard('turn on the cooking skills')!.ok, false); assert.equal(p.heard('turn on all skills')!.ok, true); assert.ok(p.view().every((x) => x.on && x.skills.every((s) => s.on)));
});

test('in the app: loaded only when needed, one part at a time; the owner\'s own skill wins; agents get text and no more rights', async () => {
  const page = await pairedPage(app), run = app.ctx.runs.create({ origin: 'owner', ownerText: 'x' }), use = async (input: object) => { const r = await run.exec({ callId: crypto.randomUUID(), name: 'use_skill', input }); return { ok: r.ok, text: r.content.map((b) => (b.type === 'text' ? b.text : '')).join('') }; };
  const list = await use({ name: 'designer' }); assert.match(list.text, /- design-craft: /); const g = await use({ name: 'design-craft' }); assert.ok(g.ok && g.text.length < 16_000, String(g.text.length)); assert.match(g.text, /One world, not a stack of effects/); assert.match(g.text, /- concepts: /); assert.ok(!g.text.includes('Barley Run'), 'a part is not in the main text');
  const part = await use({ name: 'design-craft', part: 'references/concepts.md' }); assert.ok(part.ok); assert.match(part.text, /Barley Run/); assert.match((await use({ name: 'design-craft', part: 'nope' })).text, /has no part "nope"/); assert.equal(run.labels.urls.length, 0); assert.equal(run.labels.untrusted, false);
  const view = (await page.api<SkillPack[]>('GET', '/api/skill-packs')).body; assert.equal(view.length, 5); const cr = view[0]!.skills.find((s) => s.name === 'code-review')!; assert.ok(cr.on && cr.sources[0]!.url && cr.licence); assert.ok(!('body' in cr)); assert.match((await page.api<{ body: string }>('GET', '/api/skill-packs/code-review')).body.body, /# Code review/);
  assert.equal((await page.api('PATCH', '/api/skill-packs/code-review', { on: false })).status, 200); assert.equal((await use({ name: 'code-review' })).ok, false); assert.equal((await page.api('PATCH', '/api/skill-packs/nothing', { on: false })).status, 404); await page.api('PATCH', '/api/skill-packs/developer', { on: true }); assert.equal((await use({ name: 'code-review' })).ok, true);
  const s = app.ctx.services.get('skills') as Skills; assert.match(s.guide('build a website for my shop', 'build'), /One world/); assert.equal(s.guide('build a website for my shop', 'missions'), '', 'not a kind it is meant for'); assert.equal(s.guide('rename my photos', 'build'), '');
  const mine = await s.propose({ name: 'code-review', kind: 'guide', description: 'My own way to review code.', body: 'Only look at the tests.' }, { source: 'owner', untrusted: false, signal: AbortSignal.timeout(5000) }); assert.match((await use({ name: 'code-review' })).text, /Code review\. A way/, 'a draft of the owner changes nothing yet'); s.activate('code-review', mine.skill.sha, 'test');
  assert.equal((await use({ name: 'code-review' })).text, 'Only look at the tests.'); assert.ok(!s.hint('review my code').includes('code-review')); assert.equal((await page.api<SkillPack[]>('GET', '/api/skill-packs')).body[0]!.skills.find((x) => x.name === 'code-review')!.own, true); run.finish('done');
  // The quick lane answers what is about skills, and leaves a named skill to the thinking part.
  const say = async (text: string): Promise<{ handled: boolean; say?: string }> => app.ctx.services.get('fastlane').tryHandle({ text, conversationId: 'c1', source: 'typed', signal: AbortSignal.timeout(5000) }); assert.match((await say('turn off the founder skills')).say ?? '', /Founder skills: off/); assert.match((await say('which skills do you have')).say ?? '', /Founder is off/); assert.equal((await say('use the design craft skill on this folder')).handled, false); assert.match((await say('turn on the founder skills')).say ?? '', /on\./);
  assert.equal((await app.ctx.services.get('protocols').tryHandle({ text: 'turn off the founder and designer skills', conversationId: 'c1', source: 'typed', signal: AbortSignal.timeout(5000) })).handled, false, 'protocols leave it alone');
});

test('what it costs: characters that go to the model', async () => {
  const { instructions } = await import('../../server/brain/persona.ts'), p = packs(), said = readPacks().guides.map((g) => p.hint(g.example).length), whole = (groups?: { id: string; about: string }[]) => instructions({ mode: 'calm', settings: app.ctx.settings.get(), groups }).length;
  const fixed = whole(p.groups()) - whole(); console.log(`ready-made skills: ${fixed} characters in the fixed instructions, up to ${Math.max(...said)} next to a message that fits, 0 otherwise`); assert.ok(fixed < 800, String(fixed)); assert.ok(Math.max(...said) < 1100, String(Math.max(...said)));
  // Many more guides must not make a message dearer: each saying of one real guide, forty times.
  const dir = path.join(tempDir(), 'packs'); fs.cpSync(PACKS_DIR, dir, { recursive: true }); const src = fs.readFileSync(path.join(dir, 'developer', 'code-review.md'), 'utf8'); for (let i = 0; i < 40; i++) { const l = String.fromCharCode(97 + (i % 26)) + (i > 25 ? 'b' : 'a'); fs.writeFileSync(path.join(dir, 'developer', `copy-${l}.md`), src.replace('name: code-review', `name: copy-${l}`).replace('title: Code review', `title: Copy ${l}`)); }
  const many = new Packs(db(), { dir }); assert.equal(many.view()[0]!.skills.length, p.view()[0]!.skills.length + 40); assert.ok(many.hint('review my code').length < 1100); assert.equal(JSON.stringify(many.groups()).length, JSON.stringify(p.groups()).length);
});

test('a page for the workshop is planned with the design guide, a plain change is not', async () => {
  const { FakeModel } = await import('../fake-model/server.ts'), { parts, wireBrain, until } = await import('../swarm/kit.ts'), kit = [(await import('../../server/skills/module.ts')).default, (await import('../../server/swarm/module.ts')).default, (await import('../../server/workshop/module.ts')).default];
  const fake = await new FakeModel().start(), seen: string[] = []; fake.script((r) => { seen.push(JSON.stringify(r.body)); return { chunks: ['no'] }; }); const a = await testApp([parts({ pages: [], saved: [], slowPageMs: 0 }, () => wireBrain(() => fake.url)), ...kit]), page = await pairedPage(a);
  try {
    const plan = async (words: string): Promise<string> => { await page.api('POST', '/api/workshop', { words }); const at = (): string | undefined => seen.find((x) => x.includes('You plan small') && x.includes(words)); await until(() => !!at()); return at()!; };
    const plain = await plan('Build me a page that counts'), shop = await plan('Build a website for my shop'); assert.ok(!plain.includes('One world')); assert.match(shop, /One world, not a stack/); assert.ok(shop.length - plain.length < 16_000, String(shop.length - plain.length));
  } finally { await a.close(); await fake.stop(); }
});

test('simple orders stay instant with all skills in place: no model, no guide', async () => {
  const d = new FakeDesk(); let c0!: ModuleContext, asked = 0; const brain = { warm() {}, async *stream() { asked++; yield { type: 'end', reason: 'done' }; } };
  const a = await testApp([screenModule({ hands: (c) => { c0 = c; return d; } }), defineModule({ id: 'fakes', register(c) { c.services.provide('brain', brain as never); c.services.provide('memory', { recall: () => [] } as never); } }), skillsPart, fastlane]);
  try {
    const c = controlOf(c0.services)!; await c.start(); await c.desktop.apps(); const fast = c0.services.get('fastlane'), say = (text: string) => fast.tryHandle({ text, conversationId: 'c1', source: 'typed', signal: new AbortController().signal }); c0.db.prepare("insert into conversations(id,title,created,updated) values('c1','t',0,0)").run();
    for (const t of ['open notepad', 'open calculator', 'set volume to 30 percent', 'scroll down']) { const r = await say(t); assert.ok(r.handled && r.ok && r.lane === 'instant', t); } assert.equal(asked, 0); assert.equal(d.volume, 30); assert.ok(d.opened.length >= 2);
    const s = c0.services.get('skills') as Skills, t = performance.now(); for (let i = 0; i < 100; i++) { s.heard('open notepad'); s.near('open notepad'); s.hint('open notepad'); } assert.ok((performance.now() - t) / 100 < 5, 'the look for a guide takes under 5 ms');
  } finally { await a.close(); }
});

test('words inside files are also found in Vue, Svelte, Terraform and Docker files, or a check would silently miss them', async () => {
  const dir = path.join(tempDir(), 'shop'); fs.mkdirSync(dir); for (const f of ['Login.vue', 'Cart.svelte', 'main.tf', 'Dockerfile']) fs.writeFileSync(path.join(dir, f), 'x v-html y'); fs.writeFileSync(path.join(dir, 'pic.bin'), 'v-html');
  app.core.settings.ownerPatch({ files: { folders: [dir] } }); const run = app.ctx.runs.create({ origin: 'owner' }); const r = await run.exec({ callId: 'f1', name: 'find_files', input: { folder: dir, containing: 'v-html' } }), t = JSON.stringify(r.content); for (const f of ['Login.vue', 'Cart.svelte', 'main.tf', 'Dockerfile']) assert.ok(t.includes(f), `${f}: ${t}`); assert.ok(!t.includes('pic.bin'));
});
