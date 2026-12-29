/** Faults of the nine-order chain on the laptop, 28 Dec 2026: the first page of Office, a new letter, and a "can't" that was called done. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Look } from '../../shared/index.ts';
import { firstPage, takePaper } from '../../server/fastlane/office.ts';
import { Replan, type Step } from '../../server/screen/types.ts';

type C = Look['controls'][number];
const c = (role: string, name: string, automationId?: string): C => ({ ref: name, role, name, ...(automationId ? { automationId } : {}) });
const look = (title: string, controls: C[], app = 'EXCEL.EXE'): Look => ({ epoch: 1, at: 0, lane: 'desktop', app, title, controls });
const HOME = c('tab', 'Home', 'msotcidPlaceHome'), TILE = c('item', 'Blank workbook'), SHEET = [c('tab', 'Home', 'TabHome'), c('edit', 'Name Box', 'NameBox')], sg = new AbortController().signal;
/** Office that shows `now`, and `next` after a step it knows. */
const office = (now: Look, next: (s: Step) => Look | undefined) => { const did: Step[] = []; return { did, d: { look: () => Promise.resolve(now), act: (s: Step) => { did.push(s); now = next(s) ?? now; return Promise.resolve(); }, signal: sg } }; };

test('the first page is known by what is on it, not by the title, and only in Office', () => {
  assert.ok(firstPage(look('Excel', [HOME, TILE]))); assert.ok(firstPage(look('Book1 - Excel', [HOME])), 'the real Excel says Book1 while the page still lies on top');
  assert.ok(!firstPage(look('Book1 - Excel', SHEET))); assert.ok(!firstPage(look('Excel', [HOME], 'msedge.exe')));
});
test('an empty paper is taken by its tile, once', async () => {
  const o = office(look('Excel', [HOME, TILE]), () => look('Book1 - Excel', SHEET)); await takePaper(o.d); assert.deepEqual(o.did, [{ do: 'press', at: { ref: 'Blank workbook' } }]);
});
test('in another language, and with a paper open below: Esc, never a tile', async () => {
  let o = office(look('Excel', [HOME, c('item', 'Leere Arbeitsmappe')]), () => look('Mappe1 - Excel', SHEET)); await takePaper(o.d); assert.deepEqual(o.did, [{ do: 'keys', chord: 'esc' }]);
  o = office(look('My taxes - Excel', [HOME, TILE]), () => look('My taxes - Excel', SHEET)); await takePaper(o.d); assert.deepEqual(o.did, [{ do: 'keys', chord: 'esc' }], 'the owner\'s own file is gone back to, no new one is made');
});
test('the page draws itself anew while the tile is pressed: it looks again and presses once more', async () => {
  const o = office(look('Excel', [HOME, TILE]), () => look('Book1 - Excel', SHEET)); let gone = 2; const act = o.d.act; await takePaper({ ...o.d, act: async (s) => { if (gone-- > 0) throw new Replan('That is no longer on the screen.'); return act(s); } }); assert.equal(o.did.length, 1);
});
test('a cold Excel swallows every press on its tile: Esc brings the sheet', async () => {
  for (const says of [true, false]) { const o = office(look('Excel', [HOME, TILE]), (s) => (s.do === 'keys' ? look('Book1 - Excel', SHEET) : undefined)); const act = o.d.act; await takePaper({ ...o.d, act: async (s) => { await act(s); if (says && s.do === 'press') throw new Replan('The screen did not change.'); } }); assert.deepEqual(o.did.map((s) => s.do), ['press', 'keys']); }
});
test('with a sheet on show nothing is pressed at all', async () => { const o = office(look('Book1 - Excel', SHEET), () => undefined); await takePaper(o.d); assert.deepEqual(o.did, []); });
test('Excel that goes on telling of its first page gets one more Esc', async () => {
  const o = office(look('Excel', [HOME, TILE]), (s) => look('Book1 - Excel', s.do === 'press' ? [HOME] : SHEET)); await takePaper(o.d); assert.deepEqual(o.did.map((s) => s.do), ['press', 'keys']);
});
