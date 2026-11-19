import type { FeedMessage } from "./fetchFeeds";

/** Number(...) for protobuf int64 values, which decode as Long objects. */
export function toNum(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/**
 * Counts which fields a pair of feeds actually populates. Used to check what TransLink sends
 * (e.g. stop-level `delay` vs only absolute `time`) before relying on it.
 */
export function summarizeFeeds(positions: FeedMessage, tripUpdates: FeedMessage) {
  const vehicles = positions.entity.filter((e) => e.vehicle).map((e) => e.vehicle!);
  const updates = tripUpdates.entity.filter((e) => e.tripUpdate).map((e) => e.tripUpdate!);
  const stus = updates.flatMap((u) => u.stopTimeUpdate ?? []);
  const has = (obj: object | null | undefined, key: string) =>
    !!obj && Object.prototype.hasOwnProperty.call(obj, key);
  const count = <T>(list: T[], pred: (x: T) => boolean) => list.filter(pred).length;
  const updateTripIds = new Set(updates.map((u) => u.trip?.tripId).filter(Boolean));

  return {
    positions: {
      headerTimestamp: toNum(positions.header?.timestamp),
      gtfsRealtimeVersion: positions.header?.gtfsRealtimeVersion,
      entities: positions.entity.length,
      vehicles: vehicles.length,
      withPosition: count(vehicles, (v) => !!v.position),
      withBearing: count(vehicles, (v) => has(v.position, "bearing")),
      withSpeed: count(vehicles, (v) => has(v.position, "speed")),
      withTripId: count(vehicles, (v) => !!v.trip?.tripId),
      withRouteId: count(vehicles, (v) => !!v.trip?.routeId),
      withVehicleId: count(vehicles, (v) => !!v.vehicle?.id),
      withVehicleLabel: count(vehicles, (v) => !!v.vehicle?.label),
      withTimestamp: count(vehicles, (v) => has(v, "timestamp")),
      withCurrentStopSequence: count(vehicles, (v) => has(v, "currentStopSequence")),
      withStopId: count(vehicles, (v) => !!v.stopId),
      withTripUpdate: count(vehicles, (v) => updateTripIds.has(v.trip?.tripId ?? "")),
    },
    tripUpdates: {
      headerTimestamp: toNum(tripUpdates.header?.timestamp),
      entities: tripUpdates.entity.length,
      tripUpdates: updates.length,
      withTripLevelDelay: count(updates, (u) => has(u, "delay")),
      withTimestamp: count(updates, (u) => has(u, "timestamp")),
      withVehicle: count(updates, (u) => !!u.vehicle?.id),
      stopTimeUpdates: stus.length,
      withStopSequence: count(stus, (s) => has(s, "stopSequence")),
      withStopId: count(stus, (s) => !!s.stopId),
      arrivalDelay: count(stus, (s) => has(s.arrival, "delay")),
      arrivalTime: count(stus, (s) => has(s.arrival, "time")),
      departureDelay: count(stus, (s) => has(s.departure, "delay")),
      departureTime: count(stus, (s) => has(s.departure, "time")),
      noData: count(stus, (s) => s.scheduleRelationship === 2),
    },
  };
}
