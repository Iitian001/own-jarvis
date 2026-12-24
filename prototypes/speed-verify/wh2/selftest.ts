// One command: node selftest.ts        (add --all to also open and close the Windows Settings page)
// Clicks only inside its own practice window. Please keep your hands off the mouse for about 20 seconds: touching it pauses the test, as it should.
import { spawn } from 'node:child_process'
import { writeFileSync } from 'node:fs'
import { cpus, release, arch } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Hands, type Msg } from './client.ts'

const here = dirname(fileURLToPath(import.meta.url)), win = process.platform === 'win32', all = process.argv.includes('--all')
const bin = (n: string) => join(here, 'bin', arch() === 'arm64' && win ? 'arm64' : '.', n)
const run = (n: string, a: string[]) => win ? spawn(bin(n), a, { stdio: ['pipe', 'pipe', 'ignore'], windowsHide: false }) : spawn('wine', [bin(n), ...a], { stdio: ['pipe', 'pipe', 'ignore'] })
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms)), now = () => performance.now()
const rows: { name: string; result: string; p50?: number; p95?: number; note?: string }[] = []
const q = (a: number[], p: number) => +[...a].sort((x, y) => x - y)[Math.min(a.length - 1, Math.floor(a.length * p))].toFixed(2)
type Out = { t?: number[]; note?: string; skip?: string }
async function test(name: string, f: () => Promise<Out | void>) {
  let r: (typeof rows)[0]
  try { const o = await f() ?? {}; r = { name, result: o.skip ? 'SKIP' : 'ok', note: o.skip ?? o.note }; if (o.t?.length) { r.p50 = q(o.t, .5); r.p95 = q(o.t, .95) } } catch (e: any) { r = { name, result: 'FAIL', note: String(e.message).slice(0, 300) } }
  rows.push(r); console.log(`${r.result.padEnd(4)} ${name.padEnd(46)} ${r.p50 != null ? `${r.p50} / ${r.p95} ms` : ''}  ${r.note ?? ''}`)
}
const must = (c: any, m: any) => { if (!c) throw new Error(typeof m === 'string' ? m : JSON.stringify(m, (k, v) => k === 'jpeg' ? v.length : v)) }

const said: { s: string; t: number }[] = []; let bell: (() => void)[] = []
const app = run('testapp.exe', win ? [] : ['--uia'])
app.stdout!.setEncoding('utf8').on('data', d => { for (const s of d.split(/\r?\n/)) if (s) said.push({ s, t: now() }); for (const b of bell.splice(0)) b() })
async function hear(re: RegExp, from: number, ms = 3000) { const end = now() + ms; for (;;) { const x = said.slice(from).find(x => re.test(x.s)); if (x) return x; must(now() < end, `practice window never said ${re}; last: ${said.slice(-3).map(x => x.s).join(' | ')}`); await Promise.race([new Promise<void>(r => bell.push(r)), sleep(50)]) } }
const hwnd = +(await hear(/^hwnd/, 0, 20000)).s.split(' ')[1]
const owner = run('testapp.exe', ['poke', 'x']); const poke = (k: string) => owner.stdin!.write(k + '\n')

const t0 = now(), h = new Hands(bin('jarvis-hands.exe'), win ? undefined : 'wine'), hello = await h.ready, up = now() - t0
const ev: (Msg & { at: number })[] = []; h.on('event', e => ev.push({ ...e, at: now() }))
h.on('fault', e => console.log('helper reported', JSON.stringify(e)))
const times = async (n: number, f: () => Promise<any>) => { const t = []; for (let i = 0; i < n; i++) { const a = now(); await f(); t.push(now() - a) } return t }
/** Asks what approval a step needs, then approves exactly that. Stands in for the owner's click. */
const ok = async (s: Msg) => { const r = (await h.do([s], { dry: true })).dry?.[0]; return r?.ticket ? { ...s, ticket: r.ticket } : s }
const good = async (steps: Msg[], m: Msg = {}) => { const r = await h.do(steps, m); must(r.ok, r); return r }

console.log(`\njarvis-hands ${hello.version} on ${win ? 'Windows ' + release() : 'WINE, NOT WINDOWS'}; numbers are p50 / p95 as seen from Node\n`)
await test('start helper', async () => { must(hello.dpi_v2, 'no per-monitor DPI'); return { t: [up], note: `inside helper ${hello.start_ms.toFixed(1)} ms` } })
await test('message there and back', async () => ({ t: await times(500, () => h.ask('ping')) }))
await h.newTask(); await h.ask('watch', { on: true })
await test('bring window to front', async () => { const b = run('testapp.exe', win ? [] : ['--uia']); let two = 0; b.stdout!.on('data', d => { two ||= +(String(d).match(/hwnd (\d+)/)?.[1] ?? 0) }); for (let i = 0; i < 200 && !two; i++) await sleep(20); must(two, 'no second window'); await sleep(200)
  try { const t = []; for (let i = 0; i < 6; i++) { t.push(...await times(1, () => good([{ do: 'front', hwnd }]))); must((await h.ask('windows')).front === hwnd, 'not in front'); t.push(...await times(1, () => good([{ do: 'front', hwnd: two }]))) } await good([{ do: 'front', hwnd }]); return { t, note: 'between two windows' } } finally { b.kill(); await sleep(200) } })
await test('list windows', async () => { must((await h.ask('windows')).windows.some((w: Msg) => w.hwnd === hwnd), 'practice window missing'); return { t: await times(30, () => h.ask('windows')) } })
await test('read window from scratch (UI Automation)', async () => { const t = []; let n = 0; for (let i = 0; i < 15; i++) { const r = await h.ask('read', { hwnd }); must(r.lines?.length >= 9, r); n = r.lines.length; t.push(r.build_ms) } return { t, note: `${n} controls` } })
await test('read list already in memory', async () => { let r: Msg = {}; for (let i = 0; i < 60 && !(r.lines?.length >= 9 && r.hwnd === hwnd); i++) { r = await h.ask('list'); await sleep(50) } must(r.lines.length >= 9, r); return { t: await times(200, () => h.ask('list')), note: `${JSON.stringify(r.lines).length} characters` } })
await test('read only what changed', async () => { const g = (await h.ask('list')).gen; const r = await h.ask('list', { since: g }); must(!r.full && r.lines.length === 0, r); return { t: await times(200, () => h.ask('list', { since: g })) } })
await test('what is under this point', async () => { const l = (await h.ask('list')).lines.find((l: string) => /button "Save"/.test(l)); const [x, y] = l.match(/@(-?\d+),(-?\d+)/).slice(1).map(Number); const r = await h.ask('at', { x, y }); must(/button "Save"/.test(r.line ?? ''), r); return { t: await times(20, () => h.ask('at', { x, y })) } })

await test('SAFETY press without approval refused', async () => { const n = said.length, r = await h.do([{ do: 'press', name: 'Send', role: 'button' }]); must(r.fail?.err === 'needs_approval', r); await sleep(100); must(!said.slice(n).some(x => x.s === 'send'), 'it pressed!') })
await test('SAFETY approval for Save cannot press Send', async () => { const a = (await ok({ do: 'press', name: 'Save', role: 'button' })).ticket; must(a, 'no target'); const r = await h.do([{ do: 'press', name: 'Send', role: 'button', ticket: a }]); must(r.fail?.err === 'changed', r) })
await test('SAFETY click by position refused too', async () => { const r = await h.do([{ do: 'click', name: 'Send', role: 'button' }]); must(r.fail?.err === 'needs_approval', r) })
await test('SAFETY password field, Enter, risky targets refused', async () => {
  for (const s of [{ do: 'set', name: 'Password', role: 'edit', text: 'x' }, { do: 'key', keys: 'enter' }, { do: 'key', keys: 'alt+f4' }, { do: 'set', name: 'Your name', role: 'edit', text: 'a\n' }, { do: 'open', target: 'C:\\Windows\\System32\\cmd.exe' }, { do: 'open', target: 'ms-settings:display?x=1' }, { do: 'open', target: 'file:///c:/' }, { do: 'open', target: '\\\\server\\x.exe' }]) { const r = await h.do([s]); must(r.fail?.err === 'needs_approval', { s, r }) }
  const c = await h.ask('com', { progid: 'WScript.Shell', path: [['call', 'Run', 'calc']] }); must(c.err === 'needs_approval', c) })
await test('ask ahead: 3 steps checked, nothing touched', async () => { const n = said.length; let r: Msg = {}; const t = await times(10, async () => { r = await h.do([{ do: 'set', name: 'Your name', role: 'edit', text: 'a' }, { do: 'press', name: 'Save' }, { do: 'press', name: 'Send' }], { dry: true }) }); must(r.dry[0].ok && r.dry[1].target && r.dry[2].target, r); must(said.length === n, 'touched'); return { t } })

await test('fill a field', async () => { const t = [], how = new Set<string>(); for (let i = 0; i < 10; i++) { const n = said.length, a = now(); const r = await good([{ do: 'set', name: 'Your name', role: 'edit', text: `Zoë 你好 ${i}` }]); how.add(r.steps[0].how); t.push((await hear(new RegExp(`^edit10 .*Zo. .. ${i}$|^edit10 Zoë 你好 ${i}$`), n)).t - a) } return { t, note: `until the app has it; via ${[...how]}` } })
const save = { do: 'press', name: 'Save', role: 'button' }
await test('press a button by name', async () => { const t = [], how = new Set<string>(); for (let i = 0; i < 20; i++) { const s1 = await ok(save); const n = said.length, a = now(); const r = await good([s1]); how.add(r.steps[0].how); t.push((await hear(/^save$/, n)).t - a) } return { t, note: `until the app reacts; via ${[...how]}` } })
await test('click a button with the pointer', async () => { const t = []; for (let i = 0; i < 20; i++) { const s = await ok({ do: 'click', name: 'Save', role: 'button' }); const n = said.length, a = now(); await good([s]); t.push((await hear(/^save$/, n)).t - a) } return { t, note: 'until the app reacts' } })
await test('type 100 characters', async () => { const text = 'Grüße, Zoë! '.repeat(8) + 'end.', t = []; await good([{ do: 'click', name: 'Your name', role: 'edit' }]); for (let i = 0; i < 5; i++) { await good([{ do: 'key', keys: 'ctrl+home' }, { do: 'key', keys: 'ctrl+shift+end' }]); const n = said.length, a = now(); await good([{ do: 'type', text }]); await hear(/end\.$/, n); t.push(now() - a); const last = said.at(-1)!.s.slice(7); must(last === text, `got "${last}"`) } return { t, note: 'accents intact' } })
await test('scroll', async () => { const r = (await h.ask('windows')).windows.find((w: Msg) => w.hwnd === hwnd).rect, t = []; const x = r[0] + 500, y = r[1] + r[3] - 40; for (let i = 0; i < 10; i++) { const n = said.length, a = now(); await good([{ do: 'wheel', x, y, dy: -120 }]); t.push((await hear(/^wheel -120/, n)).t - a) } return { t } })
await test('drag', async () => { const r = (await h.ask('windows')).windows.find((w: Msg) => w.hwnd === hwnd).rect; const y = r[1] + r[3] - 40, s = await ok({ do: 'drag', from: [r[0] + 400, y], to: [r[0] + 550, y - 20], ms: 60 }); const n = said.length; await good([s]); const d = (await hear(/^down/, n)).s.split(' ').map(Number), u = (await hear(/^up/, n)).s.split(' ').map(Number); must(u[1] - d[1] === 150 && u[2] - d[2] === -20, `moved ${u[1] - d[1]},${u[2] - d[2]}`) })
await test('pointer lands exactly, every monitor', async () => { let n = 0; for (const m of (await h.ask('monitors')).monitors) { const [x, y, w, hh] = m.rect; for (const [fx, fy] of [[0, 0], [.5, .5], [.999, .999], [.25, .75], [.77, .13]]) { const px = Math.floor(x + fx * (w - 1)), py = Math.floor(y + fy * (hh - 1)); const r = await h.do([{ do: 'move', x: px, y: py }]); if (r.fail?.err === 'admin_window') continue; must(r.ok, r); const c = (await h.ask('status')).cursor; must(c[0] === px && c[1] === py, `asked ${px},${py} got ${c}`); n++ } } return { note: `${n} points, scales ${(hello.monitors as Msg[]).map(m => m.scale)}` } })
await test('wait for a control that appears later', async () => { const s = await ok({ do: 'press', name: 'Load later' }); await good([s]); const a = now(); const r = await good([{ do: 'wait', name: 'Appeared', ms: 4000 }]); void a; return { note: `seen ${r.steps[0].after_ms} ms after the press (the app itself waits 150)` } })
await test('act and look in one round trip', async () => { const g = (await h.ask('list')).gen, t = []; let r: Msg = {}; for (let i = 0; i < 5; i++) { const s1 = (await h.do([{ ...save, expect: { 'Your name': 'look ' + i } }], { dry: true })).dry[0]; must(s1.ticket, s1); const a = now(); r = await good([{ do: 'set', name: 'Your name', role: 'edit', text: 'look ' + i }, { ...save, ticket: s1.ticket }], { observe: g }); t.push(now() - a) } must(r.see && !r.see.full, r); return { t, note: `${r.see.lines.length} changed lines` } })

const pausedBy = async (k: string, evName: string) => { const e = ev.length, a = now(); poke(k); for (let i = 0; i < 400 && !ev.slice(e).some(x => x.ev === evName); i++) await sleep(1); const x = ev.slice(e).find(x => x.ev === evName); must(x, `${k} did not give ${evName}`); return x!.at - a }
const area = async () => { const r = (await h.ask('windows')).windows.find((w: Msg) => w.hwnd === hwnd).rect; const y = r[1] + r[3] - 40; return ok({ do: 'drag', from: [r[0] + 300, y], to: [r[0] + 600, y - 10], ms: 4000 }) }
await test('SAFETY other mouse input pauses mid-drag, button let go', async () => { const t = []; for (let i = 0; i < 5; i++) { const s = await area(); const n = said.length; const p = h.do([s]); await hear(/^down/, n); t.push(await pausedBy('mouse', 'paused')); const r = await p; must(r.fail?.err === 'paused', r); await hear(/^up/, n); must((await h.do([{ do: 'move', x: 5, y: 5 }])).err === 'paused', 'moved while paused'); await h.ask('resume'); await sleep(200) } return { t, note: 'includes waking the other program' } })
await test('SAFETY other key pauses typing', async () => { await good([{ do: 'click', name: 'Your name', role: 'edit' }]); const p = h.do([{ do: 'type', text: 'x'.repeat(30) }, { do: 'nap', ms: 3000 }, { do: 'type', text: 'NEVER' }]); await sleep(400); const t = [await pausedBy('key', 'paused')]; const r = await p; must(r.done <= 1 && r.fail.err === 'paused', r); must(!said.some(x => /NEVER/.test(x.s)), 'kept typing'); await h.ask('resume'); await sleep(200); return { t } })
await test('SAFETY Esc twice stops and cannot be resumed', async () => { const p = h.do([{ do: 'nap', ms: 4000 }]); await sleep(100); const t = [await pausedBy('esc', 'stopped')]; await p; must((await h.ask('resume')).ok === false, 'resumed'); must((await h.do([{ do: 'move', x: 9, y: 9 }])).err === 'stopped', 'moved'); await h.newTask(); await sleep(200); return { t, note: 'includes 120 ms between the two presses' } })
await test('SAFETY helper killed mid-drag: button let go', async () => { const s = await area(), n = said.length; const p = h.do([s]); await hear(/^down/, n); const a = now(); process.kill((h as any).p.pid, 'SIGKILL'); await p; await new Promise<void>(r => h.once('ready', () => r())); await hear(/^up/, n, 3000); const t = now() - a; await h.newTask(); await h.ask('watch', { on: true }); await sleep(300); return { t: [t] } })

await test('picture of the whole screen', async () => { const g: number[] = [], e: number[] = []; let r: Msg = {}; await h.ask('shot', { full: true }); for (let i = 0; i < 8; i++) { r = await h.ask('shot', { full: true }); must(r.bytes, r); g.push(r.grab_ms); e.push(r.enc_ms) } return { t: g.map((x, i) => x + e[i]), note: `${r.mode}; grab ${q(g, .5)}, JPEG ${q(e, .5)} ms, ${Math.round(r.bytes / 1024)} KB, ${r.w}x${r.h}` } })
await test('picture of only what changed', async () => { const t = []; let r: Msg = {}, all = 0; for (let i = 0; i < 8; i++) { await h.ask('shot', { image: false }); await good([{ do: 'set', name: 'Your name', role: 'edit', text: 'change ' + i }]); const a = now(); r = await h.ask('shot', { wait: 500 }); must(r.bytes, r); t.push(now() - a); all += r.bytes } return { t, note: `${r.mode}; about ${Math.round(all / 8 / 1024 * 10) / 10} KB` } })
await test('nothing changed costs', async () => { await h.ask('settle', { quiet: 100 }); await h.ask('shot', { image: false }); return { t: await times(20, () => h.ask('shot', { image: false })) } })
await test('screen has settled', async () => { const r = await h.ask('settle', { quiet: 60, ms: 2000 }); must(r.settled, r); return { note: `${r.ms} ms for a 60 ms quiet spell` } })
await test('highlight box: seen, clicks go through', async () => { const l = (await h.ask('list')).lines.find((l: string) => /button "Save"/.test(l)); must(l, 'no Save'); const [x, y] = l.match(/@(-?\d+),(-?\d+)/).slice(1).map(Number); await h.ask('box', { rect: [x - 60, y - 16, 120, 32] }); await sleep(100); const r = await h.ask('at', { x, y }); must(/Save/.test(r.line ?? ''), r); const n = said.length; await good([await ok({ do: 'click', name: 'Save', role: 'button' })]); await hear(/^save$/, n); await h.ask('box') })

await test('Start menu app index', async () => { const r = await h.ask('apps', { q: '' }); if (!r.apps.length) return { skip: win ? undefined : 'not in Wine' } as Out; must(r.apps.length > 5, r); return { t: await times(20, () => h.ask('apps', { q: 'set' })), note: `${r.apps.length} apps` } })
await test('read volume (not changed)', async () => { const r = await h.ask('volume'); if (r.err) return { skip: r.err }; return { t: await times(10, () => h.ask('volume')), note: `${r.level}%` } })
await test('what is playing', async () => { const r = await h.ask('media'); return r.err ? { skip: r.err } : { t: await times(5, () => h.ask('media')) } })
await test('COM call after approval', async () => { const m = { progid: 'WScript.Shell', path: [['call', 'ExpandEnvironmentStrings', '%OS%']] }; const a = (await h.ask('com', m)).target; const r = await h.ask('com', { ...m, approved: a }); must(r.value === 'Windows_NT', r); return { t: await times(5, () => h.ask('com', { ...m, approved: a })) } })
if (all) await test('open a Settings page until it is in front', async () => { const a = now(); await good([{ do: 'open', target: 'ms-settings:display' }]); let w: Msg | undefined; for (let i = 0; i < 400 && !w; i++) { const r = await h.ask('windows'); w = r.windows.find((x: Msg) => x.hwnd === r.front && /applicationframehost|systemsettings/.test(x.app)); await sleep(10) } must(w, 'Settings did not open'); const t = [now() - a]; const k = await ok({ do: 'key', keys: 'alt+f4' }); await good([k]); return { t } })
await test('hook still alive, no foreign surprises', async () => { const s = await h.ask('status'); must(s.hook && s.own > 0, s); return { note: `${s.own} own events, ${s.uia_events} UI Automation events since restart` } })

h.close(); app.kill(); owner.stdin!.end()
const bad = rows.filter(r => r.result === 'FAIL').length, sum = { when: new Date().toISOString(), system: win ? `Windows ${release()}` : 'Wine', cpu: cpus()[0]?.model, cores: cpus().length, monitors: hello.monitors, admin: hello.admin, helper: hello.version, rows }
writeFileSync(join(here, 'selftest-result.json'), JSON.stringify(sum, null, 1)); console.log(`\n${rows.filter(r => r.result === 'ok').length} ok, ${bad} failed, ${rows.filter(r => r.result === 'SKIP').length} skipped. Saved selftest-result.json`)
setTimeout(() => process.exit(bad ? 1 : 0), 300)
