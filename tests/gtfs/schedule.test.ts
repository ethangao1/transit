import { describe, expect, it } from "vitest";
import type { RoutesById, TripsById } from "../../lib/gtfs/types";
import type { CsvRow } from "../../scripts/gtfs/csv";
import {
  buildSchedule,
  collectStopTimes,
  measuredShape,
  parseCalendars,
  parseGtfsTime,
  parseStops,
  scheduledTripIds,
} from "../../scripts/gtfs/schedule";
import type { ShapePoint } from "../../scripts/gtfs/shapes";

describe("parseGtfsTime", () => {
  it("parses padded, unpadded and past-midnight times", () => {
    expect(parseGtfsTime(" 5:12:00")).toBe(18720);
    expect(parseGtfsTime("05:12:00")).toBe(18720);
    expect(parseGtfsTime("25:17:00")).toBe(91020);
    expect(parseGtfsTime("00:00:01")).toBe(1);
  });

  it("returns null for empty or invalid values", () => {
    expect(parseGtfsTime("")).toBeNull();
    expect(parseGtfsTime(undefined)).toBeNull();
    expect(parseGtfsTime("5:12")).toBeNull();
  });
});

describe("parseCalendars", () => {
  const calendar = [
    "service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date",
    "1,1,1,1,1,1,0,0,20260907,20270103",
    "9,1,1,1,1,1,1,1,20260907,20270103",
  ].join("\n");
  const dates = ["service_id,date,exception_type", "1,20261225,2", "1101,20261230,1", "1101,20261229,1"].join("\n");

  it("keeps weekday rules and exceptions for wanted services only", () => {
    const services = parseCalendars(calendar, dates, new Set(["1", "1101"]));
    expect(services).toEqual({
      "1": { days: "1111100", start: "20260907", end: "20270103", added: [], removed: ["20261225"] },
      "1101": { days: "0000000", start: "", end: "", added: ["20261229", "20261230"], removed: [] },
    });
  });

  it("works without calendar.txt", () => {
    expect(Object.keys(parseCalendars("", dates, new Set(["1101"])))).toEqual(["1101"]);
  });
});

const st = (trip_id: string, seq: number, arr: string, dep: string, stop_id: string, dist = ""): CsvRow => ({
  trip_id,
  arrival_time: arr,
  departure_time: dep,
  stop_id,
  stop_sequence: String(seq),
  shape_dist_traveled: dist,
});

describe("collectStopTimes", () => {
  it("keeps wanted trips, sorts by stop_sequence numerically and fills a missing time from the other", async () => {
    const { byTrip, untimedCount } = await collectStopTimes(
      [
        st("a", 10, "5:20:00", "5:20:00", "s3", "2"),
        st("a", 2, "5:10:00", "", "s2", "1"),
        st("b", 1, "6:00:00", "6:00:00", "x"),
        st("a", 1, " 5:00:00", " 5:00:00", "s1"),
        st("a", 11, "", "", "s4"),
      ],
      new Set(["a"]),
    );
    expect([...byTrip.keys()]).toEqual(["a"]);
    expect(byTrip.get("a")).toEqual([
      { seq: 1, stopId: "s1", arr: 18000, dep: 18000, dist: null },
      { seq: 2, stopId: "s2", arr: 18600, dep: 18600, dist: 1 },
      { seq: 10, stopId: "s3", arr: 19200, dep: 19200, dist: 2 },
    ]);
    expect(untimedCount).toBe(1);
  });
});

const p = (seq: number, lon: number, lat: number, dist: number | null): ShapePoint => ({ seq, lon, lat, dist });

describe("measuredShape", () => {
  it("uses shape_dist_traveled when complete", () => {
    const s = measuredShape([p(1, -123, 49, 0), p(2, -123, 49.01, 1.1119)]);
    expect(s).toEqual({ coords: [[-123, 49], [-123, 49.01]], dists: [0, 1.112], fromFeed: true });
  });

  it("computes distances when any are missing", () => {
    const s = measuredShape([p(1, -123, 49, 0), p(2, -123, 49.01, null)]);
    expect(s.fromFeed).toBe(false);
    expect(s.dists[1]).toBeCloseTo(1.112, 2);
  });
});

describe("parseStops", () => {
  const csv = [
    "stop_id,stop_name,stop_lat,stop_lon,location_type,parent_station",
    "8000,Waterfront Station @ Platform 1,49.2850001,-123.112,0,99000",
    "8002,King George Station @ Platform 1,49.2,-122.85,0,",
    "99000,Waterfront Station,49.2855,-123.1115,1,",
  ].join("\n");

  it("uses the parent station's name and the platform's position", () => {
    const stops = parseStops(csv, new Set(["8000", "8002"]));
    expect(stops.get("8000")).toEqual({ id: "8000", name: "Waterfront Station", lat: 49.285, lon: -123.112 });
    expect(stops.get("8002")?.name).toBe("King George Station @ Platform 1");
  });
});

const route = (routeId: string, mode: RoutesById[string]["mode"]) => ({
  routeId,
  shortName: routeId,
  longName: routeId,
  mode,
  color: "#123456",
  hasCustomColor: true,
  textColor: "#ffffff",
});
const routes: RoutesById = { bus: route("bus", "bus"), sky: route("sky", "metro"), sea: route("sea", "ferry") };
const trips: TripsById = {
  t1: { routeId: "sky", headsign: "To B", directionId: 0, shapeId: "sh", serviceId: "1" },
  t2: { routeId: "bus", headsign: "Bus", directionId: 0, shapeId: "sh", serviceId: "1" },
  t3: { routeId: "sea", headsign: "No stops", directionId: 0, shapeId: "sh", serviceId: "2" },
  t4: { routeId: "sea", headsign: "Projected", directionId: 0, shapeId: "nodist", serviceId: "2" },
};

describe("scheduledTripIds", () => {
  it("keeps only trips of modes without realtime data", () => {
    expect([...scheduledTripIds(routes, trips, ["metro", "rail", "ferry"])].sort()).toEqual(["t1", "t3", "t4"]);
  });

  it("uses the modes it is given", () => {
    expect([...scheduledTripIds(routes, trips, ["bus"])]).toEqual(["t2"]);
    expect([...scheduledTripIds(routes, trips, [])]).toEqual([]);
  });
});

describe("buildSchedule", () => {
  const { schedule, stats } = buildSchedule({
    scheduledModes: ["metro", "rail", "ferry"],
    feedVersion: "V",
    timezone: "America/Vancouver",
    routes,
    trips,
    shapePoints: new Map([
      ["sh", [p(1, -123, 49, 0), p(2, -123, 49.1, 10)]],
      ["nodist", [p(1, -123, 49, null), p(2, -123, 49.1, null)]],
    ]),
    stopTimes: new Map([
      [
        "t1",
        [
          { seq: 1, stopId: "A", arr: 100, dep: 100, dist: null },
          { seq: 2, stopId: "B", arr: 200, dep: 260, dist: 10 },
        ],
      ],
      ["t3", [{ seq: 1, stopId: "A", arr: 100, dep: 100, dist: 0 }]],
      [
        "t4",
        [
          { seq: 1, stopId: "A", arr: 100, dep: 100, dist: null },
          { seq: 2, stopId: "M", arr: 150, dep: 150, dist: null },
        ],
      ],
    ]),
    stops: new Map([
      ["A", { id: "A", name: "Stop A", lat: 49, lon: -123 }],
      ["B", { id: "B", name: "Stop B", lat: 49.1, lon: -123 }],
      ["M", { id: "M", name: "Stop M", lat: 49.05, lon: -123.001 }],
    ]),
    services: { "1": { days: "1111100", start: "20260907", end: "20270103", added: [], removed: [] } },
  });

  it("writes scheduled trips with stop indexes, times and distances", () => {
    const t1 = schedule.trips.find((t) => t.id === "t1");
    expect(t1).toEqual({
      id: "t1",
      routeId: "sky",
      serviceId: "1",
      headsign: "To B",
      shapeId: "sh",
      stops: [0, 1],
      arr: [100, 200],
      dep: [100, 260],
      dists: [0, 10],
    });
    expect(schedule.stops.slice(0, 2).map((s) => s.name)).toEqual(["Stop A", "Stop B"]);
  });

  it("projects stops onto the shape when distances are missing, and omits equal departures", () => {
    const t4 = schedule.trips.find((t) => t.id === "t4")!;
    expect(t4.dep).toBeUndefined();
    expect(t4.dists[0]).toBe(0);
    expect(t4.dists[1]).toBeCloseTo(5.56, 1); // halfway along an ~11.1 km shape
    expect(stats.projectedTripCount).toBe(1);
    expect(stats.computedShapeCount).toBe(1);
  });

  it("skips trips with fewer than 2 stops and leaves out buses", () => {
    expect(schedule.trips.map((t) => t.id).sort()).toEqual(["t1", "t4"]);
    expect(stats.skippedTrips).toEqual(["t3"]);
    expect(Object.keys(schedule.routes).sort()).toEqual(["sea", "sky"]);
  });

  it("includes calendars of used services, with an empty calendar when none is known", () => {
    expect(Object.keys(schedule.services)).toEqual(["1", "2"]);
    expect(schedule.services["2"]).toEqual({ days: "0000000", start: "", end: "", added: [], removed: [] });
    expect(schedule.timezone).toBe("America/Vancouver");
  });
});
