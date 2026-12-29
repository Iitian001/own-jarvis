/** A website that stands still is a sheet of paper. The check counts what moves while somebody scrolls through a long page, and takes pictures of its middle and end for the testers. */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { tempDir } from '../helpers.ts';
import { tryPage } from '../../server/workshop/check.ts';

if (fs.existsSync('/opt/pw-browsers/chromium')) process.env.JARVIS_CHECK_BROWSER ??= '/opt/pw-browsers/chromium';
const page = (css: string, js = '', n = 10) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Page</title><style>body{margin:0}section{height:420px}${css}</style></head><body>${Array.from({ length: n }, (_, i) => `<section><h2>Part ${i + 1}</h2><p>Words</p></section>`).join('')}<script>${js}</script></body></html>`;
const go = (html: string) => tryPage({ files: { 'index.html': html }, dir: tempDir(), also: [], entry: 'index.html', checks: [], signal: new AbortController().signal, note: () => {} });

test('what moves on a long page is counted, and a short page is left alone', async () => {
  const [still, alive, short] = await Promise.all([go(page('')), go(page('h2,p{opacity:0;transform:translateY(30px);transition:opacity .4s,transform .4s}.in h2,.in p{opacity:1;transform:none}', "const o=new IntersectionObserver(l=>l.forEach(e=>e.target.classList.toggle('in',e.isIntersecting)));document.querySelectorAll('section').forEach(s=>o.observe(s))")), go(page('', '', 1))]);
  assert.equal(still.moves, 0); assert.ok(alive.moves! >= 8, String(alive.moves)); assert.equal(short.moves, undefined); assert.equal(short.more, undefined);
  for (const r of [still, alive]) { assert.equal(r.more?.length, 2); assert.notEqual(r.more![0], r.more![1]); }
});
