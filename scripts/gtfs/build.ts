import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { FeedMeta, Mode } from "../../lib/gtfs/types";
import { parseCsv } from "./csv";
import { parseRoutes } from "./routes";
import { buildRoutesGeoJson, collectShapes, streamCsvRows } from "./shapes";
import { parseTrips } from "./trips";

export interface BuildOptions {
  /** Folder with the GTFS .txt files. */
  inputDir: string;
  /** Server-only outputs (routes.json, trips.json, meta.json). */
  dataDir: string;
  /** Browser-served outputs (routes.geojson). */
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
 * Stages: feed info -> routes -> trips -> shapes. Later stages (stops, stop_times) plug in here.
 */
export async function buildGtfs({
  inputDir,
  dataDir,
  publicDir,
  builtAt = new Date(),
}: BuildOptions): Promise<BuildResult> {
  const input = (name: string) => path.join(inputDir, name);
  const read = (name: string) => readFile(input(name), "utf8");

  const meta = parseFeedInfo(await read("feed_info.txt"), builtAt);
  const { routes, routeTypeCounts, excludedRouteIds } = parseRoutes(await read("routes.txt"));
  const { trips, skippedCount } = parseTrips(await read("trips.txt"), routes);

  const wantedShapes = new Set(Object.values(trips).map((t) => t.shapeId).filter(Boolean));
  const shapes = await collectShapes(streamCsvRows(input("shapes.txt")), wantedShapes);
  const { geojson, routesWithoutShapes, duplicateShapeCount } = buildRoutesGeoJson(routes, trips, shapes);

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
    outputs,
  };
}
