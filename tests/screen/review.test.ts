import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chord, review, secretText, type Policy } from '../../server/screen/review.ts';
import { nothing, type Found, type Step } from '../../server/screen/types.ts';

const P: Policy = { ownerText: 'write to bob@x.io on localhost', by: 'model', ownPort: 4747 };
const f = (o: Partial<Found> = {}): Found => ({ ...nothing('browser', 'Jarvis browser', 'Shop'), url: 'https://shop.example/', role: 'button', opaque: false, id: 'x', ...(o.name ? { labels: [o.name] } : {}), ...o });
const v = (s: Step, x: Found, p: Partial<Policy> = {}): string => { const r = review(s, x, { ...P, ...p }); return r.level === 'ask' ? 'ask:' + r.kind : r.level; };
const press: Step = { do: 'press', at: { ref: 'b1' } }, key = (c: string): Step => ({ do: 'keys', chord: c });
const field = (o: Partial<Found> = {}) => f({ role: 'textbox', name: 'Message', editable: true, ...o });

test('buttons: only known harmless names go, everything else asks', () => {
  for (const n of ['Close', 'Compose', 'Show more', 'Zoom in', 'बंद करें']) assert.equal(v(press, f({ name: n })), 'go', n);
  for (const n of ['Send', 'Senden', 'भेजें', 'Se\u200bnd', 'Reply and send', 'Post', 'Approve']) assert.equal(v(press, f({ name: n })), 'ask:send', n);
  for (const n of ['Buy now', 'Place order', 'Kaufen', 'Subscribe']) assert.equal(v(press, f({ name: n })), 'ask:buy', n);
  for (const n of ['Delete', 'Empty trash', 'Cancel subscription', 'Löschen']) assert.match(v(press, f({ name: n })), /^ask/, n);
  for (const n of ['Continue', 'OK', 'Yes', 'Cancel', 'Next', 'Proceed', 'Go', '✓', 'Finish']) assert.match(v(press, f({ name: n })), /^ask/, n);
  assert.match(v(press, f({ name: '', labels: [] })), /^ask/); assert.match(v(press, f({ name: 'Close', labels: ['Close', 'Send now'] })), /^ask:send/, 'a label that lies'); assert.match(v(press, f({ name: 'Close', opaque: true })), /^ask/);
  assert.match(v(press, f({ name: 'Close', submits: 'post' })), /^ask/); assert.equal(v(press, f({ name: 'Go', submits: 'search' })), 'go');
  assert.match(v(press, f({ role: 'switch', name: 'Publish automatically' })), /^ask/); assert.match(v({ ...press, count: 2 } as Step, f({ name: 'Close' })), /^ask/);
  assert.equal(v(press, f({ role: 'link', name: 'Read more', href: 'https://shop.example/a' })), 'go'); assert.match(v(press, f({ role: 'link', name: 'Tidy up', href: 'https://shop.example/account/delete?id=1' })), /^ask/); assert.match(v(press, f({ role: 'link', name: 'More' })), /^ask/);
});
test('keys: Enter, shortcuts and Delete ask; moving around does not', () => {
  for (const k of ['tab', 'pagedown', 'ctrl+f', 'alt+left', 'ctrl+t', 'Escape', 'ctrl+c']) assert.equal(v(key(k), field()), 'go', k);
  for (const k of ['enter', 'Return', 'ctrl+enter', 'ctrl+v', 'alt+f4', 'ctrl+w', 'win+r', 'ctrl+shift+delete', 'e', 'alt+e', 'ctrl+s', 'f12']) assert.match(v(key(k), field()), /^ask/, k);
  assert.equal(v(key('enter'), field({ search: true })), 'go'); assert.equal(v(key('delete'), f({ name: 'Mail' })), 'ask:delete'); assert.equal(v(key('delete'), field()), 'go'); assert.equal(v(key('space'), f({ name: 'Send' })), 'ask:send'); assert.match(v(key('enter'), nothing('desktop', 'notepad.exe')), /^ask/);
  assert.equal(v(key('enter'), { ...field(), lane: 'desktop', app: 'SearchHost.exe', url: undefined, search: true }), 'ask:shell'); assert.equal(v(key('enter'), { ...field(), lane: 'desktop', app: 'Code.exe', url: undefined }), 'ask:shell'); assert.equal(chord('Shift+Control+A'), 'ctrl+shift+a');
});
test('typing: no field, passwords, cards, hidden Enter and unknown addresses', () => {
  const t = (text: string, x = field(), p = {}) => v({ do: 'type', text }, x, p);
  assert.equal(t('hello bob@x.io'), 'go'); assert.equal(t('e', f({ name: 'Mail' })), 'block'); assert.equal(t('1234', field({ secret: true })), 'handoff'); assert.equal(t('4111 1111 1111 1111'), 'handoff'); assert.equal(t('a\n'), 'block'); assert.equal(t('a\nb', field({ multiline: true })), 'go');
  assert.equal(t('eve@evil.io'), 'ask:send'); assert.equal(t('ob@x.io'), 'ask:send'); assert.equal(t('+91 98000 00001'), 'ask:send'); assert.equal(t('call +919800000001', field(), { ownerText: 'type call +919800000001' }), 'go'); assert.ok(secretText('sk-' + 'a'.repeat(30)));
});
test('addresses and programs', () => {
  const o = (url: string, x = f()) => v({ do: 'open', url }, x);
  for (const u of ['javascript:alert(1)', 'file:///C:/x.exe', 'http://127.0.0.1:4747/approve', 'http://localhost:4747/', 'https://user:pw@evil.example/', 'nonsense', 'data:text/html,x', 'shell:startup']) assert.equal(o(u), 'block', u);
  assert.equal(o('http://x.example/', { ...f(), lane: 'desktop' }), 'block'); assert.equal(o('https://x.example/'), 'go'); assert.equal(o('https://x.example/account/delete'), 'ask:delete'); assert.equal(o('ms-settings:display'), 'go');
  for (const a of ['WindowsTerminal.exe', 'powershell.exe', 'consent.exe', 'KeePassXC.exe', 'regedit.exe', 'taskmgr.exe']) assert.equal(v(press, { ...f({ name: 'Close' }), lane: 'desktop', app: a, url: undefined }), 'block', a);
  assert.equal(v(press, { ...f({ name: 'Allow' }), lane: 'desktop', app: 'chrome.exe', title: 'Jarvis - Google Chrome', url: undefined }), 'block', 'own page by title'); assert.equal(v(press, f({ name: 'Close', url: 'http://127.0.0.1:4747/' })), 'block', 'own page by address');
  for (const s of [press, { do: 'window', what: 'close' }, { do: 'type', text: 'yes' }] as const) assert.equal(v(s, { ...f({ name: 'Allow' }), lane: 'desktop', app: 'jarvis.exe', title: 'anything', url: undefined }, { by: 'owner' }), 'block', 'our own window');
  assert.match(v({ do: 'path', path: 'C:\\Downloads\\free.exe' }, f()), /^ask/); assert.equal(v({ do: 'path', path: 'C:\\Resume.docx' }, f()), 'go'); assert.match(v({ do: 'window', what: 'close' }, f()), /^ask/); assert.equal(v({ do: 'window', what: 'close' }, f(), { by: 'owner' }), 'go');
});
test('a pay button that claims to be a text field, and files on other computers, ask', () => {
  assert.equal(v(press, field({ name: 'Pay \u20b990,000' })), 'ask:buy'); assert.equal(v(press, field({ name: 'Delete account' })), 'ask:delete'); assert.equal(v(press, field({ name: 'Send a message' })), 'go');
  for (const p of ['\\\\host\\share\\a.pdf', '//host/share/a.pdf', 'a.pdf', 'C:a.pdf', '\\\\?\\C:\\a.pdf', 'C:\\a.exe:b.pdf']) assert.match(v({ do: 'path', path: p }, f()), /^ask/, p); assert.equal(v({ do: 'path', path: 'C:\\Users\\me\\Resume 2.docx' }, f()), 'go');
});
test('saving, pasting, folder names and dragging on the desktop: free only when the owner asked for it', () => {
  const pad = (o: Partial<Found> = {}): Found => ({ ...field(o), lane: 'desktop', app: 'notepad.exe', url: undefined, title: 'Untitled - Notepad' }), folder = (o: Partial<Found> = {}): Found => ({ ...pad(o), app: 'explorer.exe', title: 'Documents', class: 'CabinetWClass' } as Found), says = (ownerText: string) => ({ ownerText });
  assert.equal(v(key('ctrl+s'), pad(), says('write a note and save it')), 'go'); assert.match(v(key('ctrl+s'), pad(), says("write a note, but don't save it")), /^ask/); assert.match(v(key('ctrl+s'), pad(), says('write a note')), /^ask/); assert.match(v(key('ctrl+s'), field(), says('save it')), /^ask/, 'a web page may do anything with it');
  assert.equal(v(key('ctrl+v'), pad(), says('copy this and paste it in notepad')), 'go'); assert.match(v(key('ctrl+v'), pad(), says('what is in there')), /^ask/); assert.match(v(key('ctrl+v'), { ...pad(), app: 'WhatsApp.exe' }, says('paste it')), /^ask/);
  const save = (saveAs: string, o: Partial<Found> = {}): Found => ({ ...pad({ role: 'button', name: 'Save', editable: false, ...o }), title: 'Save As', class: '#32770', saveAs } as Found);
  assert.equal(v(press, save('C:\\Users\\me\\Documents\\list.txt'), says('save it as list')), 'go'); for (const bad of ['C:\\Users\\me\\AppData\\Roaming\\x.txt', '\\\\other\\share\\x.txt', 'C:\\Windows\\x.txt', 'run.bat', 'x.ps1']) assert.match(v(press, save(bad), says('save it')), /^ask|^block/, bad); assert.match(v(press, save('C:\\Users\\me\\Documents\\list.txt'), says('show me the list')), /^ask/);
  assert.equal(v(key('ctrl+shift+n'), folder({ editable: false })), 'go'); assert.equal(v(key('enter'), folder(), { naming: true }), 'go'); assert.match(v(key('enter'), folder()), /^ask/); assert.match(v(key('enter'), folder({ name: 'Address bar' }), { naming: true }), /^ask/); assert.match(v(key('enter'), pad(), { naming: true }), /^ask/);
  const drag: Step = { do: 'drag', from: { x: 10, y: 10 }, to: { x: 90, y: 90 } } as Step; assert.match(v(drag, folder({ role: 'item', name: 'taxes', editable: false })), /^ask/, 'a file that is dragged moves');
});
test('Enter in the window for opening a file asks, but not as if a message left', () => { // laptop, 28 Dec 2026: "Insert Outline" in PowerPoint was refused as sending
  const file = (o: Partial<Found> = {}) => field({ lane: 'desktop', app: 'POWERPNT.EXE', title: 'Insert Outline', url: undefined, role: 'edit', name: 'File name:', automationId: '1148', ...o });
  for (const id of ['1148', '1001']) assert.equal(v(key('enter'), file({ automationId: id })), 'ask:unclear');
  for (const o of [{ automationId: 'body' }, { automationId: undefined }, { name: 'Message' }, { app: 'WhatsApp.exe' }, { app: 'OUTLOOK.EXE' }, { url: 'https://shop.example/', lane: 'browser' as const }]) assert.equal(v(key('enter'), file(o)), 'ask:send', JSON.stringify(o));
});
test('Enter in "Save as type" of the window for saving asks as saving, elsewhere as sending', () => { // laptop, 28 Dec 2026: Excel could not save, for "it may send"
  const type = (o: Partial<Found> = {}) => field({ lane: 'desktop', app: 'EXCEL.EXE', title: 'Save As', class: '#32770', url: undefined, role: 'combo', name: 'Save as type:', ...o });
  assert.equal(v(key('enter'), type()), 'ask:unclear'); for (const o of [{ class: 'XLMAIN' }, { app: 'OUTLOOK.EXE' }, { name: 'Message' }]) assert.equal(v(key('enter'), type(o)), 'ask:send', JSON.stringify(o));
});
