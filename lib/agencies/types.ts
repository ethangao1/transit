// Per-agency configuration. Framework-free (no Next.js imports) and secret-free: API keys are
// referenced by env var name only.
import type { Mode } from "../gtfs/types";

/** How a realtime feed request is authenticated. */
export type RealtimeAuth =
  /** Append `?<param>=<value of process.env[envVar]>` to every feed URL. */
  | { type: "query"; param: string; envVar: string }
  /** Send the value of process.env[envVar] in the `header` HTTP header; the URL stays key-free. */
  | { type: "header"; header: string; envVar: string }
  | { type: "none" };

export interface RealtimeConfig {
  /** GTFS-realtime VehiclePositions feed URL. */
  positions: string;
  /** GTFS-realtime TripUpdates feed URL. */
  tripUpdates: string;
  /** GTFS-realtime Alerts feed URL. Recorded only; alerts aren't used yet. */
  alerts?: string;
  auth: RealtimeAuth;
}

export interface AgencyNotice {
  text: string;
  href?: string;
}

export interface AgencyConfig {
  /** Short, URL-safe id; also the folder name under gtfs-static/, data/gtfs/ and public/gtfs/. */
  id: string;
  name: string;
  city: string;
  /** Initial map centre, [lon, lat]. */
  center: [number, number];
  zoom: number;
  /** Raw GTFS input (gitignored), relative to the project root. */
  staticDir: string;
  /** Server-only build output (routes.json, trips.json, meta.json), relative to the project root. */
  dataDir: string;
  /** Browser-served build output (routes.geojson, schedule.json), relative to the project root. */
  publicDir: string;
  /** URL path that `publicDir` is served at, e.g. "/gtfs/translink". */
  publicUrl: string;
  /** route_type values left out of the project entirely. */
  excludedRouteTypes: readonly number[];
  /** Modes shown from the schedule because the realtime feed has none of their vehicles. */
  scheduledModes: readonly Mode[];
  /**
   * Set when trip_headsign is only a direction (the STM's "Ouest", "Nord"): the build then writes
   * "<route> – <headsign>" so popups name the route. Leave unset when headsigns already name it.
   */
  prefixRouteToHeadsign?: boolean;
  /** Display labels for this agency's modes. Missing modes use the generic labels. */
  modeLabels: Partial<Record<Mode, string>>;
  /** Data licence / attribution notice shown in the footer. */
  notice: AgencyNotice;
  /** Realtime feeds, or null when the agency has none. */
  realtime: RealtimeConfig | null;
}

/** Fields derived from `id`. */
export function agencyPaths(id: string): Pick<AgencyConfig, "staticDir" | "dataDir" | "publicDir" | "publicUrl"> {
  return {
    staticDir: `gtfs-static/${id}`,
    dataDir: `data/gtfs/${id}`,
    publicDir: `public/gtfs/${id}`,
    publicUrl: `/gtfs/${id}`,
  };
}
