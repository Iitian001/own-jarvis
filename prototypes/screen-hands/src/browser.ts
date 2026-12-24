// The browser as text: one script in the page lists what a person could see and use, with its place on the page.
import { needsReview, type Gate } from './gate.ts';
export type El = { i: number; role: string; name: string; value?: string; x: number; y: number; w: number; h: number };
const READ = `(() => { const out = [], W = innerWidth, H = innerHeight, S = 'a[href],button,input,select,textarea,summary,[role=button],[role=link],[role=tab],[role=checkbox],[role=menuitem],[role=option],[role=status],[role=alert],[contenteditable=""],[contenteditable=true],h1,h2,h3';
 const vis = (e, r) => { if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.right < 0 || r.top > H || r.left > W) return false; const x = Math.min(W-1, Math.max(0, r.x + r.width/2)), y = Math.min(H-1, Math.max(0, r.y + r.height/2)), t = e.getRootNode().elementFromPoint(x, y); return !t || e.contains(t) || t.contains(e); };
 const walk = root => { for (const e of root.querySelectorAll('*')) { if (e.shadowRoot) walk(e.shadowRoot); if (!e.matches(S)) continue; const r = e.getBoundingClientRect(); if (!vis(e, r)) continue;
  const secret = e.type === 'password', name = (e.getAttribute('aria-label') || (e.labels && e.labels[0] && e.labels[0].innerText) || e.placeholder || e.innerText || e.title || '').trim().replace(/\\s+/g, ' ').slice(0, 80);
  const o = { i: out.length, role: e.getAttribute('role') || ({A:'link',BUTTON:'button',INPUT:e.type,SELECT:'select',TEXTAREA:'textbox',SUMMARY:'button'})[e.tagName] || e.tagName.toLowerCase(), name, x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2), w: Math.round(r.width), h: Math.round(r.height) };
  if ('value' in e && e.tagName !== 'BUTTON' && e.value) o.value = secret ? '(hidden)' : e.value.slice(0, 200); out.push(o); } }; walk(document); return out; })()`;
export class Browser { cdp: any; gate: Gate; constructor(cdp: any, gate: Gate) { this.cdp = cdp; this.gate = gate; }
  async look() { const epoch = this.gate.epoch, r = await this.cdp.send('Runtime.evaluate', { expression: READ, returnByValue: true }); const els = r.result.value as El[]; return { els, epoch, text: els.map(e => `[${e.i}] ${e.role} "${e.name}"${e.value ? ` = "${e.value}"` : ''}`).join('\n') }; }
  async click(e: El, ep: number, approved = false) { await this.gate.pass(ep); if (needsReview(e.name) && !approved) throw Object.assign(new Error(`needs your OK: "${e.name}"`), { code: 'REVIEW' });
    const m = { x: e.x, y: e.y, button: 'left', clickCount: 1 }; await this.cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', ...m }); await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', ...m }); }
  async insert(s: string, ep = this.gate.epoch) { await this.gate.pass(ep); await this.cdp.send('Input.insertText', { text: s }); }
  async scroll(e: { x: number; y: number }, dy: number) { await this.gate.pass(); await this.cdp.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: e.x, y: e.y, deltaX: 0, deltaY: dy }); } }
