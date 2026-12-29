/** Which model answers: quick for everyday things, the strong one for things that are made, the best one for 3D. */
import assert from 'node:assert/strict'; import test from 'node:test';
import { jobOf, type Job, wholeWork } from '../../server/brain/which.ts';
import { guessModels } from '../../server/providers/service.ts';

const CASES: [string, Job, Job?][] = [
  ['what is the weather tomorrow', 'quick'], ['open Blender', 'quick'], ['what is Blender?', 'quick'], ['how do I make a slide in PowerPoint', 'quick'], ['remind me at 5', 'quick'], ['send Sam a message', 'quick'], ['close paint', 'quick'], ['thanks', 'quick'], ['tell me a joke', 'quick'],
  ['Make a beautiful PowerPoint presentation for me about castles', 'chat'], ['ek ppt banao pollution par', 'chat'], ['Open Paint and paint a picture for me by hand with the mouse, so that I can watch it: a sunset over the sea with a big sun, mountains, a house, two trees, a boat and birds, everything in fitting colours', 'build'], ['Open the camera and draw me in Paint. I am sitting on my chair.', 'build'], ['build me a website for my bakery', 'build'], ['make a snake game', 'build'], ['make a presentation about my app', 'chat'], ['what is a landing page', 'quick'], ['write me a poem about rain', 'chat'], ['compare these two laptops', 'chat'],
  ['In Blender, build me a medieval castle on an island and render it', 'build'], ['make a 3d model of a car', 'build'], ['blender me ek ghar banao', 'build'],
  ['go on and finish it by yourself', 'build', 'build'], ['make the towers higher', 'build', 'build'], ['yes', 'chat', 'chat'], ['what time is it', 'quick', 'build'], ['go on', 'quick'], ['now make a PowerPoint about it', 'chat', 'build'], ['add a chart', 'chat', 'chat'],
];
for (const [text, want, before] of CASES) test(`"${text.slice(0, 60)}"${before ? ` after ${before}` : ''} goes to ${want}`, () => assert.equal(jobOf(text, before), want));

test('the models of the ChatGPT plan are found by their names, the newest first', () => {
  const list = ['gpt-6.3-astra', 'gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-6.1-terra', 'gpt-6.1-sol', 'gpt-6-luna', 'gpt-5.6-luna'].map((id) => ({ id, label: id }));
  assert.deepEqual(guessModels(list), { smart: 'gpt-6.2-sol', fast: 'gpt-6-luna', quick: 'gpt-6.1-terra', build: 'gpt-6.3-astra' });
});
test('another provider has no quick or 3D model of its own, so the ones it has are used', () => assert.deepEqual(guessModels([{ id: 'big-large', label: '' }, { id: 'tiny-mini', label: '' }]), { smart: 'big-large', fast: 'tiny-mini' }));
test('a whole presentation, paper or scene is not for the fast planner; single orders are', () => {
  for (const s of ['Make me a presentation in PowerPoint about the attention architecture of LLMs, the paper Attention Is All You Need. Save it as attention.', 'create a ppt on climate change', 'write a report about solar power in Word', 'Build a medieval harbour town at dusk in Blender', 'ek presentation banao AI ke baare me', 'jarvis, prepare a slideshow for my sister\'s wedding', 'Open Paint and draw a painting of the Mona Lisa.', 'draw the mona lisa in paint', 'open paint and draw a spaceship', 'paint a landscape with mountains']) assert.equal(wholeWork(s), true, s);
  for (const s of ['open PowerPoint', 'open Paint', 'open Paint and Word', 'open the last picture', 'paint it red', 'make a new slide called Costs', 'open my presentation about rent', 'play the song Jadugarni on YouTube', 'make the title red', 'open Blender', 'find the report on solar power', 'create a new folder named Tax 2026 on the desktop']) assert.equal(wholeWork(s), false, s);
});
