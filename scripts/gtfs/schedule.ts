// Build stage: scheduled stop times for modes with no realtime data -> public/gtfs/schedule.json.
// To extract more modes later (e.g. all of them, for stop arrivals or the Time Machine), change
// SCHEDULED_MODES; an all-modes file will likely need splitting or a more compact format.
import { cumulativeDistancesKm, distanceAlongShape } from "../../lib/geo/alongShape";
import type { Mode, RoutesById, TripsById } from "../../lib/gtfs/types";
import type {
  ScheduleFile,
  ScheduleRoute,
  ScheduleShape,
  ScheduleStop,
  ScheduleTrip,
  ServiceCalendar,
} from "../../lib/schedule/types";
import { parseCsv, type CsvRow } from "./csv";
import { pointsToLine, type ShapePoint } from "./shapes";

/** Modes whose vehicles are shown from the schedule, because the realtime feed has none of them. */
export const SCHEDULED_MODES: ReadonlySet<Mode> = new Set<Mode>(["skytrain", "rail", "ferry"]);

/** "H:MM:SS" / "HH:MM:SS" (may exceed 24:00:00, may have spaces) -> seconds; null if invalid or empty. */
export function parseGtfsTime(value: string | undefined): number | null {
  const m = /^(\d{1,3}):(\d{2}):(\d{2})$/.exec((value ?? "").trim());
  if (!m) return null;
  return Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]);
}

const DAY_COLUMNS = ["monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday"];

/** Calendars for the `wanted` service ids. Either file may be absent (pass ""). */
export function parseCalendars(
  calendarCsv: string,
  calendarDatesCsv: string,
  wanted: ReadonlySet<string>,
): Record<string, ServiceCalendar> {
  const services: Record<string, ServiceCalendar> = {};
  const get = (id: string) =>
    (services[id] ??= { days: "0000000", start: "", end: "", added: [], removed: [] });

  for (const row of calendarCsv ? parseCsv(calendarCsv) : []) {
    if (!wanted.has(row.service_id)) continue;
    const s = get(row.service_id);
    s.days = DAY_COLUMNS.map((d) => (row[d] === "1" ? "1" : "0")).join("");
    s.start = row.start_date ?? "";
    s.end = row.end_date ?? "";
  }
  for (const row of calendarDatesCsv ? parseCsv(calendarDatesCsv) : []) {
    if (!wanted.has(row.service_id)) continue;
    const s = get(row.service_id);
    if (row.exception_type === "1") s.added.push(row.date);
    else if (row.exception_type === "2") s.removed.push(row.date);
  }
  for (const s of Object.values(services)) {
    s.added.sort();
    s.removed.sort();
  }
  return services;
}

export interface StopTimeRow {
  seq: number;
  stopId: string;
  arr: number;
  dep: number;
  /** shape_dist_traveled, or null when empty. */
  dist: number | null;
}

export interface CollectedStopTimes {
  byTrip: Map<string, StopTimeRow[]>;
  /** Rows of wanted trips with neither an arrival nor a departure time. */
  untimedCount: number;
}

/** Stop times of `wantedTrips`, sorted by stop_sequence (numeric). Streams rows. */
export async function collectStopTimes(
  rows: Iterable<CsvRow> | AsyncIterable<CsvRow>,
  wantedTrips: ReadonlySet<string>,
): Promise<CollectedStopTimes> {
  const byTrip = new Map<string, StopTimeRow[]>();
  let untimedCount = 0;
  for await (const row of rows) {
    if (!wantedTrips.has(row.trip_id)) continue;
    const arr = parseGtfsTime(row.arrival_time);
    const dep = parseGtfsTime(row.departure_time);
    if (arr === null && dep === null) {
      untimedCount++;
      continue;
    }
    const rawDist = (row.shape_dist_traveled ?? "").trim();
    const dist = rawDist === "" ? null : Number(rawDist);
    let list = byTrip.get(row.trip_id);
    if (!list) byTrip.set(row.trip_id, (list = []));
    list.push({
      seq: Number(row.stop_sequence),
      stopId: row.stop_id,
      arr: arr ?? dep!,
      dep: dep ?? arr!,
      dist: Number.isFinite(dist) ? dist : null,
    });
  }
  for (const list of byTrip.values()) list.sort((a, b) => a.seq - b.seq);
  return { byTrip, untimedCount };
}

const round3 = (n: number) => Math.round(n * 1000) / 1000;
const round5 = (n: number) => Math.round(n * 1e5) / 1e5;

/** Shape with distances in km; uses shape_dist_traveled when every point has it and it never decreases. */
export function measuredShape(points: readonly ShapePoint[]): ScheduleShape & { fromFeed: boolean } {
  const { coords, dists } = pointsToLine(points);
  const pairs = coords.map((c) => [c[0], c[1]] as [number, number]);
  const fromFeed = dists.every((d, i) => d !== null && (i === 0 || d >= dists[i - 1]!));
  const km = fromFeed ? (dists as number[]) : cumulativeDistancesKm(pairs);
  return { coords: pairs, dists: km.map(round3), fromFeed };
}

/** Stop display info for the given ids: parent station name when there is one, own position. */
export function parseStops(csvText: string, wanted: ReadonlySet<string>): Map<string, ScheduleStop> {
  const rows = new Map(parseCsv(csvText).map((r) => [r.stop_id, r]));
  const stops = new Map<string, ScheduleStop>();
  for (const id of wanted) {
    const row = rows.get(id);
    if (!row) continue;
    const parent = row.parent_station ? rows.get(row.parent_station) : undefined;
    stops.set(id, {
      id,
      name: (parent?.stop_name || row.stop_name || id).trim(),
      lat: round5(Number(row.stop_lat)),
      lon: round5(Number(row.stop_lon)),
    });
  }
  return stops;
}

export interface ScheduleInputs {
  feedVersion: string;
  timezone: string;
  routes: RoutesById;
  trips: TripsById;
  /** Raw points for (at least) the scheduled trips' shapes. */
  shapePoints: Map<string, ShapePoint[]>;
  stopTimes: Map<string, StopTimeRow[]>;
  stops: Map<string, ScheduleStop>;
  services: Record<string, ServiceCalendar>;
}

export interface ScheduleStats {
  tripCount: number;
  stopTimeCount: number;
  /** Trips left out: no shape, or fewer than 2 timed stops. */
  skippedTrips: string[];
  /** Trips whose stop distances were computed by projecting stops onto the shape. */
  projectedTripCount: number;
  /** Shapes whose distances were computed (shape_dist_traveled missing or decreasing). */
  computedShapeCount: number;
  stopCount: number;
  serviceCount: number;
}

/** Trip ids of `SCHEDULED_MODES` routes. */
export function scheduledTripIds(routes: RoutesById, trips: TripsById): Set<string> {
  const ids = new Set<string>();
  for (const [id, trip] of Object.entries(trips)) {
    const route = routes[trip.routeId];
    if (route && SCHEDULED_MODES.has(route.mode)) ids.add(id);
  }
  return ids;
}

/** Stop distances for a trip: from stop_times when complete (empty first stop = 0), else projected. */
function stopDistances(
  rows: readonly StopTimeRow[],
  shape: ScheduleShape & { fromFeed: boolean },
  stops: Map<string, ScheduleStop>,
): { dists: number[]; projected: boolean } {
  const feed = rows.map((r, i) => (r.dist === null && i === 0 ? 0 : r.dist));
  if (shape.fromFeed && feed.every((d) => d !== null)) {
    let prev = 0;
    return { dists: feed.map((d) => (prev = Math.max(prev, d!))), projected: false };
  }
  let prev = 0;
  const dists = rows.map((r) => {
    const stop = stops.get(r.stopId);
    if (!stop) return prev;
    return (prev = distanceAlongShape(shape.coords, shape.dists, stop.lon, stop.lat, prev));
  });
  return { dists, projected: true };
}

export function buildSchedule(input: ScheduleInputs): { schedule: ScheduleFile; stats: ScheduleStats } {
  const routes: Record<string, ScheduleRoute> = {};
  const shapes: Record<string, ScheduleShape> = {};
  const measured = new Map<string, ReturnType<typeof measuredShape>>();
  const stopIndex = new Map<string, number>();
  const stopList: ScheduleStop[] = [];
  const usedServices = new Set<string>();
  const out: ScheduleTrip[] = [];
  const skippedTrips: string[] = [];
  let projectedTripCount = 0;
  let stopTimeCount = 0;

  const indexOfStop = (id: string) => {
    let i = stopIndex.get(id);
    if (i === undefined) {
      i = stopList.length;
      stopIndex.set(id, i);
      stopList.push(input.stops.get(id) ?? { id, name: id, lat: 0, lon: 0 });
    }
    return i;
  };

  for (const tripId of scheduledTripIds(input.routes, input.trips)) {
    const trip = input.trips[tripId];
    const rows = input.stopTimes.get(tripId) ?? [];
    let shape = measured.get(trip.shapeId);
    if (!shape) {
      const points = input.shapePoints.get(trip.shapeId);
      if (points) {
        shape = measuredShape(points);
        if (shape.coords.length >= 2) measured.set(trip.shapeId, shape);
        else shape = undefined;
      }
    }
    if (!shape || rows.length < 2) {
      skippedTrips.push(tripId);
      continue;
    }

    const { dists, projected } = stopDistances(rows, shape, input.stops);
    if (projected) projectedTripCount++;
    const arr = rows.map((r) => r.arr);
    const dep = rows.map((r) => r.dep);
    const route = input.routes[trip.routeId];
    routes[trip.routeId] ??= {
      shortName: route.shortName,
      longName: route.longName,
      mode: route.mode,
      color: route.color,
    };
    shapes[trip.shapeId] ??= { coords: shape.coords, dists: shape.dists };
    usedServices.add(trip.serviceId);
    stopTimeCount += rows.length;
    out.push({
      id: tripId,
      routeId: trip.routeId,
      serviceId: trip.serviceId,
      headsign: trip.headsign,
      shapeId: trip.shapeId,
      stops: rows.map((r) => indexOfStop(r.stopId)),
      arr,
      ...(dep.some((d, i) => d !== arr[i]) ? { dep } : {}),
      dists: dists.map(round3),
    });
  }

  out.sort((a, b) => a.routeId.localeCompare(b.routeId, "en", { numeric: true }) || a.arr[0] - b.arr[0]);

  const services: Record<string, ServiceCalendar> = {};
  for (const id of [...usedServices].sort()) {
    services[id] = input.services[id] ?? { days: "0000000", start: "", end: "", added: [], removed: [] };
  }

  return {
    schedule: {
      version: 1,
      feedVersion: input.feedVersion,
      timezone: input.timezone,
      services,
      routes,
      stops: stopList,
      shapes,
      trips: out,
    },
    stats: {
      tripCount: out.length,
      stopTimeCount,
      skippedTrips,
      projectedTripCount,
      computedShapeCount: [...measured.values()].filter((s) => !s.fromFeed).length,
      stopCount: stopList.length,
      serviceCount: Object.keys(services).length,
    },
  };
}

/** agency_timezone of the first agency (GTFS requires all agencies to share one). */
export function parseAgencyTimezone(csvText: string): string {
  const tz = parseCsv(csvText)[0]?.agency_timezone?.trim();
  if (!tz) throw new Error("agency.txt has no agency_timezone");
  return tz;
}
