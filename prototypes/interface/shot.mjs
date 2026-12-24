import { createRequire } from 'module'; const { chromium } = createRequire('/')('playwright'); import fs from 'fs';
const [,, out, ...urls] = process.argv; fs.mkdirSync(out, { recursive: true });
const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const u of urls) { const [name, qs, size] = u.split('|'); const [w, h] = (size ?? '1200x1000').split('x').map(Number); const p = await b.newPage({ viewport: { width: w, height: h } }); p.on('console', m => ['error', 'warning'].includes(m.type()) && console.log(name, m.text().slice(0, 700))); p.on('pageerror', e => console.log(name, 'PAGEERR', e.message));
  await p.goto('http://localhost:5199/core.html?' + qs); await p.waitForFunction(() => document.title === 'ready', null, { timeout: 90000 }).catch(e => console.log(name, 'timeout')); await p.screenshot({ path: `${out}/${name}.png`, timeout: 120000 }); await p.close(); }
await b.close();
