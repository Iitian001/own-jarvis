/** What a hand sign does. The page only says which of the few signs it saw (shared/signs.ts); what happens is decided here.
 * Rules: a camera cannot tell whose hand it sees, so a sign does only what is harmless and can be taken back: music on and off, one page or slide, scrolling, moving a window. Never a click, never a word, never a yes: while a question is open no sign counts at all. While Jarvis works on the screen, the raised hand makes it hold still and nothing else counts. */
import { randomUUID } from 'node:crypto';
import type { Sign } from '../../shared/index.ts';
import type { ModuleContext } from '../core/module.ts';
import { controlOf } from '../screen/control.ts';
import type { Step } from '../screen/types.ts';

/** A sign that could not be done at once is forgotten: nobody wants the next slide two seconds later. */
const LATE = 1000, REST = 350;
const PLAYS = /^(?:spotify|vlc|wmplayer|microsoft\.media\.player|zunemusic|itunes|musicbee|foobar2000|aimp|winamp|tidal|deezer)/i;
const SAYS: Record<Exclude<Sign, 'scroll'>, string> = { stop: 'Play or pause', next: 'Next', back: 'Back', left: 'Window to the left', right: 'Window to the right', full: 'Window as large as the screen', down: 'Window put away' };
/** Steps go through the same review as every other step, as if a model had asked: a hand in the picture proves nothing about who it belongs to. */
export class HandSigns {
  private ctx: ModuleContext; private told: (text: string, ok: boolean) => void; private roll = 0; private rolling = false; private busy = false;
  constructor(ctx: ModuleContext, told: (text: string, ok: boolean) => void) { this.ctx = ctx; this.told = told; }
  private run(title: string, signal: AbortSignal) { return this.ctx.runs.create({ origin: 'owner', ownerText: '', title: `Hand sign: ${title}`, signal, maxToolCalls: 2 }); }
  async made(sign: Sign, dy = 0): Promise<void> {
    if (this.ctx.safety.state.halted || this.ctx.gate.pending > 0) return; const c = controlOf(this.ctx.services);
    if (c?.busy && !this.rolling && !this.busy) { if (sign === 'stop' && !c.heldByOwner) { c.pause(); this.told('Jarvis holds still. Press Resume or say "go on".', true); } return; }
    if (sign === 'scroll') { this.roll = Math.max(-1200, Math.min(1200, this.roll + dy)); if (!this.rolling && !this.busy) await this.scroll(); return; }
    if (this.busy) return; this.busy = true; try { await this.once(sign); this.told(SAYS[sign], true); } catch (e) { this.told(e instanceof Error && e.name !== 'AbortError' && !/^Stopped/.test(e.message) ? e.message : 'That came too late.', false); } finally { this.busy = false; }
  }
  private async once(sign: Exclude<Sign, 'scroll'>): Promise<void> {
    const c = controlOf(this.ctx.services), app = c?.front()?.app ?? '', music = sign === 'stop' ? 'toggle' : PLAYS.test(app) && (sign === 'next' || sign === 'back') ? (sign === 'next' ? 'next' : 'prev') : undefined, signal = AbortSignal.timeout(music ? 6000 : LATE), run = this.run(SAYS[sign], signal);
    let ok = false; try { if (music) { const r = await run.exec({ callId: `sign-${randomUUID()}`, name: 'media', input: { do: music } }); if (!r.ok) throw new Error(r.content.map((b) => (b.type === 'text' ? b.text : '')).join(' ').slice(0, 200) || 'Nothing is playing.'); } else await this.step(run, signal, sign === 'next' ? { do: 'keys', chord: 'right' } : sign === 'back' ? { do: 'keys', chord: 'left' } : { do: 'window', what: sign === 'full' ? 'max' : sign === 'down' ? 'min' : sign === 'left' ? 'left' : 'right' }); ok = true; } finally { run.finish(ok ? 'done' : 'failed'); }
  }
  private async step(run: ReturnType<HandSigns['run']>, signal: AbortSignal, s: Step): Promise<void> {
    const c = controlOf(this.ctx.services); if (!c?.able) throw new Error(c?.status().note ?? 'Screen control is not ready.'); await c.use(run, 'Hand sign', signal, async (sig) => { await c.act(s, 'desktop', { run, by: 'model', ownerText: '', signal: sig }); });
  }
  /** One piece of work as long as the fingers are up, so it runs smoothly. */
  private async scroll(): Promise<void> {
    const c = controlOf(this.ctx.services); if (!c?.able) { this.roll = 0; return; } this.rolling = true; const end = new AbortController(), run = this.run('Scroll', end.signal); let ok = false;
    try { await c.use(run, 'Hand sign', end.signal, async (signal) => { for (let idle = 0; idle < REST; ) { if (!this.roll) { await new Promise((r) => setTimeout(r, 25)); idle += 25; continue; } idle = 0; const dy = this.roll; this.roll = 0; await c.act({ do: 'scroll', dy }, 'desktop', { run, by: 'model', ownerText: '', signal }); } }); ok = true; } catch (e) { this.told(e instanceof Error ? e.message : String(e), false); } finally { run.finish(ok ? 'done' : 'failed'); this.roll = 0; this.rolling = false; }
  }
}
