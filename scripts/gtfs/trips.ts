import type { RouteInfo, RoutesById, TripsById } from "../../lib/gtfs/types";
import { parseCsv } from "./csv";

export interface ParsedTrips {
  trips: TripsById;
  /** Trips dropped because their route is not in `routes` (e.g. excluded HandyDART). */
  skippedCount: number;
}

/**
 * The route as shown before a headsign: the long name when it already contains the number
 * ("Ligne 1 - Verte"), otherwise number and name ("24 Sherbrooke").
 */
export function routeTitle(route: Pick<RouteInfo, "shortName" | "longName">): string {
  const { shortName, longName } = route;
  if (!longName || longName === shortName) return shortName;
  if (!shortName || longName.includes(shortName)) return longName;
  return `${shortName} ${longName}`;
}

/**
 * Builds the trip_id lookup, keeping only trips whose route is in `routes`. With
 * `prefixRouteToHeadsign` (for feeds whose headsigns are only a direction, like the STM's "Ouest"),
 * each headsign becomes "<route title> – <headsign>".
 */
export function parseTrips(
  csvText: string | Buffer,
  routes: RoutesById,
  { prefixRouteToHeadsign = false }: { prefixRouteToHeadsign?: boolean } = {},
): ParsedTrips {
  const trips: TripsById = {};
  let skippedCount = 0;

  for (const row of parseCsv(csvText)) {
    if (!(row.route_id in routes)) {
      skippedCount++;
      continue;
    }
    const direction = row.direction_id?.trim() ?? "";
    let headsign = row.trip_headsign?.trim() ?? "";
    if (prefixRouteToHeadsign) {
      const title = routeTitle(routes[row.route_id]);
      headsign = headsign ? `${title} – ${headsign}` : title;
    }
    trips[row.trip_id] = {
      routeId: row.route_id,
      headsign,
      directionId: direction === "" ? null : Number(direction),
      shapeId: row.shape_id ?? "",
      serviceId: row.service_id ?? "",
    };
  }

  return { trips, skippedCount };
}
