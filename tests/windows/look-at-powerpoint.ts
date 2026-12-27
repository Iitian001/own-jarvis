// Real Windows only, on the owner's laptop too. It ONLY LOOKS: nothing is opened, typed or clicked.
// How does the real PowerPoint call the text fields of a slide, and may the helper write into them? Documentation does not say (server/fastlane/slides.ts guesses).
//   1. Open PowerPoint, choose "Blank Presentation" and click into the title of the first slide.
//   2. node --import tsx tests/windows/look-at-powerpoint.ts     and within 10 seconds click on PowerPoint again.
// It looks only at a new, unnamed presentation, and prints names, kinds and ids of its parts. What is written in them is never printed, only how long it is.
import '../home.mjs'; // first: a home in the temporary folder for this test, and the guard in front of the owner's real one
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Hands } from '../../server/screen/hands.ts';
import { announce, lastWords, reason, rest, type Status, Tally } from './lib/laptop.ts';

if (process.platform !== 'win32') { console.log('SKIP: this needs real Windows. This computer is', process.platform); process.exit(0); }
const tally = new Tally('look-at-powerpoint.ts'), h = new Hands({ bin: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../native/bin') }), sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
type Item = [number, string, string, string, string, number, number, number, number, number, string?]; const IDS = /^(Bold|Italic|Underline|FontSize|FontSizeIncrease|FontColorPicker|SlideNewGallery|DuplicateSelectedSlides|PictureInsertFromFilePowerPoint|TableInsertGallery|SlideShowFromBeginning|Tab\w+)$/;
lastWords(tally, () => { h.close(); });
announce('look-at-powerpoint.ts', { about: 'half a minute', does: 'I only look at the new, empty presentation you bring to the front, and print how its parts are called. I press nothing and type nothing.' });
try {
  await h.ensure(); await h.ask('task', { on: true }); await h.ask('watch', { on: true }); console.log('Click on PowerPoint now, into the title of the empty first slide.'); let r: Record<string, unknown> | undefined;
  for (let i = 0; i < 60 && !r; i++) { await sleep(500); const l = await h.ask('list', { items: true, max: 1 }); if (/^powerpnt\.exe$/i.test(String(l.app))) { await rest(() => h.ask('status') as Promise<Status>, { most: 15_000 }); r = await h.ask('list', { items: true, max: 600 }); } }
  if (!r) { console.log('PowerPoint did not come to the front within 30 seconds, so I looked at nothing.'); tally.add('one look at PowerPoint', 'skipped', 'it did not come to the front'); }
  else if (!/^\W*pr\p{L}+ ?\d+\b/iu.test(String(r.title))) { console.log('This is not a new, unnamed presentation, so I did not print anything. Please open a blank one.'); tally.add('one look at PowerPoint', 'skipped', 'it was not a blank presentation'); }
  else {
    console.log(`window class: ${String(r.class ?? '')}, parts: ${(r.items as Item[]).length}`);
    for (const [, role, name, value, state, flags, , , , , aid] of r.items as Item[]) if (/^(edit|document|image|table|custom|pane)$/.test(role) || (/^(item|tab)$/.test(role) && /\p{L}+ \d+/u.test(name) && !/\.pptx?$/i.test(name)) || IDS.test(aid ?? '') || /\d+ \p{L}+ \d+/u.test(name)) console.log(`${role} | name "${name.slice(0, 80)}" | id "${aid ?? ''}" | state "${state}" | focus ${!!(flags & 1)} | read only ${!!(flags & 32)} | text ${!!(flags & 64)} | ${value.length} letters in it`);
    console.log('Copy all of this and send it to Claude.'); tally.add('one look at PowerPoint', 'ok');
  }
} catch (e) { tally.add('one look at PowerPoint', 'failed', reason(e)); } finally { h.close(); }
tally.print();
