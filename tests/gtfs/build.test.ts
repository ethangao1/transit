import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildGtfs, type BuildResult } from "../../scripts/gtfs/build";

const inputDir = path.join(import.meta.dirname, "../fixtures/gtfs");
const builtAt = new Date("2026-11-18T12:00:00.000Z");

describe("buildGtfs (end to end on fixtures)", () => {
  let outputDir: string;
  let result: BuildResult;

  beforeAll(async () => {
    outputDir = await mkdtemp(path.join(tmpdir(), "gtfs-build-"));
    result = await buildGtfs(inputDir, outputDir, builtAt);
  });

  afterAll(async () => {
    await rm(outputDir, { recursive: true, force: true });
  });

  const readJson = async (name: string) => JSON.parse(await readFile(path.join(outputDir, name), "utf8"));

  it("reports counts", () => {
    expect(result.routeCount).toBe(6);
    expect(result.modeCounts).toEqual({ bus: 3, skytrain: 1, rail: 1, ferry: 1 });
    expect(result.excludedRouteIds).toEqual(["HD"]);
    expect(result.tripCount).toBe(4);
    expect(result.skippedTripCount).toBe(1);
    expect(Object.keys(result.outputs)).toHaveLength(3);
  });

  it("writes routes.json", async () => {
    const routes = await readJson("routes.json");
    expect(Object.keys(routes).sort()).toEqual(["30053", "37807", "6612", "6641", "6770", "6771"]);
    expect(routes["6641"]).toMatchObject({ shortName: "99", mode: "bus", color: "#d04110" });
  });

  it("writes trips.json", async () => {
    const trips = await readJson("trips.json");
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
    expect(await readJson("meta.json")).toEqual({
      feedVersion: "TEST_VERSION",
      feedStartDate: "20260907",
      feedEndDate: "20270103",
      builtAt: "2026-11-18T12:00:00.000Z",
    });
  });
});
