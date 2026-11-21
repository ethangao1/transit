import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { prepareSchedule, scheduledVehiclesAt, tripProgressAt } from "../../lib/schedule/positions";
import { serviceDayStartMs } from "../../lib/schedule/serviceDays";
import type { ScheduleFile, ScheduleTrip } from "../../lib/schedule/types";

const TZ = "America/Vancouver";

// A straight 10 km line north. Stops at 0, 4 and 10 km.
const trip: ScheduleTrip = {
  id: "t1",
  routeId: "expo",
  serviceId: "wk",
  headsign: "Expo Line To North",
  shapeId: "sh",
  stops: [0, 1, 2],
  arr: [1000, 1400, 2000],
  dep: [1000, 1500, 2000],
  dists: [0, 4, 10],
};

describe("tripProgressAt", () => {
  it("is null before the first stop and after the last", () => {
    expect(tripProgressAt(trip, 999)).toBeNull();
    expect(tripProgressAt(trip, 2001)).toBeNull();
  });

  it("interpolates distance by time between stops", () => {
    expect(tripProgressAt(trip, 1200)).toEqual({ dist: 2, nextStopIndex: 1 });
    expect(tripProgressAt(trip, 1750)).toEqual({ dist: 7, nextStopIndex: 2 });
  });

  it("waits at a stop between arrival and departure", () => {
    expect(tripProgressAt(trip, 1400)).toEqual({ dist: 4, nextStopIndex: 1 });
    expect(tripProgressAt(trip, 1499)).toEqual({ dist: 4, nextStopIndex: 1 });
  });

  it("moves on to the following stop at the exact departure time", () => {
    expect(tripProgressAt(trip, 1000)).toEqual({ dist: 0, nextStopIndex: 1 });
    expect(tripProgressAt(trip, 1500)).toEqual({ dist: 4, nextStopIndex: 2 });
  });

  it("has no next stop on arrival at the last stop", () => {
    expect(tripProgressAt(trip, 2000)).toEqual({ dist: 10, nextStopIndex: null });
  });

  it("uses arrival times as departures when dep is omitted", () => {
    expect(tripProgressAt({ ...trip, dep: undefined }, 1400)).toEqual({ dist: 4, nextStopIndex: 2 });
  });
});

const file: ScheduleFile = {
  version: 1,
  feedVersion: "TEST",
  timezone: TZ,
  services: {
    wk: { days: "1111100", start: "20260907", end: "20270103", added: [], removed: [] },
    sun: { days: "0000001", start: "20260907", end: "20270103", added: [], removed: [] },
  },
  routes: { expo: { shortName: "Expo Line", longName: "Expo Line", mode: "metro", color: "#0033a0" } },
  stops: [
    { id: "a", name: "South", lat: 49, lon: -123 },
    { id: "b", name: "Middle", lat: 49.036, lon: -123 },
    { id: "c", name: "North", lat: 49.09, lon: -123 },
  ],
  shapes: { sh: { coords: [[-123, 49], [-123, 49.09]], dists: [0, 10] } },
  trips: [
    { ...trip, arr: [8 * 3600, 8 * 3600 + 400, 8 * 3600 + 1000], dep: undefined },
    // Sunday trip that runs past midnight (24:10 → 24:30 on the Sunday service day).
    { ...trip, id: "late", serviceId: "sun", arr: [87000, 87600, 88200], dep: undefined },
  ],
};
const prepared = prepareSchedule(file);

describe("scheduledVehiclesAt", () => {
  const thursday = serviceDayStartMs("20261119", TZ);

  it("places a running trip on its shape with route colour, bearing and next stop", () => {
    const [v, ...rest] = scheduledVehiclesAt(prepared, thursday + (8 * 3600 + 200) * 1000);
    expect(rest).toEqual([]);
    expect(v).toMatchObject({
      id: "t1",
      tripId: "t1",
      routeId: "expo",
      label: "Expo Line",
      mode: "metro",
      color: "#0033a0",
      headsign: "Expo Line To North",
      lon: -123,
      bearing: 0,
      nextStop: { stopId: "b", name: "Middle", timeMs: thursday + (8 * 3600 + 400) * 1000 },
    });
    expect(v.lat).toBeCloseTo(49.018); // 2 of 10 km along
  });

  it("returns nothing when no trip is running or the service is off", () => {
    expect(scheduledVehiclesAt(prepared, thursday + 7 * 3600 * 1000)).toEqual([]);
    const saturday = serviceDayStartMs("20261121", TZ);
    expect(scheduledVehiclesAt(prepared, saturday + (8 * 3600 + 200) * 1000)).toEqual([]);
  });

  it("finds a past-midnight trip through the previous service day", () => {
    // Monday 23 Nov 00:15 local = Sunday 22 Nov service day + 24:15.
    const sunday = serviceDayStartMs("20261122", TZ);
    const now = sunday + 87300 * 1000;
    const vehicles = scheduledVehiclesAt(prepared, now);
    expect(vehicles.map((v) => v.id)).toEqual(["late"]);
    expect(vehicles[0].nextStop?.timeMs).toBe(sunday + 87600 * 1000);
  });
});

describe("scheduledVehiclesAt on the real schedule.json", () => {
  const real = JSON.parse(
    readFileSync(path.join(import.meta.dirname, "../../public/gtfs/translink/schedule.json"), "utf8"),
  ) as ScheduleFile;
  const realPrepared = prepareSchedule(real);
  // A weekday at 08:30 within the feed's validity.
  const date = real.feedVersion ? "20261119" : "";
  const now = serviceDayStartMs(date, real.timezone) + 8.5 * 3600 * 1000;
  const vehicles = scheduledVehiclesAt(realPrepared, now);

  it("has trains on every SkyTrain line", () => {
    const skytrainRoutes = Object.entries(real.routes).filter(([, r]) => r.mode === "metro");
    expect(skytrainRoutes.length).toBeGreaterThan(0);
    for (const [routeId] of skytrainRoutes) {
      expect(vehicles.filter((v) => v.routeId === routeId).length).toBeGreaterThan(0);
    }
  });

  it("keeps every vehicle inside the network's bounds, with a unique id", () => {
    for (const v of vehicles) {
      expect(v.lon).toBeGreaterThan(-123.5);
      expect(v.lon).toBeLessThan(-122.2);
      expect(v.lat).toBeGreaterThan(48.9);
      expect(v.lat).toBeLessThan(49.5);
    }
    expect(new Set(vehicles.map((v) => v.id)).size).toBe(vehicles.length);
  });
});

describe("scheduledVehiclesAt on the real TTC schedule.json", () => {
  const real = JSON.parse(
    readFileSync(path.join(import.meta.dirname, "../../public/gtfs/ttc/schedule.json"), "utf8"),
  ) as ScheduleFile;
  // Thursday 19 Nov 2026 at 08:30 Toronto time, within the feed's validity (1 Nov – 19 Dec).
  const now = serviceDayStartMs("20261119", real.timezone) + 8.5 * 3600 * 1000;
  const vehicles = scheduledVehiclesAt(prepareSchedule(real), now);

  it("uses the Toronto timezone", () => {
    expect(real.timezone).toBe("America/Toronto");
  });

  it("has trains on every subway line", () => {
    const lines = Object.entries(real.routes).filter(([, r]) => r.mode === "metro");
    expect(lines.map(([id]) => id).sort()).toEqual(["1", "2", "4"]);
    for (const [routeId] of lines) {
      expect(vehicles.filter((v) => v.routeId === routeId).length).toBeGreaterThan(0);
    }
  });

  it("keeps every vehicle inside Toronto, with a unique id", () => {
    for (const v of vehicles) {
      expect(v.lon).toBeGreaterThan(-79.7);
      expect(v.lon).toBeLessThan(-79.1);
      expect(v.lat).toBeGreaterThan(43.55);
      expect(v.lat).toBeLessThan(43.9);
    }
    expect(new Set(vehicles.map((v) => v.id)).size).toBe(vehicles.length);
  });
});
