import { Windows } from '../src/x11.ts'; import { readApp, asText, press, write } from '../src/atspi.ts';
const w = new Windows(); const win = w.list().find(x => x.title === 'Demo Notes')!; const T: number[] = []; let ns = readApp(win.pid);
for (let i = 0; i < 30; i++) { const t = performance.now(); ns = readApp(win.pid); T.push(performance.now() - t); } T.sort((a, b) => a - b);
console.log(asText(ns)); console.log('nodes', ns.length, 'chars', asText(ns).length, 'read p50', T[15]!.toFixed(2), 'p95', T[28]!.toFixed(2), JSON.stringify(ns.slice(0, 5).map(n => n.rect)));
let t = performance.now(); console.log('press', press(ns.find(n => n.name === 'Save')!), (performance.now() - t).toFixed(2)); t = performance.now(); console.log('write', write(ns.find(n => n.name === 'Title')!, 'Milk éè 你好'), (performance.now() - t).toFixed(2));
