import assert from 'node:assert/strict';
import test from 'node:test';
import { alike, namesIn, openLike, saveLike } from '../../server/fastlane/sounds.ts';

const at = (name: string, dir = true): { names: string[]; path: string } => ({ names: [name], path: `C:\\Users\\Sam\\Documents\\${name}${dir ? '\\' : '.docx'}` });
test('a folder that was heard a little wrong is found by its sound, and only when exactly one fits', () => {
  assert.equal(openLike('Open the goer folder', [at('Goa'), at('Work')]), 'Open the Goa folder'); assert.equal(openLike('Hey Jarvis, open the go a folder.', [at('Goa')]), 'Hey Jarvis, open the Goa folder.'); assert.equal(openLike('goer folder kholo', [at('Goa')]), 'Goa folder kholo');
  assert.equal(openLike('open the goer folder', [at('Goa'), at('Goar')]), undefined, 'two sound like it'); assert.equal(openLike('open the goer folder', [at('Goer'), at('Goa')]), undefined, 'it is there as heard'); assert.equal(openLike('open the goer folder', [at('Goa', false)]), undefined, 'a file is no folder');
  for (const s of ['open the good folder', 'open the go folder', 'open the gas folder', 'open the Goa trip folder', 'delete the goer folder', 'open goer', 'send the goer file to Ravi']) assert.equal(openLike(s, [at('Goa')]), undefined, s);
});
test('a new name takes the spelling of a name the owner said before, or of the document in front', () => {
  const said = namesIn('write the title Our trip to Goa'); assert.deepEqual(said, ['Our', 'Goa']); assert.equal(saveLike('go a trip', [], said), 'Goa trip'); assert.equal(saveLike('goer trip', [], said), 'Goa trip'); assert.equal(saveLike('Goa trip', [], said), 'Goa trip'); assert.equal(saveLike('trip to go a', [], said), 'trip to Goa');
  assert.equal(saveLike('go a trip', ['Goa trip'], []), 'Goa trip'); assert.equal(saveLike('summer plan', ['Goa trip'], said), 'summer plan'); assert.equal(saveLike('go trip', [], said), 'go trip'); assert.equal(saveLike('go a trip', [], []), 'go a trip', 'nobody said it: as heard'); assert.equal(saveLike('go a trip', [], ['Goa', 'Goar']), 'go a trip', 'two: no guess');
});
test('ordinary words with a capital at the beginning are no names, and common words do not turn into each other', () => {
  assert.deepEqual(namesIn('Open Excel. Make a table'), ['Excel']); for (const [a, b] of [['house', 'horse'], ['boat', 'bat'], ['beach', 'batch'], ['plan', 'plane'], ['costs', 'coasts'], ['June', 'Jane']] as const) assert.equal(alike(a, [b]), undefined, `${a} ${b}`);
});
