/**
 * A window on the stage's desktop that shows the real thing a task is about while it happens: the box of the practice mail server, the rows of the notes, the processes of this machine. It only reads; Jarvis knows nothing of it.
 * Each says at the bottom where its words come from, so a film never passes it off as a program of the owner.
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Stage } from './stage.ts';

export type Line = { /** big, at the left */ head: string; text?: string; /** small, at the right */ side?: string };
export type Board = { title: string; /** where it is read from */ from: string; empty?: string; lines: () => Line[] };
const esc = (s: string): string => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const LOOK = 'body{margin:0;font:20px/1.45 "DejaVu Sans",sans-serif;background:#f3f5f6;color:#17242a}main{padding:36px 44px}h1{font-size:32px;margin:0 0 22px}ul{list-style:none;margin:0;padding:0;display:grid;gap:12px}li{background:#fff;border-radius:12px;padding:16px 20px;display:grid;grid-template-columns:1fr auto;gap:4px 20px;box-shadow:0 1px 3px #0002}b{font-size:22px}span{grid-column:1/-1;color:#43545c;white-space:pre-line}i{font-style:normal;color:#43545c}.no{color:#6b7a80}footer{margin-top:22px;font-size:15px;color:#6b7a80}';
export const draw = (b: Board): string => { const l = b.lines(); return `<main><h1>${esc(b.title)}</h1>${l.length ? `<ul>${l.map((x) => `<li><b>${esc(x.head)}</b><i>${esc(x.side ?? '')}</i>${x.text ? `<span>${esc(x.text)}</span>` : ''}</li>`).join('')}</ul>` : `<p class="no">${esc(b.empty ?? 'Nothing here yet.')}</p>`}<footer>${esc(b.from)}</footer></main>`; };
/** Opens it on the desktop and keeps it up to date until the stage closes. */
export async function board(s: Stage, b: Board, everyMs = 250): Promise<void> {
  const f = path.join(s.work, `${b.title.replace(/[^\w ]/g, '')}.html`); let was = draw(b); fs.writeFileSync(f, `<!doctype html><meta charset="utf-8"><title>${esc(b.title)}</title><style>${LOOK}</style><body>${was}</body>`);
  await s.viewer.open(pathToFileURL(f).href);
  const t = setInterval(() => { let now: string; try { now = draw(b); } catch { return; } if (now === was) return; const tab = s.viewer.tabs.find((x) => x.url === pathToFileURL(f).href); if (!tab) return; was = now; void s.viewer.tools?.ask('Runtime.evaluate', { expression: `document.body.innerHTML=${JSON.stringify(now)}` }, tab.session)?.catch(() => { was = ''; }); }, everyMs);
  s.onClose(() => clearInterval(t));
}
