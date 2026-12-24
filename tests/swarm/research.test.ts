import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Meter, Slots } from '../../server/swarm/budget.ts';
import { cleanBody, hasQuote, pageKey, readJson, Findings, sortClaims } from '../../server/swarm/research.ts';

test('quotes: spacing, case and marks do not matter; changed words do', () => {
  const p = 'Sales rose by 12.5 % in\n March 2026 — the “best” month so far, said the company.';
  assert.ok(hasQuote(p, 'sales rose by 12.5% in March 2026')); assert.ok(hasQuote(p, 'Sales rose by 12.5 ... said the company')); assert.ok(!hasQuote(p, 'sales rose by 13.5% in March 2026')); assert.ok(!hasQuote(p, 'said the company ... Sales rose by')); assert.ok(!hasQuote(p, 'best month')); assert.ok(!hasQuote(p, '')); assert.ok(!hasQuote('aleph', '!!!!!!!!!!!!!!!!!!!!!!!!'));
});
test('same page, same source number', () => {
  assert.equal(pageKey('https://www.a.example/x/?utm_source=q#top'), pageKey('http://a.example/x')); assert.notEqual(pageKey('https://a.example/x?id=1'), pageKey('https://a.example/x?id=2'));
  const c = { quote: 'q', date: null, scout: 's', web: true, found: true }; const s = sortClaims([{ ...c, text: 'one', source: 'https://a.example/x' }, { ...c, text: 'two', source: 'https://a.example/x/' }, { ...c, text: 'two', source: 'https://a.example/x' }]); assert.equal(s.sources.length, 1); assert.equal(s.confirmed.length, 2);
});
test('report text cannot load or link to unknown places', () => {
  const src = [{ n: 1, url: 'https://a.example/x', quote: '', date: null, scout: '' }];
  assert.equal(cleanBody('A [1][7] ![i](https://e.example/?q=1) [b](javascript:alert(1)) [ok](https://a.example/x) <script>x</script>\n[r]: https://e.example/z', src), 'A [1] i b [ok](https://a.example/x) x');
});
test('answers are read with or without fences', () => { const v = { summary: 's', claims: [], problems: [] }; assert.deepEqual(readJson(Findings, 'Here:\n```json\n' + JSON.stringify(v) + '\n```'), v); assert.equal(readJson(Findings, '{"summary":1}'), undefined); });
test('budget: eight agents ask at once, only what fits is let in', () => {
  const m = new Meter({ tokens: 1000, toolCalls: 5, wallMs: 1e6, agents: 3, depth: 1 }, { tokens: 0, toolCalls: 0, agents: 0, startedAt: 0 }, () => 1e9, () => {}); const rooms = [];
  for (let i = 0; i < 8; i++) { try { rooms.push(m.reserve(300)); } catch { /* full */ } } assert.equal(rooms.length, 3); rooms[0]!.seen(100); assert.equal(m.left, 100); rooms[0]!.close(150); assert.equal(m.spent.tokens, 150); assert.equal(m.left, 250); assert.throws(() => m.agent(2), /may not/); m.agent(1); m.agent(1); m.agent(1); assert.throws(() => m.agent(1), /No more/);
});
test('slots: waiting work leaves the line when it is stopped', async () => {
  const s = new Slots(() => 1), a = new AbortController(), log: string[] = []; const one = s.run(a.signal, async () => { await new Promise((r) => setTimeout(r, 40)); log.push('one'); }); const stop = new AbortController(), two = s.run(stop.signal, async () => { log.push('two'); }); const three = s.run(a.signal, async () => { log.push('three'); });
  stop.abort(new Error('stop')); await assert.rejects(two, /stop/); await one; await three; assert.deepEqual(log, ['one', 'three']);
});
