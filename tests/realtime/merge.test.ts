import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { gzipSync } from "node:zlib";
import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import { describe, expect, it } from "vitest";
import { agencyDataDir, getLookups } from "../../lib/gtfs/lookups";
import type { RoutesById, TripsById } from "../../lib/gtfs/types";
import { decodeFeed } from "../../lib/realtime/fetchFeeds";
import { buildVehicles, delayFromTime, findTripUpdate, indexTripUpdates, selectDelay } from "../../lib/realtime/merge";
import { serviceDayStartMs } from "../../lib/schedule/serviceDays";

const { FeedMessage, TripUpdate } = GtfsRealtimeBindings.transit_realtime;

/** Round-trips through protobuf encoding so fields behave exactly like a real decoded feed. */
const feed = (entity: object[]) =>
  decodeFeed(
    FeedMessage.encode(
      FeedMessage.fromObject({ header: { gtfsRealtimeVersion: "2.0", timestamp: 1795058146 }, entity }),
    ).finish(),
  );

const routes: RoutesById = {
  "6641": { routeId: "6641", shortName: "99", longName: "Broadway B-Line", mode: "bus", color: "#d04110", hasCustomColor: true, textColor: "#ffffff" },
  "6612": { routeId: "6612", shortName: "2", longName: "Macdonald", mode: "bus", color: "#4a90d9", hasCustomColor: false, textColor: "#ffffff" },
};
const trips: TripsById = {
  T99: { routeId: "6641", headsign: "99 UBC B-Line", directionId: 0, shapeId: "S99", serviceId: "1" },
};
const lookups = { routes, trips };

const vehicleEntity = (id: string, tripId: string, seq: number | null, extra: object = {}) => ({
  id: `v${id}`,
  vehicle: {
    trip: { tripId, routeId: "6641" },
    vehicle: { id, label: id },
    position: { latitude: 49.26, longitude: -123.1 },
    ...(seq === null ? {} : { currentStopSequence: seq }),
    timestamp: 1795058140,
    stopId: "50",
    ...extra,
  },
});

const stu = (stopSequence: number, delay?: number, opts: object = {}) => ({
  stopSequence,
  ...(delay === undefined ? {} : { arrival: { delay } }),
  ...opts,
});

const updateEntity = (tripId: string, stopTimeUpdate: object[], extra: object = {}) => ({
  id: `u${tripId}`,
  tripUpdate: { trip: { tripId, routeId: "6641" }, stopTimeUpdate, ...extra },
});

const SKIPPED = TripUpdate.StopTimeUpdate.ScheduleRelationship.SKIPPED;

describe("selectDelay", () => {
  const update = (stus: object[], extra: object = {}) =>
    indexTripUpdates(feed([updateEntity("T", stus, extra)])).get("T")![0];

  it("uses the first stop update at or after the current stop sequence", () => {
    expect(selectDelay(update([stu(3, 30), stu(5, 90), stu(6, 120)]), 5)).toBe(90);
    expect(selectDelay(update([stu(6, 120)]), 5)).toBe(120);
  });

  it("falls back to departure delay when there's no arrival", () => {
    expect(selectDelay(update([{ stopSequence: 5, departure: { delay: 45 } }]), 5)).toBe(45);
  });

  it("treats an explicit zero delay as on time, not missing", () => {
    expect(selectDelay(update([stu(5, 0), stu(6, 200)]), 5)).toBe(0);
  });

  it("returns negative delays (early)", () => {
    expect(selectDelay(update([stu(5, -150)]), 5)).toBe(-150);
  });

  it("skips SKIPPED stops that carry no delay", () => {
    expect(selectDelay(update([stu(5, undefined, { scheduleRelationship: SKIPPED }), stu(6, 60)]), 5)).toBe(60);
  });

  it("falls back to trip-level delay, then null", () => {
    expect(selectDelay(update([stu(2, 30)], { delay: 75 }), 5)).toBe(75);
    expect(selectDelay(update([stu(2, 30)]), 5)).toBeNull();
    expect(selectDelay(null, 5)).toBeNull();
  });

  it("returns null for cancelled trips", () => {
    const canceled = indexTripUpdates(
      feed([
        {
          id: "c",
          tripUpdate: {
            trip: { tripId: "T", scheduleRelationship: "CANCELED" },
            stopTimeUpdate: [stu(5, 60)],
          },
        },
      ]),
    ).get("T")![0];
    expect(selectDelay(canceled, 5)).toBeNull();
  });

  it("uses all stop updates when the vehicle has no stop sequence", () => {
    expect(selectDelay(update([stu(1, 10), stu(2, 20)]), null)).toBe(10);
  });
});

describe("findTripUpdate", () => {
  const index = indexTripUpdates(
    feed([
      updateEntity("T", [stu(1, 10)], { vehicle: { id: "A" } }),
      { ...updateEntity("T", [stu(1, 20)], { vehicle: { id: "B" } }), id: "u2" },
      updateEntity("N", [stu(1, 30)]),
    ]),
  );

  it("picks the update naming this vehicle when a trip has several", () => {
    expect(index.get("T")).toHaveLength(2);
    expect(findTripUpdate(index, "T", "B")?.vehicle?.id).toBe("B");
  });

  it("returns null when every update names a different vehicle", () => {
    expect(findTripUpdate(index, "T", "C")).toBeNull();
  });

  it("uses an update without a vehicle for any vehicle on that trip", () => {
    expect(findTripUpdate(index, "N", "C")).not.toBeNull();
    expect(findTripUpdate(index, "missing", "C")).toBeNull();
    expect(findTripUpdate(index, null, "C")).toBeNull();
  });
});

describe("buildVehicles", () => {
  it("merges position, static trip/route info and delay", () => {
    const [v] = buildVehicles(
      feed([vehicleEntity("9001", "T99", 5)]),
      feed([updateEntity("T99", [stu(5, 180)])]),
      lookups,
    );
    expect(v).toEqual({
      id: "9001",
      label: "9001",
      lat: expect.closeTo(49.26, 5),
      lon: expect.closeTo(-123.1, 5),
      bearing: null,
      tripId: "T99",
      routeId: "6641",
      routeShortName: "99",
      mode: "bus",
      color: "#d04110",
      headsign: "99 UBC B-Line",
      shapeId: "S99",
      directionId: 0,
      delaySec: 180,
      canceled: false,
      stopId: "50",
      currentStopSequence: 5,
      timestamp: 1795058140,
    });
  });

  it("keeps bearing when the feed sends it", () => {
    const [v] = buildVehicles(
      feed([vehicleEntity("9001", "T99", 5, { position: { latitude: 49, longitude: -123, bearing: 270 } })]),
      feed([]),
      lookups,
    );
    expect(v.bearing).toBe(270);
  });

  it("keeps vehicles on unknown trips, using the realtime route_id", () => {
    const [v] = buildVehicles(feed([vehicleEntity("9002", "UNKNOWN", 3)]), feed([]), lookups);
    expect(v).toMatchObject({ tripId: "UNKNOWN", routeId: "6641", routeShortName: "99", headsign: null, shapeId: null, delaySec: null });
  });

  it("keeps vehicles whose route isn't in the static data, with nulls", () => {
    const entity = vehicleEntity("9003", "UNKNOWN", 3);
    entity.vehicle.trip.routeId = "NEWROUTE";
    const [v] = buildVehicles(feed([entity]), feed([]), lookups);
    expect(v).toMatchObject({ routeId: "NEWROUTE", routeShortName: null, mode: null, color: null });
  });

  it("skips vehicles without a position", () => {
    const entity = vehicleEntity("9004", "T99", 1) as { vehicle: Record<string, unknown> };
    delete entity.vehicle.position;
    expect(buildVehicles(feed([entity]), feed([]), lookups)).toEqual([]);
  });

  it("marks cancelled trips", () => {
    const [v] = buildVehicles(
      feed([vehicleEntity("9005", "T99", 2)]),
      feed([{ id: "c", tripUpdate: { trip: { tripId: "T99", scheduleRelationship: "CANCELED" } } }]),
      lookups,
    );
    expect(v).toMatchObject({ canceled: true, delaySec: null });
  });

  it("accepts a prebuilt trip update index", () => {
    const index = indexTripUpdates(feed([updateEntity("T99", [stu(5, -60)])]));
    expect(buildVehicles(feed([vehicleEntity("9001", "T99", 5)]), index, lookups)[0].delaySec).toBe(-60);
  });
});

describe("buildVehicles on the saved TransLink sample", () => {
  const fixtures = path.join(import.meta.dirname, "../fixtures/realtime/translink");
  const positions = decodeFeed(readFileSync(path.join(fixtures, "positions.pb")));
  const tripUpdates = decodeFeed(readFileSync(path.join(fixtures, "tripupdates.pb")));

  it("builds a vehicle for every position, with route info and mostly known delays", async () => {
    const lookups = await getLookups(agencyDataDir("translink"));
    const vehicles = buildVehicles(positions, tripUpdates, lookups);
    expect(vehicles.length).toBe(positions.entity.length);
    expect(vehicles.every((v) => v.routeShortName && v.mode && v.color)).toBe(true);
    expect(vehicles.every((v) => Number.isFinite(v.lat) && Number.isFinite(v.lon))).toBe(true);
    expect(new Set(vehicles.map((v) => v.id)).size).toBe(vehicles.length);
    const withDelay = vehicles.filter((v) => v.delaySec !== null).length;
    expect(withDelay / vehicles.length).toBeGreaterThan(0.5);
    expect(vehicles.every((v) => v.delaySec === null || Math.abs(v.delaySec) < 4 * 3600)).toBe(true);
  });
});

describe("getLookups", () => {
  it("loads the JSON files once and reuses them", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "lookups-"));
    try {
      await writeFile(path.join(dir, "routes.json"), JSON.stringify(routes));
      await writeFile(path.join(dir, "trips.json"), JSON.stringify(trips));
      await writeFile(path.join(dir, "meta.json"), JSON.stringify({ feedVersion: "X" }));
      await writeFile(path.join(dir, "stoptimes.json.gz"), gzipSync(JSON.stringify({})));
      const first = await getLookups(dir);
      expect(first.routes["6641"].shortName).toBe("99");
      expect(await getLookups(dir)).toBe(first);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("retries after a failed load", async () => {
    const dir = path.join(tmpdir(), `missing-lookups-${Date.now()}`);
    await expect(getLookups(dir)).rejects.toThrow();
    await expect(getLookups(dir)).rejects.toThrow();
  });
});

describe("delays from predicted times (feeds without `delay`)", () => {
  const TZ = "America/Toronto";
  // Thu 19 Nov 2026 service day; scheduled arrivals at 08:00:00, 08:05:00 and 08:10:00.
  const day = serviceDayStartMs("20261119", TZ) / 1000;
  const times = { seq: [1, 2, 3], stops: ["A", "B", "C"], arr: [28800, 29100, 29400] };
  const schedule = { times, timezone: TZ };
  const update = (stus: object[], extra: object = {}) =>
    indexTripUpdates(feed([updateEntity("T", stus, extra)])).get("T")![0];
  const at = (stopSequence: number, sec: number, kind: "arrival" | "departure" = "arrival") => ({
    stopSequence,
    [kind]: { time: day + sec },
  });

  it("computes predicted time minus scheduled time", () => {
    expect(selectDelay(update([at(2, 29100 + 90)]), 2, schedule)).toBe(90);
    expect(selectDelay(update([at(2, 29100 - 30)]), 2, schedule)).toBe(-30);
  });

  it("uses the first update at or after the vehicle's stop", () => {
    expect(selectDelay(update([at(1, 28800 + 10), at(2, 29100 + 60), at(3, 29400 + 120)]), 2, schedule)).toBe(60);
  });

  it("uses the departure time and scheduled departure when there's no arrival", () => {
    const withDep = { times: { ...times, dep: [28830, 29130, 29430] }, timezone: TZ };
    expect(selectDelay(update([at(1, 28830 + 45, "departure")]), 1, withDep)).toBe(45);
  });

  it("still prefers `delay` when the feed sends it", () => {
    expect(selectDelay(update([{ stopSequence: 2, arrival: { delay: 15, time: day + 29100 + 999 } }]), 2, schedule)).toBe(15);
  });

  it("matches by stop_id when there's no stop_sequence", () => {
    expect(selectDelay(update([{ stopId: "C", arrival: { time: day + 29400 + 75 } }]), null, schedule)).toBe(75);
  });

  it("returns null for an unknown stop, or without a schedule", () => {
    expect(selectDelay(update([at(9, 29100)]), null, schedule)).toBeNull();
    expect(selectDelay(update([at(2, 29100 + 90)]), 2, null)).toBeNull();
  });

  it("places times after midnight on the previous service day", () => {
    // 25:10:00 on the 19th = 01:10 on the 20th; predicted 01:12.
    const predicted = serviceDayStartMs("20261120", TZ) / 1000 + 4320;
    expect(delayFromTime(predicted, 25 * 3600 + 600, TZ)).toBe(120);
  });

  it("measures from noon − 12 h on DST change days", () => {
    // Sun 1 Nov 2026: clocks go back at 02:00 in Toronto, so noon − 12 h is 23:00 the day before.
    const start = serviceDayStartMs("20261101", TZ) / 1000;
    expect(delayFromTime(start + 10 * 3600 + 60, 10 * 3600, TZ)).toBe(60);
    expect(delayFromTime(start + 10 * 3600 + 60, 10 * 3600, TZ, "20261101")).toBe(60);
  });

  it("uses the trip's start_date when given", () => {
    const tomorrow = serviceDayStartMs("20261120", TZ) / 1000;
    // Without start_date, 08:00 on the 20th is read as the 20th's trip (on time);
    // with start_date = 19th it is a day late.
    expect(delayFromTime(tomorrow + 28800, 28800, TZ)).toBe(0);
    expect(delayFromTime(tomorrow + 28800, 28800, TZ, "20261119")).toBe(86400);
  });
});
