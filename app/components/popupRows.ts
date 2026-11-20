// Popup content as [label, value] rows. Pure, so it can be tested; TransitMap renders the rows
// as text nodes.
import { formatAge, formatDelay } from "@/lib/realtime/format";
import type { Vehicle } from "@/lib/realtime/types";
import type { NextStop, ScheduledVehicle } from "@/lib/schedule/positions";

export type PopupRow = [label: string, value: string];

export function vehiclePopupRows(v: Vehicle, nowMs?: number): PopupRow[] {
  return [
    ["Route", v.headsign ?? v.routeShortName ?? v.routeId ?? "Unknown"],
    ["Vehicle", v.label],
    ["Delay", v.canceled ? "Trip cancelled" : formatDelay(v.delaySec)],
    ["Position", formatAge(v.timestamp, nowMs)],
  ];
}

/** Next-stop row. Kept separate so it can grow to several stops and be used for buses later. */
export function nextStopRow(next: NextStop | null, timezone: string): PopupRow {
  return ["Next stop", next ? next.name : "End of line"];
}

export function scheduledPopupRows(v: ScheduledVehicle, timezone: string): PopupRow[] {
  // TransLink headsigns already name the line ("Expo Line To King George").
  return [
    ["Route", v.headsign || v.label],
    ["Data", "Scheduled (no live data)"],
    nextStopRow(v.nextStop, timezone),
  ];
}
