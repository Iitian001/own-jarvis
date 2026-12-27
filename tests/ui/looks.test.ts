import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { dayOf, realPlace, since } from '../../web/src/lib/format.ts';

const css = fs.readFileSync(path.resolve(import.meta.dirname, '../../web/src/tokens.css'), 'utf8');
const lum = (h: string): number => { const v = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)); return .2126 * v[0]! + .7152 * v[1]! + .0722 * v[2]!; };
const ratio = (a: string, b: string): number => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + .05) / (y! + .05); };
test('text can be read in all four themes (WCAG AA)', () => {
  const themes = [...css.matchAll(/\[data-theme=(\w+)\]\{([^}]+)\}/g)]; assert.equal(themes.length, 4);
  for (const m of themes) {
    const t = Object.fromEntries([...m[2]!.matchAll(/--([\w-]+):(#\w{6})/g)].map((x) => [x[1]!, x[2]!]));
    for (const back of ['bg', 'surface', 'raised']) for (const [ink, min] of [['text', 4.5], ['text-2', 4.5], ['text-3', 4.5], ['accent', 4.5], ['attn', 4.5], ['ok', 4.5], ['line-strong', 3]] as const) { const r = ratio(t[ink]!, t[back]!); assert.ok(r >= min, `${m[1]}: ${ink} on ${back} is ${r.toFixed(2)}`); }
    assert.ok(ratio(t['on-accent']!, t.accent!) >= 4.5, `${m[1]}: button`); assert.ok(ratio(t['on-attn']!, t.attn!) >= 4.5, `${m[1]}: warning button`);
  }
});
test('a link whose words name another place shows where it really goes', () => {
  for (const [w, u, r] of [['www.mybank.com', 'https://evil.example/login', 'evil.example'], ['https://mybank.com/login', 'https://mybank.com.evil.example/', 'mybank.com.evil.example'], ['sign in at MyBank.com now', 'https://evil.example/', 'evil.example'], ['help@mybank.com', 'mailto:x@evil.example', 'x@evil.example'], ['mybank.com', 'https://mybank.com@evil.example/', 'evil.example']] as const) assert.equal(realPlace(w, u), r, w);
  for (const [w, u] of [['the BBC', 'https://www.bbc.co.uk/news'], ['bbc.co.uk', 'https://www.bbc.co.uk/'], ['www.bbc.co.uk/news', 'https://news.bbc.co.uk/x'], ['write to me@x.org', 'mailto:me@x.org'], ['Version 3.5 is out', 'https://a.example/'], ['Node.js and notes.pdf', 'https://a.example/'], ['odd', 'mailto:%zz']] as const) assert.equal(realPlace(w, u), undefined, w);
});
test('a card says a day and an age in words, never as a line for machines', () => {
  assert.equal(dayOf('2026-12-28'), 'Mon 28'); assert.equal(dayOf('Tomorrow'), 'Tomorrow'); assert.equal(dayOf(''), '');
  const now = Date.parse('2026-12-27T12:00:00Z'); assert.equal(since('2026-12-27T11:20:00.000Z', now), '40 min ago'); assert.equal(since('2026-12-27T07:00:00Z', now), '5 h ago'); assert.equal(since('2026-12-24T12:00:00Z', now), '3 days ago'); assert.equal(since('2026-12-27T13:00:00Z', now), 'now'); assert.equal(since('last week', now), 'last week');
});
