/** Look-only checks for doctor and Status: Node, WebView2, microphone privacy, voice files. Nothing is opened, downloaded or changed. */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Health } from '../../shared/index.ts';
import manifest from '../voice/manifest.json' with { type: 'json' };

export type ModelFile = { path: string; url?: string; size: number; sha256: string };
export type ModelSet = { use: string; files: ModelFile[] };
export const MODELS = manifest as Record<string, ModelSet>;
export const LIGHT = ['browser', 'moonshine-tiny', 'piper-cori'] as const;
export const OPTIONAL = ['moonshine-base', 'kokoro', 'parakeet-v3'] as const;

const feed = async (file: string) => { const h = createHash('sha256'); for await (const c of fs.createReadStream(file, { highWaterMark: 1 << 20 })) h.update(c as Buffer); return h.digest('hex'); };
const stampOf = (files: ModelFile[]) => createHash('sha256').update(JSON.stringify(files)).digest('hex');

export function nodeLook(version = process.versions.node): { ok: boolean; rec: boolean; version: string; note?: string } {
  const [major, minor] = version.split('.').map(Number);
  const ok = (major ?? 0) > 22 || ((major ?? 0) === 22 && (minor ?? 0) >= 13);
  const rec = (major ?? 0) >= 24;
  return { ok, rec, version, ...(rec ? {} : { note: `Node ${version} works. Node 24 is recommended.` }) };
}

const regSz = (key: string, name: string): string | undefined => {
  const r = spawnSync('reg', ['query', key, '/v', name], { encoding: 'utf8', windowsHide: true, timeout: 5000 });
  const m = /REG_SZ\s+(.+)$/im.exec(r.stdout ?? ''); return m?.[1]?.trim() || undefined;
};

/** WebView2 runtime version, or missing. Windows only. */
export function webview2Look(): { skip: true } | { skip: false; ok: boolean; version?: string } {
  if (process.platform !== 'win32') return { skip: true };
  const keys = [
    'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
    'HKLM\\SOFTWARE\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
    'HKCU\\SOFTWARE\\Microsoft\\EdgeUpdate\\Clients\\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}',
  ];
  for (const k of keys) { const v = regSz(k, 'pv'); if (v && v !== '0.0.0.0') return { skip: false, ok: true, version: v }; }
  const roots = [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean) as string[];
  for (const d of roots) {
    const dir = path.join(d, 'Microsoft', 'EdgeWebView', 'Application');
    try { const hit = fs.readdirSync(dir).find((n) => /^\d+\.\d+\.\d+\.\d+$/.test(n) && fs.existsSync(path.join(dir, n, 'msedgewebview2.exe'))); if (hit) return { skip: false, ok: true, version: hit }; } catch { /* not here */ }
  }
  return { skip: false, ok: false };
}

/** Reads the Windows microphone privacy setting. Does not open the microphone. */
export function micLook(): { skip: true } | { skip: false; allowed: boolean; hint: string } {
  if (process.platform !== 'win32') return { skip: true };
  const base = 'HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore\\microphone';
  const all = (regSz(base, 'Value') ?? 'Allow').toLowerCase(), desk = (regSz(`${base}\\NonPackaged`, 'Value') ?? 'Allow').toLowerCase();
  const allowed = all !== 'deny' && desk !== 'deny';
  return { skip: false, allowed, hint: allowed
    ? 'Windows allows the microphone for desktop apps. Doctor does not open it.'
    : 'Windows is blocking the microphone. Open Settings, Privacy & security, Microphone, and turn on Microphone access and Let desktop apps access your microphone.' };
}

export type FileLook = { id: string; state: 'missing' | 'partial' | 'bad' | 'ok'; files: number; hashed: number };

/** Stamp, size and SHA-256 of files already on disk. Does not download. */
export async function lookSet(modelsDir: string, id: string, sets: Record<string, ModelSet> = MODELS): Promise<FileLook> {
  const files = sets[id]?.files ?? [], dir = path.join(modelsDir, id);
  if (!files.length) return { id, state: 'missing', files: 0, hashed: 0 };
  let present = 0, hashed = 0, bad = false;
  for (const f of files) {
    const p = path.join(dir, f.path), st = fs.statSync(p, { throwIfNoEntry: false });
    if (!st) continue; present++;
    if (st.size !== f.size) { bad = true; continue; }
    hashed++; if (await feed(p) !== f.sha256) bad = true;
  }
  if (!present) return { id, state: 'missing', files: files.length, hashed: 0 };
  if (bad || present < files.length) return { id, state: present < files.length && !bad ? 'partial' : 'bad', files: files.length, hashed };
  try { if (fs.readFileSync(path.join(dir, '.ok'), 'utf8') !== stampOf(files)) return { id, state: 'bad', files: files.length, hashed }; } catch { return { id, state: 'bad', files: files.length, hashed }; }
  return { id, state: 'ok', files: files.length, hashed };
}

export async function voiceFilesLook(modelsDir: string): Promise<{ light: FileLook[]; optional: FileLook[]; lightOk: boolean; any: boolean; bad: boolean }> {
  const light: FileLook[] = []; for (const id of LIGHT) light.push(await lookSet(modelsDir, id));
  const optional: FileLook[] = []; for (const id of OPTIONAL) optional.push(await lookSet(modelsDir, id));
  return { light, optional, lightOk: light.every((x) => x.state === 'ok'), any: [...light, ...optional].some((x) => x.state !== 'missing'), bad: [...light, ...optional].some((x) => x.state === 'bad' || x.state === 'partial') };
}

export type LastTest = { at: number; ok: boolean; tools?: boolean; vision?: boolean; message: string };
export function readLastTest(extra: string | null | undefined): LastTest | undefined {
  try { const t = (JSON.parse(extra || '{}') as { lastTest?: LastTest }).lastTest; return t && typeof t.at === 'number' && typeof t.ok === 'boolean' && typeof t.message === 'string' ? t : undefined; } catch { return undefined; }
}

export function startHealth(): Health {
  const n = nodeLook(), bits = [`Node ${n.version}`];
  if (n.note) bits.push(n.note.replace(/\.$/, ''));
  if (process.platform === 'win32') {
    const w = webview2Look(); if (!w.skip) bits.push(w.ok ? `WebView2 ${w.version}` : 'WebView2 is missing');
    const m = micLook(); if (!m.skip) bits.push(m.allowed ? 'Windows allows the microphone for desktop apps' : 'Windows is blocking the microphone');
  } else bits.push('WebView2 and the microphone privacy setting are checked on Windows');
  const w = webview2Look(), m = micLook();
  const status: Health['status'] = !n.ok || (!w.skip && !w.ok) ? 'broken' : (!m.skip && !m.allowed) ? 'needs-setup' : 'ok';
  const fix = !n.ok ? 'Get Node 24 from https://nodejs.org' : (!w.skip && !w.ok) ? 'Get WebView2 from Microsoft (Evergreen Bootstrapper), then start Jarvis again.' : (!m.skip && !m.allowed) ? m.hint : n.note ? 'Node 24 is recommended: https://nodejs.org' : undefined;
  return { part: 'start', label: 'Start', status, detail: `${bits.join('. ')}.`, ...(fix ? { fix } : {}) };
}
