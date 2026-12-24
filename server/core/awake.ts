/** Milliseconds this program has really been awake. On some systems the running time goes on while the laptop sleeps, and then every time limit would be over at once when it wakes up. */
const EVERY = 5000, GAP = 30_000; let last = performance.now(), slept = 0;
export const awake = (): number => { const now = performance.now(), gap = now - last; if (gap > GAP) slept += gap - EVERY; last = now; return now - slept; };
setInterval(awake, EVERY).unref();
