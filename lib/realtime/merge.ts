// Merges vehicle positions, trip updates and static GTFS lookups into Vehicle records.
// Pure functions: no I/O, no Next.js imports.
import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import type { RoutesById, StopTimesById, TripStopTimes, TripsById } from "../gtfs/types";
import { addDays, localDate, serviceDayStartMs } from "../schedule/serviceDays";
import type { FeedMessage } from "./fetchFeeds";
import { toNum } from "./summarize";
import type { Vehicle } from "./types";

type ITripUpdate = GtfsRealtimeBindings.transit_realtime.ITripUpdate;
type IVehiclePosition = GtfsRealtimeBindings.transit_realtime.IVehiclePosition;
type IStopTimeEvent = GtfsRealtimeBindings.transit_realtime.TripUpdate.IStopTimeEvent;
type IStopTimeUpdate = GtfsRealtimeBindings.transit_realtime.TripUpdate.IStopTimeUpdate;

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

/** Predicted time of a stop time event, epoch seconds, or null when it has none. */
function eventTime(e: IStopTimeEvent | null | undefined): number | null {
  if (!e || !Object.prototype.hasOwnProperty.call(e, "time")) return null;
  const t = toNum(e.time);
  return t !== null && t > 0 ? t : null;
}

/** The trip's scheduled times, for working out delays from predicted times. */
export interface TripSchedule {
  times: TripStopTimes;
  /** Agency timezone (IANA). */
  timezone: string;
}

/** Index of the stop in `times` that a stop time update refers to: by stop_sequence, else stop_id. */
function scheduledIndex(times: TripStopTimes, stu: IStopTimeUpdate): number {
  if (typeof stu.stopSequence === "number" && Object.prototype.hasOwnProperty.call(stu, "stopSequence")) {
    return times.seq.indexOf(stu.stopSequence);
  }
  return stu.stopId ? times.stops.indexOf(stu.stopId) : -1;
}

/**
 * Seconds between a predicted time and a scheduled time (seconds since service-day start).
 * The service day is the trip's start_date when given; otherwise whichever of the predicted
 * local date and the days either side puts the scheduled time closest to the prediction (trips
 * after midnight belong to the previous service day).
 */
export function delayFromTime(
  predictedSec: number,
  scheduledSec: number,
  timezone: string,
  startDate?: string | null,
): number {
  const predictedMs = predictedSec * 1000;
  const dates =
    startDate && /^\d{8}$/.test(startDate)
      ? [startDate]
      : [-1, 0, 1].map((d) => addDays(localDate(predictedMs, timezone), d));
  let best: number | null = null;
  for (const date of dates) {
    const delay = Math.round((predictedMs - serviceDayStartMs(date, timezone)) / 1000 - scheduledSec);
    if (best === null || Math.abs(delay) < Math.abs(best)) best = delay;
  }
  return best!;
}

/** Delay at one stop from its predicted arrival (else departure) and the static timetable. */
function delayFromSchedule(stu: IStopTimeUpdate, schedule: TripSchedule, startDate?: string | null): number | null {
  const i = scheduledIndex(schedule.times, stu);
  if (i < 0) return null;
  const arrival = eventTime(stu.arrival);
  if (arrival !== null) return delayFromTime(arrival, schedule.times.arr[i], schedule.timezone, startDate);
  const departure = eventTime(stu.departure);
  const dep = schedule.times.dep ?? schedule.times.arr;
  if (departure !== null) return delayFromTime(departure, dep[i], schedule.timezone, startDate);
  return null;
}

/**
 * Delay in seconds for a vehicle on this trip (see docs/PLAN.md, Delay selection):
 * cancelled → null; else the first stop update at/after the vehicle's stop sequence that gives
 * a delay: its `delay` (arrival, then departure), or, when it only has a predicted `time`, that
 * time minus the scheduled time (needs `schedule`); else trip-level delay; else null.
 */
export function selectDelay(
  update: ITripUpdate | null,
  currentStopSequence: number | null,
  schedule?: TripSchedule | null,
): number | null {
  if (!update) return null;
  if (update.trip?.scheduleRelationship === CANCELED) return null;

  const fromSeq = currentStopSequence ?? 0;
  for (const stu of update.stopTimeUpdate ?? []) {
    if ((stu.stopSequence ?? 0) < fromSeq) continue;
    if (hasDelay(stu.arrival)) return stu.arrival.delay;
    if (hasDelay(stu.departure)) return stu.departure.delay;
    if (schedule) {
      const delay = delayFromSchedule(stu, schedule, update.trip?.startDate);
      if (delay !== null) return delay;
    }
  }
  return hasDelay(update) ? update.delay : null;
}

export interface MergeLookups {
  routes: RoutesById;
  trips: TripsById;
  /** Scheduled times per trip, for feeds that send only predicted times. */
  stopTimes?: StopTimesById;
  /** Agency timezone; needed with `stopTimes`. */
  meta?: { timezone?: string };
}

function tripSchedule(
  tripId: string | null,
  stopTimes: StopTimesById | undefined,
  timezone: string | undefined,
): TripSchedule | null {
  const times = tripId && stopTimes ? stopTimes[tripId] : undefined;
  return times && timezone ? { times, timezone } : null;
}

function toVehicle(
  pos: IVehiclePosition,
  entityId: string,
  index: TripUpdateIndex,
  { routes, trips, stopTimes, meta }: MergeLookups,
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
    delaySec: selectDelay(update, currentStopSequence, tripSchedule(tripId, stopTimes, meta?.timezone)),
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
