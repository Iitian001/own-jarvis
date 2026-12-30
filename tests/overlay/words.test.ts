import assert from 'node:assert/strict';
import { test } from 'node:test';
import { barKeys, Settings } from '../../shared/index.ts';
import { overlayWish } from '../../server/overlay/module.ts';
import { isOwnPage } from '../../server/screen/desktop.ts';

test('shortcuts: one spelling, and nothing that types or that Jarvis uses itself', () => {
  assert.equal(barKeys('alt + control + space'), 'Ctrl+Alt+Space'); assert.equal(barKeys('win+shift+f5'), 'Shift+Win+F5');
  for (const bad of ['', 'ctrl+c', 'a', 'ctrl+alt', 'ctrl+alt+f13', 'ctrl+alt+a+b', 'ctrl+alt+del', 'ctrl+alt+y', 'ctrl+alt+j', 'shift+space']) assert.equal(barKeys(bad), undefined, bad);
  assert.deepEqual(Settings.parse({}).overlay, { bar: true, glass: true, pal: true, keys: 'Ctrl+Alt+Space' }); assert.equal(Settings.shape.overlay.safeParse({ keys: 'Ctrl+C' }).success, false);
});
test('sentences: only whole ones about the bar and the glass', () => {
  assert.deepEqual(overlayWish('Jarvis, open the command bar please'), { do: 'show' }); assert.deepEqual(overlayWish('Turn off the glass display.'), { do: 'switch', what: ['glass'], on: false }); assert.deepEqual(overlayWish('switch the command bar on'), { do: 'switch', what: ['bar'], on: true });
  assert.deepEqual(overlayWish('change the command bar shortcut to ctrl alt k'), { do: 'keys', keys: 'Ctrl+Alt+K' }); assert.deepEqual(overlayWish('set the shortcut for the command bar to control plus shift plus space bar'), { do: 'keys', keys: 'Ctrl+Shift+Space' }); assert.deepEqual(overlayWish('change the command bar shortcut to banana'), { do: 'keys', keys: undefined });
  for (const other of ['open the bar chart', 'turn off the light', 'show me glass houses', 'write an email about the command bar', 'open command prompt', 'turn off the display']) assert.equal(overlayWish(other), undefined, other);
});
test('the small Jarvis: hide, show, small and big, and nothing else that sounds like it', () => {
  assert.deepEqual(overlayWish('Jarvis, hide yourself'), { do: 'switch', what: ['pal'], on: false }); assert.deepEqual(overlayWish('show yourself'), { do: 'switch', what: ['pal'], on: true }); assert.deepEqual(overlayWish('turn the small Jarvis off'), { do: 'switch', what: ['pal'], on: false });
  for (const s of ['go small', 'be small please', 'minimize yourself', 'close the big window']) assert.deepEqual(overlayWish(s), { do: 'small' }, s); for (const s of ['go big', 'open the big window', 'show me the main window']) assert.deepEqual(overlayWish(s), { do: 'big' }, s);
  for (const other of ['minimize the window', 'close the window', 'make it small', 'make the text big', 'show me a brain', 'open the window', 'hide the file', 'show me the small picture']) assert.equal(overlayWish(other), undefined, other);
});
test('screen control treats the command bar as our own window', () => {
  assert.equal(isOwnPage({ title: 'Jarvis', app: 'jarvis.exe' }), true);
  assert.equal(isOwnPage({ title: 'Jarvis', app: 'other.exe', class: 'JarvisGlass' }), true);
  assert.equal(isOwnPage({ title: 'Jarvis', app: 'other.exe', class: 'JarvisTop' }), true);
  assert.equal(isOwnPage({ title: 'Notepad', app: 'notepad.exe', class: 'Notepad' }), false);
});
