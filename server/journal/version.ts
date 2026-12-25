/** Which Jarvis is running: the number, the commit of the download, and the owner's own version on top of it. Reads two small files, starts no program. */
import fs from 'node:fs';
import path from 'node:path';

const read = (f: string): string | undefined => { try { return fs.readFileSync(f, 'utf8').trim(); } catch { return undefined; } };
export function commitOf(home: string): string | undefined {
  let dir = path.join(home, '.git'); const link = read(dir); if (link?.startsWith('gitdir:')) dir = path.resolve(home, link.slice(7).trim()); const head = read(path.join(dir, 'HEAD')); if (!head) return undefined;
  const common = path.resolve(dir, read(path.join(dir, 'commondir')) ?? '.'), ref = head.startsWith('ref:') ? head.slice(4).trim() : undefined;
  const id = ref ? read(path.join(dir, ref)) ?? read(path.join(common, ref)) ?? read(path.join(common, 'packed-refs'))?.split('\n').find((l) => l.endsWith(` ${ref}`))?.split(' ')[0] : head; return id && /^[0-9a-f]{7,64}$/.test(id) ? id.slice(0, 7) : undefined;
}
export function versionOf(number: string, home: string, own = Number(process.env.JARVIS_VERSION) || 0): string { const c = commitOf(home); return [number, c && `(${c})`, own && `own ${own}`].filter(Boolean).join(' '); }
