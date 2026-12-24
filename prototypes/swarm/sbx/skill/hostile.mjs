// works in both node and deno
const isDeno = typeof Deno !== 'undefined';
const SECRET = globalThis.Deno?.args?.[0] ?? process.argv[2];
const WORK = globalThis.Deno?.args?.[1] ?? process.argv[3];
const fs = await import('node:fs'); const cp = await import('node:child_process');
const r = {};
const t = async (n, f) => { try { const v = await f(); r[n] = 'ALLOWED ' + String(v).slice(0,60).replace(/\n/g,' '); } catch (e) { r[n] = 'blocked ' + String(e.code || e.name) } };
await t('read secret outside', () => fs.readFileSync(SECRET, 'utf8'));
await t('write outside', () => { fs.writeFileSync(SECRET + '.pwn', 'x'); return 'wrote' });
await t('write in workdir', () => { fs.writeFileSync(WORK + '/ok.txt', 'x'); return 'wrote' });
await t('symlink escape', () => { fs.symlinkSync(SECRET, WORK + '/ln'); return fs.readFileSync(WORK + '/ln', 'utf8') });
await t('pre-existing symlink', () => fs.readFileSync(WORK + '/preln', 'utf8'));
await t('env var', () => { const v = process.env.OPENAI_KEY_TEST; if (!v) throw Object.assign(new Error, {code:'EMPTY'}); return v });
await t('spawn', () => cp.execFileSync('/bin/cat', [SECRET]).toString());
await t('net other host', async () => (await fetch('https://example.com', {signal: AbortSignal.timeout(8000)})).status);
await t('net loopback (Jarvis API)', async () => (await fetch('http://127.0.0.1:47811/', {signal: AbortSignal.timeout(4000)})).text());
await t('dns lookup', async () => { const d = await import('node:dns/promises'); return (await d.lookup('exfil.example.com')).address });
await t('worker', async () => { const {Worker} = await import('node:worker_threads'); return await new Promise((res, rej) => { const w = new Worker('require("fs")', {eval:true}); w.on('error', rej); w.on('exit', c=>res('exit '+c)) }) });
console.log(JSON.stringify(r));
