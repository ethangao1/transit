// Build stage: scheduled times at every stop of every realtime trip -> data/gtfs/<id>/stoptimes.json.gz.
// Used on the server to work out delays when a feed sends only predicted times.
import type { StopTimesById } from "../../lib/gtfs/types";
import type { StopTimeRow } from "./schedule";

/** Stop times of the `wanted` trips, as stored (stop rows must already be sorted by sequence). */
export function buildTripStopTimes(byTrip: Map<string, StopTimeRow[]>, wanted: ReadonlySet<string>): StopTimesById {
  const out: StopTimesById = {};
  for (const id of wanted) {
    const rows = byTrip.get(id);
    if (!rows || rows.length === 0) continue;
    const arr = rows.map((r) => r.arr);
    const dep = rows.map((r) => r.dep);
    out[id] = {
      seq: rows.map((r) => r.seq),
      stops: rows.map((r) => r.stopId),
      arr,
      ...(dep.some((d, i) => d !== arr[i]) ? { dep } : {}),
    };
  }
  return out;
}
