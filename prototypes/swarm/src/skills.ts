import { createHash } from 'node:crypto'; import fs from 'node:fs'; import path from 'node:path'; import { spawn } from 'node:child_process'; import type { Db } from './db.ts'; import type { Audit } from './audit.ts'; import type { KillSwitch } from './governor.ts'; import { canon } from './broker.ts';
export type Manifest = { name: string; version: number; description: string; net: string[]; input: any; tests: { args: any; expect: any }[]; author: 'jarvis' | 'owner'; caps: { A?: boolean; B?: boolean; C?: boolean } };
const DENO = path.resolve(import.meta.dirname, '../node_modules/deno/deno');
export class Forge {
  dir: string; db: Db; audit: Audit; kill: KillSwitch;
  constructor(dir: string, db: Db, audit: Audit, kill: KillSwitch) { this.dir = dir; this.db = db; this.audit = audit; this.kill = kill; fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, '_host.ts'), `const {code,args}=JSON.parse(await new Response(Deno.stdin.readable).text());\nconst log=console.log; console.log=console.info=(...a)=>console.error(...a);\nconst m=await import('data:application/typescript;base64,'+btoa(String.fromCharCode(...new TextEncoder().encode(code))));\nconst r=await m.default(args); log(JSON.stringify({ok:true,r:r??null})); Deno.exit(0);\n`); }
  file(n: string, v: number) { return path.join(this.dir, `${n}@${v}`); }
  sha(code: string, m: Manifest) { return createHash('sha256').update(canon([code, m])).digest('hex'); }
  exec(code: string, m: Manifest, args: any, ms = 10_000): Promise<any> { return new Promise((res, rej) => {
    this.kill.check(); const bad = m.net.find(h => !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(h) || /^\d+(\.\d+){3}$/.test(h)); if (bad) return rej(new Error('bad host ' + bad));
    const flags = ['run', '--no-prompt', '--no-remote', '--no-npm', '--no-config', '--no-lock', '--deny-import', '--v8-flags=--max-old-space-size=128', ...(m.net.length ? [`--allow-net=${m.net.map(h => h + ':443').join(',')}`] : []), path.join(this.dir, '_host.ts')];
    const p = spawn(DENO, flags, { cwd: this.dir, detached: process.platform !== 'win32', env: { PATH: '', DENO_NO_UPDATE_CHECK: '1', DENO_DIR: path.join(this.dir, '_cache'), NO_COLOR: '1', ...(process.env.HTTPS_PROXY ? { HTTPS_PROXY: process.env.HTTPS_PROXY, SSL_CERT_FILE: process.env.SSL_CERT_FILE ?? '', DENO_TLS_CA_STORE: 'system' } : {}) } });
    this.kill.track(p); let o = '', e = '', why = ''; const stop = (w: string) => { why = w; this.kill.killOne(p); }; const tm = setTimeout(() => stop('timeout'), ms);
    p.stdout.on('data', d => { o += d; if (o.length > 1e6) stop('output too big'); }); p.stderr.on('data', d => { if (e.length < 4000) e += d; });
    p.on('close', c => { clearTimeout(tm); if (why) return rej(new Error('skill ' + why)); if (this.kill.signal.aborted) return rej(new Error('halted')); try { res(JSON.parse(o).r); } catch { rej(new Error('skill failed: ' + (e.split('\n').find(l => /error/i.test(l)) ?? 'exit ' + c).slice(0, 240))); } });
    p.stdin.on('error', () => {}); p.stdin.end(JSON.stringify({ code, args })); }); }
  /** model proposes; nothing is active yet */
  async propose(code: string, m: Manifest) {
    const flags: string[] = []; for (const [re, w] of [[/\beval\b|new Function|import\s*\(/, 'builds or loads code while running'], [/\b(import|export)\b[^;]*from/, 'imports other code'], [/atob|fromCharCode|\\x[0-9a-f]{2}/i, 'contains encoded text'], [/Deno\.|process\.|node:/, 'asks for system features'], [/https?:\/\/([^/'"`\s]+)/g, '']] as [RegExp, string][]) { if (w && re.test(code)) flags.push(w); }
    for (const x of code.matchAll(/https?:\/\/([^/'"`\s:]+)/g)) if (!m.net.includes(x[1])) flags.push('mentions undeclared host ' + x[1]);
    const tests = []; for (const t of m.tests) { try { const r = await this.exec(code, m, t.args); tests.push({ ok: canon(r) === canon(t.expect), got: r }); } catch (e: any) { tests.push({ ok: false, got: e.message }); } }
    const sha = this.sha(code, m), f = this.file(m.name, m.version); fs.mkdirSync(f, { recursive: true }); fs.writeFileSync(f + '/skill.ts', code); fs.writeFileSync(f + '/manifest.json', JSON.stringify(m, null, 1));
    const state = tests.length && tests.every(t => t.ok) ? 'awaiting_owner' : 'draft'; this.db.prepare('INSERT OR REPLACE INTO skill VALUES(?,?,?,?,?,NULL)').run(m.name, m.version, state, sha, JSON.stringify(m)); this.audit.add('core', 'skill.propose', { name: m.name, v: m.version, sha, state, flags }); return { state, sha, flags, tests };
  }
  /** owner route only; sha comes from the page the owner actually looked at */
  approve(name: string, v: number, sha: string) { const n = this.db.prepare("UPDATE skill SET state='active', approved_at=? WHERE name=? AND version=? AND sha=? AND state='awaiting_owner'").run(Date.now(), name, v, sha).changes; if (n) { this.db.prepare("UPDATE skill SET state='retired' WHERE name=? AND version<>? AND state='active'").run(name, v); this.audit.add('owner', 'skill.approve', { name, v, sha }); } return n === 1; }
  async run(name: string, args: any) { const r = this.db.prepare("SELECT * FROM skill WHERE name=? AND state='active'").get(name) as any; if (!r) throw new Error('skill not active: ' + name);
    const f = this.file(name, r.version), code = fs.readFileSync(f + '/skill.ts', 'utf8'), m = JSON.parse(fs.readFileSync(f + '/manifest.json', 'utf8'));
    if (this.sha(code, m) !== r.sha) { this.db.prepare("UPDATE skill SET state='quarantined' WHERE name=? AND version=?").run(name, r.version); this.audit.add('core', 'skill.tampered', { name, v: r.version }); throw new Error('skill changed since you approved it; switched off'); }
    return this.exec(code, m, args); }
}
