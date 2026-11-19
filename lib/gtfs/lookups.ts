// Loads the generated static GTFS lookups (data/gtfs/*.json) once per process.
// Plain Node, no Next.js imports, so a standalone push server can reuse it.
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { FeedMeta, RoutesById, TripsById } from "./types";

export interface GtfsLookups {
  routes: RoutesById;
  trips: TripsById;
  meta: FeedMeta;
}

export const DEFAULT_DATA_DIR = path.join(process.cwd(), "data", "gtfs");

const cache = new Map<string, Promise<GtfsLookups>>();

async function readJson<T>(file: string): Promise<T> {
  return JSON.parse(await readFile(file, "utf8")) as T;
}

async function load(dir: string): Promise<GtfsLookups> {
  const [routes, trips, meta] = await Promise.all([
    readJson<RoutesById>(path.join(dir, "routes.json")),
    readJson<TripsById>(path.join(dir, "trips.json")),
    readJson<FeedMeta>(path.join(dir, "meta.json")),
  ]);
  return { routes, trips, meta };
}

/** Returns the lookups for `dir`, reading the files only on the first call. */
export function getLookups(dir: string = DEFAULT_DATA_DIR): Promise<GtfsLookups> {
  let entry = cache.get(dir);
  if (!entry) {
    entry = load(dir);
    // Don't cache a failed load, so a later call can retry (e.g. after gtfs:build).
    entry.catch(() => cache.delete(dir));
    cache.set(dir, entry);
  }
  return entry;
}
