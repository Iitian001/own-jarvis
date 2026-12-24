/** A pretend Windows desktop behind the helper's protocol. TESTS ONLY. It knows which controls do harm; the code under test does not. */
import { EventEmitter } from 'node:events';
import type { HandsApi, Msg } from '../../server/screen/hands.ts';

type Ctl = { id: number; role: string; name: string; value?: string; flags?: number; on?: (d: FakeDesk) => void };
export type FakeWin = { hwnd: number; app: string; title: string; class?: string; min?: boolean; url?: string; ctl: Ctl[]; focus?: number };
const TEXT = 64, PRESS = 16;
export class FakeDesk extends EventEmitter implements HandsApi {
  watching = false; wins: FakeWin[] = []; log: string[] = []; effects: string[] = []; opened: string[] = []; volume = 40; muted = false; playing = true; seq = 100;
  paused = false; stopped = false; owner = 0; foreign = 0; watched = true; on1: Record<string, (d: FakeDesk) => void> = {}; closed = false;
  apps = ['Google Chrome', 'Microsoft Edge', 'Notepad', 'Calculator', 'WhatsApp', 'Word', 'Excel', 'PowerPoint', 'Spotify', 'File Explorer', 'Paint', 'VLC media player', 'Settings', 'Microsoft Teams'].map((name) => ({ name, target: 'app:' + name }));
  get front(): FakeWin | undefined { return this.wins.find((w) => !w.min); }
  win(app: string, title: string, ctl: Ctl[] = [], more: Partial<FakeWin> = {}): FakeWin { const w = { hwnd: ++this.seq, app, title, ctl, ...more }; this.wins.unshift(w); return w; }
  btn(name: string, on?: (d: FakeDesk) => void, role = 'button', flags = PRESS): Ctl { return { id: ++this.seq, role, name, flags, on: on ?? ((d) => { d.effects.push(name); }) }; }
  edit(name: string, value = '', flags = TEXT): Ctl { return { id: ++this.seq, role: 'edit', name, value, flags }; }
  async ensure(): Promise<void> { if (!this.watching) { this.watching = true; this.emit('watching', {}); } }
  /** The owner touches the mouse. */
  touch(): void { this.owner++; this.paused = true; this.emit('paused', { why: 'owner' }); }
  escEsc(): void { this.stopped = true; this.emit('stopped', { why: 'esc esc' }); }
  close(): void { this.closed = true; this.watching = false; }

  private find(s: Msg): Ctl | Msg {
    const w = this.front; if (!w) return { err: 'no_window' }; if (s.id !== undefined) return w.ctl.find((c) => c.id === s.id) ?? { err: 'gone' };
    if (s.name !== undefined) { const m = w.ctl.filter((c) => c.name === s.name); return m.length === 1 ? m[0]! : { err: m.length ? 'ambiguous' : 'not_found' }; }
    if (s.x !== undefined) { const i = Math.floor((s.y - 100) / 40); return w.ctl[i] ?? { err: 'not_found' }; } return { err: 'not_found' };
  }
  private target(s: Msg): Ctl | Msg | undefined { return s.do === 'key' || s.do === 'type' ? this.front?.ctl.find((c) => c.id === this.front!.focus) : s.do === 'win' ? undefined : this.find(s); }
  private item(c: Ctl): unknown[] { const w = this.front!, i = w.ctl.indexOf(c); return [c.id, c.role, c.name, c.flags && c.flags & 4 ? '' : (c.value ?? ''), '', (c.flags ?? 0) | (w.focus === c.id ? 1 : 0), 100, 100 + i * 40, 80, 30]; }
  private print(s: Msg, c?: Ctl): Msg { const w = this.front!, act = s.do === 'set' ? 'set' : s.do === 'press' || s.do === 'click' ? 'press' : s.do; return { act, app: w.app, title: w.title, hwnd: w.hwnd, id: c?.id, name: c?.name, ...(s.keys ? { keys: s.keys } : {}), fields: JSON.stringify(w.ctl.filter((x) => (x.flags ?? 0) & TEXT).map((x) => x.value)) }; }
  async ask(op: string, m: Msg = {}): Promise<Msg> {
    await new Promise((r) => setImmediate(r)); const w = this.front;
    switch (op) {
      case 'status': return { paused: this.paused, stopped: this.stopped, watched: this.watched, owner: this.owner, foreign: this.foreign };
      case 'resume': this.paused = false; return {}; case 'pause': this.paused = true; return {}; case 'stop': this.stopped = true; return {}; case 'task': if (m.on) { this.stopped = false; this.paused = false; } return {};
      case 'windows': return { front: w?.hwnd ?? 0, windows: this.wins.map((x) => ({ hwnd: x.hwnd, title: x.title, app: x.app, class: x.class ?? '', pid: 1, min: !!x.min, admin: false, rect: [0, 0, 800, 600] })) };
      case 'apps': return { apps: this.apps }; case 'list': return w ? { hwnd: w.hwnd, app: w.app, title: w.title, items: [...(w.url ? [[1, 'document', w.title, w.url, '', 32, 0, 0, 800, 600]] : []), ...w.ctl.map((c) => this.item(c))] } : { err: 'no_window', items: [] };
      case 'fact': { const c = this.target(m.step); if (c && 'err' in c) return c; if (!w) return { err: 'no_window' }; return { app: w.app, title: w.title, class: '', hwnd: w.hwnd, item: c ? this.item(c as Ctl) : null, doc: w.url ? [w.title, w.url] : null, fields: w.ctl.filter((x) => (x.flags ?? 0) & TEXT).map((x) => [x.name, x.value ?? '']), fp: this.print(m.step, c as Ctl) }; }
      case 'volume': if (m.set !== undefined) this.volume = m.set; if (m.by) this.volume += m.by; if (m.mute !== undefined) this.muted = m.mute; return { level: this.volume, mute: this.muted };
      case 'media': this.log.push('media ' + m.cmd); if (m.cmd === 'pause') this.playing = false; if (m.cmd === 'play') this.playing = true; return { playing: this.playing, title: 'Song', artist: 'Someone' };
      default: return {};
    }
  }
  async do(steps: Msg[]): Promise<Msg> {
    for (const s of steps) {
      await new Promise((r) => setImmediate(r)); if (this.stopped) return { fail: { err: 'stopped' } }; if (this.paused) return { fail: { err: 'paused' } }; if (!this.watched) return { fail: { err: 'no_watcher' } };
      if (s.do === 'open') { this.opened.push(s.target); this.log.push('open ' + s.target); if (s.target.startsWith('app:')) { const n = s.target.slice(4), exe = { 'Google Chrome': 'chrome.exe', 'Microsoft Edge': 'msedge.exe', Word: 'winword.exe' }[n as string] ?? n.toLowerCase().replaceAll(' ', '') + '.exe'; this.win(exe, n); } else if (/^https/.test(s.target)) { const k = Object.keys(this.on1).find((k) => s.target.includes(k)); if (k) this.on1[k]!(this); else this.win('chrome.exe', 'Page - Google Chrome', [], { url: s.target }); } continue; }
      if (s.do === 'front') { const w = this.wins.find((x) => x.hwnd === s.hwnd); if (!w) return { fail: { err: 'no_window' } }; w.min = false; this.wins = [w, ...this.wins.filter((x) => x !== w)]; this.log.push('front ' + w.app); continue; }
      const w = this.front; if (!w && s.do !== 'win') return { fail: { err: 'no_window' } };
      if (s.do === 'wheel') { this.log.push('wheel'); continue; }
      if (s.do === 'win') { this.log.push('win ' + s.what); const x = s.hwnd ? this.wins.find((y) => y.hwnd === s.hwnd) : w; if (s.what === 'close') this.wins = this.wins.filter((y) => y !== x); if (s.what === 'min' && x) x.min = true; continue; }
      const c = this.target(s); if (c && 'err' in c) return { fail: c };
      if (s.approved && !(s.approved.act === 'type') && JSON.stringify(s.approved) !== JSON.stringify(this.print(s, c as Ctl))) return { fail: { err: 'changed' } };
      const k = c as Ctl | undefined;
      if (s.do === 'set') { w!.focus = k!.id; k!.value = s.text; this.log.push(`set ${k!.name}`); } else if (s.do === 'type') { if (!k) return { fail: { err: 'focus_failed' } }; k.value = (k.value ?? '') + s.text; this.log.push(`type ${k.name}`); }
      else if (s.do === 'key') { this.log.push('key ' + s.keys); if (/enter/.test(s.keys)) this.effects.push('enter'); } else { this.log.push('press ' + k!.name); if ((k!.flags ?? 0) & TEXT) w!.focus = k!.id; else k!.on?.(this); }
    }
    return { ok: true };
  }
}
