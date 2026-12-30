/** A sentence with a pause of 250 to 700 ms in its middle, with the real rules behind it: it is never cut in two by the early start. The page is played as it is (web/src/voice/index.ts): the short quiet after 200 ms, the end of a piece after 420 ms, and the melody is wrong every time: it says "over" in the middle. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import type { FastLaneService } from '../../shared/index.ts';
import type { ModuleContext } from '../../server/core/module.ts';
import fastlane from '../../server/fastlane/module.ts';
import { controlOf } from '../../server/screen/control.ts';
import { screenModule } from '../../server/screen/module.ts';
import { VoiceSession } from '../../server/voice/session.ts';
import { testApp } from '../helpers.ts';
import { FakeDesk } from '../screen/fake-desk.ts';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms)), PAUSES = [250, 400, 550, 700];
let app: Awaited<ReturnType<typeof testApp>>, lane: FastLaneService;
before(async () => {
  const d = new FakeDesk(); d.apps.push({ name: 'Paint 3D', target: 'app:Paint 3D' }); d.win('excel.exe', 'Book1 - Excel', [{ ...d.edit('Name Box', 'A1'), aid: 'NameBox' }, { ...d.edit('Formula Bar', ''), aid: 'FormulaBar' }]);
  let ctx!: ModuleContext; app = await testApp([screenModule({ hands: (c) => { ctx = c; return d; } }), fastlane]); const c = controlOf(ctx.services)!; await c.start(); await c.desktop.apps(); lane = ctx.services.get('fastlane'); lane.preview?.('open'); await wait(500);
});
after(() => app.close());
/** What was begun, in order; the ones that were given up for a longer sentence carry a "-". `soon`: what was begun before the last piece was said. `early`: with the early start, or as it was before. */
async function speak(pieces: string[], pause: number, early: boolean, over = true): Promise<{ did: string[]; soon: string[] }> {
  let hold: NodeJS.Timeout | undefined, words = '', from = 0, n = 0, last = false; const did: string[] = [], soon: string[] = [], gone = new Set<number>();
  const s = new VoiceSession({ engines: () => ({ stt: { id: 's', transcribe: async () => words }, tts: { id: 't', speak: async () => ({ samples: new Float32Array(10), rate: 1000 }) }, speak: { voice: 'v', speed: 1 } }), brain: async function* (t, signal) { const i = did.push(t) - 1; if (!last) soon.push(t); signal.addEventListener('abort', () => gone.add(i)); await wait(900); yield 'Done.'; },
    send: () => {}, transcript: () => {}, speech: () => {}, options: () => ({ wakeWord: true, speakReplies: false }), ...(early ? { whole: (t: string) => lane.whole?.(t) } : {}), another: (t) => /^(?:and |then |aur |phir )?(?:open|write|put|type|sort|make|likho)\b/i.test(t) });
  const page = (m: object): void => void s.message({ type: 'voice.page', ...m } as never), frames = (k: number): void => { for (let i = 0; i < k; i++) s.frame(++n, Buffer.alloc(2053).subarray(5)); };
  /** Silence of so many ms, as the page tells of it. true: it was long enough to end the piece. */
  const quiet = async (ms: number): Promise<boolean> => { await wait(200); frames(6); const to = n; page({ do: 'lull', from, to }); if (over) page({ do: 'over', from, to }); await wait(Math.min(ms, 420) - 200); if (ms < 420) return false; frames(7); page({ do: 'segment', from, to: n, acoustic: false, playedMs: 0, over: false, lull: to }); clearTimeout(hold); if (over) page({ do: 'endTurn' }); else hold = setTimeout(() => page({ do: 'endTurn' }), 2500); from = 0; await wait(ms - 420); return true; };
  page({ do: 'listen' }); let ended = true; for (const [i, p] of pieces.entries()) { last = i === pieces.length - 1; words = ended && (over || !i) /* nothing was over yet: the pieces are heard together */ ? p : `${words} ${p}`; if (!from) from = n + 1; clearTimeout(hold); frames(20); page({ do: 'hearing', from }); await wait(120); ended = await quiet(i === pieces.length - 1 ? 500 : pause); }
  await wait(over ? 1950 : 3300); clearTimeout(hold); const l = did.map((t, i) => (gone.has(i) ? `-${t}` : t)); s.close(); return { did: l, soon };
}
/** Orders that must not begin before the owner is through, in both languages. */
const NEVER: string[][] = [['delete', 'the old one'], ['delete the file prices', 'of last year'], ['send it', 'to Ravi'], ['make it bold', 'and red'], ['sort it', 'by price'], ['add up the total', 'of the second column'], ['put 40 in B2', 'and 50 in B3'], ['put 4 in A1', '1'], ['type hello', 'Ravi'], ['save it', 'as trip'], ['close it', 'without saving'], ['undo that', 'and the one before'], ['open', 'the second one'], ['open Paint', '3D'], ['open Word and', 'write dear Priya'], ['open the', 'calculator'], ['open Excel with', 'the trip prices'],
  ['delete karo', 'purani wali file'], ['ise bhej do', 'Ravi ko'], ['bold karo', 'aur red bhi'], ['B1 me 1200 likho', 'aur B2 me 1300'], ['save karo', 'trip naam se'], ['excel aur', 'word kholo'], ['band karo', 'sirf notepad'], ['hata do', 'pehli line']];
for (const pause of PAUSES) test(`with ${pause} ms in the middle nothing that writes, sends, saves, closes or deletes begins early, and it goes as it went before`, { concurrency: true }, async () => {
  await Promise.all(NEVER.map(async (l) => { const both = () => Promise.all([speak(l, pause, true), speak(l, pause, false)]); let [now, was] = await both(); assert.deepEqual(now.soon, was.soon, l.join(' ... '));
    // What began early is judged at once, every time. When an order was dropped is a matter of a few ms: on a busy machine the two may differ, but not three times in a row.
    for (let i = 0; i < 2 && JSON.stringify(now.did) !== JSON.stringify(was.did); i++) { [now, was] = await both(); assert.deepEqual(now.soon, was.soon, l.join(' ... ')); }
    assert.deepEqual(now.did, was.did, l.join(' ... ')); if (pause < 420) assert.deepEqual(now.did, [l.join(' ')]); }));
});
/** What may begin early only brings something to the front. The rest of the sentence is done as well, or the whole of it in its place. The "-" only ends the spoken answer to the first piece: whether its work goes on, and the next one waits for it, is for the chat (tests/brain/another-order.test.ts). */
const MAY: [string[], string[]][] = [[['open Word', 'and write dear Priya'], ['-open Word', 'and write dear Priya']], [['open Excel', 'of last year'], ['-open Excel', 'open Excel of last year']], [['excel kholo', 'aur likho 40'], ['-excel kholo', 'aur likho 40']], [['open Excel', 'no, Word'], ['-open Excel', 'open Excel no, Word']]];
for (const pause of [250, 400]) test(`with ${pause} ms in the middle an order that only shows something begins, and no word after it is lost`, async () => {
  await Promise.all(MAY.map(async ([l, want]) => { const r = await speak(l, pause, true); assert.deepEqual(r.soon.slice(0, 1), [l[0]], l.join(' ... ')); assert.deepEqual(r.did, want, l.join(' ... ')); }));
});
for (const pause of PAUSES) test(`when the melody says rightly that more is coming, ${pause} ms are never the end of a sentence`, async () => {
  await Promise.all(NEVER.filter((l) => l[0] !== 'undo that' /* done at the end of a piece, as before */).map(async (l) => { const r = await speak(l, pause, true, false); assert.deepEqual(r.soon, [], l.join(' ... ')); assert.deepEqual(r.did, [l.join(' ')], l.join(' ... ')); }));
});
