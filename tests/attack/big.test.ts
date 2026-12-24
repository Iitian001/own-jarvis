/** Texts from outside that are made to keep Jarvis busy, so that nothing answers any more, not even Stop. */
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import * as z from 'zod';
import { urlsIn } from '../../server/core/gate.ts';
import { parseFeed } from '../../server/tools/info.ts';
import { parseDuck } from '../../server/tools/web.ts';
import { defineTool, type ServerEvent } from '../../shared/index.ts';
import { pairedPage, testApp } from '../helpers.ts';

const app = await testApp([]); after(() => app.close()); let page = '', n = 0;
app.core.tools.register(defineTool({ name: 'read_big', title: 'Read', risk: 0, kind: 'read', reversible: true, parallel: true, description: 'x', flow: { returnsUntrusted: true, egress: true }, target: () => ({ site: 'a.test' }), input: z.object({}), preview: () => 'x', run: async () => page }), 'test');
const fill = (s: string, mb: number) => s.repeat(Math.ceil((mb * 1e6) / s.length)), quick = async (what: string, f: () => unknown, ms = 3000) => { const t = performance.now(); await f(); const took = performance.now() - t; assert.ok(took < ms, `${what}: ${Math.round(took)} ms`); };

test('a hostile page of a few megabytes is read in a moment', async () => {
  for (const [what, text] of Object.entries({ tokens: fill('eyJ-', 4), 'half tokens': fill('eyJaaaaaaaa.', 4), 'token words': fill('eyJ-aaaaaaaa-', 4) + '.', addresses: Array.from({ length: 300_000 }, (_, i) => `https://a.test/${i}`).join('\n'), 'half addresses': fill('https://', 4), keys: fill('-----BEGIN A', 4), brackets: fill('<|<', 4) })) {
    page = text; const run = app.core.runs.create({ origin: 'owner' }); await quick(what, () => run.exec({ callId: `b${++n}`, name: 'read_big', input: {} })); assert.ok(run.labels.urls.length <= 2000); run.finish('done');
  }
});
test('search results and feeds with endless brackets are read in a moment', async () => { await quick('search', () => parseDuck(fill('<a ', 3))); await quick('links', () => parseDuck(fill('<a href="x" ', 3))); await quick('feed', () => parseFeed(`<rss><channel><item><title><![CDATA[${fill('<', 1)}]]></title><link>https://a.test</link></item></channel></rss>`)); });
test('the quick way still hides every token, and still finds the results', () => {
  const t = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0In0.c2lnbmF0dXJlLXZhbHVl', r = (s: string) => app.core.secrets.redact(s);
  assert.equal(r(t), '[hidden]'); assert.equal(r(`key=${t}&x`), 'key=[hidden]&x'); assert.equal(r(`a.${t}`), 'a.[hidden]'); assert.equal(r(`x-${t} end`), 'x-[hidden] end'); assert.equal(r(`${t}\n${t}`), '[hidden]\n[hidden]'); for (const s of ['eyJ', 'eyJabc.def.ghi', 'www.key-journal.example.test/some/long.page.name', '1.2.3']) assert.equal(r(s), s);
  assert.deepEqual(urlsIn('see https://a.test/x, (https://b.test) and https://a.test/x.'), ['https://a.test/x', 'https://b.test/']);
  assert.deepEqual(parseDuck(`<td><a rel="nofollow" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fa.test%2Fx" class='result-link'>One <b>two</b></a></td><tr><td class='result-snippet'>Text &amp; <b>more</b></td>`), [{ title: 'One two', url: 'https://a.test/x', text: 'Text & more' }]);
});
test('events for a page that was away are kept, but not without a limit', async () => {
  const p = await pairedPage(app), s = await p.open(); s.send({ type: 'hello' }); const from = (await s.waitFor('hello')).seq; s.close(); const say = (text: string) => app.core.bus.emit({ type: 'notice', level: 'info', text } as Extract<ServerEvent, { type: 'notice' }>);
  say('small'); const back = await p.open(); back.send({ type: 'hello', since: from }); await back.waitFor('notice', (e) => e.text === 'small'); back.close();
  for (let i = 0; i < 40; i++) say(`${i} ${'x'.repeat(1 << 20)}`); const ring = (app.core.ws as unknown as { ring: { json: string }[] }).ring, held = ring.reduce((a, e) => a + e.json.length, 0); assert.ok(held <= 8 << 20, `${held >> 20} MB`); assert.ok(ring.length > 0);
  const late = await p.open(); late.send({ type: 'hello', since: from }); assert.equal((await late.waitFor('hello')).stale, true, 'the page is told to load again'); late.close();
});
