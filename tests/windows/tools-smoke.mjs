// Real Windows only: the PowerShell helper, clipboard, notifications, apps, Recycle Bin and commands, through the real gate.
// Run from the repo root: node tests/windows/tools-smoke.mjs   Exits non-zero when something that must work does not.
import fs from 'node:fs';
import path from 'node:path';
import { register } from 'tsx/esm/api';
if (process.platform !== 'win32') { console.log('Skipped: this is not Windows.'); process.exit(0); }
register(); process.env.JARVIS_KEYSTORE ??= 'file';
const { testApp, autoAnswer } = await import('../helpers.ts'), tools = (await import('../../server/tools/module.ts')).default, { laptop } = await import('../../server/tools/os/os.ts');
const app = await testApp([tools]), yes = autoAnswer(app, true), run = app.ctx.runs.create({ origin: 'owner', maxToolCalls: 200 }); let n = 0, bad = 0;
const go = async (name, input = {}) => { const id = `w${++n}`, t = performance.now(), r = await run.exec({ callId: id, name, input }); return { id, ok: r.ok, ms: Math.round(performance.now() - t), text: r.content.map((b) => b.text ?? '').join('') }; };
const line = (ok, what, detail) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}: ${String(detail).replace(/\s+/g, ' ').slice(0, 220)}`); if (!ok) bad++; };
const must = async (what, f) => { try { const [ok, d] = await f(); line(ok, what, d); } catch (e) { line(false, what, e?.message ?? e); } };
/** Depends on the machine: a build server has no speaker or battery. It must work or say plainly why not. */
const may = async (name, input, why) => { const r = await go(name, input); line(r.ok || why.test(r.text), name, `${r.ms} ms ${r.text}`); };

await must('folders', async () => { delete process.env.JARVIS_PLAIN_FOLDERS; let f; try { f = await laptop().folders(); } finally { process.env.JARVIS_PLAIN_FOLDERS = '1'; } /* the one place where Windows itself is asked: its answer is only read. Everything below works in the home of this test, in the temporary folder */ return [Object.values(f).every((x) => path.isAbsolute(x)) && Object.keys(f).length === 6, JSON.stringify(f)]; });
await must('clipboard', async () => { const t = `Jarvis "tëst" ${Date.now()}\nzwei 你好`; const w = await go('write_clipboard', { text: t }), r = await go('read_clipboard'); return [w.ok && r.text.replace(/\r/g, '').includes(t), `${r.ms} ms ${r.text}`]; });
await may('set_volume', { level: 30 }, /no speaker/i); await may('set_volume', {}, /no speaker/i); await may('now_playing', {}, /Nothing/i); await may('media_control', { do: 'pause' }, /Nothing is playing/i); await may('set_brightness', {}, /does not let Windows/i); await may('notify', { title: 'Jarvis & <test>', text: 'It "works"' }, /turned off/i);
await may('read_notifications', {}, /allow|cannot list|did not give|Windows/i);
await must('app list', async () => { const r = await go('list_apps'); return [r.ok && r.text.split('\n').length > 5, `${r.text.split('\n').length} apps in ${r.ms} ms`]; });
await must('open and close an app', async () => {
  const name = (await laptop().apps()).some((a) => a.name === 'Notepad') ? 'Notepad' : 'Paint', o = await go('open_app', { name }); if (!o.ok) return [false, o.text]; let w; for (let i = 0; i < 40 && !w; i++) { await new Promise((r) => setTimeout(r, 500)); w = (await laptop().windows()).find((x) => x.title.includes(name)); } if (!w) return [false, `no window for ${name}: ${JSON.stringify(await laptop().windows())}`];
  const c = await go('close_app', { name: w.name }); await new Promise((r) => setTimeout(r, 1500)); return [c.ok && !(await laptop().windows()).some((x) => x.pid === w.pid), `${o.text} ${c.text}`];
});
await must('Recycle Bin and undo', async () => {
  const dir = path.join((await laptop().folders()).documents, 'Jarvis test é'); fs.mkdirSync(dir, { recursive: true }); const f = path.join(dir, 'bin me [1].txt'); fs.writeFileSync(f, 'keep'); const t = await go('trash_files', { paths: [f] }); if (!t.ok || fs.existsSync(f)) return [false, t.text]; const u = await app.core.runs.undo(t.id), back = fs.existsSync(f) && fs.readFileSync(f, 'utf8') === 'keep'; fs.rmSync(dir, { recursive: true, force: true }); return [u.ok && back, `${t.text} undo: ${JSON.stringify(u)}`];
});
await must('command', async () => { const r = await go('run_command', { command: 'Write-Output "grüße $((2+3))"; Get-Location | Select-Object -ExpandProperty Path; exit 3' }); return [/Exit code 3/.test(r.text) && r.text.includes('grüße 5'), `${r.ms} ms ${r.text}`]; });
await must('stopping a command ends its children', async () => { const r = await go('run_command', { command: 'Start-Process ping.exe -ArgumentList "-n","60","127.0.0.1" -NoNewWindow; Start-Sleep 60', seconds: 4 }); await new Promise((x) => setTimeout(x, 1000)); const left = (await laptop().windows(), await go('run_command', { command: '@(Get-Process ping -ErrorAction SilentlyContinue).Count' })).text; return [/ended it after 4/.test(r.text) && /\n0\b/.test(left), `${r.ms} ms, left: ${left}`]; });
await must('blocked places', async () => { const all = await Promise.all(['\\\\localhost\\c$\\x.txt', 'C:\\Windows\\win.ini', path.join(app.dir, 'jarvis.sqlite'), 'Documents\\a.txt:hidden', 'Documents\\con.txt'].map((p) => go('read_file', { path: p }))); return [all.every((r) => !r.ok), all.map((r) => r.text).join(' | ')]; });
await must('laptop state', async () => { const r = await go('system_status'); return [r.ok && /memory/.test(r.text) && /disks/.test(r.text), `${r.ms} ms ${r.text}`]; });
await must('settings page', async () => { const r = await go('laptop_settings', { page: 'about' }); return [r.ok, r.text]; });
if (process.env.CI) await must('calendar event', async () => { // opens a window, so not on the owner's own laptop
  const y = new Date().getFullYear() + 1, r = await go('create_event', { title: 'Jarvis test: é, "ü"', when: `${y}-05-04T09:30`, minutes: 30, where: 'Room 1' }), dir = path.join((await laptop().folders()).documents, 'Jarvis', 'Events'), f = fs.readdirSync(dir).filter((x) => x.includes('Jarvis test')).map((x) => path.join(dir, x)); const text = f[0] ? fs.readFileSync(f[0], 'utf8') : ''; for (const x of f) fs.rmSync(x);
  return [r.ok && f.length === 1 && text.includes('SUMMARY:Jarvis test: é\\, "ü"') && text.includes('LOCATION:Room 1'), `${r.text} ${f}`];
});
yes.off(); await app.close(); console.log(bad ? `${bad} failed` : 'All good'); process.exit(bad ? 1 : 0);
