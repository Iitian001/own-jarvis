/** Web versions in a real Chromium: real tabs, real page scripts, real clicks and key presses. Only the Windows helper is replaced: this reads the browser's own accessibility tree, the same tree Windows would get. The three sites are practice pages; nothing goes to the internet. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { Browser, BrowserContext, CDPSession, Page } from 'playwright-core';
import type { ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import type { Msg } from '../../server/screen/hands.ts';
import { screenModule } from '../../server/screen/module.ts';
import { autoAnswer, browser, testApp } from '../helpers.ts';
import { drive } from '../ui/drive.ts';
import { FakeDesk, type Ctl } from './fake-desk.ts';
import { practicePages } from './practice-pages.ts';

const ROLE: Record<string, string> = { textbox: 'edit', searchbox: 'edit', combobox: 'edit', button: 'button', link: 'link', row: 'row', gridcell: 'row', StaticText: 'text', heading: 'text', tab: 'tab', image: 'image', checkbox: 'checkbox' }, TOP = 80;
type Ax = { nodeId: string; backendDOMNodeId?: number; ignored?: boolean; role?: { value: string }; name?: { value: string }; value?: { value: string }; properties?: { name: string; value: { value: unknown } }[] };
class RealTabs extends FakeDesk {
  private job: Promise<unknown> = Promise.resolve(); private cdp = new WeakMap<Page, CDPSession>(); private ids = new WeakMap<Page, number>(); shown!: Page; constructor(readonly ctx: BrowserContext) { super(); this.apps = [{ name: 'Google Chrome', target: 'app:Google Chrome' }]; this.win('chrome.exe', 'x', [], { page: [0, TOP, 1200, 760] }); this.web = { open: (u) => { this.job = this.fresh(u); }, key: (k) => { if (k === 'ctrl+w') this.job = this.shown.close().then(() => { this.shown = this.ctx.pages()[0]!; }); else if (k === 'ctrl+t') this.job = this.fresh('about:blank'); else return false; return true; } }; }
  private async fresh(u: string): Promise<void> { const p = await this.ctx.newPage(); this.shown = p; void p.goto(u).catch(() => {}); }
  private async read(): Promise<void> {
    const w = this.wins[0]!, p = this.shown, tabs: Ctl[] = []; for (const [i, x] of this.ctx.pages().entries()) { if (!this.ids.has(x)) this.ids.set(x, ++this.seq + 1e7); tabs.push({ id: this.ids.get(x)!, role: 'tab', name: `${await x.title().catch(() => '')} - Memory usage - 90 MB`, flags: 16, state: x === p ? 'selected' : '', box: [10 + i * 130, 5, 125, 30], on: () => { this.shown = x; this.job = x.bringToFront(); } }); }
    const page: Ctl[] = []; try {
      let c = this.cdp.get(p); if (!c) this.cdp.set(p, (c = await this.ctx.newCDPSession(p))); const { nodes } = (await c.send('Accessibility.getFullAXTree')) as unknown as { nodes: Ax[] };
      await Promise.all(nodes.filter((n) => !n.ignored && ROLE[n.role?.value ?? ''] && n.backendDOMNodeId).map(async (n) => {
        const m = await c.send('DOM.getContentQuads', { backendNodeId: n.backendDOMNodeId! }).catch(() => null), q = m?.quads[0]; if (!q) return; const x = Math.round(q[0]!), y = Math.round(q[1]!), W = Math.round(q[4]! - q[0]!), H = Math.round(q[5]! - q[1]!); if (W < 1 || H < 1 || y > 760) return;
        const role = ROLE[n.role!.value]!, edit = role === 'edit', at = (): Promise<void> => p.mouse.click(x + Math.min(W - 2, Math.max(4, W / 2)), y + H / 2); const k: Ctl = { id: n.backendDOMNodeId!, role, name: n.name?.value ?? '', flags: edit ? 64 : 16, box: [x, y + TOP, W, H], value: role === 'link' ? String(n.properties?.find((r) => r.name === 'url')?.value.value ?? '') : (n.value?.value ?? '') };
        if (role === 'tab') k.state = n.properties?.some((r) => r.name === 'selected' && r.value.value === true) ? 'selected' : ''; if (!edit) k.on = () => { this.job = at(); }; else { const old = k.value!; k.onSet = () => { const add = k.value!.startsWith(old) && k.value !== '' ? k.value!.slice(old.length) : undefined; this.job = (async () => { await at(); if (add === undefined) { await p.keyboard.press('Control+A'); await p.keyboard.press('Delete'); await p.keyboard.type(k.value!); } else { await p.keyboard.press('Control+End'); await p.keyboard.type(add); } })(); }; } page.push(k);
      }));
    } catch { /* the page is loading */ }
    w.title = `${await p.title().catch(() => '')} - Google Chrome`; w.url = /^https/.test(p.url()) ? p.url() : undefined; w.ctl = [...tabs, { id: 5, role: 'edit', name: 'Address and search bar', value: p.url(), flags: 64, box: [100, 42, 700, 30] }, ...page.sort((a, b) => a.box![1] - b.box![1])];
  }
  override async ask(op: string, m: Msg = {}): Promise<Msg> { if (['list', 'fact', 'windows'].includes(op)) await this.read(); return super.ask(op, m); }
  override async do(steps: Msg[]): Promise<Msg> { const r = await super.do(steps); await this.job; return r; }
}
let chrome: Browser, web: BrowserContext, d: RealTabs, app: Awaited<ReturnType<typeof testApp>>, mc!: ModuleContext, asked: string[] = []; const now = { signedOut: false }, at = (host: string): Page => web.pages().find((p) => p.url().includes(host))!, sent = async (host: string): Promise<unknown> => JSON.parse(((await at(host).evaluate('document.body.dataset.sent ?? "[]"')) as string) || '[]');
const say = async (text: string) => (await mc.services.get('fastlane').tryHandle({ text, conversationId: 'c', source: 'typed', signal: new AbortController().signal })) as { handled: boolean; ok?: boolean; say?: string };
before(async () => {
  chrome = await browser(['--no-sandbox', '--no-proxy-server']); web = await chrome.newContext({ viewport: { width: 1200, height: 760 } }); asked = await practicePages(web, now);
  d = new RealTabs(web); d.shown = await web.newPage(); await d.shown.goto('https://news.example/'); app = await testApp([screenModule({ hands: (c) => { mc = c; return d; } }), fastlane]); const c = controlOf(mc.services)!; await c.start(); await c.desktop.apps(); c.pageWaitMs = 6000; mc.db.prepare("insert into conversations(id,title,created,updated) values('c','t',0,0)").run();
});
after(async () => { await app?.close(); await chrome?.close(); });

test('open, switch and close: one tab for each service', async () => {
  let x = await say('open whatsapp'); assert.ok(x.ok, JSON.stringify(x)); await say('open telegram'); assert.equal(web.pages().length, 3); x = await say('switch to whatsapp'); assert.ok(x.ok, JSON.stringify(x)); assert.match(d.shown.url(), /whatsapp/); assert.equal(web.pages().length, 3);
  x = await say('close telegram'); assert.ok(x.ok, JSON.stringify(x)); assert.deepEqual(web.pages().map((p) => new URL(p.url()).hostname), ['news.example', 'web.whatsapp.com']);
});
for (const [s, host] of [['whatsapp', 'web.whatsapp.com'], ['telegram', 'web.telegram.org']] as const) test(`${s}: a message by name is typed with real keys and sent once, to that chat only`, async () => {
  let q = autoAnswer(app, true), x = await say(`message Rahul on ${s} saying hello`); assert.ok(!x.ok); assert.match(x.say!, /Rahul Sharma, Rahul Verma/); assert.equal(q.length, 0); x = await say(`message Rahul Verma on ${s} saying See you at 6, don't be late`); assert.ok(x.ok, JSON.stringify(x)); assert.equal(q.length, 1, q.map((a) => a.preview).join('\n--\n')); assert.match(q[0]!.preview, /Person: Rahul Verma/); assert.deepEqual(await sent(host), [{ to: 'Rahul Verma', text: "See you at 6, don't be late" }]);
  x = await say(`message Rohan on ${s} saying hi`); assert.ok(!x.ok, 'a stranger, or a name that gives orders'); q.off(); q = autoAnswer(app, false); x = await say(`message Asha on ${s} saying hi`); assert.ok(!x.ok); assert.equal(q.length, 1); q.off(); assert.equal(((await sent(host)) as unknown[]).length, 1); assert.equal(web.pages().filter((p) => p.url().includes(host)).length, 1);
});
for (const [s, host] of [['whatsapp', 'web.whatsapp.com'], ['telegram', 'web.telegram.org']] as const) test(`${s}: the owner answers in another tab: a yes sends to the right chat, a no leaves no words behind`, async () => {
  const news = web.pages()[0]!, left = () => at(host).evaluate("[...document.querySelectorAll('[contenteditable],textarea,input')].map((e) => e.value ?? e.textContent).join('|')") as Promise<string>;
  for (const yes of [false, true]) { const q = autoAnswer(app, () => { d.shown = news; d.owner++; return yes; }), x = await say(`message Asha on ${s} saying kal milte hain`); q.off(); assert.equal(!!x.ok, yes, JSON.stringify(x)); assert.equal(q.length, 1); assert.doesNotMatch(await left(), /kal milte/, x.say); }
});
test('youtube: the first real video starts, although advertisements come late and stand first', async () => {
  const q = autoAnswer(app, false), x = await say('play kesariya on youtube'); assert.ok(x.ok, JSON.stringify(x)); assert.match(d.shown.url(), /watch\?v=realreal001/); assert.equal(await d.shown.evaluate('localStorage.ads ?? "0"'), '0'); assert.equal(q.length, 0); q.off(); assert.ok(!asked.some((u) => /googleadservices/.test(u)));
});
test('signed out: plain words, no typing, no question', async () => {
  now.signedOut = true; for (const h of ['web.whatsapp.com', 'web.telegram.org']) { await at(h).reload(); } const q = autoAnswer(app, true); for (const s of ['whatsapp', 'telegram']) { const x = await say(`message Asha on ${s} saying hi`); assert.ok(!x.ok); assert.match(x.say!, /signed out.*scan the code/i); } assert.equal(q.length, 0); q.off(); assert.equal(await at('web.whatsapp.com').evaluate('document.querySelector("input[aria-label]").value'), '');
});
test('Settings: program or web version is chosen for each service and stays', async () => {
  const x = await drive({ provider: false }); try { const { page, errors } = await x.open(); await page.evaluate("location.hash = '#/settings/screen'"); const pick = page.getByLabel('WhatsApp', { exact: true }); await pick.waitFor(); assert.equal(await pick.inputValue(), 'auto'); await pick.selectOption('web'); await page.waitForTimeout(300); await page.getByRole('button', { name: /More services/ }).click(); await page.getByLabel('Netflix', { exact: true }).waitFor();
    const got = async () => (await x.owner.api<{ sites: { id: string; how: string }[] }>('GET', '/api/web-versions')).body.sites.find((s) => s.id === 'whatsapp')!.how; assert.equal(await got(), 'web'); await page.reload(); await pick.waitFor(); assert.equal(await pick.inputValue(), 'web'); if (process.env.JARVIS_SHOT) await page.screenshot({ path: process.env.JARVIS_SHOT }); assert.deepEqual(errors, []); } finally { await x.close(); }
});
