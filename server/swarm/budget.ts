import type { Budget, Spent } from '../../shared/index.ts';

export class BudgetError extends Error {
  readonly kind: 'tokens' | 'time' | 'day' | 'agents' | 'depth';
  constructor(kind: BudgetError['kind']) { super({ tokens: 'The token budget is used up.', time: 'The time budget is used up.', day: 'The daily limit for missions is used up. You can raise it in Settings.', agents: 'No more agents are allowed.', depth: 'An agent may not start more agents.' }[kind]); this.name = 'BudgetError'; this.kind = kind; }
}

/** One per mission. Room is reserved BEFORE a model call, so agents working side by side can never overshoot together. */
export class Meter {
  readonly budget: Budget; readonly spent: Spent; private reserved = 0; private since = Date.now(); private before: number;
  private dayLeft: () => number; private changed: (used: number) => void;
  constructor(budget: Budget, spent: Spent, dayLeft: () => number, changed: (used: number) => void) { this.budget = budget; this.spent = spent; this.before = spent.activeMs ?? 0; this.dayLeft = dayLeft; this.changed = changed; }
  get msLeft(): number { return this.budget.wallMs - this.before - (Date.now() - this.since); }
  get left(): number { return Math.max(0, Math.min(this.budget.tokens - this.spent.tokens, this.dayLeft()) - this.reserved); }
  tick(): void { this.spent.activeMs = this.before + Date.now() - this.since; }
  /** Takes up to `want`, at least `min`; throws when there is less. */
  reserve(want: number, min = want): Room {
    if (this.msLeft <= 0) throw new BudgetError('time');
    const got = Math.floor(Math.min(want, this.left)); if (got < min) throw new BudgetError(this.dayLeft() - this.reserved < min ? 'day' : 'tokens');
    this.reserved += got; return new Room(got, (used) => this.use(used), (n) => { this.reserved -= n; });
  }
  private use(n: number): void { if (n <= 0) return; this.spent.tokens += n; this.tick(); this.changed(n); }
  agent(depth: number): void { if (depth > this.budget.depth) throw new BudgetError('depth'); if (this.spent.agents >= this.budget.agents) throw new BudgetError('agents'); this.spent.agents++; this.tick(); this.changed(0); }
  tool(): void { this.spent.toolCalls++; this.tick(); this.changed(0); }
  get toolsLeft(): number { return Math.max(0, this.budget.toolCalls - this.spent.toolCalls); }
}

/** Reserved tokens of one call. Real use moves out of the reservation as it is seen. */
export class Room {
  readonly size: number; used = 0; private open = true; private spend: (n: number) => void; private free: (n: number) => void; private held: number;
  constructor(size: number, spend: (n: number) => void, free: (n: number) => void) { this.size = size; this.held = size; this.spend = spend; this.free = free; }
  /** Total used so far. Never goes down. */
  seen(total: number): void { const d = Math.ceil(total) - this.used; if (d <= 0 || !this.open) return; this.used += d; const f = Math.min(d, this.held); this.held -= f; this.free(f); this.spend(d); }
  close(total = this.used): void { if (!this.open) return; this.seen(total); this.open = false; this.free(this.held); this.held = 0; }
}

/** How many agents may talk to the model at once, over all missions. Halved for a while after a rate limit. */
export class Slots {
  private busy = 0; private queue: { go: () => void }[] = []; private limit: () => number; private slowUntil = 0;
  constructor(limit: () => number) { this.limit = limit; }
  get size(): number { const n = this.limit(); return Date.now() < this.slowUntil ? Math.max(1, Math.floor(n / 2)) : n; }
  slowDown(ms = 120_000): void { this.slowUntil = Date.now() + ms; }
  async run<T>(signal: AbortSignal, fn: () => Promise<T>): Promise<T> {
    signal.throwIfAborted();
    if (this.busy < this.size) this.busy++;
    else await new Promise<void>((go, no) => {
      const e = { go: () => { signal.removeEventListener('abort', out); this.busy++; go(); } };
      const out = () => { const i = this.queue.indexOf(e); if (i >= 0) { this.queue.splice(i, 1); no(signal.reason as Error); } };
      this.queue.push(e); signal.addEventListener('abort', out, { once: true });
    });
    try { return await fn(); } finally { this.busy--; while (this.queue.length && this.busy < this.size) this.queue.shift()!.go(); }
  }
}
