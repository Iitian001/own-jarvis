// Fallback owner detection where the OS does not say who made an event: write down every event before making it, and treat any event not in the book as the owner's.
type Entry = { k: string; x?: number; y?: number; t: number };
export class Ledger { private book: Entry[] = []; private ttl: number; constructor(ttl = 250) { this.ttl = ttl; }
  expect(k: string, x?: number, y?: number) { this.book.push({ k, x, y, t: performance.now() }); }
  /** true = nobody booked this: a person did it */
  isOwner(k: string, x?: number, y?: number) { const now = performance.now(); this.book = this.book.filter(e => now - e.t < this.ttl);
    const i = this.book.findIndex(e => e.k === k && (e.x === undefined || (Math.abs(e.x - x!) <= 1 && Math.abs(e.y! - y!) <= 1))); if (i < 0) return true; this.book.splice(0, k === 'move' ? i + 1 : 0); if (k !== 'move') this.book.splice(i, 1); return false; } }
