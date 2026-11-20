import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { FeedMeta, Mode } from "../../lib/gtfs/types";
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
} from "./schedule";
import { buildRoutesGeoJson, collectShapePoints, shapesFromPoints, streamCsvRows } from "./shapes";
import { parseTrips } from "./trips";

export interface BuildOptions {
  /** Folder with the GTFS .txt files. */
  inputDir: string;
  /** Server-only outputs (routes.json, trips.json, meta.json). */
  dataDir: string;
  /** Browser-served outputs (routes.geojson, schedule.json). */
  publicDir: string;
  builtAt?: Date;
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

function parseFeedInfo(csvText: string, builtAt: Date): FeedMeta {
  const row = parseCsv(csvText)[0] ?? {};
  return {
    feedVersion: row.feed_version ?? "",
    feedStartDate: row.feed_start_date ?? "",
    feedEndDate: row.feed_end_date ?? "",
    builtAt: builtAt.toISOString(),
  };
}

async function writeJson(file: string, data: unknown): Promise<number> {
  const text = JSON.stringify(data);
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, text);
  return Buffer.byteLength(text);
}

/**
 * Converts the static GTFS into compact files.
 * Stages: feed info -> routes -> trips -> shapes -> schedule (stop_times of SCHEDULED_MODES).
 * Later stages (all stops, all stop_times) plug in here.
 */
export async function buildGtfs({
  inputDir,
  dataDir,
  publicDir,
  builtAt = new Date(),
}: BuildOptions): Promise<BuildResult> {
  const input = (name: string) => path.join(inputDir, name);
  const read = (name: string) => readFile(input(name), "utf8");
  // Optional GTFS files (e.g. calendar.txt when a feed only uses calendar_dates.txt).
  const readOptional = (name: string) =>
    read(name).catch((err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") return "";
      throw err;
    });

  const meta = parseFeedInfo(await read("feed_info.txt"), builtAt);
  const { routes, routeTypeCounts, excludedRouteIds } = parseRoutes(await read("routes.txt"));
  const { trips, skippedCount } = parseTrips(await read("trips.txt"), routes);

  const wantedShapes = new Set(Object.values(trips).map((t) => t.shapeId).filter(Boolean));
  const shapePoints = await collectShapePoints(streamCsvRows(input("shapes.txt")), wantedShapes);
  const shapes = shapesFromPoints(shapePoints);
  const { geojson, routesWithoutShapes, duplicateShapeCount } = buildRoutesGeoJson(routes, trips, shapes);

  // Schedule stage: stop times for modes without realtime data (SCHEDULED_MODES).
  const scheduledTrips = scheduledTripIds(routes, trips);
  const { byTrip: stopTimes, untimedCount } = await collectStopTimes(
    streamCsvRows(input("stop_times.txt")),
    scheduledTrips,
  );
  const usedStopIds = new Set([...stopTimes.values()].flatMap((rows) => rows.map((r) => r.stopId)));
  const usedServiceIds = new Set([...scheduledTrips].map((id) => trips[id].serviceId));
  const { schedule, stats: scheduleStats } = buildSchedule({
    feedVersion: meta.feedVersion,
    timezone: parseAgencyTimezone(await read("agency.txt")),
    routes,
    trips,
    shapePoints,
    stopTimes,
    stops: parseStops(await read("stops.txt"), usedStopIds),
    services: parseCalendars(await readOptional("calendar.txt"), await readOptional("calendar_dates.txt"), usedServiceIds),
  });

  const modeCounts: Partial<Record<Mode, number>> = {};
  for (const route of Object.values(routes)) {
    modeCounts[route.mode] = (modeCounts[route.mode] ?? 0) + 1;
  }

  const outputs: Record<string, number> = {};
  const files: [string, unknown][] = [
    [path.join(dataDir, "routes.json"), routes],
    [path.join(dataDir, "trips.json"), trips],
    [path.join(dataDir, "meta.json"), meta],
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
