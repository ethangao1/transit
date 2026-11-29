import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { gzipSync } from "node:zlib";
import { MODE_ORDER, type FeedMeta, type Mode } from "../../lib/gtfs/types";
import { parseCsv } from "./csv";
import { parseRoutes } from "./routes";
import {
  buildSchedule,
  collectStopTimes,
  parseAgencyTimezone,
  parseCalendars,
  parseStops,
  scheduledTripIds,
  type ScheduleStats,
  type StopTimeRow,
} from "./schedule";
import { buildTripStopTimes } from "./stopTimes";
import { buildRoutesGeoJson, collectShapePoints, shapesFromPoints, streamCsvRows } from "./shapes";
import { parseTrips } from "./trips";

export interface BuildOptions {
  /** Folder with the GTFS .txt files. */
  inputDir: string;
  /** Server-only outputs (routes.json, trips.json, meta.json). */
  dataDir: string;
  /** Browser-served outputs (routes.geojson, schedule.json). */
  publicDir: string;
  /** route_type values left out entirely (the agency's `excludedRouteTypes`). */
  excludedRouteTypes: readonly number[];
  /** Modes written to schedule.json (the agency's `scheduledModes`). */
  scheduledModes: readonly Mode[];
  /** Put the route before every headsign (the agency's `prefixRouteToHeadsign`). */
  prefixRouteToHeadsign?: boolean;
  builtAt?: Date;
  /** Called with a message for non-fatal problems, e.g. a missing feed_info.txt. */
  warn?: (message: string) => void;
}

export interface BuildResult {
  routeCount: number;
  modeCounts: Partial<Record<Mode, number>>;
  routeTypeCounts: Record<string, number>;
  excludedRouteIds: string[];
  tripCount: number;
  skippedTripCount: number;
  shapeCount: number;
  routeFeatureCount: number;
  routesWithoutShapes: string[];
  duplicateShapeCount: number;
  meta: FeedMeta;
  schedule: ScheduleStats & { untimedStopTimeCount: number };
  /** Output file path -> size in bytes. */
  outputs: Record<string, number>;
}

/** Feed info from feed_info.txt; pass "" when the file is missing (all fields empty). */
export function parseFeedInfo(csvText: string, builtAt: Date, modes: Mode[], timezone: string): FeedMeta {
  const row = (csvText ? parseCsv(csvText)[0] : undefined) ?? {};
  return {
    feedVersion: row.feed_version ?? "",
    feedStartDate: row.feed_start_date ?? "",
    feedEndDate: row.feed_end_date ?? "",
    builtAt: builtAt.toISOString(),
    modes,
    timezone,
  };
}

/** Writes `data` as JSON, gzipped when `file` ends in .gz. Returns the size on disk. */
async function writeJson(file: string, data: unknown): Promise<number> {
  const text = JSON.stringify(data);
  const bytes = file.endsWith(".gz") ? gzipSync(text) : Buffer.from(text);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, bytes);
  return bytes.length;
}

/**
 * Converts the static GTFS into compact files.
 * Stages: feed info -> routes -> trips -> shapes -> schedule (stop_times of `scheduledModes`).
 * Later stages (all stops, all stop_times) plug in here.
 */
export async function buildGtfs({
  inputDir,
  dataDir,
  publicDir,
  excludedRouteTypes,
  scheduledModes,
  prefixRouteToHeadsign = false,
  builtAt = new Date(),
  warn = console.warn,
}: BuildOptions): Promise<BuildResult> {
  const input = (name: string) => path.join(inputDir, name);
  const read = (name: string) => readFile(input(name), "utf8");
  // Optional GTFS files (e.g. calendar.txt when a feed only uses calendar_dates.txt).
  const readOptional = (name: string) =>
    read(name).catch((err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") return "";
      throw err;
    });

  const feedInfo = await readOptional("feed_info.txt");
  if (!feedInfo) warn(`${input("feed_info.txt")} not found: feed version and dates will be empty`);
  const { routes, routeTypeCounts, excludedRouteIds } = parseRoutes(await read("routes.txt"), excludedRouteTypes);
  const { trips, skippedCount } = parseTrips(await read("trips.txt"), routes, { prefixRouteToHeadsign });

  const wantedShapes = new Set(Object.values(trips).map((t) => t.shapeId).filter(Boolean));
  const shapePoints = await collectShapePoints(streamCsvRows(input("shapes.txt")), wantedShapes);
  const shapes = shapesFromPoints(shapePoints);
  const { geojson, routesWithoutShapes, duplicateShapeCount } = buildRoutesGeoJson(routes, trips, shapes);

  const modeCounts: Partial<Record<Mode, number>> = {};
  for (const route of Object.values(routes)) {
    modeCounts[route.mode] = (modeCounts[route.mode] ?? 0) + 1;
  }
  const timezone = parseAgencyTimezone(await read("agency.txt"));
  const meta = parseFeedInfo(feedInfo, builtAt, MODE_ORDER.filter((m) => modeCounts[m]), timezone);

  // Stop times, read in one pass: `scheduledModes` trips go to schedule.json (browser), every
  // other trip to stoptimes.json.gz (server; gzipped because STM's is about 146 MB as plain JSON), for delays when a feed sends only predicted times.
  const scheduledTrips = scheduledTripIds(routes, trips, scheduledModes);
  const realtimeTrips = new Set(Object.keys(trips).filter((id) => !scheduledTrips.has(id)));
  const { byTrip: allStopTimes, untimedCount } = await collectStopTimes(
    streamCsvRows(input("stop_times.txt")),
    new Set([...scheduledTrips, ...realtimeTrips]),
  );
  const stopTimes = new Map<string, StopTimeRow[]>();
  for (const id of scheduledTrips) {
    const rows = allStopTimes.get(id);
    if (rows) stopTimes.set(id, rows);
  }
  const tripStopTimes = buildTripStopTimes(allStopTimes, realtimeTrips);
  const usedStopIds = new Set([...stopTimes.values()].flatMap((rows) => rows.map((r) => r.stopId)));
  const usedServiceIds = new Set([...scheduledTrips].map((id) => trips[id].serviceId));
  const { schedule, stats: scheduleStats } = buildSchedule({
    feedVersion: meta.feedVersion,
    timezone,
    routes,
    trips,
    shapePoints,
    stopTimes,
    stops: parseStops(await read("stops.txt"), usedStopIds),
    services: parseCalendars(await readOptional("calendar.txt"), await readOptional("calendar_dates.txt"), usedServiceIds),
    scheduledModes,
  });

  const outputs: Record<string, number> = {};
  const files: [string, unknown][] = [
    [path.join(dataDir, "routes.json"), routes],
    [path.join(dataDir, "trips.json"), trips],
    [path.join(dataDir, "meta.json"), meta],
    [path.join(dataDir, "stoptimes.json.gz"), tripStopTimes],
    [path.join(publicDir, "routes.geojson"), geojson],
    [path.join(publicDir, "schedule.json"), schedule],
  ];
  for (const [file, data] of files) {
    outputs[file] = await writeJson(file, data);
  }

  return {
    routeCount: Object.keys(routes).length,
    modeCounts,
    routeTypeCounts,
    excludedRouteIds,
    tripCount: Object.keys(trips).length,
    skippedTripCount: skippedCount,
    shapeCount: shapes.size,
    routeFeatureCount: geojson.features.length,
    routesWithoutShapes,
    duplicateShapeCount,
    meta,
    schedule: { ...scheduleStats, untimedStopTimeCount: untimedCount },
    outputs,
  };
}
