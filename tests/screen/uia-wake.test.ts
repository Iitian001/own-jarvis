/** Linux can run these. The real Windows helper cannot run on this computer: stock Chrome, Edge and VS Code still need a Windows laptop. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { hasDocument, isRenderWidget, isWebViewHost, needsWake, OBJID_CLIENT, readAfterWake, RENDER_WIDGET, UIA_ROOT_OBJECT_ID, wakeMessages, WM_GETOBJECT } from '../../server/screen/uia-wake.ts';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (f: string) => fs.readFileSync(path.join(root, f), 'utf8');
const wakeRs = read('native/windows-hands/src/wake.rs');
const eyesRs = read('native/windows-hands/src/eyes.rs');
const mainRs = read('native/windows-hands/src/main.rs');
const browserTs = read('server/screen/browser.ts');
const helperSrc = ['wake.rs', 'eyes.rs', 'main.rs', 'hands.rs', 'win.rs'].map((f) => read(`native/windows-hands/src/${f}`)).join('\n');

test('only a Chromium render widget needs the wake', () => {
  assert.equal(RENDER_WIDGET, 'Chrome_RenderWidgetHostHWND');
  assert.equal(isRenderWidget('Chrome_RenderWidgetHostHWND'), true);
  assert.equal(isRenderWidget('Chrome_WidgetWin_1'), false);
  assert.equal(needsWake(['Chrome_WidgetWin_1', 'Chrome_RenderWidgetHostHWND']), true);
  assert.equal(isWebViewHost('Chrome_WidgetWin_1'), true);
  assert.equal(needsWake(['Chrome_WidgetWin_1']), true, 'WhatsApp Desktop and Teams host the page in WebView2');
  assert.equal(needsWake(['Notepad', 'Edit']), false);
  assert.equal(needsWake(['Qt5152QWindowIcon']), false, 'Telegram Desktop is Qt, not Chromium');
  assert.equal(hasDocument(['titlebar', 'button']), false);
  assert.equal(hasDocument(['titlebar', 'document', 'button']), true);
});

test('the wake is WM_GETOBJECT to the render widget, then a wait for a Document, then the read', async () => {
  assert.deepEqual(wakeMessages(), [
    { msg: WM_GETOBJECT, lParam: OBJID_CLIENT },
    { msg: WM_GETOBJECT, lParam: UIA_ROOT_OBJECT_ID },
  ]);
  assert.equal(WM_GETOBJECT, 0x003d);
  assert.equal(OBJID_CLIENT, -4);

  let awake = false, seen: string[] = ['titlebar', 'button'];
  const page = {
    childClasses: ['Chrome_RenderWidgetHostHWND'],
    roles: () => seen,
    onGetObject: (msg: number, lParam: number) => {
      if (msg === WM_GETOBJECT && (lParam === OBJID_CLIENT || lParam === UIA_ROOT_OBJECT_ID)) {
        setTimeout(() => { awake = true; seen = ['titlebar', 'document', 'button', 'link', 'edit']; }, 30);
      }
    },
  };
  const before = [...seen];
  assert.equal(hasDocument(before), false, 'asleep Chromium shows no Document');
  const after = await readAfterWake(page, () => [...seen]);
  assert.equal(awake, true);
  assert.equal(hasDocument(after), true);
  assert.ok(after.includes('link') && after.includes('edit'), after.join(','));
});

test('Notepad is read at once, with no wake', async () => {
  let poked = 0;
  const roles = await readAfterWake({
    childClasses: ['Notepad', 'Edit'],
    roles: () => ['titlebar', 'edit', 'button'],
    onGetObject: () => { poked++; },
  }, () => ['titlebar', 'edit', 'button']);
  assert.equal(poked, 0);
  assert.deepEqual(roles, ['titlebar', 'edit', 'button']);
});

test('the helper sends WM_GETOBJECT with blocking SendMessageW, waits for a Document, then reads', () => {
  assert.match(mainRs, /mod wake/);
  assert.match(wakeRs, /Chrome_RenderWidgetHostHWND/);
  assert.match(wakeRs, /Chrome_WidgetWin_1/);
  assert.match(eyesRs, /UIA_AutomationIdPropertyId/);
  assert.match(wakeRs, /WM_GETOBJECT/);
  assert.match(wakeRs, /SendMessageW/);
  assert.match(wakeRs, /OBJID_CLIENT/);
  assert.match(wakeRs, /wait_document/);
  assert.match(wakeRs, /UIA_DocumentControlTypeId/);
  assert.match(eyesRs, /crate::wake::ready/);
  const build = eyesRs.slice(eyesRs.indexOf('pub fn build'), eyesRs.indexOf('fn thin'));
  assert.ok(build.indexOf('wake::ready') < build.indexOf('FindAllBuildCache'), 'wake and wait must happen before the control list is read');
  const form = eyesRs.slice(eyesRs.indexOf('pub fn form'), eyesRs.indexOf('fn plain'));
  assert.ok(form.includes('wake::ready'), 'a question to the owner must also see the page');
});

test('no global screen-reader flag, and Chrome is not started with a debug port', () => {
  for (const bad of ['SPI_SETSCREENREADER', 'SPI_GETSCREENREADER', 'SPIF_UPDATEINIFILE']) {
    assert.equal(helperSrc.includes(bad), false, `${bad} must not appear in the helper`);
  }
  assert.equal(/SystemParametersInfo\w*\([^)]*SCREENREADER/i.test(helperSrc), false);
  assert.equal(browserTs.includes('remote-debugging-port'), false);
  assert.equal(browserTs.includes('force-renderer-accessibility'), false);
  assert.equal(helperSrc.includes('remote-debugging-port'), false);
  assert.equal(helperSrc.includes('force-renderer-accessibility'), false);
});
