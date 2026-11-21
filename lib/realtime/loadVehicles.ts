// Fetch an agency's feeds, merge with its static GTFS, and return a plain, serializable result.
// No Next.js imports: the route handler caches this, and a future push server can call it directly.
import type { AgencyConfig } from "../agencies/types";
import { agencyDataDir, getLookups, type GtfsLookups } from "../gtfs/lookups";
import { fetchFeeds, FeedFetchError, MissingApiKeyError, type FetchOptions } from "./fetchFeeds";
import { buildVehicles } from "./merge";
import { toNum } from "./summarize";
import type { VehiclesResponse } from "./types";

export type VehiclesResult =
  | { ok: true; data: VehiclesResponse }
  | { ok: false; kind: "not_found" | "missing_api_key" | "upstream" | "internal"; message: string };

export interface LoadVehiclesDeps extends Omit<FetchOptions, "agencyName"> {
  lookups?: () => Promise<GtfsLookups>;
  now?: () => number;
}

/** Never throws: errors become `{ ok: false }` so they survive caching and serialization. */
export async function loadVehicles(agency: AgencyConfig, deps: LoadVehiclesDeps = {}): Promise<VehiclesResult> {
  const { lookups = () => getLookups(agencyDataDir(agency.id)), now = Date.now, ...fetchOptions } = deps;
  const { realtime } = agency;
  if (!realtime) {
    return { ok: false, kind: "not_found", message: `${agency.name} has no realtime data` };
  }
  try {
    const [{ positions, tripUpdates }, staticData] = await Promise.all([
      fetchFeeds(realtime, { ...fetchOptions, agencyName: agency.name }),
      lookups(),
    ]);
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
      return { ok: false, kind: "missing_api_key", message: `Server is missing ${err.envVar}` };
    }
    if (err instanceof FeedFetchError) {
      return { ok: false, kind: "upstream", message: err.message };
    }
    // Unexpected (e.g. data/gtfs/<agency> missing). Log server-side; don't leak details to clients.
    console.error(`loadVehicles failed for ${agency.id}:`, err);
    return { ok: false, kind: "internal", message: `Failed to build ${agency.name} vehicle data` };
  }
}

const STATUS: Record<Exclude<VehiclesResult, { ok: true }>["kind"], number> = {
  not_found: 404,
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
