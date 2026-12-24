// Before/after numbers for a change, run once in the old copy and once in the new one.
//   node --import tsx scripts/measure.mjs bench tests/improved/x.bench.ts   -> {"ms": 1.23}   (the file's default export is called many times)
//   node --import tsx scripts/measure.mjs sentences '["hide everything"]'   -> {"known": [true]}
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const [what, arg] = process.argv.slice(2), load = (f) => import(pathToFileURL(path.resolve(f)).href);
if (what === 'sentences') {
  const { instant } = await load('server/fastlane/grammar.ts'); const nobody = { apps: [], open: [], people: () => [], files: [] };
  console.log(JSON.stringify({ known: JSON.parse(arg).map((s) => instant(s, nobody)?.kind === 'do') }));
} else {
  const f = (await load(arg)).default, times = []; if (typeof f !== 'function') throw new Error('The file has no default export to measure.'); await f(); let n = 1;
  for (;;) { const t = performance.now(); for (let i = 0; i < n; i++) await f(); if (performance.now() - t > 20 || n > 1e6) break; n *= 2; }
  for (let i = 0; i < 25; i++) { const t = performance.now(); for (let k = 0; k < n; k++) await f(); times.push((performance.now() - t) / n); }
  console.log(JSON.stringify({ ms: times.sort((a, b) => a - b)[2] })); // a busy laptop only makes it slower, so the fast ones tell the truth
}
process.exit(0);
