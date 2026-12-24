/** Real values only. A value we cannot read is left out, never guessed. */
export type Telemetry = {
  ts: number; cpuPct?: number; memUsed?: number; memTotal?: number; diskFree?: number; diskTotal?: number;
  uptimeS: number; jarvisMemMb: number; loopLagMs?: number;
};
export type HealthStatus = 'ok' | 'starting' | 'needs-setup' | 'off' | 'broken';
/** One line per part on the start-up screen and the Diagnostics page. */
export type Health = { part: string; label: string; status: HealthStatus; detail?: string; /** What the owner can do about it. */ fix?: string };
