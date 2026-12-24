import { FakeOwner, keycode, Windows } from '../src/x11.ts'; import { createRequire } from 'node:module';
const w = new Windows(); const d = w.list().find(x => /Wine|jv/i.test(x.title)); console.log(w.list()); if (d) await w.activate(d.id);
const o = new FakeOwner(); for (let i = 0; i < 8; i++) { o.nudge(3, 2); await new Promise(r => setTimeout(r, 30)); } o.tap(keycode(0xff1b)); await new Promise(r => setTimeout(r, 100));
