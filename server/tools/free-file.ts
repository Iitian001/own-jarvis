import fs from 'node:fs';
import path from 'node:path';

/** A name in this folder that is free, so that no file of the owner is replaced. `kind` with its dot. */
export function freeFile(dir: string, name: string, kind: string): string {
  const own = name.toLowerCase().endsWith(kind) ? name.slice(0, -kind.length) : name, base = own.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 80).trimEnd() || 'New', safe = /^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(base) ? `My ${base}` : base;
  for (let n = 1; ; n++) { const f = path.join(dir, `${safe}${n > 1 ? ` (${n})` : ''}${kind}`); if (!fs.existsSync(f)) return f; }
}
/** Said to the model with the result. Without it, it went to the File Explorer to give the file its old name back (28 Dec 2026). */
export const TAKEN = ' The name asked for was taken, so this name is right. Leave both files as they are and only tell the owner the name.';
/** Did `freeFile` have to choose another name? */
export const tookAnother = (file: string): boolean => / \(\d+\)\.\w+$/.test(file);
