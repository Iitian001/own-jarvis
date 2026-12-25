// The council: sides that disagree, facts that are checked, one short verdict.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Swarm } from '../../server/swarm/engine.ts';
import type { Seen, Step } from '../fake-model/server.ts';
import { ended, j, roleOf, until, world } from './kit.ts';

const systemOf = (r: Seen) => String((r.body as { messages: { content: unknown }[] }).messages[0]?.content);
export const seat = (r: Seen): string => { const s = systemOf(r); return s.startsWith('You are the chair of a council of') ? 'seats' : s.startsWith('You sit on a council and') ? 'side' : s.startsWith('You sit on a council. You get') ? 'rival' : s.startsWith('You are the chair of a council. You heard') ? 'judge' : roleOf(r); };
const SIDES = { title: 'A heat pump now?', question: 'Should the owner buy a heat pump this year?', sides: [{ name: 'Buy now', stands_for: 'Buy the heat pump this year.', look_for: 'the alpha power use' }, { name: 'Wait', stands_for: 'Wait two years.', look_for: 'the beta price' }, { name: 'Insulate first', stands_for: 'Make the house warmer first.', look_for: 'the gamma noise' }] };
const FACT: Record<string, object> = { 'Buy now': { text: 'Alpha uses 1,450 kWh per year.', source: 'https://alpha.example/facts', quote: 'The Alpha heat pump uses 1,450 kWh of power per year', date: null }, Wait: { text: 'Beta costs 7,900 euros.', source: 'https://beta.example/facts', quote: 'the Beta heat pump costs 7,900 euros including the fitting work', date: '2026' }, 'Insulate first': { text: 'Gamma saves half of the heating.', source: 'https://gamma.example/facts', quote: 'Gamma saves half of all heating in every home we saw', date: null } };
const page = { 'Buy now': 'https://alpha.example/facts', Wait: 'https://beta.example/facts', 'Insulate first': 'https://gamma.example/facts' } as Record<string, string>;
const who = (r: Seen) => SIDES.sides.find((s) => r.text.includes(`YOUR SIDE: ${s.stands_for}`))!.name;
const VERDICT = { verdict: 'Buy it this year, and take the Beta.', because: 'It costs 7,900 euros with the fitting work [2]. It needs little power [1].', against: 'Prices may fall, and a warmer house needs a smaller pump.', sure: 'medium', changes_if: 'Your house has no insulation.', unknown: ['What a fitter near you asks.'] };
const story = (over: (r: Seen, role: string) => Step | undefined = () => undefined) => (r: Seen): Step => {
  const role = seat(r), o = over(r, role); if (o) return o;
  if (role === 'seats') return j(SIDES);
  if (role === 'side') return r.toolOutputs.length ? j({ summary: `Because of ${who(r)}.`, claims: [FACT[who(r)]], problems: ['I found no prices from this month.'] }) : { toolCalls: [{ name: 'read_page', args: { url: page[who(r)] } }] };
  if (role === 'rival') return j({ summary: 'The weakest is F1.', claims: [], problems: ['F1: a normal home is not this home.'] });
  if (role === 'judge') return j(VERDICT); return j({ ok: true, problems: [] });
};

test('the sides work at the same time, check each other, and one verdict names what speaks against it and what nobody checked', async () => {
  const w = await world({ world: { pages: [], saved: [], slowPageMs: 150 } }); let now = 0, most = 0; const off = w.app.core.bus.on('agent', (e) => { if (/side-/.test(e.agent.id)) { const m = (w.app.ctx.services.get('swarm') as Swarm).get(e.agent.missionId); now = m?.agents.filter((a) => /side-/.test(a.id) && a.state === 'running').length ?? now; most = Math.max(most, now); } });
  try {
    w.fake.script(story()); const swarm = w.app.ctx.services.get('swarm') as Swarm, run = w.app.core.runs.create({ origin: 'owner', title: 't', ownerText: 'ask the council whether I should buy a heat pump' });
    const r = await run.exec({ callId: 'c1', name: 'ask_council', input: { question: 'Should I buy a heat pump this year?' } }); assert.ok(r.ok, JSON.stringify(r)); const id = /Id: ([\w-]+)/.exec(JSON.stringify(r.content))![1]!, m = await ended(() => swarm.get(id)); assert.equal(m.state, 'done', m.error);
    const a = m.answer!; assert.match(a, /\*\*Buy it this year/); assert.match(a, /strongest argument against it[\s\S]*Prices may fall/); assert.match(a, /nobody could check[\s\S]*fitter near you/); assert.match(a, /How sure: \*\*medium/); assert.match(a, /beta\.example/); assert.match(a, /Gamma saves half/, 'the invented quote is listed as not confirmed'); assert.ok(a.indexOf('Gamma saves half') > a.indexOf('nobody could check'));
    assert.deepEqual(m.agents.filter((x) => /side-/.test(x.id)).map((x) => x.name), ['Buy now', 'Wait', 'Insulate first']); assert.equal(most, 3, 'side by side'); assert.equal(m.agents.filter((x) => /rival-/.test(x.id) && x.state === 'done').length, 3);
    // Nobody checks his own facts, and an invented quote reaches the chair only as "not confirmed".
    for (const q of w.fake.requests.filter((x) => seat(x) === 'rival')) { const mine = who(q), text = q.text.split('FACTS OF THE OTHERS')[1]!; assert.ok(!text.includes((FACT[mine] as { text: string }).text)); for (const s of SIDES.sides) if (s.name !== mine) assert.ok(text.includes((FACT[s.name] as { text: string }).text)); }
    const judge = w.fake.requests.find((x) => seat(x) === 'judge')!.text; assert.ok(!judge.split('NOT CONFIRMED')[0]!.includes('Gamma saves')); assert.match(judge, /a normal home is not this home/);
  } finally { off(); await w.end(); }
});
test('without confirmed facts it says that it is only an opinion', async () => {
  const w = await world(); try {
    w.fake.script(story((r, role) => (role === 'side' ? j({ summary: 'I just think so.', claims: [{ text: 'All good.', source: 'https://alpha.example/facts', quote: 'this was never written on that page by anybody', date: null }], problems: [] }) : role === 'judge' ? j({ ...VERDICT, sure: 'high' }) : undefined)));
    const s = w.app.ctx.services.get('swarm') as Swarm, m = await ended(((id) => () => s.get(id))((await s.launch({ goal: 'Should I buy it?', by: 'owner', kind: 'council' })).id)); assert.equal(m.state, 'done', m.error); assert.match(m.answer!, /How sure: \*\*low\*\*.*take it as an opinion/); assert.doesNotMatch(m.answer!, /\*\*high/);
  } finally { await w.end(); }
});
test('a reached limit in the middle waits, and Continue does not ask the first sides again; Stop ends it', async () => {
  const w = await world(); try {
    let full = true; w.fake.script(story((_r, role) => (role === 'rival' && full ? { error: { status: 429, message: 'usage limit reached' } } as Step : undefined))); const s = w.app.ctx.services.get('swarm') as Swarm, id = (await s.launch({ goal: 'Should I buy it?', by: 'owner', kind: 'council' })).id;
    const m = await ended(() => s.get(id)); assert.equal(m.state, 'needs-owner', m.error); full = false; const sides = w.fake.requests.filter((x) => seat(x) === 'side').length; s.resume(id); const n = await ended(() => s.get(id)); assert.equal(n.state, 'done', n.error); assert.equal(w.fake.requests.filter((x) => seat(x) === 'side').length, sides);
    w.fake.script(story((_r, role) => (role === 'judge' ? { chunks: Array.from({ length: 400 }, () => 'x '), gapMs: 50 } : undefined))); const two = (await s.launch({ goal: 'Should I sell it?', by: 'owner', kind: 'council' })).id; await until(() => w.fake.requests.filter((x) => seat(x) === 'judge').length > 1); s.stop(two); assert.equal((await ended(() => s.get(two))).state, 'stopped');
  } finally { await w.end(); }
});
