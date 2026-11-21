"use client";

import { useEffect, useRef, useState } from "react";
import type { AgencyConfig } from "@/lib/agencies";
import { prepareSchedule, scheduledVehiclesAt, type ScheduledVehicle } from "@/lib/schedule/positions";
import type { ScheduleFile } from "@/lib/schedule/types";

/** URL of an agency's schedule.json (built into public/gtfs/<id>/). */
export function scheduleUrl(agency: Pick<AgencyConfig, "publicUrl">): string {
  return `${agency.publicUrl}/schedule.json`;
}
/** ~7 updates per second: smooth at city zoom without redrawing every frame. */
export const SCHEDULE_TICK_MS = 150;

export interface ScheduledVehiclesState {
  /** Agency timezone from the schedule, for displaying times; null until loaded. */
  timezone: string | null;
  /** Set when the schedule couldn't be loaded. Buses keep working. */
  error: string | null;
}

/**
 * Loads the schedule once, then computes scheduled-vehicle positions every tick while the tab is
 * visible and passes them to `onUpdate`. Positions don't go through React state, so the map
 * updates without re-rendering the component every tick.
 */
export function useScheduledVehicles(
  agency: Pick<AgencyConfig, "publicUrl">,
  onUpdate: (vehicles: ScheduledVehicle[]) => void,
  /** False for an agency with no scheduled modes: nothing is fetched. */
  enabled = true,
): ScheduledVehiclesState {
  const url = scheduleUrl(agency);
  const [state, setState] = useState<ScheduledVehiclesState>({ timezone: null, error: null });
  const onUpdateRef = useRef(onUpdate);
  useEffect(() => {
    onUpdateRef.current = onUpdate;
  }, [onUpdate]);

  useEffect(() => {
    if (!enabled) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    let stopped = false;
    const controller = new AbortController();
    let prepared: ReturnType<typeof prepareSchedule> | undefined;

    const tick = () => {
      if (prepared) onUpdateRef.current(scheduledVehiclesAt(prepared, Date.now()));
    };
    const start = () => {
      clearInterval(timer);
      if (stopped || !prepared || document.visibilityState !== "visible") return;
      tick();
      timer = setInterval(tick, SCHEDULE_TICK_MS);
    };
    const onVisibility = () => (document.visibilityState === "visible" ? start() : clearInterval(timer));

    fetch(url, { signal: controller.signal })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<ScheduleFile>;
      })
      .then((file) => {
        if (stopped) return;
        prepared = prepareSchedule(file);
        setState({ timezone: file.timezone, error: null });
        start();
      })
      .catch((err) => {
        if (stopped) return;
        setState((s) => ({ ...s, error: err instanceof Error ? err.message : "Failed to load schedule" }));
      });

    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      stopped = true;
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [url, enabled]);

  return state;
}
