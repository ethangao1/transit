// Fetch both feeds, merge with static GTFS, and return a plain, serializable result.
// No Next.js imports: the route handler caches this, and a future push server can call it directly.
import { getLookups, type GtfsLookups } from "../gtfs/lookups";
import { fetchFeeds, FeedFetchError, MissingApiKeyError, type FetchOptions } from "./fetchFeeds";
import { buildVehicles } from "./merge";
import { toNum } from "./summarize";
import type { VehiclesResponse } from "./types";

export type VehiclesResult =
  | { ok: true; data: VehiclesResponse }
  | { ok: false; kind: "missing_api_key" | "upstream" | "internal"; message: string };

export interface LoadVehiclesDeps extends FetchOptions {
  lookups?: () => Promise<GtfsLookups>;
  now?: () => number;
}

/** Never throws: errors become `{ ok: false }` so they survive caching and serialization. */
export async function loadVehicles(deps: LoadVehiclesDeps = {}): Promise<VehiclesResult> {
  const { lookups = getLookups, now = Date.now, ...fetchOptions } = deps;
  try {
    const [{ positions, tripUpdates }, staticData] = await Promise.all([fetchFeeds(fetchOptions), lookups()]);
    return {
      ok: true,
      data: {
        generatedAt: now(),
        feedTimestamp: toNum(positions.header?.timestamp),
        vehicles: buildVehicles(positions, tripUpdates, staticData),
      },
    };
  } catch (err) {
    if (err instanceof MissingApiKeyError) {
      return { ok: false, kind: "missing_api_key", message: "Server is missing TRANSLINK_API_KEY" };
    }
    if (err instanceof FeedFetchError) {
      return { ok: false, kind: "upstream", message: err.message };
    }
    // Unexpected (e.g. data/gtfs missing). Log server-side; don't leak details to clients.
    console.error("loadVehicles failed:", err);
    return { ok: false, kind: "internal", message: "Failed to build vehicle data" };
  }
}

const STATUS: Record<Exclude<VehiclesResult, { ok: true }>["kind"], number> = {
  missing_api_key: 500,
  upstream: 502,
  internal: 500,
};

/** Maps a result to a JSON Response. */
export function vehiclesResultToResponse(result: VehiclesResult): Response {
  const headers = { "Cache-Control": "no-store" };
  if (result.ok) return Response.json(result.data, { headers });
  return Response.json({ error: result.message }, { status: STATUS[result.kind], headers });
}
