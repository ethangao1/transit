import type { Mode } from "../gtfs/types";

/** One live vehicle as sent to the browser. Plain JSON, no protobuf types. */
export interface Vehicle {
  /** Vehicle id from the feed (TransLink: fleet number). */
  id: string;
  label: string;
  lat: number;
  lon: number;
  /** Degrees clockwise from north. TransLink doesn't send it today, so usually null. */
  bearing: number | null;
  tripId: string | null;
  routeId: string | null;
  /** Display route number ("99", "R4"), or null when the route is unknown. */
  routeShortName: string | null;
  mode: Mode | null;
  /** "#rrggbb" route colour, or null when the route is unknown. */
  color: string | null;
  headsign: string | null;
  shapeId: string | null;
  directionId: number | null;
  /** Seconds late (negative = early); null when there's no prediction or the trip is cancelled. */
  delaySec: number | null;
  /** Trip is cancelled in the trip-updates feed. */
  canceled: boolean;
  /** Stop the vehicle is at or heading to. */
  stopId: string | null;
  currentStopSequence: number | null;
  /** When the position was measured, epoch seconds. */
  timestamp: number | null;
}

export interface VehiclesResponse {
  /** When the server built this response, epoch milliseconds. */
  generatedAt: number;
  /** Header timestamp of the position feed, epoch seconds. */
  feedTimestamp: number | null;
  vehicles: Vehicle[];
}
