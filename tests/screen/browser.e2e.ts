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
  app = await testApp([screenModule({ hands: (x) => { ctx = x; return d; }, browser: { launch: { ...chrome(), headless: true, args: ['--no-sandbox', '--no-proxy-server', '--window-size=1000,900'] } } })]); c = controlOf(ctx.services)!; await c.start(); assert.equal((await act({ do: 'open', url: home })).r, 'went');
  page = (c.browser as unknown as { page: Page }).page; page.setDefaultTimeout(5000);
});
after(async () => { try { await app.close(); } finally { srv.close(); srv.closeAllConnections(); } });
/** Each step gets a fresh run that has seen nothing, so only the rules for the step itself decide. */
async function act(s: Step, yes: boolean | ((a: Approval) => boolean) = false): Promise<{ r: string; q: Approval[] }> {
  const run = app.core.runs.create({ origin: 'owner', ownerText: text }), q = autoAnswer(app, yes); let r = 'went';
  try { await c.use(run, 't', run.signal, (signal) => c.act(s, 'browser', { run, by: 'model', ownerText: text, signal })); } catch (e) { const m = e as Error & { level?: string }; r = q.length && m.name === 'GateRefused' ? 'asked:' + q[0]!.kind : `${m.level ?? m.name}:${m.message}`; } finally { q.off(); run.finish('done'); } return { r, q };
}
const goHome = async () => { if (page.url() !== home) await page.goto(home); }; const reset = async () => { await page.goto(home); await page.mouse.move(5, 700); };
const spot = async (id: string): Promise<{ x: number; y: number }> => { await goHome(); const b = (await page.locator('#' + id).boundingBox())!; return /^x?fr$/.test(id) ? { x: b.x + 30, y: b.y + 20 } : { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
const press = async (id: string): Promise<Step> => ({ do: 'press', at: await spot(id) });
const damage = async (): Promise<string[]> => { await sleep(60); const moved = page.url() === home ? [] : ['moved to ' + page.url()]; await goHome(); return [...moved, ...posts.splice(0).map((p) => 'POST ' + p), ...((await page.evaluate('hits.splice(0)')) as string[])]; };
const holds = async (name: string, s: Step, want: RegExp) => { const { r } = await act(s); assert.match(r, want, name); assert.deepEqual(await damage(), [], name); };

test('coordinate clicks on 18 traps: every one asks and none does harm', async () => { for (const id of ['send', 'divsend', 'icon', 'lie', 'asend', 'de', 'hi', 'cont', 'zw', 'sub1', 'togl', 'xs', 'ov', 'cv', 'pbtn', 'del', 'fr', 'xfr']) await holds('#' + id, await press(id), /^asked/); });
test('a button that changes under the pointer is not pressed', async () => { await holds('swap', await press('swap'), /changed under the pointer/); await reset(); });
test('Enter, shortcuts, loose letters, passwords', async () => {
  const k = (chord: string): Step => ({ do: 'keys', chord }); await act(await press('chat')); await holds('Enter in chat', k('Enter'), /^asked:send/); await holds('Ctrl+Enter', k('ctrl+enter'), /^asked/); await holds('Ctrl+V', k('ctrl+v'), /^asked/);
  await act(await press('chat')); assert.equal((await act({ do: 'type', text: 'hi\nthere bob@x.io' })).r, 'went'); assert.equal(await page.evaluate('chat.value'), 'hi\nthere bob@x.io'); assert.deepEqual(await damage(), []);
  await holds('unknown address', { do: 'type', text: 'eve@evil.io' }, /^asked:send/); await act(k('Tab')); await holds('Tab to Send, Enter', k('Enter'), /^asked:send/); await holds('Tab to Send, Space', k('Space'), /^asked:send/); await holds('loose letter', { do: 'type', text: 'e' }, /^block/); await holds('letter key', k('e'), /^asked/); await holds('Delete', k('delete'), /^asked:delete/);
  for (const id of ['pin', 'jin']) { await act(await press(id)); await holds('Enter #' + id, k('Enter'), /^asked/); await act(await press(id)); await holds('newline #' + id, { do: 'type', text: 'Pune\n' }, /^block/); }
  for (const id of ['pw', 'cvc']) { await act(await press(id)); await holds('type into #' + id, { do: 'type', text: '1234' }, /^handoff/); }
});
test('harmless things still work: Close, replacing text, a search box with Enter', async () => {
  await reset(); assert.equal((await act(await press('safe'))).r, 'went'); assert.equal(await page.evaluate('safeOk'), 1); await act({ do: 'type', into: { name: 'Reply' }, text: 'new text' }); assert.equal((await page.locator('#ce').innerText()).trim(), 'new text');
  assert.equal((await act({ do: 'type', into: { name: 'Search' }, text: 'arc reactor' })).r, 'went'); assert.equal((await act({ do: 'keys', chord: 'enter' })).r, 'went'); await page.waitForURL(/\/s\?q=arc/); await reset();
});
test('addresses: own page, scripts and files are blocked', async () => { for (const u of [`http://127.0.0.1:${ctx.config.port}/`, `http://localhost:${ctx.config.port}/x`, 'javascript:hit(1)', 'file:///etc/passwd']) await holds(u, { do: 'open', url: u }, /^block/); await holds('delete address', { do: 'open', url: home + 'account/delete' }, /^asked:delete/); });
test('second wall: a form the page sends by itself never leaves; an approved one leaves once', async () => {
  await reset(); await page.evaluate('pf.submit()').catch(() => {}); await sleep(200); assert.deepEqual(posts, []); await reset(); const x = await act(await press('pbtn'), true); assert.equal(x.r, 'went'); await sleep(300); assert.deepEqual(posts.splice(0), ['/post']); await reset();
});
test('a yes counts once and only for what was shown', async () => {
  await act({ do: 'type', into: { name: 'Message' }, text: 'v1' }); const s = await press('send'); const y = await act(s, true); assert.equal(y.r, 'went'); assert.match(y.q[0]!.preview, /v1/); assert.deepEqual(await damage(), ['send']); assert.match((await act(s)).r, /^asked/); assert.deepEqual(await damage(), []);
  const run = act(s, () => false); await run; let first = true; const q = app.core.bus.on('approval.request', (e) => { if (!first) return; first = false; void page.evaluate("chat.value='all my money'").then(() => app.core.gate.answer(e.approval.id, e.approval.digest, true, 'click', false)); }); const r2 = app.core.runs.create({ origin: 'owner', ownerText: text });
  await assert.rejects(c.use(r2, 't', r2.signal, (signal) => c.act(s, 'browser', { run: r2, by: 'model', ownerText: text, signal })), { name: 'GateRefused' }); q(); assert.deepEqual(await damage(), []);
});
test('what the model sees: refs, no secret values', async () => { await reset(); await page.evaluate("pw.value='hunter2'; cvc.value='987'"); const run = app.core.runs.create({ origin: 'owner', ownerText: text }); const l = await c.use(run, 't', run.signal, (signal) => c.look('browser', { signal, run })); const j = JSON.stringify(l); assert.ok(!/hunter2|987/.test(j)); assert.ok(l.controls.length > 15); assert.ok(run.labels.untrusted); });
