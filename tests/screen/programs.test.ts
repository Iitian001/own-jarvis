/** A link or an address that brings a file which can run, or a packed one that can hold such a file, is never followed without the owner's yes. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pressing, review } from '../../server/screen/review.ts';

type Seen = Parameters<typeof pressing>[0];
const link = (href: string, name = 'Download'): Seen => ({ lane: 'desktop', app: 'chrome.exe', title: 'Files', url: 'https://files.example/', role: 'link', name, labels: [name], href, ticket: {} }) as unknown as Seen;
const RUN = ['https://files.example/setup.exe', 'https://files.example/a/Tool.MSI', 'https://files.example/holiday.jpg.exe', 'https://files.example/run.bat?x=1', 'https://files.example/x.js#top', 'https://files.example/all.zip', 'https://files.example/all.7z', 'https://files.example/disk.iso', 'https://files.example/get?file=setup.exe', 'https://files.example/go?to=https%3A%2F%2Fother.example%2Ftool.msi', 'https://files.example/setup%2Eexe', 'https://files.example/setup.exe/', 'https://files.example/setup.exe%20', 'https://files.example/blob/x.ps1'];
const FINE = ['https://files.example/a.pdf', 'https://files.example/photo.jpg', 'https://files.example/clip.mp4', 'https://files.example/news/exe-files-explained', 'https://files.example/', 'https://files.example/learn/zip', 'https://files.example/search?q=exe', 'https://example.com/www.bbc.com', 'https://github.com/a/b/blob/main/x.js', 'https://www.google.com/search?q=node.js', 'https://files.example/what-is-node.js-good-for'];
test('a link to a program or a packed file asks, whatever it is called; a picture, a PDF and a page do not', () => {
  for (const u of RUN) { const v = pressing(link(u, 'Nice photo')); assert.equal(v.level, 'ask', u); assert.match((v as { why: string }).why, /can run|packed/, u); } for (const u of FINE) assert.equal(pressing(link(u)).level, 'go', u);
});
test('the same when the address is opened, also by the owner\'s own macro; the name of the file stands in the question', () => {
  for (const by of ['owner', 'macro', 'model'] as const) for (const u of RUN) { const v = review({ do: 'open', url: u } as never, link(u), { by, ownerText: 'open it', ownPort: 1 } as never); assert.equal(v.level, 'ask', `${by} ${u}`); }
  assert.match((pressing(link('https://files.example/a/Setup.exe')) as { why: string }).why, /Setup\.exe/); assert.equal(review({ do: 'open', url: 'https://files.example/a.pdf' } as never, link('https://files.example/a.pdf'), { by: 'owner', ownerText: '', ownPort: 1 } as never).level, 'go');
});
