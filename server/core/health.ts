import fs from 'node:fs';
import os from 'node:os';
import { monitorEventLoopDelay } from 'node:perf_hooks';
import type { Health, Telemetry } from '../../shared/index.ts';
import type { Bus } from './bus.ts';

export class HealthBoard {
  private bus: Bus; private map = new Map<string, Health>();
  constructor(bus: Bus) { this.bus = bus; }
  set(h: Health): void { const old = this.map.get(h.part); if (old && JSON.stringify(old) === JSON.stringify(h)) return; this.map.set(h.part, h); this.bus.emit({ type: 'health', health: h }); }
  list(): Health[] { return [...this.map.values()]; }
}

/** Real numbers from the system, every few seconds while a page is open. */
export function startTelemetry(bus: Bus, dataDir: string, watching: () => boolean, everyMs = 3000): () => void {
  const lag = monitorEventLoopDelay({ resolution: 20 }); lag.enable(); let last = os.cpus();
  const tick = async () => {
    const now = os.cpus(); let idle = 0, total = 0;
    now.forEach((c, i) => { const p = last[i]; if (!p) return; for (const k of Object.keys(c.times) as (keyof typeof c.times)[]) { const d = c.times[k] - p.times[k]; total += d; if (k === 'idle') idle += d; } }); last = now;
    if (!watching()) { lag.reset(); return; }
    const t: Telemetry = { ts: Date.now(), memTotal: os.totalmem(), memUsed: os.totalmem() - os.freemem(), uptimeS: Math.round(os.uptime()), jarvisMemMb: Math.round(process.memoryUsage().rss / 1048576), loopLagMs: Math.max(0, Math.round((lag.percentile(99) / 1e6 - 20) * 10) / 10) };
    if (total > 0) t.cpuPct = Math.round((1 - idle / total) * 100);
    try { const d = await fs.promises.statfs(dataDir); t.diskFree = d.bavail * d.bsize; t.diskTotal = d.blocks * d.bsize; } catch { /* left out */ }
    lag.reset(); bus.emit({ type: 'telemetry', t });
  };
  const timer = setInterval(() => void tick(), everyMs); timer.unref(); return () => { clearInterval(timer); lag.disable(); };
}
