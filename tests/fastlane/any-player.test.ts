/** Videos on other sites than YouTube: the buttons of the page itself, never a letter, and nothing that only looks like a player's button. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Control, Look } from '../../shared/index.ts';
import { bars, barOf } from '../../server/fastlane/any-player.ts';
import { PageHand, type Reach } from '../../server/fastlane/page-hand.ts';
import { player, playButton } from '../../server/fastlane/player.ts';
import { pageWords } from '../../server/fastlane/page-words.ts';
import { review } from '../../server/screen/review.ts';
import type { By, Step } from '../../server/screen/types.ts';

const c = (ref: string, role: string, name: string, b: [number, number, number, number], value?: string): Control => ({ ref, role, name, box: b, ...(value ? { value } : {}) });
const LIST = 'https://clips.example/search?q=bunny', CLIP = 'https://clips.example/w/bunny1';
function site(o: { asks?: boolean; stuck?: boolean; /** the videos begin so many screens further down */ low?: number } = {}) {
  const s = { down: 0, url: LIST, plays: false, full: false, muted: false }, steps: string[] = [], signal = new AbortController().signal;
  const look = (): Look => ({ epoch: 1, at: 0, lane: 'desktop', app: 'chrome.exe', title: s.url === LIST ? 'bunny - Clips' : 'Big Bunny - Clips', url: s.url, controls: [c('doc', 'document', 'Clips', [0, 90, 1600, 760], s.url),
    ...(s.url === LIST ? s.down < (o.low ?? 0) ? [c('t', 'text', 'Welcome', [40, 200, 300, 30])] : [c('l1', 'link', 'Big Bunny', [40, 200, 280, 160], CLIP), c('l2', 'link', 'Small Bunny', [40, 400, 280, 160], 'https://clips.example/w/bunny2')]
      : [c('p', 'button', s.plays ? 'Pause' : 'Play Video', [40, 700, 40, 40]), c('m', 'button', s.muted ? 'Unmute' : 'Mute', [90, 700, 40, 40]), c('f', 'button', s.full ? 'Exit Fullscreen' : 'Fullscreen', [1200, 700, 40, 40]), c('x', 'button', 'Subscribe', [1300, 760, 90, 30])])] });
  const step = async (a: Step): Promise<void> => { if (a.do === 'scroll') { steps.push('scroll'); s.down++; return; } if (a.do === 'keys') { steps.push(`key ${a.chord}`); if (a.chord === 'esc') s.full = false; return; } if (a.do !== 'press' || !('ref' in a.at)) throw new Error(`not expected: ${a.do}`); steps.push(`press ${a.at.ref}`); if (o.stuck) return; const r = a.at.ref; if (r === 'l1') { s.url = CLIP; s.plays = !o.asks; } else if (r === 'p') s.plays = !s.plays; else if (r === 'f') s.full = true; else if (r === 'm') s.muted = !s.muted; };
  const control = { look: async () => look(), clear: async () => undefined, desktop: { windows: async () => ({ windows: [], front: 0 }) } } as never, d = { control, signal, step, tool: async () => ({ ok: false, text: 'none' }) };
  const reach: Reach = { look: async () => look(), step, write: async () => undefined, mark() {}, signal }, hand = new PageHand();
  const say = async (text: string): Promise<string | undefined> => { const a = await hand.wish({ text, conversationId: 'c', source: 'voice', signal }, async () => look(), false); assert.ok(a, `nobody took "${text}"`); return hand.run(a, reach, 'c'); };
  return { s, steps, d, say, look };
}
test('"play the first video" on any site opens it and says that it plays only when it does; a page that waits gets its own Play pressed, once', async () => {
  const a = site(); assert.match((await a.say('Play the first video.'))!, /^Playing "Big Bunny"/); assert.deepEqual(a.steps, ['press l1']);
  const b = site({ asks: true }); assert.match((await b.say('pehla video chalao'))!, /^Playing/); assert.deepEqual(b.steps, ['press l1', 'press p']); assert.equal(b.s.plays, true);
  assert.deepEqual(pageWords('play the second one'), { do: 'page', act: 'play', what: { nth: 2, kind: 'picture' } }); assert.equal(pageWords('play some music'), undefined);
});
test('the first video stands further down: the page is scrolled until it shows; a page without one says so', async () => {
  const a = site({ low: 2 }); assert.match((await a.say('play the first video'))!, /^Playing "Big Bunny"/); assert.deepEqual(a.steps, ['scroll', 'scroll', 'press l1']);
  const b = site({ low: 99 }); await assert.rejects(b.say('play the first video'), /do not see/); assert.ok(b.steps.length <= 5 && b.steps.every((x) => x === 'scroll'));
});
test('full screen, sound, pause and play by the buttons of the page; what stands already is not switched', async () => {
  const a = site(); a.s.url = CLIP; a.s.plays = true; const go = (what: 'full' | 'window' | 'mute' | 'unmute') => player(a.d, { do: 'player', what });
  assert.match(await go('full'), /in full screen/); assert.match(await go('full'), /already/); assert.match(await go('window'), /Left/); assert.match(await go('mute'), /Muted/); assert.match(await go('mute'), /already/); assert.match(await go('unmute'), /sound again/); assert.deepEqual(a.steps, ['press f', 'key esc', 'press m', 'press m']);
  a.steps.length = 0; assert.equal(await playButton(a.d, 'pause'), true); assert.equal(a.s.plays, false); assert.equal(await playButton(a.d, 'pause'), true, 'it stands already'); assert.equal(await playButton(a.d, 'play'), true); assert.deepEqual(a.steps, ['press p', 'press p']);
  await assert.rejects(player(a.d, { do: 'player', what: 'ahead' }), /only in a YouTube video/); const z = site({ stuck: true }); z.s.url = CLIP; await assert.rejects(player(z.d, { do: 'player', what: 'full' }), /did not go to full screen/); await assert.rejects(playButton(z.d, 'play'), /nothing changed/);
  const no = site(); assert.equal(await playButton(no.d, 'pause'), false, 'a list has no player');
});
test('a play button alone is no player, and two players are not guessed at', () => {
  const l = (...b: Control[]): Look => ({ ...site().look(), url: 'https://x.example/', controls: [c('doc', 'document', 'x', [0, 90, 1600, 760], 'https://x.example/'), ...b] });
  assert.equal(barOf(l(c('a', 'button', 'Play', [10, 100, 40, 40]))), undefined); assert.equal(barOf(l(c('a', 'button', 'Play now for $5', [10, 100, 40, 40]), c('b', 'button', 'Mute', [60, 100, 40, 40]))), undefined); assert.equal(barOf(l(c('a', 'button', 'Play', [10, 100, 40, 40]), c('b', 'button', 'Mute', [60, 600, 40, 40]))), undefined, 'far apart');
  const two = l(c('a', 'button', 'Play', [10, 100, 40, 40]), c('b', 'button', 'Mute', [60, 100, 40, 40]), c('d', 'button', 'Play', [10, 500, 40, 40]), c('e', 'button', 'Mute', [60, 500, 40, 40])); assert.equal(bars(two).length, 2); assert.equal(barOf(two), undefined);
});
test('review: these names pass without a question only for the owner\'s own sentence about exactly that', () => {
  const level = (name: string, words: string, by: By = 'owner', more: object = {}): string => review({ do: 'press', at: { ref: 'd1' }, is: { name } }, { lane: 'desktop', app: 'chrome.exe', title: 'x', role: 'button', name, labels: [name], url: CLIP, editable: false, secret: false, ...more } as never, { ownerText: words, by, ownPort: 1 }).level;
  for (const [n, w] of [['Play Video', 'play the first video'], ['Exit Fullscreen', 'exit full screen'], ['Non-Fullscreen', 'exit full screen'], ['Pause Video', 'pause the video'], ['Enter fullscreen', 'make it full screen']]) assert.equal(level(n!, w!), 'go', n);
  for (const by of ['model', 'macro', 'protocol'] as By[]) assert.notEqual(level('Play Video', 'play the first video', by), 'go', by);
  assert.notEqual(level('Play Video', 'open the settings'), 'go'); assert.notEqual(level('Play Video', 'do not play the video'), 'go'); assert.notEqual(level('Play now for $5', 'play the first video'), 'go'); assert.notEqual(level('Play Video', 'play the first video', 'owner', { labels: ['Play Video', 'Buy for $5'] }), 'go'); assert.notEqual(level('Play Video', 'play the first video', 'owner', { submits: true }), 'go'); assert.notEqual(level('Exit Fullscreen', 'exit full screen', 'owner', { url: 'http://clips.example/' }), 'go');
});
