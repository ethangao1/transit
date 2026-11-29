// Display helpers for vehicle data. Pure, shared by the map UI and tests.

/** Within ±60 s → "On time"; otherwise "N min late" / "N min early"; null → "No data". */
export function formatDelay(delaySec: number | null): string {
  if (delaySec === null || !Number.isFinite(delaySec)) return "No data";
  if (Math.abs(delaySec) <= 60) return "On time";
  const minutes = Math.round(Math.abs(delaySec) / 60);
  return `${minutes} min ${delaySec > 0 ? "late" : "early"}`;
}

/** How long ago an epoch-seconds timestamp was, e.g. "25 s ago", "3 min ago". */
export function formatAge(timestampSec: number | null, nowMs: number = Date.now()): string {
  if (timestampSec === null || !Number.isFinite(timestampSec)) return "unknown";
  const ageSec = Math.max(0, Math.round(nowMs / 1000 - timestampSec));
  if (ageSec < 60) return `${ageSec} s ago`;
  const minutes = Math.floor(ageSec / 60);
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.floor(minutes / 60)} h ago`;
}

/**
 * A response counts as stale once it's older than this, e.g. after several failed polls. With 60 s
 * polling and a 60 s server cache, a healthy response can be about 120 s old.
 */
export const STALE_AFTER_MS = 180_000;

export function isStale(lastUpdatedMs: number | null, nowMs: number = Date.now()): boolean {
  return lastUpdatedMs === null || nowMs - lastUpdatedMs > STALE_AFTER_MS;
}
