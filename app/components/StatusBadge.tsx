"use client";

import { useEffect, useState } from "react";
import { isStale } from "@/lib/realtime/format";

export interface StatusEntry {
  /** City or agency name shown before the counts. */
  name: string;
  vehicleCount: number;
  lastUpdated: number | null;
  error: string | null;
  /** Set when the schedule (modes with no realtime data) failed to load. */
  scheduleError?: string | null;
}

/** Minimal status lines, one per city: vehicle count, last update time, stale/error warning. */
export default function StatusBadge({ entries }: { entries: readonly StatusEntry[] }) {
  // Re-render periodically so "stale" appears even when no new data arrives. Starts as null:
  // reading the clock during prerendering isn't allowed, and there's no data to judge yet.
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 5_000);
    return () => clearInterval(id);
  }, []);

  if (entries.length === 0) return null;
  return (
    <div
      role="status"
      className="absolute top-2 left-2 rounded bg-white/90 px-2 py-1 text-xs text-zinc-900 shadow"
    >
      {entries.map(({ name, vehicleCount, lastUpdated, error, scheduleError }) => {
        const stale = now !== null && isStale(lastUpdated, now);
        const time = lastUpdated ? new Date(lastUpdated).toLocaleTimeString() : null;
        return (
          <div key={name}>
            <span className="font-semibold">{name}:</span>{" "}
            {time ? `${vehicleCount} vehicles · updated ${time}` : "Loading vehicles…"}
            {lastUpdated && stale && <span className="ml-1 font-semibold text-red-700">(stale)</span>}
            {error && <div className="text-red-700">Update failed: {error}</div>}
            {scheduleError && <div className="text-red-700">Schedule unavailable: {scheduleError}</div>}
          </div>
        );
      })}
    </div>
  );
}
