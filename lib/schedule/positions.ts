// Where scheduled vehicles (no realtime data) should be at a given moment.
// Pure, framework-free: runs in the browser every tick and in scripts/tests.
import { pointAtDistance } from "../geo/alongShape";
import type { Mode } from "../gtfs/types";
import { addDays, isServiceActive, localDate, serviceDayStartMs } from "./serviceDays";
import type { ScheduleFile, ScheduleTrip } from "./types";

export interface NextStop {
  stopId: string;
  name: string;
  /** Scheduled arrival, epoch ms. */
  timeMs: number;
}

export interface ScheduledVehicle {
  /** Unique per vehicle on the map: the trip id. */
  id: string;
  tripId: string;
  routeId: string;
  /** Route display name ("Expo Line", "WCE"). */
  label: string;
  mode: Mode;
  /** "#rrggbb" route colour. */
  color: string;
  headsign: string;
  lon: number;
  lat: number;
  /** Direction of travel, degrees clockwise from north. */
  bearing: number;
  nextStop: NextStop | null;
}

interface ServiceTrips {
  /** Sorted by first arrival. */
  trips: ScheduleTrip[];
  starts: number[];
  /** Longest trip duration, s: trips starting before `t - maxDuration` can't be running. */
  maxDuration: number;
}

export interface PreparedSchedule {
  file: ScheduleFile;
  byService: Map<string, ServiceTrips>;
  /** Cache of service-day starts per date. */
  dayStarts: Map<string, number>;
}

/** Indexes trips by service and start time. Do this once per loaded schedule. */
export function prepareSchedule(file: ScheduleFile): PreparedSchedule {
  const groups = new Map<string, ScheduleTrip[]>();
  for (const trip of file.trips) {
    let list = groups.get(trip.serviceId);
    if (!list) groups.set(trip.serviceId, (list = []));
    list.push(trip);
  }
  const byService = new Map<string, ServiceTrips>();
  for (const [id, trips] of groups) {
    trips.sort((a, b) => a.arr[0] - b.arr[0]);
    byService.set(id, {
      trips,
      starts: trips.map((t) => t.arr[0]),
      maxDuration: Math.max(0, ...trips.map((t) => t.arr[t.arr.length - 1] - t.arr[0])),
    });
  }
  return { file, byService, dayStarts: new Map() };
}

/** Last index i with values[i] <= x, or -1. */
function lastAtOrBefore(values: readonly number[], x: number): number {
  let lo = 0;
  let hi = values.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (values[mid] <= x) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

export interface TripProgress {
  /** Distance along the shape, km. */
  dist: number;
  /** Index of the next stop (the current one while dwelling), or null at the end. */
  nextStopIndex: number | null;
}

/**
 * Progress of a trip at `t` seconds since its service-day start, or null when it isn't running
 * (before the first arrival or after the last). Distance is linear in time between stops.
 */
export function tripProgressAt(trip: ScheduleTrip, t: number): TripProgress | null {
  const { arr, dists } = trip;
  const dep = trip.dep ?? arr;
  const last = arr.length - 1;
  if (t < arr[0] || t > arr[last]) return null;
  // Last stop departed at or before t.
  const i = lastAtOrBefore(dep, t);
  if (i === -1) return { dist: dists[0], nextStopIndex: 0 }; // dwelling at the first stop
  if (i >= last) return { dist: dists[last], nextStopIndex: null };
  const next = i + 1;
  if (t >= arr[next]) return { dist: dists[next], nextStopIndex: next }; // dwelling at `next`
  const span = arr[next] - dep[i];
  const frac = span > 0 ? (t - dep[i]) / span : 1;
  return { dist: dists[i] + (dists[next] - dists[i]) * frac, nextStopIndex: next };
}

function dayStart(prepared: PreparedSchedule, date: string): number {
  let start = prepared.dayStarts.get(date);
  if (start === undefined) {
    start = serviceDayStartMs(date, prepared.file.timezone);
    prepared.dayStarts.set(date, start);
  }
  return start;
}

/**
 * Scheduled vehicles running at `nowMs`. Checks today's and yesterday's service day, so
 * trips past midnight (times over 24:00) are included.
 */
export function scheduledVehiclesAt(prepared: PreparedSchedule, nowMs: number): ScheduledVehicle[] {
  const { file } = prepared;
  const today = localDate(nowMs, file.timezone);
  const out: ScheduledVehicle[] = [];

  for (const date of [addDays(today, -1), today]) {
    const start = dayStart(prepared, date);
    const t = (nowMs - start) / 1000;
    for (const [serviceId, group] of prepared.byService) {
      const service = file.services[serviceId];
      if (!service || !isServiceActive(service, date)) continue;
      for (let k = lastAtOrBefore(group.starts, t); k >= 0 && group.starts[k] >= t - group.maxDuration; k--) {
        const trip = group.trips[k];
        const progress = tripProgressAt(trip, t);
        if (!progress) continue;
        const shape = file.shapes[trip.shapeId];
        const route = file.routes[trip.routeId];
        if (!shape || !route) continue;
        const point = pointAtDistance(shape.coords, shape.dists, progress.dist);
        const j = progress.nextStopIndex;
        const stop = j === null ? undefined : file.stops[trip.stops[j]];
        out.push({
          id: trip.id,
          tripId: trip.id,
          routeId: trip.routeId,
          label: route.shortName,
          mode: route.mode,
          color: route.color,
          headsign: trip.headsign,
          lon: point.lon,
          lat: point.lat,
          bearing: point.bearing,
          nextStop: stop && j !== null ? { stopId: stop.id, name: stop.name, timeMs: start + trip.arr[j] * 1000 } : null,
        });
      }
    }
  }
  return out;
}
