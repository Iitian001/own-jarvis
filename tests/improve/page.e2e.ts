import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { inspect, pageHash, readManifest } from '../../scripts/versions.mjs';
import { call, checkout, lab, plays, YES } from './lab.ts';

/** The everyday case for a page: how it looks changes, from the wish to a finished version, with the real page build. */
const VIEW = 'web/src/views/reminders/view.tsx', IMPORT = "import { Empty, Loading, Page, Sure, Trouble, useLoad } from '../../parts/ui.tsx';", OLD = '<b>{j.title}</b><p>';
const goal = { kind: 'test' as const, text: 'A reminder for the next hour stands out.' }, idea = { title: 'Show what comes soon', words: 'I want to see at once which reminder comes soon', goal };
const steps = [call('code_edit', { path: VIEW, old: IMPORT, new: `${IMPORT}\nimport './reminders.css';` }), call('code_edit', { path: VIEW, old: OLD, new: '<b>{j.title}</b><Soon at={j.nextAt} now={Date.now()} /><p>' }),
  call('code_edit', { path: VIEW, old: '\nexport ', new: "\n/** Says when something comes within the hour. */\nexport const Soon = ({ at, now }: { at?: number | null; now: number }) => (at && at > now && at - now < 36e5 ? <span className=\"v-reminders-soon\">Soon</span> : null);\nexport " }), call('code_write', { path: 'web/src/views/reminders/reminders.css', text: '.v-reminders-soon{padding:2px 8px;border-radius:8px;font-weight:700}\n' }),
  call('code_write', { path: 'tests/improved/soon.test.tsx'.replace('.tsx', '.ts'), text: `import assert from 'node:assert/strict';\nimport { test } from 'node:test';\nimport { createElement } from 'react';\nimport { renderToStaticMarkup } from 'react-dom/server';\nimport * as view from '../../web/src/views/reminders/view.tsx';\ntest('only what comes within the hour stands out', () => { const show = (at: number): string => renderToStaticMarkup(createElement(view.Soon, { at, now: 1000 })); assert.match(show(2000), /Soon/); assert.equal(show(9e9), ''); });\n` }), call('code_check', {}), { text: 'A reminder that comes within the hour now says "Soon".' }];

test('a page change: the wish, the checks, one yes, the page is built, a version is ready; a second wish has to wait', async () => {
  const home = checkout({ page: true }), l = await lab({ home, root: home }); try {
    l.plan.script(plays([steps], [YES])); const id = l.i.create(idea); for (const r of await Promise.all([1, 2].map((n) => l.page.api('POST', '/api/improve/updates', { words: `please do another thing ${n}` })))) assert.equal(r.status, 409); // never two at a time
    const r = await l.until(id, 'ready'); assert.equal(r.files.length, 3); await l.answer(true); const w = await l.until(id, 'waiting', 100_000); assert.ok(w.checks.some((c) => c.name === 'Page is built' && c.ok));
    const m = readManifest(l.dir, 1)!, dist = path.join(l.dir, '1/web/dist'); assert.equal(m.page, pageHash(dist)); assert.equal(inspect(home, l.dir, 1), null); assert.ok(fs.readdirSync(path.join(dist, 'assets')).some((f) => f.endsWith('.css') && fs.readFileSync(path.join(dist, 'assets', f), 'utf8').includes('v-reminders-soon')));
  } finally { await l.end(); }
});
