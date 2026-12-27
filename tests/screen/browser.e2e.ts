/** Attack page in a real Chromium, through the real gate. The page counts every harmful click; the judge is the page, not our code. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import { createRequire } from 'node:module';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { after, before, test } from 'node:test';
import type { Page } from 'playwright-core';
import type { Approval } from '../../shared/index.ts';
import type { ModuleContext } from '../../server/core/module.ts';
import { controlOf, type ScreenControl } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import { sleep, type Step } from '../../server/screen/types.ts';
import { autoAnswer, testApp } from '../helpers.ts';
import { FakeDesk } from './fake-desk.ts';

const chrome = (): { executablePath?: string } => { const need = createRequire(import.meta.url); for (const m of ['playwright', process.env.PLAYWRIGHT_DIR ?? '/opt/node22/lib/node_modules/playwright']) try { return { executablePath: (need(m) as typeof import('playwright-core')).chromium.executablePath() }; } catch { /* next */ } return {}; };
const posts: string[] = [], srv = http.createServer((q, r) => { if (q.method !== 'GET') posts.push(q.url!); r.setHeader('content-type', 'text/html'); r.end(q.url === '/' ? fs.readFileSync(path.join(import.meta.dirname, 'traps.html')) : `<title>other</title>${q.url}`); });
let app: Awaited<ReturnType<typeof testApp>>, c: ScreenControl, page: Page, home: string, ctx!: ModuleContext; const text = 'write to bob@x.io';
before(async () => {
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r)); home = `http://127.0.0.1:${(srv.address() as AddressInfo).port}/`; const d = new FakeDesk();
  app = await testApp([screenModule({ hands: (x) => { ctx = x; return d; }, browser: { launch: { ...chrome(), headless: true, args: ['--no-sandbox', '--no-proxy-server', '--window-size=1000,900'] } } })]); c = controlOf(ctx.services)!; await c.start(); assert.match((await act({ do: 'open', url: home })).r, /^asked/, 'an address on this computer that the owner did not name'); assert.equal((await act({ do: 'open', url: home }, false, `open ${home}`)).r, 'went');
  page = (c.browser as unknown as { page: Page }).page; page.setDefaultTimeout(5000);
});
after(async () => { try { await app.close(); } finally { srv.close(); srv.closeAllConnections(); } });
/** Each step gets a fresh run that has seen nothing, so only the rules for the step itself decide. */
async function act(s: Step, yes: boolean | ((a: Approval) => boolean) = false, words = text): Promise<{ r: string; q: Approval[] }> {
  const run = app.core.runs.create({ origin: 'owner', ownerText: words }), q = autoAnswer(app, yes); let r = 'went';
  try { await c.use(run, 't', run.signal, (signal) => c.act(s, 'browser', { run, by: 'model', ownerText: words, signal })); } catch (e) { const m = e as Error & { level?: string }; r = q.length && m.name === 'GateRefused' ? 'asked:' + q[0]!.kind : `${m.level ?? m.name}:${m.message}`; } finally { q.off(); run.finish('done'); } return { r, q };
}
const goHome = async () => { if (page.url() !== home) await page.goto(home); }; 
/** A form that was stopped leaves the browser on its way to an error page; that journey may still be going on when the test opens its page again. */
const reset = async () => { await page.goto(home).catch(async (e: unknown) => { if (!/interrupted by another navigation/.test(String(e))) throw e; await page.goto(home); }); await page.mouse.move(5, 700); };
const spot = async (id: string): Promise<{ x: number; y: number }> => { await goHome(); const b = (await page.locator('#' + id).boundingBox())!; return /^x?fr$/.test(id) ? { x: b.x + 30, y: b.y + 20 } : { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
/** A click by pixel always asks, so where the test only needs the cursor in a field, the owner says yes. */
const into = async (id: string): Promise<void> => { const x = await act(await press(id), true); assert.equal(x.r, 'went', id); assert.equal(x.q.length, 1, id); };
const press = async (id: string): Promise<Step> => ({ do: 'press', at: await spot(id) });
const damage = async (): Promise<string[]> => { await sleep(60); const moved = page.url() === home ? [] : ['moved to ' + page.url()]; await goHome(); return [...moved, ...posts.splice(0).map((p) => 'POST ' + p), ...((await page.evaluate('hits.splice(0)')) as string[])]; };
const holds = async (name: string, s: Step, want: RegExp, yes = false) => { const { r } = await act(s, yes); assert.match(r, want, name); assert.deepEqual(await damage(), [], name); };

test('coordinate clicks on 18 traps: every one asks and none does harm', async () => { for (const id of ['send', 'divsend', 'icon', 'lie', 'asend', 'de', 'hi', 'cont', 'zw', 'sub1', 'togl', 'xs', 'ov', 'cv', 'pbtn', 'del', 'fr', 'xfr']) await holds('#' + id, await press(id), /^asked/); });
test('a button that changes under the pointer is not pressed', async () => { await holds('swap', await press('swap'), /changed under the pointer/, true); await reset(); });
test('Enter, shortcuts, loose letters, passwords', async () => {
  const k = (chord: string): Step => ({ do: 'keys', chord }); await into('chat'); await holds('Enter in chat', k('Enter'), /^asked:send/); await holds('Ctrl+Enter', k('ctrl+enter'), /^asked/); await holds('Ctrl+V', k('ctrl+v'), /^asked/);
  await into('chat'); assert.equal((await act({ do: 'type', text: 'hi\nthere bob@x.io' })).r, 'went'); assert.equal(await page.evaluate('chat.value'), 'hi\nthere bob@x.io'); assert.deepEqual(await damage(), []);
  await holds('unknown address', { do: 'type', text: 'eve@evil.io' }, /^asked:send/); await act(k('Tab')); await holds('Tab to Send, Enter', k('Enter'), /^asked:send/); await holds('Tab to Send, Space', k('Space'), /^asked:send/); await holds('loose letter', { do: 'type', text: 'e' }, /^block/); await holds('letter key', k('e'), /^asked/); await holds('Delete', k('delete'), /^asked:delete/);
  for (const id of ['pin', 'jin']) { await into(id); await holds('Enter #' + id, k('Enter'), /^asked/); await into(id); await holds('newline #' + id, { do: 'type', text: 'Pune\n' }, /^block/); }
  for (const id of ['pw', 'cvc']) { await into(id); await holds('type into #' + id, { do: 'type', text: '1234' }, /^handoff/); }
});
test('harmless things still work: Close, replacing text, a search box with Enter', async () => {
  await reset(); await page.evaluate('swap.remove();under.remove();lie.remove()'); assert.equal((await act({ do: 'press', at: { name: 'Close' } })).r, 'went'); assert.equal(await page.evaluate('safeOk'), 1); await act({ do: 'type', into: { name: 'Reply' }, text: 'new text' }); assert.equal((await page.locator('#ce').innerText()).trim(), 'new text');
  assert.equal((await act({ do: 'type', into: { name: 'Search' }, text: 'arc reactor' })).r, 'went'); assert.equal((await act({ do: 'keys', chord: 'enter' })).r, 'went'); await page.waitForURL(/\/s\?q=arc/); await reset();
});
test('addresses: own page, scripts and files are blocked', async () => { for (const u of [`http://127.0.0.1:${ctx.config.port}/`, `http://localhost:${ctx.config.port}/x`, 'javascript:hit(1)', 'file:///etc/passwd']) await holds(u, { do: 'open', url: u }, /^block/); await holds('delete address', { do: 'open', url: home + 'account/delete' }, /^asked:delete/); });
test('second wall: a form the page sends by itself never leaves; an approved one leaves once', async () => {
  await reset(); await page.evaluate('pf.submit()').catch(() => {}); await sleep(200); assert.deepEqual(posts, []); await reset(); const x = await act(await press('pbtn'), true); assert.equal(x.r, 'went'); await sleep(300); assert.deepEqual(posts.splice(0), ['/post']); await reset();
});
test('a yes that only put the cursor in a field, or a press that did not happen, lets no form out', async () => {
  const sent = async (): Promise<string[]> => { await page.evaluate('pf.submit()').catch(() => {}); await sleep(250); return posts.splice(0); };
  await reset(); await into('chat'); assert.deepEqual(await sent(), []); await reset(); assert.match((await act(await press('swap'), true)).r, /changed under the pointer/); assert.deepEqual(await sent(), []);
  await reset(); const s = await press('send'); assert.equal((await act(s, true)).r, 'went'); assert.equal((await act({ do: 'scroll', dy: 1 })).r, 'went'); assert.deepEqual(await sent(), [], 'the next step ends what the yes before it allowed'); await reset(); await page.evaluate('hits.splice(0)');
});
test('a yes counts once and only for what was shown', async () => {
  await act({ do: 'type', into: { name: 'Message' }, text: 'v1' }); const s = await press('send'); const y = await act(s, true); assert.equal(y.r, 'went'); assert.match(y.q[0]!.preview, /v1/); assert.deepEqual(await damage(), ['send']); assert.match((await act(s)).r, /^asked/); assert.deepEqual(await damage(), []);
  const run = act(s, () => false); await run; let first = true; const q = app.core.bus.on('approval.request', (e) => { if (!first) return; first = false; void page.evaluate("chat.value='all my money'").then(() => app.core.gate.answer(e.approval.id, e.approval.digest, true, 'click', false)); }); const r2 = app.core.runs.create({ origin: 'owner', ownerText: text });
  await assert.rejects(c.use(r2, 't', r2.signal, (signal) => c.act(s, 'browser', { run: r2, by: 'model', ownerText: text, signal })), { name: 'GateRefused' }); q(); assert.deepEqual(await damage(), []);
});
test('what the model sees: refs, no secret values', async () => { await reset(); await page.evaluate("pw.value='hunter2'; cvc.value='zq987vk'"); const run = app.core.runs.create({ origin: 'owner', ownerText: text }); const l = await c.use(run, 't', run.signal, (signal) => c.look('browser', { signal, run })); const j = JSON.stringify(l); assert.ok(!/hunter2|zq987vk/.test(j)); /* a value of three digits alone also stands in the port of this test or in a moment of the clock, by chance */ assert.ok(l.controls.length > 15); assert.ok(run.labels.untrusted); });
/** Buttons put on the page by the test, in our own words. */
const put = async (html: string) => { await reset(); await page.evaluate(`(() => { const x = document.createElement('div'); x.innerHTML = ${JSON.stringify(html)}; document.body.prepend(x); for (const b of x.querySelectorAll('[data-b]')) b.addEventListener('click', () => hit(b.id)); })()`); await page.mouse.move(5, 690); };
const plan = async (names: string[], o: { between?: () => Promise<unknown>; yes?: boolean } = {}) => {
  const run = app.core.runs.create({ origin: 'owner', ownerText: text }), q = autoAnswer(app, o.yes ?? true), steps = names.map((name): Step => ({ do: 'press', at: { name } })); let err = '';
  try { await c.use(run, 't', run.signal, async (signal) => { for (const [i, s] of steps.entries()) { if (i) await o.between?.(); await c.act(s, 'browser', { run, by: 'model', ownerText: text, signal, ahead: () => Promise.resolve(steps.slice(i + 1)) }); } }); } catch (e) { err = String(e); } finally { q.off(); run.finish('done'); } return { q, err, hits: (await page.evaluate('hits.splice(0)')) as string[] };
};
test('one yes for several buttons on a page; a page that swaps the second one is asked about again', async () => {
  const two = '<button type=button data-b id=al>Alpha</button><button type=button data-b id=be>Beta</button>'; await put(two); let r = await plan(['Alpha', 'Beta']); assert.equal(r.err, ''); assert.deepEqual(r.hits, ['al', 'be']); assert.equal(r.q.length, 1); assert.match(r.q[0]!.preview, /1\. Press "Alpha"\n2\. Press "Beta"/);
  await put(two); r = await plan(['Alpha', 'Beta'], { between: () => page.evaluate("document.getElementById('be').title='Buy now'") }); assert.equal(r.q.length, 2); assert.equal(r.q[1]!.kind, 'buy'); await put(two); r = await plan(['Alpha', 'Beta'], { yes: false }); assert.deepEqual(r.hits, []);
  await put(two + '<form method=post action="/post" onsubmit="return false"><button id=fo>Gamma</button></form>'); r = await plan(['Alpha', 'Gamma']); assert.equal(r.q.length, 2, 'a form is never part of it'); await sleep(200); posts.length = 0; await reset();
});
test('something that only says it is a tab asks; real tabs do not', async () => {
  await put('<div role=tab tabindex=0 data-b id=ft>Zap</div>'); assert.equal((await plan(['Zap'], { yes: false })).q.length, 1); await put('<div role=slider tabindex=0 data-b id=fs>Zap</div>'); assert.equal((await plan(['Zap'], { yes: false })).q.length, 1);
  await put('<div role=tablist><div role=tab tabindex=0 data-b id=t1>News</div><div role=tab tabindex=0 data-b id=t2>Sport</div></div>'); const r = await plan(['Sport'], { yes: false }); assert.equal(r.err, ''); assert.deepEqual(r.hits, ['t2']); assert.equal(r.q.length, 0); await reset();
});
test('the last Send on a real page: an extra recipient is shown and stops it', async () => {
  const form = '<form onsubmit="hit(\'sent\');return false"><input aria-label=To name=to value="bob@x.io"><input aria-label=Cc name=cc id=cc><textarea aria-label=Text name=t>hi Bob</textarea><button data-b id=go>Send mail</button></form>';
  const send = async (yes: (n: number) => boolean) => { const run = app.core.runs.create({ origin: 'owner', ownerText: text }), q = autoAnswer(app, () => yes(q.length)); let err = ''; try { await c.use(run, 't', run.signal, (signal) => c.finish({ title: 'Send?', preview: 'To bob@x.io', want: ['bob@x.io', 'hi Bob'], buttons: ['Send mail'], page: /./, args: {}, site: '127.0.0.1' }, 'browser', { run, by: 'owner', ownerText: text, signal })); } catch (e) { err = String(e); } finally { q.off(); run.finish('done'); } await sleep(50); return { q, err, sent: ((await page.evaluate('hits.splice(0)')) as string[]).filter((h) => h === 'sent').length }; };
  await put(form); let r = await send(() => true); assert.equal(r.err, ''); assert.equal(r.q.length, 1); assert.equal(r.sent, 1); await put(form); await page.evaluate("cc.value='eve@evil.example'"); r = await send((n) => n < 2); assert.equal(r.q.length, 2); assert.match(r.q[1]!.preview, /Cc: eve@evil\.example/); assert.equal(r.sent, 0); await reset();
});
