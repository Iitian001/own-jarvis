/** What the owner says about Blender, and which steps it becomes. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { amount } from '../../server/blender/orders.ts';
import { instant, windowNames, type Ctx } from '../../server/fastlane/grammar.ts';

const win = (hwnd: string, app: string, title: string): Ctx['open'][number] => ({ hwnd, app, names: windowNames(app, title) }), BL = win('1', 'blender.exe', '(Unsaved) - Blender 5.0'), PAD = win('2', 'notepad.exe', 'Untitled - Notepad');
const at = (...open: Ctx['open']): Ctx => ({ apps: ['Google Chrome', 'Notepad', 'Blender', 'Word', 'Paint'], open, people: () => [], files: [] });
const got = (s: string, x: Ctx = at(BL)): string => { const h = instant(s, x); return !h ? 'model' : h.kind !== 'do' ? h.kind : h.acts.map((a) => (a.do === 'blend' ? (a.order.ask ? 'ASKS ' : '') + a.order.title : a.do)).join(' + '); };
const all = (want: string, ...say: string[]): void => assert.deepEqual(say.map((s) => `${s} -> ${got(s)}`), say.map((s) => `${s} -> ${want}`));

test('adding things, also as the ear writes it', () => {
  all('add a cube', 'add a cube', 'ad a cube', 'add a cute', 'a cube', 'make a cube', 'ek cube banao', 'in Blender add a cube', 'blend her me ek cube banao'); all('add a ball', 'add a ball', 'add a sphere', 'add a bawl', 'ek gola banao', 'add another ball');
  all('add a red ball', 'add a red ball', 'ek laal gola banao'); all('add a monkey', 'add a monkey', 'ek bandar banao'); all('add a plane', 'add a plane', 'add a plain'); all('add text', 'add some text'); all('add a cone', 'add a cone', 'add a corn'); all('add a ring', 'add a donut', 'add a torus');
});
test('moving, sizing and turning, with numbers as words', () => {
  all('move it up 2', 'move it up 2', 'move it up by two', 'move it 2 up', 'isko upar 2 karo', 'move it up to'); all('move it to the left 0.5', 'move it a bit to the left', 'isko thoda baaye karo'); all('move it to the right 3', 'move it right three', 'daaye 3 le jao');
  all('make it bigger', 'make it bigger', 'isko bada karo'); all('make it 2 times as big', 'make it twice as big', 'double it', 'make it two times bigger'); all('turn it 90 degrees', 'turn it by 90 degrees', 'rotate it ninety degrees', 'isko 90 degree ghumao');
  assert.deepEqual(['two and a half', 'one point five', 'ninety', 'forty five', 'half', 'to', 'banana', 'two banana'].map(amount), [2.5, 1.5, 90, 45, 0.5, 2, undefined, undefined]);
});
test('colour, view, animation, picture', () => {
  all('colour it red', 'colour it red', 'color it red', 'make it red', 'paint it red', 'isko laal karo'); all('make it smooth', 'make it smooth', 'shade smooth', 'isko smooth karo'); all('look through the camera', 'look through the camera', 'camera view', 'camera se dekho'); all('look from the top', 'look from the top', 'top view', 'upar se dekho');
  all('show it with colours', 'show the colours', 'show it with colours'); all('play the animation', 'play the animation', 'animation chalao'); all('stop the animation', 'stop the animation', 'animation roko'); all('make a picture', 'render a picture', 'render it');
});
test('surfaces, light, camera, modelling, animation', () => {
  all('make it metal', 'make it metal', 'make it metallic', 'isko steel jaisa banao'); all('make it glass', 'make it of glass', 'make it glass'); all('make it glowing', 'make it glow', 'make it glowing'); all('make the light brighter', 'make the light brighter', 'more light', 'light zyada karo'); all('make the background light blue', 'make the background light blue', 'make the sky light blue');
  all('put the camera where it sees everything', 'point the camera at everything', 'put the camera so that it sees everything'); all('extrude the top by 1', 'extrude the top', 'extrude the top by one', 'pull out the top face by 1'); all('bevel it by 0.1', 'bevel it'); all('subdivide it by 2', 'subdivide it by 2'); all('put 5 in a row', 'make a row of five', 'repeat it 5 times');
  all('mirror it', 'mirror it'); all('add a white light', 'add a white light', 'add a white light to the scene', 'switch on a white light'); all('add stars', 'add stars', 'taare lagao'); all('let the camera fly around it', 'let the camera fly around it', 'fly around everything'); all('make a quick picture', 'render a quick picture', 'quick render'); all('make a planet with a ring', 'build a planet with a ring'); all('save it', 'save it', 'save'); all('save it as "my ship"', 'save it as my ship'); all('join them', 'join them'); all('let it fall', 'let it fall', 'isko girao'); all('let it turn by itself', 'make it spin'); all('make a snowman', 'make a snowman', 'build a snow man', 'ek snowman banao'); all('make a rocket', 'build a rocket', 'ek rocket banao'); all('make a tree', 'make a tree', 'ek ped banao');
});
test('Blender is started new: its start window is closed too; one that is open is only shown', () => {
  const x = { ...at(PAD), apps: ['Blender 4.2 LTS', 'Notepad'] }; assert.deepEqual((instant('open Blender', x) as { acts: { do: string }[] }).acts.map((a) => a.do), ['app', 'blend']); assert.deepEqual((instant('open Blender', { ...at(PAD, BL), apps: ['Blender'] }) as { acts: { do: string }[] }).acts.map((a) => a.do), ['front']);
});
test('several things in one sentence, at most six; and deleting only alone, with a question', () => {
  all('add a ball, move it up 2, colour it red', 'add a ball and move it up 2 and colour it red', 'ek gola banao aur isko upar 2 karo aur isko laal karo'); all('ASKS delete what is selected', 'delete it', 'isko delete karo'); assert.equal(got('add a ball and delete it'), 'add a ball + ASKS delete what is selected', 'the question is one of its own'); assert.ok(!/^delete/.test(got('delete it and quit')));
});
test('it is for Blender only, and what is not explained goes on to the others', () => {
  assert.equal(got('add a cube', at(PAD)), 'model'); assert.equal(got('move it up 2', at(PAD, BL)), 'model'); assert.equal(got('in Blender add a cube', at(PAD, BL)), 'add a cube'); assert.equal(got('add a cube'), 'add a cube');
  all('model', 'add a cube of the kind my boss likes', 'run this script in Blender', 'install the add-on', 'open the python console and type hello', 'move it up a million'); assert.notEqual(got('open blend her', at(PAD)), 'model');
});
