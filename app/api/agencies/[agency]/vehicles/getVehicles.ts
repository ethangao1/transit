import { cacheLife } from "next/cache";
import { getAgency } from "@/lib/agencies";
import { loadVehicles, type VehiclesResult } from "@/lib/realtime/loadVehicles";

/**
 * Shared server-side cache, one entry per agency (`agencyId` is part of the cache key): all
 * clients polling within the same window share one pair of feed requests. `expire` under
 * 5 minutes keeps this out of build-time prerendering, so feeds are only called at request time.
 * Failures are cached for the same window, which also stops an outage from triggering a request
 * per client poll. Takes the id rather than the config so the key stays a plain string.
 */
export async function getVehicles(agencyId: string): Promise<VehiclesResult> {
  "use cache";
  cacheLife({ stale: 60, revalidate: 60, expire: 120 });
  return loadVehicles(getAgency(agencyId));
}
