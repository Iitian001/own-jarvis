/**
 * "There is a poster on my wall. Paint it." From the owner's voice to the finished picture, filmed in one piece:
 *   node --import ./tests/home.mjs --import tsx tests/stage/wall.ts WALL.jpg "x,y x,y x,y x,y" OUT.mp4 "the order"
 * Real here: the voice in the microphone, hearing it, the page, the rules of the camera, the picture taken, finding the edges, reading the shapes and colours, and every move of the painter.
 * Stands in: the camera shows WALL.jpg, a practice AI says roughly (some percent off) where the poster hangs, and the practice Paint of tests/poster draws. TESTS ONLY.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { JarvisModule } from '../../server/core/module.ts';
import { screenModule as makeScreen } from '../../server/screen/module.ts';
import type { Msg } from '../../server/screen/hands.ts';
import { FakeModel } from '../fake-model/server.ts';
import { pairedPage, tempDir, testApp } from '../helpers.ts';
import { FakePaint } from '../poster/fake-paint.ts';
import { Chrome } from './chrome.ts';
import { Film } from './film.ts';
import { nap, Screen } from './screen.ts';
import { Owner, Sound } from './sound.ts';

const [wall, where, out, order = 'Jarvis, there is a picture on my wall. Paint it in Paint.'] = process.argv.slice(2); if (!wall || !where || !out) throw new Error('WALL.jpg "x,y x,y x,y x,y" OUT.mp4');
const ON = 'Jarvis, turn on the camera.', models = process.env.STAGE_MODELS!, dist = process.env.JARVIS_TEST_DIST!, SIDE = 620, work = tempDir(), log = (s: string): void => console.log(`${((Date.now() - T0) / 1000).toFixed(1)} s  ${s}`), T0 = Date.now();
/** The practice Paint, and where its mouse is. */
class Shown extends FakePaint { mouse: [number, number] = [960, 500]; down = 0; override async do(steps: Msg[], m?: Msg): Promise<Msg> { for (const s of steps) { const p = s.do === 'drag' ? s.to : s.x !== undefined ? [s.x, s.y] : undefined; if (p) { this.mouse = p as [number, number]; this.down++; } } return super.do(steps, m); } }
const d = new Shown(false); d.british = true;

/* ---- the window of the practice Paint ---- */
const page = `<!doctype html><meta charset=utf-8><title>Practice Paint</title><style>*{box-sizing:border-box}body{margin:0;background:#e6e9ee;font:14px system-ui,sans-serif;color:#222;overflow:hidden;height:100vh;display:flex;flex-direction:column}
#t{display:flex;gap:8px;align-items:center;padding:10px 16px;background:#f7f8fa;border-bottom:1px solid #cdd2da}#t b{font-weight:600;margin-right:18px}#t span{padding:7px 13px;border-radius:7px;border:1px solid transparent}#t span.on{background:#dbe9ff;border-color:#8fb6f5}#c{width:34px;height:34px;border-radius:50%;border:2px solid #fff;outline:1px solid #99a;margin-left:auto}#h{font:13px ui-monospace,monospace;width:70px}
#s{flex:1;position:relative}canvas{position:absolute;background:#fff;box-shadow:0 2px 14px #0003}#m{position:absolute;width:22px;height:22px;transition:transform 60ms linear;z-index:3}</style>
<div id=t><b id=n></b>${['Brush', 'Text', 'Rectangle', 'Oval', 'Polygon'].map((x) => `<span>${x}</span>`).join('')}<i id=c></i><i id=h></i></div><div id=s><canvas id=p></canvas><canvas id=o style="background:none;box-shadow:none"></canvas><svg id=m viewBox="0 0 22 22"><path d="M2 1l15 11-7 1-4 7z" fill="#fff" stroke="#000" stroke-width="1.4"/></svg></div>
<script>const $=(i)=>document.getElementById(i),p=$('p'),o=$('o');let W=0,H=0,k=1,x0=0,y0=0;async function go(){try{const r=await fetch('/now'),s=JSON.parse(r.headers.get('x-s')),b=new Uint8Array(await r.arrayBuffer());if(s.w!==W||s.h!==H){W=s.w;H=s.h;for(const c of [p,o]){c.width=W;c.height=H}const a=$('s').getBoundingClientRect();k=Math.min((a.width-36)/W,(a.height-36)/H);x0=(a.width-W*k)/2;y0=(a.height-H*k)/2;for(const c of [p,o])Object.assign(c.style,{width:W*k+'px',height:H*k+'px',left:x0+'px',top:y0+'px'})}
if(b.length){const n=b.length/3/W,i=new ImageData(W,n);for(let a=0,c=0;a<b.length;a+=3,c+=4){i.data[c]=b[a];i.data[c+1]=b[a+1];i.data[c+2]=b[a+2];i.data[c+3]=255}p.getContext('2d').putImageData(i,0,s.y)}
const g=o.getContext('2d');g.clearRect(0,0,W,H);if(s.poly){g.beginPath();s.poly.forEach((q,i)=>i?g.lineTo(...q):g.moveTo(...q));g.strokeStyle='#2f7bff';g.lineWidth=3;g.stroke()}$('n').textContent=s.name;$('h').textContent=s.c;$('c').style.background=s.c;document.querySelectorAll('#t span').forEach((e)=>e.className=e.textContent===s.tool?'on':'');const X=Math.max(0,Math.min($('s').clientWidth-20,x0+s.m[0]*k)),Y=Math.max(-40,Math.min($('s').clientHeight-20,y0+s.m[1]*k));$('m').style.transform='translate('+X+'px,'+Y+'px)'}catch{}setTimeout(go,45)}go()</script>`;
let last = new Uint8Array(0);
const server = http.createServer((q, r) => {
  if (q.url === '/blank') { r.writeHead(200, { 'content-type': 'text/html' }).end('<title>Jarvis</title><body style="background:#0b0d12">'); return; } if (q.url !== '/now') { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }).end(page); return; }
  const { w, h, data } = d.pic, row = w * 3, x = d as unknown as { at: [number, number]; z: number }, s: Record<string, unknown> = { w, h, y: 0, name: `${d.file ? path.basename(d.file.replaceAll('\\', '/')) : 'Untitled'} - practice Paint`, tool: d.tool, c: d.colors[1], poly: d.poly, m: [(d.mouse[0] - x.at[0]) / x.z, (d.mouse[1] - x.at[1]) / x.z] };
  let a = 0, b = h; if (last.length === data.length) { const same = (y: number): boolean => Buffer.compare(data.subarray(y * row, (y + 1) * row), last.subarray(y * row, (y + 1) * row)) === 0; while (a < b && same(a)) a++; while (b > a && same(b - 1)) b--; } const part = Buffer.from(data.subarray(a * row, b * row)); if (part.length) last = data.slice(); s.y = a; r.writeHead(200, { 'x-s': JSON.stringify(s) }).end(part);
}); await new Promise<void>((ok) => { server.listen(0, '127.0.0.1', ok); }); const paintUrl = `http://127.0.0.1:${(server.address() as { port: number }).port}/`;

/* ---- the practice AI: it sees the camera's picture and answers as a model would, some percent beside the true corners ---- */
const fake = await new FakeModel().start(), px = where.split(/\s+/).map((c) => c.split(',').map(Number) as [number, number]), off = [[1.6, -1.3], [-1.8, 1.7], [1.2, 1.9], [-1.5, -1.6]], corners = px.flatMap(([x, y], i) => [(x / 1280) * 100 + off[i]![0]!, (y / 720) * 100 + off[i]![1]!].map((v) => +v.toFixed(1))), care = JSON.parse(process.env.CARE ?? '[]') as number[][]; let answered = '';
fake.script((r) => { if (JSON.stringify(r.body).includes('Painted and saved')) return { text: 'Your picture is painted.' }; const seen = JSON.stringify(r.body).includes('image'); answered = seen ? 'with a picture' : 'WITHOUT a picture'; return seen ? { text: 'I see it. I start painting.', toolCalls: [{ name: 'paint_what_you_see', args: { name: process.env.NAME ?? 'From my wall', corners, of: 'flat', detail: process.env.DETAIL ?? 'finest', care } }] } : { text: 'I got no picture.' }; });

process.env.HOME = path.join(work, 'home'); for (const f of ['Pictures', 'Documents', 'Desktop', 'Downloads']) fs.mkdirSync(path.join(process.env.HOME, f), { recursive: true });
const screen = await Screen.open(work, [1920, 1080], SIDE, undefined, true), ends: (() => unknown)[] = [() => screen.close(), () => server.close(), () => fake.stop()]; let bad = 1;
try {
  const sound = await Sound.open(screen, path.join(work, 'sound')), voices = process.env.STAGE_VOICES ?? path.join(work, 'voices'), owner = new Owner(voices, models); await owner.learn([ON, order]);
  const paint = new Chrome(screen, path.join(work, 'paint'), [`--app=${paintUrl}`, '--window-position=0,0', `--window-size=${1920 - SIDE},${1080 - screen.low}`]), jarvis = new Chrome(screen, path.join(work, 'jarvis'), ['--class=JarvisPage', `--app=${paintUrl}blank`, '--autoplay-policy=no-user-gesture-required', '--use-fake-ui-for-media-stream', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', `--window-position=${1920 - SIDE},0`, `--window-size=${SIDE},1080`]); ends.push(() => paint.close(), () => jarvis.close());
  const opens = d.on1['app:Paint']!; d.on1['app:Paint'] = (x) => { opens(x); void paint.open(); };
  const root = path.resolve(import.meta.dirname, '../../server'), mods: JarvisModule[] = []; for (const f of fs.readdirSync(root).sort()) { const m = path.join(root, f, 'module.ts'); if (f !== 'core' && fs.existsSync(m)) mods.push(f === 'screen' ? makeScreen({ hands: () => d }) : ((await import(pathToFileURL(m).href)) as { default: JarvisModule }).default); }
  const kept = path.join(work, 'models'); fs.mkdirSync(kept); for (const m of fs.readdirSync(models)) if (fs.statSync(path.join(models, m)).isDirectory()) fs.symlinkSync(path.join(models, m), path.join(kept, m));
  const app = await testApp(mods, path.join(work, 'data'), { webDist: dist, modelsDir: kept }), own = await pairedPage(app); ends.push(() => app.close()); const { api } = own, events = await own.open();
  await api('PATCH', '/api/settings', { owner: { name: 'Sam', place: '', language: 'en' }, look: { quality: 'low' }, voice: { sttModel: 'moonshine-base', voiceId: 'jarvis', speakReplies: false } });
  const prov = await api<{ id: string }>('POST', '/api/providers', { label: 'Practice AI', kind: 'openai-chat', baseUrl: fake.url, key: 'test-key', models: { fast: 'fake-fast', smart: 'fake-smart', vision: 'fake-smart' } }); await api('POST', `/api/providers/${prov.body.id}/test`);
  app.core.bus.onAny((e) => { if (e.type === 'chat.message') log(`${e.message.role}: ${e.message.text.slice(0, 160)}`); else if (e.type === 'camera' || e.type === 'notice' || e.type === 'approval.request') log(JSON.stringify(e).slice(0, 220)); });
  await jarvis.open(); for (let i = 0; !jarvis.tabs.length; i++) { if (i > 200) throw new Error('No window of Jarvis.'); await nap(50); } const t = jarvis.tabs[0]!.session, dt = jarvis.tools!;
  // The laptop has no camera here: the page gets the wall, held in a hand that is not quite still.
  await dt.ask('Page.enable', {}, t); await dt.ask('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{const g=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);navigator.mediaDevices.getUserMedia=async(c)=>{if(!c.video)return g(c);const b=Uint8Array.from(atob(${JSON.stringify(fs.readFileSync(wall).toString('base64'))}),(x)=>x.charCodeAt(0)),i=await createImageBitmap(new Blob([b])),k=document.createElement('canvas');k.width=1280;k.height=720;const x=k.getContext('2d'),t0=performance.now();const s=k.captureStream(15),d=()=>{if(s.getVideoTracks()[0].readyState!=='live')return;const t=(performance.now()-t0)/1000;x.drawImage(i,-8+4*Math.sin(t*.9),-5+3*Math.sin(t*1.3),1296,729);setTimeout(d,66)};d();return s}})()` }, t);
  await dt.ask('Page.navigate', { url: app.link() }, t); for (let i = 0; !(await dt.value<boolean>(t, `!!document.querySelector('.composer .mic')`)); i++) { if (i > 200) throw new Error('The page of Jarvis did not open.'); await nap(100); }
  await api('POST', '/api/voice/download', {}); await nap(1500); const state = async (): Promise<string> => (await api<{ status?: { state?: string } }>('GET', '/api/voice')).body.status?.state ?? '', press = (): Promise<unknown> => dt.value(t, `document.querySelector('.composer .mic').click()`); await press();
  for (let i = 0; !/^(waiting|listening)$/.test(await state()); i++) { if (i > 600) throw new Error(`Jarvis does not listen: ${await state()}`); if (i && i % 100 === 0 && (await state()) === 'off') await press(); await nap(100); } log('listens'); await screen.tool('xdotool', ['mousemove', '1919', '1079']);
  const film = await Film.start(screen, out, 20); ends.push(() => film.stop()); await nap(1800); const from = Date.now(); log('SAY camera'); await sound.say(owner.line(ON)); await events.waitFor('camera', (e) => e.state.on, 15_000); await nap(3200);
  log('SAY order'); const said = await sound.say(owner.line(order)); if (!said) throw new Error('not said'); const t1 = Date.now(); let first = 0; const see = setInterval(() => { if (!first && d.poly) { first = Date.now(); log(`first corner ${((first - t1) / 1000).toFixed(1)} s after the last word`); } }, 20);
  const end = await events.waitFor('turn.end', (e) => /painted/i.test(e.text ?? ''), Number(process.env.LONGEST ?? 1_500_000)); clearInterval(see); log(`done ${((Date.now() - t1) / 1000).toFixed(1)} s after the last word; ${answered}; ${end.reason}; spoiled ${JSON.stringify(d.spoiled)}; clicks ${d.log.length}`); await nap(3500); await film.stop(); void from;
  const dir = path.join(process.env.HOME, 'Pictures', 'Jarvis'); for (const f of fs.readdirSync(dir)) { fs.copyFileSync(path.join(dir, f), out.replace(/\.mp4$/, '.png')); log(`saved ${f}`); } fs.writeFileSync(out.replace(/\.mp4$/, '.json'), JSON.stringify({ film: film.t0, order: t1, first, end: Date.now() })); bad = 0;
} catch (e) { console.error(e); } finally { for (const f of ends.reverse()) await Promise.resolve(f()).catch(() => {}); fs.rmSync(work, { recursive: true, force: true }); } process.exit(bad);
