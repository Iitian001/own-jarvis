// A clear, harmless order starts at the first short quiet; speaking on never does a thing twice and never loses a word.
import assert from 'node:assert/strict';
import test from 'node:test';
import type { VoiceTurn } from '../../shared/index.ts';
import { VoiceSession, type SessionDeps } from '../../server/voice/session.ts';

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** An owner who speaks in pieces: say() puts more words into the same breath, quiet() is the short pause with what the melody says about it, end() the long one. */
function owner(extra: Partial<SessionDeps> = {}) {
  let text = '', from = 0, lull = 0, n = 0; const did: string[] = [], sent: VoiceTurn[] = [], gone: string[] = [];
  const s = new VoiceSession({ engines: () => ({ stt: { id: 's', transcribe: async () => text }, tts: { id: 't', speak: async () => ({ samples: new Float32Array(10), rate: 1000 }) }, speak: { voice: 'v', speed: 1 } }), brain: async function* (t, signal) { did.push(t); signal.addEventListener('abort', () => gone.push(t)); await wait(60); yield 'Done.'; },
    send: (e) => sent.push(e), transcript: () => {}, speech: () => {}, options: () => ({ wakeWord: true, speakReplies: false }), whole: (t) => (/^open \w+[.!]?$/i.test(t) ? 'now' : /^sort it[.!]?$/i.test(t) ? 'soon' : undefined), another: (t) => /^(and |then )*(open|write|sort)\b/i.test(t), ...extra });
  const page = (m: object) => s.message({ type: 'voice.page', ...m } as never), frames = (k: number) => { for (let i = 0; i < k; i++) s.frame(++n, Buffer.alloc(2053).subarray(5)); };
  void page({ do: 'listen' });
  return { did, sent, gone, s,
    say: (t: string) => { if (!from) { from = n + 1; text = t; } else text += ` ${t}`; frames(20); void page({ do: 'hearing', from }); },
    quiet: async (over: boolean) => { frames(6); lull = n; void page({ do: 'lull', from, to: lull }); if (over) void page({ do: 'over', from, to: lull }); await wait(8); },
    end: async (hold = false) => { frames(7); void page({ do: 'segment', from, to: n, acoustic: false, playedMs: 0, over: false, lull }); from = 0; await wait(8); if (!hold) { void page({ do: 'endTurn' }); await wait(12); } } };
}
test('a complete order that harms nothing begins at the short quiet, and the long one does nothing more', async () => {
  const o = owner(); o.say('open Excel'); await o.quiet(true); assert.deepEqual(o.did, ['open Excel']); await o.end(); await wait(80); assert.deepEqual(o.did, ['open Excel']); assert.deepEqual(o.gone, []); assert.equal(o.sent.filter((e) => e.do === 'heard').length, 1);
  o.say('open Word'); await o.quiet(true); await o.end(); assert.deepEqual(o.did, ['open Excel', 'open Word'], 'and the next sentence is a new one');
});
test('what is not known to be complete waits for the long silence, and so does what the melody leaves open', async () => {
  const o = owner(); o.say('write dear Priya'); await o.quiet(true); assert.deepEqual(o.did, []); await o.end(); assert.deepEqual(o.did, ['write dear Priya']);
  const q = owner(); q.say('open Excel'); await q.quiet(false); assert.deepEqual(q.did, []); await q.end(true); assert.deepEqual(q.did, ['open Excel'], 'but not for the page to hold the turn open'); void q.s.message({ type: 'voice.page', do: 'endTurn' }); await wait(10); assert.equal(q.did.length, 1);
});
test('speaking on: another order is done after it, more words for the same one replace it, and "stop" stops', async () => {
  const o = owner(); o.say('open Excel'); await o.quiet(true); o.say('and write forty'); await o.quiet(true); await o.end(); assert.deepEqual(o.did, ['open Excel', 'and write forty']);
  const q = owner(); q.say('open trip'); await q.quiet(true); q.say('of last year'); await q.quiet(true); await q.end(); assert.deepEqual(q.did, ['open trip', 'open trip of last year']); assert.deepEqual(q.gone, ['open trip'], 'the half one is given up');
  const z = owner(); z.say('open Excel'); await z.quiet(true); z.say('stop'); await z.end(); assert.deepEqual(z.did, ['open Excel']); assert.deepEqual(z.gone, ['open Excel']); assert.equal(z.sent.filter((e) => e.do === 'heard').at(-1)!.action, 'stop');
  const n = owner(); n.say('open Excel'); await n.quiet(true); n.say(''); await n.quiet(true); await n.end(); assert.deepEqual(n.did, ['open Excel'], 'a cough is no second order');
});
test('a complete order that changes something waits for a second of silence, and not for the 2.5 s of the page', async () => {
  const o = owner(); o.say('sort it'); await o.quiet(true); assert.deepEqual(o.did, []); await o.end(true); assert.deepEqual(o.did, []); await wait(450); assert.deepEqual(o.did, []); await wait(200); assert.deepEqual(o.did, ['sort it']);
  const q = owner(); q.say('sort it'); await q.end(true); await wait(300); q.say('by price'); await wait(500); assert.deepEqual(q.did, [], 'he goes on'); await q.end(); assert.equal(q.did.length, 1);
});
test('nobody who was not spoken to begins anything, and a yes is never taken at the short quiet', async () => {
  const o = owner({ now: () => 1e9 * ++tick }); o.say('open Excel'); await o.quiet(true); assert.deepEqual(o.did, []);
  const q = owner(); q.s.askApproval('a1', 'Delete it?', true); await wait(20); q.say('yes'); await q.quiet(true); assert.ok(!q.sent.some((e) => e.do === 'answer'));
});
let tick = 1;
