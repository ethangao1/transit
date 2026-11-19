import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { FeedMeta, Mode } from "../../lib/gtfs/types";
import { parseCsv } from "./csv";
import { parseRoutes } from "./routes";
import { parseTrips } from "./trips";

export interface BuildResult {
  routeCount: number;
  modeCounts: Partial<Record<Mode, number>>;
  routeTypeCounts: Record<string, number>;
  excludedRouteIds: string[];
  tripCount: number;
  skippedTripCount: number;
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
  await writeFile(file, text);
  return Buffer.byteLength(text);
}

/**
 * Converts the static GTFS in `inputDir` into compact lookup files in `outputDir`.
 * Stages: feed info -> routes -> trips. Later stages (shapes, stops) plug in here.
 */
export async function buildGtfs(
  inputDir: string,
  outputDir: string,
  builtAt: Date = new Date(),
): Promise<BuildResult> {
  const read = (name: string) => readFile(path.join(inputDir, name), "utf8");

  const meta = parseFeedInfo(await read("feed_info.txt"), builtAt);
  const { routes, routeTypeCounts, excludedRouteIds } = parseRoutes(await read("routes.txt"));
  const { trips, skippedCount } = parseTrips(await read("trips.txt"), routes);

  const modeCounts: Partial<Record<Mode, number>> = {};
  for (const route of Object.values(routes)) {
    modeCounts[route.mode] = (modeCounts[route.mode] ?? 0) + 1;
  }

  await mkdir(outputDir, { recursive: true });
  const outputs: Record<string, number> = {};
  for (const [name, data] of [
    ["routes.json", routes],
    ["trips.json", trips],
    ["meta.json", meta],
  ] as const) {
    const file = path.join(outputDir, name);
    outputs[file] = await writeJson(file, data);
  }

  return {
    routeCount: Object.keys(routes).length,
    modeCounts,
    routeTypeCounts,
    excludedRouteIds,
    tripCount: Object.keys(trips).length,
    skippedTripCount: skippedCount,
    meta,
    outputs,
  };
}
