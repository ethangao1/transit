// Shared GTFS types used by the build script (scripts/) and the server (lib/, app/).
// Keep this file free of Next.js imports so a standalone push server can reuse it.

/**
 * Generic vehicle modes, from GTFS route_type:
 * 0 tram, 1 metro, 2 rail, 3 bus, 4 ferry; extended 100s rail, 400s metro, 700s bus, 900s tram, 1000s ferry.
 */
export type Mode = "bus" | "metro" | "tram" | "rail" | "ferry" | "other";

/** Every mode, in toggle order. */
export const MODE_ORDER: readonly Mode[] = ["bus", "metro", "tram", "ferry", "rail", "other"];

export interface RouteInfo {
  routeId: string;
  /** Display number, leading zeros removed ("002" -> "2"). Falls back to longName. */
  shortName: string;
  longName: string;
  mode: Mode;
  /** "#rrggbb" */
  color: string;
  /** True when routes.txt gives a route_color (e.g. RapidBus, 99 B-Line); false when `color` is our default. */
  hasCustomColor: boolean;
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
  hasCustomColor: boolean;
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
  /** Modes with at least one route in the data, in MODE_ORDER. */
  modes: Mode[];
  /** agency_timezone (IANA), used to place scheduled times on a service day. */
  timezone: string;
}

/**
 * Scheduled times of one trip, copied from stop_times.txt for every stop (no offsets).
 * Times are seconds since the start of the service day ("noon − 12 h"); they can exceed 86400.
 */
export interface TripStopTimes {
  /** stop_sequence of each stop, ascending. */
  seq: number[];
  /** stop_id of each stop. */
  stops: string[];
  /** Arrival at each stop. */
  arr: number[];
  /** Departure at each stop. Omitted when every departure equals its arrival. */
  dep?: number[];
}

/** data/gtfs/<id>/stoptimes.json.gz (gzipped JSON): scheduled times of every trip shown from realtime data. */
export type StopTimesById = Record<string, TripStopTimes>;
