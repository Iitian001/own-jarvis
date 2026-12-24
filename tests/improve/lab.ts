/** TESTS ONLY: the real improver on a copy of this checkout with only a few tests, the real brain, and a model that says what the test wants. */
import fs from 'node:fs';
import path from 'node:path';
import { copySource } from '../../scripts/versions.mjs';
import { Improver, type ImproverOptions } from '../../server/improve/improver.ts';
import { improveModule } from '../../server/improve/module.ts';
import type { ImproveStatus, ImproveUpdate } from '../../shared/index.ts';
import { rig } from '../brain/rig.ts';
import type { Seen, Step } from '../fake-model/server.ts';
import { tempDir } from '../helpers.ts';
import { REPO, wait } from './small.ts';

/** A checkout of its own: real code, few tests, and no page to build, so a whole update takes seconds. */
/** Another folder to copy from, for when somebody is working in this one. */
const FROM = process.env.JARVIS_LAB_FROM ?? REPO;
export function checkout(o: { page?: boolean } = {}): string {
  const home = path.join(tempDir(), 'jarvis'); copySource(FROM, home, REPO); fs.rmSync(path.join(home, 'tests'), { recursive: true }); if (!o.page) fs.rmSync(path.join(home, 'web/vite.config.ts'));
  for (const [f, t] of Object.entries({
    'tests/attack/stop.test.ts': `import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { instant } from '../../server/fastlane/grammar.ts';\nconst c = { apps: [], open: [], people: () => [], files: [] };\ntest('stop always stops', () => { for (const s of ['stop', 'halt', 'cancel']) assert.equal(instant(s, c)?.kind, 'stop'); });\n`,
    'tests/fastlane/known.test.ts': `import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { instant } from '../../server/fastlane/grammar.ts';\nconst c = { apps: [], open: [], people: () => [], files: [] };\ntest('show the desktop still works, and nonsense does nothing', () => { assert.equal(instant('show the desktop', c)?.kind, 'do'); assert.equal(instant('hide nothing at all', c), null); });\n`,
    'tests/core/clean.test.ts': `import assert from 'node:assert/strict';\nimport { test } from 'node:test';\ntest('no key of the owner is in reach', () => { assert.equal(process.env.OPENAI_API_KEY, undefined); assert.equal(process.env.MY_SECRET, undefined); assert.match(String(process.env.JARVIS_DATA), /jarvis-trial-/); assert.match(String(process.env.HOME), /jarvis-trial-/); });\n`,
  })) { fs.mkdirSync(path.dirname(path.join(home, f)), { recursive: true }); fs.writeFileSync(path.join(home, f), t); }
  return home;
}
export const GRAM = 'server/fastlane/grammar.ts', LINE = 'if (R(/^(?:show|go to) (?:the |me the )?desktop$/))', ADDED = "if (R(/^hide (?:all|everything)$/)) return one([{ do: 'window', what: 'desktop' }], 'window');\n  ";
export const newTest = (extra = ''): string => `import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { instant } from '../../server/fastlane/grammar.ts';\nconst c = { apps: [], open: [], people: () => [], files: [] };\ntest('hide everything shows the desktop at once', () => { assert.deepEqual(instant('hide everything', c), instant('show the desktop', c)); });\n${extra}`;
export const call = (name: string, args: unknown): Step => ({ toolCalls: [{ name, args }] });
export const GOOD: Step[] = [call('code_search', { text: 'desktop$/' }), call('code_edit', { path: GRAM, old: LINE, new: ADDED + LINE }), call('code_write', { path: 'tests/improved/hide.test.ts', text: newTest() }), call('code_check', {}), { text: 'You can now say "hide everything" and I do it at once.' }];
export const YES: Step = { text: JSON.stringify({ ok: true, does: '"Hide everything" now shows the desktop at once.', problems: [] }) };
/** rounds: what the coder does in its first, second, ... round. reads: what the second reader says each time. */
export type Play = ((r: Seen, n: number) => Step | undefined) & { rounds: () => number; reads: () => number };
export function plays(rounds: Step[][], reads: Step[] = [YES]): Play {
  let round = -1, read = 0; const f = (r: Seen): Step | undefined => {
    if (JSON.stringify(r.body).includes('You are the second reader')) return reads[Math.min(read++, reads.length - 1)];
    if (!r.toolNames.includes('code_edit')) return undefined; if (!r.toolOutputs.length) round++; const steps = rounds[Math.min(round, rounds.length - 1)]!; return steps[Math.min(r.toolOutputs.length, steps.length - 1)];
  };
  return Object.assign(f, { rounds: () => round + 1, reads: () => read });
}
export const IDEA = { title: 'Understand "hide everything" at once', words: 'hide everything', goal: { kind: 'sentence' as const, sentences: ['hide everything'], text: 'This sentence is understood at once.' }, was: '2.4 s' };

export async function lab(o: Partial<ImproverOptions> = {}) {
  const home = o.home ?? checkout(); let i!: Improver; const r = await rig({ extra: [improveModule({ home, root: home, version: 0, starter: true, quietMs: 0, tickMs: 100, ...o }, (x) => { i = x; })] });
  const get = () => (r.page.api<ImproveStatus>('GET', '/api/improve')).then((x) => x.body), one = async (id: string) => (await get()).updates.find((u) => u.id === id)!;
  const until = async (id: string, state: ImproveUpdate['state'], ms = 60_000): Promise<ImproveUpdate> => { let u!: ImproveUpdate; try { await wait(async () => { u = await one(id); if (u.state !== state && ['failed', 'dropped', 'returned', 'done'].includes(u.state)) throw new Error(`it became ${u.state}: ${u.error}`); return u.state === state; }, `state ${state}`, ms); } catch (e) { throw new Error(`${(e as Error).message}; now ${u?.state} ${u?.doing ?? ''} ${u?.error ?? ''} ${JSON.stringify(u?.paused ?? '')} ${JSON.stringify(u?.checks ?? '')}`); } return u; };
  const answer = async (yes: boolean): Promise<import('../../shared/index.ts').Approval> => { await wait(() => r.app.core.gate.open().length > 0, 'a question'); const a = r.app.core.gate.open()[0]!; r.app.core.gate.answer(a.id, a.digest, yes, 'click', false); return a; };
  return { ...r, home, i, dir: path.join(r.app.dir, 'versions'), get, one, until, answer };
}
