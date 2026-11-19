import type { RoutesById, TripsById } from "../../lib/gtfs/types";
import { parseCsv } from "./csv";

export interface ParsedTrips {
  trips: TripsById;
  /** Trips dropped because their route is not in `routes` (e.g. excluded HandyDART). */
  skippedCount: number;
}

/** Builds the trip_id lookup, keeping only trips whose route is in `routes`. */
export function parseTrips(csvText: string | Buffer, routes: RoutesById): ParsedTrips {
  const trips: TripsById = {};
  let skippedCount = 0;

  for (const row of parseCsv(csvText)) {
    if (!(row.route_id in routes)) {
      skippedCount++;
      continue;
    }
    const direction = row.direction_id?.trim() ?? "";
    trips[row.trip_id] = {
      routeId: row.route_id,
      headsign: row.trip_headsign ?? "",
      directionId: direction === "" ? null : Number(direction),
      shapeId: row.shape_id ?? "",
      serviceId: row.service_id ?? "",
    };
  }

  return { trips, skippedCount };
}
