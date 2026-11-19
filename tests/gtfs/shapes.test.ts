import { describe, expect, it } from "vitest";
import type { RoutesById, TripsById } from "../../lib/gtfs/types";
import type { CsvRow } from "../../scripts/gtfs/csv";
import {
  buildRoutesGeoJson,
  collectShapes,
  roundCoord,
  shapeIdsByRoute,
  type ShapesById,
} from "../../scripts/gtfs/shapes";

const pt = (shape_id: string, lat: number, lon: number, seq: number): CsvRow => ({
  shape_id,
  shape_pt_lat: String(lat),
  shape_pt_lon: String(lon),
  shape_pt_sequence: String(seq),
  shape_dist_traveled: "",
});

describe("roundCoord", () => {
  it("rounds to 5 decimals", () => {
    expect(roundCoord(-123.1722849)).toBe(-123.17228);
    expect(roundCoord(49.2576451)).toBe(49.25765);
  });
});

describe("collectShapes", () => {
  it("sorts by sequence numerically, including gaps and out-of-order rows", async () => {
    const shapes = await collectShapes([
      pt("a", 49.3, -123.3, 10),
      pt("a", 49.1, -123.1, 1),
      pt("a", 49.2, -123.2, 2),
      pt("a", 49.4, -123.4, 100),
    ]);
    expect(shapes.get("a")).toEqual([
      [-123.1, 49.1],
      [-123.2, 49.2],
      [-123.3, 49.3],
      [-123.4, 49.4],
    ]);
  });

  it("outputs [lon, lat] rounded to 5 decimals", async () => {
    const shapes = await collectShapes([pt("a", 49.2576451, -123.1722849, 1), pt("a", 49.26, -123.17, 2)]);
    expect(shapes.get("a")?.[0]).toEqual([-123.17228, 49.25765]);
  });

  it("drops consecutive points that round to the same position", async () => {
    const shapes = await collectShapes([
      pt("a", 49.100001, -123.100001, 1),
      pt("a", 49.100002, -123.100002, 2),
      pt("a", 49.2, -123.2, 3),
    ]);
    expect(shapes.get("a")).toEqual([
      [-123.1, 49.1],
      [-123.2, 49.2],
    ]);
  });

  it("keeps only wanted shapes and skips shapes with fewer than 2 points", async () => {
    const shapes = await collectShapes(
      [pt("a", 49.1, -123.1, 1), pt("a", 49.2, -123.2, 2), pt("b", 49, -123, 1), pt("c", 49, -123, 1), pt("c", 50, -124, 2)],
      new Set(["a", "b"]),
    );
    expect([...shapes.keys()]).toEqual(["a"]);
  });

  it("accepts async iterables (streamed rows)", async () => {
    async function* rows() {
      yield pt("a", 49.1, -123.1, 2);
      yield pt("a", 49.0, -123.0, 1);
    }
    const shapes = await collectShapes(rows());
    expect(shapes.get("a")).toEqual([
      [-123, 49],
      [-123.1, 49.1],
    ]);
  });
});

const routes: RoutesById = {
  "10": { routeId: "10", shortName: "10", longName: "Granville", mode: "bus", color: "#4a90d9", hasCustomColor: false, textColor: "#ffffff" },
  "2": { routeId: "2", shortName: "Expo Line", longName: "Expo Line", mode: "skytrain", color: "#0033a0", hasCustomColor: true, textColor: "#ffffff" },
  "9": { routeId: "9", shortName: "9", longName: "Broadway", mode: "bus", color: "#4a90d9", hasCustomColor: false, textColor: "#ffffff" },
  "77": { routeId: "77", shortName: "77", longName: "No Trips", mode: "bus", color: "#4a90d9", hasCustomColor: false, textColor: "#ffffff" },
};

const trip = (routeId: string, shapeId: string) => ({ routeId, headsign: "", directionId: 0, shapeId, serviceId: "1" });

const trips: TripsById = {
  t1: trip("10", "s1"),
  t2: trip("10", "s1"),
  t3: trip("10", "s2"),
  t4: trip("10", "s3"),
  t5: trip("2", "s4"),
  t6: trip("9", "s5"),
};

const shapes: ShapesById = new Map([
  ["s1", [[-123.1, 49.2], [-123.1, 49.3]]],
  ["s2", [[-123.1, 49.3], [-123.1, 49.2]]],
  ["s3", [[-123.1, 49.2], [-123.1, 49.3]]], // same geometry as s1
  ["s4", [[-123.0, 49.2], [-122.9, 49.2]]],
  ["s5", [[-123.2, 49.26], [-123.0, 49.26]]],
]);

describe("shapeIdsByRoute", () => {
  it("collects unique shape ids per route", () => {
    const byRoute = shapeIdsByRoute(trips);
    expect(byRoute.get("10")).toEqual(["s1", "s2", "s3"]);
    expect(byRoute.get("2")).toEqual(["s4"]);
  });
});

describe("buildRoutesGeoJson", () => {
  const { geojson, routesWithoutShapes, duplicateShapeCount } = buildRoutesGeoJson(routes, trips, shapes);
  const byId = Object.fromEntries(geojson.features.map((f) => [f.id, f]));

  it("builds one MultiLineString per route with routeId as feature id", () => {
    expect(geojson.type).toBe("FeatureCollection");
    expect(byId["10"].geometry.type).toBe("MultiLineString");
    expect(byId["10"].id).toBe("10");
  });

  it("merges identical shapes on the same route but keeps reversed ones", () => {
    expect(byId["10"].geometry.coordinates).toEqual([shapes.get("s1"), shapes.get("s2")]);
    expect(duplicateShapeCount).toBe(1);
  });

  it("sets feature properties from the route", () => {
    expect(byId["2"].properties).toEqual({
      routeId: "2",
      shortName: "Expo Line",
      longName: "Expo Line",
      mode: "skytrain",
      color: "#0033a0",
      hasCustomColor: true,
    });
  });

  it("reports routes without geometry and leaves them out", () => {
    expect(routesWithoutShapes).toEqual(["77"]);
    expect(byId["77"]).toBeUndefined();
  });

  it("orders buses first (numeric route id), then rail", () => {
    expect(geojson.features.map((f) => f.id)).toEqual(["9", "10", "2"]);
  });
});
