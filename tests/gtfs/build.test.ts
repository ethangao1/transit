import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildGtfs, type BuildResult } from "../../scripts/gtfs/build";

const inputDir = path.join(import.meta.dirname, "../fixtures/gtfs");
const builtAt = new Date("2026-11-18T12:00:00.000Z");

describe("buildGtfs (end to end on fixtures)", () => {
  let outDir: string;
  let dataDir: string;
  let publicDir: string;
  let result: BuildResult;

  beforeAll(async () => {
    outDir = await mkdtemp(path.join(tmpdir(), "gtfs-build-"));
    dataDir = path.join(outDir, "data");
    publicDir = path.join(outDir, "public");
    result = await buildGtfs({ inputDir, dataDir, publicDir, builtAt });
  });

  afterAll(async () => {
    await rm(outDir, { recursive: true, force: true });
  });

  const readJson = async (file: string) => JSON.parse(await readFile(file, "utf8"));

  it("reports counts", () => {
    expect(result.routeCount).toBe(6);
    expect(result.modeCounts).toEqual({ bus: 3, skytrain: 1, rail: 1, ferry: 1 });
    expect(result.excludedRouteIds).toEqual(["HD"]);
    expect(result.tripCount).toBe(4);
    expect(result.skippedTripCount).toBe(1);
    expect(result.shapeCount).toBe(4); // unused shape 999999 is skipped
    expect(result.routeFeatureCount).toBe(3);
    expect(result.routesWithoutShapes.sort()).toEqual(["37807", "6770", "6771"]);
    expect(Object.keys(result.outputs)).toHaveLength(5);
  });

  it("writes routes.json", async () => {
    const routes = await readJson(path.join(dataDir, "routes.json"));
    expect(Object.keys(routes).sort()).toEqual(["30053", "37807", "6612", "6641", "6770", "6771"]);
    expect(routes["6641"]).toMatchObject({ shortName: "99", mode: "bus", color: "#d04110" });
  });

  it("writes trips.json", async () => {
    const trips = await readJson(path.join(dataDir, "trips.json"));
    expect(Object.keys(trips)).toHaveLength(4);
    expect(trips["15500001"]).toEqual({
      routeId: "6641",
      headsign: "99 UBC B-Line",
      directionId: 0,
      shapeId: "330001",
      serviceId: "1",
    });
  });

  it("writes meta.json", async () => {
    expect(await readJson(path.join(dataDir, "meta.json"))).toEqual({
      feedVersion: "TEST_VERSION",
      feedStartDate: "20260907",
      feedEndDate: "20270103",
      builtAt: "2026-11-18T12:00:00.000Z",
    });
  });

  it("writes schedule.json for SkyTrain/WCE/SeaBus trips only", async () => {
    const schedule = await readJson(path.join(publicDir, "schedule.json"));
    expect(schedule.timezone).toBe("America/Vancouver");
    expect(schedule.feedVersion).toBe("TEST_VERSION");
    expect(schedule.trips).toEqual([
      {
        id: "16000001",
        routeId: "30053",
        serviceId: "3",
        headsign: "Expo Line To King George",
        shapeId: "340001",
        stops: [0, 1, 2],
        // 23:50, 24:10, 24:31 (dep 24:32): sorted by stop_sequence, past midnight kept.
        arr: [85800, 87000, 88260],
        dep: [85800, 87000, 88320],
        dists: [0, 10, 20],
      },
    ]);
    expect(schedule.stops.map((s: { name: string }) => s.name)).toEqual([
      "Waterfront Station",
      "Middle Station",
      "King George Station @ Platform 1",
    ]);
    expect(schedule.services).toEqual({
      "3": { days: "0000001", start: "20260907", end: "20270103", added: ["20261225"], removed: ["20261226"] },
    });
    expect(Object.keys(schedule.routes)).toEqual(["30053"]);
    expect(schedule.routes["30053"]).toEqual({ shortName: "Expo Line", longName: "Expo Line", mode: "skytrain", color: "#0033a0" });
    expect(schedule.shapes["340001"].dists).toEqual([0, 20]);
    expect(result.schedule).toMatchObject({ tripCount: 1, stopTimeCount: 3, projectedTripCount: 0, skippedTrips: [] });
  });

  it("writes routes.geojson to the public dir", async () => {
    const geojson = await readJson(path.join(publicDir, "routes.geojson"));
    expect(geojson.features.map((f: { id: string }) => f.id)).toEqual(["6612", "6641", "30053"]);
    const route2 = geojson.features[0];
    expect(route2.properties).toEqual({
      routeId: "6612",
      shortName: "2",
      longName: "Macdonald",
      mode: "bus",
      color: "#4a90d9",
      hasCustomColor: false,
    });
    expect(route2.geometry.coordinates).toEqual([
      [
        [-123.17, 49.26],
        [-123.168, 49.261],
        [-123.165, 49.262],
      ],
      [
        [-123.165, 49.262],
        [-123.17, 49.26],
      ],
    ]);
  });
});
