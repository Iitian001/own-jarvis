/** docs/VIDEO.md is what a guide by somebody else goes by, so it has to be true. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import * as z from 'zod';
import { lint, PlanInput } from '../../server/video/plan.ts';

const text = fs.readFileSync(new URL('../../docs/VIDEO.md', import.meta.url), 'utf8');
test('both examples are right plans', () => { const l = [...text.matchAll(/```json\n([\s\S]*?)```/g)].map((m) => PlanInput.parse(JSON.parse(m[1]!))); assert.equal(l.length, 2); for (const p of l) lint(p); });
test('every key and every choice of the plan stands in the document', () => {
  const names = new Set<string>(), walk = (s: unknown): void => { if (!s || typeof s !== 'object') return; const o = s as { properties?: object; enum?: unknown[]; const?: unknown }; for (const k of Object.keys(o.properties ?? {})) names.add(k); for (const v of [...(o.enum ?? []), o.const]) if (typeof v === 'string') names.add(v); Object.values(s).forEach(walk); }; walk(z.toJSONSchema(PlanInput, { io: 'input' })); assert.ok(names.size > 70, String(names.size)); assert.deepEqual([...names].filter((n) => !text.includes(`\`${n}\``) && !text.includes(`"${n}"`)), []);
});
