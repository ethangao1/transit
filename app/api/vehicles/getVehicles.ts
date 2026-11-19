import { cacheLife } from "next/cache";
import { loadVehicles, type VehiclesResult } from "@/lib/realtime/loadVehicles";

/**
 * Shared server-side cache: all clients polling within the same window share one pair of
 * TransLink requests. `expire` under 5 minutes keeps this out of build-time prerendering,
 * so TransLink is only called at request time. Failures are cached for the same window,
 * which also stops a TransLink outage from triggering a request per client poll.
 */
export async function getVehicles(): Promise<VehiclesResult> {
  "use cache";
  cacheLife({ stale: 15, revalidate: 15, expire: 60 });
  return loadVehicles();
}
