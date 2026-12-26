import type { EventOf, ServerEvent, ServerEventType } from '../../shared/index.ts';

/** Everything put on the bus is also sent to the owner's open pages. Never emit a secret. */
export type BusEvent = Exclude<ServerEvent, { type: 'hello' | 'error' }>;
export type BusType = Exclude<ServerEventType, 'hello' | 'error'>;

export class Bus {
  private one = new Map<string, Set<(e: never) => void>>();
  private all = new Set<(e: BusEvent) => void>();
  private onFail: (e: unknown) => void; private closed = false;
  constructor(onFail: (e: unknown) => void = (e) => console.error('[bus]', e)) { this.onFail = onFail; }
  emit(e: BusEvent): void {
    if (this.closed) return;
    for (const f of [...(this.one.get(e.type) ?? []), ...this.all]) { try { (f as (e: BusEvent) => void)(e); } catch (err) { this.onFail(err); } }
  }
  on<T extends BusType>(type: T, fn: (e: EventOf<T>) => void): () => void {
    let s = this.one.get(type); if (!s) this.one.set(type, (s = new Set()));
    s.add(fn as (e: never) => void); return () => { s.delete(fn as (e: never) => void); };
  }
  onAny(fn: (e: BusEvent) => void): () => void { this.all.add(fn); return () => { this.all.delete(fn); }; }
  /** Jarvis is closing. From now on nobody hears anything, so an event that comes late cannot wake a part whose database is gone. */
  close(): void { this.closed = true; this.one.clear(); this.all.clear(); }
}
