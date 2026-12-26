import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { ModuleContext } from '../core/module.ts';
import { laptop, plainHome, usualIn, type Folders } from './os/os.ts';

const win = process.platform === 'win32';
const low = (s: string) => (win || process.platform === 'darwin' ? s.toLowerCase() : s);
export const inside = (p: string, dir: string): boolean => { const r = path.relative(low(dir), low(p)); return r === '' || (!r.startsWith('..' + path.sep) && r !== '..' && !path.isAbsolute(r)); };
/** The real place of a path, links followed, even when the last part does not exist yet. */
export function real(p: string): string {
  const rest: string[] = []; let at = p;
  for (;;) { try { return path.join(fs.realpathSync.native(at), ...rest); } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ENOENT' && (e as NodeJS.ErrnoException).code !== 'ENOTDIR') throw new Error(`Cannot look at ${p}.`, { cause: e }); } try { if (fs.lstatSync(at).isSymbolicLink()) throw new Error('That is a broken link.'); } catch (e) { if ((e as NodeJS.ErrnoException).code === undefined) throw e; } const up = path.dirname(at); if (up === at) return p; rest.unshift(path.basename(at)); at = up; }
}
/** Never read, written, moved or listed, wherever it is: keys, passwords, browser data. */
const SECRET_PART = /^(\.ssh|\.gnupg|\.aws|\.azure|\.kube|\.docker|\.password-store|keychains|1password|bitwarden|keepassxc?|user data|firefox)$/i;
const SECRET_FILE = /(^\.env(\..+)?$|^\.(netrc|npmrc|pypirc|git-credentials|pgpass)$|^id_(rsa|dsa|ecdsa|ed25519)|\.(pem|key|pfx|p12|ppk|kdbx?|keystore|jks|ovpn|rdp|wallet)$|^(login data|cookies|wallet\.dat|credentials|master\.key)$)/i;
/** Only words, numbers, pictures, sound or packed files. Anything else, also a file type nobody knows, counts as able to run code. */
const PLAIN = /\.(txt|text|md|markdown|csv|tsv|log|jsonl?|xml|ya?ml|tex|srt|vtt|ics|vcf|css|pdf|docx|xlsx|pptx|odt|ods|odp|rtf|epub|jpe?g|png|gif|webp|bmp|heic|tiff?|mp3|wav|flac|m4a|ogg|aac|wma|mp4|mkv|mov|avi|webm|wmv|zip|7z|rar|tar|gz)$/i;
/** What is in these places starts by itself or steers other programs: the start-up folders, and hidden folders such as .git and .vscode. */
const STARTS = /[\\/](startup|xlstart|autostart)([\\/]|$)/i, DOT = /[\\/]\.[^\\/]/;
const SAFE_OPEN = /\.(txt|md|csv|tsv|log|json|xml|ya?ml|pdf|docx|xlsx|pptx|odt|ods|odp|rtf|jpe?g|png|gif|webp|bmp|heic|tiff?|mp3|wav|flac|m4a|ogg|aac|wma|mp4|mkv|mov|avi|webm|wmv|epub|zip|7z|rar|ics)$/i;
export const startsItself = (p: string): boolean => STARTS.test(p) || DOT.test(p);
export const canRunCode = (p: string): boolean => !PLAIN.test(p) || startsItself(p);
export const safeToOpen = (p: string): boolean => SAFE_OPEN.test(p);

/** The folders Jarvis may use: the owner's choice in Settings, or the usual ones. Everything else is refused in code. */
export class Places {
  private ctx: ModuleContext; private usual: Folders; private cached?: { key: string; list: string[] };
  constructor(ctx: ModuleContext) {
    this.ctx = ctx; const h = os.homedir(), od = plainHome() ? undefined : process.env.OneDrive, pick = (n: string) => (od && fs.existsSync(path.join(od, n)) ? path.join(od, n) : path.join(h, n));
    this.usual = { desktop: pick('Desktop'), documents: pick('Documents'), pictures: pick('Pictures'), music: path.join(h, 'Music'), videos: path.join(h, 'Videos'), downloads: path.join(h, 'Downloads') };
  }
  /** Windows can keep these folders anywhere, so ask it. Not in a test: there they stay in the test's own home. */
  async learn(): Promise<void> { try { const h = plainHome(), f = h ? usualIn(h) : await laptop().folders(); for (const [k, v] of Object.entries(f)) if (typeof v === 'string' && v && path.isAbsolute(v)) this.usual[k as keyof Folders] = v; this.cached = undefined; } catch { /* the usual places stay */ } }
  /** Jarvis's own folder for things it makes. */
  get own(): string { return path.join(this.usual.documents!, 'Jarvis'); }
  roots(): string[] {
    const chosen = this.ctx.settings.get().files.folders, key = JSON.stringify([chosen, this.usual]); if (this.cached?.key === key) return this.cached.list;
    const list = [...(chosen.length ? chosen : Object.values(this.usual)), this.own].map((r) => { try { return real(path.resolve(r)); } catch { return ''; } }).filter((r) => r && r !== path.parse(r).root);
    this.cached = { key, list: [...new Set(list)] }; return this.cached.list;
  }
  /** Full path for what the model wrote: "Downloads/x.pdf", "~/x", or a full path. */
  expand(p: string): string {
    const s = p.trim().replace(/^["']|["']$/g, ''); if (!s || s.includes('\0')) throw new Error('That is not a valid path.');
    if (/^[\\/]{2}/.test(s)) throw new Error('Network paths are not allowed.');
    if (path.isAbsolute(s)) return path.resolve(s);
    if (/^~(?=$|[\\/])/.test(s)) return path.resolve(os.homedir(), '.' + s.slice(1));
    const [first = '', ...rest] = s.split(/[\\/]+/), known = this.usual[first.toLowerCase() as keyof Folders]; if (known) return path.resolve(known, ...rest);
    if (first.toLowerCase() === 'jarvis') return path.resolve(this.own, ...rest);
    return path.resolve(this.own, s);
  }
  /** The real path, or a refusal. */
  allow(p: string): string {
    const full = this.expand(p);
    if (win && (/[<>"|?*]/.test(full.slice(2)) || full.slice(2).includes(':') || full.split('\\').some((x) => /[. ]$/.test(x) || /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i.test(x)))) throw new Error('That is not a valid file name on Windows.');
    const r = real(full), no = this.secret(r); if (no) throw new Error(no);
    if (!this.roots().some((d) => inside(r, d))) throw new Error(`Jarvis may not use "${full}". Allowed folders: ${this.roots().join(', ')}. The owner can add folders in Settings.`);
    return r;
  }
  private secret(r: string): string | null {
    if (inside(r, real(this.ctx.config.dataDir))) return 'That folder belongs to Jarvis itself and stays closed.';
    const parts = r.split(/[\\/]/); return parts.some((x) => SECRET_PART.test(x)) || SECRET_FILE.test(parts.at(-1)!) ? 'That place can hold passwords or keys, so it stays closed.' : null;
  }
  hidden(name: string): boolean { return SECRET_PART.test(name) || SECRET_FILE.test(name); }
  isRoot(r: string): boolean { return this.roots().some((d) => low(d) === low(r)); }
  isOwn(r: string): boolean { return inside(r, real(this.own)); }
}
