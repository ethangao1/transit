// Merges vehicle positions, trip updates and static GTFS lookups into Vehicle records.
// Pure functions: no I/O, no Next.js imports.
import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import type { RoutesById, TripsById } from "../gtfs/types";
import type { FeedMessage } from "./fetchFeeds";
import { toNum } from "./summarize";
import type { Vehicle } from "./types";

type ITripUpdate = GtfsRealtimeBindings.transit_realtime.ITripUpdate;
type IVehiclePosition = GtfsRealtimeBindings.transit_realtime.IVehiclePosition;

const CANCELED = GtfsRealtimeBindings.transit_realtime.TripDescriptor.ScheduleRelationship.CANCELED;

/**
 * Trip updates grouped by trip_id. One trip_id can have several updates (e.g. two vehicles
 * running the same trip), so each entry is a list. Reusable for per-stop arrivals later.
 */
export type TripUpdateIndex = Map<string, ITripUpdate[]>;

export function indexTripUpdates(feed: FeedMessage): TripUpdateIndex {
  const index: TripUpdateIndex = new Map();
  for (const entity of feed.entity) {
    const update = entity.tripUpdate;
    const tripId = update?.trip?.tripId;
    if (!update || !tripId) continue;
    const list = index.get(tripId);
    if (list) list.push(update);
    else index.set(tripId, [update]);
  }
  return index;
}

/** Picks the update for this vehicle: same trip_id, preferring one that names this vehicle. */
export function findTripUpdate(
  index: TripUpdateIndex,
  tripId: string | null | undefined,
  vehicleId: string | null | undefined,
): ITripUpdate | null {
  if (!tripId) return null;
  const list = index.get(tripId);
  if (!list || list.length === 0) return null;
  if (vehicleId) {
    const exact = list.find((u) => u.vehicle?.id === vehicleId);
    if (exact) return exact;
    // Every update names a different vehicle: none of them describes this one.
    if (list.every((u) => u.vehicle?.id)) return null;
  }
  return list.find((u) => !u.vehicle?.id) ?? list[0];
}

const hasDelay = (e: { delay?: number | null } | null | undefined): e is { delay: number } =>
  !!e && typeof e.delay === "number" && Object.prototype.hasOwnProperty.call(e, "delay");

/**
 * Delay in seconds for a vehicle on this trip (see docs/PLAN.md, Delay selection):
 * cancelled → null; else first stop update at/after the vehicle's stop sequence that has a
 * delay (arrival, then departure); else trip-level delay; else null.
 */
export function selectDelay(
  update: ITripUpdate | null,
  currentStopSequence: number | null,
): number | null {
  if (!update) return null;
  if (update.trip?.scheduleRelationship === CANCELED) return null;

  const fromSeq = currentStopSequence ?? 0;
  for (const stu of update.stopTimeUpdate ?? []) {
    if ((stu.stopSequence ?? 0) < fromSeq) continue;
    if (hasDelay(stu.arrival)) return stu.arrival.delay;
    if (hasDelay(stu.departure)) return stu.departure.delay;
  }
  return hasDelay(update) ? update.delay : null;
}

export interface MergeLookups {
  routes: RoutesById;
  trips: TripsById;
}

function toVehicle(
  pos: IVehiclePosition,
  entityId: string,
  index: TripUpdateIndex,
  { routes, trips }: MergeLookups,
): Vehicle | null {
  const p = pos.position;
  const lat = p?.latitude;
  const lon = p?.longitude;
  if (typeof lat !== "number" || typeof lon !== "number" || !Number.isFinite(lat) || !Number.isFinite(lon)) {
    return null;
  }

  const id = pos.vehicle?.id || entityId;
  const tripId = pos.trip?.tripId || null;
  const trip = tripId ? trips[tripId] : undefined;
  // Unknown trip (e.g. newer GTFS than our build): fall back to the realtime route_id.
  const routeId = trip?.routeId ?? (pos.trip?.routeId || null);
  const route = routeId ? routes[routeId] : undefined;
  const currentStopSequence = Object.prototype.hasOwnProperty.call(pos, "currentStopSequence")
    ? (pos.currentStopSequence ?? null)
    : null;
  const update = findTripUpdate(index, tripId, id);
  const bearing =
    p && Object.prototype.hasOwnProperty.call(p, "bearing") && Number.isFinite(p.bearing) ? p.bearing! : null;
  const directionId =
    trip?.directionId ??
    (pos.trip && Object.prototype.hasOwnProperty.call(pos.trip, "directionId") ? (pos.trip.directionId ?? null) : null);

  return {
    id,
    label: pos.vehicle?.label || id,
    lat,
    lon,
    bearing,
    tripId,
    routeId,
    routeShortName: route?.shortName ?? null,
    mode: route?.mode ?? null,
    color: route?.color ?? null,
    headsign: trip?.headsign || null,
    shapeId: trip?.shapeId || null,
    directionId,
    delaySec: selectDelay(update, currentStopSequence),
    canceled: update?.trip?.scheduleRelationship === CANCELED,
    stopId: pos.stopId || null,
    currentStopSequence,
    timestamp: toNum(pos.timestamp),
  };
}

/** Builds Vehicle records. Vehicles without a usable position are skipped. */
export function buildVehicles(
  positions: FeedMessage,
  tripUpdates: FeedMessage | TripUpdateIndex,
  lookups: MergeLookups,
): Vehicle[] {
  const index = tripUpdates instanceof Map ? tripUpdates : indexTripUpdates(tripUpdates);
  const vehicles: Vehicle[] = [];
  for (const entity of positions.entity) {
    if (!entity.vehicle) continue;
    const v = toVehicle(entity.vehicle, entity.id, index, lookups);
    if (v) vehicles.push(v);
  }
  return vehicles;
}
