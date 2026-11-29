"use client";

import { useEffect, useState } from "react";
import type { Vehicle, VehiclesResponse } from "@/lib/realtime/types";

export const POLL_INTERVAL_MS = 60_000;

/** Realtime vehicles endpoint for one agency. */
export function vehiclesUrl(agencyId: string): string {
  return `/api/agencies/${encodeURIComponent(agencyId)}/vehicles`;
}

export interface VehiclesState {
  vehicles: Vehicle[];
  /** When the last successful response was built on the server, epoch ms. */
  lastUpdated: number | null;
  /** Message from the last failed poll, cleared on the next success. */
  error: string | null;
}

/**
 * Polls the agency's vehicles endpoint every 60 s while the tab is visible. Keeps the last good data when a
 * poll fails. When a push server replaces polling, only this hook needs to change.
 */
/** `enabled: false` (an agency without realtime feeds) never polls. */
export function useVehicles(agencyId: string, enabled = true): VehiclesState {
  const url = vehiclesUrl(agencyId);
  const [state, setState] = useState<VehiclesState>({ vehicles: [], lastUpdated: null, error: null });

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    let lastPoll = 0;
    let stopped = false;

    const schedule = (ms: number) => {
      clearTimeout(timer);
      if (!stopped && document.visibilityState === "visible") timer = setTimeout(poll, ms);
    };

    async function poll() {
      controller?.abort();
      controller = new AbortController();
      lastPoll = Date.now();
      try {
        const res = await fetch(url, { cache: "no-store", signal: controller.signal });
        const body = await res.json().catch(() => null);
        if (!res.ok) throw new Error(body?.error ?? `HTTP ${res.status}`);
        const data = body as VehiclesResponse;
        setState({ vehicles: data.vehicles, lastUpdated: data.generatedAt, error: null });
      } catch (err) {
        if (controller.signal.aborted) return;
        const message = err instanceof Error ? err.message : "Failed to load vehicles";
        setState((s) => ({ ...s, error: message }));
      }
      schedule(POLL_INTERVAL_MS);
    }

    const onVisibility = () => {
      if (document.visibilityState !== "visible") {
        clearTimeout(timer);
        return;
      }
      // Coming back: refresh now if a poll is due, otherwise wait out the remainder.
      schedule(Math.max(0, POLL_INTERVAL_MS - (Date.now() - lastPoll)));
    };

    document.addEventListener("visibilitychange", onVisibility);
    schedule(0);
    return () => {
      stopped = true;
      clearTimeout(timer);
      controller?.abort();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [url, enabled]);

  return state;
}
