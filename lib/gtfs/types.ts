// Shared GTFS types used by the build script (scripts/) and the server (lib/, app/).
// Keep this file free of Next.js imports so a standalone push server can reuse it.

export type Mode = "bus" | "skytrain" | "rail" | "ferry" | "other";

export interface RouteInfo {
  routeId: string;
  /** Display number, leading zeros removed ("002" -> "2"). Falls back to longName. */
  shortName: string;
  longName: string;
  mode: Mode;
  /** "#rrggbb" */
  color: string;
  /** "#rrggbb" */
  textColor: string;
}

export interface TripInfo {
  routeId: string;
  headsign: string;
  /** 0 or 1, or null when not given. */
  directionId: number | null;
  shapeId: string;
  serviceId: string;
}

/** Properties of each feature in public/gtfs/routes.geojson (feature id = routeId). */
export interface RouteFeatureProperties {
  routeId: string;
  shortName: string;
  longName: string;
  mode: Mode;
  color: string;
}

export type RoutesById = Record<string, RouteInfo>;
export type TripsById = Record<string, TripInfo>;

export interface FeedMeta {
  feedVersion: string;
  /** YYYYMMDD */
  feedStartDate: string;
  /** YYYYMMDD */
  feedEndDate: string;
  /** ISO timestamp of when the build ran. */
  builtAt: string;
}
