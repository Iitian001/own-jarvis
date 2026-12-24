// The one door every action goes through. If it is not 'running', nothing reaches the computer.
import { EventEmitter } from 'node:events';
export type State = 'idle' | 'running' | 'paused' | 'stopped';
export class Halted extends Error { state: State; constructor(state: State) { super('hands are ' + state); this.state = state; } }
export class Gate extends EventEmitter<{ state: [State, string] }> {
  state: State = 'idle'; reason = '';
  /** Goes up on every pause/stop, so an action planned from an old look at the screen is refused after resuming. */
  epoch = 0;
  /** Set by the guard link. No guard, no actions. */
  guardOk: () => Promise<boolean> = async () => false;
  private set(s: State, why: string) { if (this.state === s) return; this.state = s; this.reason = why; if (s !== 'running') this.epoch++; this.emit('state', s, why); }
  start() { this.set('running', 'owner started it'); }
  pause(why: string) { if (this.state === 'running') this.set('paused', why); }
  /** Only the owner's own click or word may call this, never the model. */
  resume() { if (this.state === 'paused') this.set('running', 'owner resumed'); }
  stop(why: string) { if (this.state !== 'idle') this.set('stopped', why); }
  async pass(epoch?: number) { this.check(epoch); if (!await this.guardOk()) this.stop('safety watcher is not answering'); this.check(epoch); }
  check(epoch?: number) { if (this.state !== 'running') throw new Halted(this.state); if (epoch !== undefined && epoch !== this.epoch) throw new Halted('paused'); }
}
/** Two presses of Esc by a person within 500 ms. Key repeat does not count: a release is needed in between. */
export class DoubleEsc { private last = -Infinity; private up = true; private ms: number; constructor(ms = 500) { this.ms = ms; }
  key(down: boolean, t: number) { if (!down) { this.up = true; return false; } if (!this.up) return false; this.up = false; const hit = t - this.last <= this.ms; this.last = hit ? -Infinity : t; return hit; }
  other() { this.last = -Infinity; } }
/** Words on a control that mean "this leaves the machine or cannot be undone". A floor under the model's own judgement, not a replacement. */
export const needsReview = (label: string) => /\b(send|post|publish|submit|share|reply|delete|remove|erase|trash|discard|empty|format|pay|buy|purchase|order|checkout|transfer|confirm|unsubscribe|sign out|log out|shut ?down|uninstall|overwrite|replace)\b/i.test(label);
