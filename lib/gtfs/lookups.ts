// Loads an agency's generated static GTFS lookups (data/gtfs/<agency>/*.json) once per process.
// Plain Node, no Next.js imports, so a standalone push server can reuse it.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { gunzip } from "node:zlib";
import type { FeedMeta, RoutesById, StopTimesById, TripsById } from "./types";

export interface GtfsLookups {
  routes: RoutesById;
  trips: TripsById;
  /** Scheduled times of every realtime trip (stoptimes.json.gz). */
  stopTimes: StopTimesById;
  meta: FeedMeta;
}

const cache = new Map<string, Promise<GtfsLookups>>();

const gunzipAsync = promisify(gunzip);

/** Reads a JSON file, decompressing it first when its name ends in .gz. */
async function readJson<T>(file: string): Promise<T> {
  const bytes = await readFile(file);
  const text = file.endsWith(".gz") ? (await gunzipAsync(bytes)).toString("utf8") : bytes.toString("utf8");
  return JSON.parse(text) as T;
}

async function load(dir: string): Promise<GtfsLookups> {
  const [routes, trips, stopTimes, meta] = await Promise.all([
    readJson<RoutesById>(path.join(dir, "routes.json")),
    readJson<TripsById>(path.join(dir, "trips.json")),
    readJson<StopTimesById>(path.join(dir, "stoptimes.json.gz")),
    readJson<FeedMeta>(path.join(dir, "meta.json")),
  ]);
  return { routes, trips, stopTimes, meta };
}

/**
 * Absolute path of an agency's data dir (`AgencyConfig.dataDir`, i.e. data/gtfs/<id>).
 * Spelled out with literal segments so Next's file tracing only includes data/gtfs.
 */
export function agencyDataDir(agencyId: string): string {
  return path.join(process.cwd(), "data", "gtfs", agencyId);
}

/**
 * Returns the lookups in `dir` (e.g. agencyDataDir(id)), reading the files only on the first
 * call. Lookups are per agency, because GTFS ids collide across agencies.
 */
export function getLookups(dir: string): Promise<GtfsLookups> {
  let entry = cache.get(dir);
  if (!entry) {
    entry = load(dir);
    // Don't cache a failed load, so a later call can retry (e.g. after gtfs:build).
    entry.catch(() => cache.delete(dir));
    cache.set(dir, entry);
  }
  return entry;
}
