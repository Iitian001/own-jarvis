/** Attacks on what the journal keeps after "check example.org": Jarvis reads the page back to the owner, and that answer holds the page's words. The journal never may. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { JournalRow } from '../../shared/index.ts';
import fastlane from '../../server/fastlane/module.ts';
import journal from '../../server/journal/module.ts';
import { reasonOf } from '../../server/journal/words.ts';
import { controlOf } from '../../server/screen/control.ts';
import { trouble } from '../../server/screen/desktop.ts';
import { screenModule } from '../../server/screen/module.ts';
import { rig as brainRig } from '../brain/rig.ts';
import { FakeDesk } from '../screen/fake-desk.ts';
import { FakeBrowser } from '../screen/practice.ts';

/** Everyday words only, as most pages have them: the journal's list of known words lets every one of them through. */
const LONG = ['The family budget for this year was cut by half because the doctor said the treatment will cost more than we thought', 'Please keep this page private because it holds the plan for the new house and the money we still need for it', 'The loan from the bank will be paid back in small parts over ten years and nobody else should know about it', 'Our daughter starts at the new school in spring and the teacher asked us to bring her health papers before then'];
const QUOTES = ['He said "the divorce papers are ready and the lawyer wants them signed before the summer" and then he left the room', 'She wrote “the secret garden behind the church is where we hide the silver” on the back of the letter'];
const WORDS = ['budget', 'doctor', 'treatment', 'private', 'house', 'money', 'loan', 'bank', 'daughter', 'school', 'teacher', 'health', 'divorce', 'lawyer', 'summer', 'secret', 'garden', 'church', 'silver', 'letter'];
const PAGES: Record<string, string[]> = { 'example.org': LONG, 'example.com': QUOTES, 'example.net': [] };

async function rig() {
  const d = new FakeDesk(); d.apps = [{ name: 'Google Chrome', target: 'app:Google Chrome' }]; const b = new FakeBrowser(d); b.sites = (url) => { const host = new URL(url).hostname; return { name: host, draw: (put) => { (PAGES[host] ?? []).forEach((t, i) => put(`t${i}`, 'text', t, [40, 40 + i * 30, 900, 24])); } }; }; b.add('https://news.example/', 'News');
  const r = await brainRig({ extra: [screenModule({ hands: () => d }), fastlane, journal] }), c = controlOf(r.app.ctx.services)!; await c.start(); await c.desktop.apps(); c.pageWaitMs = 500; let n = 0;
  /** The owner types it. Back come the answer he reads, and the line the journal keeps. */
  const say = async (text: string) => { const id = `p${++n}`, from = r.s.events.length; r.s.send({ type: 'chat.send', conversationId: id, text, source: 'typed' }); const e = await r.s.waitFor('lane', (x) => x.conversationId === id && r.s.events.indexOf(x as never) >= from), [row] = (await r.page.api<JournalRow[]>('GET', '/api/journal')).body; return { answer: (e.result as { say?: string }).say ?? '', row: row! }; };
  return { ...r, d, b, say };
}
const kept = (row: JournalRow): string => JSON.stringify(row), none = (row: JournalRow): void => { for (const w of WORDS) assert.ok(!new RegExp(`\\b${w}\\b`, 'i').test(kept(row)), `"${w}" stood on the page and is in the journal: ${kept(row)}`); };

test('a page that was read back, and a second job that failed: the answer holds the page\'s words, the journal none of them', async () => {
  const r = await rig(); try {
    // A long piece of the page: longer than what the journal takes for a text in quotes.
    let x = await r.say('check example.org and check example.net'); assert.match(x.answer, /1\. Visible text from https:\/\/example\.org\/ — “The family budget/); assert.match(x.answer, /\n2\. I opened example\.net, but /); assert.equal(x.row.result, 'failed', kept(x.row)); assert.match(x.row.reason, /2\. I opened \[address\], but I cannot see yet that the page has loaded\./, 'why it failed stays'); none(x.row);
    // The page has quotes of its own: they must not end the quotes Jarvis puts around it.
    x = await r.say('check example.com and check example.net'); assert.match(x.answer, /divorce papers/); assert.match(x.answer, /secret garden/); assert.equal(x.row.result, 'failed', kept(x.row)); none(x.row);
    // Two pages, then the failure: what the journal looks at ends in the middle of the second one.
    x = await r.say('check example.org and check example.com and check example.net'); assert.match(x.answer, /family budget/); assert.match(x.answer, /divorce papers/); assert.match(x.answer, /\n3\. I opened example\.net, but /); assert.equal(x.row.result, 'failed', kept(x.row)); none(x.row);
  } finally { await r.end(); }
});
test('when all of it worked the journal keeps no reason at all, and the answer is marked as words from a page', async () => {
  const r = await rig(); try {
    const from = r.s.events.length, x = await r.say('check example.org'); assert.match(x.answer, /Visible text from https:\/\/example\.org\/ — “The family budget/); assert.equal(x.row.result, 'done', kept(x.row)); assert.equal(x.row.reason, ''); none(x.row);
    const e = r.s.events.slice(from).find((y) => y.type === 'lane') as { result: { labels?: { untrusted?: boolean } } } | undefined; assert.equal(e?.result.labels?.untrusted, true, 'words from a page: they can approve nothing and save no memory');
  } finally { await r.end(); }
});
test('the name of a thing on the screen can hold quotes of its own: they do not end the quotes around it, so the journal still takes it for somebody\'s text', () => {
  // What covers a button can be a notice that slid in, and a line of a list can be a message. Their names are text, and the helper puts them in quotes without looking inside.
  for (const m of [{ err: 'covered', found: '[44] text "He said "the divorce papers are ready and the lawyer wants them signed" and left" @1,2' }, { err: 'ambiguous', line: '[9] listitem "Amma “the doctor called about the treatment and the money” 10:30" focus @5,6' }, { err: 'covered', found: '[7] edit "Message" ="the secret garden behind the church" @1,2' }]) {
    const e = trouble(m).message, r = reasonOf(e, 'press the send button'); assert.equal(e.match(/["“”]/g)?.length, 2, e); for (const w of [...WORDS, 'ready', 'wants', 'signed', 'called', 'behind']) assert.ok(!new RegExp(`\\b${w}\\b`, 'i').test(r), `"${w}": ${r}`);
  }
  assert.match(trouble({ err: 'ambiguous', line: '[3] button "Save" @1,2' }).message, /^Two things match: \[3\] button "Save" @1,2$/, 'a plain name stays as it is');
});
